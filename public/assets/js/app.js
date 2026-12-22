/* Elemente — interacciones y movimiento.
   Capa base (siempre): menú accesible, slider, filtros, formulario, reloj.
   Capa de movimiento (GSAP + ScrollTrigger + SplitText + Lenis), solo si el
   usuario no pide movimiento reducido. El contenido es legible sin JavaScript. */
(() => {
  'use strict';
  const d = document, html = d.documentElement, body = d.body;
  const $ = (s, c = d) => c.querySelector(s);
  const $$ = (s, c = d) => [...c.querySelectorAll(s)];
  const pad = (n) => String(n).padStart(2, '0');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const gsap = window.gsap;
  const CFG = window.__EL || {};
  /* Idioma: en /en/ la página trae la traducción de estos textos (CMS → Idiomas) */
  const I18N = CFG.i18n || {};
  const T = (s) => I18N[s] || s;
  const LOCALE = CFG.lang === 'en' ? 'en-US' : 'es-EC';
  try { if (CFG.lang) localStorage.setItem('el-lang', CFG.lang); } catch (e) { /* sin almacenamiento */ }
  /* ---------- verificación invisible anti-spam ----------
     Al empezar a escribir en un formulario se pide un reto firmado al servidor y se resuelve en
     segundo plano con una pequeña prueba de trabajo (SHA-256). Sin cookies ni datos personales. */
  const guard = (() => {
    const jobs = {};
    const te = new TextEncoder();
    const zero = (b) => { let n = 0; for (const x of b) { if (x === 0) { n += 8; continue; } n += Math.clz32(x) - 24; break; } return n; };
    async function solve(salt, d) {
      const sub = window.crypto && crypto.subtle;
      if (!sub) throw new Error('sin-crypto');
      for (let base = 0; base < 5e7; base += 256) {
        const tries = [];
        for (let i = base; i < base + 256; i++) tries.push(sub.digest('SHA-256', te.encode(salt + i)).then((h) => (zero(new Uint8Array(h)) >= d ? i : -1)));
        const hit = (await Promise.all(tries)).find((v) => v >= 0);
        if (hit !== undefined) return hit;
      }
      throw new Error('sin-solucion');
    }
    const get = (f) => (jobs[f] = jobs[f] || fetch(`/api/guard?f=${f}`, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then((r) => r.json()).then(async (g) => { if (!g.ok) throw new Error('guard'); return `${g.c}.${await solve(g.s, g.d)}`; })
      .catch((e) => { delete jobs[f]; throw e; }));
    const api = {
      prime(f) { if (CFG.api === false || CFG.preview) return; get(f).catch(() => {}); },
      async token(f) { if (CFG.api === false || CFG.preview) return ''; try { return await get(f); } catch (e) { return ''; } finally { delete jobs[f]; } },
    };
    $$('[data-guard]').forEach((fm) => { const go = () => api.prime(fm.dataset.guard); ['focusin', 'pointerdown', 'keydown'].forEach((ev) => fm.addEventListener(ev, go, { once: true, passive: true })); });
    return api;
  })();
  window.ElementeGuard = guard;
  const FX = CFG.effects || {};
  const on = (k) => FX[k] !== false;
  const anim = html.classList.contains('js-anim') && !!gsap && !!window.ScrollTrigger && !!window.SplitText;
  let store; try { store = window.sessionStorage; } catch (e) { store = null; }
  let lenis = null;
  const LAB = body.classList.contains('ui-lab');

  if (!anim) html.classList.remove('js-anim', 'is-entering', 'show-preloader');
  if (anim) gsap.registerPlugin(ScrollTrigger, SplitText);

  /* ---------- utilidades base ---------- */
  $$('[data-year]').forEach((n) => (n.textContent = String(new Date().getFullYear())));
  const clocks = $$('[data-clock]');
  if (clocks.length) {
    let fmt;
    try { fmt = new Intl.DateTimeFormat(LOCALE, { timeZone: clocks[0].dataset.tz || 'America/Guayaquil', hour: '2-digit', minute: '2-digit', hour12: false }); }
    catch (e) { fmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false }); }
    const tick = () => clocks.forEach((c) => (c.textContent = `${c.dataset.label || ''} ${fmt.format(new Date())}`.trim()));
    tick(); setInterval(tick, 30000);
  }
  const scrollToTarget = (target, offset = -90) => {
    if (lenis) lenis.scrollTo(target, { offset, duration: 1.4 });
    else {
      const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + scrollY + offset;
      scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
    }
  };
  $$('[data-scroll-top]').forEach((b) => b.addEventListener('click', () => scrollToTarget(0, 0)));
  $$('[data-scroll-next]').forEach((b) => b.addEventListener('click', () => {
    const sec = b.closest('section'), next = sec && sec.nextElementSibling;
    if (next) scrollToTarget(next, 0);
  }));
  d.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute('href').length < 2) return;
    const t = d.getElementById(a.getAttribute('href').slice(1));
    if (!t) return;
    e.preventDefault();
    scrollToTarget(t);
    if (t.tabIndex < 0 && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) t.setAttribute('tabindex', '-1');
    t.focus({ preventScroll: true });
  });

  /* ---------- header ---------- */
  const header = $('[data-header]');
  let lastY = scrollY;
  const onScrollHeader = () => {
    const y = scrollY;
    header.classList.toggle('is-scrolled', y > 30);
    const down = y > lastY && y > 400;
    if (!body.classList.contains('menu-open')) header.classList.toggle('is-hidden', down && !header.contains(d.activeElement));
    lastY = y;
  };
  addEventListener('scroll', onScrollHeader, { passive: true });
  onScrollHeader();

  /* ---------- menú ---------- */
  const menu = $('[data-menu]');
  const openBtn = $('[data-menu-open]');
  const closeBtn = $('[data-menu-close]');
  let lastFocus = null, menuTl = null;
  function setMenu(open) {
    if (!menu) return;
    const outside = [...body.children].filter((el) => el !== menu && !/^(SCRIPT|STYLE)$/.test(el.tagName));
    if (open) {
      lastFocus = d.activeElement;
      menu.hidden = false;
      body.classList.add('menu-open');
      openBtn.setAttribute('aria-expanded', 'true');
      outside.forEach((el) => (el.inert = true));
      lenis && lenis.stop();
      if (anim) {
        menuTl && menuTl.kill();
        menuTl = gsap.timeline()
          .fromTo('.menu__bg', { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.9, ease: 'expo.inOut' })
          .fromTo('.menu__word > span', { yPercent: 110 }, { yPercent: 0, duration: 1, stagger: 0.05, ease: 'expo.out' }, '-=.35')
          .fromTo(['.menu__top', '.menu__num', '.menu__aside', '.menu__preview'], { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.03, ease: 'expo.out' }, '<');
      }
      closeBtn.focus();
    } else {
      const done = () => {
        menu.hidden = true;
        body.classList.remove('menu-open');
        outside.forEach((el) => (el.inert = false));
        openBtn.setAttribute('aria-expanded', 'false');
        lenis && lenis.start();
        (lastFocus && lastFocus.isConnected ? lastFocus : openBtn).focus();
      };
      if (anim) {
        menuTl && menuTl.kill();
        menuTl = gsap.timeline({ onComplete: done })
          .to('.menu__word > span', { yPercent: -110, duration: 0.5, stagger: 0.03, ease: 'power3.in' })
          .to(['.menu__top', '.menu__num', '.menu__aside', '.menu__preview'], { opacity: 0, duration: 0.3 }, '<')
          .to('.menu__bg', { clipPath: 'inset(100% 0 0% 0)', duration: 0.8, ease: 'expo.inOut' }, '-=.2');
      } else done();
    }
  }
  openBtn && openBtn.addEventListener('click', () => setMenu(true));
  closeBtn && closeBtn.addEventListener('click', () => setMenu(false));
  d.addEventListener('keydown', (e) => {
    if (!menu || menu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); setMenu(false); return; }
    if (e.key === 'Tab') {
      const f = $$('a,button', menu).filter((el) => el.getClientRects().length);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  const preview = $('.menu__preview img');
  $$('[data-menu-preview]').forEach((a) => {
    const show = () => {
      if (!preview || preview.getAttribute('src') === a.dataset.menuPreview) return;
      if (anim) gsap.fromTo(preview, { opacity: 0.2, scale: 1.12 }, { opacity: 1, scale: 1, duration: 1, ease: 'expo.out' });
      preview.src = a.dataset.menuPreview;
    };
    a.addEventListener('mouseenter', show);
    a.addEventListener('focus', show);
  });

  /* ---------- paneles de micrositios ---------- */
  $$('.panels').forEach((wrap) => {
    const panels = $$('.panel', wrap);
    const activate = (p) => panels.forEach((x) => x.classList.toggle('is-active', x === p));
    panels.forEach((p) => { p.addEventListener('mouseenter', () => activate(p)); p.addEventListener('focus', () => activate(p)); });
  });

  /* ---------- filtros del universo creativo ---------- */
  const filters = $('[data-filters]');
  const grid = $('[data-filter-grid]');
  if (filters && grid) {
    const cards = $$('[data-category]', grid);
    filters.hidden = false;
    filters.addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      const cat = b.dataset.filter;
      $$('[data-filter]', filters).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      let count = 0;
      cards.forEach((c) => {
        const show = cat === 'all' || c.dataset.category.split(' ').includes(cat);
        c.hidden = !show;
        if (show) {
          count++;
          if (anim) gsap.fromTo(c, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.8, ease: 'expo.out', delay: count * 0.05 });
        }
      });
      $('.filters__status', filters).textContent = filters.dataset.unit ? `${count} ${filters.dataset.unit}` : `${count} ${count === 1 ? T('exploración') : T('exploraciones')}`;
      anim && ScrollTrigger.refresh();
    });
  }

  /* ---------- FAQ animado ---------- */
  if (anim) {
    $$('.faq__item').forEach((det) => {
      const sum = $('summary', det), content = $('.faq__a', det);
      sum.addEventListener('click', (e) => {
        e.preventDefault();
        if (det.open) {
          gsap.to(content, { height: 0, duration: 0.5, ease: 'power3.inOut', onComplete: () => { det.open = false; gsap.set(content, { clearProps: 'height' }); ScrollTrigger.refresh(); } });
        } else {
          det.open = true;
          gsap.from(content, { height: 0, duration: 0.6, ease: 'expo.out', onComplete: () => ScrollTrigger.refresh() });
        }
      });
    });
  }

  /* ---------- formulario de contacto (correo / WhatsApp) ---------- */
  const form = $('#project-form');
  if (form) {
    const feedback = $('#form-feedback');
    const select = $('#service', form);
    const pre = new URLSearchParams(location.search).get('servicio');
    if (pre && [...select.options].some((o) => o.value === pre)) select.value = pre;
    const status = (msg, kind = '') => { feedback.textContent = msg; feedback.className = `form__feedback${kind ? ` is-${kind}` : ''}`; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const via = (e.submitter && e.submitter.dataset.send) || 'api';
      if (!form.checkValidity()) { form.reportValidity(); status(T('Revisa los campos obligatorios marcados con *.'), 'error'); return; }
      const f = new FormData(form);
      const service = select.value ? select.options[select.selectedIndex].text : 'Sin especificar';
      const text = [
        'Hola, Elemente. Quiero conversar sobre un proyecto.',
        '',
        `Nombre: ${f.get('name')}`,
        f.get('company') ? `Empresa: ${f.get('company')}` : null,
        `Correo: ${f.get('email')}`,
        `Servicio de interés: ${service}`,
        '',
        `Proyecto: ${f.get('message')}`,
      ].filter((l) => l !== null).join('\n');
      if (via === 'whatsapp') {
        window.open(`https://wa.me/${form.dataset.wa}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
        status(T('Abrimos WhatsApp con tu mensaje listo para enviar.'), 'success');
        d.dispatchEvent(new CustomEvent('el:lead', { detail: { form: 'contacto-whatsapp' } }));
      } else {
        const sendBtn = e.submitter || $('[data-send="api"]', form);
        sendBtn && (sendBtn.disabled = true);
        status(T('Enviando…'));
        try {
          if (CFG.api === false) throw new Error('static');
          const res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(f.entries()), _g: await guard.token('contact') }) });
          if (window.turnstile) try { window.turnstile.reset($('.cf-turnstile', form)); } catch (x) { /* sin widget */ }
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) throw new Error(data.error || 'error');
          form.reset();
          status(form.dataset.success || T('Gracias. Recibimos tu mensaje.'), 'success');
          d.dispatchEvent(new CustomEvent('el:lead', { detail: { form: 'contacto' } }));
        } catch (err) {
          if (err.message !== 'static' && err.message !== 'error' && !/fetch|network|Failed/i.test(err.message)) { status(T(err.message), 'error'); }
          else {
            location.href = `mailto:${form.dataset.email}?subject=${encodeURIComponent(`Nuevo proyecto — ${f.get('name')}`)}&body=${encodeURIComponent(text)}`;
            status(T('Abrimos tu aplicación de correo con el mensaje listo. Si no se abre, escríbenos a') + ' ' + form.dataset.email + '.', 'success');
          }
        } finally { sendBtn && (sendBtn.disabled = false); }
      }
    });
  }

  /* ---------- comentarios ---------- */
  $$('[data-comment-form]').forEach((cf) => {
    const fb = $('.form__feedback', cf);
    cf.addEventListener('submit', async (e) => {
      if (CFG.api === false) return;
      e.preventDefault();
      if (!cf.checkValidity()) { cf.reportValidity(); return; }
      const b = $('button[type=submit]', cf);
      b.disabled = true;
      fb.className = 'form__feedback'; fb.textContent = T('Enviando…');
      try {
        const res = await fetch('/api/comments', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(cf).entries()), _g: await guard.token('comments') }) });
        if (window.turnstile) try { window.turnstile.reset($('.cf-turnstile', cf)); } catch (x) { /* sin widget */ }
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(T(data.error || 'No pudimos enviar tu comentario. Intenta de nuevo.'));
        cf.reset();
        fb.className = 'form__feedback is-success';
        fb.textContent = data.pending ? T('Gracias. Tu comentario se publicará después de la revisión.') : T('Gracias por comentar.');
      } catch (err) { fb.className = 'form__feedback is-error'; fb.textContent = err.message; }
      finally { b.disabled = false; }
    });
  });

  /* ---------- consentimiento de cookies ---------- */
  const consent = (() => {
    const KEY = 'el-consent';
    let state = null;
    try { state = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { state = null; }
    const bar = $('[data-cookies]');
    const prefs = bar && $('[data-cookie-prefs]', bar);
    const listeners = [];
    const api = {
      get: (k) => !!(state && state[k]),
      decided: () => !!state,
      set(next) {
        state = { v: 1, analytics: !!next.analytics, media: !!next.media, ts: Date.now() };
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin almacenamiento */ }
        hide();
        listeners.forEach((fn) => fn(state));
      },
      on: (fn) => listeners.push(fn),
      open(showPrefs) {
        if (!bar) return;
        bar.hidden = false;
        $$('[data-consent]', bar).forEach((i) => { if (!i.disabled) i.checked = api.get(i.dataset.consent); });
        togglePrefs(!!showPrefs);
        if (anim) gsap.fromTo($('.cookies__inner', bar), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: 'expo.out' });
      },
    };
    function togglePrefs(show) {
      if (!prefs) return;
      prefs.hidden = !show;
      $('[data-cookie-save]', bar).hidden = !show;
    }
    function hide() {
      if (!bar || bar.hidden) return;
      if (anim) gsap.to($('.cookies__inner', bar), { y: 30, opacity: 0, duration: 0.4, ease: 'power2.in', onComplete: () => { bar.hidden = true; gsap.set($('.cookies__inner', bar), { clearProps: 'all' }); } });
      else bar.hidden = true;
    }
    if (bar) {
      bar.addEventListener('click', (e) => {
        if (e.target.closest('[data-cookie-accept]')) api.set({ analytics: true, media: true });
        if (e.target.closest('[data-cookie-reject]')) api.set({ analytics: false, media: false });
        if (e.target.closest('[data-cookie-toggle]')) togglePrefs(prefs.hidden);
        if (e.target.closest('[data-cookie-save]')) api.set(Object.fromEntries($$('[data-consent]', bar).filter((i) => !i.disabled).map((i) => [i.dataset.consent, i.checked])));
      });
      $$('[data-cookie-open]').forEach((b) => { b.hidden = false; b.addEventListener('click', () => api.open(true)); });
      if (!state && !CFG.preview) setTimeout(() => api.open(false), html.classList.contains('show-preloader') ? 3200 : 900);
    }
    window.ElementeConsent = api;
    return api;
  })();
  /* Estadísticas anónimas solo con consentimiento */
  const track = () => {
    if (CFG.preview || CFG.api === false || !consent.get('analytics')) return;
    const d = { p: location.pathname };
    try {
      /* Inicio de sesión (como GA: de dónde llega, en qué entra) y visitante nuevo; nada personal */
      if (!sessionStorage.getItem('el-s')) {
        sessionStorage.setItem('el-s', '1');
        d.s = 1;
        let host = '';
        try { host = document.referrer ? new URL(document.referrer).host : ''; } catch (e) { /* sin referencia */ }
        if (host && host !== location.host) d.r = document.referrer.slice(0, 300);
        const q = new URLSearchParams(location.search);
        if (q.get('utm_source')) d.us = q.get('utm_source').slice(0, 60);
        if (q.get('utm_medium')) d.um = q.get('utm_medium').slice(0, 60);
        if (q.get('gclid') && !d.um) { d.us = d.us || 'google'; d.um = 'cpc'; }
        if (q.get('fbclid') && !d.us) d.r = d.r || 'https://facebook.com/';
        if (!localStorage.getItem('el-u')) { localStorage.setItem('el-u', '1'); d.u = 1; }
      }
    } catch (e) { /* almacenamiento bloqueado: solo se cuenta la vista */ }
    const body = JSON.stringify(d);
    try { navigator.sendBeacon ? navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' })) : fetch('/api/track', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }); } catch (e) { /* sin red */ }
  };
  track();
  consent.on((s) => { if (s.analytics && !track.done) { track.done = true; track(); } });

  /* Etiquetas de Google (Ajustes → Google Analytics y Tag Manager): GA4, contenedor de Tag Manager y
     etiquetas extra (AW-, GT-, DC-). Se cargan solo si el visitante acepta las estadísticas.
     Modo de consentimiento de Google: todo denegado por defecto; la publicidad nunca se activa. */
  const ga = (() => {
    const ids = [CFG.ga, ...(CFG.gtags || [])].filter(Boolean);
    const gtm = CFG.gtm;
    if ((!ids.length && !gtm) || CFG.preview) return { event() {} };
    window.dataLayer = window.dataLayer || [];
    const gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    window.gtag = gtag;
    gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    let loaded = false;
    const script = (src) => { const s = d.createElement('script'); s.async = true; s.src = src; d.head.append(s); };
    const load = () => {
      gtag('consent', 'update', { analytics_storage: 'granted' });
      if (loaded) return;
      loaded = true;
      if (ids.length) {
        script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids[0])}`);
        gtag('js', new Date());
        ids.forEach((id) => gtag('config', id, { allow_google_signals: false, allow_ad_personalization_signals: false, language: CFG.lang || 'es' }));
      }
      if (gtm) {
        window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
        script(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
      }
    };
    if (consent.get('analytics')) load();
    consent.on((s) => (s.analytics ? load() : loaded && gtag('consent', 'update', { analytics_storage: 'denied' })));
    return {
      event: (name, params) => {
        if (!loaded || !consent.get('analytics')) return;
        if (ids.length) gtag('event', name, params || {});
        if (gtm) window.dataLayer.push({ event: name, ...(params || {}) });
      },
    };
  })();
  /* Conversiones: formularios enviados y clics en WhatsApp, correo o teléfono */
  if (CFG.gaEvents) {
    d.addEventListener('el:lead', (e) => ga.event('generate_lead', { form: (e.detail || {}).form || 'form', page_path: location.pathname }));
    d.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      const h = a.getAttribute('href') || '';
      const method = /^https:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(h) ? 'whatsapp' : /^mailto:/i.test(h) ? 'email' : /^tel:/i.test(h) ? 'phone' : '';
      if (method) ga.event('contact', { method, page_path: location.pathname });
    }, true);
  }

  /* Videos de YouTube/Vimeo: se cargan solo tras aceptar contenido externo */
  const loadEmbed = (box) => {
    if (box.querySelector('iframe')) return;
    const f = document.createElement('iframe');
    f.src = box.dataset.embed;
    f.allow = 'autoplay; fullscreen; picture-in-picture';
    f.allowFullscreen = true;
    f.title = 'Video';
    box.append(f);
  };
  $$('[data-embed]').forEach((box) => {
    $('[data-embed-play]', box).addEventListener('click', () => {
      if (consent.get('media')) loadEmbed(box);
      else { box.dataset.wantPlay = '1'; consent.open(true); }
    });
  });
  consent.on((s) => { if (s.media) $$('[data-embed][data-want-play]').forEach(loadEmbed); });

  /* ---------- videos: reproducción automática solo visibles ---------- */
  const autoVideos = $$('video[data-autoplay]');
  if (autoVideos.length) {
    if (reduce) autoVideos.forEach((v) => { v.controls = true; });
    else {
      const io = new IntersectionObserver((ens) => ens.forEach((en) => { if (en.isIntersecting) { const p = en.target.play(); p && p.catch(() => {}); } else en.target.pause(); }), { threshold: 0.2 });
      autoVideos.forEach((v) => io.observe(v));
    }
  }
  /* ---------- fondo en video del banner principal: solo si está visible, sin «ahorro de datos» ni movimiento reducido ---------- */
  $$('video[data-bgvideo]').forEach((v) => {
    const box = v.closest('.wh__bg');
    const saveData = navigator.connection && navigator.connection.saveData;
    const deskOnly = box && box.classList.contains('wh__bg--desk');
    if (reduce || saveData || (deskOnly && matchMedia('(max-width: 760px)').matches)) return;
    v.preload = 'auto';
    if (v.dataset.speed) v.playbackRate = Number(v.dataset.speed) || 1;
    v.addEventListener('playing', () => box && box.classList.add('is-playing'), { once: true });
    const play = () => { const p = v.play(); p && p.catch(() => {}); };
    new IntersectionObserver((ens) => ens.forEach((en) => (en.isIntersecting ? play() : v.pause())), { threshold: 0.05 }).observe(v);
    document.addEventListener('visibilitychange', () => { if (document.hidden) v.pause(); else if (v.getBoundingClientRect().bottom > 0) play(); });
  });
  /* Portada de proyecto: video al pasar el cursor */
  if (fine && !reduce) {
    $$('[data-hover-play]').forEach((v) => {
      const card = v.closest('.pfc');
      card.addEventListener('mouseenter', () => { const p = v.play(); card.classList.add('is-playing'); p && p.catch(() => card.classList.remove('is-playing')); });
      card.addEventListener('mouseleave', () => { v.pause(); card.classList.remove('is-playing'); });
    });
  }

  /* ---------- portafolio: vista cuadrícula / lista ---------- */
  $$('[data-pf-views]').forEach((group) => {
    const gridEl = $('.pf-grid[data-view]');
    if (!gridEl) return;
    group.hidden = false;
    let saved; try { saved = localStorage.getItem('el-pf-view'); } catch (e) { saved = null; }
    const setView = (v, animate) => {
      gridEl.dataset.view = v;
      $$('[data-view]', group).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
      try { localStorage.setItem('el-pf-view', v); } catch (e) { /* sin almacenamiento */ }
      if (animate && anim) { gsap.fromTo($$('.pfc:not([hidden])', gridEl), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.05, ease: 'expo.out' }); ScrollTrigger.refresh(); }
    };
    if (saved === 'grid' || saved === 'list') setView(saved);
    group.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view, true); });
  });

  /* ---------- mockups con efectos ---------- */
  $$('[data-rotate]').forEach((el) => {
    const isCard = el.classList.contains('mock__card');
    let ry = isCard ? -24 : -32, rx = isCard ? 8 : -14, vy = 0, drag = null, visible = false;
    const spin = el.hasAttribute('data-spin') && !reduce;
    const apply = () => { el.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; };
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(el);
    el.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ry, rx }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      vy = (drag.ry + dx * 0.45 - ry);
      ry = drag.ry + dx * 0.45;
      rx = Math.max(-40, Math.min(40, drag.rx - dy * 0.3));
      apply();
    });
    const end = () => { drag = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.tabIndex = 0;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', T('Objeto 3D: arrástralo o usa las flechas para girarlo'));
    el.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { ry -= 15; apply(); } if (e.key === 'ArrowRight') { ry += 15; apply(); } });
    const tick = () => {
      if (visible && !drag) { vy *= 0.94; ry += (spin ? 0.35 : 0) + vy * 0.15; apply(); }
      requestAnimationFrame(tick);
    };
    apply();
    requestAnimationFrame(tick);
  });
  if (fine && !reduce) {
    $$('.mock--fx-tilt').forEach((m) => {
      const target = $('[data-mock-target]', m);
      const layers = $$('[data-depth]', m);
      m.addEventListener('pointermove', (e) => {
        const r = m.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        if (layers.length) layers.forEach((l) => { const d = Number(l.dataset.depth); l.style.transform = `translate3d(${px * d * 1.4}px,${py * d * 1.4}px,0)`; });
        if (target) target.style.transform = `rotateY(${px * 18}deg) rotateX(${-py * 14}deg)`;
      });
      m.addEventListener('pointerleave', () => { if (target) target.style.transform = ''; layers.forEach((l) => { l.style.transform = ''; }); });
    });
  }
  $$('[data-compare]').forEach((c) => {
    const input = $('input', c);
    input.addEventListener('input', () => c.style.setProperty('--pos', `${input.value}%`));
  });

  /* ---------- portada de ventas: palabra que rota sincronizada con la ilustración ---------- */
  $$('[data-rotator]').forEach((rot) => {
    const words = $$('.wh__word', rot);
    if (words.length < 2 || reduce) return;
    const hero = rot.closest('.wh');
    const screens = hero ? $$('[data-rotator-stage] .wh__screen', hero) : [];
    const ms = Number(rot.dataset.interval) || 2600;
    let k = 0;
    let timer = null;
    const step = () => {
      const prev = words[k];
      prev.classList.remove('is-active');
      prev.classList.add('is-out');
      setTimeout(() => prev.classList.remove('is-out'), 750);
      k = (k + 1) % words.length;
      words[k].classList.add('is-active');
      screens.forEach((sc, j) => sc.classList.toggle('is-active', j === k % screens.length));
      rot.dispatchEvent(new CustomEvent('rotate', { detail: words[k] }));
    };
    const start = () => { if (!timer) timer = setInterval(step, ms); };
    const stop = () => { clearInterval(timer); timer = null; };
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    start();
  });

  /* ---------- carriles horizontales con flechas (categorías, tendencias, franjas) ---------- */
  const initRail = (r) => {
    if (r.dataset.railReady) return;
    r.dataset.railReady = '1';
    const track = $('[data-rail-track]', r);
    const prev = $('[data-rail-prev]', r);
    const next = $('[data-rail-next]', r);
    const update = () => {
      const max = track.scrollWidth - track.clientWidth;
      const p = track.scrollLeft > 4;
      const n = track.scrollLeft < max - 4;
      r.classList.toggle('can-prev', p);
      r.classList.toggle('can-next', n);
      prev.disabled = !p;
      next.disabled = !n;
    };
    const go = (dir) => track.scrollBy({ left: dir * Math.max(160, track.clientWidth * 0.8), behavior: reduce ? 'auto' : 'smooth' });
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    track.addEventListener('scroll', update, { passive: true });
    /* rueda vertical del ratón → desplazamiento horizontal mientras haya recorrido */
    track.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = track.scrollWidth - track.clientWidth;
      if ((e.deltaY > 0 && track.scrollLeft >= max - 1) || (e.deltaY < 0 && track.scrollLeft <= 0)) return;
      e.preventDefault();
      track.scrollLeft += e.deltaY;
    }, { passive: false });
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(track);
    addEventListener('resize', update);
    const active = $('.is-active', track);
    if (active && active.offsetLeft + active.offsetWidth > track.clientWidth) track.scrollLeft = active.offsetLeft - track.clientWidth / 2 + active.offsetWidth / 2;
    update();
    setTimeout(update, 600);
  };
  $$('[data-rail]').forEach(initRail);

  /* ---------- radar de noticias: filtros, búsqueda y paginación sin recargar ---------- */
  const radar = $('[data-news]');
  if (radar && radar.dataset.api === '1' && CFG.api !== false) {
    const gridEl = $('[data-news-grid]', radar);
    const more = $('[data-news-more]', radar);
    const empty = $('[data-news-empty]', radar);
    const count = $('[data-news-count]', radar);
    const best = $$('.nw-best', radar);
    const form = $('[data-news-form]');
    const qs = new URLSearchParams(location.search);
    const st = { q: qs.get('q') || '', cat: qs.get('cat') || '', tag: qs.get('tag') || '', lang: qs.get('lang') || '', type: qs.get('type') || '', level: qs.get('level') || '', net: qs.get('net') || '', sort: qs.get('sort') || '', page: Number(qs.get('page')) || 1 };
    let ctrl = null;
    const params = (withPage) => Object.entries({ ...st, page: withPage ? st.page : '' }).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const paint = () => {
      $$('[data-news-cat]', radar).forEach((a) => a.classList.toggle('is-active', a.dataset.newsCat === st.cat));
      $$('[data-news-lang]', radar).forEach((a) => a.classList.toggle('is-active', a.dataset.newsLang === st.lang));
      $$('[data-news-tag]', radar).forEach((a) => a.classList.toggle('is-active', a.dataset.newsTag === st.tag));
      $$('[data-news-filter]', radar).forEach((s) => { s.value = st[s.name] || ''; });
      best.forEach((b) => { b.hidden = !!(st.q || st.cat || st.tag || st.lang || st.type || st.level || st.net); });
    };
    async function load(append) {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      if (!append) gridEl.classList.add('is-loading');
      try {
        const res = await fetch(`/api/news?${params(true)}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || 'error');
        const before = gridEl.children.length;
        if (append) gridEl.insertAdjacentHTML('beforeend', data.html);
        else gridEl.innerHTML = data.html;
        empty.hidden = data.total > 0;
        if (!data.total) empty.textContent = T('Aún no hay publicaciones con estos filtros. El radar se actualiza cada hora.');
        more.hidden = !(data.pages > st.page);
        count.textContent = `${data.total} ${T('resultados')}`;
        if (anim) gsap.fromTo([...gridEl.children].slice(append ? before : 0), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.03, ease: 'expo.out' });
        const q = params(false);
        history.replaceState(null, '', `noticias.html${q ? `?${q}` : ''}`);
        if (anim) ScrollTrigger.refresh();
      } catch (e) {
        if (e.name !== 'AbortError') { empty.hidden = false; empty.textContent = T('No se pudo cargar el radar. Inténtalo de nuevo.'); }
      } finally { gridEl.classList.remove('is-loading'); }
    }
    const apply = (patch) => { Object.assign(st, patch, { page: 1 }); paint(); load(false); };
    radar.addEventListener('click', (e) => {
      const c = e.target.closest('[data-news-cat]');
      const l = e.target.closest('[data-news-lang]');
      const tg = e.target.closest('[data-news-tag]');
      if (tg) { e.preventDefault(); apply({ tag: st.tag === tg.dataset.newsTag ? '' : tg.dataset.newsTag }); }
      const m = e.target.closest('[data-news-more]');
      if (c) { e.preventDefault(); apply({ cat: c.dataset.newsCat }); }
      if (l) { e.preventDefault(); apply({ lang: l.dataset.newsLang }); }
      if (m) { e.preventDefault(); st.page += 1; load(true); }
    });
    $$('[data-news-filter]', radar).forEach((s) => s.addEventListener('change', () => apply({ [s.name]: s.value })));
    if (form) {
      const input = $('input[name=q]', form);
      let t;
      form.addEventListener('submit', (e) => { e.preventDefault(); apply({ q: input.value.trim() }); radar.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); });
      input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => apply({ q: input.value.trim() }), 420); });
    }
    paint();
    if (!gridEl.children.length) load(false);
  }

  /* ---------- radar: reproductor de videos (YouTube, TikTok, Instagram, Vimeo) sin API ---------- */
  const player = $('[data-news-player]');
  if (player) {
    const frame = $('[data-player-frame]', player);
    const note = $('[data-player-note]', player);
    const EMBED = {
      yt: (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`,
      tt: (id) => `https://www.tiktok.com/player/v1/${id}?autoplay=1&description=1&music_info=1&rel=0`,
      ig: (id) => `https://www.instagram.com/p/${id}/embed/captioned/`,
      vm: (id) => `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1`,
    };
    let current = null;
    const mount = () => {
      if (!current) return;
      const pv = current.slice(0, 2);
      const id = current.slice(3);
      if (!EMBED[pv] || !/^[\w-]{3,40}$/.test(id)) return;
      note.hidden = true;
      const f = document.createElement('iframe');
      f.src = EMBED[pv](id);
      f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write';
      f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.title = $('[data-player-title]', player).textContent || 'Video';
      frame.replaceChildren(f);
    };
    const reset = () => { frame.replaceChildren(); current = null; html.classList.remove('has-player'); };
    const close = () => { reset(); if (player.open) player.close(); else player.removeAttribute('open'); };
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-news-play]');
      if (!b) return;
      e.preventDefault();
      current = b.dataset.newsPlay;
      const pv = current.slice(0, 2);
      player.dataset.kind = pv;
      player.classList.toggle('is-vertical', pv === 'tt' || pv === 'ig');
      $('[data-player-title]', player).textContent = b.dataset.title || '';
      $('[data-player-src]', player).href = b.dataset.href || '#';
      frame.replaceChildren();
      /* cuenta como clic para el aprendizaje del radar */
      try { if (b.dataset.href && navigator.sendBeacon) navigator.sendBeacon(b.dataset.href); } catch (err) { /* sin beacon */ }
      if (typeof player.showModal === 'function') player.showModal(); else player.setAttribute('open', '');
      html.classList.add('has-player');
      if (consent.get('media')) mount();
      else note.hidden = false;
    });
    $('[data-player-consent]', player).addEventListener('click', () => { consent.set({ analytics: consent.get('analytics'), media: true }); mount(); });
    $('[data-player-close]', player).addEventListener('click', close);
    player.addEventListener('click', (e) => { if (e.target === player) close(); });
    player.addEventListener('close', reset);
  }

  /* =========================================================
     Efectos creativos: partículas, profundidad con mouse, foco de luz,
     Sky Box 3D, mapa de calor y cursor ojo. Se pausan fuera de pantalla
     y respetan «reducir movimiento».
     ========================================================= */
  const inView = (el, cb) => { if (!('IntersectionObserver' in window)) { cb(true); return; } new IntersectionObserver((ents) => ents.forEach((e) => cb(e.isIntersecting)), { rootMargin: '120px' }).observe(el); };
  const DPR = Math.min(2, window.devicePixelRatio || 1);

  /* --- partículas interactivas (constelación que reacciona al cursor) --- */
  $$('[data-particles]').forEach((cv) => {
    const host = cv.parentElement;
    const ctx = cv.getContext('2d');
    const density = Number(cv.dataset.density) || 1;
    let W = 0, H = 0, pts = [], running = false, raf = 0;
    const mouse = { x: -9999, y: -9999, on: false };
    const COLORS = ['0,229,227', '63,169,255', '191,252,251'];
    const size = () => {
      const r = host.getBoundingClientRect();
      W = r.width; H = r.height;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const n = Math.min(150, Math.round((W * H) / 11000 * density));
      pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: Math.random() * 1.6 + 0.6, c: COLORS[Math.random() < 0.7 ? 0 : Math.random() < 0.6 ? 1 : 2] }));
    };
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      for (const p of pts) {
        if (!reduce) {
          if (mouse.on) {
            const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
            if (d2 < 22000 && d2 > 1) { const f = (22000 - d2) / 22000 * 0.6; const d = Math.sqrt(d2); p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
          }
          p.vx *= 0.96; p.vy *= 0.96;
          p.vx += (Math.random() - 0.5) * 0.03; p.vy += (Math.random() - 0.5) * 0.03;
          p.x += p.vx + 0.05; p.y += p.vy;
          if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
        }
      }
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j]; const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
          if (d2 < 12000) { ctx.strokeStyle = `rgba(0,229,227,${(1 - d2 / 12000) * 0.22})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        }
        if (mouse.on) {
          const dx = a.x - mouse.x, dy = a.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < 30000) { ctx.strokeStyle = `rgba(127,252,251,${(1 - d2 / 30000) * 0.55})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); }
        }
        ctx.fillStyle = `rgba(${a.c},.85)`; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.283); ctx.fill();
      }
    };
    const loop = () => { draw(); raf = running ? requestAnimationFrame(loop) : 0; };
    const start = () => { if (running || reduce) return; running = true; raf = requestAnimationFrame(loop); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    host.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; }, { passive: true });
    host.addEventListener('pointerleave', () => { mouse.on = false; });
    host.addEventListener('pointerdown', (e) => { const r = cv.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; pts.forEach((p) => { const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy) || 1; if (d < 260) { p.vx += (dx / d) * (260 - d) / 40; p.vy += (dy / d) * (260 - d) / 40; } }); });
    size(); draw();
    if ('ResizeObserver' in window) new ResizeObserver(() => { size(); draw(); }).observe(host);
    inView(host, (v) => (v ? start() : stop()));
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  });

  /* --- profundidad con el mouse: cada capa se desplaza según su data-depth --- */
  if (fine && !reduce) $$('[data-depth-scene]').forEach((scene) => {
    const area = scene.closest('section') || scene;
    const layers = [...scene.children].map((el, k) => ({ el, d: Number(el.dataset.depth) || 10 + (k % 3) * 8 }));
    area.addEventListener('pointermove', (e) => {
      const r = area.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width - 0.5, my = (e.clientY - r.top) / r.height - 0.5;
      layers.forEach(({ el, d }) => { el.style.translate = `${(-mx * d).toFixed(1)}px ${(-my * d).toFixed(1)}px`; });
    }, { passive: true });
    area.addEventListener('pointerleave', () => layers.forEach(({ el }) => { el.style.translate = '0 0'; }));
  });

  /* --- foco de luz que sigue al cursor en las tarjetas --- */
  if (fine) $$('[data-spotlight]').forEach((card) => card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true }));

  /* --- Elemente Sky Box: la cámara gira con el scroll y se inclina con el mouse --- */
  $$('[data-sky]').forEach((sky) => {
    const box = $('[data-sky-box]', sky);
    const sticky = $('.sky__sticky', sky);
    if (!box) return;
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    let mx = 0, my = 0, tx = 0, ty = 0, running = false, raf = 0;
    if (reduce) { sticky.style.setProperty('--copy', 1); return; }
    const frame = () => {
      const r = sky.getBoundingClientRect();
      const total = Math.max(1, r.height - innerHeight);
      const p = clamp01(-r.top / total);
      const e = ease(clamp01(p / 0.72));
      mx += (tx - mx) * 0.08; my += (ty - my) * 0.08;
      box.style.setProperty('--rx', `${(lerp(54, 6, e) + my * 9).toFixed(2)}deg`);
      box.style.setProperty('--ry', `${(mx * 14).toFixed(2)}deg`);
      box.style.setProperty('--rz', `${lerp(-17, 0, e).toFixed(2)}deg`);
      box.style.setProperty('--sc', lerp(0.56, 0.9, e).toFixed(3));
      box.style.setProperty('--ty', `${(lerp(-4, -10, e) - clamp01((p - 0.5) / 0.25) * 8).toFixed(2)}vh`);
      sticky.style.setProperty('--copy', clamp01((p - 0.5) / 0.25).toFixed(3));
      raf = running ? requestAnimationFrame(frame) : 0;
    };
    sky.addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
    inView(sky, (v) => { if (v && !running) { running = true; raf = requestAnimationFrame(frame); } else if (!v) { running = false; cancelAnimationFrame(raf); } });
    frame();
  });

  /* --- mapa de calor: acumula «atención» donde pasa el cursor y la pinta con los colores de Elemente --- */
  $$('[data-heatmap]').forEach((stage) => {
    const cv = $('.hm__canvas', stage);
    const ctx = cv.getContext('2d');
    const SCALE = 4;
    let W = 0, H = 0, buf = null, img = null, running = false, raf = 0, last = 0;
    const stops = [[0, [5, 13, 24, 0]], [0.18, [15, 50, 83, 150]], [0.42, [0, 78, 140, 215]], [0.7, [0, 229, 227, 235]], [1, [233, 255, 254, 255]]];
    const LUT = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const [t0, c0] = stops[k], [t1, c1] = stops[k + 1]; const f = (t - t0) / (t1 - t0 || 1);
      for (let c = 0; c < 4; c++) LUT[i * 4 + c] = c0[c] + (c1[c] - c0[c]) * Math.max(0, Math.min(1, f));
    }
    const size = () => {
      const r = stage.getBoundingClientRect();
      W = Math.max(40, Math.round(r.width / SCALE)); H = Math.max(30, Math.round(r.height / SCALE));
      cv.width = W; cv.height = H; buf = new Float32Array(W * H); img = ctx.createImageData(W, H);
    };
    const add = (x, y, rad, amt) => {
      const r = Math.ceil(rad), x0 = Math.round(x), y0 = Math.round(y), r2 = rad * rad;
      for (let j = -r; j <= r; j++) { const yy = y0 + j; if (yy < 0 || yy >= H) continue; for (let i = -r; i <= r; i++) { const xx = x0 + i; if (xx < 0 || xx >= W) continue; const d2 = i * i + j * j; if (d2 > r2) continue; const k = yy * W + xx; buf[k] = Math.min(1.25, buf[k] + amt * Math.exp(-d2 / (r2 * 0.35))); } }
    };
    const paint = () => {
      const d = img.data;
      for (let k = 0; k < buf.length; k++) { const v = Math.min(255, Math.round(Math.min(1, buf[k]) * 255)) * 4; d[k * 4] = LUT[v]; d[k * 4 + 1] = LUT[v + 1]; d[k * 4 + 2] = LUT[v + 2]; d[k * 4 + 3] = LUT[v + 3]; }
      ctx.putImageData(img, 0, 0);
    };
    /* «visitantes» simulados: miran el titular, el botón y el formulario */
    const HOT = [[0.5, 0.36, 0.35], [0.5, 0.5, 0.3], [0.5, 0.64, 0.25], [0.3, 0.22, 0.1], [0.72, 0.78, 0.08]];
    const gaze = { x: 0.5, y: 0.4, tx: 0.5, ty: 0.4, t: 0 };
    const pick = () => { let r = Math.random(), acc = 0; for (const [x, y, w] of HOT) { acc += w; if (r <= acc) return [x + (Math.random() - 0.5) * 0.25, y + (Math.random() - 0.5) * 0.08]; } return [Math.random(), Math.random()]; };
    const seed = () => { for (let n = 0; n < 220; n++) { const [x, y] = pick(); add(x * W, y * H, 5 + Math.random() * 7, 0.3); } };
    let pointer = null;
    stage.addEventListener('pointermove', (e) => { const r = stage.getBoundingClientRect(); pointer = { x: (e.clientX - r.left) / SCALE, y: (e.clientY - r.top) / SCALE }; last = performance.now(); }, { passive: true });
    stage.addEventListener('pointerleave', () => { pointer = null; });
    stage.addEventListener('pointerdown', (e) => { const r = stage.getBoundingClientRect(); add((e.clientX - r.left) / SCALE, (e.clientY - r.top) / SCALE, 12, 0.9); });
    const loop = () => {
      for (let k = 0; k < buf.length; k++) buf[k] *= 0.996;
      if (pointer) add(pointer.x, pointer.y, 9, 0.16);
      else if (performance.now() - last > 1200) {
        if (--gaze.t <= 0) { [gaze.tx, gaze.ty] = pick(); gaze.t = 40 + Math.random() * 60; }
        gaze.x += (gaze.tx - gaze.x) * 0.06; gaze.y += (gaze.ty - gaze.y) * 0.06;
        add(gaze.x * W, gaze.y * H, 7, 0.1);
      }
      paint();
      raf = running ? requestAnimationFrame(loop) : 0;
    };
    size(); seed(); paint();
    if ('ResizeObserver' in window) new ResizeObserver(() => { size(); seed(); paint(); }).observe(stage);
    if (reduce) return;
    inView(stage, (v) => { if (v && !running) { running = true; raf = requestAnimationFrame(loop); } else if (!v) { running = false; cancelAnimationFrame(raf); } });
  });

  /* ---------- 404: el ojo sigue al puntero ---------- */
  const iris = $('[data-eye-iris]');
  if (iris && fine && !reduce) {
    addEventListener('mousemove', (e) => {
      const x = (e.clientX / innerWidth - 0.5) * 2, y = (e.clientY / innerHeight - 0.5) * 2;
      iris.setAttribute('cx', String(60 + x * 22));
      iris.setAttribute('cy', String(32 + y * 8));
    });
  }

  /* ============================================================
     HERO — slider cinematográfico
     ============================================================ */
  const hero = $('[data-hero]');
  let heroIntro = () => {};
  let heroPrepare = () => {};
  let heroLoad = Promise.resolve();
  let heroProgress = 1;
  if (hero) {
    const slides = $$('.hero__slide', hero);
    const dots = $$('.hero__dot', hero);
    const imgs = $$('.hero__img', hero);
    const canvas = $('.hero__canvas', hero);
    const countEl = $('[data-count]', hero);
    const toggle = $('[data-toggle]', hero);
    const stage = $('.hero__stage', hero);
    if (stage && !reduce) stage.setAttribute('aria-live', 'off');
    const n = slides.length, DURATION = Number(hero.dataset.autoplay) || 7, TRANSITION = Number(hero.dataset.transition) || 1.7;
    let index = 0, gl = null, autoplay = !reduce, timer = null, barTween = null, inView = true;
    const splits = [];

    if (anim && on('webgl') && window.HeroGL && canvas) {
      const size = innerWidth * Math.min(devicePixelRatio || 1, 1.5) > 1400 ? 1920 : 1280;
      const srcs = imgs.map((im) => im.getAttribute('src').replace(/-(640|1280|1920)\.webp$/, `-${size}.webp`));
      heroProgress = 0;
      gl = window.HeroGL(canvas, srcs, (p) => (heroProgress = p));
      if (gl) {
        heroLoad = gl.ready.then(() => hero.classList.add('is-gl')).catch(() => { gl = null; heroProgress = 1; });
        addEventListener('resize', () => gl && gl.resize());
      } else heroProgress = 1;
    }

    const setFocusable = (slide, on) => $$('a,button', slide).forEach((el) => (on ? el.removeAttribute('tabindex') : el.setAttribute('tabindex', '-1')));

    function slideIn(i, delay = 0) {
      const s = slides[i], sp = splits[i];
      if (!anim || !sp) return;
      const tl = gsap.timeline({ delay });
      tl.fromTo($('.hero__eyebrow-line', s), { scaleX: 0 }, { scaleX: 1, duration: 1, ease: 'expo.inOut' })
        .fromTo($$('.hero__eyebrow > span:not(.hero__eyebrow-line)', s), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.08, ease: 'expo.out' }, '<.1')
        .fromTo(sp.words, { yPercent: 115, rotate: 4 }, { yPercent: 0, rotate: 0, duration: 1.3, stagger: 0.045, ease: 'expo.out' }, '<.05')
        .fromTo($('.hero__text', s), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out' }, '<.35')
        .fromTo($('.hero__cta', s), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out' }, '<.12');
      return tl;
    }
    function slideOut(i) {
      const s = slides[i], sp = splits[i];
      if (!anim || !sp) { s.classList.remove('is-leaving'); return; }
      s.classList.add('is-leaving');
      gsap.timeline({ onComplete: () => s.classList.remove('is-leaving') })
        .to(sp.words, { yPercent: -115, duration: 0.7, stagger: 0.018, ease: 'power3.in' })
        .to([$('.hero__text', s), $('.hero__cta', s), $('.hero__eyebrow', s)], { opacity: 0, y: -16, duration: 0.5, ease: 'power2.in' }, '<')
        .set($('.hero__eyebrow', s), { clearProps: 'all' });
    }
    function rollCount(i) {
      if (!countEl) return;
      if (!anim) { countEl.textContent = pad(i + 1); return; }
      gsap.timeline()
        .to(countEl, { yPercent: -100, duration: 0.4, ease: 'power3.in' })
        .add(() => (countEl.textContent = pad(i + 1)))
        .fromTo(countEl, { yPercent: 100 }, { yPercent: 0, duration: 0.6, ease: 'expo.out' });
    }
    function startBar() {
      barTween && barTween.kill();
      clearTimeout(timer);
      dots.forEach((dt, k) => { const bar = $('.hero__dot-bar i', dt); if (anim) gsap.set(bar, { scaleX: 0 }); dt.classList.toggle('is-done', k < index); });
      if (!autoplay) return;
      if (anim) {
        barTween = gsap.to($('.hero__dot-bar i', dots[index]), { scaleX: 1, duration: DURATION, ease: 'none', onComplete: () => go(index + 1, 1) });
        if (!inView || d.hidden) barTween.pause();
      } else {
        timer = setTimeout(() => go(index + 1, 1), DURATION * 1000);
      }
    }
    function go(i, dir) {
      i = (i + n) % n;
      if (i === index) return;
      const prev = index;
      index = i;
      if (dir === undefined) dir = i > prev ? 1 : -1;
      slides[prev].classList.remove('is-active');
      slides[prev].setAttribute('aria-hidden', 'true');
      setFocusable(slides[prev], false);
      slideOut(prev);
      slides[i].classList.add('is-active');
      slides[i].removeAttribute('aria-hidden');
      setFocusable(slides[i], true);
      dots.forEach((dt, k) => { dt.classList.toggle('is-active', k === i); k === i ? dt.setAttribute('aria-current', 'true') : dt.removeAttribute('aria-current'); });
      rollCount(i);
      if (gl && hero.classList.contains('is-gl')) gl.goTo(i, dir, TRANSITION);
      imgs.forEach((im, k) => im.classList.toggle('is-active', k === i));
      if (anim && !(gl && hero.classList.contains('is-gl'))) {
        gsap.fromTo(imgs[i], { clipPath: dir > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)', zIndex: 2 }, { clipPath: 'inset(0 0% 0 0%)', duration: 1.4, ease: 'expo.inOut', onComplete: () => gsap.set(imgs[i], { clearProps: 'clipPath,zIndex' }) });
      }
      slideIn(i, anim ? 0.45 : 0);
      startBar();
    }
    dots.forEach((dt) => dt.addEventListener('click', () => go(Number(dt.dataset.goto))));
    $('[data-prev]', hero).addEventListener('click', () => go(index - 1, -1));
    $('[data-next]', hero).addEventListener('click', () => go(index + 1, 1));
    const setAuto = (on) => {
      autoplay = on;
      toggle.setAttribute('aria-pressed', String(!on));
      toggle.setAttribute('aria-label', on ? T('Pausar presentación') : T('Reanudar presentación'));
      if (stage) stage.setAttribute('aria-live', on ? 'off' : 'polite');
      startBar();
    };
    toggle.addEventListener('click', () => setAuto(!autoplay));
    if (reduce) setAuto(false);
    hero.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1, 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1, -1); }
    });
    let sx = null, sy = null;
    hero.addEventListener('pointerdown', (e) => { if (e.target.closest('a,button')) return; sx = e.clientX; sy = e.clientY; });
    hero.addEventListener('pointerup', (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      sx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    });
    const pauseState = () => {
      if (barTween) (inView && !d.hidden ? barTween.resume() : barTween.pause());
      gl && gl.setVisible(inView && !d.hidden);
    };
    new IntersectionObserver(([en]) => { inView = en.isIntersecting; body.classList.toggle('hero-in-view', en.intersectionRatio > 0.35); pauseState(); }, { threshold: [0, 0.35, 0.6] }).observe(hero);
    d.addEventListener('visibilitychange', pauseState);

    if (anim) {
      // Divide los titulares (tras cargar las fuentes); quedan ocultos hasta la intro.
      heroPrepare = () => slides.forEach((s, i) => {
        splits[i] = SplitText.create($('.hero__title', s), { type: 'lines,words', mask: 'lines', linesClass: 'split-line' });
        if (i === 0) gsap.set(splits[i].words, { yPercent: 115 });
        gsap.set([$('.hero__text', s), $('.hero__cta', s)], { opacity: 0 });
        gsap.set($('.hero__eyebrow-line', s), { scaleX: 0 });
      });
      heroIntro = () => {
        slideIn(0, 0.15);
        gsap.from('.hero__ui', { opacity: 0, y: 30, duration: 1.2, delay: 0.7, ease: 'expo.out' });
        gsap.from('.hero__badge', { opacity: 0, scale: 0.6, duration: 1.4, delay: 0.9, ease: 'expo.out' });
        gsap.from('.hero__media', { scale: 1.18, duration: 2.4, ease: 'expo.out' });
        startBar();
      };
      // Capas con profundidad que responden al puntero (estilo slider por capas).
      if (fine) {
        const lens = $('.hero__lens', hero), coords = $('[data-lens-coords]', hero);
        const lx = gsap.quickTo(lens, 'x', { duration: 0.6, ease: 'power3' }), ly = gsap.quickTo(lens, 'y', { duration: 0.6, ease: 'power3' });
        const stx = gsap.quickTo('.hero__stage', 'x', { duration: 1.2, ease: 'power3' }), sty = gsap.quickTo('.hero__stage', 'y', { duration: 1.2, ease: 'power3' });
        const bx = gsap.quickTo('.hero__badge', 'x', { duration: 1.4, ease: 'power3' }), by = gsap.quickTo('.hero__badge', 'y', { duration: 1.4, ease: 'power3' });
        hero.addEventListener('mouseenter', () => hero.classList.add('is-hover'));
        hero.addEventListener('mouseleave', () => { hero.classList.remove('is-hover'); stx(0); sty(0); bx(0); by(0); gl && gl.setMouse(0, 0); });
        hero.addEventListener('mousemove', (e) => {
          const r = hero.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
          lx(e.clientX - r.left); ly(e.clientY - r.top);
          coords.textContent = `X ${px.toFixed(2)} · Y ${py.toFixed(2)}`;
          const nx = px * 2 - 1, ny = py * 2 - 1;
          stx(nx * -12); sty(ny * -8); bx(nx * 22); by(ny * 18);
          gl && gl.setMouse(nx, -ny);
        });
      }
    } else {
      heroIntro = () => startBar();
    }
  }

  /* Sin capa de movimiento: listo. */
  if (!anim) { hero && heroIntro(); html.classList.add('is-ready'); if (LAB) labHud(); return; }

  /* ============================================================
     CAPA DE MOVIMIENTO
     ============================================================ */
  if (on('smoothScroll') && window.Lenis) {
    lenis = new window.Lenis({ lerp: 0.095, smoothWheel: true, wheelMultiplier: 1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  addEventListener('pageshow', (e) => { if (e.persisted) { lenis && lenis.start(); resetCurtain(); } });

  /* ---------- cursor ---------- */
  const cursor = $('.cursor');
  if (fine && cursor && on('cursor')) {
    const dot = $('.cursor__dot', cursor), ring = $('.cursor__ring', cursor), label = $('.cursor__label', cursor);
    const dx = gsap.quickTo(dot, 'x', { duration: 0.12, ease: 'power3' }), dy = gsap.quickTo(dot, 'y', { duration: 0.12, ease: 'power3' });
    const rx = gsap.quickTo(ring, 'x', { duration: 0.55, ease: 'power3' }), ry = gsap.quickTo(ring, 'y', { duration: 0.55, ease: 'power3' });
    gsap.set([dot, ring], { x: innerWidth / 2, y: innerHeight / 2 });
    addEventListener('mousemove', (e) => { dx(e.clientX); dy(e.clientY); rx(e.clientX); ry(e.clientY); cursor.classList.remove('is-hidden'); }, { passive: true });
    d.addEventListener('mouseleave', () => cursor.classList.add('is-hidden'));
    addEventListener('mousedown', () => cursor.classList.add('is-down'));
    addEventListener('mouseup', () => cursor.classList.remove('is-down'));
    /* cursor ojo: el iris mira hacia donde te mueves y parpadea al hacer clic (y de vez en cuando) */
    if (cursor.classList.contains('cursor--eye')) {
      const iris = $('.eye__iris', cursor);
      let lx = innerWidth / 2, ly = innerHeight / 2, ix = 0, iy = 0, vx = 0, vy = 0, eraf = 0;
      const tick = () => {
        const m = Math.hypot(vx, vy);
        const k = Math.min(1, m / 16);
        const gx = m ? (vx / m) * 7.5 * k : 0, gy = m ? (vy / m) * 4.5 * k : 0;
        ix += (gx - ix) * 0.22; iy += (gy - iy) * 0.22; vx *= 0.82; vy *= 0.82;
        iris.setAttribute('transform', `translate(${ix.toFixed(2)} ${iy.toFixed(2)})`);
        eraf = Math.abs(ix) + Math.abs(iy) > 0.04 || m > 0.4 ? requestAnimationFrame(tick) : 0;
      };
      addEventListener('mousemove', (e) => { vx = e.clientX - lx; vy = e.clientY - ly; lx = e.clientX; ly = e.clientY; if (!eraf) eraf = requestAnimationFrame(tick); }, { passive: true });
      const blink = () => { cursor.classList.add('is-blink'); setTimeout(() => cursor.classList.remove('is-blink'), 140); };
      addEventListener('mousedown', blink);
      const idle = () => setTimeout(() => { if (!document.hidden && !reduce) blink(); idle(); }, 2600 + Math.random() * 3800);
      idle();
    }
    d.addEventListener('mouseover', (e) => {
      const lab = e.target.closest('[data-cursor]');
      const link = e.target.closest('a,button,summary,label,select,input,textarea,[data-goto]');
      cursor.classList.toggle('has-label', !!lab);
      cursor.classList.toggle('is-link', !!link && !lab);
      if (lab) label.textContent = lab.dataset.cursor;
    });
  }

  /* ---------- botones magnéticos ---------- */
  if (fine && on('magnetic')) {
    $$('[data-magnetic]').forEach((el) => {
      const k = parseFloat(el.dataset.magnetic) || 0.25;
      const xTo = gsap.quickTo(el, 'x', { duration: 0.8, ease: 'elastic.out(1,.4)' }), yTo = gsap.quickTo(el, 'y', { duration: 0.8, ease: 'elastic.out(1,.4)' });
      el.addEventListener('mousemove', (e) => { const r = el.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * k); yTo((e.clientY - r.top - r.height / 2) * k); });
      el.addEventListener('mouseleave', () => { xTo(0); yTo(0); });
    });
    $$('[data-tilt]').forEach((el) => {
      const rX = gsap.quickTo(el, 'rotationX', { duration: 0.8, ease: 'power3' }), rY = gsap.quickTo(el, 'rotationY', { duration: 0.8, ease: 'power3' });
      gsap.set(el, { transformPerspective: 900 });
      el.addEventListener('mousemove', (e) => { const r = el.getBoundingClientRect(); rY(((e.clientX - r.left) / r.width - 0.5) * 10); rX(-((e.clientY - r.top) / r.height - 0.5) * 10); });
      el.addEventListener('mouseleave', () => { rX(0); rY(0); });
    });
  }

  /* ---------- transiciones entre páginas ---------- */
  const curtain = $('.curtain'), panel = $('.curtain__panel'), clogo = $('.curtain__logo');
  function resetCurtain() { gsap.set(curtain, { visibility: 'hidden' }); gsap.set(panel, { yPercent: 100 }); gsap.set(clogo, { opacity: 0 }); }
  if (on('pageTransitions') && !CFG.preview) d.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname && url.hash) return;
    e.preventDefault();
    if (!menu.hidden) { menu.hidden = true; body.classList.remove('menu-open'); }
    gsap.set(curtain, { visibility: 'visible' });
    gsap.timeline({ onComplete: () => { try { store && store.setItem('el-nav', '1'); } catch (err) { /* sin almacenamiento */ } location.href = url.href; } })
      .fromTo(panel, { yPercent: 100 }, { yPercent: 0, duration: 0.8, ease: 'expo.inOut' })
      .to(clogo, { opacity: 1, duration: 0.3 }, '-=.25');
  });

  /* ---------- intro: preloader o cortina ---------- */
  function intro() {
    return new Promise((resolve) => {
      if (html.classList.contains('show-preloader')) {
        const pre = $('.preloader'), num = $('[data-preloader-count]'), bar = $('[data-preloader-bar]');
        const state = { v: 0 }, t0 = performance.now();
        const step = () => {
          const elapsed = (performance.now() - t0) / 1000;
          const timeP = Math.min(1, elapsed / 1.8);
          const target = (elapsed > 5 ? 1 : Math.min(timeP, heroProgress)) * 100;
          state.v += (target - state.v) * 0.12;
          if (target >= 100 && state.v > 99.5) state.v = 100;
          num.textContent = LAB ? String(Math.round(state.v)).padStart(3, '0') : String(Math.round(state.v));
          gsap.set(bar, { scaleX: state.v / 100 });
          if (state.v < 100 && elapsed < 6) requestAnimationFrame(step);
          else {
            try { store && store.setItem('el-seen', '1'); } catch (err) { /* sin almacenamiento */ }
            gsap.timeline({ onComplete: () => { pre.remove(); html.classList.remove('show-preloader'); } })
              .to(['.preloader__count', '.preloader__tag', '.preloader__eye'], { y: -40, opacity: 0, duration: 0.6, stagger: 0.05, ease: 'power3.in' })
              .to(pre, { clipPath: 'inset(0 0 100% 0)', duration: 1, ease: 'expo.inOut' }, '-=.15')
              .add(resolve, '-=.6');
          }
        };
        requestAnimationFrame(step);
      } else if (html.classList.contains('is-entering')) {
        gsap.timeline({ onComplete: () => { html.classList.remove('is-entering'); resetCurtain(); } })
          .to(clogo, { opacity: 0, duration: 0.3 })
          .to(panel, { yPercent: -100, duration: 0.9, ease: 'expo.inOut' }, '-=.1')
          .add(resolve, '-=.55');
      } else resolve();
    });
  }

  /* ---------- tema por sección ---------- */
  const setTheme = (t) => body.classList.toggle('theme-light', t === 'light');
  function themes() {
    if (!on('themeSwitch')) { body.classList.add('static-themes'); return; }
    $$('[data-theme]').forEach((sec) => {
      ScrollTrigger.create({ trigger: sec, start: 'top 55%', end: 'bottom 55%', onToggle: (self) => self.isActive && setTheme(sec.dataset.theme) });
    });
  }

  /* ---------- titulares divididos ---------- */
  function splits(introHeadings) {
    $$('[data-split]').forEach((el) => {
      const isHero = el.dataset.split === 'hero';
      SplitText.create(el, {
        type: 'lines', mask: 'lines', linesClass: 'split-line', autoSplit: true,
        onSplit(self) {
          gsap.set(el, { visibility: 'visible' });
          const vars = { yPercent: 110, duration: isHero ? 1.4 : 1.2, stagger: 0.09, ease: 'expo.out' };
          if (isHero) return gsap.from(self.lines, { ...vars, delay: introHeadings ? 0.1 : 0 });
          return gsap.from(self.lines, { ...vars, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
        },
      });
    });
  }

  /* ---------- apariciones, recortes, parallax ---------- */
  function reveals() {
    ScrollTrigger.batch('[data-reveal]:not([data-reveal=clip])', {
      start: 'top 90%', once: true,
      onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1.1, stagger: 0.08, ease: 'expo.out', overwrite: true }),
    });
    $$('[data-reveal=clip]').forEach((el) => {
      const media = $('img', el);
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
      tl.to(el, { clipPath: 'inset(0% 0 0 0)', duration: 1.5, ease: 'expo.inOut' });
      if (media) tl.from(media, { scale: 1.3, duration: 2, ease: 'expo.out' }, '<.2');
    });
    if (on('parallax')) $$('[data-parallax]').forEach((el) => {
      const a = (parseFloat(el.dataset.parallax) || 10) / 2;
      gsap.fromTo(el, { yPercent: -a }, { yPercent: a, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    $$('[data-scrub-words]').forEach((el) => {
      const sp = SplitText.create(el, { type: 'words', wordsClass: 'w' });
      gsap.to(sp.words, { opacity: 1, stagger: 0.1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 82%', end: 'bottom 50%', scrub: true } });
    });
    $$('.mock--fx-scroll').forEach((m) => {
      const lid = $('.mock__lid', m) || $('[data-mock-target]', m);
      gsap.fromTo(lid, { rotateX: lid.classList.contains('mock__lid') ? -75 : 30 }, { rotateX: 0, ease: 'none', scrollTrigger: { trigger: m, start: 'top 85%', end: 'center 55%', scrub: true } });
      gsap.fromTo($('.mock__stage', m), { scale: 0.92 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: m, start: 'top bottom', end: 'center center', scrub: true } });
    });
    $$('.flow__line').forEach((l, i) => gsap.from(l, { scaleX: 0, duration: 1.4, delay: i * 0.15, ease: 'expo.inOut', scrollTrigger: { trigger: l, start: 'top 90%', once: true } }));
    $$('.cta__title').forEach((t) => gsap.fromTo(t, { scale: 0.92 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: t, start: 'top bottom', end: 'center center', scrub: true } }));
    $$('.mhero__giant').forEach((g) => gsap.to(g, { xPercent: -12, ease: 'none', scrollTrigger: { trigger: g.parentElement, start: 'top top', end: 'bottom top', scrub: true } }));
    if (hero) {
      gsap.to('.hero__media', { scale: 1.12, yPercent: 14, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
      gsap.to(['.hero__stage', '.hero__ui', '.hero__badge'], { yPercent: -30, opacity: 0, ease: 'none', scrollTrigger: { trigger: hero, start: '30% top', end: 'bottom top', scrub: true } });
    }
  }

  /* ---------- marquesinas con velocidad de scroll ---------- */
  function marquees() {
    $$('[data-marquee]').forEach((m) => {
      const track = $('.marquee__track', m);
      const dir = Number(m.dataset.marquee) || 1;
      let x = 0, on = false, sign = 1;
      new IntersectionObserver(([en]) => (on = en.isIntersecting)).observe(m);
      gsap.ticker.add((time, delta) => {
        if (!on) return;
        const v = lenis ? lenis.velocity : 0;
        if (lenis && lenis.direction) sign = lenis.direction;
        const speed = (0.028 + Math.min(Math.abs(v) * 0.012, 0.6)) * (delta / 16.67);
        x -= speed * dir * sign;
        if (x <= -50) x += 50;
        if (x > 0) x -= 50;
        track.style.transform = `translate3d(${x}%,0,0)`;
      });
    });
  }

  /* ---------- imagen flotante en listas ---------- */
  function hoverMedia() {
    if (!fine) return;
    $$('[data-hover-media]').forEach((list) => {
      const box = list.nextElementSibling;
      if (!box || !box.classList.contains('hover-media')) return;
      const inner = $('.hover-media__inner', box), im = $('img', box);
      const xTo = gsap.quickTo(box, 'x', { duration: 0.7, ease: 'power3' }), yTo = gsap.quickTo(box, 'y', { duration: 0.7, ease: 'power3' });
      const rTo = gsap.quickTo(inner, 'rotation', { duration: 0.8, ease: 'power3' });
      let lastX = 0;
      const mm = gsap.matchMedia();
      mm.add('(min-width: 901px)', () => {
        const move = (e) => { xTo(e.clientX + 24); yTo(e.clientY - box.offsetHeight / 2); rTo(gsap.utils.clamp(-12, 12, (e.clientX - lastX) * 0.6)); lastX = e.clientX; };
        const rows = $$('[data-media]', list);
        const enter = (row) => () => {
          if (list.dataset.view && list.dataset.view !== 'list') return;
          const src = row.dataset.media;
          if (im.getAttribute('src') !== src) { im.src = src; gsap.fromTo(im, { scale: 1.4 }, { scale: 1.1, duration: 1, ease: 'expo.out' }); }
          gsap.set(box, { visibility: 'visible' });
          gsap.to(inner, { scale: 1, duration: 0.6, ease: 'expo.out', overwrite: 'auto' });
        };
        const leave = () => gsap.to(inner, { scale: 0, duration: 0.5, ease: 'power3.in', overwrite: 'auto' });
        const handlers = rows.map((r) => { const h = enter(r); r.addEventListener('mouseenter', h); return [r, h]; });
        list.addEventListener('mousemove', move);
        list.addEventListener('mouseleave', leave);
        return () => { handlers.forEach(([r, h]) => r.removeEventListener('mouseenter', h)); list.removeEventListener('mousemove', move); list.removeEventListener('mouseleave', leave); leave(); };
      });
    });
  }

  /* ---------- scroll horizontal fijado ---------- */
  function hscroll() {
    $$('[data-hscroll]').forEach((sec) => {
      const pin = $('.hscroll__pin', sec), track = $('[data-hscroll-track]', sec), bar = $('[data-hscroll-bar]', sec);
      const mm = gsap.matchMedia();
      mm.add('(min-width: 901px)', () => {
        sec.classList.add('is-pinned');
        const dist = () => Math.max(0, track.scrollWidth - innerWidth);
        const tween = gsap.to(track, {
          x: () => -dist(), ease: 'none',
          scrollTrigger: { trigger: sec, start: 'top top', end: () => `+=${dist()}`, pin, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1,
            onUpdate: (self) => gsap.set(bar, { scaleX: self.progress }) },
        });
        $$('.hcard__img', track).forEach((im) => {
          gsap.fromTo(im, { xPercent: -6 }, { xPercent: 6, ease: 'none', scrollTrigger: { trigger: im.parentElement, containerAnimation: tween, start: 'left right', end: 'right left', scrub: true } });
        });
        return () => sec.classList.remove('is-pinned');
      });
    });
  }

  /* ---------- pasos con contador ---------- */
  function steps() {
    $$('[data-steps]').forEach((sec) => {
      const items = $$('.step', sec), num = $('[data-steps-num]', sec);
      let current = -1;
      const set = (i) => {
        if (i === current) return;
        current = i;
        items.forEach((s, k) => s.classList.toggle('is-active', k === i));
        if (num) gsap.timeline().to(num, { yPercent: -40, opacity: 0, duration: 0.25, ease: 'power2.in' }).add(() => (num.textContent = pad(i + 1))).fromTo(num, { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.5, ease: 'expo.out' });
      };
      items.forEach((s, i) => ScrollTrigger.create({ trigger: s, start: 'top 62%', end: 'bottom 62%', onToggle: (self) => self.isActive && set(i) }));
      set(0);
    });
  }

  /* ---------- Creative Lab: HUD, glitch, texto que se decodifica, módulos, parallax ---------- */
  const glitchOn = LAB && !reduce && on('glitch');
  const glitch = (el, cls = 'is-glitch', ms = 640) => {
    if (!el || !glitchOn) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  };
  function scramble(el, dur = 720) {
    const GLYPHS = '<>/\\[]{}=+*#_01ΛΞΣ¦';
    if (!el || reduce || !LAB) return;
    const nodes = [];
    const walk = (n) => n.childNodes.forEach((c) => (c.nodeType === 3 ? c.nodeValue.trim() && nodes.push(c) : c.nodeType === 1 && walk(c)));
    walk(el);
    nodes.forEach((t) => {
      if (t.__busy) return;
      const orig = t.__orig || (t.__orig = t.nodeValue);
      const t0 = performance.now();
      t.__busy = true;
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / dur), n = Math.floor(orig.length * p);
        t.nodeValue = orig.slice(0, n) + orig.slice(n).replace(/\S/g, () => GLYPHS[(Math.random() * GLYPHS.length) | 0]);
        if (p < 1) requestAnimationFrame(tick); else { t.nodeValue = orig; t.__busy = false; }
      };
      requestAnimationFrame(tick);
    });
  }
  const onceInView = (els, fn, opts = { threshold: 0.2 }) => {
    if (!els.length) return;
    const io = new IntersectionObserver((ens) => ens.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); fn(en.target); } }), opts);
    els.forEach((e) => io.observe(e));
  };
  function labHud() {
    const tz = ($('[data-hud-clock]') || {}).dataset ? $('[data-hud-clock]').dataset.tz : 'America/Guayaquil';
    let tf, df;
    try {
      tf = new Intl.DateTimeFormat(LOCALE, { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      df = new Intl.DateTimeFormat(LOCALE, { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch (e) {
      tf = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      df = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    const clk = $$('[data-hud-clock]'), dt = $$('[data-lab-date]');
    const tick = () => { const n = new Date(); clk.forEach((c) => (c.textContent = tf.format(n))); dt.forEach((c) => (c.textContent = df.format(n))); };
    tick(); setInterval(tick, 1000);
    const bar = $('[data-hud-bar]'), pct = $('[data-hud-pct]'), grid = $('[data-lab-grid]'), secEl = $('[data-hud-sec]');
    let raf = 0;
    const upd = () => {
      raf = 0;
      const max = Math.max(1, d.documentElement.scrollHeight - innerHeight), p = Math.min(1, Math.max(0, scrollY / max));
      if (bar) bar.style.transform = `scaleY(${p})`;
      if (pct) pct.textContent = `${String(Math.round(p * 100)).padStart(3, '0')}%`;
      if (grid && !reduce) grid.style.transform = `translate3d(0,${-((scrollY * 0.3) % 200)}px,0)`;
    };
    addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(upd); }, { passive: true });
    upd();
    if (secEl) {
      const secs = $$('main > section');
      const io = new IntersectionObserver((ens) => ens.forEach((en) => {
        if (!en.isIntersecting) return;
        const k = secs.indexOf(en.target);
        const name = ($('.labbar__name', en.target) || $('.eyebrow span:last-child', en.target) || {}).textContent || '';
        secEl.textContent = `SEC.${pad(k + 1)}${name ? ` // ${name.trim()}` : ''}`;
        scramble(secEl, 500);
      }), { rootMargin: '-45% 0px -45% 0px' });
      secs.forEach((s) => io.observe(s));
    }
  }
  function labModules() {
    if (!anim) return;
    /* Se observa el contenedor (un elemento recortado no «se ve» para IntersectionObserver) */
    const SEL = '.sol__card, .values__item, .stats__item, .pillar, .faq__item';
    const groups = [...new Set($$(`.is-mod :is(${SEL})`).map((el) => el.parentElement))];
    onceInView(groups, (g) => [...g.children].filter((el) => el.matches(SEL)).forEach((el, k) => {
      setTimeout(() => {
        el.classList.add('is-in');
        if (!el.classList.contains('faq__item')) {
          const sc = d.createElement('i');
          sc.className = 'lab-scan';
          sc.style.setProperty('--h', `${el.offsetHeight}px`);
          el.appendChild(sc);
          setTimeout(() => sc.remove(), 1200);
        }
        setTimeout(() => el.classList.add('is-done'), 1300);
      }, k * 110);
    }), { threshold: 0, rootMargin: '0px 0px -12% 0px' });
  }
  function labFx() {
    if (!LAB) return;
    labHud();
    labModules();
    onceInView($$('.eyebrow, .labbar__name, .sol__num, .stats__label, .labdata b'), (el) => scramble(el));
    onceInView($$('[data-split], .phero__title, .cta__title, .footer__big'), (el) => setTimeout(() => glitch(el), 420), { threshold: 0.4 });
    $$('.sol__card').forEach((c) => c.addEventListener('mouseenter', () => { glitch($('.sol__title', c)); scramble($('.sol__num', c), 400); }));
    $$('.footer__big, .nav__link, .labdata__mark').forEach((el) => el.addEventListener('mouseenter', () => glitch(el)));
    $$('[data-rotator]').forEach((r) => r.addEventListener('rotate', (e) => glitch(e.detail)));
    if (anim && on('parallax')) {
      $$('.labghost [data-ghost]').forEach((g) => gsap.fromTo(g, { xPercent: 6 }, { xPercent: -28, ease: 'none', scrollTrigger: { trigger: g.closest('section'), start: 'top bottom', end: 'bottom top', scrub: true } }));
      $$('.labword [data-ghost]').forEach((g) => gsap.fromTo(g, { xPercent: 8 }, { xPercent: -8, ease: 'none', scrollTrigger: { trigger: g.parentElement, start: 'top bottom', end: 'bottom bottom', scrub: true } }));
    }
    const wh = $('.wh');
    if (wh && glitchOn) {
      let vis = true;
      new IntersectionObserver(([en]) => (vis = en.isIntersecting)).observe(wh);
      const tiles = $$('.wh__tile', wh), title = $('.wh__title', wh);
      const loopTile = () => { if (vis && !d.hidden && tiles.length) glitch(tiles[(Math.random() * tiles.length) | 0], 'is-glitch-img', 520); setTimeout(loopTile, 2200 + Math.random() * 2600); };
      const loopTitle = () => { if (vis && !d.hidden) glitch(title); setTimeout(loopTitle, 6000 + Math.random() * 4000); };
      setTimeout(loopTile, 3200); setTimeout(loopTitle, 7000);
    }
  }
  function labBoot() {
    if (!LAB) return;
    body.classList.add('lab-boot');
    const wh = $('.wh');
    if (!wh) return;
    scramble($('.wh__kicker', wh), 900);
    setTimeout(() => glitch($('.wh__title', wh)), 120);
    $$('.wh__note span', wh).forEach((n, k) => setTimeout(() => scramble(n, 600), 1900 + k * 250));
  }

  /* ---------- arranque ---------- */
  const fontsReady = d.fonts && d.fonts.ready ? Promise.race([d.fonts.ready, new Promise((r) => setTimeout(r, 1200))]) : Promise.resolve();
  fontsReady.then(() => {
    heroPrepare();
    html.classList.add('is-ready');
    hscroll(); // primero: los triggers posteriores dependen del espacio del pin
    themes();
    marquees();
    hoverMedia();
    steps();
    labFx();
    const go = () => {
      labBoot();
      splits(true);
      reveals();
      heroIntro();
      ScrollTrigger.refresh();
    };
    intro().then(go);
  });
  addEventListener('load', () => ScrollTrigger.refresh());
})();
