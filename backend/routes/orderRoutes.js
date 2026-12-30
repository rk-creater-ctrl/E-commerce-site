const crypto = require('crypto');
const express = require('express');
const store = require('../services/store');
const cloudinaryArchive = require('../services/cloudinaryArchive');
const { requireAuth, optionalAuth, requireAdmin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const createOrderLimiter = createRateLimiter({ name: 'orders:create', max: 10, windowMs: 60000 });
const trackOrderLimiter = createRateLimiter({ name: 'orders:track', max: 30, windowMs: 60000 });
const cancelOrderLimiter = createRateLimiter({ name: 'orders:cancel', max: 10, windowMs: 60000 });
const CANCELLABLE_CUSTOMER_STATUSES = ['Pending', 'Accepted'];
const {
  prepareOrder,
  claimVerifiedCheckout,
  releaseCheckoutClaim,
  markCheckoutConsumed
} = require('../services/razorpayCheckout');
const {
  normalizeIndianPhone,
  sendOrderConfirmation
} = require('../services/whatsappNotifications');

const router = express.Router();
const PLACEHOLDER_EMAILS = new Set(['customer@shreemithai.in', 'guest@customer.in']);

function getWhatsAppOrderStatus(order) {
  if (!order.whatsappOptIn) return { status: 'not_requested' };
  return { status: 'waiting_for_agent' };
}

function canAccessOrderDetails(order, user, trackingToken = '') {
  const savedToken = String(order.trackingToken || '');
  const providedToken = String(trackingToken || '');
  if (savedToken && providedToken) {
    const savedBuf = Buffer.from(savedToken, 'utf8');
    const providedBuf = Buffer.from(providedToken, 'utf8');
    if (savedBuf.length === providedBuf.length && crypto.timingSafeEqual(savedBuf, providedBuf)) {
      return true;
    }
  }
  if (!user) return false;
  if (user.role === 'admin') return true;

  const customer = order.user || {};
  const sameId =
    user.id &&
    customer.id &&
    customer.id !== 'guest' &&
    String(user.id) === String(customer.id);
  const userEmail = String(user.email || '').trim().toLowerCase();
  const customerEmail = String(customer.email || '').trim().toLowerCase();
  const sameEmail =
    customer.id !== 'guest' &&
    userEmail &&
    customerEmail &&
    !PLACEHOLDER_EMAILS.has(userEmail) &&
    !PLACEHOLDER_EMAILS.has(customerEmail) &&
    userEmail === customerEmail;
  const userPhone = normalizeIndianPhone(user.phone);
  const customerPhone = normalizeIndianPhone(customer.phone);

  return Boolean(
    sameId ||
      sameEmail ||
      (userPhone && customerPhone && userPhone === customerPhone)
  );
}

function generateDeliveryOtp() {
  return String(crypto.randomInt(1000, 10000));
}

function verifyDeliveryOtp(savedOtp, providedOtp) {
  const expected = String(savedOtp || '').trim();
  const given = String(providedOtp || '').trim();
  if (!expected || !/^\d{4}$/.test(given)) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(given, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sanitizeOrder(order, includeDeliveryAgentPhone, includeDeliveryOtp = false) {
  const sanitized = {
    ...order,
    hasDeliveryOtp: Boolean(order.deliveryOtp),
    deliveryOtpVerified: Boolean(order.deliveryOtpVerified)
  };
  delete sanitized.trackingToken;
  delete sanitized.whatsappNotificationSentFor;
  if (!includeDeliveryAgentPhone) delete sanitized.deliveryAgentPhone;
  if (!includeDeliveryOtp) delete sanitized.deliveryOtp;
  return sanitized;
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const emailFilter = isAdmin ? req.query.email || null : req.user.email || null;
    const phoneFilter = isAdmin ? req.query.phone || null : req.user.phone || null;
    const userIdFilter = isAdmin ? null : req.user.id || null;
    const allMode = isAdmin && !req.query.email && !req.query.phone;
    const [orders, archiveSummary] = await Promise.all([
      store.getOrders(
        allMode ? null : emailFilter,
        allMode ? null : phoneFilter,
        allMode ? null : userIdFilter
      ),
      isAdmin ? Promise.resolve(null) : store.getUserArchiveSummary(req.user)
    ]);
    const visibleOrders = orders.map((order) => {
      const canAccess = canAccessOrderDetails(order, req.user);
      return sanitizeOrder(order, canAccess, !isAdmin && canAccess);
    });
    res.json({
      orders: visibleOrders,
      ...(archiveSummary ? { archiveSummary } : {})
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/archived', requireAuth, async (req, res) => {
  try {
    const data = await store.getArchivedOrdersForUser(req.user);
    res.json({
      orders: data.orders,
      count: data.orders.length,
      archiveSummary: data.archiveSummary
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/archived/download', requireAuth, async (req, res) => {
  try {
    const [liveOrders, archivedData] = await Promise.all([
      store.getOrders(req.user.email || null, req.user.phone || null, req.user.id || null),
      store.getArchivedOrdersForUser(req.user)
    ]);
    const mergedMap = new Map();
    for (const o of [...liveOrders, ...(archivedData.orders || [])]) {
      if (o?.orderNumber) mergedMap.set(o.orderNumber, o);
    }
    const sorted = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const txt = cloudinaryArchive.formatOrdersAsText(req.user, sorted);
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="radha-swami-order-history.txt"');
    res.send(txt);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/archive/status', requireAdmin, async (_req, res) => {
  try {
    const overview = await store.getArchiveOverview();
    res.json(overview);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/archive/config', requireAdmin, async (req, res) => {
  try {
    const cloudinary = await store.saveCloudinaryConfig(req.body || {});
    res.json({ success: true, cloudinary });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.post('/archive', requireAdmin, async (req, res) => {
  try {
    const result = await store.archiveOrdersToCloudinary({
      olderThanDays: req.body?.olderThanDays
    });
    if (result.archivedCount > 0) {
      const broadcast = req.app.get('broadcast');
      broadcast('orders:updated', { reason: 'archived_to_cloudinary' });
      broadcast('analytics:updated', { reason: 'archived_to_cloudinary' });
    }
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.get('/track/:orderNumber', trackOrderLimiter, optionalAuth, async (req, res) => {
  try {
    let order = await store.getOrderByIdOrNumber(req.params.orderNumber);
    if (!order && req.user) {
      const archived = await store.getArchivedOrdersForUser(req.user);
      order =
        (archived.orders || []).find(
          (o) => String(o.orderNumber).toUpperCase() === String(req.params.orderNumber).toUpperCase()
        ) || null;
    }
    if (!order) {
      return res.status(404).json({ error: 'Order not found. Please check your Order ID (e.g. ORD-10029).' });
    }
    const allowed = canAccessOrderDetails(order, req.user, req.get('X-Order-Tracking-Token'));
    if (!allowed) {
      return res.status(403).json({
        error: 'Please sign in with the account used for this order to view tracking details.'
      });
    }
    const isAdmin = req.user?.role === 'admin';
    res.json({ order: sanitizeOrder(order, true, !isAdmin) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, createOrderLimiter, async (req, res) => {
  try {
    const {
      paymentMethod,
      paymentId,
      gatewayOrderId
    } = req.body || {};

    const isCod = paymentMethod === 'Cash on Delivery';
    if (!isCod) {
      if (!gatewayOrderId || !paymentId) {
        return res.status(402).json({ error: 'A verified Razorpay payment is required for online orders.' });
      }

      const checkout = await claimVerifiedCheckout(gatewayOrderId, paymentId);
      if (!checkout) {
        return res.status(402).json({ error: 'Payment is not verified. Please complete checkout again.' });
      }
      if (checkout.createdOrder) {
        return res.json({
          order: sanitizeOrder(checkout.createdOrder, true, true),
          customerTrackingToken: checkout.createdOrder.trackingToken || ''
        });
      }

      const customerTrackingToken = crypto.randomBytes(32).toString('hex');
      const deliveryOtp = generateDeliveryOtp();
      let created;
      try {
        created = await store.createOrder({
          ...checkout.order,
          trackingToken: customerTrackingToken,
          deliveryOtp,
          deliveryOtpVerified: false,
          paymentMethod: checkout.method,
          paymentStatus: 'Paid',
          paymentId: checkout.paymentId,
          gatewayOrderId,
          status: 'Pending',
          statusHistory: [
            {
              status: 'Pending',
              timestamp: new Date().toISOString(),
              note: `Order placed & paid via Razorpay (${checkout.paymentId})`
            }
          ]
        });
        await markCheckoutConsumed(gatewayOrderId, created);
      } catch (err) {
        await releaseCheckoutClaim(gatewayOrderId);
        throw err;
      }
      if (checkout.order.couponCode) await store.incrementCouponUsage(checkout.order.couponCode);

      const broadcast = req.app.get('broadcast');
      broadcast('orders:created', { order: created });
      broadcast('analytics:updated', { reason: 'order_created' });
      const whatsappNotification = getWhatsAppOrderStatus(created);
      return res.status(201).json({
        order: sanitizeOrder(created, true, true),
        customerTrackingToken,
        whatsappNotification
      });
    }

    const { order } = await prepareOrder(req.body, req.user, { isCod: true });
    const customerTrackingToken = crypto.randomBytes(32).toString('hex');
    const deliveryOtp = generateDeliveryOtp();

    const created = await store.createOrder({
      ...order,
      trackingToken: customerTrackingToken,
      deliveryOtp,
      deliveryOtpVerified: false,
      paymentMethod: 'Cash on Delivery',
      paymentStatus: 'COD Pending',
      paymentId: '',
      gatewayOrderId: '',
      status: 'Pending',
      statusHistory: [
        {
          status: 'Pending',
          timestamp: new Date().toISOString(),
          note: 'Order placed (Cash on Delivery)'
        }
      ]
    });

    if (order.couponCode) await store.incrementCouponUsage(order.couponCode);

    const broadcast = req.app.get('broadcast');
    broadcast('orders:created', { order: created });
    broadcast('analytics:updated', { reason: 'order_created' });

    const whatsappNotification = getWhatsAppOrderStatus(created);
    res.status(201).json({
      order: sanitizeOrder(created, true, true),
      customerTrackingToken,
      whatsappNotification
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.patch('/:id/status', requireAdmin, async (req, res) => {
  try {
    const { status, note, deliveryOtp, otp, pin } = req.body || {};
    const allowed = ['Pending', 'Accepted', 'Preparing', 'Out for Delivery', 'Delivered', 'Cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }

    const existing = await store.getOrderByIdOrNumber(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Order not found.' });

    let statusNote = note;
    let extra = {};
    if (status === 'Delivered' && existing.deliveryOtp) {
      const providedPin = deliveryOtp ?? otp ?? pin ?? '';
      if (!verifyDeliveryOtp(existing.deliveryOtp, providedPin)) {
        return res.status(400).json({
          error: 'Enter the valid 4-digit delivery PIN from the customer to complete this order.'
        });
      }
      extra = { deliveryOtpVerified: true };
      if (!statusNote) statusNote = 'Delivery PIN verified • Order delivered';
    }

    const updated = await store.updateOrderStatus(req.params.id, status, statusNote, extra);
    if (!updated) return res.status(404).json({ error: 'Order not found.' });

    const broadcast = req.app.get('broadcast');
    broadcast('orders:updated', { order: updated });
    broadcast('analytics:updated', { reason: 'order_status_updated' });

    res.json({ order: sanitizeOrder(updated, true, false) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/:id/cancel', cancelOrderLimiter, optionalAuth, async (req, res) => {
  try {
    const existing = await store.getOrderByIdOrNumber(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const allowed = canAccessOrderDetails(existing, req.user, req.get('X-Order-Tracking-Token'));
    if (!allowed) {
      return res.status(403).json({
        error: 'Please sign in with the account that placed this order to cancel it.'
      });
    }

    if (existing.status === 'Cancelled') {
      return res.status(409).json({ error: 'This order is already cancelled.' });
    }

    if (!CANCELLABLE_CUSTOMER_STATUSES.includes(existing.status)) {
      return res.status(409).json({
        error: `Orders in "${existing.status}" stage cannot be cancelled online because preparation or dispatch has already begun. Please call +91 9755310549 / +91 9630093056 for urgent assistance.`
      });
    }

    const rawReason = typeof req.body?.reason === 'string' ? req.body.reason : '';
    const cleanedReason = rawReason.replace(/[\r\n]+/g, ' ').trim().slice(0, 240);
    const isOnlinePaid =
      existing.paymentMethod !== 'Cash on Delivery' && existing.paymentStatus === 'Paid';

    const noteParts = [
      `Order cancelled by customer${cleanedReason ? `: ${cleanedReason}` : ''}`
    ];
    if (isOnlinePaid) {
      noteParts.push('Online payment refund initiated (credited within 5–7 business days)');
    }

    const updated = await store.updateOrderStatus(
      existing._id || existing.orderNumber,
      'Cancelled',
      noteParts.join(' • ')
    );
    if (!updated) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const broadcast = req.app.get('broadcast');
    broadcast('orders:updated', { order: updated });
    broadcast('order:cancelled', { orderNumber: updated.orderNumber, order: updated });
    broadcast('analytics:updated', { reason: 'order_cancelled_by_customer' });

    return res.json({
      order: sanitizeOrder(updated, true, false),
      message: isOnlinePaid
        ? `Order #${updated.orderNumber} cancelled. Refund will be initiated within 24 hours.`
        : `Order #${updated.orderNumber} has been cancelled.`
    });
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

router.patch('/:id/delivery-agent', requireAdmin, async (req, res) => {
  try {
    const agentDigits = normalizeIndianPhone(req.body.phone);
    if (!agentDigits) {
      return res.status(400).json({ error: 'Enter a valid Indian delivery agent mobile number.' });
    }
    const agentPhone = `+91${agentDigits}`;
    const assigned = await store.updateOrderDeliveryAgent(req.params.id, agentPhone);
    if (!assigned) return res.status(404).json({ error: 'Order not found.' });

    let whatsappNotification = { status: 'not_requested' };
    if (assigned.whatsappOptIn) {
      const claimed = await store.claimOrderWhatsAppNotification(req.params.id, agentPhone);
      if (claimed) {
        try {
          whatsappNotification = await sendOrderConfirmation(claimed);
          await store.updateOrderWhatsAppNotification(
            req.params.id,
            whatsappNotification.status === 'sent' ? 'sent' : 'failed',
            agentPhone
          );
        } catch (err) {
          console.warn(`WhatsApp confirmation for ${assigned.orderNumber} failed: ${err.message}`);
          whatsappNotification = { status: 'failed' };
          await store.updateOrderWhatsAppNotification(req.params.id, 'failed', agentPhone);
        }
      } else {
        whatsappNotification = { status: assigned.whatsappNotificationStatus || 'sending' };
      }
    }

    const updated = await store.getOrderByIdOrNumber(req.params.id);
    req.app.get('broadcast')('orders:updated', { order: updated });
    res.json({ order: sanitizeOrder(updated, true), whatsappNotification });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
