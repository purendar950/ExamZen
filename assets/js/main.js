/* ============================================
   EXAMZEN — Main JS
   ============================================ */

(function () {
  'use strict';

  // ==========================================================
  // THEME MANAGEMENT
  // ==========================================================
  const THEME_KEY = 'ez_theme';
  const root = document.documentElement;

  function getPreferredTheme() {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored) return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0a0f' : '#fafafa');
  }

  // Apply immediately to prevent flash
  applyTheme(getPreferredTheme());

  // ==========================================================
  // THEME TOGGLE
  // ==========================================================
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('[data-theme-toggle]');
    if (toggle) {
      toggle.setAttribute('aria-pressed', root.getAttribute('data-theme') === 'dark' ? 'true' : 'false');
      toggle.addEventListener('click', () => {
        const current = root.getAttribute('data-theme') || 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        toggle.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
      });
    }

    // ==========================================================
    // MOBILE MENU
    // ==========================================================
    const menuBtn = document.querySelector('[data-mobile-menu]');
    const mobileMenu = document.querySelector('[data-mobile-nav]');
    if (menuBtn && mobileMenu) {
      menuBtn.addEventListener('click', () => {
        const open = mobileMenu.classList.toggle('open');
        menuBtn.setAttribute('aria-expanded', open);
        document.body.style.overflow = open ? 'hidden' : '';
      });
      mobileMenu.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
          mobileMenu.classList.remove('open');
          menuBtn.setAttribute('aria-expanded', false);
          document.body.style.overflow = '';
        });
      });
    }

    // ==========================================================
    // FAQ ACCORDION
    // ==========================================================
    document.querySelectorAll('.faq-item').forEach(item => {
      const q = item.querySelector('.faq-q');
      if (!q) return;
      q.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        document.querySelectorAll('.faq-item').forEach(i => i.classList.remove('open'));
        if (!isOpen) item.classList.add('open');
      });
    });

    // ==========================================================
    // SMOOTH SCROLL
    // ==========================================================
    document.querySelectorAll('a[href^="#"]').forEach(link => {
      link.addEventListener('click', e => {
        const href = link.getAttribute('href');
        if (href === '#' || href.length < 2) return;
        const target = document.querySelector(href);
        if (target) {
          e.preventDefault();
          const navHeight = document.querySelector('.navbar')?.offsetHeight || 0;
          const top = target.getBoundingClientRect().top + window.pageYOffset - navHeight - 16;
          window.scrollTo({ top, behavior: 'smooth' });
        }
      });
    });

    // ==========================================================
    // INTERSECTION OBSERVER — fade in on scroll
    // ==========================================================
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

      document.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el));
    }

    // ==========================================================
    // HEADER SHADOW ON SCROLL
    // ==========================================================
    const navbar = document.querySelector('.navbar');
    if (navbar) {
      const onScroll = () => {
        if (window.scrollY > 8) navbar.classList.add('scrolled');
        else navbar.classList.remove('scrolled');
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    // ==========================================================
    // AUTH NAV — wire up nav actions to EZ.auth (auth.js)
    // ==========================================================
    initAuthNav();

    // ==========================================================
    // ANIMATED COUNTER (for stats)
    // ==========================================================
    initCounters();
  });

  // ==========================================================
  // AUTH NAV
  // ==========================================================
  // Listens to EZ.auth events and updates the navbar
  //   - "Log in / Get started"  →  "Profile / Dashboard"
  //   - "Sign out"  →  wipes local state
  // Works for index.html, exams/*, full-test.html, etc. — anywhere
  // with [data-nav-actions].
  // ==========================================================
  function initAuthNav() {
    const navActions = document.querySelector('[data-nav-actions]');
    if (!navActions) return;

    // If EZ.auth isn't loaded, leave the default nav alone
    if (!window.EZ?.auth) return;

    function renderNav(user) {
      if (user) {
        const initial = (user.name || user.email || 'U').trim().charAt(0).toUpperCase();
        const label = user.username || (user.name && user.name.split(' ')[0]) || 'Profile';
        navActions.innerHTML = `
          <button class="theme-toggle" data-theme-toggle aria-label="Toggle theme" aria-pressed="false">
            <svg class="icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            <svg class="icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
          </button>
          <a href="/profile.html" class="user-chip" aria-label="View profile">
            <span class="user-avatar" aria-hidden="true">${initial}</span>
            <span class="user-name">${escapeHtml(label)}</span>
          </a>
          <a href="/dashboard.html" class="btn btn-primary btn-sm">Dashboard</a>
        `;
        // re-wire theme toggle on the freshly inserted node
        const t = navActions.querySelector('[data-theme-toggle]');
        if (t) {
          t.addEventListener('click', () => {
            const cur = root.getAttribute('data-theme') || 'light';
            const next = cur === 'dark' ? 'light' : 'dark';
            applyTheme(next);
            t.setAttribute('aria-pressed', next === 'dark' ? 'true' : 'false');
          });
        }
      }
      // if not user, leave the default nav intact (Log in / Get started)
    }

    // Subscribe to auth events
    EZ.auth.onChange(evt => {
      if (evt.type === 'login' || evt.type === 'restore' || evt.type === 'update') {
        renderNav(evt.user);
      } else if (evt.type === 'logout') {
        // Re-render with default nav — easiest: reload
        location.reload();
      }
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }

  // ==========================================================
  // ANIMATED COUNTER
  // ==========================================================
  window.EZ = window.EZ || {};
  window.EZ.animateCounter = function (el, target, duration = 1500) {
    const start = 0;
    const startTime = performance.now();
    const isInt = Number.isInteger(target);
    const suffix = el.dataset.suffix || '';

    function tick(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = start + (target - start) * eased;
      el.textContent = (isInt ? Math.floor(value).toLocaleString('en-IN') : value.toFixed(1)) + suffix;
      if (progress < 1) requestAnimationFrame(tick);
      else el.textContent = (isInt ? target.toLocaleString('en-IN') : target.toFixed(1)) + suffix;
    }
    requestAnimationFrame(tick);
  };

  function initCounters() {
    if (!('IntersectionObserver' in window)) return;
    const counterObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target;
          const target = parseFloat(el.dataset.counterTarget);
          if (!isNaN(target)) {
            window.EZ.animateCounter(el, target);
            counterObserver.unobserve(el);
          }
        }
      });
    }, { threshold: 0.3 });
    document.querySelectorAll('[data-counter-target]').forEach(el => counterObserver.observe(el));
  }
})();
