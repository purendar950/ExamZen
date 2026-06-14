# ExamZen — Deployment Guide

> Complete step-by-step guide for deploying ExamZen to production. Everything is optional — pick the stack that fits your needs.

---

## 🗺️ Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│              Static Hosting (choose one)             │
│   GitHub Pages / Cloudflare Pages / Firebase Hosting │
│              Netlify / Vercel / Supabase             │
│           (serves HTML/CSS/JS from /docs)            │
└──────────────────┬──────────────────────────────────┘
                   │
      ┌────────────┼────────────┐
      ▼            ▼            ▼
┌──────────┐  ┌──────────┐  ┌──────────────┐
│  GitHub  │  │ Worker   │  │  Supabase    │
│ JSON data│  │ (Gate-   │  │  (Auth +     │
│ (mock    │  │ keeper)  │  │   Profiles)  │
│ indices) │  │          │  │              │
└──────────┘  └──────────┘  └──────────────┘
                   │                  │
                   ▼                  ▼
              ┌─────────────────────────┐
              │      Firebase RTDB      │
              │   (Results + Sync)      │
              └─────────────────────────┘
```

**Minimum viable:** just GitHub Pages + localStorage. No backend required for Phase 1–7.

**Full stack:** all three services for cross-device sync, real auth, and premium paywall.

---

## 🚀 Option A — GitHub Pages (Free, 5 min)

### 1. Create a repo

```bash
git init
git add .
git commit -m "Initial commit"
gh repo create examzen --public --push
```

### 2. Enable Pages

1. Go to **Settings → Pages**
2. Source: **Deploy from a branch** → `main` / `(root)`
3. Save

### 3. Wait ~2 min

Your site will be live at `https://{username}.github.io/examzen/`

> **Note:** If your repo is named `{username}.github.io`, it deploys to the root instead.

### Custom domain (optional)

1. Settings → Pages → Custom domain → enter your domain
2. Add a CNAME record in your DNS provider pointing to `{username}.github.io`
3. Enable **Enforce HTTPS**

### ⚠️ CORS note for GitHub Pages

If your `EZ.exam.config.dataBase` points to a cross-origin URL (e.g. raw GitHub or a CDN), browsers may block it with CORS. Fix: serve data files from the same origin (put them in `data/` in the repo), or use a CORS-enabled data URL.

---

## 🚀 Option B — Cloudflare Pages (Free, Global CDN, 5 min)

### 1. Push to GitHub

Cloudflare Pages connects directly to a GitHub repo.

### 2. Create a Cloudflare Pages project

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**
2. Select your repo
3. Build settings:
   - **Build command:** *(leave blank)*
   - **Build output directory:** `/`
4. **Environment variables** (optional):
   ```
   NODE_ENV = production
   ```
5. Deploy

### 3. Done

Your site is live at `https://{project}.pages.dev` — globally cached, fast worldwide.

### Custom domain

Pages → Custom domains → Add → enter your domain → Cloudflare will provision SSL automatically.

### Advantages over GitHub Pages

- ✅ Global CDN, faster for India-based users
- ✅ Automatic HTTP/2, Brotli compression
- ✅ Free SSL, always HTTPS
- ✅ Preview deployments for every PR

---

## 🚀 Option C — Firebase Hosting (Free tier: 10 GB/mo, 360 MB/day)

### 1. Install Firebase CLI

```bash
npm install -g firebase-tools
firebase login
```

### 2. Init

```bash
cd examzen
firebase init hosting
# ? What do you want to use as your public directory? → .
# ? Configure as single-page app? → No
# ? Set up automatic builds and deploys? → No
```

This creates `firebase.json` and `.firebaserc`.

### 3. Deploy

```bash
firebase deploy --only hosting
# → https://your-project.web.app
```

### Connect custom domain

Firebase Console → Hosting → Add custom domain.

---

## 🚀 Option D — Netlify (Free, drag-and-drop, 2 min)

### Drag-and-drop deploy

1. [app.netlify.com/drop](https://app.netlify.com/drop)
2. Drag the `examzen/` folder onto the page
3. Done — gives you `random-name.netlify.app`

### Git-connected deploy

1. Push to GitHub
2. [app.netlify.com](https://app.netlify.com) → **Add new site** → Import from Git
3. Select repo → Build settings: none → Deploy

---

## 🚀 Option E — Vercel (Free, edge network)

```bash
npm install -g vercel
cd examzen
vercel
# Follow prompts — no build command needed
# → https://your-project.vercel.app
```

Or connect your GitHub repo in the Vercel dashboard.

---

## 🔐 Supabase Auth — Cloudflare Worker Setup

### 1. Create a Supabase project

1. [supabase.com](https://supabase.com) → **New project**
2. Copy from **Settings → API**:
   - `URL` → `SUPABASE_URL`
   - `anon public` → `SUPABASE_ANON_KEY`
   - `service_role` → `SUPABASE_SERVICE_KEY`

### 2. Run the schema

In **SQL Editor**, paste and run `worker/schema.sql`. This creates the `profiles` table with RLS.

### 3. Deploy the Worker

```bash
cd worker
npm install -g wrangler
wrangler login

# Set secrets
wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
wrangler secret put SUPABASE_SERVICE_KEY
wrangler secret put VAULT_SECRET      # any 32+ char random string

# Deploy
wrangler deploy
# Output: https://examzen-auth.<subdomain>.workers.dev
```

### 4. Update auth.js

```js
// assets/js/auth.js
const CONFIG = {
  workerUrl: 'https://examzen-auth.<your-subdomain>.workers.dev',
  // ...
};
```

### 5. Update ALLOWED_ORIGIN

In `worker/supabase-proxy.js`, set `ALLOWED_ORIGIN` to your deployed domain:

```js
const ALLOWED_ORIGIN = 'https://examzen.pages.dev';
```

For local dev, add `http://localhost:8000` too.

---

## 🔥 Firebase RTDB — Full Setup

### 1. Create project at [console.firebase.google.com](https://console.firebase.google.com)

### 2. Register a Web app

Project Settings → Your apps → Add app → Web (`</>`)

Copy the `firebaseConfig` object.

### 3. Enable Realtime Database

Build → Realtime Database → Create Database → Test mode → region (e.g. `asia-east1`)

### 4. Set security rules

```json
{
  "rules": {
    "results": {
      "$uid": {
        ".read": "$uid === auth.uid",
        ".write": "$uid === auth.uid"
      }
    },
    "sync": {
      "$uid": {
        ".read": "$uid === auth.uid",
        ".write": "$uid === auth.uid"
      }
    }
  }
}
```

### 5. Wire into submit.js

```js
// assets/js/submit.js
const CONFIG = {
  firebaseConfig: {
    apiKey:            '...',
    authDomain:        '...',
    databaseURL:       '...',
    projectId:         '...',
    storageBucket:     '...',
    messagingSenderId: '...',
    appId:             '...',
  },
  useFirebase: true,
};
```

### 6. Add sync.js to pages

Add before `</body>` on: `dashboard.html`, `analysis.html`, `full-test.html`, `test-t2.html`, `test-subject.html`, `profile.html`.

---

## 🌐 Putting It All Together — Recommended Production Setup

### Free tier (no monthly cost)

| Service | Purpose | Cost |
|---------|---------|------|
| Cloudflare Pages | Hosting + CDN | Free |
| Supabase | Auth + profiles | Free (500 MB DB, 50k monthly users) |
| Firebase RTDB | Results + sync | Free (1 GB stored, 10 GB/mo reads) |
| GitHub | Data files (JSON) | Free |

**Total: $0/month** for up to ~50k monthly active users.

### Paid upgrade path

| Service | Upgrade to | Why |
|---------|-----------|-----|
| Cloudflare Pages | Pro ($20/mo) | Password protection, analytics, better CDN |
| Supabase | Pro ($25/mo) | More DB storage, auth analytics |
| Firebase RTDB | Blaze (pay-as-you-go) | Unlimited usage |

---

## 📁 Directory Structure for Deployment

Your deployed directory should look exactly like this — no build step, no compilation:

```
examzen/
├── index.html
├── login.html
├── signup.html
├── profile.html
├── dashboard.html
├── pricing.html
├── analysis.html
├── full-test.html
├── test-t2.html
├── test-subject.html
├── data/
│   ├── cgl-data.json
│   ├── chsl-data.json
│   └── questions/
│       └── cgl/
│           └── cgl-2025-tier1-s1.json
├── exams/
│   └── cgl/index.html
├── assets/
│   ├── css/
│   │   ├── style.css
│   │   ├── auth.css
│   │   └── ...
│   ├── js/
│   │   ├── main.js
│   │   ├── auth.js
│   │   ├── submit.js
│   │   ├── sync.js        ← Phase 8
│   │   └── ...
│   └── icons/
│       └── favicon.svg
└── worker/
    ├── supabase-proxy.js  ← deploy to Cloudflare separately
    └── wrangler.toml
```

> The `worker/` folder is deployed separately via `wrangler deploy`. It does **not** need to be in your static host.

---

## 🔧 Environment / Config Checklist Before Launch

- [ ] `assets/js/auth.js` → `workerUrl` set to your deployed Worker URL
- [ ] `worker/supabase-proxy.js` → `ALLOWED_ORIGIN` set to your live domain
- [ ] `assets/js/submit.js` → `firebaseConfig` filled in + `useFirebase: true`
- [ ] `assets/js/sync.js` added to all pages that need cross-device sync
- [ ] `worker/schema.sql` run in Supabase SQL Editor
- [ ] Firebase RTDB rules set (not in test mode)
- [ ] All external CDN resources use HTTPS

---

## 📈 Post-Launch Checklist

- [ ] Test sign up → sign in → take a mock → view analysis
- [ ] Test on mobile (iOS Safari, Android Chrome)
- [ ] Test dark mode toggle persists across pages
- [ ] Test cross-device: mock on laptop → appears on desktop dashboard
- [ ] Check Lighthouse score (aim for 90+ Performance, 100 Accessibility)
- [ ] Set up a custom domain
- [ ] Add `<meta name="description">` and Open Graph tags to `index.html`
- [ ] Add a `sitemap.xml` for SEO
- [ ] Set up analytics (Cloudflare Analytics is free, or Cloudflare Radar)

---

## 🆘 Common Deploy Problems

### "404 on assets after deploy"

Your host is likely configured to look in a subdirectory. Make sure the **root directory** is set to `/` (not `/build` or `/dist`).

### "Fonts don't load"

Cloudflare Pages and Firebase Hosting both respect `Cache-Control` headers. Make sure Google Fonts CSS is loaded over HTTPS.

### "Worker 404 — route not found"

Check `worker/supabase-proxy.js` — routes are defined as `pathname === '/auth/signup'`. Make sure you're calling the exact path.

### "Firebase CORS errors"

Firebase RTDB JavaScript SDK handles CORS automatically. If you're getting CORS errors, you're likely using `fetch` directly against the REST API — don't do that; use the SDK instead (it's already in `submit.js`).

### "GitHub Pages shows blank page"

Check your browser console. Usually means a JS error preventing execution. Common cause: a script tag with a wrong path like `src="assets/js/..."` instead of `/assets/js/...`. Always use absolute paths from root.

### "Changes not showing after deploy"

- GitHub Pages: wait 2–5 min for cache invalidation
- Cloudflare Pages: purge cache from dashboard → Overview → Quick Edit → Purge Everything
- Netlify: use `netlify deploy --prod` to force a new deploy
- Vercel: redeploy from dashboard or `vercel --prod`