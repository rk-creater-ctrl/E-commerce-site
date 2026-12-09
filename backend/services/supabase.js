let runtimeActive = false;
let lastSchemaReady = null;

function getConfig() {
  return {
    url: String(process.env.SUPABASE_URL || '').replace(/\/$/, ''),
    secretKey: String(process.env.SUPABASE_SECRET_KEY || '').trim(),
    publishableKey: String(process.env.SUPABASE_PUBLISHABLE_KEY || '').trim()
  };
}

function isConfigured() {
  const { url, secretKey } = getConfig();
  return Boolean(url && secretKey);
}

function isActive() {
  return runtimeActive && isConfigured();
}

function setActive(value, schemaReady = null) {
  runtimeActive = Boolean(value);
  if (schemaReady !== null) {
    lastSchemaReady = Boolean(schemaReady);
  }
}

function isSchemaReady() {
  return lastSchemaReady === true;
}

async function request(method, pathAndQuery, { body = undefined, prefer = '', timeoutMs = 15000 } = {}) {
  const { url, secretKey } = getConfig();
  if (!url || !secretKey) {
    const err = new Error('Supabase environment variables are not configured.');
    err.status = 503;
    throw err;
  }

  const maxAttempts = method === 'GET' ? 2 : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const attemptTimeout = method === 'GET' && attempt === 0 ? Math.min(timeoutMs, 7500) : timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), attemptTimeout);
    try {
      const headers = {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
        Accept: 'application/json'
      };
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      if (prefer) {
        headers.Prefer = prefer;
      }

      const res = await fetch(`${url}/rest/v1/${pathAndQuery.replace(/^\//, '')}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal
      });

      const text = await res.text();
      let parsed = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }

      if (!res.ok) {
        const msg =
          (parsed && typeof parsed === 'object' && (parsed.message || parsed.error || parsed.hint)) ||
          `Supabase HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        err.code = parsed && typeof parsed === 'object' ? parsed.code : undefined;
        err.details = parsed && typeof parsed === 'object' ? parsed.details : undefined;
        throw err;
      }

      return parsed;
    } catch (err) {
      const transientNetworkErr = !err?.status;
      if (transientNetworkErr && attempt + 1 < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

function buildQuery(params = {}) {
  const parts = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

function encodeFilterValue(val) {
  return encodeURIComponent(String(val));
}

async function select(table, { select: cols = '*', filters = [], order = '', limit = null, timeoutMs } = {}) {
  const queryParts = [`select=${encodeURIComponent(cols)}`];
  for (const f of filters) {
    if (f) queryParts.push(f);
  }
  if (order) queryParts.push(`order=${encodeURIComponent(order)}`);
  if (limit !== null && limit !== undefined) queryParts.push(`limit=${Number(limit)}`);
  const rows = await request(
    'GET',
    `${table}?${queryParts.join('&')}`,
    timeoutMs ? { timeoutMs } : undefined
  );
  return Array.isArray(rows) ? rows : [];
}

async function selectOne(table, options = {}) {
  const rows = await select(table, { ...options, limit: 1 });
  return rows[0] || null;
}

async function insert(table, payload, { upsert = false, onConflict = '' } = {}) {
  const preferParts = ['return=representation'];
  if (upsert) preferParts.push('resolution=merge-duplicates');
  const query = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
  const rows = await request('POST', `${table}${query}`, {
    body: payload,
    prefer: preferParts.join(',')
  });
  return Array.isArray(rows) ? (Array.isArray(payload) ? rows : rows[0] || null) : rows;
}

async function patch(table, filters = [], updates = {}) {
  const queryParts = filters.filter(Boolean);
  if (!queryParts.length) {
    throw new Error(`Refusing unfiltered PATCH on Supabase table "${table}".`);
  }
  const rows = await request('PATCH', `${table}?${queryParts.join('&')}`, {
    body: updates,
    prefer: 'return=representation'
  });
  return Array.isArray(rows) ? rows : [];
}

async function del(table, filters = []) {
  const queryParts = filters.filter(Boolean);
  if (!queryParts.length) {
    throw new Error(`Refusing unfiltered DELETE on Supabase table "${table}".`);
  }
  const rows = await request('DELETE', `${table}?${queryParts.join('&')}`, {
    prefer: 'return=representation'
  });
  return Array.isArray(rows) ? rows : [];
}

async function rpc(fnName, args = {}) {
  return request('POST', `rpc/${encodeURIComponent(fnName)}`, { body: args });
}

function isMissingSchemaError(err) {
  return (
    err?.code === 'PGRST205' ||
    err?.code === '42P01' ||
    /could not find the table|relation .* does not exist/i.test(String(err?.message || ''))
  );
}

/**
 * Validates that this server can reach its configured Supabase REST API and checks schema readiness.
 * Keys deliberately stay server-side; callers receive only a safe status.
 */
async function getStatus() {
  const { url, secretKey, publishableKey } = getConfig();
  if (!url || !secretKey) {
    return {
      configured: false,
      connected: false,
      tablesReady: false,
      error: 'Supabase environment variables are not configured.'
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const probePath =
      lastSchemaReady === true ? `${url}/rest/v1/products?select=id&limit=1` : `${url}/rest/v1/`;
    const response = await fetch(probePath, {
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`
      },
      signal: controller.signal
    });

    let tablesReady = isSchemaReady();
    if (response.ok && lastSchemaReady === null) {
      const openapi = await response.json().catch(() => null);
      const paths = Object.keys(openapi?.paths || {});
      tablesReady = paths.includes('/products') && paths.includes('/orders') && paths.includes('/users');
    }

    return {
      configured: true,
      connected: response.ok,
      tablesReady,
      url,
      publishableKeyConfigured: Boolean(publishableKey),
      error: !response.ok
        ? `Supabase returned HTTP ${response.status}.`
        : !tablesReady
          ? 'Supabase connected, but tables are not created yet. Run backend/supabase/schema.sql in Supabase SQL Editor.'
          : null
    };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      tablesReady: false,
      url,
      publishableKeyConfigured: Boolean(publishableKey),
      error: error.name === 'AbortError' ? 'Supabase connection timed out.' : error.message
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  isConfigured,
  isActive,
  setActive,
  isSchemaReady,
  getStatus,
  request,
  buildQuery,
  encodeFilterValue,
  select,
  selectOne,
  insert,
  patch,
  del,
  rpc,
  isMissingSchemaError
};
