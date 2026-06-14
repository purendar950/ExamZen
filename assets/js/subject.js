/* ============================================
   EXAMZEN — Subject-wise Test Engine
   ============================================
   Phase 7 — Topic/subject practice. Extends the
   quiz engine for single-subject tests with
   per-subject progress tracking and subject
   selection interface.
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // CONFIG
  // ==========================================================
  const CONFIG = {
    questionsBase: '',           // set to CDN/GH raw URL in prod
    autoSaveInterval: 5000,
    warnAtSeconds: 300,
    dangerAtSeconds: 60,
    subjectColorMap: {
      'ga-polity':      '#4f46e5',
      'ga-history':     '#f97316',
      'ga-geography':   '#10b981',
      'ga-economics':   '#f59e0b',
      'ga-science':     '#0ea5e9',
      'ga-current':     '#ec4899',
      'math-arithmetic':'#8b5cf6',
      'math-advance':   '#06b6d4',
      'reasoning-verbal':   '#f43f5e',
      'reasoning-nonverb':  '#14b8a6',
      'english-vocab':  '#a855f7',
      'english-grammar':'#3b82f6',
      'english-comprehension': '#f97316',
      'english-error':  '#ef4444',
      'english-para':   '#22c55e',
    },
  };

  // ==========================================================
  // State
  // ==========================================================
  let subjectData    = null;   // full subject mock JSON
  let questions      = [];     // flattened question array
  let currentQIndex  = 0;
  let answers        = {};     // qId → selected option key
  let flagged        = {};     // qId → true
  let timeRemaining  = 0;
  let timerInterval  = null;
  let autoSaveInt    = null;
  let lang           = 'en';
  let submitted      = false;

  // ==========================================================
  // Helpers
  // ==========================================================
  function $ (sel, root = document) { return root.querySelector(sel); }
  function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

  function escapeHtml(s) {
    if (!s) return '';
    return String(s).replace(/[&<>"']/g, c =>
      ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  function formatTime(s) {
    const m = Math.floor(s / 60), sec = s % 60;
    return String(m).padStart(2,'0') + ':' + String(sec).padStart(2,'0');
  }

  function readLocal(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  }
  function writeLocal(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function getColor(subjectId) {
    return CONFIG.subjectColorMap[subjectId] || '#4f46e5';
  }

  // ==========================================================
  // Data loading
  // ==========================================================
  async function loadSubject(examCode, subjectId) {
    const saved = loadProgress(examCode, subjectId);
    if (saved) {
      answers       = saved.answers || {};
      flagged       = saved.flagged || {};
      currentQIndex = saved.currentQIndex || 0;
      timeRemaining = saved.timeRemaining || 0;
      lang          = saved.lang || 'en';
    }

    const url = `${CONFIG.questionsBase}/data/questions/${examCode}/${subjectId}.json`.replace(/\/+/g, '/');
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to load subject: ${subjectId}`);
      subjectData = await res.json();
      questions   = flattenQuestions(subjectData);

      if (!saved) {
        timeRemaining = (subjectData.duration || 30) * 60;
      }

      return subjectData;
    } catch (e) {
      console.error('[Subject Test] loadSubject error:', e);
      throw e;
    }
  }

  function flattenQuestions(data) {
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
      if (timeRemaining === CONFIG.warnAtSeconds  && onWarning) onWarning();
      if (timeRemaining === CONFIG.dangerAtSeconds && onDanger) onDanger();
      if (timeRemaining <= 0) { stopTimer(); if (onExpire) onExpire(); }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }

  function startAutoSave() {
    stopAutoSave();
    autoSaveInt = setInterval(saveProgress, CONFIG.autoSaveInterval);
  }
  function stopAutoSave() {
    if (autoSaveInt) { clearInterval(autoSaveInt); autoSaveInt = null; }
  }

  // ==========================================================
  // Progress persistence
  // ==========================================================
  function progressKey(examCode, subjectId) {
    return 'ez_sub_' + examCode + '_' + subjectId;
  }

  function saveProgress() {
    if (!subjectData) return;
    const key = progressKey(subjectData.examCode, subjectData.subjectId);
    try {
      localStorage.setItem(key, JSON.stringify({
        answers, flagged, currentQIndex, timeRemaining, lang, savedAt: Date.now(),
      }));
    } catch {}
  }

  function loadProgress(examCode, subjectId) {
    try {
      const raw = localStorage.getItem(progressKey(examCode, subjectId));
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function clearProgress(examCode, subjectId) {
    try { localStorage.removeItem(progressKey(examCode, subjectId)); } catch {}
  }

  // ==========================================================
  // Navigation
  // ==========================================================
  function goTo(idx) {
    if (idx < 0 || idx >= questions.length) return;
    currentQIndex = idx;
    saveProgress();
  }
  function nextQuestion()  { goTo(currentQIndex + 1); }
  function prevQuestion()  { goTo(currentQIndex - 1); }
  function toggleFlag(idx) {
    const q = questions[idx];
    if (!q) return;
    flagged[q.id] = !flagged[q.id];
    saveProgress();
  }
  function selectAnswer(idx, optionKey) {
    const q = questions[idx];
    if (!q) return;
    answers[q.id] = optionKey;
    saveProgress();
  }

  // ==========================================================
  // Language
  // ==========================================================
  function setLanguage(newLang) {
    lang = newLang;
    saveProgress();
  }

  // ==========================================================
  // Stats
  // ==========================================================
  function getStats() {
    const total    = questions.length;
    const answered = Object.keys(answers).length;
    const flaggedCount = Object.keys(flagged).length;
    return { total, answered, flaggedCount, unanswered: total - answered, currentQIndex };
  }

  function getPaletteState(idx) {
    const q = questions[idx];
    if (!q) return '';
    let s = '';
    if (idx === currentQIndex)  s += ' current';
    if (answers[q.id] !== undefined) s += ' answered';
    if (flagged[q.id])          s += ' marked';
    return s.trim();
  }

  // ==========================================================
  // Submission
  // ==========================================================
  function buildSubmissionPayload() {
    // H-5 fix: delegate scoring to the canonical helper in submit.js so
    // the subject score matches the section breakdown / full-test score.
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
      mockId:      subjectData?.mockId || subjectData?.subjectId || '',
      examCode:    subjectData?.examCode || 'ssc-sub',
      subjectId:   subjectData?.subjectId || '',
      answers,
      score:       result.score,
      correct:     result.correct,
      wrong:       result.wrong,
      maxScore:    result.maxScore,
      unanswered:  questions.length - Object.keys(answers).length,
      total:       questions.length,
      timeTaken:   ((subjectData?.duration || 30) * 60) - timeRemaining,
      lang,
      submittedAt: new Date().toISOString(),
    };
  }

  // ==========================================================
  // Submit modal
  // ==========================================================
  function showSubmitModal(onConfirm) {
    const existing = document.getElementById('sub-submit-modal');
    if (existing) existing.remove();

    const stats     = getStats();
    const unanswered = stats.total - stats.answered;

    const modal = document.createElement('div');
    modal.id = 'sub-submit-modal';
    modal.innerHTML = `
      <div class="sub-submit-modal-backdrop" onclick="EZ.subject._dismiss()"></div>
      <div class="sub-submit-modal" role="dialog" aria-modal="true">
        <h2>Submit test?</h2>
        <div class="sub-submit-row"><span class="lbl">Total questions</span><span class="val">${stats.total}</span></div>
        <div class="sub-submit-row"><span class="lbl">Answered</span><span class="val ok">${stats.answered}</span></div>
        <div class="sub-submit-row"><span class="lbl">Not answered</span><span class="val ${unanswered > 0 ? 'warn' : ''}">${unanswered}</span></div>
        <div class="sub-submit-row"><span class="lbl">Flagged for review</span><span class="val ${stats.flaggedCount > 0 ? 'warn' : ''}">${stats.flaggedCount}</span></div>
        <div class="sub-submit-row"><span class="lbl">Time remaining</span><span class="val">${formatTime(timeRemaining)}</span></div>
        ${unanswered > 0 ? `<div class="sub-submit-warning">⚠️ You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}.</div>` : ''}
        <div class="sub-submit-actions">
          <button class="btn btn-ghost" onclick="EZ.subject._dismiss()">Review</button>
          <button class="btn btn-primary" onclick="EZ.subject._confirm()">Submit now</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal._onConfirm = onConfirm;
  }

  function dismissSubmitModal() {
    const m = document.getElementById('sub-submit-modal');
    if (m) m.remove();
  }

  function confirmSubmit() {
    const modal = document.getElementById('sub-submit-modal');
    const cb    = modal?._onConfirm;
    dismissSubmitModal();
    submitted = true;
    stopTimer(); stopAutoSave();
    const payload = buildSubmissionPayload();
    clearProgress(subjectData?.examCode, subjectData?.subjectId);
    if (cb) cb(payload);
  }

  // ==========================================================
  // Render helpers
  // ==========================================================
  function renderQuestion(container, qIndex) {
    const q = questions[qIndex];
    if (!q || !container) return;

    const isFlagged = !!flagged[q.id];
    const selected  = answers[q.id];

    const options = (q.options || []).map(opt => {
      const isSelected = selected === opt.key;
      return `
        <div class="sub-option${isSelected ? ' selected' : ''}" data-option="${opt.key}" data-q="${qIndex}">
          <div class="sub-option-key">${escapeHtml(opt.key)}</div>
          <div class="sub-option-text">
            ${q.hasBilingual && lang !== 'en' && opt.hi ? `<span class="q-text-hi">${opt.hi}</span>` : ''}
            ${opt.text ? `<span class="q-text-en">${opt.text}</span>` : (opt.hi || '')}
          </div>
          <div class="sub-option-check">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
        </div>`;
    }).join('');

    let qText = q.text || '';
    if (q.hasBilingual) {
      if (lang === 'hi') qText = q.textHi || q.text;
      else if (lang === 'bilingual') qText = `<div class="sub-q-text-bilingual"><span class="q-text-en">${q.text || ''}</span><span class="q-text-hi">${q.textHi || q.text || ''}</span></div>`;
    }

    const qNum     = qIndex + 1;
    const prevDis  = qIndex === 0;
    const nextDis  = qIndex === questions.length - 1;

    container.innerHTML = `
      <div class="sub-q-header">
        <div class="sub-q-number">Question <span>${qNum}</span> of ${questions.length}</div>
        <div class="sub-q-actions">
          <button class="sub-flag-btn${isFlagged ? ' flagged' : ''}" data-flag="${qIndex}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="${isFlagged ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
            ${isFlagged ? 'Flagged' : 'Flag for review'}
          </button>
        </div>
      </div>

      <div class="sub-q-text">${qText}</div>

      <div class="sub-options" role="radiogroup" aria-label="Options">
        ${options}
      </div>

      <div class="sub-q-nav">
        <button class="sub-nav-btn" data-prev="${qIndex}" ${prevDis ? 'disabled' : ''}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          Previous
        </button>
        <div class="sub-nav-center">${renderJumpButtons(qIndex)}</div>
        <button class="sub-nav-btn${nextDis ? '' : ' primary'}" data-next="${qIndex}" ${nextDis ? 'disabled' : ''}>
          ${nextDis ? 'Review' : 'Next'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>`;

    // Option clicks
    container.querySelectorAll('.sub-option').forEach(el => {
      el.addEventListener('click', () => {
        selectAnswer(parseInt(el.dataset.q), el.dataset.option);
        renderQuestion(container, currentQIndex);
        renderPalette();
        renderStats();
        renderTimer();
      });
    });

    // Flag button
    container.querySelector('[data-flag]')?.addEventListener('click', () => {
      toggleFlag(qIndex);
      renderQuestion(container, currentQIndex);
      renderPalette();
    });

    // Nav buttons
    container.querySelector('[data-prev]')?.addEventListener('click', () => {
      prevQuestion(); renderQuestion(container, currentQIndex); renderPalette();
    });
    container.querySelector('[data-next]')?.addEventListener('click', () => {
      nextQuestion(); renderQuestion(container, currentQIndex); renderPalette();
    });

    // Jump buttons
    container.querySelectorAll('.sub-jump-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        goTo(parseInt(btn.dataset.jump));
        renderQuestion(container, currentQIndex);
        renderPalette();
      });
    });
  }

  function renderJumpButtons(current) {
    const range = 2, len = questions.length;
    const parts = [];
    parts.push(`<button class="sub-jump-btn${current === 0 ? ' current' : ''}" data-jump="0">1</button>`);
    if (current > range + 1) parts.push('<span style="color:var(--text-muted);font-size:0.7rem">…</span>');
    for (let i = Math.max(1, current - range); i <= Math.min(len - 2, current + range); i++) {
      parts.push(`<button class="sub-jump-btn${i === current ? " current" : ""}" data-jump="${i}">${i + 1}</button>`);
    }
    if (current < len - range - 2) parts.push('<span style="color:var(--text-muted);font-size:0.7rem">…</span>');
    parts.push(`<button class="sub-jump-btn${current === len - 1 ? " current" : ""}" data-jump="${len - 1}">${len}</button>`);
    return parts.join('');
  }

  function renderPalette() {
    const container = document.getElementById('subPaletteGrid');
    if (!container) return;
    container.innerHTML = questions.map((q, i) =>
      `<button class="sub-palette-btn${getPaletteState(i) ? " " + getPaletteState(i) : ""}" data-palette="${i}">${i + 1}</button>`
    ).join('');
    container.querySelectorAll('.sub-palette-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        goTo(parseInt(btn.dataset.palette));
        const wrap = document.getElementById('questionWrap');
        if (wrap) renderQuestion(wrap, currentQIndex);
        renderPalette();
      });
    });
  }

  function renderStats() {
    const container = document.getElementById('subStats');
    if (!container) return;
    const s = getStats();
    container.innerHTML = `
      <div class="sub-stat-row"><span class="lbl">Answered</span><span class="val ok">${s.answered}</span></div>
      <div class="sub-stat-row"><span class="lbl">Not answered</span><span class="val ${s.unanswered > 0 ? 'warn' : 'ok'}">${s.unanswered}</span></div>
      <div class="sub-stat-row"><span class="lbl">Flagged</span><span class="val ${s.flaggedCount > 0 ? 'warn' : 'ok'}">${s.flaggedCount}</span></div>`;
  }

  function renderTimer() {
    const el   = document.getElementById('subTimer');
    const bar  = document.getElementById('subTimerBar');
    if (!el) return;
    el.textContent = formatTime(timeRemaining);
    el.classList.remove('warning', 'danger');
    if (bar) bar.classList.remove('warning', 'danger');
    if (timeRemaining <= CONFIG.dangerAtSeconds) {
      el.classList.add('danger'); if (bar) bar.classList.add('danger');
    } else if (timeRemaining <= CONFIG.warnAtSeconds) {
      el.classList.add('warning'); if (bar) bar.classList.add('warning');
    }
    if (bar && subjectData) {
      const total = (subjectData.duration || 30) * 60;
      bar.style.width = Math.max(0, (timeRemaining / total) * 100) + '%';
    }
  }

  // ==========================================================
  // Subject progress (index page)
  // ==========================================================
  function getSubjectProgress(subjectId) {
    return readLocal('ez_subject_progress', {})[subjectId] || { attempted: 0, bestScore: 0, bestAccuracy: 0 };
  }

  function updateSubjectProgress(subjectId, result) {
    const key = 'ez_subject_progress';
    const progress = readLocal(key, {});
    const prev = progress[subjectId] || { attempted: 0, bestScore: 0, bestAccuracy: 0 };
    const accuracy = result.total > 0 ? Math.round((result.correct / result.total) * 100) : 0;
    progress[subjectId] = {
      attempted:    (prev.attempted || 0) + 1,
      bestScore:    Math.max(prev.bestScore || 0, result.score || 0),
      bestAccuracy: Math.max(prev.bestAccuracy || 0, accuracy),
    };
    writeLocal(key, progress);
  }

  function renderSubjectProgress(container, subjectId) {
    const p = getSubjectProgress(subjectId);
    const wrap = document.querySelector(`[data-progress="${subjectId}"]`);
    if (wrap) {
      wrap.style.width = Math.min(100, p.attempted * 20) + '%';
    }
  }

  // ==========================================================
  // Start the test UI
  // ==========================================================
  function start() {
    const color = getColor(subjectData?.subjectId);
    document.documentElement.style.setProperty('--sub-color', color);

    const qWrap = document.getElementById('questionWrap');
    if (qWrap) renderQuestion(qWrap, currentQIndex);
    renderPalette();
    renderStats();
    renderTimer();

    startAutoSave();
    startTimer(
      () => renderTimer(),
      () => { document.getElementById('subTimer')?.classList.add('warning'); document.getElementById('subTimerBar')?.classList.add('warning'); },
      () => { document.getElementById('subTimer')?.classList.add('danger');  document.getElementById('subTimerBar')?.classList.add('danger');  },
      () => showSubmitModal(handleSubmit)
    );
  }

  // ==========================================================
  // Submit handler — H-2 fix
  // Persists payload, updates per-subject progress, dispatches the
  // standard ez-result-saved event, and routes to the analysis page
  // with the subject data needed to render results.
  // ==========================================================
  function handleSubmit(payload) {
    const sid = subjectData?.subjectId || '';
    const examCode = subjectData?.examCode || 'ssc-sub';

    // H-2 fix: record per-subject progress (was never called before)
    try {
      if (sid && payload) updateSubjectProgress(sid, payload);
    } catch (e) { console.error('[subject] updateSubjectProgress failed', e); }

    // Persist to history via submit.js (localStorage + RTDB via Phase 8)
    try {
      if (window.EZ?.submit?.save) EZ.submit.save(payload);
    } catch (e) { console.error('[subject] submit.save failed', e); }

    // Stash for analysis.html to read on arrival
    try {
      sessionStorage.setItem('ez_last_result', JSON.stringify(payload));
    } catch {}

    // H-2 fix: include the subjectId in the URL so analysis can load
    // the question data, plus the subject data itself for client-side use.
    const params = new URLSearchParams({
      mockId:    payload?.mockId || sid,
      exam:      examCode,
      subjectId: sid,
    });
    if (subjectData) {
      try { sessionStorage.setItem('ez_last_subject', JSON.stringify(subjectData)); } catch {}
    }
    window.location.href = `analysis.html?${params.toString()}`;
  }

  // ==========================================================
  // Public API
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.subject = {
    /** Load subject test */
    async load(examCode, subjectId) {
      return loadSubject(examCode, subjectId);
    },

    /** Start the test UI */
    start() { start(); },

    /** Navigate to question */
    goTo(idx) {
      goTo(idx);
      const qWrap = document.getElementById('questionWrap');
      if (qWrap) renderQuestion(qWrap, currentQIndex);
      renderPalette();
    },

    /** H-3 fix: Re-render the current question (use after setLang).
     *  Mirrors EZ.quiz.reRender() so bilingual toggle stays in sync. */
    reRender() {
      const qWrap = document.getElementById('questionWrap');
      if (qWrap) renderQuestion(qWrap, currentQIndex);
    },

    /** Toggle flag on current question */
    toggleFlag() { toggleFlag(currentQIndex); },

    /** Set language: 'en' | 'hi' | 'bilingual' */
    setLang(l) { setLanguage(l); },

    /** Show submit modal */
    showSubmit(onConfirm) { showSubmitModal(onConfirm || handleSubmit); },

    /** Built-in submit handler — persists result, updates progress, redirects */
    submit() { handleSubmit(buildSubmissionPayload()); },

    /** Build submission payload */
    getSubmission() { return buildSubmissionPayload(); },

    /** Clear saved progress */
    clear() { if (subjectData) clearProgress(subjectData.examCode, subjectData.subjectId); },

    /** Get subject color */
    getColor(subjectId) { return getColor(subjectId); },

    /** Get subject progress */
    getSubjectProgress(subjectId) { return getSubjectProgress(subjectId); },

    /** Update subject progress */
    updateSubjectProgress(subjectId, result) { updateSubjectProgress(subjectId, result); },

    /** Internal callbacks */
    _dismiss()  { dismissSubmitModal(); },
    _confirm()  { confirmSubmit(); },

    /** Get current state */
    get questionCount()  { return questions.length; },
    get currentIndex()   { return currentQIndex; },
    get answers()        { return { ...answers }; },
    get data()           { return subjectData; },
  };
})();