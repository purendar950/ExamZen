# Phase 5 — Test Submission + Analysis

> Submits quiz results to Firebase RTDB (with localStorage fallback), renders the full analysis page: score breakdown, section analysis, question review, and attempt history.

---

## 🧩 What was added

```
examzen/
├── analysis.html              # Post-test analysis page
├── assets/
│   ├── css/
│   │   └── analysis.css       # Analysis page styles
│   └── js/
│       ├── submit.js          # EZ.submit module
│       └── analysis.js        # EZ.analysis module
```

---

## 🗺️ Flow

```
full-test.html → submit
  ↓
EZ.quiz.showSubmit(onConfirm)
  ↓
payload = EZ.quiz.getSubmission()
  ↓
EZ.submit.save(payload)     →  localStorage (Firebase in Phase 8)
  ↓
sessionStorage.setItem('ez_last_result', JSON.stringify(payload))
  ↓
window.location = analysis.html?mockId=...&exam=...

analysis.html
  ↓
EZ.analysis.load(mockId, examCode)
  ↓
reads sessionStorage + localStorage
  ↓
EZ.analysis.renderScoreHero()       → animated score circle + stats
EZ.analysis.renderSectionBreakdown() → per-section bars + accuracy
EZ.analysis.renderQuestionReview()   → tabbed correct/wrong/skipped list
EZ.analysis.renderHistory()          → previous attempts
```

---

## 🎛️ EZ.submit API

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.submit.save(payload)` | `ResultEntry` | Save to RTDB (or localStorage fallback) |
| `EZ.submit.getResult(mockId)` | `ResultEntry\|null` | Get result for a specific mock |
| `EZ.submit.getHistory(examCode)` | `Result[]` | All attempts for an exam |
| `EZ.submit.getAllHistory()` | `Result[]` | All attempts across all exams |
| `EZ.submit.buildSectionBreakdown(payload, mockData)` | `Section[]` | Section-wise scoring |
| `EZ.submit.estimatePercentile(score, max, code)` | `{label, color, rank}` | Mock topper comparison |
| `EZ.submit.estimateCutoff(score, max, code)` | `{above, diff, cutoff}` | vs. expected cutoff |

---

## 🎛️ EZ.analysis API

| Method | Description |
|--------|-------------|
| `EZ.analysis.load(mockId, examCode)` | Load result + question data |
| `EZ.analysis.renderScoreHero(el, result, code)` | Animated score circle + percentile |
| `EZ.analysis.renderSectionBreakdown(el, result, code)` | Per-section bars |
| `EZ.analysis.renderQuestionReview(el, result, filter)` | Tabbed question list |
| `EZ.analysis.renderHistory(el, examCode)` | Previous attempts |

---

## 🔥 Firebase setup (Phase 8)

When Firebase is configured in `submit.js`, results are saved to:

```
Firebase RTDB
└── results/
    └── {userId}/
        └── {mockId}/
            ├── mockId, examCode, answers
            ├── score, correct, wrong, unanswered
            ├── timeTaken, lang, submittedAt (serverTimestamp)
```

Enable read rules so users can only read their own results:
```json
{
  "rules": {
    "results": {
      "$uid": {
        ".read": "$uid === auth.uid",
        ".write": "$uid === auth.uid"
      }
    }
  }
}
```

---

## 📊 Score calculation

Per question:
- `correct` → `+marks` (default 2)
- `wrong` → `−negativeMarks` (default 0.5)
- `unanswered` → `0`

Section score = `correct × marksPerQ − wrong × negPerQ` (floor at 0)

---

## ⏭ What's next (Phase 6)

Phase 6 builds the **dashboard** — post-login landing with:
- Lifetime stats (total mocks, avg score, streak)
- Recent attempt history
- Recommended next mocks based on weak sections
- Quick-start cards for each exam

---

## 🧪 Testing analysis

```bash
python3 -m http.server 8000

# After taking a mock, you'll land at:
# http://localhost:8000/analysis.html?mockId=cgl-2025-tier1-s1&exam=cgl
```

**Checklist:**
- [ ] Score circle animates and fills to correct percentage
- [ ] Correct/wrong/skipped counts match actual answers
- [ ] Section bars show correct fill %
- [ ] Color coding (green/amber/red) reflects accuracy
- [ ] Cutoff comparison shows above/below
- [ ] Percentile badge renders with correct color
- [ ] Question review tabs filter correctly
- [ ] "Correct" tab shows only correct Qs
- [ ] "Skipped" shows unanswered Qs
- [ ] Previous attempts appear in history
- [ ] Retake / More mocks / Back links work