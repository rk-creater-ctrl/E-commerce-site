// Lightweight sliding-window IP rate limiter (serverless & single-node safe)
const buckets = new Map();

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({
  name = 'default',
  windowMs = 60000,
  max = 20,
  message = 'Too many requests. Please slow down and try again shortly.'
} = {}) {
  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = `${name}:${getClientIp(req)}`;

    if (buckets.size > 5000) {
      for (const [k, timestamps] of buckets) {
        if (!timestamps.some((t) => now - t < windowMs)) {
          buckets.delete(k);
        }
      }
    }

    const recent = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: message });
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

module.exports = {
  createRateLimiter
};
