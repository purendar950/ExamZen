/* ============================================
   EXAMZEN — Runtime config (THE file to edit)
   ============================================
   Every URL, key, and feature flag lives here.
   Loaded first on every page so all other
   modules (auth, submit, sync) can read it.

   HOW TO USE:
   1. After deploying each service, paste the
      URL/keys you got back into the matching
      field below.
   2. Save this file. Push to GitHub. Done.

   See SETUP.md for the full walkthrough.
   ============================================ */

window.EZ_CONFIG = {
  // ----------------------------------------------------------
  // 1. Cloudflare Pages — where the static site is hosted
  // ----------------------------------------------------------
  // After you connect GitHub to Cloudflare Pages, you'll get
  // a URL like https://examzen.pages.dev. Paste it below.
  siteUrl: 'https://examzen.pages.dev',   // <-- UPDATE after Pages deploy

  // ----------------------------------------------------------
  // 2. Cloudflare Worker — the auth proxy URL
  // ----------------------------------------------------------
  // After `wrangler deploy`, you'll get something like
  // https://examzen-auth.YOUR-SUBDOMAIN.workers.dev.
  // The auth module talks to this URL. The Supabase service
  // role key NEVER leaves this Worker.
  workerUrl: 'https://examzen-auth.YOUR-SUBDOMAIN.workers.dev',  // <-- UPDATE after Worker deploy

  // ----------------------------------------------------------
  // 3. Supabase project
  // ----------------------------------------------------------
  // From Settings → API in your Supabase dashboard.
  supabase: {
    url:      'https://YOUR-PROJECT.supabase.co',  // <-- UPDATE
    anonKey:  'YOUR-ANON-KEY-HERE',                // <-- UPDATE
    // serviceKey lives ONLY in the Worker (wrangler secret),
    // never in this file or the browser.
  },

  // ----------------------------------------------------------
  // 4. Firebase RTDB — for cross-device result sync
  // ----------------------------------------------------------
  // Project Settings → Your apps → Web app → firebaseConfig.
  // Paste the whole object. Leave as-is to disable sync.
  firebase: {
    enabled: false,                // flip to true after pasting config
    config: {
      apiKey:            '',
      authDomain:        '',
      databaseURL:       '',       // e.g. https://examzen-default-rtdb.firebaseio.com
      projectId:         '',
      storageBucket:     '',
      messagingSenderId: '',
      appId:             '',
    },
  },

  // ----------------------------------------------------------
  // 5. Feature flags
  // ----------------------------------------------------------
  features: {
    // Disable auth entirely (site works with localStorage only)
    authEnabled:    true,
    // Disable cross-device sync (results stay local)
    syncEnabled:    true,
    // Show a "premium" tier UI even if no real paywall is wired
    showPremium:    true,
    // Show debug info in the console
    debug:          false,
  },

  // ----------------------------------------------------------
  // 6. App metadata
  // ----------------------------------------------------------
  app: {
    name:        'ExamZen',
    tagline:     "India's smartest mock test platform",
    description: 'Free SSC & RRB previous-year mocks with instant analysis.',
    supportEmail:'support@examzen.example',  // change to your real one
  },
};
