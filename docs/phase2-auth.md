# Phase 2 — Auth system

> Sign in / sign up, profile management, cross-page nav state. Powered by Supabase + a Cloudflare Worker proxy. No Supabase tokens ever reach the browser.

---

## 🧩 What was added

```
examzen/
├── login.html              # single page, ?signup=1 / ?forgot=1 modes
├── signup.html             # alias → login.html?signup=1
├── profile.html            # account settings + lifetime stats
├── dashboard.html          # landing after sign in
├── assets/
│   ├── css/
│   │   ├── style.css       # + user-chip nav styles
│   │   └── auth.css        # NEW — auth page styles
│   └── js/
│       ├── main.js         # rewritten — auth-aware nav
│       └── auth.js         # NEW — EZ.auth module
└── worker/
    ├── supabase-proxy.js   # NEW — auth proxy Worker
    ├── wrangler.toml       # NEW — Worker config
    └── schema.sql          # NEW — profiles table + RLS
```

---

## 🔐 How it works

```
┌──────────┐     1. POST /auth/signup      ┌────────────────────┐
│  browser │ ─────────────────────────────► │ Cloudflare Worker  │
│          │     2. service-role key        │  (supabase-proxy)  │
│          │     3. mint HMAC ticket        └────────┬───────────┘
│  stores  │ ◄─────────────────────────────────────┘
│  ticket  │     4. { ticket, profile }      │
│ + cache  │                                  │
│          │     5. GET /auth/me  ──► Worker validates ticket
│          │ ◄── { profile }
└──────────┘
        │
        ▼
   Supabase (auth + profiles)
```

**Key idea:** the Worker issues an **HMAC-signed ticket** (1h expiry) and stores the Supabase refresh token inside it. The browser never sees Supabase tokens. Re-validation happens automatically on each page load.

---

## ⚙️ Setup — 5 steps

### 1. Create a Supabase project

1. https://supabase.com → New project
2. **Settings → API** copy:
   - `URL` → `SUPABASE_URL`
   - `anon public` → `SUPABASE_ANON_KEY`
   - `service_role` (secret) → `SUPABASE_SERVICE_KEY`

### 2. Run the schema

In **Supabase → SQL Editor**, paste & run `worker/schema.sql`. This creates the `profiles` table with RLS so users can only read/update their own row.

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
# → returns https://examzen-auth.<subdomain>.workers.dev
```

### 4. Point the client at the Worker

Edit `assets/js/auth.js` → `CONFIG.workerUrl`:

```js
workerUrl: 'https://examzen-auth.YOUR-SUBDOMAIN.workers.dev',
```

### 5. Test

```bash
# from project root
python3 -m http.server 8000
```

Open `http://localhost:8000/login.html?signup=1` — sign up, then check `localStorage`:

```
ez_user_cache  → { profile: {...}, ticket: "...", expires_at: ... }
ez_session_ticket → "..."
```

---

## 🛠 API reference

| Method                | Description                                          |
|-----------------------|------------------------------------------------------|
| `EZ.auth.signup(e)`  | `{ email, password, name, username? }`              |
| `EZ.auth.signin(e)`  | `{ email, password }`                                |
| `EZ.auth.signout()`  | revokes server-side session                         |
| `EZ.auth.me()`       | re-validate ticket, get fresh profile                |
| `EZ.auth.update(o)`  | patch profile (`name`, `username`, `avatar_url`, `phone`) |
| `EZ.auth.forgot(e)`  | send password reset email                            |
| `EZ.auth.restore()`  | restore from cache, background-validate             |
| `EZ.auth.onChange(f)`| subscribe — fires `login`, `logout`, `update`, `restore` |

Profile cache is at `localStorage.ez_user_cache` (6h TTL).

---

## 🗺 Routes

| URL                          | Page              | Purpose                         |
|------------------------------|-------------------|---------------------------------|
| `/login.html`                | sign in form      | default                         |
| `/login.html?signup=1`       | sign up form      | from landing-page CTA           |
| `/login.html?forgot=1`       | reset password    | forgot flow                     |
| `/login.html?next=/x.html`   | redirect after    | preserve destination            |
| `/profile.html`              | account settings  | edit name/username, see stats   |
| `/dashboard.html`            | home after login  | greet, quick stats, exam chips  |

---

## 🔒 Security notes

- Service role key is **server-side only** (env secrets, never in client code)
- Browser stores HMAC-signed ticket, not Supabase tokens
- Ticket is short-lived (1h) — auto-refresh on use
- CORS restricted to `ALLOWED_ORIGIN` env var
- Per-IP rate limit (30 req/min) on auth endpoints
- Supabase RLS ensures users can only read/update their own profile
- `auth/forgot` returns success regardless of email existence (no enumeration)

---

## 🧪 Testing the Worker standalone

```bash
# health
curl https://examzen-auth.<sub>.workers.dev/health

# signup
curl -X POST https://.../auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"hunter2hunter2","name":"Test User"}'
```

---

## 🐛 Troubleshooting

| Symptom                                | Likely cause                          | Fix                                            |
|----------------------------------------|---------------------------------------|------------------------------------------------|
| CORS error in console                  | `ALLOWED_ORIGIN` doesn't include dev URL | Add `http://localhost:8000` to env var        |
| "invalid or expired session" right after sign in | localStorage cleared between tabs | expected — sign in again                       |
| `401` on every API call                | `SUPABASE_SERVICE_KEY` is wrong       | re-set via `wrangler secret put`               |
| Sign in works but no profile row       | `schema.sql` not run                  | re-run in Supabase SQL editor                  |
| Worker returns 500                     | env vars missing                      | `wrangler secret list` to verify               |

---

## ⏭ What's next (Phase 3)

The auth shell is ready. Phase 3 wires the **exam listing engine** — `exams/{cgl,chsl,...}/index.html` fetching metadata from `data/{exam}-data.json` on GitHub, gated by `EZ.auth.isAuthenticated` for premium content.
