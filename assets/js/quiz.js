/* ============================================
   EXAMZEN — Quiz Engine
   ============================================
   Handles: timer, question navigation, answer selection,
   mark-for-review, palette, bilingual mode, auto-save,
   section management, and submit flow.
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // CONFIG
  // ==========================================================
  const CONFIG = {
    // Default: questions live under /data/questions/ on the same origin.
    // Override this (e.g. to a CDN) if you serve JSON from a different host.
    questionsBase: '/data/questions',
    autoSaveInterval: 5000,  // ms between localStorage saves
    warnAtSeconds: 300,      // 5 min — timer turns amber
    dangerAtSeconds: 60,     // 1 min  — timer turns red
  };

  // ==========================================================
  // State
  // ==========================================================
  let mockData = null;          // full mock JSON (exam metadata + questions)
  let questions = [];           // flattened question array
  let currentQIndex = 0;
  let answers = {};             // qId → selected option key
  let flagged = {};             // qId → true
  let currentSection = null;    // section id
  let timeRemaining = 0;        // seconds
  let timerInterval = null;
  let autoSaveInterval = null;
  let lang = 'en';              // 'en' | 'hi' | 'bilingual'
  let submitted = false;

  // ==========================================================
  // Data loading
  // ==========================================================
  async function loadMock(examCode, mockId) {
    // Try to restore from auto-save first
    const saved = loadProgress(examCode, mockId);
    if (saved) {
      answers = saved.answers || {};
      flagged = saved.flagged || {};
      currentQIndex = saved.currentQIndex || 0;
      timeRemaining = saved.timeRemaining || 0;
      lang = saved.lang || 'en';
    }

    // Load full mock data
    const url = CONFIG.questionsBase + '/' + examCode + '/' + mockId + '.json';
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to load mock: ' + mockId);
      mockData = await res.json();
      questions = flattenQuestions(mockData);

      if (saved) {
        // Restore section from saved index
        currentSection = questions[currentQIndex]?.sectionId || null;
      } else {
        // Start fresh — use first section
        currentSection = mockData.sections?.[0]?.id || null;
        // Set timer from first section duration
        const section = (mockData.sections || []).find(s => s.id === currentSection);
        timeRemaining = (section?.duration || 60) * 60;
      }

      return mockData;
    } catch (e) {
      console.error('[Quiz] loadMock error:', e);
      throw e;
    }
  }

  function flattenQuestions(data) {
    // Support both flat array and section-grouped
    if (Array.isArray(data.questions)) return data.questions;
    if (data.sections) {
      return data.sections.flatMap(sec =>
        (sec.questions || []).map(q => ({ ...q, sectionId: sec.id, sectionLabel: sec.label }))
      );
    }
    return [];
  }

  // ==========================================================
  // Timer
  // ==========================================================
  function startTimer(onTick, onWarning, onDanger, onExpire) {
    stopTimer();
    timerInterval = setInterval(() => {
      timeRemaining--;
      saveProgress();
      if (onTick) onTick(timeRemaining);

      if (timeRemaining === CONFIG.warnAtSeconds && onWarning) onWarning();
      if (timeRemaining === CONFIG.dangerAtSeconds && onDanger) onDanger();
      if (timeRemaining <= 0) {
        stopTimer();
        if (onExpire) onExpire();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  // ==========================================================
  // Auto-save / restore progress
  // ==========================================================
  function progressKey(examCode, mockId) {
    return 'ez_quiz_' + examCode + '_' + mockId;
  }

  function saveProgress() {
    if (!mockData) return;
    const key = progressKey(mockData.examCode, mockData.mockId);
    try {
      localStorage.setItem(key, JSON.stringify({
        answers,
        flagged,
        currentQIndex,
        timeRemaining,
        lang,
        savedAt: Date.now(),
      }));
    } catch {}
  }

  function loadProgress(examCode, mockId) {
    try {
      const raw = localStorage.getItem(progressKey(examCode, mockId));
      if (!raw) return null;
      return JSON.parse(raw);
    } catch { return null; }
  }

  function clearProgress(examCode, mockId) {
    try { localStorage.removeItem(progressKey(examCode, mockId)); } catch {}
  }

  function startAutoSave() {
    stopAutoSave();
    autoSaveInterval = setInterval(saveProgress, CONFIG.autoSaveInterval);
  }

  function stopAutoSave() {
    if (autoSaveInterval) { clearInterval(autoSaveInterval); autoSaveInterval = null; }
  }

  // ==========================================================
  // Question navigation
  // ==========================================================
  function goTo(index) {
    if (index < 0 || index >= questions.length) return;
    currentQIndex = index;
    const q = questions[index];
    if (q.sectionId) currentSection = q.sectionId;
    saveProgress();
  }

  function nextQuestion() { goTo(currentQIndex + 1); }
  function prevQuestion() { goTo(currentQIndex - 1); }

  function nextInSection() {
    const idx = questions.findIndex((q, i) => i > currentQIndex && q.sectionId === currentSection);
    if (idx !== -1) goTo(idx);
    else nextQuestion();
  }

  function selectAnswer(qIndex, optionKey) {
    const q = questions[qIndex];
    if (!q) return;
    answers[q.id] = optionKey;
    saveProgress();
  }

  function toggleFlag(qIndex) {
    const q = questions[qIndex];
    if (!q) return;
    flagged[q.id] = !flagged[q.id];
    saveProgress();
  }

  // ==========================================================
  // Language
  // ==========================================================
  function setLanguage(newLang) {
    lang = newLang;
    saveProgress();
    applyLanguage();
  }

  function applyLanguage() {
    const root = document.documentElement;
    root.removeAttribute('data-lang');
    if (lang !== 'en') root.setAttribute('data-lang', lang);
  }

  // ==========================================================
  // Stats
  // ==========================================================
  function getStats() {
    const total = questions.length;
    const answered = Object.keys(answers).length;
    const flaggedCount = Object.keys(flagged).length;
    const unanswered = total - answered;
    const current = questions[currentQIndex];
    const currentSectionQ = questions.filter(q => q.sectionId === currentSection);
    const currentSectionAnswered = currentSectionQ.filter(q => answers[q.id] !== undefined).length;

    return {
      total, answered, flaggedCount, unanswered,
      currentQIndex,
      currentSection,
      currentSectionAnswered,
      currentSectionTotal: currentSectionQ.length,
      currentSection,
    };
  }

  function getPaletteState(qIndex) {
    const q = questions[qIndex];
    if (!q) return '';
    let state = '';
    if (qIndex === currentQIndex) state += ' current';
    if (answers[q.id] !== undefined) state += ' answered';
    if (flagged[q.id]) state += ' marked';
    return state.trim();
  }

  // ==========================================================
  // Submit
  // ==========================================================
  function buildSubmissionPayload() {
    const total = questions.length;
    const answered = Object.keys(answers).length;

    // H-5 fix: delegate scoring to the canonical helper in submit.js so
    // the score hero and the section breakdown always agree on
    // per-question marks/negative defaults. Falls back to local
    // computation if EZ.submit isn't loaded yet.
    let result;
    if (window.EZ?.submit?.computeScore) {
      result = window.EZ.submit.computeScore(questions, answers);
    } else {
      let score = 0, correct = 0, wrong = 0;
      for (const q of questions) {
        const picked = answers[q.id];
        if (picked === undefined) continue;
        if (picked === q.correctOption) { correct++; score += (q.marks || 2); }
        else { wrong++; score -= (q.negativeMarks || 0.5); }
      }
      score = Math.max(0, score);
      result = {
        score: Math.round(score * 100) / 100,
        correct, wrong,
        maxScore: questions.reduce((a, q) => a + (q.marks || 2), 0),
      };
    }

    return {
      mockId: mockData?.mockId || '',
      examCode: mockData?.examCode || '',
      answers,
      score: result.score,
      correct: result.correct,
      wrong: result.wrong,
      maxScore: result.maxScore,
      unanswered: total - answered,
      total,
      timeTaken: ((mockData?.duration || 60) * 60) - timeRemaining,
      lang,
      submittedAt: new Date().toISOString(),
    };
  }

  function showSubmitModal(onConfirm, onCancel) {
    const stats = getStats();
    const unanswered = stats.total - stats.answered;

    // Remove any existing modal
    const existing = document.getElementById('quiz-submit-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'quiz-submit-modal';
    modal.innerHTML = `
      <div class="submit-modal-backdrop" onclick="EZ.quiz._dismissSubmit()"></div>
      <div class="submit-modal">
        <h2>Submit test?</h2>
        <div class="submit-summary">
          <div class="submit-row"><span class="lbl">Total questions</span><span class="val">${stats.total}</span></div>
          <div class="submit-row"><span class="lbl">Answered</span><span class="val ok">${stats.answered}</span></div>
          <div class="submit-row"><span class="lbl">Not answered</span><span class="val ${unanswered > 0 ? 'warn' : 'ok'}">${unanswered}</span></div>
          <div class="submit-row"><span class="lbl">Flagged for review</span><span class="val ${stats.flaggedCount > 0 ? 'warn' : 'ok'}">${stats.flaggedCount}</span></div>
          <div class="submit-row"><span class="lbl">Time remaining</span><span class="val">${formatTime(timeRemaining)}</span></div>
        </div>
        ${unanswered > 0 ? '<div class="submit-warning">⚠️ You have ' + unanswered + ' unanswered question' + (unanswered > 1 ? 's' : '') + '. Unanswered questions get 0 marks — no negative penalty.</div>' : ''}
        <div class="submit-modal-actions">
          <button class="btn btn-cancel" onclick="EZ.quiz._dismissSubmit()">Review</button>
          <button class="btn btn-confirm" onclick="EZ.quiz._confirmSubmit()">Submit now</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    // Wire up callbacks
    modal._onConfirm = onConfirm;
    modal._onCancel = onCancel;
  }

  function dismissSubmitModal() {
    const modal = document.getElementById('quiz-submit-modal');
    if (modal) modal.remove();
  }

  function confirmSubmit() {
    const modal = document.getElementById('quiz-submit-modal');
    const cb = modal?._onConfirm;
    dismissSubmitModal();
    submitted = true;
    stopTimer();
    stopAutoSave();
    if (cb) cb(buildSubmissionPayload());
  }

  // ==========================================================
  // Render helpers
  // ==========================================================
  function renderQuestion(container, qIndex) {
    const q = questions[qIndex];
    if (!q || !container) return;

    const isFlagged = !!flagged[q.id];
    const selected = answers[q.id];

    const options = (q.options || []).map(opt => {
      const isSelected = selected === opt.key;
      return `
        <div class="q-option${isSelected ? ' selected' : ''}" data-option="${opt.key}" data-q="${qIndex}" role="radio" aria-checked="${isSelected}">
          <div class="q-option-key">${opt.key}</div>
          <div class="q-option-text">
            ${q.hasBilingual && lang !== 'en' && opt.hi ? `<span class="q-text-hi">${opt.hi}</span>` : ''}
            ${opt.text ? `<span class="q-text-en">${opt.text}</span>` : (opt.hi || '')}
          </div>
          <div class="q-option-check">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
        </div>`;
    }).join('');

    const qNum = qIndex + 1;
    const prevDisabled = qIndex === 0;
    const nextDisabled = qIndex === questions.length - 1;

    // Language-specific question text
    let qText = q.text || '';
    if (q.hasBilingual) {
      if (lang === 'hi') qText = q.textHi || q.text;
      else if (lang === 'bilingual') qText = `<div class="q-text-bilingual"><span class="q-text-en">${q.text || ''}</span><span class="q-text-hi">${q.textHi || q.text || ''}</span></div>`;
    }

    container.innerHTML = `
      <div class="q-header">
        <div class="q-number">Question <span>${qNum}</span> of ${questions.length}${q.sectionLabel ? ' · ' + q.sectionLabel : ''}</div>
        <div class="q-actions">
          <button class="q-flag-btn${isFlagged ? ' flagged' : ''}" data-flag="${qIndex}" aria-pressed="${isFlagged}" aria-label="${isFlagged ? 'Remove flag' : 'Flag for review'}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="${isFlagged ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
            ${isFlagged ? 'Flagged' : 'Flag for review'}
          </button>
        </div>
      </div>

      <div class="q-text">${qText}</div>

      <div class="q-options" role="radiogroup" aria-label="Options">
        ${options}
      </div>

      <div class="q-nav">
        <button class="q-nav-btn" data-prev="${qIndex}" ${prevDisabled ? 'disabled' : ''}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          Previous
        </button>
        <div class="q-nav-center">
          ${renderJumpButtons(qIndex)}
        </div>
        <button class="q-nav-btn${nextDisabled ? '' : ' primary'}" data-next="${qIndex}" ${nextDisabled ? 'disabled' : ''}>
          ${nextDisabled ? 'Review' : 'Next'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>`;

    // Wire up option clicks
    container.querySelectorAll('.q-option').forEach(el => {
      el.addEventListener('click', () => {
        selectAnswer(parseInt(el.dataset.q), el.dataset.option);
        renderQuestion(container, currentQIndex);
        renderPalette(getPaletteEl());
        renderStats(getStatsEl());
      });
    });

    // Flag button
    container.querySelector('[data-flag]')?.addEventListener('click', () => {
      toggleFlag(qIndex);
      renderQuestion(container, currentQIndex);
      renderPalette(getPaletteEl());
    });

    // Nav buttons
    container.querySelector('[data-prev]')?.addEventListener('click', () => {
      prevQuestion();
      renderQuestion(container, currentQIndex);
      renderPalette(getPaletteEl());
    });
    container.querySelector('[data-next]')?.addEventListener('click', () => {
      nextQuestion();
      renderQuestion(container, currentQIndex);
      renderPalette(getPaletteEl());
    });

    // Jump buttons
    container.querySelectorAll('.q-jump-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        goTo(parseInt(btn.dataset.jump));
        renderQuestion(container, currentQIndex);
        renderPalette(getPaletteEl());
      });
    });
  }

  function renderJumpButtons(current) {
    const range = 2;
    const dots = [];
    dots.push(`<button class="q-jump-btn${current === 0 ? ' current' : ''}" data-jump="0">1</button>`);
    if (current > range + 1) dots.push('<span style="color:var(--text-muted);font-size:0.75rem;align-self:center">…</span>');
    for (let i = Math.max(1, current - range); i <= Math.min(questions.length - 2, current + range); i++) {
      dots.push(`<button class="q-jump-btn${i === current ? ' current' : ''}" data-jump="${i}">${i + 1}</button>`);
    }
    if (current < questions.length - range - 2) dots.push('<span style="color:var(--text-muted);font-size:0.75rem;align-self:center">…</span>');
    dots.push(`<button class="q-jump-btn${current === questions.length - 1 ? ' current' : ''}" data-jump="${questions.length - 1}">${questions.length}</button>`);
    return dots.join('');
  }

  function renderPalette(container) {
    if (!container) return;
    container.innerHTML = questions.map((q, i) => {
      const state = getPaletteState(i);
      return `<button class="palette-btn${state ? ' ' + state : ''}" data-palette="${i}" title="Q${i + 1}">${i + 1}</button>`;
    }).join('');

    container.querySelectorAll('.palette-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        goTo(parseInt(btn.dataset.palette));
        const qWrap = document.getElementById('questionWrap');
        if (qWrap) renderQuestion(qWrap, currentQIndex);
        renderPalette(container);
      });
    });
  }

  function renderStats(container) {
    if (!container) return;
    const s = getStats();
    container.innerHTML = `
      <div class="quiz-stat-row"><span class="lbl">Answered</span><span class="val ok">${s.answered}</span></div>
      <div class="quiz-stat-row"><span class="lbl">Not answered</span><span class="val ${s.unanswered > 0 ? 'warn' : 'ok'}">${s.unanswered}</span></div>
      <div class="quiz-stat-row"><span class="lbl">Flagged</span><span class="val ${s.flaggedCount > 0 ? 'warn' : 'ok'}">${s.flaggedCount}</span></div>`;
  }

  function renderSections(container) {
    if (!container || !mockData?.sections) return;
    const s = getStats();
    container.innerHTML = mockData.sections.map(sec => {
      const secQ = questions.filter(q => q.sectionId === sec.id);
      const secAnswered = secQ.filter(q => answers[q.id] !== undefined).length;
      const isActive = sec.id === s.currentSection;
      const allDone = secAnswered === secQ.length && secQ.length > 0;
      return `
        <div class="section-tab${isActive ? ' active' : ''}" data-section="${sec.id}">
          <div class="section-tab-left">
            <span class="section-tab-name">${sec.label}</span>
          </div>
          <span class="section-tab-count${allDone ? ' done' : secAnswered > 0 ? '' : ''}">${secAnswered}/${secQ.length}</span>
        </div>`;
    }).join('');

    container.querySelectorAll('.section-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const secId = tab.dataset.section;
        currentSection = secId;
        // Find first question in this section
        const idx = questions.findIndex(q => q.sectionId === secId);
        if (idx !== -1) {
          goTo(idx);
          const qWrap = document.getElementById('questionWrap');
          if (qWrap) renderQuestion(qWrap, currentQIndex);
          renderPalette(getPaletteEl());
          renderSections(container);
        }
      });
    });
  }

  function updateTimerDisplay(el, barEl) {
    if (!el) return;
    el.textContent = formatTime(timeRemaining);
    el.classList.remove('warning', 'danger');
    el.parentElement?.querySelector('.timer-bar')?.classList.remove('warning', 'danger');

    if (timeRemaining <= CONFIG.dangerAtSeconds) {
      el.classList.add('danger');
      barEl?.classList.add('danger');
    } else if (timeRemaining <= CONFIG.warnAtSeconds) {
      el.classList.add('warning');
      barEl?.classList.add('warning');
    }

    // Update bar width
    if (barEl && mockData) {
      const totalSeconds = (mockData.duration || 60) * 60;
      barEl.style.width = Math.max(0, (timeRemaining / totalSeconds) * 100) + '%';
    }
  }

  // ==========================================================
  // Helpers
  // ==========================================================
  function getPaletteEl() { return document.getElementById('paletteGrid'); }
  function getStatsEl() { return document.getElementById('quizStats'); }
  function getSectionsEl() { return document.getElementById('quizSections'); }
  function getTimerEl() { return document.getElementById('timerDisplay'); }
  function getTimerBarEl() { return document.getElementById('timerBar'); }
  function getQWrapEl() { return document.getElementById('questionWrap'); }

  function escapeHtml(s) {
    if (!s) return '';
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ==========================================================
  // Public API
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.quiz = {
    config: CONFIG,

    /** Load a mock */
    async load(examCode, mockId) {
      return loadMock(examCode, mockId);
    },

    /** Get question count */
    get questionCount() { return questions.length; },

    /** Get current question index */
    get currentIndex() { return currentQIndex; },

    /** Get answers map */
    get answers() { return { ...answers }; },

    /** Get mock data */
    get data() { return mockData; },

    /** Start the quiz UI */
    start() {
      applyLanguage();
      startAutoSave();

      const qWrap = getQWrapEl();
      if (qWrap) renderQuestion(qWrap, currentQIndex);
      renderPalette(getPaletteEl());
      renderStats(getStatsEl());
      renderSections(getSectionsEl());

      const timerEl = getTimerEl();
      const timerBar = getTimerBarEl();
      updateTimerDisplay(timerEl, timerBar);

      startTimer(
        () => updateTimerDisplay(timerEl, timerBar),
        () => { timerEl?.classList.add('warning'); timerBar?.classList.add('warning'); },
        () => { timerEl?.classList.add('danger'); timerBar?.classList.add('danger'); },
        () => {
          // Auto-submit on timer expiry
          showSubmitModal(payload => {
            // Navigate to analysis
            const p = buildSubmissionPayload();
            clearProgress(mockData?.examCode, mockData?.mockId);
            window.location.href = `analysis.html?mockId=${mockData?.mockId}&exam=${mockData?.examCode}`;
          }, null);
        }
      );
    },

    /** Navigate to question */
    goTo(index) {
      goTo(index);
      const qWrap = getQWrapEl();
      if (qWrap) renderQuestion(qWrap, currentQIndex);
      renderPalette(getPaletteEl());
    },

    /** Toggle flag on current question */
    toggleFlag() { toggleFlag(currentQIndex); },

    /** Set language: 'en' | 'hi' | 'bilingual' */
    setLang(l) { setLanguage(l); },

    /** Show submit confirmation modal */
    showSubmit(onConfirm, onCancel) {
      showSubmitModal(onConfirm, onCancel);
    },

    /** Build submission payload */
    getSubmission() { return buildSubmissionPayload(); },

    /** Clear saved progress */
    clear() {
      if (mockData) clearProgress(mockData.examCode, mockData.mockId);
    },

    /** Re-render the current question (used after lang change) */
    reRender() {
      const qWrap = getQWrapEl();
      if (qWrap) renderQuestion(qWrap, currentQIndex);
    },

    /** Get first question index in a section */
    getFirstInSection(secId) {
      return questions.findIndex(q => q.sectionId === secId);
    },

    /** Re-render sidebar components */
    refreshSidebar() {
      renderPalette(getPaletteEl());
      renderStats(getStatsEl());
      renderSections(getSectionsEl());
    },

    /** Internal callbacks for modal */
    _dismissSubmit: dismissSubmitModal,
    _confirmSubmit: confirmSubmit,
  };
})();