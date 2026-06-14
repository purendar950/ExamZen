# Phase 6 — Dashboard

This bundle contains **Phase 6** only. Apply it on top of the Phase 1–5 site.

## Files

| File | Goes to |
|------|---------|
| `dashboard.html` | `examzen/dashboard.html` (replaces existing) |
| `dashboard.css`  | `examzen/assets/css/dashboard.css` |
| `dashboard.js`   | `examzen/assets/js/dashboard.js` |
| `phase6-dashboard.md` | `examzen/docs/phase6-dashboard.md` |
| `README.md` | `examzen/README.md` (replaces existing) |

## What it adds

- **Dashboard page** (rewritten) — post-login landing with lifetime stats, recent attempts, weak-section detection, recommended mocks, and performance trend.
- **`EZ.dashboard` module** — exposes `refresh`, `computeLifetime`, `computeWeakSections`, `pickRecommendations`, `buildTrend`, `buildHeatmap`, `getTargets`, `setTargets`, `getGoal`, `setGoal`.
- **`assets/css/dashboard.css`** — dashboard-specific styles (hero gradient, lifetime tiles, streak widget, heatmap, SVG trend chart, weak sections, recommendation cards, attempt cards).
- **Phase 6 docs** — full API reference + test seed snippet.

## What it depends on

- Phase 2 (`EZ.auth` for user info)
- Phase 3 (`EZ.exam` for cached exam data, used as fallback for section breakdown)
- Phase 5 (`EZ.submit.getAllHistory()` for the result feed)
- Result payloads ideally include `sections` (from `submit.buildSectionBreakdown`) for full weak-section accuracy. Without them, the dashboard falls back gracefully and shows "Take a few mocks to unlock section-level insights."

## Test it

```bash
cd examzen
python3 -m http.server 8000
# open http://localhost:8000/dashboard.html
```

Sign in first (or seed localStorage as described in `phase6-dashboard.md`).
