/* ============================================
   EXAMZEN — Analysis Engine
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // State
  // ==========================================================
  let currentResult = null;   // result payload
  let mockData = null;        // exam metadata (for section breakdown)
  let questions = [];         // full question data

  // ==========================================================
  // Helpers
  // ==========================================================
  function escapeHtml(s) {
    if (!s) return '';
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function pctColor(pct) {
    if (pct >= 70) return 'high';
    if (pct >= 40) return 'mid';
    return 'low';
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
  }

  // ==========================================================
  // Load result + questions
  // ==========================================================
  async function loadResult(mockId, examCode) {
    // 1. Get result from sessionStorage (just submitted)
    let result = null;
    try {
      const raw = sessionStorage.getItem('ez_last_result');
      if (raw) result = JSON.parse(raw);
    } catch {}

    // 2. Fall back to localStorage history
    if (!result) {
      result = EZ?.submit?.getResult(mockId) || null;
    }

    if (!result) throw new Error('No result found for this mock.');

    currentResult = result;

    // 3. Load mock data for section breakdown
    try {
      const res = await fetch(`/data/questions/${examCode}/${mockId}.json`);
      if (res.ok) mockData = await res.json();
    } catch {}

    // Flatten questions
    if (mockData?.sections) {
      questions = mockData.sections.flatMap(sec =>
        (sec.questions || []).map(q => ({ ...q, sectionId: sec.id, sectionLabel: sec.label }))
      );
    } else if (mockData?.questions) {
      questions = mockData.questions;
    }

    return result;
  }

  // ==========================================================
  // Score calculations
  // ==========================================================
  function getScoreData(result) {
    const total = result.total || questions.length;
    const correct = result.correct || 0;
    const wrong = result.wrong || 0;
    const unanswered = result.unanswered || (total - correct - wrong);
    const score = result.score || 0;
    const maxScore = mockData?.maxScore || (total * 2); // default 2 marks per Q
    const accuracy = total ? Math.round((correct / total) * 100) : 0;
    const timeTaken = result.timeTaken || 0;

    return { total, correct, wrong, unanswered, score, maxScore, accuracy, timeTaken };
  }

  function getSectionData(result) {
    if (!mockData?.sections) return [];
    return (mockData.sections || []).map(sec => {
      const secQs = (sec.questions || []).map(q => q.id);
      let correct = 0, wrong = 0, unanswered = 0;
      for (const qId of secQs) {
        const picked = result.answers?.[qId];
        if (picked === undefined) { unanswered++; continue; }
        const q = (sec.questions || []).find(q => q.id === qId);
        if (picked === q?.correctOption) correct++;
        else wrong++;
      }
      const marksPerQ = sec.questions?.[0]?.marks || 2;
      const negPerQ = sec.questions?.[0]?.negativeMarks || 0.5;
      const score = Math.max(0, correct * marksPerQ - wrong * negPerQ);
      const maxScore = secQs.length * marksPerQ;
      const accuracy = secQs.length ? Math.round((correct / secQs.length) * 100) : 0;
      const timePerQ = correct + wrong + unanswered > 0
        ? Math.round(timeTakenForSection(result, sec.id) / (correct + wrong + unanswered))
        : 0;

      return { sectionId: sec.id, sectionLabel: sec.label, total: secQs.length, correct, wrong, unanswered, score, maxScore, accuracy };
    });
  }

  function timeTakenForSection(result, sectionId) {
    // Estimate: total time * (section questions / total questions)
    const totalQ = questions.length;
    const secQ = questions.filter(q => q.sectionId === sectionId).length;
    return secQ > 0 ? Math.round((result.timeTaken || 0) * (secQ / totalQ)) : 0;
  }

  // ==========================================================
  // Render: Score hero
  // ==========================================================
  function renderScoreHero(container, result, examCode) {
    if (!container || !result) return;
    const s = getScoreData(result);
    const pct = s.maxScore > 0 ? Math.round((s.score / s.maxScore) * 100) : 0;
    const fillOffset = 440 - (440 * pct) / 100;

    const cutoffInfo = EZ?.submit?.estimateCutoff(s.score, s.maxScore, examCode) || {};
    const percentile = EZ?.submit?.estimatePercentile(s.score, s.maxScore, examCode) || {};
    const passBadge = cutoffInfo.above
      ? { text: 'Above Expected Cutoff', cls: '' }
      : { text: 'Below Expected Cutoff', cls: 'fail' };

    container.innerHTML = `
      <div class="score-badge ${passBadge.cls}">
        ${cutoffInfo.above
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
          : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'}
        ${passBadge.text}
      </div>

      <div class="score-main">
        <div class="score-circle">
          <svg viewBox="0 0 160 160">
            <circle class="score-circle-bg" cx="80" cy="80" r="70"/>
            <circle class="score-circle-fill" cx="80" cy="80" r="70"
              style="stroke-dashoffset: ${fillOffset}; stroke: ${pct >= 70 ? 'var(--success)' : pct >= 40 ? 'var(--warning)' : 'var(--danger)'}"/>
          </svg>
          <div class="score-circle-text">
            <div class="score-number">${s.score}</div>
            <div class="score-denom">/ ${s.maxScore}</div>
          </div>
        </div>

        <div class="score-details">
          <div class="score-row"><span class="lbl">Correct</span><span class="val ok">+${s.correct}</span></div>
          <div class="score-row"><span class="lbl">Wrong</span><span class="val bad">−${s.wrong}</span></div>
          <div class="score-row"><span class="lbl">Unanswered</span><span class="val warn">${s.unanswered}</span></div>
          <div class="score-row"><span class="lbl">Accuracy</span><span class="val">${s.accuracy}%</span></div>
          <div class="score-row"><span class="lbl">Time taken</span><span class="val">${formatTime(s.timeTaken)}</span></div>
        </div>
      </div>

      <div class="percentile-banner">
        <span class="percentile-badge" style="background:${percentile.color}">${percentile.label || ''}</span>
        <span style="font-size:0.9375rem;color:var(--text-secondary)">${percentile.rank || ''}</span>
        <div class="cutoff-row ${cutoffInfo.above ? 'pass' : 'fail'}">
          ${cutoffInfo.above ? '✅' : '⚠️'} Expected cutoff: <strong>${cutoffInfo.cutoff || '—'}</strong>
          ${cutoffInfo.above
            ? `· You are <strong>+${cutoffInfo.diff}</strong> above`
            : `· You are <strong>${cutoffInfo.diff}</strong> below`}
        </div>
      </div>`;
  }

  // ==========================================================
  // Render: Section breakdown
  // ==========================================================
  function renderSectionBreakdown(container, result, examCode) {
    if (!container || !result) return;
    const sections = getSectionData(result);
    if (!sections.length) { container.innerHTML = '<p style="color:var(--text-muted);font-size:0.9375rem">Section data not available.</p>'; return; }

    container.innerHTML = `
      <div class="section-rows">
        ${sections.map(sec => {
          const fillPct = sec.maxScore > 0 ? (sec.score / sec.maxScore) * 100 : 0;
          const barColor = pctColor(sec.accuracy);
          return `
          <div class="section-row">
            <div class="section-row-head">
              <span class="section-row-name">${escapeHtml(sec.sectionLabel)}</span>
              <span class="section-row-score" style="color:${fillPct >= 70 ? 'var(--success)' : fillPct >= 40 ? 'var(--warning)' : 'var(--danger)'}">${sec.score}/${sec.maxScore}</span>
            </div>
            <div class="section-bar-wrap">
              <div class="section-bar-fill ${barColor}" style="width:${fillPct}%"></div>
            </div>
            <div class="section-stats">
              <span class="ok">✓ ${sec.correct} correct</span>
              <span class="bad">✗ ${sec.wrong} wrong</span>
              <span>${sec.unanswered} skipped</span>
              <span style="margin-left:auto;font-weight:600;color:var(--brand-primary)">${sec.accuracy}% accuracy</span>
            </div>
          </div>`;
        }).join('')}
      </div>`;
  }

  // ==========================================================
  // Render: Question review
  // ==========================================================
  function renderQuestionReview(container, result, filter) {
    if (!container || !result) return;
    if (!questions.length) { container.innerHTML = '<p style="color:var(--text-muted)">Question data not available for review.</p>'; return; }

    let filtered = questions.map((q, i) => {
      const picked = result.answers?.[q.id];
      let status = 'skip';
      if (picked !== undefined) status = picked === q.correctOption ? 'correct' : 'wrong';
      return { ...q, index: i, picked, status };
    });

    if (filter === 'correct') filtered = filtered.filter(q => q.status === 'correct');
    else if (filter === 'wrong') filtered = filtered.filter(q => q.status === 'wrong');
    else if (filter === 'skipped') filtered = filtered.filter(q => q.status === 'skip');

    if (!filtered.length) {
      container.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:var(--space-6)">No questions in this category.</p>`;
      return;
    }

    container.innerHTML = `
      <div class="review-list">
        ${filtered.map(q => `
        <div class="review-item ${q.status}">
          <div class="review-item-header">
            <span class="review-q-num">Q${q.index + 1}${q.sectionLabel ? ' · ' + q.sectionLabel : ''}</span>
            <span class="review-status">${q.status === 'correct' ? 'Correct' : q.status === 'wrong' ? 'Wrong' : 'Skipped'}</span>
          </div>
          <div class="review-q-text">${escapeHtml(q.text || '')}</div>
          <div class="review-answer-row">
            <div class="review-answer correct-answer">
              <span class="lbl">Ans:</span>
              <span class="val">${q.correctOption}. ${escapeHtml(q.options?.find(o => o.key === q.correctOption)?.text || '')}</span>
            </div>
            ${q.status === 'wrong' ? `
            <div class="review-answer wrong-answer">
              <span class="lbl">Your answer:</span>
              <span class="val">${q.picked}. ${escapeHtml(q.options?.find(o => o.key === q.picked)?.text || 'Not answered')}</span>
            </div>` : ''}
          </div>
        </div>`).join('')}
      </div>`;
  }

  // ==========================================================
  // Render: Attempt history
  // ==========================================================
  function renderHistory(container, examCode) {
    if (!container) return;
    const history = EZ?.submit?.getHistory(examCode) || [];
    if (!history.length) {
      container.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:var(--space-6)">No previous attempts for this exam yet.</p>`;
      return;
    }

    container.innerHTML = `
      <div class="history-list">
        ${history.slice(0, 10).map(r => {
          const score = r.score || 0;
          const max = r.maxScore || 100;
          const pct = max > 0 ? Math.round((score / max) * 100) : 0;
          const ok = pct >= 60;
          const date = new Date(r.submittedAt || r.savedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
          return `
          <a href="analysis.html?mockId=${encodeURIComponent(r.mockId)}&exam=${r.examCode}" class="history-item">
            <div class="history-icon" style="color:${ok ? 'var(--success)' : 'var(--danger)'}">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                ${ok
                  ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
                  : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'}
              </svg>
            </div>
            <div class="history-info">
              <div class="history-title">${escapeHtml(r.mockId)}</div>
              <div class="history-meta">${date} · ${r.correct || 0} correct · ${r.wrong || 0} wrong</div>
            </div>
            <div class="history-score ${ok ? 'ok' : 'bad'}">${score}/${max}</div>
          </a>`;
        }).join('')}
      </div>`;
  }

  // ==========================================================
  // Public API
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.analysis = {
    /** Load result for a mock */
    async load(mockId, examCode) {
      return loadResult(mockId, examCode);
    },

    /** Get current result */
    get result() { return currentResult; },

    /** Get current mock data */
    get mockData() { return mockData; },

    /** Render score hero */
    renderScoreHero,

    /** Render section breakdown */
    renderSectionBreakdown,

    /** Render question review */
    renderQuestionReview,

    /** Render attempt history */
    renderHistory,
  };
})();