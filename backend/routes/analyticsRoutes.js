const express = require('express');
const store = require('../services/store');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

function getDeliveredTimestamp(order) {
  const history = Array.isArray(order?.statusHistory) ? order.statusHistory : [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (history[i]?.status === 'Delivered' && history[i]?.timestamp) {
      const ts = new Date(history[i].timestamp).getTime();
      if (Number.isFinite(ts)) return ts;
    }
  }
  const fallback = new Date(order?.updatedAt || order?.createdAt).getTime();
  return Number.isFinite(fallback) ? fallback : 0;
}

router.get('/', requireAdmin, async (_req, res) => {
  try {
    const [orders, products, coupons, reviews, customers, archiveOverview] = await Promise.all([
      store.getOrders(null),
      store.getProducts(),
      store.getCoupons(),
      store.getReviews(),
      store.getCustomersWithStats(),
      store.getArchiveOverview()
    ]);

    const archiveSummary = archiveOverview?.summary || {
      archivedOrderCount: 0,
      archivedDeliveredCount: 0,
      archivedTotalRevenue: 0
    };
    const deliveredOrders = orders.filter((o) => o.status === 'Delivered');
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const todayDeliveredOrders = deliveredOrders.filter(
      (o) => getDeliveredTimestamp(o) >= startOfToday
    );
    const todayRevenue = todayDeliveredOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const liveRevenue = deliveredOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const totalRevenue = liveRevenue + Number(archiveSummary.archivedTotalRevenue || 0);
    const totalDeliveredCount =
      deliveredOrders.length + Number(archiveSummary.archivedDeliveredCount || 0);
    const avgOrderValue =
      totalDeliveredCount > 0 ? Math.round(totalRevenue / totalDeliveredCount) : 0;

    const liveStatuses = ['Pending', 'Accepted', 'Preparing', 'Out for Delivery'];
    const liveOrders = orders.filter((o) => liveStatuses.includes(o.status));
    const activeCoupons = coupons.filter((c) => c.isActive && new Date(c.validUntil) >= now);

    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((s, r) => s + Number(r.rating || 5), 0) / reviews.length).toFixed(1))
        : 5.0;

    // 7-day daily chart (counted only once delivered)
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weeklySeries = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;
      const dayOrders = deliveredOrders.filter((o) => {
        const t = getDeliveredTimestamp(o);
        return t >= dayStart && t < dayEnd;
      });
      weeklySeries.push({
        label: dayNames[d.getDay()],
        date: d.toISOString().slice(0, 10),
        revenue: dayOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0),
        orders: dayOrders.length
      });
    }

    // Status distribution
    const statusBreakdown = {
      Pending: 0,
      Accepted: 0,
      Preparing: 0,
      'Out for Delivery': 0,
      Delivered: 0,
      Cancelled: 0
    };
    for (const o of orders) {
      if (statusBreakdown[o.status] !== undefined) {
        statusBreakdown[o.status] += 1;
      }
    }

    // Category revenue & Top products (only delivered orders)
    const prodCategoryLookup = {};
    for (const p of products) {
      prodCategoryLookup[String(p._id)] = p.category || 'Sweets';
      prodCategoryLookup[p.name] = p.category || 'Sweets';
    }

    const catMap = {};
    const prodMap = {};
    for (const order of deliveredOrders) {
      for (const item of order.items || []) {
        if (!prodMap[item.name]) {
          prodMap[item.name] = { name: item.name, image: item.image, units: 0, revenue: 0 };
        }
        prodMap[item.name].units += Number(item.quantity || 1);
        prodMap[item.name].revenue += Number(item.lineTotal || 0);

        const cat = prodCategoryLookup[String(item.productId)] || prodCategoryLookup[item.name] || 'Sweets';
        if (!catMap[cat]) catMap[cat] = { category: cat, revenue: 0, units: 0 };
        catMap[cat].revenue += Number(item.lineTotal || 0);
        catMap[cat].units += Number(item.quantity || 1);
      }
    }

    const topProducts = Object.values(prodMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const categoryBreakdown = Object.values(catMap).sort((a, b) => b.revenue - a.revenue);

    res.json({
      kpis: {
        todayRevenue,
        todayOrderCount: todayDeliveredOrders.length,
        totalRevenue,
        totalOrders: totalDeliveredCount,
        avgOrderValue,
        liveOrderCount: liveOrders.length,
        deliveredOrderCount: totalDeliveredCount,
        archivedOrderCount: Number(archiveSummary.archivedOrderCount || 0),
        activeCouponCount: activeCoupons.length,
        avgRating,
        reviewCount: reviews.length,
        productCount: products.length,
        customerCount: customers.length
      },
      archiveOverview,
      weeklySeries,
      topProducts,
      statusBreakdown,
      categoryBreakdown
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
