/* ============================================
   EXAMZEN — Submit module (Phase 8)
   ============================================
   Submits quiz results to Firebase RTDB with
   full localStorage fallback. Cross-device sync
   is handled by sync.js.
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // CONFIG — Firebase project settings
  // ==========================================================
  // Values are read from /assets/js/config.js (window.EZ_CONFIG.firebase).
  // Fall back to safe no-op defaults so the rest of the module
  // works in local-only mode (results save to localStorage).
  const _ezConfig = window.EZ_CONFIG || {};
  const _fb = _ezConfig.firebase || {};
  const CONFIG = {
    firebaseConfig: _fb.config || {
      apiKey: '', authDomain: '', databaseURL: '',
      projectId: '', storageBucket: '', messagingSenderId: '', appId: '',
    },
    useFirebase: !!_fb.enabled,   // auto-derived from EZ_CONFIG.firebase.enabled
    syncEnabled: _ezConfig.features?.syncEnabled !== false,
    localStorageKey: 'ez_results_history',
    maxLocalResults: 50,  // cap local history
    // H-5 fix: single source of truth for scoring defaults.
    // SSC standard = 2 marks per question + 0.5 negative per wrong answer.
    scoring: {
      defaultMarks:         2,
      defaultNegativeMarks: 0.5,
      minScore:             0,   // floor (negative totals clamp here)
    },
  };

  // ==========================================================
  // H-5 fix: canonical scoring helper. quiz.js and subject.js both
  // delegate to this so the score hero and the section breakdown
  // always agree. Returns { score, correct, wrong, maxScore }.
  // ==========================================================
  function computeScore(questions, answers) {
    const marks = CONFIG.scoring.defaultMarks;
    const neg   = CONFIG.scoring.defaultNegativeMarks;
    let score = 0, correct = 0, wrong = 0, maxScore = 0;
    for (const q of (questions || [])) {
      const m = q.marks != null ? q.marks : marks;
      maxScore += m;
      const picked = answers?.[q.id];
      if (picked === undefined) continue;
      if (picked === q.correctOption) { correct++; score += m; }
      else {
        const n = q.negativeMarks != null ? q.negativeMarks : neg;
        wrong++; score -= n;
      }
    }
    score = Math.max(CONFIG.scoring.minScore, score);
    return {
      score:   Math.round(score * 100) / 100,
      correct,
      wrong,
      maxScore: Math.round(maxScore * 100) / 100,
    };
  }

  // ==========================================================
  // State
  // ==========================================================
  let firebaseInitialized = false;
  let db = null;

  // ==========================================================
  // Firebase init (dynamic import — keeps initial load light)
  // ==========================================================
  async function initFirebase() {
    if (!CONFIG.useFirebase || firebaseInitialized) return;
    const { apiKey, databaseURL } = CONFIG.firebaseConfig;
    if (!apiKey || !databaseURL) return;

    try {
      const [appMod, dbMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js'),
      ]);

      const { initializeApp } = appMod;
      const { getDatabase } = dbMod;

      const app = initializeApp(CONFIG.firebaseConfig);
      db = getDatabase(app);
      firebaseInitialized = true;
      console.info('[EZ Submit] Firebase RTDB connected.');
    } catch (e) {
      console.warn('[EZ Submit] Firebase init failed, falling back to localStorage:', e.message);
    }
  }

  // ==========================================================
  // LocalStorage helpers
  // ==========================================================
  function getLocalHistory() {
    try {
      const raw = localStorage.getItem(CONFIG.localStorageKey);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  function saveLocal(payload) {
    const history = getLocalHistory();
    // Replace existing entry for same mockId or prepend new
    const existingIdx = history.findIndex(r => r.mockId === payload.mockId);
    const entry = { ...payload, savedAt: Date.now(), id: payload.mockId + '_' + Date.now() };
    if (existingIdx !== -1) {
      history.splice(existingIdx, 1, entry);
    } else {
      history.unshift(entry);
    }
    if (history.length > CONFIG.maxLocalResults) {
      history.splice(CONFIG.maxLocalResults);
    }
    localStorage.setItem(CONFIG.localStorageKey, JSON.stringify(history));
    return entry;
  }

  function getLocalResult(mockId) {
    return getLocalHistory().find(r => r.mockId === mockId) || null;
  }

  function getLocalHistoryForExam(examCode) {
    return getLocalHistory().filter(r => r.examCode === examCode);
  }

  // ==========================================================
  // Firebase submission
  // ==========================================================
  async function submitToFirebase(payload, userId) {
    if (!db) await initFirebase();
    if (!db) throw new Error('Firebase not available');

    const { getDatabase, ref, set, serverTimestamp, get } = await import(
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js'
    );

    const baseRef = ref(db, `results/${userId}`);
    const snapshot = await get(baseRef);
    const existing = snapshot.val() || {};

    // Merge: new result wins, preserve history
    existing[payload.mockId] = {
      ...payload,
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Keep max 100 entries per user (FIFO on mockId sort)
    const keys = Object.keys(existing).sort();
    while (keys.length > 100) {
      delete existing[keys.shift()];
    }

    const resultRef = ref(db, `results/${userId}`);
    await set(resultRef, existing);
    console.info('[EZ Submit] Result saved to Firebase RTDB:', payload.mockId);
  }

  // ==========================================================
  // Sync: pull remote results, merge with local
  // ==========================================================
  async function pullFromFirebase(userId) {
    if (!db) await initFirebase();
    if (!db) return null;

    try {
      const { ref, get } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js');
      const snap = await get(ref(db, `results/${userId}`));
      if (!snap.exists()) return null;

      const remote = snap.val(); // { [mockId]: ResultEntry }
      return Object.values(remote);
    } catch (e) {
      console.warn('[EZ Submit] Failed to pull from Firebase:', e.message);
      return null;
    }
  }

  // ==========================================================
  // Merge local + remote (newest wins per mockId)
  // ==========================================================
  function mergeHistory(local, remote) {
    if (!remote || !remote.length) return local;
    const merged = new Map();

    // Local first
    for (const r of local) merged.set(r.mockId, r);
    // Remote wins for duplicates
    for (const r of remote) {
      const existing = merged.get(r.mockId);
      if (!existing || (r.updatedAt || r.submittedAt || 0) > (existing.updatedAt || existing.submittedAt || 0)) {
        merged.set(r.mockId, r);
      }
    }

    return Array.from(merged.values()).sort((a, b) =>
      (b.submittedAt || b.savedAt || 0) - (a.submittedAt || a.savedAt || 0)
    );
  }

  // ==========================================================
  // Score breakdown by section
  // ==========================================================
  function buildSectionBreakdown(payload, mockData) {
    if (!mockData?.sections) return [];

    return (mockData.sections || []).map(sec => {
      const secQs = (sec.questions || []).map(q => q.id);
      let correct = 0, wrong = 0, unanswered = 0;

      for (const qId of secQs) {
        const picked = payload.answers?.[qId];
        if (picked === undefined) { unanswered++; continue; }
        const q = (sec.questions || []).find(q => q.id === qId);
        if (picked === q?.correctOption) correct++;
        else wrong++;
      }

      // H-5 fix: derive marks/negative from the per-section data
      // (per-question where they vary) using the same scoring helper
      // that the score hero uses, so totals always match.
      const result = computeScore(sec.questions || [], payload.answers);

      return {
        sectionId: sec.id,
        sectionLabel: sec.label,
        total: secQs.length,
        correct,
        wrong,
        unanswered,
        score:     result.score,
        maxScore:  result.maxScore,
        accuracy: secQs.length ? Math.round((correct / secQs.length) * 100) : 0,
      };
    });
  }

  // ==========================================================
  // Percentile estimation
  // ==========================================================
  function estimatePercentile(score, maxScore, examCode) {
    const benchmarks = {
      cgl:  { top: 180, avg: 120, cutoff: 140 },
      chsl: { top: 180, avg: 115, cutoff: 135 },
      cpo:  { top: 175, avg: 110, cutoff: 130 },
      mts:  { top: 230, avg: 160, cutoff: 190 },
      ntpc: { top: 90,  avg: 60,  cutoff: 75  },
      steno:{ top: 180, avg: 120, cutoff: 140 },
      'ssc-sub': { top: 100, avg: 65, cutoff: 75 },
    };
    const b = benchmarks[examCode] || { top: 200, avg: 120, cutoff: 140 };
    const pct = maxScore > 0 ? (score / b.top) * 100 : 0;

    if (pct >= 90) return { label: 'Top 1%',    color: '#10b981', rank: 'Exceptional'    };
    if (pct >= 75) return { label: 'Top 10%',   color: '#4f46e5', rank: 'Excellent'     };
    if (pct >= 60) return { label: 'Top 25%',   color: '#0ea5e9', rank: 'Good'          };
    if (pct >= 45) return { label: 'Top 50%',   color: '#f59e0b', rank: 'Average'       };
    if (pct >= 30) return { label: 'Top 75%',   color: '#f97316', rank: 'Below Average' };
    return             { label: 'Below 75%',    color: '#ef4444', rank: 'Needs Work'    };
  }

  function estimateCutoff(score, maxScore, examCode) {
    const cutoffs = {
      cgl: 140, chsl: 135, cpo: 130, mts: 190, ntpc: 75, steno: 140, 'ssc-sub': 75,
    };
    const cutoff = cutoffs[examCode] || 140;
    if (score >= cutoff) return { above: true,  diff: score - cutoff, cutoff };
    return                    { above: false, diff: cutoff - score, cutoff };
  }

  // ==========================================================
  // Public API
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.submit = {
    config: CONFIG,

    /**
     * Save a result — Firebase if configured, localStorage always.
     * Fires 'result-saved' custom event on window when done.
     */
    async save(payload) {
      const userId = EZ?.auth?.user?.id || 'anonymous';

      if (CONFIG.useFirebase && firebaseInitialized) {
        try {
          await submitToFirebase(payload, userId);
        } catch (e) {
          console.warn('[EZ Submit] Firebase save failed, local only:', e.message);
        }
      }

      const entry = saveLocal(payload);
      window.dispatchEvent(new CustomEvent('ez-result-saved', { detail: entry }));
      return entry;
    },

    /** Fetch remote history and merge with local. Call after sign-in. */
    async sync(userId) {
      if (!CONFIG.useFirebase) return getLocalHistory();

      const local = getLocalHistory();
      const remote = await pullFromFirebase(userId);
      const merged = mergeHistory(local, remote);

      // Persist merged history to localStorage
      localStorage.setItem(CONFIG.localStorageKey, JSON.stringify(merged.slice(0, CONFIG.maxLocalResults)));
      return merged;
    },

    /** Get result for a specific mock */
    getResult(mockId) {
      return getLocalResult(mockId);
    },

    /** Get all results for an exam code */
    getHistory(examCode) {
      return getLocalHistoryForExam(examCode);
    },

    /** Get full local history */
    getAllHistory() {
      return getLocalHistory();
    },

    /** Build section-wise breakdown */
    buildSectionBreakdown,

    /** H-5 fix: canonical scoring helper — single source of truth for
     *  the per-question mark/negative defaults. Use this from quiz.js
     *  and subject.js so the score hero and section breakdown agree. */
    computeScore,

    /** Estimate percentile */
    estimatePercentile,

    /** Check vs expected cutoff */
    estimateCutoff,
  };
})();