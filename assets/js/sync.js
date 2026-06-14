/* ============================================
   EXAMZEN — Cross-Device Sync (Phase 8)
   ============================================
   Keeps results and preferences in sync across
   devices via Firebase RTDB. Works alongside
   EZ.auth and EZ.submit.
   ============================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'ez_sync_state';
  const SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes
  const PUSH_QUEUE_KEY = 'ez_push_queue';
  const MAX_QUEUE = 50;

  // ==========================================================
  // State
  // ==========================================================
  let syncTimer = null;
  let isSyncing = false;
  let pendingCount = 0;

  // ==========================================================
  // Helpers
  // ==========================================================
  function log(...args) { console.debug('[EZ Sync]', ...args); }

  function getState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch { return {}; }
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // ==========================================================
  // Push queue — queue local changes for remote push
  // ==========================================================
  function getQueue() {
    try {
      return JSON.parse(localStorage.getItem(PUSH_QUEUE_KEY) || '[]');
    } catch { return []; }
  }

  function pushQueue(op) {
    const q = getQueue();
    q.unshift({ ...op, ts: Date.now() });
    if (q.length > MAX_QUEUE) q.splice(MAX_QUEUE);
    localStorage.setItem(PUSH_QUEUE_KEY, JSON.stringify(q));
    pendingCount = q.length;
  }

  function drainQueue() {
    const q = getQueue();
    localStorage.setItem(PUSH_QUEUE_KEY, '[]');
    pendingCount = 0;
    return q;
  }

  // ==========================================================
  // Preferences sync (exam targets, weekly goal, theme, etc.)
  // ==========================================================
  function getLocalPrefs() {
    return {
      targets: JSON.parse(localStorage.getItem('ez_exam_targets') || '[]'),
      weeklyGoal: JSON.parse(localStorage.getItem('ez_weekly_goal') || 'null'),
      theme: localStorage.getItem('ez_theme') || 'dark',
    };
  }

  function applyRemotePrefs(prefs) {
    if (!prefs) return;
    if (prefs.targets)  localStorage.setItem('ez_exam_targets',  JSON.stringify(prefs.targets));
    if (prefs.weeklyGoal) localStorage.setItem('ez_weekly_goal', JSON.stringify(prefs.weeklyGoal));
    if (prefs.theme) {
      localStorage.setItem('ez_theme', prefs.theme);
      document.documentElement.setAttribute('data-theme', prefs.theme);
    }
  }

  // ==========================================================
  // Firebase operations (dynamic import)
  // ==========================================================
  async function getDb() {
    const submitConfig = window.EZ?.submit?.config;
    if (!submitConfig?.useFirebase) return null;

    try {
      const [appMod, dbMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js'),
      ]);

      const { initializeApp, getApps } = appMod;
      const { getDatabase } = dbMod;

      // Only init once — reuse if already initialized
      const existing = getApps().find(a => a.name === 'ez-sync');
      const app = existing || initializeApp(submitConfig.firebaseConfig, 'ez-sync');
      return getDatabase(app);
    } catch (e) {
      log('Firebase unavailable:', e.message);
      return null;
    }
  }

  async function pushToRemote(db, userId, localHistory, localPrefs) {
    const { ref, set, serverTimestamp } = await import(
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js'
    );

    const payload = {
      results: localHistory,
      prefs: localPrefs,
      pushedAt: serverTimestamp(),
      clientId: getClientId(),
    };

    await set(ref(db, `sync/${userId}`), payload);
    log('Pushed to remote:', localHistory.length, 'results, prefs updated.');
  }

  async function pullFromRemote(db, userId) {
    const { ref, get } = await import(
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js'
    );

    const snap = await get(ref(db, `sync/${userId}`));
    if (!snap.exists()) return null;
    return snap.val();
  }

  // ==========================================================
  // Client ID — stable device identifier
  // ==========================================================
  function getClientId() {
    let id = localStorage.getItem('ez_client_id');
    if (!id) {
      id = 'c_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('ez_client_id', id);
    }
    return id;
  }

  // ==========================================================
  // Merge strategy: newest wins per result
  // ==========================================================
  function mergeResults(local, remote) {
    if (!remote || !Array.isArray(remote)) return local;
    const map = new Map();
    for (const r of local) map.set(r.mockId, r);
    for (const r of remote) {
      const localTs = r.savedAt || 0;
      const remoteTs = r.submittedAt || r.updatedAt || 0;
      if (!map.has(r.mockId) || remoteTs > localTs) {
        map.set(r.mockId, r);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.submittedAt || b.savedAt || 0) - (a.submittedAt || a.savedAt || 0)
    );
  }

  // ==========================================================
  // Full bidirectional sync
  // ==========================================================
  async function doSync() {
    if (isSyncing) return;
    isSyncing = true;

    try {
      const db = await getDb();
      if (!db) { isSyncing = false; return; }

      const userId = EZ?.auth?.user?.id;
      if (!userId || userId === 'anonymous') {
        log('Not signed in, skipping sync.');
        isSyncing = false;
        return;
      }

      const state = getState();
      const localHistory = window.EZ?.submit?.getAllHistory() || [];
      const localPrefs  = getLocalPrefs();

      // 1. Push local changes to remote
      if (pendingCount > 0 || !state.lastSyncedAt) {
        await pushToRemote(db, userId, localHistory, localPrefs);
        state.lastSyncedAt = Date.now();
        saveState(state);
      }

      // 2. Pull remote data
      const remote = await pullFromRemote(db, userId);
      if (remote) {
        // Merge results
        if (remote.results && remote.results.length) {
          const merged = mergeResults(localHistory, remote.results);
          localStorage.setItem('ez_results_history', JSON.stringify(merged));
          // Notify submit module to re-read
          window.dispatchEvent(new CustomEvent('ez-sync-complete', {
            detail: { merged, source: 'remote', count: merged.length }
          }));
          log('Merged results from remote. Total:', merged.length);
        }

        // Apply preferences
        if (remote.prefs) {
          applyRemotePrefs(remote.prefs);
        }
      }

      log('Sync complete.');
    } catch (e) {
      log('Sync error:', e.message);
    } finally {
      isSyncing = false;
    }
  }

  // ==========================================================
  // Manual sync (triggered by user or after auth)
  // ==========================================================
  function scheduleSync() {
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(doSync, SYNC_INTERVAL);
  }

  // ==========================================================
  // Auth lifecycle integration
  // ==========================================================
  function init() {
    if (typeof window === 'undefined') return;

    // After sign-in: immediate sync + start periodic
    window.addEventListener('ez-auth-login', async () => {
      log('Sign-in detected, running initial sync...');
      // Pull remote first to get latest, then push local
      const db = await getDb();
      if (!db) return;

      const userId = EZ?.auth?.user?.id;
      if (!userId || userId === 'anonymous') return;

      try {
        const remote = await pullFromRemote(db, userId);
        if (remote?.results) {
          const localHistory = window.EZ?.submit?.getAllHistory() || [];
          const merged = mergeResults(localHistory, remote.results);
          localStorage.setItem('ez_results_history', JSON.stringify(merged));
          if (merged.length !== localHistory.length) {
            window.dispatchEvent(new CustomEvent('ez-sync-complete', {
              detail: { merged, source: 'remote', count: merged.length }
            }));
          }
        }
        if (remote?.prefs) applyRemotePrefs(remote.prefs);
      } catch (e) {
        log('Initial sync pull failed:', e.message);
      }

      scheduleSync();
    });

    // After sign-out: stop periodic sync
    window.addEventListener('ez-auth-logout', () => {
      log('Signed out, stopping sync.');
      if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
      pendingCount = 0;
    });

    // On result saved: bump pending count so next sync pushes
    window.addEventListener('ez-result-saved', () => {
      pushQueue({ type: 'result' });
      log('Result queued for sync.');
    });

    // On preference change: queue a push
    window.addEventListener('ez-prefs-changed', () => {
      pushQueue({ type: 'prefs' });
    });

    // Expose sync status
    window.addEventListener('ez-sync-status', (e) => {
      e.detail.resolve({
        pending: pendingCount,
        lastSyncedAt: getState().lastSyncedAt,
        syncing: isSyncing,
      });
    });

    log('Sync module initialized. Client ID:', getClientId());
  }

  // ==========================================================
  // Public API
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.sync = {
    /** Trigger a manual sync now */
    async now() {
      await doSync();
    },

    /** Start periodic background sync (auto-called on login) */
    start() {
      scheduleSync();
    },

    /** Stop periodic sync */
    stop() {
      if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    },

    /** Get sync status */
    async status() {
      return new Promise(resolve => {
        window.dispatchEvent(new CustomEvent('ez-sync-status', { detail: { resolve } }));
      });
    },

    /** Get client ID */
    getClientId,

    /** Pending operation count */
    get pending() { return pendingCount; },
  };

  // Auto-init
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();