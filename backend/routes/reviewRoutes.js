const express = require('express');
const store = require('../services/store');
const { optionalAuth, requireAdmin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const postReviewLimiter = createRateLimiter({ name: 'reviews:post', max: 8, windowMs: 60000 });

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const reviews = await store.getReviews(req.query.productId || null);
    res.set('Cache-Control', 'public, max-age=10, s-maxage=30, stale-while-revalidate=120');
    res.json({ reviews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', postReviewLimiter, optionalAuth, async (req, res) => {
  try {
    const { productId, productName, orderNumber, userName, userEmail, rating, comment } = req.body;
    const cleanComment = String(comment || '').trim();
    if (!productId || !cleanComment || !rating) {
      return res.status(400).json({ error: 'Product, star rating, and review comment are required.' });
    }
    if (cleanComment.length > 600) {
      return res.status(400).json({ error: 'Review comment must be under 600 characters.' });
    }

    const review = await store.createReview({
      productId,
      productName: productName || 'Radha Swami Sweets Special',
      orderNumber: orderNumber || '',
      userName: req.user?.name || userName || 'Verified Customer',
      userEmail: req.user?.email || userEmail || '',
      userAvatar: req.user?.avatar || '',
      rating: Math.min(5, Math.max(1, Number(rating))),
      comment: cleanComment
    });

    const [reviews, products] = await Promise.all([store.getReviews(), store.getProducts()]);
    const broadcast = req.app.get('broadcast');
    broadcast('reviews:updated', { review, reviews });
    broadcast('products:updated', { action: 'rating_updated', products });
    broadcast('analytics:updated', { reason: 'new_review' });

    res.status(201).json({ review });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id/reply', requireAdmin, async (req, res) => {
  try {
    const updated = await store.replyToReview(req.params.id, req.body.adminReply || '');
    if (!updated) return res.status(404).json({ error: 'Review not found.' });

    const reviews = await store.getReviews();
    req.app.get('broadcast')('reviews:updated', { review: updated, reviews });
    res.json({ review: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
