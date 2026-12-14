const crypto = require('crypto');

let runtimeConfig = {
  cloudName: '',
  apiKey: '',
  apiSecret: ''
};

function parseCloudinaryUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'cloudinary:') return null;
    const cloudName = parsed.hostname || '';
    const apiKey = decodeURIComponent(parsed.username || '');
    const apiSecret = decodeURIComponent(parsed.password || '');
    if (!cloudName || !apiKey || !apiSecret) return null;
    return { cloudName, apiKey, apiSecret };
  } catch {
    return null;
  }
}

function getCredentials() {
  const fromUrl = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  const cloudName = String(
    runtimeConfig.cloudName || process.env.CLOUDINARY_CLOUD_NAME || fromUrl?.cloudName || ''
  ).trim();
  const apiKey = String(
    runtimeConfig.apiKey || process.env.CLOUDINARY_API_KEY || fromUrl?.apiKey || ''
  ).trim();
  const apiSecret = String(
    runtimeConfig.apiSecret || process.env.CLOUDINARY_API_SECRET || fromUrl?.apiSecret || ''
  ).trim();

  return { cloudName, apiKey, apiSecret };
}

function isConfigured() {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  return Boolean(cloudName && apiKey && apiSecret);
}

function getPublicStatus() {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  const configured = Boolean(cloudName && apiKey && apiSecret);
  const maskedKey =
    apiKey && apiKey.length >= 6
      ? `${apiKey.slice(0, 3)}***${apiKey.slice(-3)}`
      : apiKey
        ? '***'
        : '';

  return {
    configured,
    cloudName: configured ? cloudName : '',
    apiKeyHint: maskedKey,
    source: process.env.CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_URL ? 'env' : configured ? 'admin' : 'none'
  };
}

function setRuntimeCredentials({ cloudName, apiKey, apiSecret, cloudinaryUrl } = {}) {
  const fromUrl = parseCloudinaryUrl(cloudinaryUrl);
  const nextCloud = String(fromUrl?.cloudName || cloudName || '').trim();
  const nextKey = String(fromUrl?.apiKey || apiKey || '').trim();
  const nextSecret = String(fromUrl?.apiSecret || apiSecret || '').trim();

  if (!nextCloud || !nextKey || !nextSecret) {
    throw new Error('Cloud Name, API Key, and API Secret (or valid CLOUDINARY_URL) are required.');
  }

  runtimeConfig = {
    cloudName: nextCloud,
    apiKey: nextKey,
    apiSecret: nextSecret
  };

  return runtimeConfig;
}

function loadPersistedCredentials(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  if (cfg.cloudName && cfg.apiKey && cfg.apiSecret) {
    runtimeConfig = {
      cloudName: String(cfg.cloudName).trim(),
      apiKey: String(cfg.apiKey).trim(),
      apiSecret: String(cfg.apiSecret).trim()
    };
  }
}

function sanitizeOrderForArchive(order) {
  const clean = { ...order };
  delete clean.trackingToken;
  delete clean.whatsappNotificationSentFor;
  delete clean.deliveryOtp;
  return clean;
}

function makeCustomerSlug(customerKey) {
  const salt = process.env.JWT_SECRET || getCredentials().apiSecret || 'radha-swami-archive';
  const digest = crypto.createHmac('sha256', salt).update(String(customerKey || 'guest')).digest('hex');
  return `cust_${digest.slice(0, 24)}`;
}

function formatOrdersAsText(customerInfo = {}, orders = []) {
  const lines = [
    '============================================================',
    '        RADHA SWAMI SWEETS - ARCHIVED ORDER HISTORY         ',
    '  Shop No. 10-11, Tansen Complex, Sirmour Chowk, Rewa (MP)  ',
    '============================================================',
    `Customer : ${customerInfo.name || 'Valued Guest'}`,
    `Email    : ${customerInfo.email || '—'}`,
    `Phone    : ${customerInfo.phone || '—'}`,
    `Exported : ${new Date().toISOString()}`,
    `Orders   : ${orders.length}`,
    '============================================================',
    ''
  ];

  for (const order of orders) {
    const dt = order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : '—';
    const addr = order.deliveryAddress || {};
    const addrLine = [addr.street, addr.landmark, addr.city, addr.pincode].filter(Boolean).join(', ');
    lines.push(`ORDER #${order.orderNumber}  [${order.status}]`);
    lines.push(`Placed At : ${dt}`);
    lines.push(`Payment   : ${order.paymentMethod || '—'} (${order.paymentStatus || '—'})${order.paymentId ? ` | Ref: ${order.paymentId}` : ''}`);
    if (addrLine) lines.push(`Address   : ${addrLine}`);
    lines.push('Items:');
    for (const item of order.items || []) {
      const qty = Number(item.quantity || 1);
      const variant = item.variantLabel || item.variant || '';
      const total = Number(item.lineTotal ?? Number(item.unitPrice || 0) * qty);
      lines.push(`  - ${qty}x ${item.name}${variant ? ` (${variant})` : ''} = Rs.${total}`);
    }
    lines.push(
      `Totals    : Subtotal Rs.${Number(order.subtotal || 0)} | Delivery Rs.${Number(order.deliveryCharge || 0)} | Discount -Rs.${Number(order.discountAmount || 0)} | PAID: Rs.${Number(order.totalAmount || 0)}`
    );
    lines.push('------------------------------------------------------------');
  }

  return lines.join('\n');
}

async function uploadRawContent({ publicId, content, contentType = 'text/plain; charset=utf-8' }) {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  if (!cloudName || !apiKey || !apiSecret) {
    const err = new Error('Cloudinary is not configured yet. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
    err.status = 400;
    throw err;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  // Cloudinary signature requires sorted parameter pairs joined with & + api_secret
  const toSign = `overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(toSign).digest('hex');

  const form = new FormData();
  form.append('file', new Blob([content], { type: contentType }), publicId.split('/').pop() || 'archive.txt');
  form.append('public_id', publicId);
  form.append('overwrite', 'true');
  form.append('timestamp', String(timestamp));
  form.append('api_key', apiKey);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/upload`, {
    method: 'POST',
    body: form
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.secure_url) {
    const err = new Error(data?.error?.message || `Cloudinary upload failed (${res.status})`);
    err.status = res.status >= 400 ? res.status : 502;
    throw err;
  }

  return {
    secureUrl: data.secure_url,
    publicId: data.public_id,
    bytes: Number(data.bytes || 0)
  };
}

async function fetchArchivedJson(jsonUrl) {
  if (!jsonUrl) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(jsonUrl, { signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

async function uploadCustomerOrderArchive({ customerKey, customerInfo, newOrders }) {
  const slug = makeCustomerSlug(customerKey);
  const existingUrl = customerInfo?.existingJsonUrl || '';
  const prevArchive = await fetchArchivedJson(existingUrl);
  const prevOrders = Array.isArray(prevArchive?.orders) ? prevArchive.orders : [];

  const mergedMap = new Map();
  for (const ord of prevOrders) {
    if (ord?.orderNumber) mergedMap.set(ord.orderNumber, ord);
  }
  for (const ord of newOrders) {
    if (ord?.orderNumber) mergedMap.set(ord.orderNumber, sanitizeOrderForArchive(ord));
  }

  const mergedOrders = Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const jsonPayload = {
    version: 1,
    customerKey,
    customer: {
      name: customerInfo?.name || 'Customer',
      email: customerInfo?.email || '',
      phone: customerInfo?.phone || ''
    },
    updatedAt: new Date().toISOString(),
    orderCount: mergedOrders.length,
    orders: mergedOrders
  };

  const txtContent = formatOrdersAsText(customerInfo, mergedOrders);

  const [jsonUpload, txtUpload] = await Promise.all([
    uploadRawContent({
      publicId: `radha-swami-archives/orders/${slug}.json`,
      content: JSON.stringify(jsonPayload, null, 2),
      contentType: 'application/json; charset=utf-8'
    }),
    uploadRawContent({
      publicId: `radha-swami-archives/orders/${slug}.txt`,
      content: txtContent,
      contentType: 'text/plain; charset=utf-8'
    })
  ]);

  const deliveredOrders = mergedOrders.filter((o) => o.status === 'Delivered');
  const totalSpent = deliveredOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

  return {
    slug,
    jsonUrl: jsonUpload.secureUrl,
    txtUrl: txtUpload.secureUrl,
    jsonPublicId: jsonUpload.publicId,
    txtPublicId: txtUpload.publicId,
    orderCount: mergedOrders.length,
    deliveredCount: deliveredOrders.length,
    totalSpent,
    lastOrderAt: mergedOrders[0]?.createdAt || null,
    updatedAt: new Date().toISOString(),
    mergedOrders
  };
}

async function uploadImageDataUrl(dataUrl, label = 'menu-item') {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  if (!cloudName || !apiKey || !apiSecret) return dataUrl;
  const raw = String(dataUrl || '');
  if (!raw.startsWith('data:image/')) return dataUrl;

  const safeSlug = String(label || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';
  const publicId = `radha-swami-menu/${safeSlug}-${Date.now()}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const toSign = `overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(toSign).digest('hex');

  const form = new FormData();
  form.append('file', raw);
  form.append('public_id', publicId);
  form.append('overwrite', 'true');
  form.append('timestamp', String(timestamp));
  form.append('api_key', apiKey);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data?.secure_url) {
    return data.secure_url;
  }
  return dataUrl;
}

module.exports = {
  isConfigured,
  getPublicStatus,
  getCredentials,
  setRuntimeCredentials,
  loadPersistedCredentials,
  uploadCustomerOrderArchive,
  uploadImageDataUrl,
  fetchArchivedJson,
  formatOrdersAsText,
  makeCustomerSlug
};
