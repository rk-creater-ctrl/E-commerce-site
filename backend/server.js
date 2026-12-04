const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const fs = require('fs');
const http = require('http');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { initDataStore, getStorageMode } = require('./services/store');
const SyncState = require('./models/SyncState');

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

let initPromise = null;
async function ensureInitialized() {
  if (!initPromise) {
    initPromise = initDataStore().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Auth-Token', 'X-Admin-Token', 'X-Order-Tracking-Token']
  })
);
app.use(express.json({ limit: '5mb' }));

// Ensure database/store is initialized on every request (for serverless cold starts)
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (err) {
    next(err);
  }
});

// Static food photography served to both Customer Website & Admin Dashboard
app.use('/uploads', express.static(path.join(__dirname, 'public')));

// Monotonic sync counter for real-time 2-way storefront <-> admin updates
let syncVersion = 1;
let lastSyncEvent = { event: 'init', version: 1, timestamp: Date.now() };
const syncEventHistory = [];

function broadcast(event, _payload = {}) {
  syncVersion += 1;
  lastSyncEvent = { event, version: syncVersion, timestamp: Date.now() };
  syncEventHistory.push(lastSyncEvent);
  if (syncEventHistory.length > 100) syncEventHistory.shift();

  if (mongoose.connection.readyState === 1) {
    SyncState.findByIdAndUpdate(
      'global',
      {
        $inc: { version: 1 },
        $set: { lastEvent: { event, timestamp: lastSyncEvent.timestamp } },
        $push: { events: { $each: [{ event, timestamp: lastSyncEvent.timestamp }], $slice: -50 } }
      },
      { upsert: true, new: true }
    )
      .then((doc) => {
        if (!doc) return;
        const v = doc.version;
        const ts = doc.lastEvent?.timestamp || Date.now();
        return SyncState.updateOne(
          { _id: 'global', version: v },
          {
            $set: {
              lastEvent: { event, version: v, timestamp: ts },
              [`events.${Math.max(0, (doc.events?.length || 1) - 1)}.version`]: v
            }
          }
        );
      })
      .catch((err) => console.warn('SyncState update warning:', err.message));
  }
}

app.set('broadcast', broadcast);

app.get('/api/sync', async (req, res) => {
  const since = Number(req.query.since);
  if (mongoose.connection.readyState === 1) {
    try {
      let state = await SyncState.findById('global').lean();
      if (!state) {
        state = { version: 1, lastEvent: { event: 'init', version: 1, timestamp: Date.now() }, events: [] };
      }
      const events = Number.isSafeInteger(since)
        ? (state.events || []).filter((event) => Number(event.version) > since)
        : [];
      return res.json({
        version: state.version || 1,
        lastEvent: state.lastEvent || { event: 'init', version: state.version || 1 },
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
  if (mongoose.connection.readyState === 1) {
    const state = await SyncState.findById('global').lean().catch(() => null);
    if (state?.version) version = state.version;
  }
  res.json({
    status: 'ok',
    service: 'Radha Swami API',
    storageMode: getStorageMode(),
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
