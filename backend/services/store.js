const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const supabase = require('./supabase');
const cloudinaryArchive = require('./cloudinaryArchive');
const { normalizeIndianPhone } = require('./whatsappNotifications');
const { calculateDeliveryBreakdown } = require('./deliveryPricing');
const { createSeedData, makeId } = require('../data/seedData');

const DB_FILE =
  process.env.DB_DATA_FILE ||
  (process.env.VERCEL
    ? path.join(os.tmpdir(), 'radha-swami-database.json')
    : path.join(__dirname, '..', 'data', 'database.json'));
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRODUCT_CATEGORIES = [
  'Sweets',
  'Cakes',
  'Dry Fruits',
  'Gift Hampers',
  'Namkeen',
  'Cookies',
  'Breads',
  'Rusks',
  'Kulfi',
  'Ice Cream'
];

let useSupabase = false;
let schemaPending = false;
let memoryDb = null;

function quoteFilterVal(val) {
  return encodeURIComponent(`"${String(val).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
}

function findMemoryUserByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  return (
    memoryDb.users.find(
      (user) => String(user.email || '').trim().toLowerCase() === cleanEmail
    ) || null
  );
}

function findMemoryUsersByPhone(phone) {
  if (!phone) return [];
  return memoryDb.users.filter((user) => normalizeIndianPhone(user.phone) === phone);
}

function findMemoryUserByPhone(phone) {
  return findMemoryUsersByPhone(phone)[0] || null;
}

const PLACEHOLDER_EMAILS = new Set(['customer@shreemithai.in', 'guest@customer.in']);

function customerIdentityKey(email, phone, fallbackId) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanEmail && !PLACEHOLDER_EMAILS.has(cleanEmail)) {
    return `email:${cleanEmail}`;
  }
  const cleanPhone = normalizeIndianPhone(phone);
  if (cleanPhone) return `phone:${cleanPhone}`;
  return `email:${cleanEmail || fallbackId || 'unknown'}`;
}

function saveLocalDb() {
  if (!memoryDb) return;
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(memoryDb, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

const LEGACY_CATEGORY_MAP = {
  'Bengali & Dairy Sweets': 'Sweets',
  'Namkeen & Savory': 'Namkeen',
  'Festive Gift Boxes': 'Gift Hampers',
  'Hot Snacks': 'Namkeen'
};

function migrateMemoryDbToV3() {
  if (!memoryDb) return;
  const seed = createSeedData();
  const cfg = memoryDb.deliveryConfig || {};
  const needsBrandUpdate = !cfg.brandV3Migrated || cfg.shopName === 'Radha Swami';
  if (memoryDb.schemaVersion >= 3 && !needsBrandUpdate) return;
  const isLegacyShop = !cfg.shopName || cfg.shopName === 'Radha Swami';
  memoryDb.deliveryConfig = {
    ...seed.deliveryConfig,
    ...cfg,
    shopName: isLegacyShop ? 'Radha Swami Sweets' : cfg.shopName,
    shopTagline: cfg.shopTagline || 'Making Moments',
    shopCategory: cfg.shopCategory || 'Bakery | Restaurant | Dairy | Snacks',
    shopAddress:
      !cfg.shopAddress || cfg.shopAddress === 'Station Road, Civil Lines, Main Market'
        ? seed.deliveryConfig.shopAddress
        : cfg.shopAddress,
    contactPhones:
      Array.isArray(cfg.contactPhones) && cfg.contactPhones.length
        ? cfg.contactPhones
        : seed.deliveryConfig.contactPhones,
    instagramHandle: cfg.instagramHandle || seed.deliveryConfig.instagramHandle,
    instagramUrl: cfg.instagramUrl || seed.deliveryConfig.instagramUrl,
    shopLat: cfg.shopLat && cfg.shopLat !== 24.5362 ? cfg.shopLat : seed.deliveryConfig.shopLat,
    shopLng: cfg.shopLng && cfg.shopLng !== 81.3037 ? cfg.shopLng : seed.deliveryConfig.shopLng,
    brandV3Migrated: true
  };
  memoryDb.products = (memoryDb.products || []).map((p) => ({
    ...p,
    category: LEGACY_CATEGORY_MAP[p.category] || p.category
  }));
  const existingCats = new Set(memoryDb.products.map((p) => p.category));
  const missingSeedProducts = seed.products.filter((p) => !existingCats.has(p.category));
  if (missingSeedProducts.length) {
    memoryDb.products.push(...missingSeedProducts);
  }
  memoryDb.schemaVersion = 3;
}

function loadLocalDb() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (parsed && parsed.schemaVersion >= 2) {
        memoryDb = parsed;
        const prevSchema = parsed.schemaVersion;
        const prevMigrated = Boolean(parsed.deliveryConfig?.brandV3Migrated);
        migrateMemoryDbToV3();
        if (prevSchema < 3 || !prevMigrated) {
          saveLocalDb();
        }
        return;
      }
    } catch (err) {
      console.warn('Re-initializing database.json...', err.message);
    }
  }
  memoryDb = createSeedData();
  saveLocalDb();
}

// ---------- ROW MAPPERS (SUPABASE <-> APP OBJECTS) ----------
function normalizePrices(prices = {}) {
  return {
    piece: prices?.piece ? Number(prices.piece) : null,
    full: prices?.full ? Number(prices.full) : null,
    half: prices?.half ? Number(prices.half) : null,
    '250g': prices?.['250g'] ? Number(prices['250g']) : null,
    '500g': prices?.['500g'] ? Number(prices['500g']) : null,
    '1kg': prices?.['1kg'] ? Number(prices['1kg']) : null
  };
}

function rowToProduct(row) {
  if (!row) return null;
  return {
    _id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    image: row.image,
    badge: row.badge || '',
    inStock: Boolean(row.in_stock),
    isVeg: row.is_veg !== false,
    prepTimeMins: Number(row.prep_time_mins ?? 15),
    prices: normalizePrices(row.prices),
    portionNotes: {
      piece: row.portion_notes?.piece ?? '1 Piece (Single Pc)',
      full: row.portion_notes?.full ?? 'Full Plate',
      half: row.portion_notes?.half ?? 'Half Plate'
    },
    rating: Number(row.rating ?? 4.8),
    reviewCount: Number(row.review_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function productToRow(p, isNew = false) {
  const now = new Date().toISOString();
  const row = {
    ...(p._id || p.id ? { id: String(p._id || p.id) } : { id: makeId() }),
    name: String(p.name || '').trim(),
    category: PRODUCT_CATEGORIES.includes(p.category) ? p.category : 'Sweets',
    description: String(p.description || ''),
    image: String(p.image || '/uploads/images/kaju-katli.jpg'),
    badge: String(p.badge || ''),
    in_stock: p.inStock !== undefined ? Boolean(p.inStock) : true,
    is_veg: p.isVeg !== undefined ? Boolean(p.isVeg) : true,
    prep_time_mins: Number(p.prepTimeMins) || 15,
    prices: normalizePrices(p.prices),
    portion_notes: {
      piece: p.portionNotes?.piece || '1 Piece (Single Pc)',
      full: p.portionNotes?.full || 'Full Plate',
      half: p.portionNotes?.half || 'Half Plate'
    },
    rating: p.rating !== undefined ? Number(p.rating) : 4.8,
    review_count: p.reviewCount !== undefined ? Number(p.reviewCount) : 0,
    updated_at: now
  };
  if (isNew) {
    row.created_at = p.createdAt || now;
  }
  return row;
}

function rowToCoupon(row) {
  if (!row) return null;
  return {
    _id: row.id,
    code: row.code,
    discountType: row.discount_type,
    discountValue: Number(row.discount_value),
    minOrderAmount: Number(row.min_order_amount || 0),
    maxDiscount: row.max_discount !== null && row.max_discount !== undefined ? Number(row.max_discount) : null,
    description: row.description || '',
    validUntil: row.valid_until,
    isActive: Boolean(row.is_active),
    usageCount: Number(row.usage_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function rowToDeliveryConfig(row) {
  if (!row) return null;
  return {
    _id: row.id,
    shopName: row.shop_name,
    shopTagline: row.shop_tagline,
    shopCategory: row.shop_category,
    shopAddress: row.shop_address,
    contactPhones: Array.isArray(row.contact_phones) ? row.contact_phones : ['9755310549', '9630093056'],
    instagramHandle: row.instagram_handle,
    instagramUrl: row.instagram_url,
    shopLat: Number(row.shop_lat),
    shopLng: Number(row.shop_lng),
    isStoreOpen: Boolean(row.is_store_open),
    cashOnDeliveryEnabled: row.cash_on_delivery_enabled !== false,
    baseDistanceKm: Number(row.base_distance_km),
    baseFee: Number(row.base_fee),
    perKmFee: Number(row.per_km_fee),
    packagingCharge: Number(row.packaging_charge || 0),
    freeDeliveryEnabled: Boolean(row.free_delivery_enabled),
    freeDeliveryMinOrder: Number(row.free_delivery_min_order),
    maxDeliveryDistanceKm: Number(row.max_delivery_distance_km),
    brandV3Migrated: Boolean(row.brand_v3_migrated),
    adminPasswordHash: row.admin_password_hash || '',
    adminPasswordSalt: row.admin_password_salt || '',
    updatedAt: row.updated_at
  };
}

function rowToUser(row) {
  if (!row) return null;
  return {
    _id: row.id,
    name: row.name,
    ...(row.email ? { email: row.email } : {}),
    passwordHash: row.password_hash || '',
    passwordSalt: row.password_salt || '',
    avatar: row.avatar || '',
    googleId: row.google_id || '',
    role: row.role || 'customer',
    phone: row.phone || '',
    savedAddress: row.saved_address || {
      street: '',
      landmark: '',
      city: 'Rewa',
      pincode: '486001',
      distanceKm: 3.5
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function rowToOrder(row) {
  if (!row) return null;
  return {
    _id: row.id,
    orderNumber: row.order_number,
    user: row.user_data || {},
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal),
    couponCode: row.coupon_code || '',
    discountAmount: Number(row.discount_amount || 0),
    distanceKm: Number(row.distance_km),
    deliveryCharge: Number(row.delivery_charge),
    packagingCharge: Number(row.packaging_charge || 0),
    totalAmount: Number(row.total_amount),
    cookingInstructions: row.cooking_instructions || '',
    noContactDelivery: Boolean(row.no_contact_delivery),
    whatsappOptIn: Boolean(row.whatsapp_opt_in),
    deliveryAgentPhone: row.delivery_agent_phone || '',
    deliveryOtp: row.delivery_otp || '',
    deliveryOtpVerified: Boolean(row.delivery_otp_verified),
    trackingToken: row.tracking_token || '',
    whatsappNotificationStatus: row.whatsapp_notification_status || 'not_requested',
    whatsappNotificationSentFor: row.whatsapp_notification_sent_for || '',
    deliveryAddress: row.delivery_address || {},
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentId: row.payment_id || '',
    gatewayOrderId: row.gateway_order_id || '',
    status: row.status,
    statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
    estimatedMinutes: Number(row.estimated_minutes ?? 28),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function rowToReview(row) {
  if (!row) return null;
  return {
    _id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    orderNumber: row.order_number || '',
    userName: row.user_name,
    userEmail: row.user_email || '',
    userAvatar: row.user_avatar || '',
    rating: Number(row.rating),
    comment: row.comment,
    adminReply: row.admin_reply || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// ---------- SEEDING & INITIALIZATION ----------
async function ensureSupabaseSeeded(preloadedProducts = null) {
  const seed = createSeedData();
  const [existingProducts, existingCfg, syncRow, chatRow] = await Promise.all([
    Array.isArray(preloadedProducts)
      ? Promise.resolve(preloadedProducts)
      : supabase.select('products', { select: 'id,category' }),
    supabase.selectOne('delivery_config', { filters: ['id=eq.default'] }),
    supabase.selectOne('sync_state', { select: 'id', filters: ['id=eq.global'] }),
    supabase.selectOne('chat_data', { select: 'id', filters: ['id=eq.default'] })
  ]);

  const tasks = [];
  if (existingProducts.length === 0) {
    tasks.push(
      supabase
        .insert(
          'products',
          seed.products.map((p) => productToRow(p, true)),
          { upsert: true, onConflict: 'id' }
        )
        .then(() =>
          supabase.insert(
            'coupons',
            seed.coupons.map((c) => ({
              id: String(c._id),
              code: c.code,
              discount_type: c.discountType,
              discount_value: Number(c.discountValue),
              min_order_amount: Number(c.minOrderAmount || 0),
              max_discount: c.maxDiscount ?? null,
              description: c.description || '',
              valid_until: c.validUntil,
              is_active: c.isActive !== false,
              usage_count: Number(c.usageCount || 0),
              created_at: c.createdAt,
              updated_at: c.updatedAt
            })),
            { upsert: true, onConflict: 'id' }
          )
        )
        .then(() => {
          console.log('🌱 Seeded Supabase with initial Radha Swami Sweets catalog & coupons.');
        })
    );
  } else {
    const existingCats = new Set(existingProducts.map((p) => p.category));
    const missing = seed.products.filter((p) => !existingCats.has(p.category));
    if (missing.length) {
      tasks.push(
        supabase.insert(
          'products',
          missing.map((p) => productToRow(p, true)),
          { upsert: true, onConflict: 'id' }
        )
      );
    }
  }

  if (!existingCfg) {
    const cfg = seed.deliveryConfig;
    tasks.push(
      supabase.insert(
        'delivery_config',
        {
          id: 'default',
          shop_name: cfg.shopName,
          shop_tagline: cfg.shopTagline,
          shop_category: cfg.shopCategory,
          shop_address: cfg.shopAddress,
          contact_phones: cfg.contactPhones,
          instagram_handle: cfg.instagramHandle,
          instagram_url: cfg.instagramUrl,
          shop_lat: cfg.shopLat,
          shop_lng: cfg.shopLng,
          is_store_open: cfg.isStoreOpen,
          cash_on_delivery_enabled: cfg.cashOnDeliveryEnabled,
          base_distance_km: cfg.baseDistanceKm,
          base_fee: cfg.baseFee,
          per_km_fee: cfg.perKmFee,
          packaging_charge: cfg.packagingCharge,
          free_delivery_enabled: cfg.freeDeliveryEnabled,
          free_delivery_min_order: cfg.freeDeliveryMinOrder,
          max_delivery_distance_km: cfg.maxDeliveryDistanceKm,
          brand_v3_migrated: true,
          admin_password_hash: '',
          admin_password_salt: '',
          updated_at: new Date().toISOString()
        },
        { upsert: true, onConflict: 'id' }
      )
    );
  }

  if (!syncRow) {
    tasks.push(
      supabase.insert(
        'sync_state',
        {
          id: 'global',
          version: 1,
          last_event: { event: 'init', version: 1, timestamp: Date.now() },
          events: [],
          updated_at: new Date().toISOString()
        },
        { upsert: true, onConflict: 'id' }
      )
    );
  }

  if (!chatRow) {
    tasks.push(
      supabase.insert(
        'chat_data',
        {
          id: 'default',
          cancellations: [],
          enquiries: [],
          updated_at: new Date().toISOString()
        },
        { upsert: true, onConflict: 'id' }
      )
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

async function initDataStore() {
  if (useSupabase && supabase.isActive()) {
    return;
  }

  if (!process.env.DB_DATA_FILE && supabase.isConfigured()) {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const existingProducts = await supabase.select('products', {
          select: 'id,category',
          timeoutMs: 12000
        });
        useSupabase = true;
        schemaPending = false;
        supabase.setActive(true, true);
        await ensureSupabaseSeeded(existingProducts);
        await loadCloudinaryConfigFromStore().catch(() => {});
        console.log('✅ Connected to Supabase PostgreSQL REST API:', process.env.SUPABASE_URL);
        return;
      } catch (err) {
        lastErr = err;
        if (supabase.isMissingSchemaError(err) || attempt === 1) break;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    useSupabase = false;
    if (lastErr && supabase.isMissingSchemaError(lastErr)) {
      schemaPending = true;
      supabase.setActive(false, false);
      console.warn(
        '⚠️ Supabase connected, but tables are missing yet. Run backend/supabase/schema.sql once in Supabase Dashboard -> SQL Editor.'
      );
    } else {
      schemaPending = false;
      supabase.setActive(false, null);
      console.warn(
        `📦 Supabase unreachable (${lastErr?.message || 'unknown error'}) — falling back to persistent JSON document database.`
      );
    }
    loadLocalDb();
    return;
  }

  useSupabase = false;
  schemaPending = false;
  supabase.setActive(false, null);
  loadLocalDb();
  await loadCloudinaryConfigFromStore().catch(() => {});
  console.log(
    '📦 Supabase credentials not set — using local persistent JSON document database (backend/data/database.json).'
  );
}

function getStorageMode() {
  if (useSupabase) return 'supabase';
  if (schemaPending) return 'supabase-schema-pending';
  return 'persistent-json-db';
}

// ---------- PRODUCTS ----------
async function getProducts() {
  if (useSupabase) {
    const rows = await supabase.select('products', { order: 'created_at.desc' });
    return rows.map(rowToProduct);
  }
  return [...memoryDb.products];
}

async function getProductById(id) {
  if (!id) return null;
  if (useSupabase) {
    const row = await supabase.selectOne('products', {
      filters: [`id=eq.${supabase.encodeFilterValue(id)}`]
    });
    return rowToProduct(row);
  }
  return memoryDb.products.find((p) => String(p._id) === String(id)) || null;
}

async function createProduct(data) {
  if (data.category && !PRODUCT_CATEGORIES.includes(data.category)) {
    throw new Error(`Invalid category "${data.category}".`);
  }
  if (useSupabase) {
    const row = await supabase.insert('products', productToRow(data, true));
    return rowToProduct(row);
  }
  const now = new Date().toISOString();
  const product = {
    _id: makeId(),
    name: data.name,
    category: data.category || 'Sweets',
    description: data.description || '',
    image: data.image || '/uploads/images/kaju-katli.jpg',
    badge: data.badge || '',
    inStock: data.inStock !== undefined ? Boolean(data.inStock) : true,
    isVeg: true,
    prepTimeMins: Number(data.prepTimeMins) || 15,
    prices: normalizePrices(data.prices),
    portionNotes: {
      piece: data.portionNotes?.piece || '1 Piece (Single Pc)',
      full: data.portionNotes?.full || 'Full Plate',
      half: data.portionNotes?.half || 'Half Plate'
    },
    rating: 5.0,
    reviewCount: 0,
    createdAt: now,
    updatedAt: now
  };
  memoryDb.products.unshift(product);
  saveLocalDb();
  return product;
}

async function updateProduct(id, updates) {
  if (updates.category && !PRODUCT_CATEGORIES.includes(updates.category)) {
    throw new Error(`Invalid category "${updates.category}".`);
  }
  if (useSupabase) {
    const existing = await getProductById(id);
    if (!existing) return null;
    const patchPayload = { updated_at: new Date().toISOString() };
    if (updates.name !== undefined) patchPayload.name = String(updates.name).trim();
    if (updates.category !== undefined) patchPayload.category = updates.category;
    if (updates.description !== undefined) patchPayload.description = String(updates.description);
    if (updates.image !== undefined) patchPayload.image = String(updates.image);
    if (updates.badge !== undefined) patchPayload.badge = String(updates.badge);
    if (updates.inStock !== undefined) patchPayload.in_stock = Boolean(updates.inStock);
    if (updates.isVeg !== undefined) patchPayload.is_veg = Boolean(updates.isVeg);
    if (updates.prepTimeMins !== undefined) patchPayload.prep_time_mins = Number(updates.prepTimeMins);
    if (updates.prices !== undefined) patchPayload.prices = normalizePrices(updates.prices);
    if (updates.portionNotes !== undefined) {
      patchPayload.portion_notes = { ...existing.portionNotes, ...updates.portionNotes };
    }
    if (updates.rating !== undefined) patchPayload.rating = Number(updates.rating);
    if (updates.reviewCount !== undefined) patchPayload.review_count = Number(updates.reviewCount);

    const rows = await supabase.patch(
      'products',
      [`id=eq.${supabase.encodeFilterValue(id)}`],
      patchPayload
    );
    return rowToProduct(rows[0] || null);
  }
  const idx = memoryDb.products.findIndex((p) => String(p._id) === String(id));
  if (idx === -1) return null;
  const existing = memoryDb.products[idx];
  const updated = {
    ...existing,
    ...updates,
    prices: updates.prices ? normalizePrices(updates.prices) : existing.prices,
    portionNotes: updates.portionNotes
      ? { ...existing.portionNotes, ...updates.portionNotes }
      : existing.portionNotes,
    updatedAt: new Date().toISOString()
  };
  memoryDb.products[idx] = updated;
  saveLocalDb();
  return updated;
}

async function deleteProduct(id) {
  if (useSupabase) {
    const rows = await supabase.del('products', [`id=eq.${supabase.encodeFilterValue(id)}`]);
    return rows.length > 0;
  }
  const before = memoryDb.products.length;
  memoryDb.products = memoryDb.products.filter((p) => String(p._id) !== String(id));
  if (memoryDb.products.length !== before) {
    saveLocalDb();
    return true;
  }
  return false;
}

// ---------- COUPONS ----------
async function readCouponVisibilitySettings() {
  if (useSupabase) {
    const row = await supabase
      .selectOne('chat_data', { filters: ['id=eq.coupon_visibility_settings'] })
      .catch(() => null);
    const cfg = Array.isArray(row?.cancellations) ? row.cancellations[0] : row?.cancellations;
    const hidden = Array.isArray(row?.enquiries) ? row.enquiries : [];
    return {
      showCouponsOnWebsite: cfg?.showCouponsOnWebsite !== false,
      hiddenCodes: hidden.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
    };
  }
  const local = memoryDb?.couponVisibility || {};
  return {
    showCouponsOnWebsite: local.showCouponsOnWebsite !== false,
    hiddenCodes: Array.isArray(local.hiddenCodes)
      ? local.hiddenCodes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean)
      : []
  };
}

async function writeCouponVisibilitySettings(nextSettings) {
  const clean = {
    showCouponsOnWebsite: nextSettings?.showCouponsOnWebsite !== false,
    hiddenCodes: Array.from(
      new Set(
        (nextSettings?.hiddenCodes || [])
          .map((c) => String(c || '').trim().toUpperCase())
          .filter(Boolean)
      )
    )
  };
  if (useSupabase) {
    await supabase.insert(
      'chat_data',
      {
        id: 'coupon_visibility_settings',
        cancellations: [{ showCouponsOnWebsite: clean.showCouponsOnWebsite }],
        enquiries: clean.hiddenCodes,
        updated_at: new Date().toISOString()
      },
      { upsert: true, onConflict: 'id' }
    );
  } else {
    memoryDb.couponVisibility = clean;
    saveLocalDb();
  }
  return clean;
}

async function getCouponVisibility() {
  return readCouponVisibilitySettings();
}

async function updateCouponVisibility({ showCouponsOnWebsite } = {}) {
  const current = await readCouponVisibilitySettings();
  return writeCouponVisibilitySettings({
    ...current,
    showCouponsOnWebsite: showCouponsOnWebsite !== false
  });
}

async function getCoupons() {
  const [rawCoupons, vis] = await Promise.all([
    useSupabase
      ? supabase.select('coupons', { order: 'created_at.desc' }).then((rows) => rows.map(rowToCoupon))
      : Promise.resolve([...memoryDb.coupons]),
    readCouponVisibilitySettings()
  ]);
  const hiddenSet = new Set(vis.hiddenCodes || []);
  return rawCoupons.map((c) => ({
    ...c,
    showOnWebsite: !hiddenSet.has(String(c.code || '').trim().toUpperCase())
  }));
}

async function findCouponByCode(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return null;
  if (useSupabase) {
    const row = await supabase.selectOne('coupons', {
      filters: [`code=eq.${supabase.encodeFilterValue(clean)}`]
    });
    return rowToCoupon(row);
  }
  return memoryDb.coupons.find((c) => c.code.toUpperCase() === clean) || null;
}

async function createCoupon(data) {
  const cleanCode = String(data.code).trim().toUpperCase();
  const showOnWebsite = data.showOnWebsite !== false;
  if (!showOnWebsite) {
    const currentVis = await readCouponVisibilitySettings();
    if (!currentVis.hiddenCodes.includes(cleanCode)) {
      await writeCouponVisibilitySettings({
        ...currentVis,
        hiddenCodes: [...currentVis.hiddenCodes, cleanCode]
      });
    }
  }
  if (useSupabase) {
    const now = new Date().toISOString();
    try {
      const row = await supabase.insert('coupons', {
        id: makeId(),
        code: cleanCode,
        discount_type: data.discountType === 'flat' ? 'flat' : 'percentage',
        discount_value: Number(data.discountValue),
        min_order_amount: Number(data.minOrderAmount) || 0,
        max_discount: data.maxDiscount ? Number(data.maxDiscount) : null,
        description: data.description || '',
        valid_until: data.validUntil || new Date(Date.now() + 30 * 86400000).toISOString(),
        is_active: data.isActive !== undefined ? Boolean(data.isActive) : true,
        usage_count: 0,
        created_at: now,
        updated_at: now
      });
      return { ...rowToCoupon(row), showOnWebsite };
    } catch (err) {
      if (err?.code === '23505') {
        throw new Error(`Coupon code ${cleanCode} already exists`);
      }
      throw err;
    }
  }
  if (memoryDb.coupons.some((c) => c.code === cleanCode)) {
    throw new Error(`Coupon code ${cleanCode} already exists`);
  }
  const now = new Date().toISOString();
  const coupon = {
    _id: makeId(),
    code: cleanCode,
    discountType: data.discountType === 'flat' ? 'flat' : 'percentage',
    discountValue: Number(data.discountValue),
    minOrderAmount: Number(data.minOrderAmount) || 0,
    maxDiscount: data.maxDiscount ? Number(data.maxDiscount) : null,
    description: data.description || '',
    validUntil: data.validUntil || new Date(Date.now() + 30 * 86400000).toISOString(),
    isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    showOnWebsite,
    usageCount: 0,
    createdAt: now,
    updatedAt: now
  };
  memoryDb.coupons.unshift(coupon);
  saveLocalDb();
  return coupon;
}

async function updateCoupon(id, updates) {
  let updatedCoupon = null;
  if (useSupabase) {
    const patchPayload = { updated_at: new Date().toISOString() };
    if (updates.code !== undefined) patchPayload.code = String(updates.code).trim().toUpperCase();
    if (updates.discountType !== undefined) patchPayload.discount_type = updates.discountType;
    if (updates.discountValue !== undefined) patchPayload.discount_value = Number(updates.discountValue);
    if (updates.minOrderAmount !== undefined) patchPayload.min_order_amount = Number(updates.minOrderAmount);
    if (updates.maxDiscount !== undefined) {
      patchPayload.max_discount = updates.maxDiscount ? Number(updates.maxDiscount) : null;
    }
    if (updates.description !== undefined) patchPayload.description = String(updates.description);
    if (updates.validUntil !== undefined) patchPayload.valid_until = updates.validUntil;
    if (updates.isActive !== undefined) patchPayload.is_active = Boolean(updates.isActive);
    const rows = await supabase.patch(
      'coupons',
      [`id=eq.${supabase.encodeFilterValue(id)}`],
      patchPayload
    );
    updatedCoupon = rowToCoupon(rows[0] || null);
  } else {
    const idx = memoryDb.coupons.findIndex((c) => String(c._id) === String(id));
    if (idx === -1) return null;
    updatedCoupon = {
      ...memoryDb.coupons[idx],
      ...updates,
      code: updates.code ? String(updates.code).trim().toUpperCase() : memoryDb.coupons[idx].code,
      updatedAt: new Date().toISOString()
    };
    memoryDb.coupons[idx] = updatedCoupon;
    saveLocalDb();
  }

  if (!updatedCoupon) return null;

  const currentVis = await readCouponVisibilitySettings();
  const codeUpper = String(updatedCoupon.code || '').trim().toUpperCase();
  if (updates.showOnWebsite !== undefined) {
    const nextHidden = updates.showOnWebsite
      ? currentVis.hiddenCodes.filter((c) => c !== codeUpper)
      : Array.from(new Set([...currentVis.hiddenCodes, codeUpper]));
    await writeCouponVisibilitySettings({ ...currentVis, hiddenCodes: nextHidden });
    return { ...updatedCoupon, showOnWebsite: Boolean(updates.showOnWebsite) };
  }

  return {
    ...updatedCoupon,
    showOnWebsite: !(currentVis.hiddenCodes || []).includes(codeUpper)
  };
}

async function deleteCoupon(id) {
  let deletedCode = '';
  let ok = false;
  if (useSupabase) {
    const rows = await supabase.del('coupons', [`id=eq.${supabase.encodeFilterValue(id)}`]);
    if (rows.length > 0) {
      ok = true;
      deletedCode = String(rows[0]?.code || '').trim().toUpperCase();
    }
  } else {
    const found = memoryDb.coupons.find((c) => String(c._id) === String(id));
    if (found) {
      deletedCode = String(found.code || '').trim().toUpperCase();
      memoryDb.coupons = memoryDb.coupons.filter((c) => String(c._id) !== String(id));
      saveLocalDb();
      ok = true;
    }
  }

  if (ok && deletedCode) {
    const vis = await readCouponVisibilitySettings();
    if (vis.hiddenCodes.includes(deletedCode)) {
      await writeCouponVisibilitySettings({
        ...vis,
        hiddenCodes: vis.hiddenCodes.filter((c) => c !== deletedCode)
      });
    }
  }
  return ok;
}

async function incrementCouponUsage(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return;
  if (useSupabase) {
    const coupon = await findCouponByCode(clean);
    if (!coupon) return;
    await supabase.patch(
      'coupons',
      [`code=eq.${supabase.encodeFilterValue(clean)}`],
      { usage_count: Number(coupon.usageCount || 0) + 1, updated_at: new Date().toISOString() }
    );
    return;
  }
  const c = memoryDb.coupons.find((item) => item.code === clean);
  if (c) {
    c.usageCount = (c.usageCount || 0) + 1;
    saveLocalDb();
  }
}

function sanitizeDeliveryConfig(cfg) {
  if (!cfg) return cfg;
  const { adminPasswordHash, adminPasswordSalt, ...safe } = cfg;
  return safe;
}

// ---------- DELIVERY CONFIG ----------
async function getRawDeliveryConfig() {
  if (useSupabase) {
    let row = await supabase.selectOne('delivery_config', { filters: ['id=eq.default'] });
    if (!row) {
      await ensureSupabaseSeeded();
      row = await supabase.selectOne('delivery_config', { filters: ['id=eq.default'] });
    }
    return rowToDeliveryConfig(row) || createSeedData().deliveryConfig;
  }
  return { ...memoryDb.deliveryConfig };
}

async function getDeliveryConfig() {
  const cfg = await getRawDeliveryConfig();
  return sanitizeDeliveryConfig(cfg);
}

async function updateDeliveryConfig(updates) {
  const { adminPasswordHash: _h, adminPasswordSalt: _s, ...safeUpdates } = updates || {};
  if (useSupabase) {
    const current = await getRawDeliveryConfig();
    const patchPayload = {
      updated_at: new Date().toISOString(),
      ...(safeUpdates.shopName !== undefined ? { shop_name: String(safeUpdates.shopName) } : {}),
      ...(safeUpdates.shopTagline !== undefined ? { shop_tagline: String(safeUpdates.shopTagline) } : {}),
      ...(safeUpdates.shopCategory !== undefined ? { shop_category: String(safeUpdates.shopCategory) } : {}),
      ...(safeUpdates.shopAddress !== undefined ? { shop_address: String(safeUpdates.shopAddress) } : {}),
      ...(safeUpdates.contactPhones !== undefined ? { contact_phones: safeUpdates.contactPhones } : {}),
      ...(safeUpdates.instagramHandle !== undefined
        ? { instagram_handle: String(safeUpdates.instagramHandle) }
        : {}),
      ...(safeUpdates.instagramUrl !== undefined ? { instagram_url: String(safeUpdates.instagramUrl) } : {}),
      ...(safeUpdates.shopLat !== undefined ? { shop_lat: Number(safeUpdates.shopLat) } : {}),
      ...(safeUpdates.shopLng !== undefined ? { shop_lng: Number(safeUpdates.shopLng) } : {}),
      ...(safeUpdates.isStoreOpen !== undefined ? { is_store_open: Boolean(safeUpdates.isStoreOpen) } : {}),
      ...(safeUpdates.cashOnDeliveryEnabled !== undefined
        ? { cash_on_delivery_enabled: Boolean(safeUpdates.cashOnDeliveryEnabled) }
        : {}),
      ...(safeUpdates.baseDistanceKm !== undefined
        ? { base_distance_km: Number(safeUpdates.baseDistanceKm) }
        : {}),
      ...(safeUpdates.baseFee !== undefined ? { base_fee: Number(safeUpdates.baseFee) } : {}),
      ...(safeUpdates.perKmFee !== undefined ? { per_km_fee: Number(safeUpdates.perKmFee) } : {}),
      ...(safeUpdates.freeDeliveryEnabled !== undefined
        ? { free_delivery_enabled: Boolean(safeUpdates.freeDeliveryEnabled) }
        : {}),
      ...(safeUpdates.freeDeliveryMinOrder !== undefined
        ? { free_delivery_min_order: Number(safeUpdates.freeDeliveryMinOrder) }
        : {}),
      ...(safeUpdates.maxDeliveryDistanceKm !== undefined
        ? { max_delivery_distance_km: Number(safeUpdates.maxDeliveryDistanceKm) }
        : {}),
      ...(safeUpdates.packagingCharge !== undefined
        ? { packaging_charge: Number(safeUpdates.packagingCharge) }
        : {})
    };
    const rows = await supabase.patch('delivery_config', ['id=eq.default'], patchPayload);
    return sanitizeDeliveryConfig(rowToDeliveryConfig(rows[0]) || { ...current, ...safeUpdates });
  }
  memoryDb.deliveryConfig = {
    ...memoryDb.deliveryConfig,
    ...safeUpdates,
    baseDistanceKm:
      safeUpdates.baseDistanceKm !== undefined
        ? Number(safeUpdates.baseDistanceKm)
        : memoryDb.deliveryConfig.baseDistanceKm,
    baseFee: safeUpdates.baseFee !== undefined ? Number(safeUpdates.baseFee) : memoryDb.deliveryConfig.baseFee,
    perKmFee: safeUpdates.perKmFee !== undefined ? Number(safeUpdates.perKmFee) : memoryDb.deliveryConfig.perKmFee,
    freeDeliveryMinOrder:
      safeUpdates.freeDeliveryMinOrder !== undefined
        ? Number(safeUpdates.freeDeliveryMinOrder)
        : memoryDb.deliveryConfig.freeDeliveryMinOrder,
    maxDeliveryDistanceKm:
      safeUpdates.maxDeliveryDistanceKm !== undefined
        ? Number(safeUpdates.maxDeliveryDistanceKm)
        : memoryDb.deliveryConfig.maxDeliveryDistanceKm,
    cashOnDeliveryEnabled:
      safeUpdates.cashOnDeliveryEnabled !== undefined
        ? Boolean(safeUpdates.cashOnDeliveryEnabled)
        : memoryDb.deliveryConfig.cashOnDeliveryEnabled !== false,
    packagingCharge:
      safeUpdates.packagingCharge !== undefined
        ? Number(safeUpdates.packagingCharge)
        : memoryDb.deliveryConfig.packagingCharge,
    updatedAt: new Date().toISOString()
  };
  saveLocalDb();
  return sanitizeDeliveryConfig({ ...memoryDb.deliveryConfig });
}

async function calculateDeliveryFee(distanceKm, subtotal) {
  const cfg = await getDeliveryConfig();
  const breakdown = calculateDeliveryBreakdown(distanceKm, subtotal, cfg);
  return breakdown.deliveryCharge + breakdown.packagingCharge;
}

// ---------- ORDERS ----------
async function getOrders(filterEmail = null, filterPhone = null, filterUserId = null) {
  const rawEmail = String(filterEmail || '').trim().toLowerCase();
  const cleanEmail = rawEmail && !PLACEHOLDER_EMAILS.has(rawEmail) ? rawEmail : '';
  const cleanPhone = normalizeIndianPhone(filterPhone);
  const cleanUserId = filterUserId && String(filterUserId) !== 'guest' ? String(filterUserId) : '';
  const hasFilter = Boolean(
    String(filterEmail || '').trim() ||
      String(filterPhone || '').trim() ||
      String(filterUserId || '').trim()
  );
  if (hasFilter && !cleanEmail && !cleanPhone && !cleanUserId) return [];

  if (useSupabase) {
    const orParts = [];
    if (cleanUserId) orParts.push(`customer_id.eq.${quoteFilterVal(cleanUserId)}`);
    if (cleanEmail) orParts.push(`customer_email.eq.${quoteFilterVal(cleanEmail)}`);
    if (cleanPhone) {
      orParts.push(`customer_phone.eq.${quoteFilterVal(cleanPhone)}`);
      orParts.push(`customer_phone.ilike.${quoteFilterVal(`*${cleanPhone}*`)}`);
    }
    const filters = orParts.length > 0 ? [`or=(${orParts.join(',')})`] : [];
    const rows = await supabase.select('orders', { filters, order: 'created_at.desc' });
    return rows.map(rowToOrder);
  }

  let list = [...memoryDb.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (cleanEmail || cleanPhone || cleanUserId) {
    list = list.filter((order) => {
      const idMatch = cleanUserId && String(order.user?.id || '') === cleanUserId;
      const orderEmail = String(order.user?.email || '').trim().toLowerCase();
      const emailMatch =
        cleanEmail && !PLACEHOLDER_EMAILS.has(orderEmail) && orderEmail === cleanEmail;
      const phoneMatch = cleanPhone && normalizeIndianPhone(order.user?.phone) === cleanPhone;
      return idMatch || emailMatch || phoneMatch;
    });
  }
  return list;
}

async function getOrderByIdOrNumber(identifier) {
  if (!identifier) return null;
  const clean = String(identifier).trim();
  if (!/^[A-Za-z0-9_-]{2,64}$/.test(clean)) return null;
  if (useSupabase) {
    const upper = clean.toUpperCase();
    const row = await supabase.selectOne('orders', {
      filters: [`or=(id.eq.${quoteFilterVal(clean)},order_number.eq.${quoteFilterVal(upper)})`]
    });
    return rowToOrder(row);
  }
  return (
    memoryDb.orders.find(
      (o) =>
        String(o._id) === String(identifier) ||
        o.orderNumber.toUpperCase() === String(identifier).toUpperCase()
    ) || null
  );
}

async function createOrder(orderPayload) {
  if (useSupabase) {
    const latest = await supabase.select('orders', {
      select: 'order_number',
      order: 'created_at.desc',
      limit: 50
    });
    let maxSeq = 10025;
    for (const row of latest) {
      const match = String(row.order_number || '').match(/^ORD-(\d+)$/i);
      if (match) maxSeq = Math.max(maxSeq, Number(match[1]));
    }

    const userObj = orderPayload.user || {};
    const cleanEmail = String(userObj.email || '').trim().toLowerCase();
    const cleanPhone = normalizeIndianPhone(userObj.phone || '') || String(userObj.phone || '');
    const now = new Date().toISOString();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const nextNum = `ORD-${maxSeq + 1 + attempt}`;
      try {
        const created = await supabase.insert('orders', {
          id: makeId(),
          order_number: nextNum,
          customer_id: String(userObj.id || ''),
          customer_email: PLACEHOLDER_EMAILS.has(cleanEmail) ? '' : cleanEmail,
          customer_phone: cleanPhone,
          user_data: userObj,
          items: orderPayload.items || [],
          subtotal: Number(orderPayload.subtotal || 0),
          coupon_code: String(orderPayload.couponCode || ''),
          discount_amount: Number(orderPayload.discountAmount || 0),
          distance_km: Number(orderPayload.distanceKm || 0),
          delivery_charge: Number(orderPayload.deliveryCharge || 0),
          packaging_charge: Number(orderPayload.packagingCharge || 0),
          total_amount: Number(orderPayload.totalAmount || 0),
          cooking_instructions: String(orderPayload.cookingInstructions || ''),
          no_contact_delivery: Boolean(orderPayload.noContactDelivery),
          whatsapp_opt_in: Boolean(orderPayload.whatsappOptIn),
          delivery_agent_phone: String(orderPayload.deliveryAgentPhone || ''),
          delivery_otp: String(orderPayload.deliveryOtp || ''),
          delivery_otp_verified: Boolean(orderPayload.deliveryOtpVerified),
          tracking_token: String(orderPayload.trackingToken || ''),
          whatsapp_notification_status: orderPayload.whatsappNotificationStatus || 'not_requested',
          whatsapp_notification_sent_for: String(orderPayload.whatsappNotificationSentFor || ''),
          delivery_address: orderPayload.deliveryAddress || {},
          payment_method: orderPayload.paymentMethod || 'UPI',
          payment_status: orderPayload.paymentStatus || 'Paid',
          payment_id: String(orderPayload.paymentId || ''),
          gateway_order_id: String(orderPayload.gatewayOrderId || ''),
          status: orderPayload.status || 'Pending',
          status_history: orderPayload.statusHistory || [],
          estimated_minutes: Number(orderPayload.estimatedMinutes ?? 28),
          created_at: now,
          updated_at: now
        });
        return rowToOrder(created);
      } catch (err) {
        if (err?.code === '23505' && attempt < 4) continue;
        throw err;
      }
    }
  }

  memoryDb.lastOrderSeq = (memoryDb.lastOrderSeq || 10029) + 1;
  const nextNum = `ORD-${memoryDb.lastOrderSeq}`;
  const now = new Date().toISOString();
  const order = {
    _id: makeId(),
    orderNumber: nextNum,
    ...orderPayload,
    createdAt: now,
    updatedAt: now
  };
  memoryDb.orders.unshift(order);
  saveLocalDb();
  return order;
}

async function updateOrderStatus(id, status, note = '', extra = {}) {
  const entry = {
    status,
    timestamp: new Date().toISOString(),
    note: note || `Order marked as ${status}`
  };

  if (useSupabase) {
    const existing = await getOrderByIdOrNumber(id);
    if (!existing) return null;
    const patchPayload = {
      status,
      status_history: [...(existing.statusHistory || []), entry],
      updated_at: new Date().toISOString()
    };
    if (status === 'Delivered') {
      patchPayload.payment_status = 'Paid';
      patchPayload.estimated_minutes = 0;
    }
    if (extra.deliveryOtpVerified !== undefined) {
      patchPayload.delivery_otp_verified = Boolean(extra.deliveryOtpVerified);
    }
    const rows = await supabase.patch(
      'orders',
      [`id=eq.${supabase.encodeFilterValue(existing._id)}`],
      patchPayload
    );
    return rowToOrder(rows[0] || null);
  }

  const idx = memoryDb.orders.findIndex(
    (o) =>
      String(o._id) === String(id) ||
      String(o.orderNumber).toUpperCase() === String(id).toUpperCase()
  );
  if (idx === -1) return null;
  const order = memoryDb.orders[idx];
  order.status = status;
  if (status === 'Delivered') {
    order.paymentStatus = 'Paid';
    order.estimatedMinutes = 0;
  }
  if (extra.deliveryOtpVerified !== undefined) {
    order.deliveryOtpVerified = Boolean(extra.deliveryOtpVerified);
  }
  order.statusHistory = [...(order.statusHistory || []), entry];
  order.updatedAt = new Date().toISOString();
  saveLocalDb();
  return { ...order };
}

async function updateOrderDeliveryAgent(id, phone) {
  if (useSupabase) {
    const current = await getOrderByIdOrNumber(id);
    if (!current) return null;
    const patchPayload = {
      delivery_agent_phone: phone,
      updated_at: new Date().toISOString()
    };
    if (
      current.whatsappNotificationStatus === 'sending' &&
      current.deliveryAgentPhone !== phone
    ) {
      patchPayload.whatsapp_notification_status = 'waiting_for_agent';
    }
    const rows = await supabase.patch(
      'orders',
      [`id=eq.${supabase.encodeFilterValue(current._id)}`],
      patchPayload
    );
    return rowToOrder(rows[0] || null);
  }

  const order = memoryDb.orders.find(
    (entry) => String(entry._id) === String(id) || entry.orderNumber === String(id).toUpperCase()
  );
  if (!order) return null;
  order.deliveryAgentPhone = phone;
  if (order.whatsappNotificationStatus === 'sending') {
    order.whatsappNotificationStatus = 'waiting_for_agent';
  }
  order.updatedAt = new Date().toISOString();
  saveLocalDb();
  return { ...order };
}

async function claimOrderWhatsAppNotification(id, agentPhone) {
  if (useSupabase) {
    const existing = await getOrderByIdOrNumber(id);
    if (!existing) return null;
    const rows = await supabase.patch(
      'orders',
      [
        `id=eq.${supabase.encodeFilterValue(existing._id)}`,
        `delivery_agent_phone=eq.${supabase.encodeFilterValue(agentPhone)}`,
        'whatsapp_opt_in=is.true',
        'whatsapp_notification_status=neq.sending',
        `or=(whatsapp_notification_sent_for.neq.${quoteFilterVal(agentPhone)},whatsapp_notification_status.eq.failed)`
      ],
      { whatsapp_notification_status: 'sending', updated_at: new Date().toISOString() }
    );
    return rowToOrder(rows[0] || null);
  }

  const order = memoryDb.orders.find(
    (entry) => String(entry._id) === String(id) || entry.orderNumber === String(id).toUpperCase()
  );
  if (
    !order ||
    order.deliveryAgentPhone !== agentPhone ||
    !order.whatsappOptIn ||
    order.whatsappNotificationStatus === 'sending' ||
    (order.whatsappNotificationSentFor === agentPhone && order.whatsappNotificationStatus !== 'failed')
  ) {
    return null;
  }
  order.whatsappNotificationStatus = 'sending';
  order.updatedAt = new Date().toISOString();
  saveLocalDb();
  return { ...order };
}

async function updateOrderWhatsAppNotification(id, status, agentPhone) {
  const values = {
    whatsappNotificationStatus: status,
    ...(status === 'sent' ? { whatsappNotificationSentFor: agentPhone } : {})
  };

  if (useSupabase) {
    const existing = await getOrderByIdOrNumber(id);
    if (!existing) return null;
    const rows = await supabase.patch(
      'orders',
      [
        `id=eq.${supabase.encodeFilterValue(existing._id)}`,
        'whatsapp_notification_status=eq.sending',
        `delivery_agent_phone=eq.${supabase.encodeFilterValue(agentPhone)}`
      ],
      {
        whatsapp_notification_status: status,
        ...(status === 'sent' ? { whatsapp_notification_sent_for: agentPhone } : {}),
        updated_at: new Date().toISOString()
      }
    );
    return rowToOrder(rows[0] || null);
  }

  const order = memoryDb.orders.find(
    (entry) => String(entry._id) === String(id) || entry.orderNumber === String(id).toUpperCase()
  );
  if (
    !order ||
    order.deliveryAgentPhone !== agentPhone ||
    order.whatsappNotificationStatus !== 'sending'
  ) {
    return null;
  }
  Object.assign(order, values, { updatedAt: new Date().toISOString() });
  saveLocalDb();
  return { ...order };
}

// ---------- REVIEWS ----------
async function getReviews(productId = null) {
  if (useSupabase) {
    const filters = productId ? [`product_id=eq.${supabase.encodeFilterValue(productId)}`] : [];
    const rows = await supabase.select('reviews', { filters, order: 'created_at.desc' });
    return rows.map(rowToReview);
  }
  let list = [...memoryDb.reviews].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (productId) {
    list = list.filter((r) => String(r.productId) === String(productId));
  }
  return list;
}

async function createReview(data) {
  if (useSupabase) {
    const now = new Date().toISOString();
    const row = await supabase.insert('reviews', {
      id: makeId(),
      product_id: String(data.productId),
      product_name: String(data.productName),
      order_number: String(data.orderNumber || ''),
      user_name: String(data.userName),
      user_email: String(data.userEmail || ''),
      user_avatar: String(data.userAvatar || ''),
      rating: Number(data.rating),
      comment: String(data.comment || '').trim(),
      admin_reply: '',
      created_at: now,
      updated_at: now
    });
    const created = rowToReview(row);
    const allForProd = await getReviews(data.productId);
    if (allForProd.length > 0) {
      const avg = Number(
        (allForProd.reduce((s, r) => s + r.rating, 0) / allForProd.length).toFixed(1)
      );
      await supabase.patch(
        'products',
        [`id=eq.${supabase.encodeFilterValue(data.productId)}`],
        { rating: avg, review_count: allForProd.length, updated_at: now }
      );
    }
    return created;
  }

  const now = new Date().toISOString();
  const created = {
    _id: makeId(),
    productId: data.productId,
    productName: data.productName,
    orderNumber: data.orderNumber || '',
    userName: data.userName,
    userEmail: data.userEmail,
    userAvatar: data.userAvatar || '',
    rating: Number(data.rating),
    comment: data.comment,
    adminReply: '',
    createdAt: now,
    updatedAt: now
  };
  memoryDb.reviews.unshift(created);

  const prod = memoryDb.products.find((p) => String(p._id) === String(data.productId));
  if (prod) {
    const baseWeight = Math.max(prod.reviewCount || 10, 1);
    const newCount = baseWeight + 1;
    prod.rating = Number(
      (((prod.rating || 4.8) * baseWeight + Number(data.rating)) / newCount).toFixed(1)
    );
    prod.reviewCount = newCount;
  }
  saveLocalDb();
  return created;
}

async function replyToReview(reviewId, adminReply) {
  if (useSupabase) {
    const rows = await supabase.patch(
      'reviews',
      [`id=eq.${supabase.encodeFilterValue(reviewId)}`],
      { admin_reply: String(adminReply || ''), updated_at: new Date().toISOString() }
    );
    return rowToReview(rows[0] || null);
  }
  const idx = memoryDb.reviews.findIndex((r) => String(r._id) === String(reviewId));
  if (idx === -1) return null;
  memoryDb.reviews[idx].adminReply = adminReply;
  memoryDb.reviews[idx].updatedAt = new Date().toISOString();
  saveLocalDb();
  return { ...memoryDb.reviews[idx] };
}

// ---------- USERS & PASSWORD AUTH ----------
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { passwordHash: hash, passwordSalt: salt };
}

function verifyPassword(password, passwordHash, passwordSalt) {
  if (!passwordHash || !passwordSalt) return false;
  const derived = crypto.scryptSync(String(password), passwordSalt, 64);
  const stored = Buffer.from(passwordHash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

async function verifyAdminPassword(password) {
  const input = String(password || '');
  if (!input) {
    throw new Error('Admin password is required.');
  }
  const cfg = await getRawDeliveryConfig();
  const storedHash = cfg?.adminPasswordHash || '';
  const storedSalt = cfg?.adminPasswordSalt || '';

  let valid = false;
  if (storedHash && storedSalt) {
    valid = verifyPassword(input, storedHash, storedSalt);
  } else {
    const initialPassword = (process.env.ADMIN_PASSWORD || '12345678').trim();
    const a = crypto.createHash('sha256').update(input).digest();
    const b = crypto.createHash('sha256').update(initialPassword).digest();
    valid = crypto.timingSafeEqual(a, b);
  }

  if (!valid) {
    throw new Error('Incorrect admin password.');
  }

  return {
    _id: 'admin',
    id: 'admin',
    name: 'Radha Swami Sweets Admin',
    email: 'admin@radhaswami.in',
    phone: '',
    role: 'admin',
    avatar: ''
  };
}

async function updateAdminPassword(currentPassword, newPassword) {
  await verifyAdminPassword(currentPassword);
  const next = String(newPassword || '');
  if (next.length < 8) {
    throw new Error('New admin password must be at least 8 characters long.');
  }
  const { passwordHash, passwordSalt } = hashPassword(next);
  if (useSupabase) {
    await getRawDeliveryConfig();
    await supabase.patch(
      'delivery_config',
      ['id=eq.default'],
      {
        admin_password_hash: passwordHash,
        admin_password_salt: passwordSalt,
        updated_at: new Date().toISOString()
      }
    );
  } else {
    memoryDb.deliveryConfig.adminPasswordHash = passwordHash;
    memoryDb.deliveryConfig.adminPasswordSalt = passwordSalt;
    memoryDb.deliveryConfig.updatedAt = new Date().toISOString();
    saveLocalDb();
  }
  return { success: true };
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, passwordSalt, ...safe } = user;
  return safe;
}

function isConfiguredAdminEmail(cleanEmail) {
  const defaultAdmins = ['admin@shreemithai.com', 'tiwaricsr@gmail.com'];
  const rawAdminEnv = (process.env.ADMIN_EMAILS || '').trim();
  const envAdmins = rawAdminEnv
    ? rawAdminEnv.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];
  return defaultAdmins.includes(cleanEmail) || envAdmins.includes(cleanEmail);
}

function resolveRequestedRole(cleanEmail) {
  return isConfiguredAdminEmail(cleanEmail) ? 'admin' : 'customer';
}

async function findSupabaseUserByEmail(cleanEmail) {
  if (!cleanEmail) return null;
  const row = await supabase.selectOne('users', {
    filters: [`email=eq.${supabase.encodeFilterValue(cleanEmail)}`]
  });
  return rowToUser(row);
}

async function findSupabaseUsersByPhone(cleanPhone) {
  if (!cleanPhone) return [];
  const rows = await supabase.select('users', {
    filters: [
      `or=(phone.eq.${quoteFilterVal(cleanPhone)},phone.ilike.${quoteFilterVal(`*${cleanPhone}*`)})`
    ]
  });
  return rows
    .map(rowToUser)
    .filter((u) => normalizeIndianPhone(u.phone) === cleanPhone);
}

async function registerEmailUser({ name, email, phone, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim();
  const rawPhone = String(phone || '').trim();
  const cleanPhone = normalizeIndianPhone(rawPhone);
  if (!cleanName || (!cleanEmail && !rawPhone) || !password) {
    throw new Error('Full name, email or mobile number, and password are required.');
  }
  if (cleanEmail && !EMAIL_PATTERN.test(cleanEmail)) {
    throw new Error('Enter a valid email address.');
  }
  if (rawPhone && !cleanPhone) {
    throw new Error('Enter a valid Indian mobile number.');
  }
  if (String(password).length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const role = resolveRequestedRole(cleanEmail);

  if (useSupabase) {
    const existing = await findSupabaseUserByEmail(cleanEmail);
    const phoneMatches = await findSupabaseUsersByPhone(cleanPhone);
    const existingByPhone = phoneMatches[0] || null;

    if (
      existingByPhone &&
      (!existing || String(existingByPhone._id) !== String(existing._id))
    ) {
      throw new Error('An account with this mobile number already exists. Please Sign In instead.');
    }
    if (existing && existing.passwordHash) {
      throw new Error('An account with this email already exists. Please Sign In instead.');
    }
    const { passwordHash, passwordSalt } = hashPassword(password);
    const now = new Date().toISOString();

    if (existing) {
      const nextRole = role === 'admin' || existing.role === 'admin' ? 'admin' : 'customer';
      const rows = await supabase.patch(
        'users',
        [`id=eq.${supabase.encodeFilterValue(existing._id)}`],
        {
          name: cleanName,
          phone: cleanPhone || existing.phone || '',
          password_hash: passwordHash,
          password_salt: passwordSalt,
          role: nextRole,
          updated_at: now
        }
      );
      return sanitizeUser(rowToUser(rows[0]));
    }

    const row = await supabase.insert('users', {
      id: makeId(),
      name: cleanName,
      email: cleanEmail || null,
      phone: cleanPhone || '',
      password_hash: passwordHash,
      password_salt: passwordSalt,
      avatar: '',
      google_id: '',
      role,
      saved_address: { street: '', landmark: '', city: 'Rewa', pincode: '486001', distanceKm: 3.5 },
      created_at: now,
      updated_at: now
    });
    return sanitizeUser(rowToUser(row));
  }

  let user = findMemoryUserByEmail(cleanEmail);
  const existingByPhone = findMemoryUserByPhone(cleanPhone);
  if (existingByPhone && existingByPhone !== user) {
    throw new Error('An account with this mobile number already exists. Please Sign In instead.');
  }
  if (user && user.passwordHash) {
    throw new Error('An account with this email already exists. Please Sign In instead.');
  }
  const { passwordHash, passwordSalt } = hashPassword(password);
  const now = new Date().toISOString();
  if (user) {
    user.name = cleanName;
    user.phone = cleanPhone || user.phone || '';
    user.passwordHash = passwordHash;
    user.passwordSalt = passwordSalt;
    if (role === 'admin' || user.role === 'admin') user.role = 'admin';
    user.updatedAt = now;
  } else {
    user = {
      _id: makeId(),
      name: cleanName,
      ...(cleanEmail ? { email: cleanEmail } : {}),
      passwordHash,
      passwordSalt,
      avatar: '',
      googleId: '',
      role,
      phone: cleanPhone || '',
      savedAddress: { street: '', landmark: '', city: 'Rewa', pincode: '486001', distanceKm: 3.5 },
      createdAt: now,
      updatedAt: now
    };
    memoryDb.users.push(user);
  }
  saveLocalDb();
  return sanitizeUser(user);
}

async function getUserById(id) {
  if (!id) return null;
  if (useSupabase) {
    const row = await supabase.selectOne('users', {
      filters: [`id=eq.${supabase.encodeFilterValue(id)}`]
    });
    return sanitizeUser(rowToUser(row));
  }
  const user = memoryDb.users.find((u) => String(u._id) === String(id));
  return sanitizeUser(user);
}

async function updateUserProfile(id, { name, phone, savedAddress } = {}) {
  const cleanName = String(name || '').trim();
  const rawPhone = String(phone || '').trim();
  const cleanPhone = rawPhone ? normalizeIndianPhone(rawPhone) : '';
  if (!cleanName) {
    throw new Error('Full name is required.');
  }
  if (rawPhone && !cleanPhone) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }

  const nextAddress = savedAddress
    ? {
        street: String(savedAddress.street || '').trim(),
        landmark: String(savedAddress.landmark || '').trim(),
        city: String(savedAddress.city || '').trim(),
        pincode: String(savedAddress.pincode || '').trim(),
        distanceKm: Number(savedAddress.distanceKm) || 3.5
      }
    : null;

  if (useSupabase) {
    const existing = await supabase.selectOne('users', {
      filters: [`id=eq.${supabase.encodeFilterValue(id)}`]
    });
    if (!existing) throw new Error('Account not found.');
    if (cleanPhone) {
      const conflicts = await findSupabaseUsersByPhone(cleanPhone);
      if (conflicts.some((u) => String(u._id) !== String(id))) {
        throw new Error('This mobile number is already linked to another account.');
      }
    }
    const patchPayload = {
      name: cleanName,
      updated_at: new Date().toISOString(),
      ...(rawPhone !== undefined ? { phone: cleanPhone } : {}),
      ...(nextAddress ? { saved_address: nextAddress } : {})
    };
    const rows = await supabase.patch(
      'users',
      [`id=eq.${supabase.encodeFilterValue(id)}`],
      patchPayload
    );
    return sanitizeUser(rowToUser(rows[0]));
  }

  const user = memoryDb.users.find((u) => String(u._id) === String(id));
  if (!user) throw new Error('Account not found.');
  if (cleanPhone) {
    const conflict = memoryDb.users.find(
      (u) => String(u._id) !== String(id) && normalizeIndianPhone(u.phone) === cleanPhone
    );
    if (conflict) {
      throw new Error('This mobile number is already linked to another account.');
    }
  }
  user.name = cleanName;
  user.phone = cleanPhone;
  if (nextAddress) user.savedAddress = nextAddress;
  user.updatedAt = new Date().toISOString();
  saveLocalDb();
  return sanitizeUser(user);
}

async function loginEmailUser({ identifier, email, phone, password }) {
  const loginIdentifier = String(identifier || email || phone || '').trim();
  const cleanEmail = loginIdentifier.includes('@') ? loginIdentifier.toLowerCase() : '';
  const cleanPhone = cleanEmail ? null : normalizeIndianPhone(loginIdentifier);
  if (!loginIdentifier || !password) {
    throw new Error('Email or mobile number and password are required.');
  }
  if ((cleanEmail && !EMAIL_PATTERN.test(cleanEmail)) || (!cleanEmail && !cleanPhone)) {
    throw new Error('Enter a valid email address or Indian mobile number.');
  }

  if (useSupabase) {
    const candidates = cleanEmail
      ? [await findSupabaseUserByEmail(cleanEmail)].filter(Boolean)
      : await findSupabaseUsersByPhone(cleanPhone);
    const withPassword = candidates.filter((u) => Boolean(u.passwordHash));
    if (withPassword.length === 0) {
      throw new Error('No password account found. Please Create an Account first.');
    }
    const user = withPassword.find((u) => verifyPassword(password, u.passwordHash, u.passwordSalt));
    if (!user) {
      throw new Error('Incorrect password. Please try again.');
    }
    if (isConfiguredAdminEmail(String(user.email || '').toLowerCase()) && user.role !== 'admin') {
      const rows = await supabase.patch(
        'users',
        [`id=eq.${supabase.encodeFilterValue(user._id)}`],
        { role: 'admin', updated_at: new Date().toISOString() }
      );
      return sanitizeUser(rowToUser(rows[0] || { ...user, role: 'admin' }));
    }
    return sanitizeUser(user);
  }

  const candidates = cleanEmail
    ? [findMemoryUserByEmail(cleanEmail)].filter(Boolean)
    : findMemoryUsersByPhone(cleanPhone);
  const withPassword = candidates.filter((u) => Boolean(u.passwordHash));
  if (withPassword.length === 0) {
    throw new Error('No account found. Please Create an Account first.');
  }
  const user = withPassword.find((u) => verifyPassword(password, u.passwordHash, u.passwordSalt));
  if (!user) {
    throw new Error('Incorrect password. Please try again.');
  }
  if (isConfiguredAdminEmail(String(user.email || '').toLowerCase()) && user.role !== 'admin') {
    user.role = 'admin';
    user.updatedAt = new Date().toISOString();
    saveLocalDb();
  }
  return sanitizeUser(user);
}

async function findOrCreateGoogleUser({ name, email, avatar, googleId }) {
  const cleanEmail = String(email).trim().toLowerCase();
  const role = resolveRequestedRole(cleanEmail);

  if (useSupabase) {
    const existing = await findSupabaseUserByEmail(cleanEmail);
    const now = new Date().toISOString();
    if (!existing) {
      const row = await supabase.insert('users', {
        id: makeId(),
        name,
        email: cleanEmail,
        password_hash: '',
        password_salt: '',
        avatar: avatar || '',
        google_id: googleId || '',
        role,
        phone: '',
        saved_address: { street: '', landmark: '', city: 'Rewa', pincode: '486001', distanceKm: 3.5 },
        created_at: now,
        updated_at: now
      });
      return sanitizeUser(rowToUser(row));
    }
    const patchPayload = {
      name: name || existing.name,
      updated_at: now,
      ...(avatar ? { avatar } : {}),
      ...(googleId && !existing.googleId ? { google_id: googleId } : {}),
      ...(role === 'admin' ? { role: 'admin' } : {})
    };
    const rows = await supabase.patch(
      'users',
      [`id=eq.${supabase.encodeFilterValue(existing._id)}`],
      patchPayload
    );
    return sanitizeUser(rowToUser(rows[0] || existing));
  }

  let user = findMemoryUserByEmail(cleanEmail);
  if (!user) {
    const now = new Date().toISOString();
    user = {
      _id: makeId(),
      name,
      email: cleanEmail,
      passwordHash: '',
      passwordSalt: '',
      avatar: avatar || '',
      googleId: googleId || `google-${makeId()}`,
      role,
      phone: '',
      savedAddress: { street: '', landmark: '', city: 'Rewa', pincode: '486001', distanceKm: 3.5 },
      createdAt: now,
      updatedAt: now
    };
    memoryDb.users.push(user);
  } else {
    user.name = name || user.name;
    if (avatar) user.avatar = avatar;
    if (googleId && !user.googleId) user.googleId = googleId;
    if (role === 'admin') user.role = 'admin';
    user.updatedAt = new Date().toISOString();
  }
  saveLocalDb();
  return sanitizeUser(user);
}

async function getCustomersWithStats() {
  const [users, orders, archiveState] = await Promise.all([
    useSupabase
      ? supabase.select('users', { order: 'created_at.desc' }).then((rows) => rows.map(rowToUser))
      : Promise.resolve([...memoryDb.users]),
    getOrders(null),
    readArchiveState()
  ]);

  const map = new Map();
  for (const u of users) {
    const key = customerIdentityKey(u.email, u.phone, u._id);
    map.set(key, {
      _id: u._id,
      name: u.name,
      email: u.email,
      phone: u.phone || '',
      role: u.role,
      totalOrders: 0,
      totalSpent: 0,
      archivedOrders: 0,
      archiveTxtUrl: '',
      lastOrderAt: null,
      createdAt: u.createdAt
    });
  }

  for (const o of orders) {
    if (o.status === 'Cancelled') continue;
    const key = customerIdentityKey(o.user?.email, o.user?.phone, o.user?.id);
    if (!map.has(key)) {
      map.set(key, {
        _id: o.user?.id || key,
        name: o.user?.name || 'Customer',
        email: ['customer@shreemithai.in', 'guest@customer.in'].includes(
          String(o.user?.email || '').trim().toLowerCase()
        )
          ? ''
          : o.user?.email || '',
        phone: o.user?.phone || '',
        role: 'customer',
        totalOrders: 0,
        totalSpent: 0,
        archivedOrders: 0,
        archiveTxtUrl: '',
        lastOrderAt: o.createdAt,
        createdAt: o.createdAt
      });
    }
    const entry = map.get(key);
    entry.totalOrders += 1;
    if (o.status === 'Delivered') {
      entry.totalSpent += Number(o.totalAmount || 0);
    }
    if (!entry.phone && o.user?.phone) entry.phone = o.user.phone;
    if (!entry.lastOrderAt || new Date(o.createdAt) > new Date(entry.lastOrderAt)) {
      entry.lastOrderAt = o.createdAt;
    }
  }

  for (const [key, arch] of Object.entries(archiveState.customers || {})) {
    if (!map.has(key)) {
      map.set(key, {
        _id: arch.slug || key,
        name: arch.name || 'Customer',
        email: arch.email || '',
        phone: arch.phone || '',
        role: 'customer',
        totalOrders: 0,
        totalSpent: 0,
        archivedOrders: 0,
        archiveTxtUrl: '',
        lastOrderAt: arch.lastOrderAt || arch.updatedAt,
        createdAt: arch.updatedAt || arch.lastOrderAt
      });
    }
    const entry = map.get(key);
    entry.archivedOrders += Number(arch.orderCount || 0);
    entry.totalOrders += Number(arch.orderCount || 0);
    entry.totalSpent += Number(arch.totalSpent || 0);
    if (arch.txtUrl) entry.archiveTxtUrl = arch.txtUrl;
    if (!entry.phone && arch.phone) entry.phone = arch.phone;
    if (arch.lastOrderAt && (!entry.lastOrderAt || new Date(arch.lastOrderAt) > new Date(entry.lastOrderAt))) {
      entry.lastOrderAt = arch.lastOrderAt;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
}

// ---------- CLOUDINARY ARCHIVE FOR OLD USER ORDERS ----------
const DEFAULT_ARCHIVE_STATE = () => ({
  customers: {},
  summary: {
    archivedOrderCount: 0,
    archivedDeliveredCount: 0,
    archivedTotalRevenue: 0,
    archivedCustomersCount: 0,
    lastArchivedAt: null
  }
});

async function loadCloudinaryConfigFromStore() {
  if (useSupabase) {
    const row = await supabase
      .selectOne('chat_data', { filters: ['id=eq.cloudinary_config'] })
      .catch(() => null);
    const saved = Array.isArray(row?.cancellations) ? row.cancellations[0] : row?.cancellations;
    if (saved) cloudinaryArchive.loadPersistedCredentials(saved);
    return;
  }
  if (memoryDb?.cloudinaryConfig) {
    cloudinaryArchive.loadPersistedCredentials(memoryDb.cloudinaryConfig);
  }
}

async function saveCloudinaryConfig(payload = {}) {
  const creds = cloudinaryArchive.setRuntimeCredentials(payload);
  if (useSupabase) {
    await supabase.insert(
      'chat_data',
      {
        id: 'cloudinary_config',
        cancellations: [creds],
        enquiries: [],
        updated_at: new Date().toISOString()
      },
      { upsert: true, onConflict: 'id' }
    );
  } else {
    memoryDb.cloudinaryConfig = creds;
    saveLocalDb();
  }
  return cloudinaryArchive.getPublicStatus();
}

async function readArchiveState() {
  if (useSupabase) {
    const row = await supabase
      .selectOne('chat_data', { filters: ['id=eq.order_archive_index'] })
      .catch(() => null);
    const summaryObj = Array.isArray(row?.cancellations) ? row.cancellations[0] : row?.cancellations;
    const customersObj = Array.isArray(row?.enquiries) ? row.enquiries[0] : row?.enquiries;
    return {
      customers: customersObj && typeof customersObj === 'object' ? customersObj : {},
      summary:
        summaryObj && typeof summaryObj === 'object'
          ? { ...DEFAULT_ARCHIVE_STATE().summary, ...summaryObj }
          : DEFAULT_ARCHIVE_STATE().summary
    };
  }
  if (memoryDb?.orderArchiveIndex && typeof memoryDb.orderArchiveIndex === 'object') {
    return {
      customers: memoryDb.orderArchiveIndex.customers || {},
      summary: { ...DEFAULT_ARCHIVE_STATE().summary, ...(memoryDb.orderArchiveIndex.summary || {}) }
    };
  }
  return DEFAULT_ARCHIVE_STATE();
}

async function writeArchiveState(state) {
  const cleanState = {
    customers: state?.customers || {},
    summary: { ...DEFAULT_ARCHIVE_STATE().summary, ...(state?.summary || {}) }
  };
  if (useSupabase) {
    await supabase.insert(
      'chat_data',
      {
        id: 'order_archive_index',
        cancellations: [cleanState.summary],
        enquiries: [cleanState.customers],
        updated_at: new Date().toISOString()
      },
      { upsert: true, onConflict: 'id' }
    );
  } else {
    memoryDb.orderArchiveIndex = cleanState;
    saveLocalDb();
  }
  return cleanState;
}

async function getArchiveOverview() {
  if (!process.env.CLOUDINARY_CLOUD_NAME && !process.env.CLOUDINARY_URL) {
    await loadCloudinaryConfigFromStore().catch(() => {});
  }
  const [orders, archiveState] = await Promise.all([getOrders(null), readArchiveState()]);
  const now = Date.now();
  const completed = orders.filter((o) => ['Delivered', 'Cancelled'].includes(o.status));
  const activeCount = orders.length - completed.length;
  const ageDays = (o) => (now - new Date(o.updatedAt || o.createdAt).getTime()) / 86400000;

  return {
    cloudinary: cloudinaryArchive.getPublicStatus(),
    summary: archiveState.summary,
    liveDatabase: {
      totalLiveOrders: orders.length,
      activeOrdersCount: activeCount,
      completedOrdersCount: completed.length,
      eligible7Days: completed.filter((o) => ageDays(o) >= 7).length,
      eligible30Days: completed.filter((o) => ageDays(o) >= 30).length,
      eligible90Days: completed.filter((o) => ageDays(o) >= 90).length
    }
  };
}

async function archiveOrdersToCloudinary({ olderThanDays = 30 } = {}) {
  if (!process.env.CLOUDINARY_CLOUD_NAME && !process.env.CLOUDINARY_URL) {
    await loadCloudinaryConfigFromStore().catch(() => {});
  }
  if (!cloudinaryArchive.isConfigured()) {
    const err = new Error('Configure Cloudinary Cloud Name, API Key, and API Secret first.');
    err.status = 400;
    throw err;
  }

  const days = Math.max(0, Number(olderThanDays) || 0);
  const cutoffMs = Date.now() - days * 86400000;
  const allOrders = await getOrders(null);
  const eligible = allOrders.filter((o) => {
    if (!['Delivered', 'Cancelled'].includes(o.status)) return false;
    if (days === 0) return true;
    const refTime = new Date(o.updatedAt || o.createdAt).getTime();
    return Number.isFinite(refTime) && refTime <= cutoffMs;
  });

  if (eligible.length === 0) {
    const state = await readArchiveState();
    return {
      archivedCount: 0,
      customersUpdated: 0,
      summary: state.summary,
      message: `No Delivered/Cancelled orders older than ${days} days found to archive.`
    };
  }

  const groups = new Map();
  for (const ord of eligible) {
    const key = customerIdentityKey(ord.user?.email, ord.user?.phone, ord.user?.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ord);
  }

  const archiveState = await readArchiveState();
  const archivedIds = [];
  let customersUpdated = 0;

  for (const [key, groupOrders] of groups.entries()) {
    const existing = archiveState.customers[key];
    const sampleUser = groupOrders[0]?.user || {};
    const cleanEmail = ['customer@shreemithai.in', 'guest@customer.in'].includes(
      String(sampleUser.email || '').trim().toLowerCase()
    )
      ? ''
      : sampleUser.email || existing?.email || '';

    const uploaded = await cloudinaryArchive.uploadCustomerOrderArchive({
      customerKey: key,
      customerInfo: {
        name: sampleUser.name || existing?.name || 'Customer',
        email: cleanEmail,
        phone: sampleUser.phone || existing?.phone || '',
        existingJsonUrl: existing?.jsonUrl || ''
      },
      newOrders: groupOrders
    });

    archiveState.customers[key] = {
      key,
      slug: uploaded.slug,
      name: sampleUser.name || existing?.name || 'Customer',
      email: cleanEmail,
      phone: sampleUser.phone || existing?.phone || '',
      jsonUrl: uploaded.jsonUrl,
      txtUrl: uploaded.txtUrl,
      orderCount: uploaded.orderCount,
      deliveredCount: uploaded.deliveredCount,
      totalSpent: uploaded.totalSpent,
      lastOrderAt: uploaded.lastOrderAt,
      updatedAt: uploaded.updatedAt
    };
    customersUpdated += 1;
    for (const ord of groupOrders) {
      archivedIds.push(ord._id);
    }
  }

  const allCustomers = Object.values(archiveState.customers);
  archiveState.summary = {
    archivedOrderCount: allCustomers.reduce((s, c) => s + Number(c.orderCount || 0), 0),
    archivedDeliveredCount: allCustomers.reduce((s, c) => s + Number(c.deliveredCount || 0), 0),
    archivedTotalRevenue: allCustomers.reduce((s, c) => s + Number(c.totalSpent || 0), 0),
    archivedCustomersCount: allCustomers.length,
    lastArchivedAt: new Date().toISOString()
  };

  // Persist index in Supabase/JSON BEFORE deleting order rows so archive links are never lost
  await writeArchiveState(archiveState);

  if (useSupabase) {
    const chunkSize = 40;
    for (let i = 0; i < archivedIds.length; i += chunkSize) {
      const chunk = archivedIds.slice(i, i + chunkSize);
      const inList = chunk.map((id) => supabase.encodeFilterValue(id)).join(',');
      await supabase.del('orders', [`id=in.(${inList})`]);
    }
  } else {
    const idSet = new Set(archivedIds.map(String));
    memoryDb.orders = memoryDb.orders.filter((o) => !idSet.has(String(o._id)));
    saveLocalDb();
  }

  return {
    archivedCount: archivedIds.length,
    customersUpdated,
    summary: archiveState.summary,
    message: `Archived ${archivedIds.length} completed orders across ${customersUpdated} customer histories to Cloudinary.`
  };
}

function getMatchingArchiveEntries(user, archiveState) {
  if (!user) return [];
  const cleanEmail = String(user.email || '').trim().toLowerCase();
  const cleanPhone = normalizeIndianPhone(user.phone);
  const candidateKeys = new Set([
    ...(cleanEmail && !PLACEHOLDER_EMAILS.has(cleanEmail) ? [`email:${cleanEmail}`] : []),
    ...(cleanPhone ? [`phone:${cleanPhone}`] : []),
    ...(user.id || user._id ? [customerIdentityKey(user.email, user.phone, user.id || user._id)] : [])
  ]);

  const matched = [];
  for (const [key, entry] of Object.entries(archiveState.customers || {})) {
    const entryEmail = String(entry.email || '').trim().toLowerCase();
    const entryPhone = normalizeIndianPhone(entry.phone);
    if (
      candidateKeys.has(key) ||
      (cleanEmail && !PLACEHOLDER_EMAILS.has(cleanEmail) && entryEmail === cleanEmail) ||
      (cleanPhone && entryPhone && entryPhone === cleanPhone)
    ) {
      matched.push(entry);
    }
  }
  return matched;
}

async function getUserArchiveSummary(user) {
  const archiveState = await readArchiveState();
  const entries = getMatchingArchiveEntries(user, archiveState);
  return {
    orderCount: entries.reduce((s, e) => s + Number(e.orderCount || 0), 0),
    deliveredCount: entries.reduce((s, e) => s + Number(e.deliveredCount || 0), 0),
    totalSpent: entries.reduce((s, e) => s + Number(e.totalSpent || 0), 0),
    txtUrls: entries.map((e) => e.txtUrl).filter(Boolean)
  };
}

async function getArchivedOrdersForUser(user) {
  const archiveState = await readArchiveState();
  const entries = getMatchingArchiveEntries(user, archiveState);
  if (!entries.length) {
    return {
      orders: [],
      archiveSummary: { orderCount: 0, deliveredCount: 0, totalSpent: 0, txtUrls: [] }
    };
  }

  const fetched = await Promise.all(
    entries.map((entry) => cloudinaryArchive.fetchArchivedJson(entry.jsonUrl))
  );
  const dedup = new Map();
  for (const bundle of fetched) {
    for (const ord of bundle?.orders || []) {
      if (ord?.orderNumber) {
        dedup.set(ord.orderNumber, { ...ord, isArchived: true });
      }
    }
  }

  const orders = Array.from(dedup.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    orders,
    archiveSummary: {
      orderCount: orders.length,
      deliveredCount: orders.filter((o) => o.status === 'Delivered').length,
      totalSpent: orders
        .filter((o) => o.status === 'Delivered')
        .reduce((s, o) => s + Number(o.totalAmount || 0), 0),
      txtUrls: entries.map((e) => e.txtUrl).filter(Boolean)
    }
  };
}

module.exports = {
  initDataStore,
  getStorageMode,
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getCoupons,
  getCouponVisibility,
  updateCouponVisibility,
  findCouponByCode,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  incrementCouponUsage,
  getDeliveryConfig,
  updateDeliveryConfig,
  calculateDeliveryFee,
  getOrders,
  getOrderByIdOrNumber,
  createOrder,
  updateOrderStatus,
  updateOrderDeliveryAgent,
  claimOrderWhatsAppNotification,
  updateOrderWhatsAppNotification,
  getReviews,
  createReview,
  replyToReview,
  registerEmailUser,
  loginEmailUser,
  findOrCreateGoogleUser,
  verifyAdminPassword,
  updateAdminPassword,
  getUserById,
  updateUserProfile,
  getCustomersWithStats,
  saveCloudinaryConfig,
  getArchiveOverview,
  archiveOrdersToCloudinary,
  getUserArchiveSummary,
  getArchivedOrdersForUser
};
