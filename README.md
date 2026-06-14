# ExamZen

> Real exam mocks for SSC & RRB aspirants. Built as a static site that runs on GitHub Pages, Cloudflare Pages, or Supabase hosting — no backend server required.

---

## ✨ What this is

A complete mock test platform for Indian government exam aspirants (SSC CGL, CHSL, CPO, MTS, RRB NTPC, Steno, and subject-wise tests). The whole site is static HTML/CSS/JS — quiz data lives in serverless Cloudflare Workers, auth flows through Supabase, and user results persist in Firebase RTDB.

## 🏗 Architecture

```
┌─────────────────────────────────────────────┐
│        Cloudflare Pages (or GH Pages)        │
│            examzen.pages.dev           │
│      Static HTML/CSS/JS — no backend         │
└──────┬──────┬─────────────┬──────────────────┘
       │      │             │
       ▼      ▼             ▼
   ┌──────┐ ┌──────┐   ┌──────────┐
   │GitHub│ │Worker│   │ Supabase │
   │JSON  │ │Gate  │   │  + RTDB  │
   └──────┘ └──────┘   └──────────┘
   indices  questions  users+results
```

- **GitHub** — test indices (metadata) at `data/{exam}-data.json`
- **Gatekeeper Worker** — serves quiz questions, enforces paywall, validates JWT
- **Supabase** — auth + user profiles (via proxy Worker for CORS)
- **Firebase RTDB** — quiz results + cross-device sync

## 📁 Project structure

```
examzen/
├── index.html              # Landing page
├── login.html              # Auth (signin/signup/forgot modes)
├── signup.html             # Alias → login.html?signup=1
├── profile.html            # Account settings
├── dashboard.html          # Post-login home
├── pricing.html            # Pricing comparison
├── analysis.html           # Post-test analysis
├── full-test.html          # Tier I mock test interface
├── test-t2.html            # Tier II mock test interface
├── test-subject.html       # Subject-wise practice
├── data/
│   ├── cgl-data.json       # CGL exam metadata + mock index
│   ├── chsl-data.json
│   ├── cpo-data.json
│   ├── mts-data.json
│   ├── ntpc-data.json
│   ├── steno-data.json
│   ├── ssc-sub-data.json
│   └── questions/          # Full question data per mock
├── exams/                  # Listing pages per exam
├── assets/
│   ├── css/
│   │   ├── style.css       # Design system + base styles
│   │   ├── auth.css        # Auth pages
│   │   ├── exam.css        # Exam listing
│   │   ├── quiz.css        # Quiz interface
│   │   ├── analysis.css    # Analysis page
│   │   ├── dashboard.css   # Dashboard
│   │   └── subject.css     # Subject tests
│   └── js/
│       ├── main.js         # Theme, mobile nav, auth-aware nav
│       ├── auth.js         # EZ.auth — Supabase via Worker proxy
│       ├── exam-engine.js  # EZ.exam — listing, filter, gating
│       ├── quiz.js         # EZ.quiz — timer, palette, bilingual
│       ├── submit.js       # EZ.submit — Firebase RTDB + local fallback
│       ├── sync.js         # EZ.sync — cross-device sync
│       ├── analysis.js     # EZ.analysis — score breakdown
│       ├── dashboard.js    # EZ.dashboard — stats, streak, heatmap
│       └── subject.js      # EZ.subject — subject test engine
└── worker/
    ├── supabase-proxy.js   # Cloudflare Worker for auth proxy
    ├── wrangler.toml       # Worker config
    └── schema.sql          # Supabase profiles table + RLS
```

## 🚀 Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | Landing page + design system | ✅ Done |
| 2 | Auth system (login/signup + Supabase) | ✅ Done |
| 3 | Exam listing engine | ✅ Done |
| 4 | Quiz interface (full-test, test-t2) | ✅ Done |
| 5 | Test submission + Analysis | ✅ Done |
| 6 | Dashboard | ✅ Done |
| 7 | Subject-wise tests | ✅ Done |
| 8 | Cross-device sync + deploy guide | ✅ Done |

---

## 🎯 Phase 1 — Landing Page + Design System

> `index.html` — landing page with hero, exam cards, features, how-it-works, pricing, FAQ.

**Design system highlights:**
- Indigo + Saffron brand palette (Indian exam context)
- **Inter** for body, **Space Grotesk** for headings
- Dark mode by default (8pm–6am local time), light mode otherwise
- 8px grid spacing, pure CSS custom properties — no Tailwind
- Zero build step — pure HTML/CSS/JS

---

## 🎯 Phase 2 — Auth System

> Supabase auth proxied through a Cloudflare Worker — no Supabase tokens ever touch the browser.

- `login.html` — single page, `?signup=1` / `?forgot=1` / `?next=/x.html` modes
- `assets/js/auth.js` — `EZ.auth` module
- `worker/supabase-proxy.js` — HMAC-signed ticket auth, rate limit, CORS

Full setup: [`docs/phase2-auth.md`](docs/phase2-auth.md)

---

## 🎯 Phase 3 — Exam Listing Engine

> Browse 250+ previous-year mocks filtered by exam, year, tier, and shift.

- `data/{exam}-data.json` — static metadata + mock index
- `exams/{exam}/index.html` — listing page per exam
- `assets/js/exam-engine.js` — `EZ.exam` module
- `pricing.html` — detailed pricing comparison

Full API: [`docs/phase3-exam-listing.md`](docs/phase3-exam-listing.md)

---

## 🎯 Phase 4 — Quiz Interface

> Real exam layout — timed, bilingual, palette, mark-for-review, auto-save, submit confirmation.

- `full-test.html` — Tier I mock test
- `test-t2.html` — Tier II mock test
- `assets/js/quiz.js` — `EZ.quiz` engine
- `assets/css/quiz.css` — quiz interface styles
- `data/questions/cgl/cgl-2025-tier1-s1.json` — sample question data

Full API: [`docs/phase4-quiz-interface.md`](docs/phase4-quiz-interface.md)

---

## 🎯 Phase 5 — Submission + Analysis

> Submit results to Firebase RTDB (with localStorage fallback) and render the analysis page.

- `analysis.html` — animated score circle, section breakdown, question review, history
- `assets/js/submit.js` — `EZ.submit` module
- `assets/js/analysis.js` — `EZ.analysis` engine

Full API: [`docs/phase5-submission-analysis.md`](docs/phase5-submission-analysis.md)

---

## 🎯 Phase 6 — Dashboard

> Post-login landing with lifetime stats, weak-section detection, streak, heatmap, and recommendations.

- `dashboard.html` — rewritten as the user's home base
- `assets/js/dashboard.js` — `EZ.dashboard` module
- `assets/css/dashboard.css` — dashboard styles

Full API: [`docs/phase6-dashboard.md`](docs/phase6-dashboard.md)

---

## 🎯 Phase 7 — Subject-wise Tests

> Topic-level practice with per-subject progress tracking and bilingual support.

- `test-subject.html` — index mode (subject grid) + test mode
- `assets/js/subject.js` — `EZ.subject` module
- `assets/css/subject.css` — 15-color subject palette

Full API: [`docs/phase7-subject-tests.md`](docs/phase7-subject-tests.md)

---

## 🎯 Phase 8 — Cross-Device Sync + Deploy Guide

> Firebase RTDB integration + bidirectional sync across devices.

- `assets/js/submit.js` — Phase 8 rewrite: full Firebase RTDB integration
- `assets/js/sync.js` — `EZ.sync` engine: 5-min periodic sync, auth lifecycle hooks, newest-wins merge
- Firebase RTDB stores results under `/results/{uid}/{mockId}` and sync state under `/sync/{uid}`

Full setup + testing: [`docs/phase8-sync.md`](docs/phase8-sync.md)

**Complete deployment guide:** [`DEPLOY.md`](DEPLOY.md) — GitHub Pages, Cloudflare Pages, Firebase Hosting, Supabase, Vercel, Netlify, and all service integrations.

---

## 🛠 Development

No build step. Open directly or serve locally:

```bash
# Python
python3 -m http.server 8000

# Node
npx serve .
```

Open `http://localhost:8000`

---

## 📦 Deployment

Quick reference — full guide at [`DEPLOY.md`](DEPLOY.md):

| Platform | Command | URL |
|----------|---------|-----|
| GitHub Pages | Push to `main`, enable Pages | `https://{user}.github.io/{repo}/` |
| Cloudflare Pages | Connect GitHub repo | `https://{project}.pages.dev` |
| Firebase Hosting | `firebase init && firebase deploy` | `https://project.web.app` |
| Netlify | Drag folder to netlify.com/drop | `https://random-name.netlify.app` |
| Vercel | `vercel` | `https://project.vercel.app` |

---

## 📄 License

MIT