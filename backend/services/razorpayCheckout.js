const os = require('os');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./store');
const supabase = require('./supabase');
const { computeRoadDistanceKm, calculateDeliveryBreakdown } = require('./deliveryPricing');
const { normalizeIndianPhone } = require('./whatsappNotifications');

const SESSION_TTL_MS = 15 * 60 * 1000;
const ENV_PATH = path.join(__dirname, '..', '.env');
const SESSIONS_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), 'radha-swami-checkout-sessions.json')
  : path.join(__dirname, '..', 'data', 'checkout-sessions.json');

function isSupabaseReady() {
  return supabase.isActive();
}

function rowToSession(row) {
  if (!row) return null;
  return {
    gatewayOrderId: row.gateway_order_id,
    status: row.status,
    amountPaise: Number(row.amount_paise),
    order: row.order_data,
    paymentId: row.payment_id || '',
    paymentMethod: row.payment_method || '',
    createdOrder: row.created_order || null,
    createdAt: row.created_at
  };
}

function loadSessions() {
  const map = new Map();
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return map;
    const raw = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      const cutoff = Date.now() - SESSION_TTL_MS;
      for (const [orderId, session] of Object.entries(raw)) {
        if (session && session.createdAt >= cutoff) {
          map.set(orderId, session);
        }
      }
    }
  } catch {
    // start fresh if session cache file is corrupted
  }
  return map;
}

const checkoutSessions = loadSessions();

function saveSessions() {
  try {
    fs.mkdirSync(path.dirname(SESSIONS_FILE), { recursive: true });
    const tmp = `${SESSIONS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(checkoutSessions)), 'utf8');
    fs.renameSync(tmp, SESSIONS_FILE);
  } catch (err) {
    console.warn('Could not persist checkout sessions:', err.message);
  }
}

function getCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return keyId && keySecret ? { keyId, keySecret } : null;
}

function getPublicConfig() {
  const credentials = getCredentials();
  return {
    provider: 'Razorpay',
    configured: Boolean(credentials),
    keyId: credentials?.keyId || '',
    testMode: credentials?.keyId.startsWith('rzp_test_') || false
  };
}

function updateEnvValue(content, key, value) {
  const expression = new RegExp(`^(\\s*(?:export\\s+)?${key}\\s*=).*$`, 'gm');
  const replacement = (_match, prefix) => `${prefix}${JSON.stringify(value)}`;
  if (expression.test(content)) {
    expression.lastIndex = 0;
    return content.replace(expression, replacement);
  }
  const separator = content && !content.endsWith('\n') ? '\n' : '';
  return `${content}${separator}${key}=${JSON.stringify(value)}\n`;
}

function configureCredentials({ keyId, keySecret }) {
  const nextKeyId = typeof keyId === 'string' ? keyId.trim() : '';
  const nextKeySecret = typeof keySecret === 'string' ? keySecret.trim() : '';
  const current = getCredentials();

  if (!/^rzp_(live|test)_[A-Za-z0-9]+$/.test(nextKeyId)) {
    throw new Error('Enter a valid Razorpay Key ID starting with rzp_live_ or rzp_test_.');
  }
  if (/[\r\n]/.test(nextKeySecret) || nextKeySecret.length > 200) {
    throw new Error('Enter a valid Razorpay Key Secret.');
  }
  if (!nextKeySecret && (!current || current.keyId !== nextKeyId)) {
    throw new Error('Enter the Key Secret for this Razorpay Key ID.');
  }

  const secretToSave = nextKeySecret || current.keySecret;
  if (!process.env.VERCEL) {
    const existingContent = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
    const updatedContent = updateEnvValue(
      updateEnvValue(existingContent, 'RAZORPAY_KEY_ID', nextKeyId),
      'RAZORPAY_KEY_SECRET',
      secretToSave
    );
    const temporaryPath = `${ENV_PATH}.${process.pid}.tmp`;

    try {
      fs.writeFileSync(temporaryPath, updatedContent, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(temporaryPath, ENV_PATH);
    } catch (error) {
      if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
      throw new Error(`Could not save Razorpay settings: ${error.message}`);
    }
  }

  process.env.RAZORPAY_KEY_ID = nextKeyId;
  process.env.RAZORPAY_KEY_SECRET = secretToSave;
  return getPublicConfig();
}

function pruneSessions() {
  const cutoff = Date.now() - SESSION_TTL_MS;
  let changed = false;
  for (const [orderId, session] of checkoutSessions) {
    if (session.createdAt < cutoff) {
      checkoutSessions.delete(orderId);
      changed = true;
    }
  }
  if (changed) saveSessions();
}

function verifySignature(orderId, paymentId, signature, secret) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function normalizePaymentMethod(method) {
  switch (method) {
    case 'upi':
      return 'UPI';
    case 'card':
      return 'Card';
    case 'netbanking':
      return 'Netbanking';
    default:
      return 'Razorpay';
  }
}

async function razorpayRequest(apiPath, credentials, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`https://api.razorpay.com/v1${apiPath}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString('base64')}`,
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.description || 'Razorpay request failed.');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function prepareOrder(checkout, authUser = null, { isCod = false } = {}) {
  const { items, user, couponCode, deliveryAddress } = checkout || {};
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Your cart is empty.');
  }
  if (!deliveryAddress?.street || !deliveryAddress?.city || !deliveryAddress?.pincode) {
    throw new Error('Please select a complete delivery address.');
  }

  const deliveryConfig = await store.getDeliveryConfig();
  if (!deliveryConfig.isStoreOpen) {
    throw new Error('The shop is temporarily paused for new online orders.');
  }
  if (isCod && deliveryConfig.cashOnDeliveryEnabled === false) {
    const err = new Error('Cash on Delivery is currently unavailable. Please pay online.');
    err.status = 403;
    throw err;
  }

  const allowedVariants = new Set(['piece', 'full', 'half', '250g', '500g', '1kg']);
  let cachedProducts = null;
  const normalizedItems = await Promise.all(
    items.map(async (item) => {
      const quantity = Number(item.quantity);
      if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 99 ||
        !allowedVariants.has(item.variant)
      ) {
        throw new Error('One or more cart items are invalid.');
      }
      let product = item.productId ? await store.getProductById(String(item.productId)) : null;
      if (!product && item.name) {
        if (!cachedProducts) cachedProducts = await store.getProducts();
        const targetName = String(item.name).trim().toLowerCase();
        product =
          cachedProducts.find((p) => String(p.name || '').trim().toLowerCase() === targetName) ||
          null;
      }
      const unitPrice = Number(product?.prices?.[item.variant]);
      if (!product || !product.inStock || !Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new Error(`"${item.name || 'This item'}" is currently unavailable. Please update your cart.`);
      }
      return {
        productId: String(product._id),
        name: product.name,
        image: product.image || '',
        variant: item.variant,
        variantLabel: product.portionNotes?.[item.variant] || item.variant,
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity
      };
    })
  );

  const subtotal = normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  let discountAmount = 0;
  let appliedCoupon = '';
  if (couponCode) {
    const coupon = await store.findCouponByCode(couponCode);
    if (!coupon || !coupon.isActive || new Date(coupon.validUntil) < new Date()) {
      throw new Error('The applied coupon is no longer valid.');
    }
    if (subtotal < Number(coupon.minOrderAmount || 0)) {
      throw new Error(`Minimum order of ₹${coupon.minOrderAmount} required for ${coupon.code}.`);
    }
    appliedCoupon = coupon.code;
    if (coupon.discountType === 'percentage') {
      discountAmount = Math.round((subtotal * Number(coupon.discountValue)) / 100);
      if (coupon.maxDiscount) discountAmount = Math.min(discountAmount, Number(coupon.maxDiscount));
    } else {
      discountAmount = Math.min(Number(coupon.discountValue), subtotal);
    }
  }

  const latitude = Number(deliveryAddress.lat);
  const longitude = Number(deliveryAddress.lng);
  const hasCoordinates =
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;
  const distanceKm = hasCoordinates
    ? computeRoadDistanceKm(
        Number(deliveryConfig.shopLat || 24.5315),
        Number(deliveryConfig.shopLng || 81.2942),
        latitude,
        longitude
      )
    : Number(checkout.distanceKm);
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    throw new Error('Please select a valid delivery location.');
  }
  if (distanceKm > Number(deliveryConfig.maxDeliveryDistanceKm || 25)) {
    throw new Error(
      `This address is outside our ${deliveryConfig.maxDeliveryDistanceKm} km delivery zone.`
    );
  }

  const { deliveryCharge, packagingCharge, etaMinutes } = calculateDeliveryBreakdown(
    distanceKm,
    subtotal,
    deliveryConfig
  );
  const totalPaise = Math.max(
    0,
    Math.round((subtotal - discountAmount + deliveryCharge + packagingCharge) * 100)
  );
  if (!isCod && (!Number.isSafeInteger(totalPaise) || totalPaise < 100)) {
    throw new Error('The order total must be at least ₹1.');
  }

  const customer = user || {};
  const whatsappOptIn = Boolean(checkout.whatsappOptIn);
  const rawPhone = String(customer.phone || authUser?.phone || '');
  const whatsappNumber = whatsappOptIn ? normalizeIndianPhone(rawPhone) : null;
  if (whatsappOptIn && !whatsappNumber) {
    throw new Error('Enter a valid Indian mobile number to receive WhatsApp order updates.');
  }

  const resolvedEmail = authUser
    ? String(authUser.email || '').trim().toLowerCase()
    : String(customer.email || 'guest@customer.in').trim().toLowerCase();

  return {
    order: {
      user: {
        id: String(authUser?.id || customer.id || 'guest'),
        name: String(authUser?.name || customer.name || 'Guest Customer'),
        email: resolvedEmail,
        avatar: String(authUser?.avatar || customer.avatar || ''),
        phone: whatsappNumber ? `+91${whatsappNumber}` : rawPhone
      },
      items: normalizedItems,
      subtotal,
      couponCode: appliedCoupon,
      discountAmount,
      distanceKm,
      deliveryCharge,
      packagingCharge,
      totalAmount: totalPaise / 100,
      cookingInstructions: String(checkout.cookingInstructions || ''),
      noContactDelivery: Boolean(checkout.noContactDelivery),
      whatsappOptIn,
      whatsappNotificationStatus: whatsappOptIn ? 'waiting_for_agent' : 'not_requested',
      deliveryAddress: {
        label: String(deliveryAddress.label || 'Home'),
        street: String(deliveryAddress.street),
        landmark: String(deliveryAddress.landmark || ''),
        city: String(deliveryAddress.city),
        pincode: String(deliveryAddress.pincode),
        lat: hasCoordinates ? latitude : 24.5485,
        lng: hasCoordinates ? longitude : 81.3182
      },
      estimatedMinutes: etaMinutes
    },
    totalPaise
  };
}

async function createRazorpayOrder(checkout, authUser = null) {
  const credentials = getCredentials();
  if (!credentials) {
    const error = new Error('Online payments are not configured. Add Razorpay API keys to backend/.env.');
    error.status = 503;
    throw error;
  }

  const { order, totalPaise } = await prepareOrder(checkout, authUser, { isCod: false });
  const receipt = `rcpt_${crypto.randomBytes(10).toString('hex')}`;
  const razorpayOrder = await razorpayRequest('/orders', credentials, {
    amount: totalPaise,
    currency: 'INR',
    receipt
  });
  if (Number(razorpayOrder.amount) !== totalPaise || razorpayOrder.currency !== 'INR') {
    throw new Error('Razorpay returned an order with an unexpected amount or currency.');
  }

  if (isSupabaseReady()) {
    await supabase.insert('checkout_sessions', {
      gateway_order_id: razorpayOrder.id,
      status: 'created',
      amount_paise: totalPaise,
      order_data: order,
      payment_id: '',
      payment_method: '',
      created_order: null,
      created_at: new Date().toISOString()
    });
  } else {
    pruneSessions();
    checkoutSessions.set(razorpayOrder.id, {
      status: 'created',
      createdAt: Date.now(),
      amountPaise: totalPaise,
      order,
      paymentId: '',
      paymentMethod: '',
      createdOrder: null
    });
    saveSessions();
  }

  return {
    gatewayOrderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    keyId: credentials.keyId
  };
}

async function verifyRazorpayPayment({ orderId, paymentId, signature }) {
  const credentials = getCredentials();
  let session;
  if (isSupabaseReady()) {
    const row = await supabase.selectOne('checkout_sessions', {
      filters: [`gateway_order_id=eq.${supabase.encodeFilterValue(orderId)}`]
    });
    session = rowToSession(row);
  } else {
    pruneSessions();
    session = checkoutSessions.get(orderId);
  }
  if (!credentials || !session) {
    throw new Error('Payment session not found or expired. Please start checkout again.');
  }
  if (session.status === 'consumed' && session.paymentId === paymentId) {
    return { paymentId, gatewayOrderId: orderId, method: session.paymentMethod };
  }
  if (!verifySignature(orderId, paymentId, signature, credentials.keySecret)) {
    throw new Error('Payment signature verification failed.');
  }

  let payment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, credentials);
  if (payment.status === 'authorized' && payment.order_id === orderId) {
    payment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}/capture`, credentials, {
      amount: session.amountPaise,
      currency: 'INR'
    });
  }
  if (
    payment.order_id !== orderId ||
    Number(payment.amount) !== session.amountPaise ||
    payment.currency !== 'INR' ||
    payment.status !== 'captured'
  ) {
    throw new Error('Razorpay has not confirmed a captured payment for this order.');
  }

  const method = normalizePaymentMethod(payment.method);
  if (isSupabaseReady()) {
    await supabase.patch(
      'checkout_sessions',
      [`gateway_order_id=eq.${supabase.encodeFilterValue(orderId)}`],
      { status: 'verified', payment_id: paymentId, payment_method: method }
    );
  } else {
    session.status = 'verified';
    session.paymentId = paymentId;
    session.paymentMethod = method;
    saveSessions();
  }
  return { paymentId, gatewayOrderId: orderId, method };
}

async function claimVerifiedCheckout(orderId, paymentId) {
  if (isSupabaseReady()) {
    const existingRow = await supabase.selectOne('checkout_sessions', {
      filters: [
        `gateway_order_id=eq.${supabase.encodeFilterValue(orderId)}`,
        `payment_id=eq.${supabase.encodeFilterValue(paymentId)}`
      ]
    });
    const existing = rowToSession(existingRow);
    if (!existing) return null;
    if (existing.status === 'consumed') return { createdOrder: existing.createdOrder };

    const claimedRows = await supabase.patch(
      'checkout_sessions',
      [
        `gateway_order_id=eq.${supabase.encodeFilterValue(orderId)}`,
        `payment_id=eq.${supabase.encodeFilterValue(paymentId)}`,
        'status=eq.verified'
      ],
      { status: 'processing' }
    );
    const claimed = rowToSession(claimedRows[0]);
    if (!claimed) return null;
    return {
      order: claimed.order,
      method: claimed.paymentMethod,
      paymentId: claimed.paymentId
    };
  }
  const session = checkoutSessions.get(orderId);
  if (!session || session.paymentId !== paymentId) return null;
  if (session.status === 'consumed') return { createdOrder: session.createdOrder };
  if (session.status !== 'verified') return null;
  session.status = 'processing';
  saveSessions();
  return {
    order: session.order,
    method: session.paymentMethod,
    paymentId: session.paymentId
  };
}

async function releaseCheckoutClaim(orderId) {
  if (isSupabaseReady()) {
    await supabase.patch(
      'checkout_sessions',
      [
        `gateway_order_id=eq.${supabase.encodeFilterValue(orderId)}`,
        'status=eq.processing'
      ],
      { status: 'verified' }
    );
    return;
  }
  const session = checkoutSessions.get(orderId);
  if (session?.status === 'processing') {
    session.status = 'verified';
    saveSessions();
  }
}

async function markCheckoutConsumed(orderId, createdOrder) {
  if (isSupabaseReady()) {
    await supabase.patch(
      'checkout_sessions',
      [
        `gateway_order_id=eq.${supabase.encodeFilterValue(orderId)}`,
        'status=eq.processing'
      ],
      { status: 'consumed', created_order: createdOrder }
    );
    return;
  }
  const session = checkoutSessions.get(orderId);
  if (!session || session.status !== 'processing') return;
  session.status = 'consumed';
  session.createdOrder = createdOrder;
  saveSessions();
}

module.exports = {
  prepareOrder,
  createRazorpayOrder,
  verifyRazorpayPayment,
  claimVerifiedCheckout,
  releaseCheckoutClaim,
  markCheckoutConsumed,
  getCredentials,
  getPublicConfig,
  configureCredentials
};
