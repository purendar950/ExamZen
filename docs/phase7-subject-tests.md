# Phase 7 — Subject-wise Tests

> Topic/subject-level practice tests with per-subject progress tracking, bilingual support, and the full quiz experience adapted for single-subject drills.

---

## 🧩 What was added

```
examzen/
├── test-subject.html           # Subject listing + test interface
├── data/questions/ssc-sub/
│   └── ga-polity.json          # Sample question data (1 subject)
├── assets/
│   ├── css/
│   │   └── subject.css         # Subject test styles
│   └── js/
│       └── subject.js          # EZ.subject module
```

---

## 🗺️ Page map

```
test-subject.html
  │
  ├─ INDEX MODE (no ?id= param)
  │   ├─ Hero banner
  │   ├─ Stats strip (topics, total tests, accuracy, attempts)
  │   ├─ Category filter (All / GA / Math / Reasoning / English)
  │   └─ Subject grid (cards → test-subject.html?id=...)
  │
  └─ TEST MODE (?id=subjectId&exam=ssc-sub)
      ├─ Sidebar
      │   ├─ Subject header (colored by subject)
      │   ├─ Progress bar (answered/total)
      │   ├─ Timer (countdown, warning/danger states)
      │   ├─ Question palette (numbered grid)
      │   ├─ Quick stats (answered / unanswered / flagged)
      │   └─ Submit button
      └─ Main content
          ├─ Top bar (back button, subject title, lang toggle)
          ├─ Question (text, options, nav, flag)
          ├─ Loading skeleton
          └─ Auth gate
```

---

## 🎛️ EZ.subject API

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.subject.load(examCode, subjectId)` | `SubjectData` | Load subject questions JSON |
| `EZ.subject.start()` | — | Boot UI: render question, start timer & auto-save |
| `EZ.subject.goTo(idx)` | — | Navigate to question index |
| `EZ.subject.toggleFlag()` | — | Toggle flag on current question |
| `EZ.subject.setLang(lang)` | — | Set language: `'en'` \| `'hi'` \| `'bilingual'` |
| `EZ.subject.showSubmit(fn)` | — | Show submit modal, call `fn(payload)` on confirm |
| `EZ.subject.getSubmission()` | `Payload` | Build scored submission payload |
| `EZ.subject.clear()` | — | Clear saved progress |
| `EZ.subject.getColor(subjectId)` | `string` | Get subject color hex |
| `EZ.subject.getSubjectProgress(id)` | `{attempted,bestScore,bestAccuracy}` | Read progress from localStorage |
| `EZ.subject.updateSubjectProgress(id, result)` | — | Write progress after submission |
| `EZ.subject.questionCount` | `number` | Total questions |
| `EZ.subject.currentIndex` | `number` | Current question index |
| `EZ.subject.answers` | `object` | Copy of current answers map |
| `EZ.subject.data` | `SubjectData` | Loaded subject data |

---

## 📁 Subject question JSON format

```json
{
  "examCode": "ssc-sub",
  "subjectId": "ga-polity",
  "mockId": "ga-polity-test-1",
  "label": "Indian Polity",
  "duration": 20,
  "questions": [
    {
      "id": "gp-q1",
      "text": "Question text in English",
      "textHi": "हिंदी में प्रश्न",
      "hasBilingual": true,
      "options": [
        { "key": "A", "text": "Option text EN", "hi": "HI" },
        ...
      ],
      "correctOption": "A",
      "marks": 2,
      "negativeMarks": 0.5
    }
  ]
}
```

Questions without `hasBilingual: true` show only English.

---

## 🎨 Subject color map

| Subject ID | Color |
|-----------|-------|
| `ga-polity` | #4f46e5 (indigo) |
| `ga-history` | #f97316 (orange) |
| `ga-geography` | #10b981 (emerald) |
| `ga-economics` | #f59e0b (amber) |
| `ga-science` | #0ea5e9 (sky) |
| `ga-current` | #ec4899 (pink) |
| `math-arithmetic` | #8b5cf6 (violet) |
| `math-advance` | #06b6d4 (cyan) |
| `reasoning-verbal` | #f43f5e (rose) |
| `reasoning-nonverb` | #14b8a6 (teal) |
| `english-vocab` | #a855f7 (purple) |
| `english-grammar` | #3b82f6 (blue) |
| `english-comprehension` | #f97316 (orange) |
| `english-error` | #ef4444 (red) |
| `english-para` | #22c55e (green) |

---

## 💾 localStorage keys

| Key | Shape | Purpose |
|-----|-------|---------|
| `ez_sub_{examCode}_{subjectId}` | `Progress` | In-progress test save (answers, timer, flagged, lang) |
| `ez_subject_progress` | `{ [subjectId]: { attempted, bestScore, bestAccuracy } }` | Per-subject progress tracking |

---

## ⏭ What's next (Phase 8)

Cross-device sync via Firebase + Supabase — so results persist across devices and sessions, theme persistence, and a complete deploy guide.

---

## 🧪 Testing

```bash
cd examzen
python3 -m http.server 8000
# http://localhost:8000/test-subject.html
# http://localhost:8000/test-subject.html?id=ga-polity&exam=ssc-sub
```

**Checklist:**
- [ ] Subject grid renders with correct colors and icons
- [ ] Clicking a subject card navigates to test mode
- [ ] Timer counts down correctly
- [ ] Timer turns amber at 5 min, red at 1 min
- [ ] Language toggle changes question/option text
- [ ] Palette buttons update (current / answered / marked)
- [ ] Flag button works
- [ ] Submit modal shows correct counts
- [ ] After submit → analysis.html?mockId=...&exam=ssc-sub
- [ ] Subject progress saves to localStorage
- [ ] "Your Progress" on index page updates after a test
- [ ] Category filter works
- [ ] Auth gate shows when user not logged in
- [ ] Dark mode looks correct
- [ ] Mobile layout — sidebar collapses to bottom bar