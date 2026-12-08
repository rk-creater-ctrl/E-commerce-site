// Run: node test/analyticsRevenue.test.js (verifies revenue is only counted on Delivered orders)
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');

const tempDbFile = path.join(os.tmpdir(), `radha-swami-revenue-${Date.now()}.json`);
process.env.DB_DATA_FILE = tempDbFile;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SECRET_KEY = '';
process.env.JWT_SECRET = 'test_jwt_secret_revenue_12345';

const store = require('../services/store');
const authRoutes = require('../routes/authRoutes');
const orderRoutes = require('../routes/orderRoutes');
const productRoutes = require('../routes/productRoutes');
const analyticsRoutes = require('../routes/analyticsRoutes');

async function request(baseUrl, method, urlPath, body = null, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  await store.initDataStore();
  assert.strictEqual(store.getStorageMode(), 'persistent-json-db');

  const app = express();
  app.use(express.json());
  app.set('broadcast', () => {});
  app.use('/api/auth', authRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/analytics', analyticsRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const prodRes = await request(baseUrl, 'GET', '/api/products');
    assert.strictEqual(prodRes.status, 200);
    const product = prodRes.data.products[0];
    assert.ok(product?._id);

    const customerSignup = await request(baseUrl, 'POST', '/api/auth/signup', {
      name: 'Revenue Buyer',
      phone: '9876501234',
      password: 'password123'
    });
    assert.strictEqual(customerSignup.status, 201);
    const custHeaders = { Authorization: `Bearer ${customerSignup.data.token}` };

    const adminLogin = await request(baseUrl, 'POST', '/api/auth/admin-login', {
      password: process.env.ADMIN_PASSWORD || '12345678'
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminHeaders = { Authorization: `Bearer ${adminLogin.data.token}` };

    // 1. Place order -> Pending (revenue must stay 0)
    const createOrderRes = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        items: [{ productId: product._id, variant: '500g', quantity: 1 }],
        deliveryAddress: {
          label: 'Home',
          street: 'Sirmour Chowk',
          city: 'Rewa',
          pincode: '486001',
          lat: 24.535,
          lng: 81.298
        },
        distanceKm: 1.5,
        paymentMethod: 'Cash on Delivery',
        customerPhone: '9876501234'
      },
      custHeaders
    );
    assert.strictEqual(createOrderRes.status, 201);
    const order = createOrderRes.data.order;
    const trackingToken = createOrderRes.data.customerTrackingToken;
    assert.ok(Number(order.totalAmount) > 0);

    const checkAnalyticsZero = async () => {
      const a = await request(baseUrl, 'GET', '/api/analytics', null, adminHeaders);
      assert.strictEqual(a.status, 200);
      assert.strictEqual(a.data.kpis.todayRevenue, 0);
      assert.strictEqual(a.data.kpis.totalRevenue, 0);
      assert.strictEqual(a.data.kpis.todayOrderCount, 0);
      assert.strictEqual(a.data.kpis.deliveredOrderCount, 0);
      assert.strictEqual(a.data.kpis.avgOrderValue, 0);
      assert.strictEqual(a.data.kpis.liveOrderCount, 1);
      assert.ok(a.data.weeklySeries.every((d) => d.revenue === 0 && d.orders === 0));
      assert.strictEqual(a.data.topProducts.length, 0);
      assert.strictEqual(a.data.categoryBreakdown.length, 0);

      const c = await request(baseUrl, 'GET', '/api/auth/customers', null, adminHeaders);
      assert.strictEqual(c.status, 200);
      const buyer = c.data.customers.find((u) => u.phone === '9876501234');
      assert.ok(buyer);
      assert.strictEqual(buyer.totalSpent, 0);
    };

    await checkAnalyticsZero();

    // 2. Advance through Accepted, Preparing, Out for Delivery -> revenue must STILL stay 0
    for (const status of ['Accepted', 'Preparing', 'Out for Delivery']) {
      const stRes = await request(
        baseUrl,
        'PATCH',
        `/api/orders/${order._id}/status`,
        { status },
        adminHeaders
      );
      assert.strictEqual(stRes.status, 200);
      await checkAnalyticsZero();
    }

    // Read unlocked OTP from customer tracker
    const trackRes = await request(
      baseUrl,
      'GET',
      `/api/orders/track/${order.orderNumber}`,
      null,
      { 'X-Order-Tracking-Token': trackingToken }
    );
    assert.strictEqual(trackRes.status, 200);
    const otp = trackRes.data.order.deliveryOtp;
    assert.match(otp, /^\d{4}$/);

    // 3. Deliver with OTP -> revenue MUST now reflect order.totalAmount
    const deliveredRes = await request(
      baseUrl,
      'PATCH',
      `/api/orders/${order._id}/status`,
      { status: 'Delivered', deliveryOtp: otp },
      adminHeaders
    );
    assert.strictEqual(deliveredRes.status, 200);

    const afterDeliverAnalytics = await request(baseUrl, 'GET', '/api/analytics', null, adminHeaders);
    assert.strictEqual(afterDeliverAnalytics.status, 200);
    assert.strictEqual(afterDeliverAnalytics.data.kpis.todayRevenue, order.totalAmount);
    assert.strictEqual(afterDeliverAnalytics.data.kpis.totalRevenue, order.totalAmount);
    assert.strictEqual(afterDeliverAnalytics.data.kpis.todayOrderCount, 1);
    assert.strictEqual(afterDeliverAnalytics.data.kpis.deliveredOrderCount, 1);
    assert.strictEqual(afterDeliverAnalytics.data.kpis.avgOrderValue, order.totalAmount);
    assert.strictEqual(afterDeliverAnalytics.data.kpis.liveOrderCount, 0);
    assert.strictEqual(afterDeliverAnalytics.data.weeklySeries[6].revenue, order.totalAmount);
    assert.strictEqual(afterDeliverAnalytics.data.weeklySeries[6].orders, 1);
    assert.strictEqual(afterDeliverAnalytics.data.topProducts.length, 1);
    assert.strictEqual(afterDeliverAnalytics.data.categoryBreakdown.length, 1);

    const custAfterDeliver = await request(baseUrl, 'GET', '/api/auth/customers', null, adminHeaders);
    assert.strictEqual(custAfterDeliver.status, 200);
    const buyerAfter = custAfterDeliver.data.customers.find((u) => u.phone === '9876501234');
    assert.strictEqual(buyerAfter.totalSpent, order.totalAmount);

    // 4. Second order left Pending then Cancelled -> revenue remains equal to Order 1 only
    const order2Res = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        items: [{ productId: product._id, variant: '500g', quantity: 2 }],
        deliveryAddress: {
          label: 'Home',
          street: 'Sirmour Chowk',
          city: 'Rewa',
          pincode: '486001',
          lat: 24.535,
          lng: 81.298
        },
        distanceKm: 1.5,
        paymentMethod: 'Cash on Delivery',
        customerPhone: '9876501234'
      },
      custHeaders
    );
    assert.strictEqual(order2Res.status, 201);

    await request(
      baseUrl,
      'PATCH',
      `/api/orders/${order2Res.data.order._id}/status`,
      { status: 'Cancelled' },
      adminHeaders
    );

    const finalAnalytics = await request(baseUrl, 'GET', '/api/analytics', null, adminHeaders);
    assert.strictEqual(finalAnalytics.data.kpis.todayRevenue, order.totalAmount);
    assert.strictEqual(finalAnalytics.data.kpis.totalRevenue, order.totalAmount);
    assert.strictEqual(finalAnalytics.data.kpis.deliveredOrderCount, 1);

    console.log('all analytics revenue tests passed');
  } finally {
    server.close();
    if (fs.existsSync(tempDbFile)) {
      fs.unlinkSync(tempDbFile);
    }
  }
})();
