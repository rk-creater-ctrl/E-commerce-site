const fs = require('fs');
const path = require('path');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const store = require('../services/store');
const { signToken, requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const ENV_PATH = path.join(__dirname, '..', '.env');

const authHits = new Map();
function authRateLimit(req, res, next) {
  const now = Date.now();
  const key = `${req.ip || 'unknown'}:${req.path}`;
  if (authHits.size > 2000) {
    for (const [k, timestamps] of authHits) {
      if (!timestamps.some((t) => now - t < 60000)) authHits.delete(k);
    }
  }
  const recent = (authHits.get(key) || []).filter((t) => now - t < 60000);
  if (recent.length >= 15) {
    return res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute and try again.' });
  }
  recent.push(now);
  authHits.set(key, recent);
  next();
}

router.get('/config', (_req, res) => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  res.json({
    googleClientId: clientId && !/your_google_client_id/i.test(clientId) ? clientId : ''
  });
});

router.post('/config', requireAdmin, (req, res) => {
  try {
    const clientId = String(req.body?.googleClientId || '').trim();
    if (!clientId || !clientId.includes('.apps.googleusercontent.com') || /[\r\n]/.test(clientId)) {
      return res.status(400).json({
        error: 'Please enter a valid Google OAuth Client ID ending in .apps.googleusercontent.com'
      });
    }
    process.env.GOOGLE_CLIENT_ID = clientId;
    if (!process.env.VERCEL) {
      let envContent = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
      if (/^GOOGLE_CLIENT_ID=.*$/m.test(envContent)) {
        envContent = envContent.replace(/^GOOGLE_CLIENT_ID=.*$/m, `GOOGLE_CLIENT_ID=${clientId}`);
      } else {
        const sep = envContent && !envContent.endsWith('\n') ? '\n' : '';
        envContent = `${envContent}${sep}GOOGLE_CLIENT_ID=${clientId}\n`;
      }
      const tmpPath = `${ENV_PATH}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, envContent, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, ENV_PATH);
    }
    res.json({ success: true, googleClientId: clientId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save Google Client ID: ' + err.message });
  }
});

// Unified Email + Password Sign Up (Customer & Admin auto-detected by role)
router.post('/signup', authRateLimit, async (req, res) => {
  try {
    const { name, email, phone, password } = req.body || {};
    const user = await store.registerEmailUser({ name, email, phone, password });
    const token = signToken(user);
    req.app.get('broadcast')?.('analytics:updated', { reason: 'user_signup' });
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Unified Email or Mobile + Password Sign In
router.post('/login', authRateLimit, async (req, res) => {
  try {
    const { identifier, email, phone, password } = req.body || {};
    const user = await store.loginEmailUser({
      identifier: identifier || email || phone,
      password
    });
    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

// Dedicated Password-Only Admin Console Sign In (initial password: 12345678)
router.post('/admin-login', authRateLimit, async (req, res) => {
  try {
    const { password } = req.body || {};
    const user = await store.verifyAdminPassword(password);
    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

router.put('/admin-password', requireAdmin, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const result = await store.updateAdminPassword(currentPassword, newPassword);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Optional Google OAuth 2.0 Sign In
router.post('/google', authRateLimit, async (req, res) => {
  try {
    const { accessToken, credential, portal } = req.body || {};
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId || /your_google_client_id/i.test(clientId)) {
      return res.status(400).json({ error: 'Google OAuth Client ID is not configured.' });
    }

    let profile = null;
    if (accessToken) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let googleRes;
      try {
        googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!googleRes.ok) {
        return res.status(401).json({ error: 'Invalid or expired Google OAuth token.' });
      }
      const payload = await googleRes.json();
      if (!payload?.email || payload.email_verified === false) {
        return res.status(401).json({ error: 'Google account email is missing or unverified.' });
      }
      profile = {
        name: payload.name || payload.given_name || payload.email.split('@')[0],
        email: payload.email,
        avatar: payload.picture || '',
        googleId: payload.sub,
        requestedRole: portal === 'admin' ? 'admin' : 'customer'
      };
    } else if (credential) {
      const client = new OAuth2Client(clientId);
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      const payload = ticket.getPayload();
      if (!payload?.email || payload.email_verified === false) {
        return res.status(401).json({ error: 'Google account email is missing or unverified.' });
      }
      profile = {
        name: payload.name || payload.email.split('@')[0],
        email: payload.email,
        avatar: payload.picture || '',
        googleId: payload.sub,
        requestedRole: portal === 'admin' ? 'admin' : 'customer'
      };
    } else {
      return res.status(400).json({ error: 'Google OAuth token is required.' });
    }

    const user = await store.findOrCreateGoogleUser(profile);
    const token = signToken(user);
    req.app.get('broadcast')?.('analytics:updated', { reason: 'user_google_signin' });
    res.json({ token, user });
  } catch (err) {
    res.status(401).json({ error: 'Google Sign-In failed: ' + err.message });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const dbUser = await store.getUserById(req.user.id);
    const user = dbUser || req.user;
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/profile', requireAuth, async (req, res) => {
  try {
    const { name, phone, savedAddress } = req.body || {};
    const updated = await store.updateUserProfile(req.user.id, { name, phone, savedAddress });
    const token = signToken(updated);
    res.json({ token, user: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Admin Customer Directory with Order Stats
router.get('/customers', requireAdmin, async (_req, res) => {
  try {
    const customers = await store.getCustomersWithStats();
    res.json({ customers });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
