// Run: node test/supabaseStore.test.js (spawns local mock Supabase PostgREST server over HTTP)
const assert = require('assert');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');

function parseFilterExpr(expr) {
  const m = expr.match(/^([^.]+)\.(eq|neq|ilike|is)\.(.+)$/);
  if (!m) return null;
  let [, col, op, raw] = m;
  if (raw.startsWith('"') && raw.endsWith('"')) {
    raw = raw.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return { col, op, val: raw };
}

function splitTopLevelCommas(str) {
  const parts = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"' && str[i - 1] !== '\\') inQuotes = !inQuotes;
    if (ch === ',' && !inQuotes) {
      parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

function matchesExpr(row, { col, op, val }) {
  const actual = row[col];
  if (op === 'eq') return String(actual ?? '') === String(val);
  if (op === 'neq') return String(actual ?? '') !== String(val);
  if (op === 'is') return String(Boolean(actual)) === String(val);
  if (op === 'ilike') {
    const escaped = String(val)
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(String(actual ?? ''));
  }
  return true;
}

function applyFilters(rows, searchParams) {
  let list = [...rows];
  for (const [k, v] of searchParams.entries()) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
    if (k === 'or') {
      const inner = v.replace(/^\(/, '').replace(/\)$/, '');
      const clauses = splitTopLevelCommas(inner).map(parseFilterExpr).filter(Boolean);
      list = list.filter((row) => clauses.some((c) => matchesExpr(row, c)));
    } else {
      const m = v.match(/^(eq|neq|ilike|is)\.(.+)$/);
      if (m) list = list.filter((row) => matchesExpr(row, { col: k, op: m[1], val: m[2] }));
    }
  }
  const order = searchParams.get('order');
  if (order) {
    const [col, dir] = order.split('.');
    list.sort((a, b) => {
      const av = String(a[col] || '');
      const bv = String(b[col] || '');
      return dir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
    });
  }
  const limit = searchParams.get('limit');
  if (limit) list = list.slice(0, Number(limit));
  return list;
}

function startMockSupabaseServer() {
  const tables = new Map();
  let schemaCreated = false;
  const keyMap = {
    products: 'id',
    coupons: 'id',
    delivery_config: 'id',
    users: 'id',
    orders: 'id',
    reviews: 'id',
    checkout_sessions: 'gateway_order_id',
    sync_state: 'id',
    chat_data: 'id'
  };
  const uniqueCols = {
    coupons: ['code'],
    users: ['email'],
    orders: ['order_number'],
    checkout_sessions: ['gateway_order_id']
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const body = rawBody ? JSON.parse(rawBody) : null;
      const u = new URL(req.url, 'http://127.0.0.1');

      res.setHeader('Content-Type', 'application/json');

      if (u.pathname === '/rest/v1/' || u.pathname === '/rest/v1') {
        const paths = { '/': {} };
        if (schemaCreated) {
          for (const t of Object.keys(keyMap)) paths[`/${t}`] = {};
        }
        return res.end(JSON.stringify({ paths }));
      }

      if (u.pathname === '/rest/v1/rpc/bump_sync_state') {
        if (!schemaCreated) {
          res.statusCode = 404;
          return res.end(JSON.stringify({ code: 'PGRST205', message: 'schema not created' }));
        }
        const rows = tables.get('sync_state') || [];
        let row = rows.find((r) => r.id === 'global');
        if (!row) {
          row = { id: 'global', version: 1, last_event: { event: 'init', version: 1 }, events: [] };
          rows.push(row);
          tables.set('sync_state', rows);
        }
        row.version += 1;
        row.last_event = { event: body.p_event, version: row.version, timestamp: body.p_timestamp };
        row.events = [...(row.events || []), row.last_event].slice(-50);
        return res.end(JSON.stringify([{ version: row.version, last_event: row.last_event, events: row.events }]));
      }

      const m = u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
      if (!m || !keyMap[m[1]]) {
        res.statusCode = 404;
        return res.end(JSON.stringify({ code: 'PGRST205', message: 'Not found' }));
      }
      if (!schemaCreated) {
        res.statusCode = 404;
        return res.end(
          JSON.stringify({ code: 'PGRST205', message: `Could not find the table 'public.${m[1]}'` })
        );
      }

      const table = m[1];
      const rows = tables.get(table) || [];
      tables.set(table, rows);

      if (req.method === 'GET') {
        return res.end(JSON.stringify(applyFilters(rows, u.searchParams)));
      }

      if (req.method === 'POST') {
        const items = Array.isArray(body) ? body : [body];
        const pk = u.searchParams.get('on_conflict') || keyMap[table];
        const upsert = String(req.headers.prefer || '').includes('merge-duplicates');
        const out = [];
        for (const item of items) {
          if (!upsert) {
            for (const uCol of uniqueCols[table] || []) {
              if (item[uCol] !== null && item[uCol] !== undefined && rows.some((r) => r[uCol] === item[uCol])) {
                res.statusCode = 409;
                return res.end(JSON.stringify({ code: '23505', message: `duplicate ${uCol}` }));
              }
            }
          }
          const idx = rows.findIndex((r) => r[pk] === item[pk]);
          if (idx > -1 && upsert) {
            rows[idx] = { ...rows[idx], ...item };
            out.push(rows[idx]);
          } else {
            const created = { ...item };
            rows.push(created);
            out.push(created);
          }
        }
        return res.end(JSON.stringify(out));
      }

      if (req.method === 'PATCH') {
        const matches = applyFilters(rows, u.searchParams);
        const updated = [];
        for (const row of matches) {
          Object.assign(row, body);
          updated.push({ ...row });
        }
        return res.end(JSON.stringify(updated));
      }

      if (req.method === 'DELETE') {
        const matches = applyFilters(rows, u.searchParams);
        const toDelete = new Set(matches);
        tables.set(table, rows.filter((r) => !toDelete.has(r)));
        return res.end(JSON.stringify(matches));
      }

      res.statusCode = 405;
      res.end('{}');
    });
  });

  return {
    enableSchema: () => {
      schemaCreated = true;
    },
    tables,
    listen: () =>
      new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          resolve(`http://127.0.0.1:${port}`);
        });
      }),
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

async function apiReq(baseUrl, method, urlPath, body = null, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  const mockSupabase = startMockSupabaseServer();
  const supaUrl = await mockSupabase.listen();

  const tempJsonFile = path.join(os.tmpdir(), 'radha-swami-database.json');
  delete process.env.DB_DATA_FILE;
  process.env.VERCEL = '1';
  process.env.CHAT_DATA_FILE = '';
  process.env.SUPABASE_URL = supaUrl;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_mock_test_key';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_mock_test_key';
  process.env.JWT_SECRET = 'test_jwt_secret_supabase_123456';

  const app = require('../server');
  const apiServer = http.createServer(app);
  await new Promise((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${apiServer.address().port}`;

  try {
    // 1. Before schema.sql is run, health reports supabase-schema-pending cleanly
    const healthPending = await apiReq(baseUrl, 'GET', '/api/health');
    assert.strictEqual(healthPending.status, 200);
    assert.strictEqual(healthPending.data.storageMode, 'supabase-schema-pending');
    assert.strictEqual(healthPending.data.supabase.connected, true);
    assert.strictEqual(healthPending.data.supabase.tablesReady, false);

    // 2. Enable tables (simulates user running backend/supabase/schema.sql) and verify auto-recovery
    mockSupabase.enableSchema();
    // Force immediate retry by setting env/re-waiting past retry window? Check /api/products right after 5.1s or trigger initDataStore
    const store = require('../services/store');
    await store.initDataStore();

    const healthReady = await apiReq(baseUrl, 'GET', '/api/health');
    assert.strictEqual(healthReady.status, 200);
    assert.strictEqual(healthReady.data.storageMode, 'supabase');
    assert.strictEqual(healthReady.data.supabase.tablesReady, true);

    // Verify 17 products & 3 coupons seeded in Supabase tables
    const prods = await apiReq(baseUrl, 'GET', '/api/products');
    assert.strictEqual(prods.status, 200);
    assert.strictEqual(prods.data.products.length, 17);
    assert.strictEqual(mockSupabase.tables.get('products').length, 17);
    assert.strictEqual(mockSupabase.tables.get('coupons').length, 3);

    // 3. Phone-only signup + COD order + account history + admin Accept -> Prepare -> Dispatch -> OTP Deliver
    const cust = await apiReq(baseUrl, 'POST', '/api/auth/signup', {
      name: 'Ritik',
      phone: '6266324835',
      password: 'password123'
    });
    assert.strictEqual(cust.status, 201);

    const kaju = prods.data.products.find((p) => p.name.includes('Kaju Katli'));
    const ordRes = await apiReq(
      baseUrl,
      'POST',
      '/api/orders',
      {
        items: [{ productId: kaju._id, name: kaju.name, variant: '250g', quantity: 2 }],
        deliveryAddress: { label: 'Home', street: 'Sirmour Chowk', city: 'Rewa', pincode: '486001', lat: 24.5315, lng: 81.2942 },
        paymentMethod: 'Cash on Delivery'
      },
      { Authorization: `Bearer ${cust.data.token}` }
    );
    assert.strictEqual(ordRes.status, 201);
    const otp = ordRes.data.order.deliveryOtp;
    assert.match(String(otp), /^\d{4}$/);

    // Account order history returns order by customer phone/id from Supabase
    const histRes = await apiReq(baseUrl, 'GET', '/api/orders', null, {
      Authorization: `Bearer ${cust.data.token}`
    });
    assert.strictEqual(histRes.status, 200);
    assert.strictEqual(histRes.data.orders.length, 1);
    assert.strictEqual(histRes.data.orders[0].orderNumber, ordRes.data.order.orderNumber);

    // Admin advances stages + OTP delivery + verifies sync version bumped in Supabase
    const adm = await apiReq(baseUrl, 'POST', '/api/auth/admin-login', { password: '12345678' });
    assert.strictEqual(adm.status, 200);
    for (const st of ['Accepted', 'Preparing', 'Out for Delivery']) {
      const r = await apiReq(
        baseUrl,
        'PATCH',
        `/api/orders/${ordRes.data.order._id}/status`,
        { status: st },
        { Authorization: `Bearer ${adm.data.token}` }
      );
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.data.order.status, st);
    }
    const deliv = await apiReq(
      baseUrl,
      'PATCH',
      `/api/orders/${ordRes.data.order._id}/status`,
      { status: 'Delivered', deliveryOtp: otp },
      { Authorization: `Bearer ${adm.data.token}` }
    );
    assert.strictEqual(deliv.status, 200);
    assert.strictEqual(deliv.data.order.deliveryOtpVerified, true);

    const syncRes = await apiReq(baseUrl, 'GET', '/api/sync');
    assert.ok(syncRes.data.version > 1);

    // 4. Review updates Supabase product rating
    const revRes = await apiReq(
      baseUrl,
      'POST',
      '/api/reviews',
      { productId: kaju._id, productName: kaju.name, rating: 4, comment: 'Fresh!' },
      { Authorization: `Bearer ${cust.data.token}` }
    );
    assert.strictEqual(revRes.status, 201);
    const updatedKaju = mockSupabase.tables.get('products').find((p) => p.id === kaju._id);
    assert.strictEqual(updatedKaju.review_count, 1);
    assert.strictEqual(updatedKaju.rating, 4);

    // 5. Chat cancellation request saved in Supabase chat_data table
    const chatRes = await apiReq(baseUrl, 'POST', '/api/chat/message', {
      sessionId: 'supa-chat-session-1',
      message: `cancel ${ordRes.data.order.orderNumber}`
    });
    assert.strictEqual(chatRes.status, 200);

    console.log('all supabase integration tests passed');
  } finally {
    await new Promise((resolve) => apiServer.close(resolve));
    await mockSupabase.close();
    for (const f of [tempJsonFile, path.join(__dirname, '..', 'data', 'database.json')]) {
      try {
        if (fs.existsSync(f) && f === tempJsonFile) fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
