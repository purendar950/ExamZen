/* ============================================
   EXAMZEN — Auth module
   ============================================
   Talks to the Cloudflare Worker (supabase-proxy.js).
   Profile is cached in localStorage as `ez_user_cache` for
   instant UI render; full validation hits the Worker on demand.
   No Supabase tokens are ever stored in localStorage — only
   our HMAC-signed "ticket", which is short-lived.
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // CONFIG
  // ==========================================================
  // Pulled from /assets/js/config.js (window.EZ_CONFIG).
  // Falls back to sensible defaults if config.js isn't loaded
  // or the user hasn't filled in the workerUrl yet — in which
  // case the auth module becomes a no-op (signin/signup show
  // friendly errors instead of crashing the page).
  const _ezConfig = window.EZ_CONFIG || {};
  const CONFIG = {
    workerUrl:  _ezConfig.workerUrl || 'https://examzen-auth.YOUR-SUBDOMAIN.workers.dev',
    authEnabled: _ezConfig.features?.authEnabled !== false,

    // localStorage keys
    cacheKey: 'ez_user_cache',
    ticketKey: 'ez_session_ticket',

    // Cache lifetime — how long we trust the local profile snapshot
    // before re-validating with the Worker.
    cacheLifetimeMs: 6 * 60 * 60 * 1000,  // 6h
  };

  // ==========================================================
  // State
  // ==========================================================
  let currentUser = null;
  let currentTicket = null;
  let inflight = {};   // dedup concurrent calls
  const listeners = new Set();

  // ==========================================================
  // Cache helpers (read/write profile to localStorage)
  // ==========================================================
  function readCache() {
    try {
      const raw = localStorage.getItem(CONFIG.cacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed.expires_at && parsed.expires_at < Date.now()) {
        localStorage.removeItem(CONFIG.cacheKey);
        return null;
      }
      return parsed;
    } catch { return null; }
  }
  function writeCache(profile, ticket) {
    const payload = {
      profile,
      ticket,
      expires_at: Date.now() + CONFIG.cacheLifetimeMs,
      cached_at: Date.now(),
    };
    try { localStorage.setItem(CONFIG.cacheKey, JSON.stringify(payload)); } catch {}
  }
  function clearCache() {
    try {
      localStorage.removeItem(CONFIG.cacheKey);
      localStorage.removeItem(CONFIG.ticketKey);
    } catch {}
  }
  function readTicket() {
    try { return localStorage.getItem(CONFIG.ticketKey); } catch { return null; }
  }
  function writeTicket(t) {
    try { if (t) localStorage.setItem(CONFIG.ticketKey, t); } catch {}
  }

  // ==========================================================
  // Network helper
  // ==========================================================
  function notConfiguredError() {
    return new Error('Auth is not configured yet. Open /assets/js/config.js and set workerUrl to your deployed Cloudflare Worker.');
  }

  async function call(path, { method = 'POST', body, auth = true } = {}) {
    if (!CONFIG.authEnabled || !CONFIG.workerUrl || CONFIG.workerUrl.includes('YOUR-SUBDOMAIN')) {
      throw notConfiguredError();
    }
    const url = CONFIG.workerUrl.replace(/\/+$/, '') + path;
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const t = readTicket();
      if (t) headers.Authorization = 'Bearer ' + t;
    }
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { data = { ok: false, error: 'bad response' }; }
    if (!res.ok || !data.ok) {
      const err = new Error(data.error || data.message || 'request failed');
      err.status = res.status;
      err.details = data;
      throw err;
    }
    return data;
  }

  // ==========================================================
  // dedup helper
  // ==========================================================
  function dedup(key, fn) {
    if (inflight[key]) return inflight[key];
    inflight[key] = fn().finally(() => { delete inflight[key]; });
    return inflight[key];
  }

  // ==========================================================
  // State broadcast
  // ==========================================================
  function emit(event) {
    listeners.forEach(cb => {
      try { cb(event); } catch (e) { console.error('auth listener error', e); }
    });
    // Also broadcast on the window as a CustomEvent so cross-module
    // listeners (e.g. sync.js) can hook in without depending on
    // the auth module's internal pub/sub.
    //   restore → ez-auth-restore
    //   update  → ez-auth-update
    //   login   → ez-auth-login
    //   logout  → ez-auth-logout
    if (event && event.type) {
      const winEvent = 'ez-auth-' + event.type;
      try {
        window.dispatchEvent(new CustomEvent(winEvent, { detail: { user: event.user || null } }));
      } catch (e) { /* no-op in non-browser envs */ }
    }
  }

  // ==========================================================
  // Public API
  // ==========================================================
  const auth = {
    /** Currently signed-in user (from cache) or null */
    get user() { return currentUser; },
    get isAuthenticated() { return !!currentUser; },

    /** Subscribe to auth state events: 'login' | 'logout' | 'update' */
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },

    /** Restore session from cache. Call on every page load. */
    async restore() {
      // 1) instant render from cache
      const cached = readCache();
      if (cached?.profile) {
        currentUser = cached.profile;
        currentTicket = cached.ticket;
        emit({ type: 'restore', user: currentUser });
      }
      // 2) background validate with Worker (refreshes profile)
      if (readTicket()) {
        try {
          const fresh = await dedup('me', () => call('/auth/me'));
          if (fresh?.profile) {
            currentUser = fresh.profile;
            writeCache(currentUser, readTicket());
            emit({ type: 'update', user: currentUser });
          }
        } catch (e) {
          // Ticket invalid/expired — try refresh once
          if (e.status === 401) {
            try { await auth.refresh(); }
            catch { auth._clearLocal(); }
          }
        }
      }
      return currentUser;
    },

    /** Sign up */
    async signup({ email, password, name, username }) {
      validateEmail(email);
      validatePassword(password);
      if (!name) throw new Error('name is required');

      const data = await dedup('signup', () => call('/auth/signup', {
        body: { email, password, name, username },
        auth: false,
      }));

      currentTicket = data.ticket;
      currentUser = data.profile;
      writeTicket(currentTicket);
      writeCache(currentUser, currentTicket);
      emit({ type: 'login', user: currentUser });
      return currentUser;
    },

    /** Sign in */
    async signin({ email, password }) {
      validateEmail(email);
      if (!password) throw new Error('password is required');

      const data = await dedup('signin', () => call('/auth/signin', {
        body: { email, password },
        auth: false,
      }));

      currentTicket = data.ticket;
      currentUser = data.profile;
      writeTicket(currentTicket);
      writeCache(currentUser, currentTicket);
      emit({ type: 'login', user: currentUser });
      return currentUser;
    },

    /** Sign out */
    async signout() {
      try {
        await dedup('signout', () => call('/auth/signout', {
          body: { ticket: readTicket() },
        }));
      } catch (e) { /* ignore network errors on signout */ }
      auth._clearLocal();
    },

    /** Forgot password */
    async forgot(email) {
      validateEmail(email);
      return call('/auth/forgot', { body: { email }, auth: false });
    },

    /** Update profile (username, name, avatar_url, phone) */
    async update(updates) {
      const data = await dedup('update', () => call('/auth/update', { body: { updates } }));
      if (data.profile) {
        currentUser = { ...currentUser, ...data.profile };
        writeCache(currentUser, readTicket());
        emit({ type: 'update', user: currentUser });
      }
      return data.profile;
    },

    /** Refresh the session ticket */
    async refresh() {
      const t = readTicket();
      if (!t) throw new Error('no ticket to refresh');
      const data = await call('/auth/refresh', { body: { ticket: t } });
      currentTicket = data.ticket;
      writeTicket(currentTicket);
      writeCache(currentUser, currentTicket);
      return currentTicket;
    },

    /** Internal: wipe local state and notify */
    _clearLocal() {
      currentUser = null;
      currentTicket = null;
      clearCache();
      emit({ type: 'logout' });
    },
  };

  // ==========================================================
  // Validators
  // ==========================================================
  function validateEmail(e) {
    if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('please enter a valid email');
  }
  function validatePassword(p) {
    if (!p || p.length < 8) throw new Error('password must be at least 8 characters');
  }

  // ==========================================================
  // Expose
  // ==========================================================
  window.EZ = window.EZ || {};
  // Expose — both the module and the raw config (for debugging / tests)
  window.EZ.auth = auth;
  window.EZ.authConfig = CONFIG;
  // Backwards-compat: some modules reach for `auth.config`
  try { Object.defineProperty(auth, 'config', { value: CONFIG, enumerable: false }); } catch {}

  // Auto-restore on load (idempotent)
  document.addEventListener('DOMContentLoaded', () => {
    auth.restore();
  });
})();
