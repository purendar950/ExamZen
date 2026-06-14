# Phase 4 — Quiz Interface

> The full mock test experience — real exam layout, section timer, question palette, bilingual mode, mark-for-review, auto-save, and submit confirmation.

---

## 🧩 What was added

```
examzen/
├── full-test.html              # Tier I mock interface
├── test-t2.html                # Tier II mock interface (multi-section)
├── data/
│   └── questions/
│       └── cgl/
│           └── cgl-2025-tier1-s1.json   # Sample question data
├── assets/
│   ├── css/
│   │   └── quiz.css            # Quiz interface styles
│   └── js/
│       └── quiz.js             # EZ.quiz engine
```

---

## 🗺️ Architecture

```
exams/cgl/index.html
  └── full-test.html?id=cgl-2025-tier1-s1&exam=cgl
        ↓
  EZ.quiz.load('cgl', 'cgl-2025-tier1-s1')
        ↓
  fetch /data/questions/cgl/cgl-2025-tier1-s1.json
        ↓
  EZ.quiz.start()  →  render UI, start timer, start auto-save
        ↓
  User interacts  →  EZ.quiz.selectAnswer / toggleFlag / setLang / goTo
        ↓
  Submit  →  buildSubmissionPayload()  →  sessionStorage  →  analysis.html
```

---

## 🎛️ EZ.quiz API

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.quiz.load(exam, mockId)` | `Promise<MockData>` | Fetch mock JSON, restore saved progress |
| `EZ.quiz.start()` | — | Render UI, start timer & auto-save |
| `EZ.quiz.goTo(index)` | — | Navigate to question index |
| `EZ.quiz.reRender()` | — | Re-render current question (after lang change) |
| `EZ.quiz.setLang('en'\|'hi'\|'bilingual')` | — | Switch language, re-renders |
| `EZ.quiz.toggleFlag()` | — | Toggle flag on current question |
| `EZ.quiz.getFirstInSection(secId)` | `number` | First question index in section |
| `EZ.quiz.refreshSidebar()` | — | Re-render palette + stats + sections |
| `EZ.quiz.showSubmit(onConfirm, onCancel)` | — | Show submit confirmation modal |
| `EZ.quiz.getSubmission()` | `SubmissionPayload` | Build and return submission data |
| `EZ.quiz.clear()` | — | Clear saved progress from localStorage |
| `EZ.quiz.questionCount` | `number` | Total questions |
| `EZ.quiz.currentIndex` | `number` | Current question index |
| `EZ.quiz.answers` | `object` | `{ qId: optionKey }` map |

---

## ⏱ Timer behavior

- Starts from `mockData.duration * 60` seconds
- At **5 min remaining**: turns amber (`warning` class)
- At **1 min remaining**: turns red, pulses (`danger` class)
- At **0**: triggers `showSubmit()` modal automatically (auto-submit)
- Progress bar shrinks proportionally

---

## 💾 Auto-save

Progress is saved to `localStorage` every **5 seconds** and on every user action:

```js
key: 'ez_quiz_{examCode}_{mockId}'
value: { answers, flagged, currentQIndex, timeRemaining, lang, savedAt }
```

- Tab close + reopen → progress restored (except time — it continues from saved value)
- Submit clears the saved progress
- Timer resumes from saved value

---

## 🌐 Bilingual mode

`lang` state: `'en'` | `'hi'` | `'bilingual'`

Questions with `hasBilingual: true` show:
- `EN` mode → English text only
- `हिं` mode → Hindi text only
- `EN+हिं` mode → both, stacked vertically

Options follow the same pattern via `opt.hi`.

---

## 📋 Question JSON format

```json
{
  "mockId": "cgl-2025-tier1-s1",
  "examCode": "cgl",
  "examName": "SSC CGL",
  "mockTitle": "Tier I · 18 Sep 2025 · Shift 1",
  "duration": 60,
  "sections": [
    {
      "id": "reasoning",
      "label": "General Intelligence & Reasoning",
      "duration": 60,
      "questions": [
        {
          "id": "q1",
          "sectionId": "reasoning",
          "sectionLabel": "General Intelligence & Reasoning",
          "text": "If A : B = 3 : 4...",
          "textHi": "यदि A : B = 3 : 4...",
          "hasBilingual": true,
          "marks": 2,
          "negativeMarks": 0.5,
          "options": [
            { "key": "A", "text": "15 : 28" },
            { "key": "B", "text": "15 : 24", "correct": true },
            { "key": "C", "text": "12 : 35" },
            { "key": "D", "text": "20 : 21" }
          ],
          "correctOption": "B"
        }
      ]
    }
  ]
}
```

---

## 🔗 Wiring to exam-engine

`EZ.exam.startUrl(mock)` returns `full-test.html?id={mockId}&exam={examCode}` for Tier I, `test-t2.html?...` for Tier II.

---

## ⏭ What's next (Phase 5)

Phase 5 wires the **submit → Firebase RTDB** pipeline:

1. `submit.js` — submits `EZ.quiz.getSubmission()` payload to Firebase
2. User results stored in RTDB under `/results/{userId}/{mockId}`
3. Attempt history page (My Attempts) pulling from RTDB
4. `analysis.html` — reads result from `sessionStorage` + RTDB, renders score breakdown, section analysis, and topper comparison

---

## 🧪 Testing the quiz

```bash
python3 -m http.server 8000

# Open:
# http://localhost:8000/full-test.html?id=cgl-2025-tier1-s1&exam=cgl
```

**What to check:**
- [ ] Questions load and display correctly
- [ ] Timer counts down, changes color at 5min/1min
- [ ] Clicking an option selects it (highlighted)
- [ ] Previous / Next / palette navigation works
- [ ] Flag button toggles and updates palette
- [ ] Language switch re-renders question + options
- [ ] Submit modal shows correct stats
- [ ] On confirm: redirects to analysis.html with result
- [ ] Refresh preserves answers and current position
- [ ] Dark/light mode looks correct throughout