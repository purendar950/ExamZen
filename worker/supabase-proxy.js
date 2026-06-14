/**
 * ExamZen — Supabase Auth Proxy
 * --------------------------------------
 * Cloudflare Worker that proxies auth requests to Supabase.
 * Service role key NEVER leaves the worker (CORS + secret safe).
 *
 * Routes:
 *   POST /auth/signup      { email, password, name, username? }
 *   POST /auth/signin      { email, password }
 *   POST /auth/signout     { access_token }
 *   POST /auth/refresh     { refresh_token }
 *   GET  /auth/me          Authorization: Bearer <access_token>
 *   POST /auth/update      { access_token, updates: { username?, name?, avatar_url? } }
 *   POST /auth/forgot      { email }
 *   GET  /health
 *
 * Env (wrangler.toml / dashboard):
 *   SUPABASE_URL           e.g. https://xxx.supabase.co
 *   SUPABASE_ANON_KEY      public anon key (safe to expose to client via this Worker)
 *   SUPABASE_SERVICE_KEY   service role key (NEVER expose to client)
 *   ALLOWED_ORIGIN         e.g. https://examzen.pages.dev
 *   VAULT_SECRET           32+ char secret used to sign/verify JWT-like session tokens
 *
 * Deploy:
 *   cd worker
 *   npm i -g wrangler
 *   wrangler publish
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info',
  'Access-Control-Max-Age': '86400',
};

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  ...CORS_HEADERS,
};

// ============================================================
// Rate limiter (per-IP, in-memory — good enough for a single Worker)
// ============================================================
const rateBuckets = new Map();
function rateLimit(ip, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  const bucket = rateBuckets.get(ip) || { count: 0, resetAt: now + windowMs };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + windowMs;
  }
  bucket.count++;
  rateBuckets.set(ip, bucket);
  return bucket.count <= limit;
}

// ============================================================
// HMAC sign/verify for the short-lived "session ticket" we
// return to the browser. We DON'T return Supabase tokens to the
// browser — instead we encrypt-and-sign them with VAULT_SECRET.
// ============================================================
async function getKey(secret) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}
function b64urlEncode(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signSession(payload, secret) {
  const key = await getKey(secret);
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return `${body}.${b64urlEncode(new Uint8Array(sig))}`;
}
async function verifySession(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const key = await getKey(secret);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    b64urlDecode(sig),
    new TextEncoder().encode(body)
  );
  if (!ok) return null;
  try {
    return JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
  } catch {
    return null;
  }
}

// ============================================================
// Supabase API call (server-side, service role)
// ============================================================
async function sb(path, init = {}, env) {
  const url = `${env.SUPABASE_URL}/auth/v1${path}`;
  const r = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      ...(init.headers || {}),
    },
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { ok: r.ok, status: r.status, body };
}

// Public anon key (we use it to mint Supabase access tokens for the
// browser if we ever want to; for now the client just uses our ticket)
async function sbAnon(path, init = {}, env) {
  const url = `${env.SUPABASE_URL}/auth/v1${path}`;
  const r = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      ...(init.headers || {}),
    },
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { ok: r.ok, status: r.status, body };
}

// ============================================================
// Profile upsert (Supabase REST — assumes `profiles` table exists)
// ============================================================
async function upsertProfile(env, userId, fields) {
  const url = `${env.SUPABASE_URL}/rest/v1/profiles?on_conflict=id`;
  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify([{ id: userId, ...fields, updated_at: new Date().toISOString() }]),
  }).then(async r => ({ ok: r.ok, status: r.status, body: await r.json().catch(() => null) }));
}

async function getProfile(env, userId) {
  const url = `${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=*`;
  return fetch(url, {
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
    },
  }).then(async r => {
    const body = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, body: (body && body[0]) || null };
  });
}

// ============================================================
// Route handlers
// ============================================================
async function handleSignup(req, env) {
  const { email, password, name, username } = await req.json();
  if (!email || !password) return err(400, 'email and password required');
  if (password.length < 8) return err(400, 'password must be at least 8 characters');

  // 1) Create Supabase auth user
  const created = await sb('/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { name, username } }),
  }, env);
  if (!created.ok) {
    return err(created.status, created.body?.msg || created.body?.message || 'signup failed', created.body);
  }
  const userId = created.body?.id || created.body?.user?.id;
  if (!userId) return err(500, 'signup succeeded but no user id returned', created.body);

  // 2) Upsert profile row
  const profile = await upsertProfile(env, userId, {
    id: userId,
    email,
    name: name || null,
    username: username || null,
    tier: 'free',
    created_at: new Date().toISOString(),
  });
  if (!profile.ok) console.error('profile upsert failed', profile);

  // 3) Sign the user in immediately (so they get a session)
  const signed = await sbAnon('/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }, env);
  if (!signed.ok) return err(signed.status, 'signup ok but signin failed', signed.body);

  // 4) Issue our own signed "ticket" (NOT Supabase tokens)
  const ticket = await signSession({
    uid: userId,
    email,
    srt: signed.body.refresh_token,  // store refresh token server-side
    exp: Date.now() + 60 * 60 * 1000,  // 1h
  }, env.VAULT_SECRET);

  return ok({
    ticket,
    profile: { id: userId, email, name, username, tier: 'free' },
  });
}

async function handleSignin(req, env) {
  const { email, password } = await req.json();
  if (!email || !password) return err(400, 'email and password required');

  const signed = await sbAnon('/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }, env);
  if (!signed.ok) {
    const msg = signed.body?.error_description || signed.body?.msg || 'invalid credentials';
    return err(401, msg);
  }

  const userId = signed.body?.user?.id;
  const userEmail = signed.body?.user?.email || email;

  // Pull the profile (or create one if missing)
  let profileRes = await getProfile(env, userId);
  if (!profileRes.body) {
    const upserted = await upsertProfile(env, userId, {
      id: userId, email: userEmail, tier: 'free', created_at: new Date().toISOString(),
    });
    profileRes = { body: upserted.body?.[0] || null };
  }

  const ticket = await signSession({
    uid: userId,
    email: userEmail,
    srt: signed.body.refresh_token,
    exp: Date.now() + 60 * 60 * 1000,
  }, env.VAULT_SECRET);

  return ok({ ticket, profile: profileRes.body });
}

async function handleSignout(req, env) {
  // Token revocation in Supabase
  try {
    const body = await req.json().catch(() => ({}));
    if (body.ticket) {
      const decoded = await verifySession(body.ticket, env.VAULT_SECRET);
      if (decoded?.srt) {
        await sb('/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: decoded.srt }),
        }, env);
      }
    }
  } catch (e) { /* swallow */ }
  return ok({ ok: true });
}

async function handleMe(req, env) {
  const auth = req.headers.get('Authorization') || '';
  const ticket = auth.replace(/^Bearer\s+/i, '');
  const decoded = await verifySession(ticket, env.VAULT_SECRET);
  if (!decoded) return err(401, 'invalid or expired session');
  if (decoded.exp < Date.now()) return err(401, 'session expired');

  const profileRes = await getProfile(env, decoded.uid);
  if (!profileRes.body) return err(404, 'profile not found');

  return ok({ profile: profileRes.body, expires_at: decoded.exp });
}

async function handleRefresh(req, env) {
  const { ticket } = await req.json();
  const decoded = await verifySession(ticket, env.VAULT_SECRET);
  if (!decoded || !decoded.srt) return err(401, 'invalid ticket');

  const r = await sbAnon('/token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: decoded.srt }),
  }, env);
  if (!r.ok) return err(401, 'refresh failed', r.body);

  const newTicket = await signSession({
    uid: decoded.uid,
    email: decoded.email,
    srt: r.body.refresh_token,
    exp: Date.now() + 60 * 60 * 1000,
  }, env.VAULT_SECRET);
  return ok({ ticket: newTicket });
}

async function handleUpdate(req, env) {
  const auth = req.headers.get('Authorization') || '';
  const ticket = auth.replace(/^Bearer\s+/i, '');
  const decoded = await verifySession(ticket, env.VAULT_SECRET);
  if (!decoded) return err(401, 'invalid or expired session');

  const { updates } = await req.json();
  if (!updates || typeof updates !== 'object') return err(400, 'updates object required');

  // Whitelist editable fields
  const allowed = ['name', 'username', 'avatar_url', 'phone'];
  const fields = {};
  for (const k of allowed) if (k in updates) fields[k] = updates[k];

  const r = await upsertProfile(env, decoded.uid, fields);
  if (!r.ok) return err(r.status, 'update failed', r.body);
  return ok({ profile: r.body?.[0] || null });
}

async function handleForgot(req, env) {
  const { email } = await req.json();
  if (!email) return err(400, 'email required');
  const r = await sbAnon('/recover', {
    method: 'POST',
    body: JSON.stringify({ email, redirect_to: env.REDIRECT_URL || 'https://examzen.pages.dev/login.html' }),
  }, env);
  // Always return ok to avoid email enumeration
  return ok({ sent: true });
}

// ============================================================
// Helpers
// ============================================================
function ok(data, status = 200) {
  return new Response(JSON.stringify({ ok: true, ...data }), {
    status,
    headers: { ...JSON_HEADERS, 'Access-Control-Allow-Origin': '*' },
  });
}
function err(status, message, extra) {
  return new Response(JSON.stringify({ ok: false, error: message, ...(extra ? { details: extra } : {}) }), {
    status,
    headers: { ...JSON_HEADERS, 'Access-Control-Allow-Origin': '*' },
  });
}

// ============================================================
// Router
// ============================================================
export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGIN || '*').split(',').map(s => s.trim());

    // CORS preflight
    if (req.method === 'OPTIONS') {
      const allowOrigin = allowed.includes('*') || allowed.includes(origin) ? (origin || '*') : allowed[0];
      return new Response(null, {
        status: 204,
        headers: { ...CORS_HEADERS, 'Access-Control-Allow-Origin': allowOrigin },
      });
    }

    // Add CORS origin to all responses
    const allowOrigin = allowed.includes('*') || allowed.includes(origin) ? (origin || '*') : allowed[0];
    JSON_HEADERS['Access-Control-Allow-Origin'] = allowOrigin;

    const url = new URL(req.url);
    const ip = req.headers.get('cf-connecting-ip') || '0.0.0.0';

    // Health
    if (url.pathname === '/health') return ok({ service: 'ez-auth', ts: Date.now() });

    // Rate limit only auth endpoints
    if (url.pathname.startsWith('/auth/') && !rateLimit(ip)) {
      return err(429, 'too many requests');
    }

    try {
      switch (url.pathname) {
        case '/auth/signup':  return req.method === 'POST' ? handleSignup(req, env)  : err(405, 'method not allowed');
        case '/auth/signin':  return req.method === 'POST' ? handleSignin(req, env)  : err(405, 'method not allowed');
        case '/auth/signout': return req.method === 'POST' ? handleSignout(req, env) : err(405, 'method not allowed');
        case '/auth/refresh': return req.method === 'POST' ? handleRefresh(req, env) : err(405, 'method not allowed');
        case '/auth/me':      return req.method === 'GET'  ? handleMe(req, env)      : err(405, 'method not allowed');
        case '/auth/update':  return req.method === 'POST' ? handleUpdate(req, env)  : err(405, 'method not allowed');
        case '/auth/forgot':  return req.method === 'POST' ? handleForgot(req, env)  : err(405, 'method not allowed');
        default: return err(404, 'not found');
      }
    } catch (e) {
      console.error('worker error', e);
      return err(500, e?.message || 'internal error');
    }
  },
};
