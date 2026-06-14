# Phase 6 — Dashboard

> Post-login landing page with lifetime stats, recent attempts, weak-section detection, recommended mocks, and performance trend chart.

---

## 🧩 What was added

```
examzen/
├── dashboard.html              # Post-login landing (rewritten)
├── assets/
│   ├── css/
│   │   └── dashboard.css       # Dashboard-specific styles
│   └── js/
│       └── dashboard.js        # EZ.dashboard module
```

`dashboard.html` was already a stub from Phase 2 — Phase 6 rewrites it to be the user's home base after login, surfacing all the data Phase 5 collected.

---

## 🗺️ Page map

```
dashboard.html
  │
  ├─ Loading skeleton  (auth restore in flight)
  ├─ Auth gate         (not signed in → "Sign in to see your dashboard")
  └─ Content
      ├─ Hero                  time-aware greeting + 4 lifetime stats
      ├─ Lifetime stats        mocks / avg / best / accuracy / time / week
      │   └─ Weekly goal bar   (configurable target)
      ├─ Activity              streak widget + 30-day heatmap
      ├─ Performance trend     last 10 attempts as SVG line/area chart
      ├─ Weak sections         top 5 worst sections across all exams
      ├─ Recommended for you    weak-section drill, fresh exam, tier-up, subject-wise
      ├─ Recent attempts       last 5 attempts as cards (click → analysis.html)
      └─ Your targets          exam chips (add/remove) — localStorage
```

---

## 🧠 What it shows

### Hero
- Time-aware greeting (e.g. "Good morning, Aarav 👋")
- Sub-greeting swaps based on streak / first-run / inactive
- Inline stat strip: total mocks, avg score %, accuracy %, time spent
- CTAs: "Browse mocks", "Edit profile"

### Lifetime stats
- 6 tiles: mocks taken, avg score, best score, accuracy, time spent, this week
- Each shows a delta arrow vs. previous period snapshot (best-effort, no history of snapshots yet — placeholder rendering)

### Activity
- Streak widget (current day streak + best ever)
- 30-day heatmap (level 0–4, GitHub-style) — colored by mock count
- Weekly goal bar (default: 5 mocks/week, target persisted in `ez_weekly_goal`)

### Performance trend
- SVG line/area chart of last 10 attempts (% score)
- Y-axis: 0/25/50/75/100, dots with hover tooltips
- Summary row: ↑↓ change vs first attempt, best, average

### Weak sections
- Aggregates section breakdown across all attempts
- Sorted worst → best
- Color-coded: red (<50%), amber (50–70%), green (70%+)
- Shows label, exam, accuracy %, mini progress bar, attempts count
- Falls back gracefully when no `sections` are stored in results (Phase 5 stub)

### Recommended for you
Up to 4 cards, prioritized:
1. **Weak area** — your lowest-accuracy section, links to that exam with `?focus=`
2. **New** — first exam target you haven't attempted yet
3. **Level up** — Tier II suggestion if you've only done Tier I
4. **Practice by topic** — SSC Subject-wise suggestion if you haven't tried it

### Recent attempts
- Last 5 attempts as cards
- Exam code icon, mock title, time-ago, score
- Score color-coded (green ≥70%, amber ≥50%, red <50%)
- Click → `analysis.html?mockId=...&exam=...`

### Your targets
- Exam chips for CGL, CHSL, CPO, MTS, NTPC, Steno, SSC Subject-wise
- "+ Add target" opens a prompt with the available list
- Stored in `localStorage.ez_exam_targets`
- Removing/adding instantly refreshes the recommendations

---

## 🎛️ EZ.dashboard API

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.dashboard.refresh()` | — | Re-render every dashboard section |
| `EZ.dashboard.computeLifetime(history)` | `LifetimeStats` | Aggregate stats from a result history |
| `EZ.dashboard.computeWeakSections(history)` | `WeakSection[]` | Section-level accuracy, worst first |
| `EZ.dashboard.pickRecommendations(history, weak, targets)` | `Reco[]` | Up to 4 recommended mocks |
| `EZ.dashboard.buildTrend(history, limit?)` | `TrendPoint[]` | Last N attempts as `{label, score, maxScore, pct, ts}` |
| `EZ.dashboard.buildHeatmap(history)` | `{ key, count }[]` | Last 30 days of activity |
| `EZ.dashboard.getTargets() / setTargets(arr)` | `string[]` / — | Read/write user exam targets |
| `EZ.dashboard.getGoal() / setGoal({target, exam})` | `{target,exam}` | Read/write weekly goal |

### Stats shape

```js
LifetimeStats = {
  total: number,         // total mocks
  avgScore: number,      // avg % across all
  bestScore: number,     // highest raw score
  totalTime: number,     // ms
  accuracy: number,      // correct / (correct+wrong) * 100
  streakBest: number,
  streakCurrent: number,
  byExam: {              // per-exam aggregates
    [code]: { count, score, max, best, accuracy, avg }
  },
  last7Days: number,     // attempts in last 7 days
}
```

---

## 🧪 Streak algorithm

Streak is computed from the **distinct YYYY-MM-DD** days that have at least one attempt:

- **Current streak** — counts back from today (or yesterday if not active today yet). Stops at the first gap.
- **Best streak** — longest run of consecutive active days anywhere in history.

The "best ever" label switches to "7+ days" once you cross the 7-day mark (visual hint that the streak feature is working).

---

## 🔗 Auth gate

If the user isn't signed in:

```
┌────────────────────────────────────────┐
│              [ user icon ]             │
│   Sign in to see your dashboard        │
│   Track your mocks, view your streak,  │
│   and find what to take next.          │
│       [ Sign in ]                      │
└────────────────────────────────────────┘
```

`?next=/dashboard.html` is appended to the sign-in link so the user lands back here after auth.

---

## 💾 localStorage keys

| Key | Shape | Purpose |
|-----|-------|---------|
| `ez_results_history` | `Result[]` | Owned by `EZ.submit` (Phase 5) — input for all stats |
| `ez_exam_targets` | `string[]` | User's selected exam chips |
| `ez_weekly_goal` | `{ target: number, exam?: string }` | Weekly goal target |
| `ez_user_cache` | `{ profile, ticket, expires_at }` | Owned by `EZ.auth` (Phase 2) |

---

## ⏭ What's next (Phase 7)

Subject-wise test interface — topic-level practice with the same quiz engine, plus progress per subject.

---

## 🧪 Testing

```bash
python3 -m http.server 8000
# http://localhost:8000/dashboard.html
```

**Checklist:**
- [ ] Skeleton shows while auth restores
- [ ] Auth gate shows when not logged in
- [ ] Hero greets with the right time-of-day phrase
- [ ] Lifetime stats reflect history (test with seeded `localStorage.ez_results_history`)
- [ ] Streak widget shows 🔥 and correct count
- [ ] Heatmap renders 30 cells with the right levels
- [ ] Trend chart draws SVG path, dots have tooltips
- [ ] Weak sections shows correct colors based on accuracy
- [ ] Recommendations swap when you add a new target
- [ ] Clicking a recommendation opens the right exam URL
- [ ] Recent attempts link to `analysis.html?mockId=...&exam=...`
- [ ] Add/remove target updates the chips + recommendations instantly
- [ ] Dark mode colors all look right
- [ ] Mobile layout (≤600px) — single column, no overflow

### Seed data for testing

```js
// In browser console:
const seed = (count = 8) => {
  const exams = ['cgl', 'chsl', 'cpo', 'mts'];
  const arr = [];
  for (let i = 0; i < count; i++) {
    const code = exams[i % exams.length];
    const correct = 12 + Math.floor(Math.random() * 8);
    const wrong = 3 + Math.floor(Math.random() * 5);
    const total = correct + wrong;
    const score = correct * 2 - wrong * 0.5;
    arr.push({
      mockId: `${code}-2025-tier1-s${(i%3)+1}`,
      examCode: code,
      answers: Object.fromEntries(Array.from({length: total}, (_,j)=>[`q${j}`, j%4])),
      score, correct, wrong, unanswered: 25 - total,
      maxScore: 50, accuracy: Math.round((correct/total)*100),
      timeTaken: 1800000 + i*300000,
      submittedAt: Date.now() - (count - i) * 86400000,
      sections: [
        { sectionId: 'reasoning', sectionLabel: 'Reasoning', correct: Math.floor(correct/2), wrong: Math.floor(wrong/2), total: Math.floor(total/2), maxScore: 20, accuracy: 60 },
        { sectionId: 'quant',    sectionLabel: 'Quantitative', correct: Math.ceil(correct/2),  wrong: Math.ceil(wrong/2),  total: Math.ceil(total/2),  maxScore: 20, accuracy: 50 },
      ],
    });
  }
  localStorage.setItem('ez_results_history', JSON.stringify(arr));
  location.reload();
};
seed(10);
```
