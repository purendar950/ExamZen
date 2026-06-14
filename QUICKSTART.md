# ExamZen — Quick Start (5 commands)

> For when you just want to get going. Full details in [SETUP.md](./SETUP.md).

## 1. Push to GitHub

```bash
cd examzen
git init
git add .
git commit -m "Initial ExamZen deploy"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/examzen.git
git push -u origin main
```

## 2. Deploy static site to Cloudflare Pages

1. Go to https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
2. Pick your `examzen` repo
3. Build command: *(empty)*, Build output: `/`
4. Click **Save and Deploy**
5. Wait 2 min — copy your URL: `https://examzen-XXXX.pages.dev`

**🎉 Your site is live.** Open it, take a mock, see the analysis.

## 3. (Optional) Add auth — 3 commands

```bash
# Create Supabase project at supabase.com, then:
# - Run worker/schema.sql in Supabase SQL Editor
# - Copy URL + anon key + service_role key

cd worker
npm i -g wrangler
wrangler login
wrangler deploy
# Copy the URL: https://examzen-auth.YOUR-CF-SUBDOMAIN.workers.dev

wrangler secret put SUPABASE_URL
wrangler secret put SUPABASE_ANON_KEY
wrangler secret put SUPABASE_SERVICE_KEY
wrangler secret put VAULT_SECRET   # any 32+ char string
wrangler secret put ALLOWED_ORIGIN # your Pages URL
```

## 4. Wire it up — edit one file

Open `assets/js/config.js`, fill in the URLs and keys, save.

```bash
cd ..
git add .
git commit -m "Configure production"
git push
```

Cloudflare auto-redeploys. Done. ✅

## 5. Verify

Open your site in an **incognito window**:
- [ ] Sign up works
- [ ] Sign in works
- [ ] Take a mock → see results
- [ ] Check Supabase dashboard → profile was created

**Total cost: $0/month** for up to ~50k users.

---

For Firebase RTDB setup (cross-device sync), custom domain, troubleshooting, etc., see [SETUP.md](./SETUP.md).
