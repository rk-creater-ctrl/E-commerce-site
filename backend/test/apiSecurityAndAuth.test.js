// Run: node test/apiSecurityAndAuth.test.js (isolated temp JSON DB)
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');

const tempDbFile = path.join(os.tmpdir(), `radha-swami-test-${Date.now()}.json`);
process.env.DB_DATA_FILE = tempDbFile;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SECRET_KEY = '';
process.env.JWT_SECRET = 'test_jwt_secret_1234567890';

const store = require('../services/store');
const authRoutes = require('../routes/authRoutes');
const orderRoutes = require('../routes/orderRoutes');
const productRoutes = require('../routes/productRoutes');
const { router: deliveryRoutes } = require('../routes/deliveryRoutes');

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
  app.use('/api/delivery', deliveryRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Phone-only customer signup & login
    const phoneSignup = await request(baseUrl, 'POST', '/api/auth/signup', {
      name: 'Phone Customer',
      phone: '9876543211',
      password: 'password123'
    });
    assert.strictEqual(phoneSignup.status, 201);
    assert.ok(phoneSignup.data.token);
    assert.strictEqual(phoneSignup.data.user.role, 'customer');
    assert.strictEqual(phoneSignup.data.user.phone, '9876543211');

    const phoneLogin = await request(baseUrl, 'POST', '/api/auth/login', {
      identifier: '+91 98765-43211',
      password: 'password123'
    });
    assert.strictEqual(phoneLogin.status, 200);
    assert.ok(phoneLogin.data.token);

    const meRes = await request(baseUrl, 'GET', '/api/auth/me', null, {
      Authorization: `Bearer ${phoneLogin.data.token}`
    });
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.data.user.phone, '9876543211');

    const profileUpdate = await request(
      baseUrl,
      'PUT',
      '/api/auth/profile',
      {
        name: 'Updated Customer',
        phone: '9876543211',
        savedAddress: { street: '42 Civil Lines', landmark: 'Near Park', city: 'Rewa', pincode: '486001' }
      },
      { Authorization: `Bearer ${phoneLogin.data.token}` }
    );
    assert.strictEqual(profileUpdate.status, 200);
    assert.strictEqual(profileUpdate.data.user.name, 'Updated Customer');
    assert.strictEqual(profileUpdate.data.user.savedAddress.street, '42 Civil Lines');
    assert.ok(profileUpdate.data.token);

    const badMe = await request(baseUrl, 'GET', '/api/auth/me', null, {
      Authorization: 'Bearer invalid.jwt.token'
    });
    assert.strictEqual(badMe.status, 401);

    // 2. Email customer signup & admin signup
    const cust2 = await request(baseUrl, 'POST', '/api/auth/signup', {
      name: 'Email Customer',
      email: 'buyer@example.com',
      phone: '9876543212',
      password: 'password123'
    });
    assert.strictEqual(cust2.status, 201);

    const adminSignup = await request(baseUrl, 'POST', '/api/auth/signup', {
      name: 'Admin User',
      email: 'admin@shreemithai.com',
      phone: '9876543210',
      password: 'adminpassword123'
    });
    assert.strictEqual(adminSignup.status, 201);
    assert.strictEqual(adminSignup.data.user.role, 'admin');

    // 2b. Password-only admin login (initial 12345678) & password change
    const badAdminLogin = await request(baseUrl, 'POST', '/api/auth/admin-login', {
      password: 'wrongpassword'
    });
    assert.strictEqual(badAdminLogin.status, 401);

    const adminLogin = await request(baseUrl, 'POST', '/api/auth/admin-login', {
      password: '12345678'
    });
    assert.strictEqual(adminLogin.status, 200);
    assert.strictEqual(adminLogin.data.user.role, 'admin');
    assert.ok(adminLogin.data.token);

    const anonDeliveryCfgRes = await request(baseUrl, 'GET', '/api/delivery');
    assert.strictEqual(anonDeliveryCfgRes.status, 401);

    const deliveryCfgRes = await request(baseUrl, 'GET', '/api/delivery', null, {
      Authorization: `Bearer ${adminLogin.data.token}`
    });
    assert.strictEqual(deliveryCfgRes.status, 200);
    assert.strictEqual(deliveryCfgRes.data.config.adminPasswordHash, undefined);
    assert.strictEqual(deliveryCfgRes.data.config.adminPasswordSalt, undefined);

    const changePwdRes = await request(
      baseUrl,
      'PUT',
      '/api/auth/admin-password',
      { currentPassword: '12345678', newPassword: 'newadminpass99' },
      { Authorization: `Bearer ${adminLogin.data.token}` }
    );
    assert.strictEqual(changePwdRes.status, 200);

    const oldPwdLogin = await request(baseUrl, 'POST', '/api/auth/admin-login', {
      password: '12345678'
    });
    assert.strictEqual(oldPwdLogin.status, 401);

    const newPwdLogin = await request(baseUrl, 'POST', '/api/auth/admin-login', {
      password: 'newadminpass99'
    });
    assert.strictEqual(newPwdLogin.status, 200);
    assert.strictEqual(newPwdLogin.data.user.role, 'admin');

    const deliveryAfterPwd = await request(baseUrl, 'GET', '/api/delivery', null, {
      Authorization: `Bearer ${newPwdLogin.data.token}`
    });
    assert.strictEqual(deliveryAfterPwd.status, 200);
    assert.strictEqual(deliveryAfterPwd.data.config.adminPasswordHash, undefined);

    // 3. POST /api/auth/config must require admin
    const anonConfig = await request(baseUrl, 'POST', '/api/auth/config', {
      googleClientId: '123.apps.googleusercontent.com'
    });
    assert.strictEqual(anonConfig.status, 401);

    const custConfig = await request(
      baseUrl,
      'POST',
      '/api/auth/config',
      { googleClientId: '123.apps.googleusercontent.com' },
      { Authorization: `Bearer ${cust2.data.token}` }
    );
    assert.strictEqual(custConfig.status, 403);

    // 4. GET /api/orders and POST /api/orders require auth and isolate orders per customer
    const anonOrders = await request(baseUrl, 'GET', '/api/orders');
    assert.strictEqual(anonOrders.status, 401);

    const anonCreateOrder = await request(baseUrl, 'POST', '/api/orders', {
      items: [],
      paymentMethod: 'Cash on Delivery'
    });
    assert.strictEqual(anonCreateOrder.status, 401);

    // 5. COD order ignores tampered unitPrice and uses catalog price
    const productsRes = await request(baseUrl, 'GET', '/api/products');
    const firstProd = productsRes.data.products[0];
    const [variantKey, realPrice] = Object.entries(firstProd.prices).find(([, v]) => v > 0);

    const codOrder = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        user: { id: 'spoofed-id', email: 'victim@example.com', name: 'Spoofer' },
        items: [
          {
            productId: firstProd._id,
            name: firstProd.name,
            variant: variantKey,
            unitPrice: 1, // tampered client price!
            quantity: 2
          }
        ],
        deliveryAddress: {
          label: 'Home',
          street: '12 Station Road',
          city: 'Rewa',
          pincode: '486001',
          lat: 24.5445,
          lng: 81.3095
        },
        paymentMethod: 'Cash on Delivery'
      },
      { Authorization: `Bearer ${phoneLogin.data.token}` }
    );
    assert.strictEqual(codOrder.status, 201);
    assert.strictEqual(codOrder.data.order.subtotal, realPrice * 2);
    assert.strictEqual(codOrder.data.order.items[0].unitPrice, realPrice);
    assert.strictEqual(codOrder.data.order.user.id, phoneLogin.data.user._id);
    assert.strictEqual(codOrder.data.order.user.email, '');

    // Stale cart productId (e.g. across serverless seed resets) still resolves by name & enforces real price
    const staleIdOrder = await request(
      baseUrl,
      'POST',
      '/api/orders',
      {
        items: [{ productId: 'stale-old-id', name: firstProd.name, variant: variantKey, unitPrice: 1, quantity: 1 }],
        deliveryAddress: { label: 'Home', street: '12 Station Road', city: 'Rewa', pincode: '486001', lat: 24.5445, lng: 81.3095 },
        paymentMethod: 'Cash on Delivery'
      },
      { Authorization: `Bearer ${cust2.data.token}` }
    );
    assert.strictEqual(staleIdOrder.status, 201);
    assert.strictEqual(staleIdOrder.data.order.items[0].productId, firstProd._id);
    assert.strictEqual(staleIdOrder.data.order.subtotal, realPrice);

    const orderNum = codOrder.data.order.orderNumber;
    const orderId = codOrder.data.order._id;
    const trackingToken = codOrder.data.customerTrackingToken;
    const customerPin = codOrder.data.order.deliveryOtp;
    assert.ok(trackingToken);
    assert.match(String(customerPin), /^\d{4}$/);

    // Admin order list hides secret PIN from admin/delivery view but exposes hasDeliveryOtp
    const adminOrders = await request(baseUrl, 'GET', '/api/orders', null, {
      Authorization: `Bearer ${newPwdLogin.data.token}`
    });
    assert.strictEqual(adminOrders.status, 200);
    const adminOrder = adminOrders.data.orders.find((o) => o.orderNumber === orderNum);
    assert.ok(adminOrder);
    assert.strictEqual(adminOrder.deliveryOtp, undefined);
    assert.strictEqual(adminOrder.hasDeliveryOtp, true);

    // Admin advances order through Accepted -> Preparing -> Out for Delivery
    for (const stage of ['Accepted', 'Preparing', 'Out for Delivery']) {
      const stageRes = await request(
        baseUrl,
        'PATCH',
        `/api/orders/${orderId}/status`,
        { status: stage },
        { Authorization: `Bearer ${newPwdLogin.data.token}` }
      );
      assert.strictEqual(stageRes.status, 200);
      assert.strictEqual(stageRes.data.order.status, stage);
    }

    // Phone-only user sees Accepted/Active order & Delivery OTP in account history
    const acceptedPhoneOrders = await request(baseUrl, 'GET', '/api/orders', null, {
      Authorization: `Bearer ${phoneLogin.data.token}`
    });
    assert.strictEqual(acceptedPhoneOrders.status, 200);
    assert.strictEqual(acceptedPhoneOrders.data.orders[0].status, 'Out for Delivery');
    assert.strictEqual(acceptedPhoneOrders.data.orders[0].deliveryOtp, customerPin);

    // Completing order without or with wrong delivery PIN is rejected
    const missingPinRes = await request(
      baseUrl,
      'PATCH',
      `/api/orders/${orderId}/status`,
      { status: 'Delivered' },
      { Authorization: `Bearer ${newPwdLogin.data.token}` }
    );
    assert.strictEqual(missingPinRes.status, 400);

    const wrongPinRes = await request(
      baseUrl,
      'PATCH',
      `/api/orders/${orderId}/status`,
      { status: 'Delivered', deliveryOtp: customerPin === '0000' ? '9999' : '0000' },
      { Authorization: `Bearer ${newPwdLogin.data.token}` }
    );
    assert.strictEqual(wrongPinRes.status, 400);

    // Completing order with the customer's 4-digit delivery PIN succeeds
    const validPinRes = await request(
      baseUrl,
      'PATCH',
      `/api/orders/${orderId}/status`,
      { status: 'Delivered', deliveryOtp: customerPin },
      { Authorization: `Bearer ${newPwdLogin.data.token}` }
    );
    assert.strictEqual(validPinRes.status, 200);
    assert.strictEqual(validPinRes.data.order.status, 'Delivered');
    assert.strictEqual(validPinRes.data.order.deliveryOtpVerified, true);

    // Phone-only user sees their own order; email user does not
    const phoneOrders = await request(baseUrl, 'GET', '/api/orders', null, {
      Authorization: `Bearer ${phoneLogin.data.token}`
    });
    assert.strictEqual(phoneOrders.status, 200);
    assert.strictEqual(phoneOrders.data.orders.length, 1);
    assert.strictEqual(phoneOrders.data.orders[0].orderNumber, orderNum);

    // Stale-ID order went to cust2 (1 order); email user now has only that order
    const cust2Orders = await request(baseUrl, 'GET', '/api/orders', null, {
      Authorization: `Bearer ${cust2.data.token}`
    });
    assert.strictEqual(cust2Orders.status, 200);
    assert.strictEqual(cust2Orders.data.orders.length, 1);

    // 6. Track endpoint blocks unauthorized access & handles multi-byte UTF-8 token safely
    const anonTrack = await request(baseUrl, 'GET', `/api/orders/track/${orderNum}`);
    assert.strictEqual(anonTrack.status, 403);

    const otherUserTrack = await request(baseUrl, 'GET', `/api/orders/track/${orderNum}`, null, {
      Authorization: `Bearer ${cust2.data.token}`
    });
    assert.strictEqual(otherUserTrack.status, 403);

    const utf8TokenTrack = await request(baseUrl, 'GET', `/api/orders/track/${orderNum}`, null, {
      'X-Order-Tracking-Token': 'é'.repeat(64)
    });
    assert.strictEqual(utf8TokenTrack.status, 403);

    const validTokenTrack = await request(baseUrl, 'GET', `/api/orders/track/${orderNum}`, null, {
      'X-Order-Tracking-Token': trackingToken
    });
    assert.strictEqual(validTokenTrack.status, 200);
    assert.strictEqual(validTokenTrack.data.order.orderNumber, orderNum);

    const ownerTrack = await request(baseUrl, 'GET', `/api/orders/track/${orderNum}`, null, {
      Authorization: `Bearer ${phoneLogin.data.token}`
    });
    assert.strictEqual(ownerTrack.status, 200);

    // 7. Customer order cancellation rules & authorization
    const staleOrderId = staleIdOrder.data.order._id;
    const staleOrderNum = staleIdOrder.data.order.orderNumber;

    // Anonymous or wrong user cannot cancel someone else's order
    const anonCancel = await request(baseUrl, 'POST', `/api/orders/${staleOrderNum}/cancel`, {
      reason: 'Not mine'
    });
    assert.strictEqual(anonCancel.status, 403);

    const otherCancel = await request(
      baseUrl,
      'POST',
      `/api/orders/${staleOrderId}/cancel`,
      { reason: 'Trying another account' },
      { Authorization: `Bearer ${phoneLogin.data.token}` }
    );
    assert.strictEqual(otherCancel.status, 403);

    // Delivered order cannot be cancelled by customer
    const deliveredCancel = await request(
      baseUrl,
      'POST',
      `/api/orders/${orderId}/cancel`,
      { reason: 'Too late' },
      { Authorization: `Bearer ${phoneLogin.data.token}` }
    );
    assert.strictEqual(deliveredCancel.status, 409);

    // Owner CAN cancel Pending/Accepted order with reason
    const ownerCancel = await request(
      baseUrl,
      'POST',
      `/api/orders/${staleOrderId}/cancel`,
      { reason: 'Ordered wrong box size' },
      { Authorization: `Bearer ${cust2.data.token}` }
    );
    assert.strictEqual(ownerCancel.status, 200);
    assert.strictEqual(ownerCancel.data.order.status, 'Cancelled');
    assert.ok(
      ownerCancel.data.order.statusHistory.some(
        (h) => h.status === 'Cancelled' && String(h.note || '').includes('Ordered wrong box size')
      )
    );

    // Cancelling an already-cancelled order returns 409
    const duplicateCancel = await request(
      baseUrl,
      'POST',
      `/api/orders/${staleOrderNum}/cancel`,
      { reason: 'Again' },
      { Authorization: `Bearer ${cust2.data.token}` }
    );
    assert.strictEqual(duplicateCancel.status, 409);

    console.log('all api security and auth tests passed');
  } finally {
    server.close();
    try {
      fs.unlinkSync(tempDbFile);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
