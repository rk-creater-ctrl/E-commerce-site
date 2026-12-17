const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const fs = require('fs');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { initDataStore, getStorageMode } = require('./services/store');
const supabase = require('./services/supabase');

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const couponRoutes = require('./routes/couponRoutes');
const { router: deliveryRoutes } = require('./routes/deliveryRoutes');
const orderRoutes = require('./routes/orderRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const whatsappRoutes = require('./routes/whatsappRoutes');
const chatRoutes = require('./routes/chatRoutes');

const app = express();
const server = http.createServer(app);
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

let initPromise = null;
let nextSchemaRetryAt = 0;
async function ensureInitialized() {
  if (
    !process.env.DB_DATA_FILE &&
    supabase.isConfigured() &&
    getStorageMode() !== 'supabase' &&
    Date.now() >= nextSchemaRetryAt
  ) {
    initPromise = null;
  }
  if (!initPromise) {
    nextSchemaRetryAt = Date.now() + 5000;
    initPromise = initDataStore().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

function isAllowedOrigin(origin, req) {
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (reqHost && parsed.host.toLowerCase() === reqHost) return true;

  if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
    return true;
  }

  const envDomains = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ...(process.env.ALLOWED_ORIGINS || '').split(',')
  ]
    .map((v) => String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
    .filter(Boolean);

  return envDomains.includes(parsed.host.toLowerCase()) || envDomains.includes(parsed.hostname.toLowerCase());
}

app.use((req, res, next) => {
  const middleware = cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin, req)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Auth-Token', 'X-Admin-Token', 'X-Order-Tracking-Token']
  });
  return middleware(req, res, next);
});
app.use('/api/products', express.json({ limit: '4mb' }));
app.use(express.json({ limit: '256kb' }));

// Ensure database/store is initialized on every request (for serverless cold starts)
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (err) {
    next(err);
  }
});

// Static food photography served with aggressive CDN/browser caching (fallback for /uploads/*)
app.use(
  '/uploads',
  express.static(path.join(__dirname, 'public'), {
    maxAge: '30d',
    immutable: true
  })
);

// Monotonic sync counter for real-time 2-way storefront <-> admin updates
let syncVersion = 1;
let lastSyncEvent = { event: 'init', version: 1, timestamp: Date.now() };
const syncEventHistory = [];
let syncReadCache = { expiresAt: 0, state: null };
let syncReadInFlight = null;

async function readSupabaseSyncStateCoalesced() {
  const now = Date.now();
  if (syncReadCache.state && now < syncReadCache.expiresAt) {
    return syncReadCache.state;
  }
  if (!syncReadInFlight) {
    syncReadInFlight = supabase
      .selectOne('sync_state', { filters: ['id=eq.global'] })
      .then((row) => {
        const state = row || {
          version: 1,
          last_event: { event: 'init', version: 1, timestamp: Date.now() },
          events: []
        };
        syncReadCache = { expiresAt: Date.now() + 1200, state };
        return state;
      })
      .finally(() => {
        syncReadInFlight = null;
      });
  }
  return syncReadInFlight;
}

async function persistSyncEvent(event, ts) {
  try {
    const rpcResult = await supabase.rpc('bump_sync_state', {
      p_event: event,
      p_timestamp: ts
    });
    const row = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
    if (row && Number.isFinite(Number(row.version))) {
      syncVersion = Number(row.version);
      if (row.last_event) lastSyncEvent = row.last_event;
      return;
    }
  } catch {
    // Fallback if bump_sync_state RPC wasn't created or failed transiently
  }

  const current = await supabase
    .selectOne('sync_state', { filters: ['id=eq.global'] })
    .catch(() => null);
  const nextVer = Math.max(syncVersion, Number(current?.version || 1) + 1);
  const entry = { event, version: nextVer, timestamp: ts };
  const nextEvents = [...(Array.isArray(current?.events) ? current.events : []), entry].slice(-50);
  syncVersion = nextVer;
  lastSyncEvent = entry;

  await supabase.insert(
    'sync_state',
    {
      id: 'global',
      version: nextVer,
      last_event: entry,
      events: nextEvents,
      updated_at: new Date().toISOString()
    },
    { upsert: true, onConflict: 'id' }
  );
}

function broadcast(event, _payload = {}) {
  const ts = Date.now();
  syncVersion += 1;
  lastSyncEvent = { event, version: syncVersion, timestamp: ts };
  syncEventHistory.push(lastSyncEvent);
  if (syncEventHistory.length > 100) syncEventHistory.shift();
  syncReadCache = { expiresAt: 0, state: null };

  if (supabase.isActive()) {
    persistSyncEvent(event, ts).catch((err) =>
      console.warn('SyncState update warning:', err.message)
    );
  }
}

app.set('broadcast', broadcast);

app.get('/api/sync', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const since = Number(req.query.since);
  if (supabase.isActive()) {
    try {
      const state = await readSupabaseSyncStateCoalesced();
      const events = Number.isSafeInteger(since)
        ? (state.events || []).filter((event) => Number(event.version) > since)
        : [];
      return res.json({
        version: Number(state.version || 1),
        lastEvent: state.last_event || { event: 'init', version: Number(state.version || 1) },
        events
      });
    } catch (err) {
      console.warn('SyncState read warning:', err.message);
    }
  }
  const events = Number.isSafeInteger(since)
    ? syncEventHistory.filter((event) => event.version > since)
    : [];
  res.json({ version: syncVersion, lastEvent: lastSyncEvent, events });
});

app.get('/api/health', async (_req, res) => {
  let version = syncVersion;
  if (supabase.isActive()) {
    const state = await supabase
      .selectOne('sync_state', { select: 'version', filters: ['id=eq.global'] })
      .catch(() => null);
    if (state?.version) version = Number(state.version);
  }
  res.json({
    status: 'ok',
    service: 'Radha Swami API',
    storageMode: getStorageMode(),
    supabase: await supabase.getStatus(),
    syncVersion: version,
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/whatsapp', whatsappRoutes);
chatRoutes.setBroadcast(broadcast);
app.use('/api/chat', chatRoutes);

function getSafeSiteOrigin(req) {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const safeHost = /^[A-Za-z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : 'radhaswamisweets.in';
  const proto = req.secure || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${proto}://${safeHost}`;
}

app.get('/robots.txt', (req, res) => {
  const origin = getSafeSiteOrigin(req);
  res.set('Content-Type', 'text/plain; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600, s-maxage=3600');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin-app/',
      'Disallow: /api/',
      `Sitemap: ${origin}/sitemap.xml`
    ].join('\n')
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = getSafeSiteOrigin(req);
  const lastmod = new Date().toISOString().slice(0, 10);
  const pages = [
    { loc: '/', changefreq: 'daily', priority: '1.0' },
    { loc: '/about', changefreq: 'weekly', priority: '0.9' },
    { loc: '/privacy-policy', changefreq: 'monthly', priority: '0.4' },
    { loc: '/terms', changefreq: 'monthly', priority: '0.4' },
    { loc: '/refund-policy', changefreq: 'monthly', priority: '0.4' },
    { loc: '/delivery-policy', changefreq: 'monthly', priority: '0.4' }
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...pages.map(
      (p) =>
        `  <url>\n    <loc>${origin}${p.loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>`
    ),
    '</urlset>'
  ].join('\n');
  res.set('Content-Type', 'application/xml; charset=utf-8');
  res.set('Cache-Control', 'public, max-age=3600, s-maxage=3600');
  res.send(xml);
});

// Serve Admin Dashboard build at /admin-app (and /admin convenience redirect)
const adminNestedDistPath = path.join(__dirname, '..', 'admin-dashboard', 'dist', 'admin-app');
const adminDistPath = fs.existsSync(path.join(adminNestedDistPath, 'index.html'))
  ? adminNestedDistPath
  : path.join(__dirname, '..', 'admin-dashboard', 'dist');
app.get('/admin', (_req, res) => res.redirect('/admin-app/'));
app.use('/admin-app', express.static(adminDistPath));
app.get('/admin-app/*', (_req, res) => {
  const adminIndex = path.join(adminDistPath, 'index.html');
  if (fs.existsSync(adminIndex)) {
    return res.sendFile(adminIndex);
  }
  res.status(404).send('Admin Dashboard bundle not found.');
});

// Serve Customer Website build at / on port 5000 so port 5000 preview renders the full app
const customerDistPath = path.join(__dirname, '..', 'customer-frontend', 'dist');
app.use(express.static(customerDistPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
    return next();
  }
  const customerIndex = path.join(customerDistPath, 'index.html');
  if (fs.existsSync(customerIndex)) {
    return res.sendFile(customerIndex);
  }
  res.status(200).send('Radha Swami Server Running');
});

app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large.' });
  }
  const status = Number(err?.status) >= 400 && Number(err?.status) < 500 ? Number(err.status) : 500;
  console.error('Unhandled API error:', err?.message || err);
  return res.status(status).json({
    error: status >= 500 ? 'Internal server error. Please try again.' : err.message
  });
});

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';

if (require.main === module) {
  ensureInitialized().then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`🚀 Radha Swami Full-Stack App & API Server running on http://${HOST}:${PORT}`);
    });
  });
}

app.ensureInitialized = ensureInitialized;
module.exports = app;
