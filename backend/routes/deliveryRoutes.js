const express = require('express');
const store = require('../services/store');
const { requireAdmin } = require('../middleware/auth');
const { computeRoadDistanceKm, calculateDeliveryBreakdown } = require('../services/deliveryPricing');

const router = express.Router();

// Full config (used by Admin Dashboard for Charge Setup)
router.get('/', async (_req, res) => {
  try {
    const config = await store.getDeliveryConfig();
    res.json({ config });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Public store info for Customer Frontend (no admin charge setup clutter!)
router.get('/public', async (_req, res) => {
  try {
    const [cfg, couponVis] = await Promise.all([
      store.getDeliveryConfig(),
      store.getCouponVisibility()
    ]);
    res.set('Cache-Control', 'public, max-age=10, s-maxage=30, stale-while-revalidate=120');
    res.json({
      store: {
        shopName: cfg.shopName || 'Radha Swami Sweets',
        shopTagline: cfg.shopTagline || 'Making Moments',
        shopCategory: cfg.shopCategory || 'Bakery | Restaurant | Dairy | Snacks',
        shopAddress:
          cfg.shopAddress ||
          'Shop No. 10–11, Tansen Complex, Sirmour Chowk, Rewa, Madhya Pradesh, India',
        contactPhones:
          Array.isArray(cfg.contactPhones) && cfg.contactPhones.length
            ? cfg.contactPhones
            : ['9755310549', '9630093056'],
        instagramHandle: cfg.instagramHandle || '@radhaswamisweetsrewa',
        instagramUrl: cfg.instagramUrl || 'https://www.instagram.com/radhaswamisweetsrewa/',
        shopLat: cfg.shopLat || 24.5315,
        shopLng: cfg.shopLng || 81.2942,
        isStoreOpen: cfg.isStoreOpen,
        cashOnDeliveryEnabled: cfg.cashOnDeliveryEnabled !== false,
        showCouponsOnWebsite: couponVis.showCouponsOnWebsite !== false,
        freeDeliveryEnabled: cfg.freeDeliveryEnabled,
        freeDeliveryMinOrder: cfg.freeDeliveryMinOrder,
        maxDeliveryDistanceKm: cfg.maxDeliveryDistanceKm
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Auto-calculate distance & delivery charge from customer address coordinates
router.post('/calculate', async (req, res) => {
  try {
    const { lat, lng, distanceKm: fallbackDist, subtotal } = req.body;
    const config = await store.getDeliveryConfig();

    let dist = Number(fallbackDist) || 2.5;
    if (lat !== undefined && lng !== undefined && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
      dist = computeRoadDistanceKm(
        Number(config.shopLat || 24.5315),
        Number(config.shopLng || 81.2942),
        Number(lat),
        Number(lng)
      );
    }

    if (dist > Number(config.maxDeliveryDistanceKm || 25)) {
      return res.status(400).json({
        error: `This address (${dist} km) is outside our ${config.maxDeliveryDistanceKm} km delivery zone.`
      });
    }

    const breakdown = calculateDeliveryBreakdown(dist, subtotal, config);

    res.json({
      ...breakdown,
      cashOnDeliveryEnabled: config.cashOnDeliveryEnabled !== false,
      freeDeliveryMinOrder: Number(config.freeDeliveryMinOrder || 999)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/', requireAdmin, async (req, res) => {
  try {
    const config = await store.updateDeliveryConfig(req.body);
    req.app.get('broadcast')('delivery:updated', { config });
    res.json({ config });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = { router, computeRoadDistanceKm };
