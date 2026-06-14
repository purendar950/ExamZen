# ExamZen — Zero-to-Live Setup Guide

> You start with **nothing** — no Cloudflare, no Supabase, no Firebase accounts, no domain.
> You end with a working `https://your-site.pages.dev` that students can hit, take mocks on, and (optionally) sign up to track results across devices.
>
> **Total time: ~45 minutes.** All services are on free tiers. No credit card needed.

---

## 📋 Overview — what you actually need

| Service | What it does | Free tier | Need it? |
|---------|--------------|-----------|----------|
| **GitHub** | Holds your code | Unlimited public repos | **YES** |
| **Cloudflare Pages** | Hosts the static site (HTML/CSS/JS) | 500 builds/mo, unlimited bandwidth | **YES** |
| **Cloudflare Worker** | Auth proxy between browser and Supabase | 100k requests/day | Optional (for sign-up) |
| **Supabase** | Auth + user profiles database | 50k monthly users, 500MB DB | Optional (for sign-up) |
| **Firebase RTDB** | Cross-device result sync | 1GB stored, 10GB/mo reads | Optional (for sync) |
| **Custom domain** | `examzen.com` instead of `*.pages.dev` | ~$10/yr | Optional |

> **The site works with just GitHub + Cloudflare Pages.** Auth and sync are layered on top. You can launch today and add auth/sync later.

---

## 🎯 The plan

```
Step 1: Push code to GitHub                  (5 min)
Step 2: Deploy static site to Cloudflare     (5 min)  ← site is live!
Step 3: (optional) Set up Supabase           (5 min)
Step 4: (optional) Deploy Cloudflare Worker  (10 min)  ← auth works!
Step 5: (optional) Set up Firebase RTDB      (5 min)   ← cross-device sync!
Step 6: Fill in /assets/js/config.js        (2 min)
Step 7: Smoke test                           (5 min)
```

---

## Step 1 — Push code to GitHub (5 min)

You need a GitHub account. If you don't have one, sign up at [github.com](https://github.com).

### 1.1. Create the repo on github.com

1. Go to https://github.com/new
2. **Repository name:** `examzen`
3. **Public** (so Cloudflare Pages can pull it free)
4. **Don't** check "Add README", "Add .gitignore", "Add license" — we're pushing our own
5. Click **Create repository**

### 1.2. Push your local code

Open a terminal in the `examzen/` folder (the one that contains `index.html`):

```bash
cd path/to/examzen
git init
git add .
git commit -m "Initial ExamZen deploy"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/examzen.git
git push -u origin main
```

> Replace `YOUR_USERNAME` with your actual GitHub username.
> GitHub will ask you to log in — easiest is the [GitHub CLI](https://cli.github.com/) (`gh auth login`) or a [Personal Access Token](https://github.com/settings/tokens).

Verify by visiting `https://github.com/YOUR_USERNAME/examzen` — you should see all the files.

---

## Step 2 — Deploy to Cloudflare Pages (5 min)

> Your site goes live at `https://examzen.pages.dev` (or similar). It's free, global CDN, and HTTPS automatic.

### 2.1. Sign up for Cloudflare

1. Go to https://dash.cloudflare.com/sign-up
2. Sign up with email + password
3. Verify your email

### 2.2. Create the Pages project

1. From the Cloudflare dashboard, click **Workers & Pages** in the left sidebar
2. Click **Create application**
3. Click **Pages** tab
4. Click **Connect to Git**
5. Click **Connect GitHub** and authorize Cloudflare
6. Pick the `examzen` repo
7. Click **Begin setup**

### 2.3. Configure the build

- **Project name:** `examzen` (or whatever you want — becomes your subdomain)
- **Production branch:** `main`
- **Build command:** *(leave empty)*
- **Build output directory:** `/`
- Click **Save and Deploy**

### 2.4. Wait ~2 minutes for first deploy

You'll see build logs scrolling. When done, Cloudflare gives you a URL like:

```
https://examzen.pages.dev          (or examzen-xxx.pages.dev)
```

> **SAVE THIS URL.** You'll paste it into `config.js` in step 6.

### 2.5. Verify it works

Open the URL in your browser. You should see the ExamZen landing page. Click around:
- ✅ Landing page loads
- ✅ Dark/light theme toggle works
- ✅ Click "Browse Exams" → exam listings appear
- ✅ Click an exam card → see mock tests listed
- ❌ Sign up / Sign in button will show a friendly error (expected — auth not set up yet)
- ✅ Try taking a mock test → questions load, you can answer, submit, see analysis
  - Result is saved to **localStorage** only (won't sync between devices — fixed in step 5)

**You now have a working site.** Stop here if you want, or continue for auth + sync.

---

## Step 3 — Set up Supabase (5 min, for sign-up)

> Skip this step if you don't want user sign-up. The site works without it (results stay local).

### 3.1. Create a Supabase project

1. Go to https://supabase.com and click **Start your project**
2. Sign up with GitHub (easiest) or email
3. Click **New project**
4. **Name:** `examzen`
5. **Database password:** invent a strong one — **SAVE IT** (you'll need it once)
6. **Region:** pick the closest to your users
   - For India users: **Mumbai (ap-south-1)**
7. Click **Create new project** — wait ~2 min for provisioning

### 3.2. Run the schema

1. In your Supabase project, click **SQL Editor** in the left sidebar
2. Click **New query**
3. Open the file `worker/schema.sql` from your project in a text editor
4. **Copy the entire contents**, paste into the SQL editor
5. Click **Run** (or press Ctrl+Enter)

You should see "Success. No rows returned" — this created the `profiles` table.

### 3.3. Grab your API keys

1. Click **Settings** (gear icon) → **API** in the left sidebar
2. You'll see three values. **Copy them to a scratchpad** (you'll paste into `config.js`):
   - **Project URL** — looks like `https://abcdefghij.supabase.co`
   - **anon public** key — long JWT starting with `eyJ...`
   - **service_role** key — different long JWT, marked "secret"

> ⚠️ **The service_role key bypasses all security. Never paste it into a frontend file. It only goes into the Worker (next step).**

---

## Step 4 — Deploy the Cloudflare Worker (10 min)

> The Worker is a tiny serverless function that sits between the browser and Supabase. It signs short-lived "tickets" so the Supabase service-role key never reaches the browser.

### 4.1. Install Wrangler (Cloudflare's CLI)

```bash
npm install -g wrangler
```

> If you don't have Node.js, install it first: https://nodejs.org (LTS version). `npm` comes with it.

### 4.2. Log in to Wrangler

```bash
wrangler login
```

This opens a browser tab. Log in to your Cloudflare account, click **Allow**.

### 4.3. Deploy the Worker

```bash
cd worker          # the worker/ folder inside your examzen project
wrangler deploy
```

First time, it'll ask for a project name. Type `examzen-auth` and press Enter.

After ~30 seconds, you'll see:

```
Published examzen-auth (x.xx sec)
  https://examzen-auth.YOUR-CF-SUBDOMAIN.workers.dev
```

> **SAVE THIS URL.** It's your `workerUrl` for `config.js`.

### 4.4. Set the secrets

The Worker needs your Supabase keys. Set them as secrets (they're encrypted, never stored in code):

```bash
# You'll be prompted to paste a value for each. Press Enter after each paste.

wrangler secret put SUPABASE_URL
# paste: https://abcdefghij.supabase.co

wrangler secret put SUPABASE_ANON_KEY
# paste: your anon public key

wrangler secret put SUPABASE_SERVICE_KEY
# paste: your service_role key

wrangler secret put VAULT_SECRET
# paste: any random 32+ char string
# Generate one with: openssl rand -hex 32
```

> Each command prompts for the value, you paste it, press Enter, nothing is echoed back. That's the secure way.

### 4.5. Lock down CORS (security)

By default, the worker allows all origins (`*`). That's fine for development. For production, restrict it to your Pages domain:

```bash
wrangler secret put ALLOWED_ORIGIN
# paste: https://examzen.pages.dev
# (use your actual URL, no trailing slash)
```

If you want to allow both prod and a future custom domain:

```
https://examzen.pages.dev,https://examzen.com,https://www.examzen.com
```

### 4.6. Test the Worker

```bash
curl https://examzen-auth.YOUR-CF-SUBDOMAIN.workers.dev/health
```

Should return:

```json
{"ok":true,"service":"ez-auth","ts":1234567890}
```

✅ Worker is live.

---

## Step 5 — Set up Firebase RTDB (5 min, for cross-device sync)

> Skip if you only want single-device results. Without Firebase, results save to localStorage only.

### 5.1. Create a Firebase project

1. Go to https://console.firebase.google.com
2. Click **Add project** → name it `examzen` → Continue
3. Disable Google Analytics (you can add later) → Create project

### 5.2. Register a Web app

1. From the project overview, click the **Web** icon (`</>`)
2. Nickname: `examzen-web`
3. **Don't** check "Also set up Firebase Hosting" (Cloudflare Pages is doing that)
4. Click **Register app**
5. You'll see a `firebaseConfig` object. **Copy it to your scratchpad:**

```js
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "examzen-xxxxx.firebaseapp.com",
  databaseURL: "https://examzen-xxxxx-default-rtdb.firebaseio.com",  // <-- note this URL
  projectId: "examzen-xxxxx",
  storageBucket: "examzen-xxxxx.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef"
};
```

### 5.3. Enable Realtime Database

1. Left sidebar → **Build** → **Realtime Database**
2. Click **Create Database**
3. Location: pick closest to users (`asia-southeast1` for India)
4. Security rules: choose **Start in test mode** (we'll change in 5.4)
5. Click **Enable**

### 5.4. Set secure rules

1. Click the **Rules** tab
2. Replace everything with:

```json
{
  "rules": {
    "results": {
      "$uid": {
        ".read":  "$uid === auth.uid",
        ".write": "$uid === auth.uid"
      }
    },
    "sync": {
      "$uid": {
        ".read":  "$uid === auth.uid",
        ".write": "$uid === auth.uid"
      }
    }
  }
}
```

3. Click **Publish**

> These rules mean: a user can only read/write their own data. Nobody can see anyone else's results.

---

## Step 6 — Fill in `config.js` (2 min)

This is the **only file you need to edit** to wire up everything.

Open `assets/js/config.js` in your editor. You'll see placeholders. Fill them in:

```js
window.EZ_CONFIG = {
  siteUrl:   'https://examzen.pages.dev',                                // ← from Step 2.4
  workerUrl: 'https://examzen-auth.YOUR-CF-SUBDOMAIN.workers.dev',      // ← from Step 4.3

  supabase: {
    url:     'https://abcdefghij.supabase.co',                          // ← from Step 3.3
    anonKey: 'eyJhbGciOi...',                                           // ← from Step 3.3
  },

  firebase: {
    enabled: true,                                                       // ← flip to true
    config: {
      apiKey:            'AIza...',                                       // ← from Step 5.2
      authDomain:        'examzen-xxxxx.firebaseapp.com',
      databaseURL:       'https://examzen-xxxxx-default-rtdb.firebaseio.com',
      projectId:         'examzen-xxxxx',
      storageBucket:     'examzen-xxxxx.appspot.com',
      messagingSenderId: '1234567890',
      appId:             '1:1234567890:web:abcdef',
    },
  },

  // ... rest stays default
};
```

Save the file, then commit and push:

```bash
cd ..           # back to examzen/ root
git add .
git commit -m "Configure production credentials"
git push
```

Cloudflare Pages auto-detects the push and redeploys in ~1 minute. ✅ Done!

---

## Step 7 — Smoke test (5 min)

Open your site URL in an **incognito window** (so localStorage is fresh).

### Test 1: Landing page
- [ ] Page loads, no JS errors in browser console (F12)
- [ ] Dark/light toggle works
- [ ] Click "Browse Exams" → goes to a listing page

### Test 2: Sign up flow
- [ ] Click "Get started" / "Sign up"
- [ ] Enter email, password (8+ chars), name → click Sign up
- [ ] Should redirect to dashboard
- [ ] Check Supabase: Authentication → Users → your user should appear
- [ ] Check Supabase: Table Editor → profiles → your row should be there

### Test 3: Sign in
- [ ] Sign out (top-right)
- [ ] Sign in with same email/password → should work

### Test 4: Take a mock test
- [ ] Go to an exam (e.g. SSC CGL → 2025 Tier I Shift 1)
- [ ] Click the mock → quiz interface loads
- [ ] Answer a question, click Next
- [ ] Timer should be counting down
- [ ] Click Submit → confirm → see analysis page with score

### Test 5: Cross-device sync (if Firebase enabled)
- [ ] Take a mock on Device A
- [ ] Sign in on Device B (phone, different browser) with same account
- [ ] Go to dashboard → your result from Device A should appear
- [ ] Or check Firebase Console → Realtime Database → `/results/{uid}/` to see the data

### Test 6: Dark mode persistence
- [ ] Toggle dark mode
- [ ] Refresh the page → should stay dark

---

## 🌐 Optional: Add a custom domain (15 min)

If you bought `examzen.com` (or similar) from Namecheap, Cloudflare, GoDaddy, etc.:

1. In Cloudflare dashboard → **Workers & Pages** → your `examzen` project
2. **Custom domains** tab → **Set up a custom domain**
3. Enter `examzen.com` (and `www.examzen.com` if you want both)
4. Cloudflare will scan DNS records and tell you what to add at your registrar
5. If your domain is **already on Cloudflare** (e.g. you bought it via Cloudflare Registrar), it's automatic
6. If your domain is **elsewhere** (Namecheap, GoDaddy), you need to:
   - Change nameservers to Cloudflare's (they give you 2 nameserver addresses)
   - Wait 5–30 min for propagation
   - Cloudflare will then auto-provision the SSL cert

After custom domain is active, update `assets/js/config.js`:
```js
siteUrl: 'https://examzen.com',
```

And update the Worker's `ALLOWED_ORIGIN` secret:
```bash
wrangler secret put ALLOWED_ORIGIN
# paste: https://examzen.pages.dev,https://examzen.com,https://www.examzen.com
```

---

## 🆘 Common problems

### "Failed to fetch" when signing up
- The `workerUrl` in `config.js` doesn't match your actual Worker URL. Double-check.

### "CORS error" in browser console
- The Worker's `ALLOWED_ORIGIN` secret doesn't include your Pages URL. Re-set it:
  ```bash
  wrangler secret put ALLOWED_ORIGIN
  # paste: https://examzen.pages.dev
  ```

### Worker says "SUPABASE_URL is not defined"
- You forgot to set the secret. Re-run:
  ```bash
  wrangler secret put SUPABASE_URL
  ```

### Firebase "PERMISSION_DENIED"
- The rules in Firebase aren't set. Go back to Step 5.4.

### Pages site loads but JS doesn't run
- Hard refresh (Ctrl+Shift+R). Or open in incognito. Browser may have cached an old version.

### "404 on /data/cgl-data.json"
- The data files are in the right place — verify with `ls data/` in your project root.
- If you renamed folders or put things in subdirectories, the path is wrong.

### Cloudflare Pages build fails
- You set a "Build command" — should be empty.
- You set "Build output directory" to something other than `/` — should be `/`.

---

## 💰 Cost

For up to ~50,000 monthly active users:
- GitHub: **$0**
- Cloudflare Pages: **$0**
- Cloudflare Workers: **$0** (100k requests/day free)
- Supabase: **$0** (50k users, 500MB DB)
- Firebase RTDB: **$0** (1GB stored, 10GB reads/mo)
- **Total: $0/month**

If you grow past that, the first paid tier is **Cloudflare Workers Paid at $5/mo** (10M requests/mo). You have plenty of headroom.

---

## 🎓 Next steps after launch

- [ ] Add real question data — currently 1 sample mock per exam, you'll want 100+ for serious students
- [ ] Add a custom domain
- [ ] Add analytics (Cloudflare Analytics is free, or Plausible)
- [ ] Add SEO meta tags, sitemap.xml, robots.txt
- [ ] Set up a Stripe/Razorpay paywall for premium tier
- [ ] Add email notifications (Supabase has built-in)
- [ ] Get a few beta students, gather feedback, iterate

---

## 📞 If you get stuck

- **Cloudflare Pages docs:** https://developers.cloudflare.com/pages
- **Wrangler docs:** https://developers.cloudflare.com/workers/wrangler
- **Supabase docs:** https://supabase.com/docs
- **Firebase RTDB docs:** https://firebase.google.com/docs/database

The whole stack is well-documented and has huge communities. You won't be the first person to hit any error you see.
