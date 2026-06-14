/* ============================================
   EXAMZEN — Exam Engine
   ============================================
   Fetches exam data from /data/{exam}-data.json (GitHub).
   Renders listing pages (filters, tier tabs, mock cards).
   Handles auth gating for premium mocks.
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // CONFIG
  // ==========================================================
  const CONFIG = {
    dataBase: '',           // empty = same origin; set to CDN/GH raw URL in prod
    cacheKey: 'ez_exam_cache',
    cacheLifetimeMs: 30 * 60 * 1000,  // 30 min
  };

  // ==========================================================
  // State
  // ==========================================================
  let currentExam = null;   // raw data from JSON
  let filters = {
    year: null,
    tier: null,
    shift: null,
    search: '',
    premium: null,          // true | false | null = all
  };

  // ==========================================================
  // Helpers
  // ==========================================================
  function cacheGet(key) {
    try {
      const raw = localStorage.getItem(CONFIG.cacheKey + '_' + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed.expires_at < Date.now()) { localStorage.removeItem(CONFIG.cacheKey + '_' + key); return null; }
      return parsed.data;
    } catch { return null; }
  }
  function cacheSet(key, data) {
    try {
      localStorage.setItem(CONFIG.cacheKey + '_' + key, JSON.stringify({
        data,
        expires_at: Date.now() + CONFIG.cacheLifetimeMs,
      }));
    } catch {}
  }

  function apiUrl(examCode) {
    return (CONFIG.dataBase + '/data/' + examCode + '-data.json').replace(/\/+/g, '/');
  }

  // ==========================================================
  // Data fetch
  // ==========================================================
  async function loadExam(examCode) {
    const cached = cacheGet(examCode);
    if (cached) return cached;

    try {
      const res = await fetch(apiUrl(examCode));
      if (!res.ok) throw new Error('failed to load exam data');
      const data = await res.json();
      cacheSet(examCode, data);
      return data;
    } catch (e) {
      console.error('[EZ ExamEngine] loadExam error:', e);
      throw e;
    }
  }

  // ==========================================================
  // Filter helpers
  // ==========================================================
  function applyFilters(exam) {
    let mocks = buildMockList(exam);
    if (filters.year) mocks = mocks.filter(m => m.year === filters.year);
    if (filters.tier) mocks = mocks.filter(m => m.tierId === filters.tier);
    if (filters.shift) mocks = mocks.filter(m => m.shift === filters.shift);
    if (filters.premium !== null) mocks = mocks.filter(m => m.premium === filters.premium);
    if (filters.search) {
      const q = filters.search.toLowerCase();
      mocks = mocks.filter(m =>
        (m.displayTitle || '').toLowerCase().includes(q) ||
        (m.examYear && String(m.examYear).includes(q)) ||
        (m.tierLabel || '').toLowerCase().includes(q)
      );
    }
    return mocks;
  }

  // Expand yearly data into individual mock objects
  function buildMockList(exam) {
    if (exam.subjects) {
      // subject-wise — one card per subject
      return exam.subjects.map(s => ({
        id: s.id,
        displayTitle: s.label,
        type: 'subject',
        icon: s.icon,
        color: s.color,
        tests: s.tests,
        premium: exam.isPremium,
        examCode: exam.examCode,
        examName: exam.exam,
      }));
    }

    // standard exam — expand year + tier + shift into cards
    const list = [];
    for (const yearEntry of (exam.years || [])) {
      if (!yearEntry.mocks) continue;
      for (const tier of (exam.tiers || [])) {
        // C-3 fix: tier-level `questions` is often 0 because the count lives
        // on `sections` (e.g. CGL Tier II = 4 sections × 100-200 MCQs each).
        // Skip only when the tier is truly empty (no sections, no questions)
        // OR when it's explicitly marked as descriptive (e.g. CHSL Tier II
        // essays/letters, which the platform doesn't run as MCQ mocks).
        const sectionQ = (tier.sections || []).reduce(
          (a, s) => a + (s.questions || 0), 0
        );
        const totalQ = sectionQ || (tier.questions || 0);
        const isDescriptive = tier.type === 'descriptive'
          || ((tier.sections || []).length === 0 && (tier.questions || 0) === 0 && (tier.maxScore || 0) > 0);
        if (isDescriptive) continue; // descriptive tiers not supported as mocks
        if (totalQ === 0 && (tier.sections || []).length === 0) continue;
        for (let shift = 1; shift <= yearEntry.shifts; shift++) {
          const date = getMockDate(exam.examCode, yearEntry.year, shift);
          list.push({
            id: `${exam.examCode}-${yearEntry.year}-t${tier.id}-s${shift}`,
            examYear: yearEntry.year,
            tierId: tier.id,
            tierLabel: tier.label,
            tierType: tier.type || 'mcq',
            shift,
            duration: tier.duration,
            questions: totalQ,
            maxScore: tier.maxScore,
            negativeMarking: tier.negativeMarking,
            sections: tier.sections,
            date,
            displayTitle: `${exam.exam} ${yearEntry.year} · Shift ${shift}`,
            subtitle: tier.label,
            premium: yearEntry.premium,
            examCode: exam.examCode,
            examName: exam.exam,
          });
        }
      }
    }
    return list;
  }

  // Deterministic pseudo-date for display
  function getMockDate(examCode, year, shift) {
    const offsets = { cgl: 5, chsl: 3, cpo: 7, mts: 11, ntpc: 2, steno: 13 };
    const base = new Date(year, 5, 15);
    base.setDate(base.getDate() + (offsets[examCode] || 0) + shift * 3);
    return base.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // ==========================================================
  // Render helpers
  // ==========================================================
  function formatDuration(mins) {
    if (!mins) return '—';
    return `${mins} min`;
  }

  function formatScore(q, max) {
    if (!q) return '—';
    return `${max} marks`;
  }

  function isAccessible(mock, user) {
    if (!mock.premium) return true;
    // C-4 fix: backend (Worker/supabase-proxy.js) returns `tier` on the
    // profile (values: 'free' | 'premium' | 'coaching'). The previous
    // `user.is_premium` field was never set anywhere, so every premium
    // mock was incorrectly locked. Accept both 'premium' and 'coaching'
    // tiers as full access.
    if (!user) return false;
    return user.tier === 'premium' || user.tier === 'coaching';
  }

  // ==========================================================
  // Public API
  // ==========================================================
  const engine = {
    /** Load exam data */
    async init(examCode) {
      currentExam = await loadExam(examCode);
      return currentExam;
    },

    /** Current exam data */
    get exam() { return currentExam; },

    /** All mock items after filters applied */
    getMocks() {
      if (!currentExam) return [];
      return applyFilters(currentExam);
    },

    /** All mocks unfiltered */
    getAllMocks() {
      if (!currentExam) return [];
      return buildMockList(currentExam);
    },

    /** Available years */
    getYears() {
      if (!currentExam || !currentExam.years) return [];
      return currentExam.years.map(y => y.year);
    },

    /** Available tiers */
    getTiers() {
      if (!currentExam || !currentExam.tiers) return [];
      return currentExam.tiers.filter(t => t.questions > 0);
    },

    /** Available shifts (max across all years) */
    getShifts() {
      if (!currentExam || !currentExam.years) return [];
      const max = Math.max(...currentExam.years.map(y => y.shifts || 1));
      return Array.from({ length: max }, (_, i) => i + 1);
    },

    /** Set a filter */
    setFilter(key, value) {
      filters[key] = value;
    },

    /** Clear all filters */
    clearFilters() {
      filters = { year: null, tier: null, shift: null, search: '', premium: null };
    },

    /** Check if a mock is accessible for the current user */
    canAccess(mock, user) {
      return isAccessible(mock, user);
    },

    /** H-4 fix: expose icon-path helper for exam pages that render
     *  section icons (was previously private to the IIFE). */
    _iconPath(icon) {
      return getIconPath(icon);
    },

    /** Start a mock — returns URL */
    startUrl(mock) {
      const base = mock.type === 'subject'
        ? 'test-subject.html'
        : mock.tierId === 'tier2' || mock.tierId === '2ndstage'
          ? 'test-t2.html'
          : 'full-test.html';
      return `${base}?id=${encodeURIComponent(mock.id)}&exam=${mock.examCode}`;
    },

    /** Render mock cards into a container */
    renderCards(container, mocks, user) {
      if (!container) return;
      if (!mocks.length) {
        container.innerHTML = `
          <div class="exam-empty">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <h3>No mocks found</h3>
            <p>Try adjusting your filters or search term.</p>
            <button class="btn btn-secondary" onclick="EZ.exam.clearFilters(); EZ.exam.renderCards(document.getElementById('${container.id}'), EZ.exam.getMocks(), EZ.auth.user)">Clear filters</button>
          </div>`;
        return;
      }

      const html = mocks.map(mock => {
        const accessible = isAccessible(mock, user);
        const locked = !accessible;
        const url = locked ? '#' : engine.startUrl(mock);
        const tag = locked
          ? '<span class="mock-tag premium-tag"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Premium</span>'
          : mock.premium
            ? '<span class="mock-tag premium-tag"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> Premium</span>'
            : '<span class="mock-tag free-tag"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Free</span>';

        if (mock.type === 'subject') {
          return `
          <a href="${url}" class="mock-card ${locked ? 'mock-card-locked' : ''}" data-premium="${mock.premium}" data-locked="${locked}">
            <div class="mock-card-left" style="--sub-color:${mock.color || '#4f46e5'}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="22" height="22">
                ${getIconPath(mock.icon)}
              </svg>
            </div>
            <div class="mock-card-body">
              <div class="mock-card-top">
                <h4 class="mock-card-title">${escapeHtml(mock.displayTitle)}</h4>
                ${tag}
              </div>
              <div class="mock-card-meta">
                <span>${mock.tests} test${mock.tests !== 1 ? 's' : ''}</span>
                <span>${formatDuration(currentExam?.tiers?.[0]?.duration || 30)}</span>
              </div>
            </div>
            <div class="mock-card-action">
              ${locked ? lockIcon() : chevronIcon()}
            </div>
          </a>`;
        }

        return `
        <a href="${url}" class="mock-card ${locked ? 'mock-card-locked' : ''}" data-premium="${mock.premium}" data-locked="${locked}">
          <div class="mock-card-top">
            <div>
              <h4 class="mock-card-title">${escapeHtml(mock.displayTitle)}</h4>
              <div class="mock-card-subtitle">${escapeHtml(mock.subtitle || mock.tierLabel)}</div>
            </div>
            ${tag}
          </div>
          <div class="mock-card-stats">
            <div class="mock-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              ${formatDuration(mock.duration)}
            </div>
            <div class="mock-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              ${mock.questions} Qs
            </div>
            <div class="mock-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
              −${mock.negativeMarking}/wrong
            </div>
            <div class="mock-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              ${mock.date}
            </div>
          </div>
          <div class="mock-card-footer">
            <span class="mock-sections">${(mock.sections || []).map(s => s.label).join(' · ')}</span>
            <span class="mock-cta">${locked ? 'Unlock' : 'Start'} ${locked ? '' : '→'}</span>
          </div>
        </a>`;
      }).join('');

      container.innerHTML = html;

      // Wire up premium lock clicks
      container.querySelectorAll('.mock-card-locked').forEach(card => {
        card.addEventListener('click', e => {
          e.preventDefault();
          showPremiumModal();
        });
      });
    },

    /** Render stats bar */
    renderStats(container, mocks, user) {
      if (!container || !currentExam) return;
      const accessible = mocks.filter(m => isAccessible(m, user));
      const free = accessible.filter(m => !m.premium);
      const premium = accessible.filter(m => m.premium);
      container.innerHTML = `
        <div class="stats-bar">
          <div class="stats-bar-item">
            <span class="stats-num">${accessible.length}</span>
            <span class="stats-lbl">${currentExam.subjects ? 'Topics' : 'Mocks'}</span>
          </div>
          <div class="stats-bar-item">
            <span class="stats-num">${free.length}</span>
            <span class="stats-lbl">Free</span>
          </div>
          <div class="stats-bar-item">
            <span class="stats-num">${premium.length}</span>
            <span class="stats-lbl">Premium</span>
          </div>
        </div>`;
    },
  };

  // ==========================================================
  // Icons
  // ==========================================================
  function getIconPath(icon) {
    const icons = {
      brain: '<path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.5"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.5"/>',
      globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
      calculator: '<rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="8" y2="10.01"/><line x1="12" y1="10" x2="12" y2="10.01"/><line x1="16" y1="10" x2="16" y2="10.01"/><line x1="8" y1="14" x2="8" y2="14.01"/><line x1="12" y1="14" x2="12" y2="14.01"/><line x1="16" y1="14" x2="16" y2="14.01"/><line x1="8" y1="18" x2="8" y2="18.01"/><line x1="12" y1="18" x2="12" y2="18.01"/><line x1="16" y1="18" x2="16" y2="18.01"/>',
      'book-open': '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      'bar-chart': '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
      landmark: '<line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
      book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
      flask: '<path d="M10 2v8L4 20a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2l-6-10V2"/><line x1="8.5" y1="2" x2="15.5" y2="2"/>',
      zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
      function: '<path d="M2 12h5"/><path d="M17 12h5"/><path d="M9 4l-3 8 3 8"/><path d="M15 4l3 8-3 8"/>',
      'message-square': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
      type: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
      'edit-3': '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
      'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>',
      'alert-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
      shuffle: '<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>',
      'trending-up': '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
    };
    return icons[icon] || icons['book-open'];
  }

  function lockIcon() {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  }
  function chevronIcon() {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
  }

  // ==========================================================
  // Premium modal
  // ==========================================================
  function showPremiumModal() {
    const existing = document.getElementById('ez-premium-modal');
    if (existing) { existing.remove(); }
    const modal = document.createElement('div');
    modal.id = 'ez-premium-modal';
    modal.innerHTML = `
      <div class="modal-backdrop" onclick="this.parentElement.remove()"></div>
      <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button class="modal-close" onclick="this.closest('#ez-premium-modal').remove()" aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <div class="modal-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        </div>
        <h2 id="modal-title">Unlock with Premium</h2>
        <p>Premium mocks and all subject-wise tests are included in the Premium plan.</p>
        <div class="modal-price">₹299 <small>/ 6 months</small></div>
        <ul class="modal-features">
          <li>✓ All free mocks + 50+ premium PYQs</li>
          <li>✓ 180+ subject-wise tests</li>
          <li>✓ Advanced topper comparison</li>
          <li>✓ Ad-free experience</li>
        </ul>
        <a href="pricing.html" class="btn btn-primary btn-block">View plans</a>
        <p class="modal-note">No credit card required to start.</p>
      </div>`;
    document.body.appendChild(modal);
    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  // ==========================================================
  // Utilities
  // ==========================================================
  function escapeHtml(s) {
    if (!s) return '';
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ==========================================================
  // Expose
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.exam = engine;
})();