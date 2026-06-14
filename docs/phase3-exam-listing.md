# Phase 3 — Exam Listing Engine

> Browse 250+ previous-year mocks filtered by exam, year, tier, and shift. Powered by static JSON data files served from the same origin (or a CDN/GitHub raw URL in production).

---

## 🧩 What was added

```
examzen/
├── data/
│   ├── cgl-data.json       # exam metadata + mock index
│   ├── chsl-data.json
│   ├── cpo-data.json
│   ├── mts-data.json
│   ├── ntpc-data.json
│   ├── steno-data.json
│   └── ssc-sub-data.json   # subject-wise (different shape)
├── exams/
│   ├── cgl/index.html      # listing page for each exam
│   ├── chsl/index.html
│   ├── cpo/index.html
│   ├── mts/index.html
│   ├── ntpc/index.html
│   ├── steno/index.html
│   └── ssc-sub/index.html
├── assets/
│   ├── css/
│   │   └── exam.css        # NEW — exam listing styles
│   └── js/
│       └── exam-engine.js  # NEW — EZ.exam module
└── pricing.html            # NEW — detailed pricing page
```

---

## 🗺️ How it works

```
index.html (landing)
  └── <a href="exams/cgl/"> → exams/cgl/index.html

exams/cgl/index.html
  ├── EZ.exam.init('cgl')  →  fetch /data/cgl-data.json (30 min cache)
  ├── Render tier tabs      →  EZ.exam.getTiers()
  ├── Render filter bar     →  year / shift / search
  └── Render mock cards     →  EZ.exam.renderCards(container, mocks, user)
                                ↓
                         EZ.exam.startUrl(mock)
                                ↓
                         full-test.html?id=...&exam=cgl
```

**Data source:** `/data/{exam}-data.json` — served from the same origin (same repo) in dev. In production, set `EZ.exam.config.dataBase` to a CDN or GitHub raw URL:

```js
EZ.exam.config.dataBase = 'https://cdn.example.com';
// or GitHub raw:
EZ.exam.config.dataBase = 'https://raw.githubusercontent.com/user/repo/main';
```

---

## 📋 Data file format

### Standard exam (cgl, chsl, cpo, mts, ntpc, steno)

```json
{
  "exam": "SSC CGL",
  "examCode": "cgl",
  "fullName": "...",
  "tiers": [
    {
      "id": "tier1",
      "label": "Tier I (Computer Based)",
      "description": "...",
      "duration": 60,
      "questions": 100,
      "maxScore": 200,
      "negativeMarking": 0.5,
      "sections": [
        { "id": "reasoning", "label": "Reasoning", "questions": 25, "icon": "brain" }
      ]
    }
  ],
  "years": [
    { "year": 2025, "shifts": 3, "mocks": 45, "premium": false }
  ],
  "totalMocks": 107,
  "isPremium": false,
  "lastUpdated": "2025-06-01",
  "tagline": "..."
}
```

- `shifts` in each year → generates that many mock cards per tier
- `premium: true` year → those mocks are gated behind Premium plan
- Tier with `questions: 0` (physical/skill tests) → skipped from listing

### Subject-wise (ssc-sub)

```json
{
  "exam": "SSC Subject-wise",
  "examCode": "ssc-sub",
  "subjects": [
    { "id": "ga-polity", "label": "Indian Polity", "tests": 12, "icon": "landmark", "color": "#4f46e5" }
  ],
  "totalMocks": 180,
  "totalTopics": 15
}
```

---

## 🎛️ EZ.exam API

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.exam.init(code)` | `Promise<ExamData>` | Load and cache exam data |
| `EZ.exam.getMocks()` | `Mock[]` | All mocks with current filters applied |
| `EZ.exam.getAllMocks()` | `Mock[]` | All mocks, no filters |
| `EZ.exam.getTiers()` | `Tier[]` | Tiers that have questions |
| `EZ.exam.getYears()` | `number[]` | Available years |
| `EZ.exam.getShifts()` | `number[]` | Available shifts |
| `EZ.exam.setFilter(key, val)` | — | Set year/tier/shift/search/premium |
| `EZ.exam.clearFilters()` | — | Reset all filters |
| `EZ.exam.canAccess(mock, user)` | `boolean` | Check Premium gate |
| `EZ.exam.startUrl(mock)` | `string` | Get test page URL |
| `EZ.exam.renderCards(container, mocks, user)` | — | Render mock card list |
| `EZ.exam.renderStats(container, mocks, user)` | — | Render stats bar |

---

## 🔐 Premium gating

Premium mocks are shown with a lock icon. Clicking them triggers `showPremiumModal()` which opens an upgrade prompt. Authenticated users who are Premium members see unlocked mocks.

Gate check: `EZ.exam.canAccess(mock, user)` returns `true` if:
- `mock.premium === false`, OR
- `user.is_premium === true`

---

## 🔗 Wiring new mock data

When you add real questions (Phase 4), the data file shape extends to include the `questions` array per mock. The `mock.id` (e.g. `cgl-2025-tier1-s1`) becomes the key for the Worker to look up questions:

```js
// Example mock ID → Worker lookup
const mockId = 'cgl-2025-tier1-s1';
const url = `/questions/${examCode}/${mockId}.json`;
```

---

## ⏭ What's next (Phase 4)

Phase 4 builds the **quiz interface** — `full-test.html` for Tier I mocks and `test-t2.html` for Tier II. The exam engine will be extended to:

1. Fetch the full question JSON for the selected mock
2. Render the timed quiz UI (question palette, section timer, mark-for-review)
3. Auto-save progress to localStorage every few seconds
4. Submit to Firebase RTDB on completion

---

## 🧪 Testing the exam listing

```bash
# from project root
python3 -m http.server 8000

# Open in browser:
# http://localhost:8000/exams/cgl/
# http://localhost:8000/exams/ssc-sub/
```

**What to check:**
- [ ] Tier tabs switch and filter the list correctly
- [ ] Year + Shift + Search filters apply and clear
- [ ] Premium mocks show lock icon; clicking shows upgrade modal
- [ ] Stats bar (total/free/premium) updates on filter change
- [ ] Sidebar shows correct section breakdown per tier
- [ ] "Start a mock" button navigates to `full-test.html`
- [ ] Page renders correctly in dark and light mode