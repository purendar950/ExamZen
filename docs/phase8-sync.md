# Phase 8 — Cross-Device Sync + Firebase RTDB

> Results sync across devices, preferences sync (theme, exam targets, weekly goal), and a complete Firebase setup guide.

---

## 🧩 What was added

```
examzen/
├── assets/js/
│   └── sync.js         # EZ.sync — cross-device sync engine
├── assets/js/
│   └── submit.js       # Phase 8 rewrite — full Firebase RTDB
└── docs/
    └── phase8-sync.md  # This file
```

---

## 🗺️ How it works

```
Device A: User takes a mock
  → submit.js saves locally + pushes to Firebase RTDB
  → sync.js queues the push, bumps pending count
  → sync.js.doSync() pushes to /sync/{userId}/

Device B: Same user signs in on another device
  → auth.js fires 'ez-auth-login' event
  → sync.js catches it, pulls from /sync/{userId}/
  → merges remote results with local (newest wins per mockId)
  → writes merged history to localStorage
  → dashboard/analysis re-render from merged data
```

---

## 🔥 Firebase Setup (4 steps)

### Step 1 — Create Firebase project

1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add project** → name it (e.g. `examzen`)
3. Disable Google Analytics (optional) → Create project
4. Project is ready

### Step 2 — Register a Web app

1. Project Settings → Your apps → **Add app** → Web (`</>`)
2. App nickname: `ExamZen Web`
3. **Don't** check "Also set up Firebase Hosting"
4. Copy the `firebaseConfig` object — you'll paste it into `submit.js`

### Step 3 — Enable Realtime Database

1. **Build** → **Realtime Database** → **Create Database**
2. Start in **test mode** (for now — we'll lock it in Step 4)
3. Choose a region close to your users (e.g. `asia-east1` for India)
4. Done — copy the **databaseURL** from Project Settings → Your apps → Web app

### Step 4 — Security rules

In Realtime Database → **Rules**, paste:

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null",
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

> **Important:** Test mode allows anyone to read/write. Replace with these rules **before** going to production. For development on localhost, test mode is fine.

### Step 5 — Wire config into submit.js

Open `assets/js/submit.js` → `CONFIG.firebaseConfig`:

```js
const CONFIG = {
  firebaseConfig: {
    apiKey:            'AIzaSy...',
    authDomain:        'your-project.firebaseapp.com',
    databaseURL:       'https://your-project-default-rtdb.firebaseio.com',
    projectId:         'your-project-id',
    storageBucket:     'your-project.appspot.com',
    messagingSenderId: '123456789',
    appId:             '1:123456789:web:abc123',
  },
  useFirebase: true,   // ← flip this
};
```

### Step 6 — Add sync.js to every page

Add this script tag before `</body>` on every page that needs sync:

```html
<script src="assets/js/sync.js"></script>
```

Pages that need it: `dashboard.html`, `analysis.html`, `full-test.html`, `test-t2.html`, `test-subject.html`, `profile.html`.

---

## 📁 RTDB Data Shape

```
Firebase RTDB
├── results/
│   └── {uid}/
│       ├── {mockId}/
│       │   ├── mockId, examCode, answers, score
│       │   ├── correct, wrong, unanswered
│       │   ├── timeTaken, lang, submittedAt
│       │   └── updatedAt (serverTimestamp)
│       └── ...
│
└── sync/
    └── {uid}/
        ├── results: ResultEntry[]   ← full history snapshot
        ├── prefs: { targets, weeklyGoal, theme }
        ├── pushedAt: serverTimestamp
        └── clientId: "c_xxx"
```

---

## 🔄 Sync Strategy

| Event | What happens |
|-------|-------------|
| Sign in | Pull remote → merge → render |
| Result saved | Queue push, next sync pushes it |
| Preference change | Queue push, next sync pushes it |
| Every 5 min | Push + pull (bidirectional) |
| Sign out | Stop periodic sync, clear pending |

**Merge rule:** For the same `mockId` across devices, the result with the newer `submittedAt` / `updatedAt` wins.

---

## 🎛️ EZ.sync API

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.sync.now()` | `Promise<void>` | Trigger sync immediately |
| `EZ.sync.start()` | — | Start 5-min periodic sync |
| `EZ.sync.stop()` | — | Stop periodic sync |
| `EZ.sync.status()` | `Promise<Status>` | `{ pending, lastSyncedAt, syncing }` |
| `EZ.sync.getClientId()` | `string` | Stable device ID |
| `EZ.sync.pending` | `number` | Queued operations count |

---

## 🎛️ EZ.submit API (Phase 8 additions)

| Method | Returns | Description |
|--------|---------|-------------|
| `EZ.submit.save(payload)` | `ResultEntry` | Saves locally + Firebase RTDB |
| `EZ.submit.sync(userId)` | `Result[]` | Pulls remote, merges with local, returns merged |
| `EZ.submit.getAllHistory()` | `Result[]` | Full local history (merged) |

---

## 🔐 Security Notes

- RTDB rules ensure each user can only read/write their own data
- Firebase config (`apiKey`, etc.) is safe to bundle in client-side code — RTDB rules are the real gatekeeper
- No server-side auth token ever touches the browser (Supabase uses HMAC tickets, not direct Supabase keys)
- The `sync/{uid}/clientId` field lets you detect same-device vs cross-device conflicts (not currently used but available for future)

---

## 🧪 Testing sync

### Seed local data on Device A:

```js
// In browser console on Device A:
const seed = () => {
  const r = {
    mockId: 'cgl-2025-tier1-s1', examCode: 'cgl',
    score: 142, correct: 80, wrong: 12, unanswered: 8,
    maxScore: 200, accuracy: 80,
    timeTaken: 2700000,
    answers: Object.fromEntries(Array.from({length:90}, (_,j)=>[`q${j+1}`, j%4])),
    savedAt: Date.now()
  };
  localStorage.setItem('ez_results_history', JSON.stringify([r]));
  alert('Seeded. Sign in and check dashboard on Device B.');
};
seed();
```

### On Device B:

1. Sign in with the same account
2. Open Dashboard — you should see the result synced from Device A
3. Console should show `[EZ Sync] Merged results from remote. Total: 1`

### Manual sync trigger:

```js
await EZ.sync.now();
// Console: [EZ Sync] Sync complete.
```

---

## ⏭️ What's next

All phases are complete! Here's your final project state:

| # | Phase | Status |
|---|-------|--------|
| 1 | Landing page + design system | ✅ Done |
| 2 | Auth system | ✅ Done |
| 3 | Exam listing engine | ✅ Done |
| 4 | Quiz interface | ✅ Done |
| 5 | Submission + Analysis | ✅ Done |
| 6 | Dashboard | ✅ Done |
| 7 | Subject-wise tests | ✅ Done |
| 8 | Cross-device sync + Firebase | ✅ Done |

Head to [`DEPLOY.md`](DEPLOY.md) for the complete production deployment guide — GitHub Pages, Cloudflare Pages, Firebase Hosting, and Supabase combined.

---

## 🐛 Troubleshooting

| Symptom | Fix |
|---------|-----|
| `Firebase init failed` in console | Check `firebaseConfig` values, ensure databaseURL is correct |
| Results not syncing across devices | Confirm both devices use the same signed-in account |
| Merge not working — old result wins | Check `submittedAt`/`updatedAt` on both sides |
| Dashboard shows old data after sync | Listen for `ez-sync-complete` event to re-render |
| CORS error on Firebase | Firebase RTDB doesn't have CORS issues for web SDK |
| `auth != null` rule blocks reads | User must be signed in via Supabase (sync requires auth) |