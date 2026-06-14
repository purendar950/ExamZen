/* ============================================
   EXAMZEN — Dashboard module
   ============================================
   Phase 6 — Post-login dashboard with lifetime
   stats, recent attempts, weak-section detection,
   recommended mocks, and performance trend.
   ============================================
   Depends on:
     - EZ.submit  (Phase 5)  — getAllHistory()
     - EZ.auth    (Phase 2)  — current user
   Optional:
     - EZ.exam    (Phase 3)  — exam data cache for recommendations
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // CONFIG
  // ==========================================================
  const CONFIG = {
    // localStorage keys we own
    targetsKey: 'ez_exam_targets',
    goalKey:    'ez_weekly_goal',  // { target: number, exam: code|null }

    // localStorage key for the activity heatmap
    activityKey: 'ez_activity_heatmap',

    // Available exam codes
    EXAM_CODES: ['cgl', 'chsl', 'cpo', 'mts', 'ntpc', 'steno', 'ssc-sub'],
    EXAM_LABELS: {
      'cgl':      'SSC CGL',
      'chsl':     'SSC CHSL',
      'cpo':      'SSC CPO',
      'mts':      'SSC MTS',
      'ntpc':     'RRB NTPC',
      'steno':    'SSC Steno',
      'ssc-sub':  'SSC Subject-wise',
    },

    // Cutoffs used for "above cutoff" badges
    cutoffs: { cgl: 140, chsl: 135, cpo: 130, mts: 190, ntpc: 75, steno: 140, 'ssc-sub': 0 },

    // Result freshness window for "Recent" feed
    recentLimit: 5,
    heatmapDays: 30,
  };

  // ==========================================================
  // Helpers
  // ==========================================================
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (v === false || v == null) continue;
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) {
      if (c == null) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtTime(ms) {
    if (!ms) return '0m';
    const m = Math.floor(ms / 60000);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${h}h ${rem}m` : `${h}h`;
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    const diff = now - d;
    const day = 24 * 60 * 60 * 1000;
    if (diff < 60_000) return 'just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < day) return `${Math.floor(diff / 3_600_000)}h ago`;
    if (diff < 2 * day) return 'yesterday';
    if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  function readLocal(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  }
  function writeLocal(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  // ==========================================================
  // Data layer
  // ==========================================================
  function getHistory() {
    return (window.EZ?.submit?.getAllHistory?.() || [])
      .slice()
      .sort((a, b) => (b.submittedAt || b.savedAt || 0) - (a.submittedAt || a.savedAt || 0));
  }

  function getTargets() {
    return readLocal(CONFIG.targetsKey, []);
  }
  function setTargets(arr) {
    writeLocal(CONFIG.targetsKey, arr);
    // Notify cross-device sync (and any other listener) that a
    // user preference has changed and the local store is authoritative.
    try {
      window.dispatchEvent(new CustomEvent('ez-prefs-changed', {
        detail: { key: CONFIG.targetsKey, value: arr, kind: 'targets' }
      }));
    } catch (e) { /* no-op in non-browser envs */ }
  }

  function getGoal() {
    return readLocal(CONFIG.goalKey, { target: 5 });
  }
  function setGoal(g) {
    writeLocal(CONFIG.goalKey, g);
    // Notify cross-device sync (and any other listener) that a
    // user preference has changed and the local store is authoritative.
    try {
      window.dispatchEvent(new CustomEvent('ez-prefs-changed', {
        detail: { key: CONFIG.goalKey, value: g, kind: 'goal' }
      }));
    } catch (e) { /* no-op in non-browser envs */ }
  }

  // ==========================================================
  // Stats — Lifetime
  // ==========================================================
  function computeLifetime(history) {
    if (!history.length) {
      return {
        total: 0, avgScore: 0, bestScore: 0, totalTime: 0,
        accuracy: 0, streakBest: 0, streakCurrent: 0,
        byExam: {}, last7Days: 0,
      };
    }

    const byExam = {};
    let totalCorrect = 0, totalQs = 0, totalScore = 0, totalMax = 0, totalTime = 0;
    let bestScore = 0;
    for (const r of history) {
      const code = r.examCode || 'unknown';
      const acc = r.accuracy || (r.correct + r.wrong > 0
        ? (r.correct / (r.correct + r.wrong)) * 100 : 0);
      const max = r.maxScore || 0;
      if (!byExam[code]) byExam[code] = { count: 0, score: 0, max: 0, best: 0, accuracy: 0 };
      byExam[code].count++;
      byExam[code].score += (r.score || 0);
      byExam[code].max += max;
      byExam[code].accuracy += acc;
      if ((r.score || 0) > byExam[code].best) byExam[code].best = r.score || 0;
      if ((r.score || 0) > bestScore) bestScore = r.score || 0;
      totalCorrect += r.correct || 0;
      totalQs += (r.correct || 0) + (r.wrong || 0);
      totalScore += r.score || 0;
      totalMax += max;
      totalTime += r.timeTaken || 0;
    }
    for (const k of Object.keys(byExam)) {
      const b = byExam[k];
      b.avg = b.max > 0 ? Math.round((b.score / b.max) * 100) : 0;
      b.accuracy = b.count ? Math.round(b.accuracy / b.count) : 0;
    }
    const accPct = totalQs > 0 ? Math.round((totalCorrect / totalQs) * 100) : 0;
    const avgPct = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

    // Streaks
    const { current, best } = computeStreaks(history);
    const last7 = countAttemptsInLastDays(history, 7);

    return {
      total: history.length,
      avgScore: avgPct,
      bestScore,
      totalTime,
      accuracy: accPct,
      streakBest: best,
      streakCurrent: current,
      byExam,
      last7Days: last7,
    };
  }

  function computeStreaks(history) {
    // Build set of YYYY-MM-DD with at least 1 attempt
    const days = new Set();
    for (const r of history) {
      const ts = r.submittedAt || r.savedAt || 0;
      if (!ts) continue;
      const d = new Date(ts);
      days.add(d.toISOString().slice(0, 10));
    }
    if (days.size === 0) return { current: 0, best: 0 };

    // Best streak
    const sorted = [...days].sort();
    let best = 1, run = 1;
    for (let i = 1; i < sorted.length; i++) {
      const prev = new Date(sorted[i - 1]);
      const cur = new Date(sorted[i]);
      if ((cur - prev) === 86_400_000) { run++; if (run > best) best = run; }
      else { run = 1; }
    }

    // Current streak — count back from today (or yesterday if today missing)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let current = 0;
    let cursor = new Date(today);
    if (!days.has(cursor.toISOString().slice(0, 10))) {
      // not active today — try yesterday
      cursor.setDate(cursor.getDate() - 1);
      if (!days.has(cursor.toISOString().slice(0, 10))) {
        return { current: 0, best };
      }
    }
    while (days.has(cursor.toISOString().slice(0, 10))) {
      current++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return { current, best };
  }

  function countAttemptsInLastDays(history, days) {
    const cutoff = Date.now() - days * 86_400_000;
    return history.filter(r => (r.submittedAt || r.savedAt || 0) >= cutoff).length;
  }

  // ==========================================================
  // Section-level analysis (weak sections)
  // ==========================================================
  function computeWeakSections(history) {
    // We need section breakdown. Phase 5's submit.save doesn't store
    // section breakdown by default, so we look at the result payload
    // itself (which may include `sections` from getSubmission, or we
    // derive from answers + cached mock data).
    const bucket = {};  // { examCode: { sectionId: { correct, wrong, total, max, attempts } } }

    for (const r of history) {
      const code = r.examCode || 'unknown';
      // If saved result already includes `sections` (from submit.buildSectionBreakdown)
      if (Array.isArray(r.sections) && r.sections.length) {
        for (const s of r.sections) {
          if (!bucket[code]) bucket[code] = {};
          if (!bucket[code][s.sectionId]) {
            bucket[code][s.sectionId] = { correct: 0, wrong: 0, total: 0, max: 0, attempts: 0, label: s.sectionLabel };
          }
          const b = bucket[code][s.sectionId];
          b.correct += s.correct || 0;
          b.wrong += s.wrong || 0;
          b.total += s.total || 0;
          b.max += s.maxScore || 0;
          b.attempts += 1;
        }
        continue;
      }
      // Fallback: derive from answers + cached mock data
      const sections = deriveSectionsFromAnswers(r);
      for (const s of sections) {
        if (!bucket[code]) bucket[code] = {};
        if (!bucket[code][s.sectionId]) {
          bucket[code][s.sectionId] = { correct: 0, wrong: 0, total: 0, max: 0, attempts: 0, label: s.sectionLabel };
        }
        const b = bucket[code][s.sectionId];
        b.correct += s.correct;
        b.wrong += s.wrong;
        b.total += s.total;
        b.max += s.maxScore;
        b.attempts += 1;
      }
    }

    // Flatten + sort by accuracy (worst first)
    const flat = [];
    for (const code of Object.keys(bucket)) {
      for (const secId of Object.keys(bucket[code])) {
        const b = bucket[code][secId];
        const acc = b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0;
        flat.push({
          examCode: code,
          examLabel: CONFIG.EXAM_LABELS[code] || code,
          sectionId: secId,
          sectionLabel: b.label || secId,
          accuracy: acc,
          correct: b.correct,
          wrong: b.wrong,
          total: b.total,
          attempts: b.attempts,
        });
      }
    }
    flat.sort((a, b) => a.accuracy - b.accuracy);
    return flat;
  }

  function deriveSectionsFromAnswers(result) {
    // Try cached exam data + section mapping from questions
    const code = result.examCode;
    if (!code) return [];
    let examData = null;
    try {
      const raw = localStorage.getItem('ez_exam_cache_' + code);
      if (raw) {
        const parsed = JSON.parse(raw);
        examData = parsed.data;
      }
    } catch {}
    if (!examData?.tiers) return [];

    // Find tier — we use the first tier that has question mapping, or
    // assume tier1 for simplicity
    const tier = examData.tiers[0];
    if (!tier?.sections) return [];

    // For each section, count correct/wrong from answers
    // We don't have question->section mapping stored by default;
    // we fall back to a best-effort: distribute answers by index.
    const answers = result.answers || {};
    const ansArr = Object.entries(answers);
    if (ansArr.length === 0) return [];

    const totalQ = tier.sections.reduce((a, s) => a + (s.questions || 0), 0) ||
                   ansArr.length;
    let cursor = 0;
    return tier.sections.map(sec => {
      const len = sec.questions || Math.round(totalQ / tier.sections.length);
      const slice = ansArr.slice(cursor, cursor + len);
      cursor += len;
      let correct = 0, wrong = 0;
      for (const [, picked] of slice) {
        if (picked === undefined || picked === null) continue;
        // Without question-level data we can't tell correct vs wrong,
        // so skip — phase 5 will populate `sections` next iteration.
      }
      return {
        sectionId: sec.id,
        sectionLabel: sec.label,
        correct, wrong,
        total: slice.length,
        maxScore: 0,
      };
    });
  }

  // ==========================================================
  // Recommendations
  // ==========================================================
  function pickRecommendations(history, weakList, targets) {
    const recs = [];

    // 1) Weak-section recommendation: pick the worst section
    if (weakList.length > 0 && weakList[0].accuracy < 70) {
      const w = weakList[0];
      recs.push({
        kind: 'weak',
        examCode: w.examCode,
        examLabel: w.examLabel,
        sectionLabel: w.sectionLabel,
        title: `Drill ${w.sectionLabel}`,
        meta: `${w.examLabel} • ${w.accuracy}% accuracy`,
        href: `/exams/${w.examCode}/index.html?focus=${w.sectionId}`,
      });
    }

    // 2) Target exam: pick the first exam target not yet attempted
    const attempted = new Set(history.map(r => r.examCode).filter(Boolean));
    const nextTarget = targets.find(t => {
      const code = (t || '').toLowerCase();
      return code && !attempted.has(code);
    });
    if (nextTarget) {
      const code = nextTarget.toLowerCase();
      recs.push({
        kind: 'fresh',
        examCode: code,
        examLabel: CONFIG.EXAM_LABELS[code] || nextTarget,
        sectionLabel: 'Full mock',
        title: `Try ${CONFIG.EXAM_LABELS[code] || nextTarget}`,
        meta: `First mock • pick any tier`,
        href: `/exams/${code}/index.html`,
      });
    }

    // 3) Tier upgrade: if you've only done tier 1, suggest tier 2
    const tierDone = new Set(history.map(r => (r.mockId || '').match(/tier(\d|s)/i)?.[0]?.toLowerCase()).filter(Boolean));
    if (tierDone.size && !tierDone.has('tier2') && !tierDone.has('t2')) {
      // Find an exam the user has attempted
      const examFromHistory = history[0]?.examCode;
      if (examFromHistory) {
        recs.push({
          kind: 'tier',
          examCode: examFromHistory,
          examLabel: CONFIG.EXAM_LABELS[examFromHistory] || examFromHistory,
          sectionLabel: 'Tier II',
          title: 'Step up to Tier II',
          meta: `${CONFIG.EXAM_LABELS[examFromHistory] || examFromHistory} • harder mock`,
          href: `/test-t2.html?exam=${examFromHistory}`,
        });
      }
    }

    // 4) Subject-wise: if no subject attempts, suggest it
    if (!attempted.has('ssc-sub')) {
      recs.push({
        kind: 'fresh',
        examCode: 'ssc-sub',
        examLabel: 'SSC Subject-wise',
        sectionLabel: 'Topic practice',
        title: 'Practice by topic',
        meta: 'Subject-wise drills for SSC exams',
        href: '/exams/ssc-sub/index.html',
      });
    }

    return recs.slice(0, 4);
  }

  // ==========================================================
  // Performance trend (last N attempts)
  // ==========================================================
  function buildTrend(history, limit = 10) {
    const series = history
      .slice()
      .sort((a, b) => (a.submittedAt || a.savedAt || 0) - (b.submittedAt || b.savedAt || 0))
      .slice(-limit);

    return series.map(r => ({
      label: r.mockId || 'mock',
      examCode: r.examCode,
      score: r.score || 0,
      maxScore: r.maxScore || 0,
      pct: r.maxScore > 0 ? Math.round((r.score / r.maxScore) * 100) : 0,
      ts: r.submittedAt || r.savedAt || 0,
    }));
  }

  // ==========================================================
  // Activity heatmap
  // ==========================================================
  function buildHeatmap(history) {
    // Map YYYY-MM-DD -> count
    const map = {};
    for (const r of history) {
      const ts = r.submittedAt || r.savedAt || 0;
      if (!ts) continue;
      const key = new Date(ts).toISOString().slice(0, 10);
      map[key] = (map[key] || 0) + 1;
    }

    // Build last N days (oldest first)
    const days = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = CONFIG.heatmapDays - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const count = map[key] || 0;
      days.push({ key, count });
    }
    return days;
  }

  // ==========================================================
  // Renderers
  // ==========================================================
  function greeting() {
    const h = new Date().getHours();
    if (h < 5)  return 'Burning the midnight oil';
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    if (h < 21) return 'Good evening';
    return 'Late night session';
  }

  function renderHero(user, lifetime) {
    const name = user.name || user.email?.split('@')[0] || 'friend';
    const headline = `${greeting()}, ${name} 👋`;
    const sub = lifetime.total === 0
      ? "Let's take your first mock — pick an exam below to get started."
      : lifetime.streakCurrent > 0
        ? `🔥 ${lifetime.streakCurrent}-day streak going. Keep it alive!`
        : `Pick up where you left off — your next mock is waiting.`;

    return `
      <div class="dash-hero-inner">
        <h1 data-greeting>${escapeHtml(headline)}</h1>
        <p data-subgreeting>${escapeHtml(sub)}</p>
        <div class="actions">
          <a href="/#exams" class="btn">Browse mocks</a>
          <a href="/profile.html" class="btn btn-ghost">Edit profile</a>
        </div>
        <div class="dash-hero-strip">
          <div class="dash-hero-stat"><span class="v">${lifetime.total}</span><span class="l">Total mocks</span></div>
          <div class="dash-hero-stat"><span class="v">${lifetime.avgScore}%</span><span class="l">Avg score</span></div>
          <div class="dash-hero-stat"><span class="v">${lifetime.accuracy}%</span><span class="l">Accuracy</span></div>
          <div class="dash-hero-stat"><span class="v">${fmtTime(lifetime.totalTime)}</span><span class="l">Time on tests</span></div>
        </div>
      </div>
    `;
  }

  function renderLifetimeStats(lifetime, prev = null) {
    // Compute deltas (vs previous period snapshot if available)
    function delta(key, val) {
      if (!prev) return '';
      const d = (val || 0) - (prev[key] || 0);
      if (d === 0) return `<span class="delta flat">— no change</span>`;
      const arrow = d > 0 ? '↑' : '↓';
      const cls = d > 0 ? 'up' : 'down';
      return `<span class="delta ${cls}">${arrow} ${Math.abs(d)}${key === 'totalTime' ? 'm' : ''}</span>`;
    }

    return `
      <div class="lifetime-grid">
        <div class="lifetime-tile">
          <span class="v">${lifetime.total}</span>
          <span class="l">Mocks taken</span>
          ${delta('total', lifetime.total)}
        </div>
        <div class="lifetime-tile">
          <span class="v">${lifetime.avgScore}%</span>
          <span class="l">Avg score</span>
          ${delta('avgScore', lifetime.avgScore)}
        </div>
        <div class="lifetime-tile">
          <span class="v">${lifetime.bestScore}</span>
          <span class="l">Best score</span>
        </div>
        <div class="lifetime-tile">
          <span class="v">${lifetime.accuracy}%</span>
          <span class="l">Accuracy</span>
          ${delta('accuracy', lifetime.accuracy)}
        </div>
        <div class="lifetime-tile">
          <span class="v">${fmtTime(lifetime.totalTime)}</span>
          <span class="l">Time spent</span>
        </div>
        <div class="lifetime-tile">
          <span class="v">${lifetime.last7Days}</span>
          <span class="l">This week</span>
        </div>
      </div>
    `;
  }

  function renderStreak(streak) {
    if (streak === 0) {
      return `
        <div class="streak-widget" style="background:var(--bg-muted); border-color:var(--border);">
          <div class="streak-flame" style="background:var(--bg-muted); color:var(--text-muted); box-shadow:none;">💤</div>
          <div class="streak-meta">
            <div class="v">No streak</div>
            <span class="l">Take a mock today to start one</span>
          </div>
        </div>
      `;
    }
    return `
      <div class="streak-widget">
        <div class="streak-flame">🔥</div>
        <div class="streak-meta">
          <div class="v">${streak}-day streak</div>
          <span class="l">Keep going — don't break the chain</span>
          <span class="sub">Best ever: ${streak >= 7 ? '7+' : streak} days</span>
        </div>
      </div>
    `;
  }

  function renderGoal(lifetime) {
    const goal = getGoal();
    const target = goal.target || 5;
    const pct = Math.min(100, Math.round((lifetime.last7Days / target) * 100));
    return `
      <div class="goal-bar-wrap">
        <div class="goal-bar-head">
          <span>Weekly goal</span>
          <strong>${lifetime.last7Days} / ${target} mocks</strong>
        </div>
        <div class="goal-bar">
          <div class="goal-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }

  function renderHeatmap(heatmap) {
    const cells = heatmap.map(d => {
      let level = 0;
      if (d.count >= 1) level = 1;
      if (d.count >= 2) level = 2;
      if (d.count >= 3) level = 3;
      if (d.count >= 4) level = 4;
      const title = d.count ? `${d.count} mock${d.count>1?'s':''} on ${d.key}` : `No activity on ${d.key}`;
      return `<div class="cell" data-level="${level}" title="${escapeHtml(title)}"></div>`;
    }).join('');
    return `
      <div class="heatmap" data-heatmap>${cells}</div>
      <div class="heatmap-legend">
        <span>Less</span>
        <span class="swatch" data-level="0"></span>
        <span class="swatch" data-level="1"></span>
        <span class="swatch" data-level="2"></span>
        <span class="swatch" data-level="3"></span>
        <span class="swatch" data-level="4"></span>
        <span>More</span>
      </div>
    `;
  }

  function renderTrendChart(series) {
    if (!series.length) {
      return `<div class="trend-empty">No data yet — take a few mocks to see your trend.</div>`;
    }
    const w = 600, h = 160, pad = 24;
    const innerW = w - pad * 2, innerH = h - pad * 2;
    const maxPct = 100;
    const minPct = 0;
    const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;

    const points = series.map((p, i) => {
      const x = pad + (series.length === 1 ? innerW / 2 : i * stepX);
      const y = pad + innerH - ((p.pct - minPct) / (maxPct - minPct)) * innerH;
      return { x, y, p };
    });

    // Build path
    let path = '';
    if (points.length === 1) {
      const { x, y } = points[0];
      path = `M ${x - 2} ${y} L ${x + 2} ${y}`;
    } else {
      path = `M ${points[0].x} ${points[0].y}`;
      for (let i = 1; i < points.length; i++) {
        const p0 = points[i - 1];
        const p1 = points[i];
        const cx = (p0.x + p1.x) / 2;
        path += ` Q ${cx} ${p0.y}, ${cx} ${(p0.y + p1.y) / 2} T ${p1.x} ${p1.y}`;
      }
    }

    // Area path
    const areaPath = path
      + ` L ${points[points.length - 1].x} ${pad + innerH}`
      + ` L ${points[0].x} ${pad + innerH} Z`;

    const dots = points.map(({ x, y, p }) =>
      `<g><circle cx="${x}" cy="${y}" r="4" fill="var(--brand-primary)" stroke="var(--bg-surface)" stroke-width="2"/>
       <title>${escapeHtml(p.label)} — ${p.score}/${p.maxScore} (${p.pct}%)</title></g>`
    ).join('');

    // Y-axis ticks
    const ticks = [0, 25, 50, 75, 100].map(v => {
      const y = pad + innerH - (v / 100) * innerH;
      return `<line x1="${pad}" y1="${y}" x2="${w - pad}" y2="${y}" stroke="var(--border)" stroke-dasharray="${v === 0 ? '0' : '2,3'}"/>
              <text x="${pad - 4}" y="${y + 3}" text-anchor="end" font-size="10" fill="var(--text-muted)">${v}%</text>`;
    }).join('');

    return `
      <svg class="trend-chart" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Performance trend">
        <defs>
          <linearGradient id="trend-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--brand-primary)" stop-opacity="0.3"/>
            <stop offset="100%" stop-color="var(--brand-primary)" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${ticks}
        <path d="${areaPath}" fill="url(#trend-grad)"/>
        <path d="${path}" fill="none" stroke="var(--brand-primary)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
      </svg>
    `;
  }

  function renderTrendSummary(series) {
    if (series.length < 2) return '';
    const first = series[0].pct;
    const last  = series[series.length - 1].pct;
    const diff  = last - first;
    const best  = Math.max(...series.map(s => s.pct));
    const avg   = Math.round(series.reduce((a, s) => a + s.pct, 0) / series.length);
    const cls   = diff > 0 ? 'up' : diff < 0 ? 'down' : '';
    const arrow = diff > 0 ? '↑' : diff < 0 ? '↓' : '—';
    return `
      <div class="trend-summary">
        <span class="item ${cls}">${arrow} <strong>${diff > 0 ? '+' : ''}${diff}%</strong> vs first</span>
        <span class="item">Best: <strong>${best}%</strong></span>
        <span class="item">Avg: <strong>${avg}%</strong></span>
      </div>
    `;
  }

  function renderWeakSections(weakList) {
    if (!weakList.length) {
      return `<div class="weak-empty" style="padding:var(--space-4); text-align:center; color:var(--text-muted); font-size:0.875rem;">Take a few mocks to unlock section-level insights.</div>`;
    }
    const top = weakList.slice(0, 5);
    return top.map(w => {
      const cls = w.accuracy < 50 ? 'bad' : w.accuracy < 70 ? 'warn' : 'ok';
      const itemCls = w.accuracy < 50 ? '' : w.accuracy < 70 ? 'warn' : 'ok';
      return `
        <div class="weak-item ${itemCls}">
          <div class="weak-row">
            <span class="weak-name">${escapeHtml(w.sectionLabel)} <small style="color:var(--text-muted); font-weight:400;">· ${escapeHtml(w.examLabel)}</small></span>
            <span class="weak-score ${cls}">${w.accuracy}%</span>
          </div>
          <div class="weak-bar"><div class="weak-bar-fill ${cls}" style="width:${w.accuracy}%"></div></div>
          <div class="weak-meta">
            <span>${w.correct}/${w.total} correct</span>
            <span>·</span>
            <span>${w.attempts} attempt${w.attempts>1?'s':''}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderRecommendations(recs) {
    if (!recs.length) {
      return `<div class="dash-attempt-empty">No recommendations yet — try a mock first.</div>`;
    }
    return recs.map(r => `
      <a class="reco-card reco-${r.kind}" href="${escapeHtml(r.href)}">
        <span class="reco-tag">${r.kind === 'weak' ? 'Weak area' : r.kind === 'fresh' ? 'New' : r.kind === 'tier' ? 'Level up' : 'Pick'}</span>
        <div class="reco-title">${escapeHtml(r.title)}</div>
        <div class="reco-meta">${escapeHtml(r.meta)}</div>
        <span class="reco-cta">Start mock →</span>
      </a>
    `).join('');
  }

  function renderAttempts(history) {
    if (!history.length) {
      return `
        <div class="dash-attempt-empty">
          <div class="ico">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          </div>
          <div>No activity yet — <a href="/#exams">take your first mock</a></div>
        </div>
      `;
    }
    const recent = history.slice(0, CONFIG.recentLimit);
    return recent.map(r => {
      const code = r.examCode || 'mock';
      const codeLabel = (CONFIG.EXAM_LABELS[code] || code).toUpperCase().slice(0, 3);
      const max = r.maxScore || 0;
      const score = r.score || 0;
      const pct = max > 0 ? Math.round((score / max) * 100) : 0;
      const cls = pct >= 70 ? 'ok' : pct >= 50 ? 'mid' : 'bad';
      const ts = r.submittedAt || r.savedAt;
      return `
        <a class="dash-attempt" href="/analysis.html?mockId=${encodeURIComponent(r.mockId)}&exam=${encodeURIComponent(code)}">
          <div class="dash-attempt-icon">${escapeHtml(codeLabel)}</div>
          <div class="dash-attempt-info">
            <div class="dash-attempt-title">${escapeHtml(r.mockId || 'Mock test')}</div>
            <div class="dash-attempt-meta">
              <span>${fmtDate(ts)}</span>
              ${r.timeTaken ? `<span class="dot"></span><span>${fmtTime(r.timeTaken)}</span>` : ''}
            </div>
          </div>
          <div class="dash-attempt-score ${cls}">${score}<small style="opacity:0.5; font-size:0.7em;">/${max}</small></div>
          <div class="dash-attempt-action">View</div>
        </a>
      `;
    }).join('');
  }

  function renderTargets(targets) {
    const wrap = $('[data-targets]');
    if (!wrap) return;
    wrap.innerHTML = '';
    targets.forEach(t => {
      const chip = el('span', { class: 'dash-chip' }, [
        document.createTextNode(t),
        el('span', { class: 'x', 'data-remove': t, title: 'Remove' }, '×'),
      ]);
      wrap.appendChild(chip);
    });
    const add = el('span', { class: 'dash-chip add', 'data-add-target': '', role: 'button' }, '+ Add target');
    wrap.appendChild(add);

    add.addEventListener('click', pickTarget);
    wrap.querySelectorAll('[data-remove]').forEach(x => {
      x.addEventListener('click', () => removeTarget(x.dataset.remove));
    });
  }

  function pickTarget() {
    const current = [...$$('.dash-chip:not(.add)')].map(c => c.firstChild.textContent);
    const avail = CONFIG.EXAM_CODES
      .map(c => CONFIG.EXAM_LABELS[c])
      .filter(l => !current.includes(l));
    if (!avail.length) { alert('All exam targets added.'); return; }
    const pick = prompt('Add exam target:\n' + avail.join(', '));
    if (!pick) return;
    const match = avail.find(a => a.toLowerCase() === pick.trim().toLowerCase());
    if (!match) { alert('Pick from: ' + avail.join(', ')); return; }
    const next = [...current, match];
    renderTargets(next);
    setTargets(next);
    refresh();
  }
  function removeTarget(t) {
    const current = [...$$('.dash-chip:not(.add)')].map(c => c.firstChild.textContent).filter(x => x !== t);
    renderTargets(current);
    setTargets(current);
    refresh();
  }

  // ==========================================================
  // Top-level render
  // ==========================================================
  function refresh() {
    const history = getHistory();
    const lifetime = computeLifetime(history);
    const weakList = computeWeakSections(history);
    const targets = getTargets();
    const recs = pickRecommendations(history, weakList, targets);
    const trend = buildTrend(history, 10);
    const heatmap = buildHeatmap(history);

    const heroEl = $('[data-hero]');
    if (heroEl) heroEl.innerHTML = renderHero(currentUser() || { name: '' }, lifetime);

    const lifetimeEl = $('[data-lifetime]');
    if (lifetimeEl) lifetimeEl.innerHTML = renderLifetimeStats(lifetime);

    const streakEl = $('[data-streak]');
    if (streakEl) streakEl.innerHTML = renderStreak(lifetime.streakCurrent);

    const goalEl = $('[data-goal]');
    if (goalEl) goalEl.innerHTML = renderGoal(lifetime);

    const heatmapEl = $('[data-heatmap-wrap]');
    if (heatmapEl) heatmapEl.innerHTML = renderHeatmap(heatmap);

    const trendEl = $('[data-trend]');
    if (trendEl) trendEl.innerHTML = renderTrendChart(trend);
    const trendSumEl = $('[data-trend-summary]');
    if (trendSumEl) trendSumEl.innerHTML = renderTrendSummary(trend);

    const weakEl = $('[data-weak]');
    if (weakEl) weakEl.innerHTML = renderWeakSections(weakList);

    const recoEl = $('[data-recommendations]');
    if (recoEl) recoEl.innerHTML = renderRecommendations(recs);

    const attemptsEl = $('[data-attempts]');
    if (attemptsEl) attemptsEl.innerHTML = renderAttempts(history);
  }

  function currentUser() {
    return window.EZ?.auth?.user || null;
  }

  // ==========================================================
  // Init
  // ==========================================================
  function init() {
    const loadingEl = $('#dashLoading');
    const gateEl    = $('#dashGate');
    const contentEl = $('#dashContent');
    if (!contentEl) return;

    // Restore user
    const restore = window.EZ?.auth?.restore;
    if (typeof restore !== 'function') {
      // Auth not loaded — show gate
      if (loadingEl) loadingEl.style.display = 'none';
      if (gateEl) gateEl.style.display = '';
      return;
    }

    restore().then(user => {
      if (loadingEl) loadingEl.style.display = 'none';
      if (!user) {
        if (gateEl) gateEl.style.display = '';
        return;
      }
      if (contentEl) contentEl.style.display = '';
      renderTargets(user.exam_targets || getTargets() || []);
      refresh();
    });

    // React to auth changes (e.g. user updates profile)
    if (typeof window.EZ?.auth?.onChange === 'function') {
      window.EZ.auth.onChange(evt => {
        if (evt?.user) refresh();
      });
    }
  }

  // ==========================================================
  // Public API
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.dashboard = {
    refresh,
    computeLifetime,
    computeWeakSections,
    pickRecommendations,
    buildTrend,
    buildHeatmap,
    getTargets, setTargets,
    getGoal, setGoal,
  };

  // Auto-init on DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
