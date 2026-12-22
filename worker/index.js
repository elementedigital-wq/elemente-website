/* Elemente — Worker principal.
   · Sirve el sitio renderizado con el contenido publicado del CMS.
   · /api/*   API pública (comentarios, contacto) y privada (CMS).
   · /media/* archivos subidos desde la biblioteca de medios.
   · /admin/  panel (archivos estáticos en public/admin).
   Si el almacenamiento falla, sirve las páginas estáticas de public/. */
import { renderRoute, normalizePath, sanitizeSvg, newsCards, newsOn, quoteOn, listRoutes, seoMetaOf } from '../src/site/render.js';
import { extractHtml, heuristicSuggest, phraseIn } from '../src/site/seo.js';
import { i18nOn, splitLang, langPath } from '../src/site/i18n.js';
import { computeQuote, missingRequired, priceText } from '../src/site/quote.js';
import { quoteMail, quoteNotice } from './quote-mail.js';
import { withTemplates, sampleQuote, sign, unsubPage, GIF, TEMPLATE_KEYS, cleanDesign, campaignMail } from './mailing.js';
import { mailToText } from '../src/site/mailer.js';
import { digestHtml, fetchMeta, classify, hashId, cleanUrl, clip, videoRef, resolveUrl, tagsFor, DEFAULT_ORIGIN } from './news.js';
import { CmsStore, PERMISSIONS } from './store.js';
import { classifyHit } from './traffic.js';
import { turnstileOk } from './guard.js';
import { spamCheck, spamConfig, contentKey, SPAM_FORMS } from '../src/site/spam.js';
import { GOOGLE_KEY, CALLBACK_PATH, publicConn, googleConnect, googleDisconnect, googleQuery, googleSetApp, googleAppInfo, googleOauthStart, googleOauthCallback, callbackPage } from './google.js';

export { CmsStore };

const COOKIE = '__Host-el_session';
const CACHE_MS = 10000;
const MEDIA_TYPES = ['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/avif', 'application/pdf', 'video/mp4'];
const MAX_UPLOAD = 12 * 1024 * 1024;
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

let cache = { at: 0, data: null };
const store = (env) => env.CMS.get(env.CMS.idFromName('main'));
const gkv = (s) => ({ get: (k) => s.getKV(k), set: (k, v) => s.setKV(k, v), del: (k) => s.delKV(k) });

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY, ...headers } });
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', ...SECURITY, ...headers } });
const fail = (error, status = 400) => json({ ok: false, error }, status);

function cookie(req, name) {
  const m = (req.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${name.replace(/[$]/g, '\\$&')}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
const setCookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
const ip = (req) => req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For') || '0.0.0.0';

async function publishedContent(env) {
  if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
  const rec = await store(env).getPublished();
  cache = { at: Date.now(), data: rec.content };
  return rec.content;
}

async function readBody(req) {
  const type = req.headers.get('Content-Type') || '';
  if (type.includes('application/json')) return req.json().catch(() => ({}));
  if (type.includes('form')) return Object.fromEntries((await req.formData()).entries());
  return {};
}

async function sendMail(env, to, subject, text) {
  if (!env.RESEND_API_KEY) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'Elemente CMS <onboarding@resend.dev>', to: [to], subject, text }),
  }).catch(() => null);
  return !!(res && res.ok);
}

/* Correo con HTML (Resend). Devuelve el estado para guardarlo: enviado, error o sin-clave */
async function sendMailFull(env, { to, subject, html, text, replyTo }) {
  if (!env.RESEND_API_KEY) return { ok: false, status: 'sin-clave', error: 'Falta RESEND_API_KEY en Cloudflare.' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'Elemente <onboarding@resend.dev>', to: [].concat(to), subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  }).catch((e) => ({ ok: false, text: async () => String(e) }));
  if (res.ok) return { ok: true, status: 'enviado', error: '' };
  return { ok: false, status: 'error', error: (await res.text().catch(() => '')).slice(0, 300) };
}

/* ---------- escudo anti-spam ----------
   Devuelve { action: ok|spam|block, reasons, key }. «block» se responde como un éxito falso;
   «spam» se guarda en la carpeta de spam sin enviar correos. */
async function shield(req, s, C, ctx, form, b, fields) {
  const cfg = spamConfig(C);
  const ipv = ip(req);
  const on = cfg.enabled !== false;
  const guard = on && cfg.pow !== false ? await s.guardVerify(form, String(b._g || '')) : { status: 'ok', ageMs: 1e9 };
  let turnstile = null;
  if (on && cfg.turnstileSiteKey) { const sec = await s.turnstileSecret(); if (sec) turnstile = await turnstileOk(sec, b['cf-turnstile-response'], ipv); }
  const key = contentKey(form, fields.email, fields.text);
  const duplicate = on ? await s.isSeen(key) : false;
  const r = spamCheck({ form, cfg, honeypot: b.website, guard, turnstile, ip: ipv, duplicate, ...fields });
  if (r.action !== 'ok') ctx.waitUntil(s.recordSpam({ form, action: r.action, reasons: r.reasons, ip: ipv, email: fields.email, sample: `${fields.name || ''}: ${fields.text || ''}`.slice(0, 300) }));
  return { ...r, key };
}

/* ---------- API pública ---------- */
async function publicApi(req, env, ctx, url) {
  const s = store(env);
  const wantsJson = (req.headers.get('Accept') || '').includes('application/json');
  if (url.pathname === '/api/comments' && req.method === 'POST') {
    const b = await readBody(req);
    if (b.website) { ctx.waitUntil(s.recordSpam({ form: 'comments', action: 'block', reasons: ['trampa'], ip: ip(req), email: String(b.email || ''), sample: `${b.name || ''}: ${b.body || ''}`.slice(0, 300) })); return wantsJson ? json({ ok: true, pending: true }) : Response.redirect(new URL(`/insights/${encodeURIComponent(b.slug || '')}.html?comentario=enviado#comentarios`, url), 303); }
    const C = await publishedContent(env);
    const CS = C.settings.comments || {};
    const article = (C.articles || []).find((a) => a.slug === b.slug);
    if (!CS.enabled || !article || article.comments === false) return fail('Los comentarios no están disponibles en este artículo.', 403);
    const sh = await shield(req, s, C, ctx, 'comments', b, { name: b.name, email: b.email, text: b.body });
    if (sh.action === 'block') return wantsJson ? json({ ok: true, pending: true }) : Response.redirect(new URL(`/insights/${encodeURIComponent(b.slug)}.html?comentario=enviado#comentarios`, url), 303);
    const r = await s.addComment(b, ip(req), CS.moderation !== false, sh.action);
    if (r.error) return wantsJson ? fail(r.error, 429) : html(`<p>${r.error}</p>`, 429);
    ctx.waitUntil(s.markSeen(sh.key));
    if (sh.action === 'spam') return wantsJson ? json({ ok: true, pending: true }) : Response.redirect(new URL(`/insights/${encodeURIComponent(b.slug)}.html?comentario=enviado#comentarios`, url), 303);
    if (r.pending) ctx.waitUntil(sendMail(env, C.settings.email, `Nuevo comentario en “${article.title}”`, `${b.name} escribió:\n\n${b.body}\n\nModéralo en ${url.origin}/admin/#/comentarios`));
    cache.at = 0;
    return wantsJson ? json({ ok: true, pending: r.pending }) : Response.redirect(new URL(`/insights/${encodeURIComponent(b.slug)}.html?comentario=enviado#comentarios`, url), 303);
  }
  /* Cotizador: calcula el precio oficial con la configuración publicada, lo guarda y lo envía por correo */
  if (url.pathname === '/api/quote' && req.method === 'POST') {
    const C = await publishedContent(env);
    if (!quoteOn(C)) return fail('El cotizador no está disponible en este momento.', 404);
    const b = await readBody(req);
    const answers = b.answers && typeof b.answers === 'object' ? b.answers : {};
    if (b.website) { ctx.waitUntil(s.recordSpam({ form: 'quote', action: 'block', reasons: ['trampa'], ip: ip(req), email: String(b.email || ''), sample: `${b.name || ''}: ${b.message || ''}`.slice(0, 300) })); return json({ ok: true, number: '', emailed: false, summary: [] }); }
    const name = String(b.name || '').trim().slice(0, 120);
    const email = String(b.email || '').trim().slice(0, 160);
    if (!name) return fail('Escribe tu nombre.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('Escribe un correo válido.');
    if (!b.consent) return fail('Debes aceptar la política de privacidad.');
    if (missingRequired(C.quote, answers).length) return fail('Faltan respuestas en el cotizador. Revisa los pasos marcados.');
    if (!(await s.hit(`quote:${ip(req)}`, 8, 3600000))) return fail('Has enviado varias cotizaciones seguidas. Espera un momento o escríbenos por WhatsApp.', 429);
    const sh = await shield(req, s, C, ctx, 'quote', b, { name, email, text: [b.company, b.message].filter(Boolean).join('\n') });
    const fake = () => json({ ok: true, number: '', emailed: false, summary: [] });
    if (sh.action === 'block') return fake();
    const result = computeQuote(C.quote, answers);
    const q = await s.addQuote({ name, email, phone: b.phone, company: b.company, message: b.message, answers: result.answers, result, ip: ip(req), status: sh.action === 'spam' ? 'spam' : '' });
    ctx.waitUntil(s.markSeen(sh.key));
    /* En cuarentena: no se envía ningún correo (evita usar el cotizador para enviar correos a terceros) */
    if (sh.action === 'spam') return json({ ok: true, number: q.number, emailed: false, summary: result.lines.map((l) => ({ step: l.step, question: l.question, option: l.option })) });
    const origin = originOf(env, url);
    let emailed = false;
    const CM = withTemplates(C, await s.mailTemplates());
    if (C.quote.autoEmail !== false) {
      const m = quoteMail(CM, q, origin);
      const r2 = await sendMailFull(env, { to: email, subject: m.subject, html: m.html, text: m.text, replyTo: (C.settings || {}).email });
      emailed = r2.ok;
      await s.setQuoteEmail(q.id, { status: r2.status, error: r2.error, sent: r2.ok });
    }
    const n = quoteNotice(CM, q, origin);
    const team = String(C.quote.notify || (C.settings || {}).email || '').split(/[,;\s]+/).filter((e) => /@/.test(e)).slice(0, 5);
    if (team.length) ctx.waitUntil(sendMailFull(env, { to: team, subject: n.subject, text: n.text, ...(n.html ? { html: n.html } : {}), replyTo: email }));
    /* Con precios ocultos, el navegador solo recibe el resumen de lo elegido (el precio llega por correo) */
    if (C.quote.showResultPrice === false) return json({ ok: true, number: q.number, emailed, summary: result.lines.map((l) => ({ step: l.step, question: l.question, option: l.option })) });
    return json({ ok: true, number: q.number, result, emailed });
  }
  /* Radar de noticias: búsqueda pública (devuelve tarjetas ya renderizadas) */
  if (url.pathname === '/api/news' && req.method === 'GET') {
    const C = await publishedContent(env);
    if (!newsOn(C)) return fail('Noticias está desactivado.', 404);
    const res = await s.listNews(newsFilters(url.searchParams));
    return json({ ok: true, total: res.total, page: res.page, pages: res.pages, html: newsCards(C, res.items) }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  /* Visitas: el navegador solo las envía si el visitante aceptó estadísticas */
  /* Vuelta de «Iniciar sesión con Google»: el estado de un solo uso identifica a quien empezó */
  if (url.pathname === CALLBACK_PATH && req.method === 'GET') {
    const s = store(env);
    const sp = url.searchParams;
    const r = await googleOauthCallback(gkv(s), { code: sp.get('code') || '', state: sp.get('state') || '', error: sp.get('error') || '' });
    if (r.ok) await s.log(r.who || 'google', 'Google conectado (inicio de sesión)', r.email || '');
    return html(callbackPage(r), 200, { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  }
  /* Reto de la verificación invisible (un solo uso, firmado) */
  /* Mailing: baja de campañas (con confirmación; POST para «un clic» desde el cliente de correo) y aperturas */
  if (url.pathname === '/api/mail/baja') {
    const C = await publishedContent(env);
    const e = String(url.searchParams.get('e') || '').toLowerCase().slice(0, 200);
    const ok = e && (await sign(await s.mailSecret(), e)) === String(url.searchParams.get('t') || '');
    const noindex = { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' };
    if (!ok) return html(unsubPage(C, { state: 'bad' }), 400, noindex);
    if (req.method === 'POST') { await s.mailUnsubscribe(e); return html(unsubPage(C, { state: 'done', email: e }), 200, noindex); }
    return html(unsubPage(C, { state: 'ask', email: e, action: url.pathname + url.search }), 200, noindex);
  }
  let om;
  if ((om = url.pathname.match(/^\/api\/mail\/o\/(\d+)\/([a-f0-9]{16})\.gif$/))) {
    if ((await sign(await s.mailSecret(), `o${om[1]}`, 16)) === om[2]) ctx.waitUntil(s.mailOpen(om[1]));
    return new Response(GIF, { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, private' } });
  }
  if (url.pathname === '/api/guard' && req.method === 'GET') {
    const f = url.searchParams.get('f') || '';
    if (!SPAM_FORMS[f]) return fail('Formulario no válido.', 400);
    const C = await publishedContent(env);
    const r = await s.guardIssue(f, spamConfig(C).difficulty, ip(req));
    return r.error ? fail(r.error, 429) : json({ ok: true, ...r }, 200, { 'Cache-Control': 'no-store' });
  }
  if (url.pathname === '/api/track' && req.method === 'POST') {
    const b = await readBody(req);
    const ua = req.headers.get('User-Agent') || '';
    const path = String(b.p || '/').slice(0, 200);
    if (!/bot|crawl|spider|slurp|preview|lighthouse/i.test(ua) && /^\/[\w\-./]*$/.test(path) && !path.startsWith('/admin') && !path.startsWith('/api')) {
      const clean = path.replace(/\/index\.html$/, '/');
      const hit = b.s ? { ...classifyHit({ ref: b.r, utmSource: b.us, utmMedium: b.um, ua, country: (req.cf || {}).country || req.headers.get('CF-IPCountry') || '' }), entry: clean, newUser: !!b.u } : null;
      ctx.waitUntil(s.recordView(clean, hit, ip(req)));
    }
    return new Response(null, { status: 204 });
  }
  if (url.pathname === '/api/contact' && req.method === 'POST') {
    const b = await readBody(req);
    if (b.website) { ctx.waitUntil(s.recordSpam({ form: 'contact', action: 'block', reasons: ['trampa'], ip: ip(req), email: String(b.email || ''), sample: `${b.name || ''}: ${b.message || ''}`.slice(0, 300) })); return wantsJson ? json({ ok: true }) : Response.redirect(new URL('/contacto.html?enviado=1', url), 303); }
    const C = await publishedContent(env);
    const sh = await shield(req, s, C, ctx, 'contact', b, { name: b.name, email: b.email, text: [b.company, b.message].filter(Boolean).join('\n') });
    if (sh.action === 'block') return wantsJson ? json({ ok: true }) : Response.redirect(new URL('/contacto.html?enviado=1', url), 303);
    const r = await s.addMessage(b, ip(req), sh.action === 'spam' ? 'spam' : 'new');
    if (r.error) return wantsJson ? fail(r.error, 429) : html(`<p>${r.error}</p>`, 429);
    ctx.waitUntil(s.markSeen(sh.key));
    if (sh.action === 'spam') return wantsJson ? json({ ok: true }) : Response.redirect(new URL('/contacto.html?enviado=1', url), 303);
    ctx.waitUntil(sendMail(env, C.settings.email, `Nuevo mensaje de ${b.name}`, `Nombre: ${b.name}\nEmpresa: ${b.company || '-'}\nCorreo: ${b.email}\nTeléfono: ${b.phone || '-'}\nServicio: ${b.service || '-'}\n\n${b.message}\n\nVer en ${url.origin}/admin/#/mensajes`));
    return wantsJson ? json({ ok: true }) : Response.redirect(new URL('/contacto.html?enviado=1', url), 303);
  }
  return null;
}

/* ---------- autenticación ---------- */
async function authApi(req, env, url) {
  const s = store(env);
  const p = url.pathname;
  if (p === '/api/auth/login' && req.method === 'POST') {
    const b = await readBody(req);
    const r = await s.login(b.email, b.password, !!b.remember, ip(req), req.headers.get('User-Agent') || '');
    if (r.error) return fail(r.error, r.locked ? 429 : 401);
    return json({ ok: true, user: r.user }, 200, { 'Set-Cookie': setCookie(r.token, b.remember ? r.maxAge : r.maxAge) });
  }
  if (p === '/api/auth/logout' && req.method === 'POST') {
    await s.logout(cookie(req, COOKIE));
    return json({ ok: true }, 200, { 'Set-Cookie': setCookie('', 0) });
  }
  if (p === '/api/auth/forgot' && req.method === 'POST') {
    const b = await readBody(req);
    const r = await s.createResetToken(b.email, ip(req));
    let mailed = false;
    if (r.token) mailed = await sendMail(env, r.email, 'Restablece tu contraseña · Elemente CMS', `Hola ${r.name || ''}:\n\nPara crear una nueva contraseña abre este enlace (válido 30 minutos):\n${url.origin}/admin/#/restablecer?token=${r.token}\n\nSi no lo solicitaste, ignora este correo.`);
    return json({ ok: true, emailEnabled: !!env.RESEND_API_KEY, mailed: r.token ? mailed : undefined });
  }
  if (p === '/api/auth/reset' && req.method === 'POST') {
    const b = await readBody(req);
    const r = await s.resetWithToken(b.token, b.password);
    return r.error ? fail(r.error) : json(r);
  }
  if (p === '/api/auth/recover' && req.method === 'POST') {
    const b = await readBody(req);
    const r = await s.recover(b.email, b.code, b.password, env.ADMIN_RESET_KEY || '', ip(req));
    return r.error ? fail(r.error) : json(r);
  }
  if (p === '/api/auth/config' && req.method === 'GET') return json({ emailEnabled: !!env.RESEND_API_KEY });
  return null;
}

/* ---------- API del panel ---------- */
const PERM_BY_KEY = { theme: 'design', settings: 'settings', icons: 'design', news: 'news', quote: 'quotes' };
const originOf = (env, url) => (env.SITE_URL || env.PUBLIC_URL || (url ? url.origin : '') || DEFAULT_ORIGIN).replace(/\/$/, '');
const newsFilters = (sp) => ({ q: sp.get('q') || '', cat: sp.get('cat') || '', lang: sp.get('lang') || '', type: sp.get('type') || '', level: sp.get('level') || '', free: sp.get('free') === '1', sort: sp.get('sort') || '', page: sp.get('page') || 1, size: sp.get('size') || 24, status: sp.get('status') || '', source: sp.get('source') || '', net: sp.get('net') || '', tag: (sp.get('tag') || '').replace(/[^\w-]/g, '').slice(0, 40) });
/* Añade un enlace manual (artículo, curso o video de YouTube, TikTok, Instagram, Vimeo, Facebook) */
async function addManual(s, C, b, who) {
  let link = cleanUrl(b.url);
  if (!link) return { error: 'Escribe un enlace válido (https://…).' };
  link = await resolveUrl(link);
  const embed = videoRef(link);
  const meta = b.title && b.image ? {} : await fetchMeta(link);
  const network = /instagram\.com/.test(link) ? 'instagram' : /tiktok\.com/.test(link) ? 'tiktok' : /facebook\.com|fb\.watch/.test(link) ? 'facebook' : /youtube\.com|youtu\.be/.test(link) ? 'youtube' : /vimeo\.com/.test(link) ? 'vimeo' : /reddit\.com/.test(link) ? 'reddit' : 'web';
  const netName = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', vimeo: 'Vimeo', reddit: 'Reddit' };
  const fallback = { instagram: 'Publicación de Instagram', tiktok: 'Video de TikTok', facebook: 'Publicación de Facebook', youtube: 'Video de YouTube', vimeo: 'Video de Vimeo' };
  const item = { url: link, title: clip(b.title || meta.title || fallback[network] || link, 180), summary: clip(b.summary || meta.summary || '', 300), image: b.image || meta.image || '', embed };
  const cls = classify(item, { categories: b.categories || '', kind: network === 'web' ? 'rss' : network === 'youtube' ? 'youtube' : 'social', network }, C.news || {});
  const id = await hashId(link);
  const sourceName = b.sourceName || (meta.author ? `${meta.author} · ${netName[network] || ''}`.replace(/ · $/, '') : netName[network] || new URL(link).hostname.replace(/^www\./, ''));
  const added = await s.upsertNews([{ ...item, id, source: 'manual', sourceName, network, lang: b.lang === 'en' ? 'en' : 'es', categories: (b.categories || cls.categories.join(' ')).trim(), type: b.type || (embed ? 'video' : cls.type), level: cls.level, free: cls.free, score: 60, published: Date.now(), manual: true, tags: tagsFor(item, C.news || {}).join(' ') }]);
  if (!added) return { error: 'Ese enlace ya está en el radar.', id };
  if (b.pin) await s.updateNews(id, { status: 'pinned' }, who);
  return { ok: true, id, item };
}
async function adminApi(req, env, url, session) {
  const s = store(env);
  const { user, perms } = session;
  const who = user.email;
  const can = (perm) => perms.includes(perm);
  const need = (perm) => (can(perm) ? null : fail('No tienes permiso para esta acción.', 403));
  const p = url.pathname.replace('/api/admin', '');
  const m = req.method;
  let r;

  if (p === '/bootstrap' && m === 'GET') {
    const [draft, counts, roles] = await Promise.all([s.getDraft(), s.counts(), s.getRoles()]);
    return json({ ok: true, user, perms, roles, permissions: PERMISSIONS, draft, counts, emailEnabled: !!env.RESEND_API_KEY, resetKeyEnabled: !!env.ADMIN_RESET_KEY });
  }
  if (p === '/content/draft' && m === 'GET') return json({ ok: true, draft: await s.getDraft() });
  if (p === '/content/published' && m === 'GET') return json({ ok: true, published: await s.getPublished() });
  if (p === '/content/draft' && m === 'PUT') {
    const b = await readBody(req);
    const current = (await s.getDraft()).content;
    /* Permisos por área: tema → apariencia; ajustes → ajustes; resto → contenido */
    for (const key of new Set([...Object.keys(current), ...Object.keys(b.content || {})])) {
      if (JSON.stringify(current[key]) !== JSON.stringify((b.content || {})[key])) {
        const perm = PERM_BY_KEY[key] || 'content';
        if (!can(perm)) return fail(`No tienes permiso para modificar “${key}”.`, 403);
      }
    }
    r = await s.saveDraft(b.content, b.baseVersion, who);
    if (r.conflict) return json({ ok: false, conflict: true, draft: r.draft, error: 'Otro usuario guardó cambios. Se cargó la versión más reciente.' }, 409);
    return r.error ? fail(r.error) : json(r);
  }
  if (p === '/publish' && m === 'POST') { if ((r = need('publish'))) return r; const b = await readBody(req); r = await s.publish(who, b.note); cache.at = 0; return json(r); }
  if (p === '/discard' && m === 'POST') { if ((r = need('content'))) return r; return json(await s.discardDraft(who)); }
  if (p === '/migration/export' && m === 'GET') {
    if ((r = need('users'))) return r;
    const data = await s.exportAll();
    data.origin = originOf(env, url);
    await s.log(who, 'exportación para migrar de hosting');
    return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="elemente-migracion-${new Date().toISOString().slice(0, 10)}.json"`, 'Cache-Control': 'no-store', ...SECURITY } });
  }
  if (p === '/revisions' && m === 'GET') { if ((r = need('backups'))) return r; return json({ ok: true, items: await s.listRevisions() }); }
  let mm;
  if ((mm = p.match(/^\/revisions\/(\d+)$/)) && m === 'GET') { if ((r = need('backups'))) return r; return json({ ok: true, item: await s.getRevision(mm[1]) }); }
  if ((mm = p.match(/^\/revisions\/(\d+)\/restore$/)) && m === 'POST') { if ((r = need('backups'))) return r; r = await s.restoreRevision(mm[1], who); return r.error ? fail(r.error) : json(r); }
  if (p === '/import' && m === 'POST') { if ((r = need('backups'))) return r; const b = await readBody(req); r = await s.replaceDraft(b.content, who, 'importar copia'); return r.error ? fail(r.error) : json(r); }
  if (p === '/reset-defaults' && m === 'POST') { if ((r = need('backups'))) return r; return json(await s.resetDraftToDefaults(who)); }

  /* SEO: autollenado con IA */
  if (p === '/i18n/translate' && m === 'POST') { if ((r = need('content'))) return r; return json(await aiTranslate(env, await readBody(req))); }
  if (p === '/seo/suggest' && m === 'POST') { if ((r = need('content'))) return r; return json(await seoSuggest(env, url, await readBody(req))); }

  /* medios */
  if (p === '/media' && m === 'GET') return json({ ok: true, items: await s.listMedia() });
  if (p === '/media' && m === 'POST') {
    if ((r = need('media'))) return r;
    const form = await req.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return fail('No se recibió ningún archivo.');
    if (!MEDIA_TYPES.includes(file.type)) return fail('Formato no admitido. Usa WebP, PNG, JPG, GIF, SVG, AVIF, PDF o MP4.');
    if (file.size > MAX_UPLOAD) return fail('El archivo supera 12 MB. Optimízalo antes de subirlo.');
    let data = await file.arrayBuffer();
    if (file.type === 'image/svg+xml') {
      const text = new TextDecoder().decode(data);
      const vb = (text.match(/viewBox\s*=\s*["']([\d\s.,-]+)["']/i) || [])[1] || '0 0 24 24';
      data = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${sanitizeSvg(text)}</svg>`).buffer;
    }
    r = await s.putMedia({ name: file.name, type: file.type, width: form.get('width'), height: form.get('height'), alt: form.get('alt') || '' }, data, who);
    return json(r);
  }
  if ((mm = p.match(/^\/media\/([\w.-]+)$/))) {
    if ((r = need('media'))) return r;
    if (m === 'PATCH') return json(await s.updateMedia(mm[1], await readBody(req)));
    if (m === 'DELETE') return json(await s.deleteMedia(mm[1], who));
  }

  /* comentarios */
  if (p === '/comments' && m === 'GET') { if ((r = need('comments'))) return r; return json({ ok: true, items: await s.listComments(url.searchParams.get('status')) }); }
  if ((mm = p.match(/^\/comments\/(\w+)$/))) {
    if ((r = need('comments'))) return r;
    cache.at = 0;
    if (m === 'PATCH') { r = await s.setCommentStatus(mm[1], (await readBody(req)).status, who); return r.error ? fail(r.error) : json(r); }
    if (m === 'DELETE') return json(await s.deleteComment(mm[1], who));
  }
  if ((mm = p.match(/^\/comments\/(\w+)\/reply$/)) && m === 'POST') {
    if ((r = need('comments'))) return r;
    const b = await readBody(req);
    const C = await publishedContent(env);
    r = await s.replyComment(mm[1], b.body, b.author || C.settings.siteName, who);
    return r.error ? fail(r.error) : json(r);
  }

  /* mensajes */
  if (p === '/messages' && m === 'GET') { if ((r = need('messages'))) return r; return json({ ok: true, items: await s.listMessages() }); }
  if ((mm = p.match(/^\/messages\/(\w+)$/))) {
    if ((r = need('messages'))) return r;
    if (m === 'PATCH') { r = await s.setMessageStatus(mm[1], (await readBody(req)).status); return r.error ? fail(r.error) : json(r); }
    if (m === 'DELETE') return json(await s.deleteMessage(mm[1], who));
  }

  /* cotizador: cotizaciones recibidas, precio final y envío al cliente */
  if (p.startsWith('/quotes')) {
    if ((r = need('quotes'))) return r;
    const C = withTemplates(await publishedContent(env), await s.mailTemplates());
    const origin = originOf(env, url);
    if (p === '/quotes' && m === 'GET') {
      const sp = url.searchParams;
      return json({ ok: true, ...(await s.listQuotes({ status: sp.get('status') || '', q: sp.get('q') || '', page: sp.get('page') || 1, size: sp.get('size') || 30 })), stats: await s.quoteStats(), emailEnabled: !!env.RESEND_API_KEY, customFrom: !!env.MAIL_FROM });
    }
    if (p === '/quotes/export.csv' && m === 'GET') {
      const all = await s.listQuotes({ size: 100, page: 1, status: url.searchParams.get('status') || '' });
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = [['Número', 'Fecha', 'Nombre', 'Correo', 'Teléfono', 'Empresa', 'Estado', 'Estimación', 'Precio final', 'Mensual', 'Mensaje'].map(cell).join(',')].concat(all.items.map((q) => [q.number, new Date(q.created).toISOString().slice(0, 10), q.name, q.email, q.phone, q.company, q.status, priceText(C.quote || {}, q.result), q.final_total ?? '', q.result.monthly || '', q.message].map(cell).join(',')));
      return new Response(`﻿${rows.join('\n')}`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="cotizaciones.csv"', 'Cache-Control': 'no-store', ...SECURITY } });
    }
    let qm;
    if ((qm = p.match(/^\/quotes\/(\d+)\/email$/)) && m === 'GET') {
      const q = await s.getQuote(qm[1]);
      if (!q) return fail('No encontrada', 404);
      return new Response(quoteMail(C, q, origin, { final: url.searchParams.get('final') === '1' }).html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY } });
    }
    if ((qm = p.match(/^\/quotes\/(\d+)\/send$/)) && m === 'POST') {
      const b = await readBody(req);
      if (b.finalTotal !== undefined || b.adminNote !== undefined) { const u = await s.updateQuote(qm[1], { finalTotal: b.finalTotal, adminNote: b.adminNote }, who); if (u.error) return fail(u.error); }
      const q = await s.getQuote(qm[1]);
      if (!q) return fail('No encontrada', 404);
      const mail = quoteMail(C, q, origin, { final: true });
      const r2 = await sendMailFull(env, { to: q.email, subject: mail.subject, html: mail.html, text: mail.text, replyTo: (C.settings || {}).email });
      await s.setQuoteEmail(q.id, { status: r2.status, error: r2.error, sent: r2.ok, final: true });
      return json({ ok: true, sent: r2.ok, status: r2.status, error: r2.error, item: await s.getQuote(q.id), mailto: `mailto:${encodeURIComponent(q.email)}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.text.slice(0, 1800))}` });
    }
    if ((qm = p.match(/^\/quotes\/(\d+)$/))) {
      if (m === 'GET') { const q = await s.getQuote(qm[1]); return q ? json({ ok: true, item: q }) : fail('No encontrada', 404); }
      if (m === 'PATCH') { r = await s.updateQuote(qm[1], await readBody(req), who); return r.error ? fail(r.error) : json(r); }
      if (m === 'DELETE') return json(await s.deleteQuote(qm[1], who));
    }
    return fail('Ruta no encontrada.', 404);
  }
  /* radar de noticias */
  if (p.startsWith('/news')) {
    if ((r = need('news'))) return r;
    const C = await publishedContent(env);
    if (p === '/news' && m === 'GET') return json({ ok: true, ...(await s.listNews(newsFilters(url.searchParams), true)), counts: await s.newsCounts() });
    if (p === '/news' && m === 'POST') { r = await addManual(s, C, await readBody(req), who); return r.error ? fail(r.error) : json(r); }
    /* Varios enlaces a la vez: uno por línea, opcionalmente "enlace | título" */
    if (p === '/news/bulk' && m === 'POST') {
      const b = await readBody(req);
      const lines = String(b.lines || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l)).slice(0, 25);
      if (!lines.length) return fail('Pega al menos un enlace (uno por línea).');
      const results = [];
      for (const line of lines) {
        const [u, ...rest] = line.split('|');
        const res = await addManual(s, C, { ...b, url: u.trim(), title: rest.join('|').trim() }, who).catch((e) => ({ error: String(e.message || e) }));
        results.push({ url: u.trim(), ok: !!res.ok, error: res.error || '', title: res.item ? res.item.title : '' });
      }
      return json({ ok: true, results, added: results.filter((x) => x.ok).length });
    }
    if (p === '/news/active' && m === 'POST') {
      const b = await readBody(req);
      r = await s.setNewsEnabled(!!b.enabled, who);
      cache.at = 0;
      return json(r);
    }
    if (['/news/refresh', '/news/check', '/news/digest/send'].includes(p) && m === 'POST' && !(await s.newsEnabled())) return fail('Noticias está desactivado. Actívalo con el interruptor para leer fuentes o enviar el correo.', 409);
    if (p === '/news/refresh' && m === 'POST') { const b = await readBody(req); return json({ ok: true, ...(await s.newsTask('ingest', { limit: 10, onlyId: b.source })) }); }
    if (p === '/news/check' && m === 'POST') return json({ ok: true, ...(await s.newsTask('check', { limit: 15 })) });
    if (p === '/news/sources' && m === 'GET') return json({ ok: true, items: await s.newsSourceStates(), schedule: await s.newsSchedule() });
    if (p === '/news/digest/preview' && m === 'GET') {
      const items = await s.topNews(Date.now() - 26 * 3600000, ((C.news || {}).digest || {}).count || 12);
      const d = digestHtml(C, items.length >= 5 ? items : await s.topNews(Date.now() - 72 * 3600000, 12), originOf(env, url), await s.trendTags(C.news || {}, 8));
      return new Response(d.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY } });
    }
    if (p === '/news/digest/send' && m === 'POST') return json({ ok: true, ...(await s.newsTask('digest', { force: true, origin: originOf(env, url) })), emailEnabled: !!env.RESEND_API_KEY });
    if (p === '/news/digests' && m === 'GET') return json({ ok: true, items: await s.listDigests(), emailEnabled: !!env.RESEND_API_KEY });
    let nm;
    if ((nm = p.match(/^\/news\/digests\/(\d+)$/)) && m === 'GET') { const d = await s.getDigest(nm[1]); return d ? new Response(d.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY } }) : fail('No encontrado', 404); }
    if ((nm = p.match(/^\/news\/([a-f0-9]+)$/))) {
      if (m === 'PATCH') { r = await s.updateNews(nm[1], await readBody(req), who); return r.error ? fail(r.error) : json(r); }
      if (m === 'DELETE') return json(await s.deleteNews(nm[1], who));
    }
    return fail('Ruta no encontrada.', 404);
  }
  /* Mailing: plantillas de correo, contactos y campañas */
  if (p.startsWith('/mailing')) {
    if ((r = need('mailing'))) return r;
    const C = await publishedContent(env);
    const origin = originOf(env, url);
    let mm2;
    if (p === '/mailing/templates' && m === 'GET') return json({ ok: true, templates: await s.mailTemplates(), emailEnabled: !!env.RESEND_API_KEY });
    if (p === '/mailing/templates' && m === 'PUT') { r = await s.setMailTemplates((await readBody(req)).templates, who); return r.error ? fail(r.error) : json(r); }
    /* Vista previa o prueba de una plantilla del cotizador con la última cotización (o una de ejemplo) */
    if (p === '/mailing/templates/render' && m === 'POST') {
      const b = await readBody(req);
      if (!TEMPLATE_KEYS.includes(b.key)) return fail('Plantilla no válida.');
      let d; try { d = cleanDesign(b.design); } catch (e) { return fail(e.message); }
      const CM = withTemplates(C, { [b.key]: d });
      const last = (await s.listQuotes({ size: 1, page: 1, status: '' })).items[0];
      const q = last ? await s.getQuote(last.id) : sampleQuote(C);
      if (b.key === 'quoteFinal' && (q.final_total === null || q.final_total === undefined || q.final_total === '')) q.final_total = q.result.oneTime;
      const mail = b.key === 'quoteTeam' ? quoteNotice(CM, q, origin) : quoteMail(CM, q, origin, { final: b.key === 'quoteFinal' });
      if (!b.to) return json({ ok: true, subject: mail.subject, html: mail.html || '', sample: !last });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(b.to))) return fail('Correo de prueba no válido.');
      if (!(await s.hit(`mailtest:${who}`, 30, 3600000))) return fail('Demasiadas pruebas. Espera un momento.', 429);
      const r2 = await sendMailFull(env, { to: String(b.to), subject: `[Prueba] ${mail.subject}`, html: mail.html, text: mail.text || mailToText(mail.html) });
      return r2.ok ? json({ ok: true, sent: true }) : fail(r2.error || 'No se pudo enviar.');
    }
    if (p === '/mailing/contacts' && m === 'GET') {
      const f = Object.fromEntries(url.searchParams.entries());
      return json({ ok: true, ...(await s.mailContacts({ ...f, all: f.all === '1' })) });
    }
    if (p === '/mailing/contacts' && m === 'POST') { r = await s.mailContactSave(await readBody(req), who); return r.error ? fail(r.error) : json(r); }
    if (p === '/mailing/contacts/import' && m === 'POST') { const b = await readBody(req); return json(await s.mailImport(b.rows, b.tags, who)); }
    if (p === '/mailing/contacts/delete' && m === 'POST') return json(await s.mailContactDelete((await readBody(req)).email, who));
    if (p === '/mailing/audience' && m === 'POST') return json({ ok: true, ...(await s.mailAudience((await readBody(req)).segment)) });
    if (p === '/mailing/campaigns' && m === 'GET') return json({ ok: true, items: await s.mailCampaigns(), emailEnabled: !!env.RESEND_API_KEY });
    if (p === '/mailing/campaigns' && m === 'POST') { r = await s.mailCampaignSave(null, await readBody(req), who); return r.error ? fail(r.error) : json(r); }
    if (p === '/mailing/tick' && m === 'POST') return json(await s.mailTick());
    if ((mm2 = p.match(/^\/mailing\/campaigns\/(\d+)(\/\w+)?$/))) {
      const id = mm2[1];
      const act = mm2[2] || '';
      if (!act && m === 'GET') { const c = await s.mailCampaign(id); return c ? json({ ok: true, item: c }) : fail('No encontrada', 404); }
      if (!act && m === 'PUT') { r = await s.mailCampaignSave(id, await readBody(req), who); return r.error ? fail(r.error) : json(r); }
      if (!act && m === 'DELETE') return json(await s.mailCampaignDelete(id, who));
      if (act === '/duplicate' && m === 'POST') { r = await s.mailCampaignDuplicate(id, who); return r.error ? fail(r.error) : json(r); }
      if (act === '/send' && m === 'POST') {
        if (!env.RESEND_API_KEY) return fail('Para enviar campañas desde Cloudflare falta RESEND_API_KEY (Cloudflare → Workers → Variables y secretos).');
        r = await s.mailCampaignStart(id, (await readBody(req)).segment, origin, who); return r.error ? fail(r.error) : json(r);
      }
      if (act === '/pause' && m === 'POST') { r = await s.mailCampaignPause(id, true, who); return r.error ? fail(r.error) : json(r); }
      if (act === '/resume' && m === 'POST') { r = await s.mailCampaignPause(id, false, who); return r.error ? fail(r.error) : json(r); }
      if (act === '/recipients' && m === 'GET') return json({ ok: true, items: await s.mailRecipients(id, url.searchParams.get('status') || '') });
      if (act === '/test' && m === 'POST') {
        const b = await readBody(req);
        const c = await s.mailCampaign(id);
        if (!c) return fail('No encontrada', 404);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(b.to || ''))) return fail('Correo de prueba no válido.');
        if (!(await s.hit(`mailtest:${who}`, 30, 3600000))) return fail('Demasiadas pruebas. Espera un momento.', 429);
        const mail = await campaignMail(C, c, { email: String(b.to), name: b.name || 'Nombre' }, origin, await s.mailSecret());
        const r2 = await sendMailFull(env, { to: mail.to, subject: `[Prueba] ${mail.subject}`, html: mail.html, text: mail.text, replyTo: (C.settings || {}).email });
        return r2.ok ? json({ ok: true, sent: true }) : fail(r2.error || 'No se pudo enviar.');
      }
    }
    return fail('Ruta no encontrada.', 404);
  }
  /* Analítica: conexión con Google (Analytics 4, Search Console y Tag Manager) */
  if (p.startsWith('/antispam')) {
    if ((r = need('settings'))) return r;
    if (p === '/antispam/stats' && m === 'GET') return json({ ok: true, ...(await s.spamStats(url.searchParams.get('days'))) });
    if (p === '/antispam/turnstile' && m === 'POST') { const b = await readBody(req); r = await s.setTurnstileSecret(b.secret || '', who); return r.error ? fail(r.error) : json(r); }
    if (p === '/antispam/log' && m === 'DELETE') return json(await s.clearSpamLog(who));
    return fail('No encontrado.', 404);
  }
  if (p.startsWith('/google')) {
    if ((r = need('settings'))) return r;
    const kv = gkv(s);
    if (p === '/google' && m === 'GET') return json({ ok: true, connection: publicConn(await kv.get(GOOGLE_KEY)), app: await googleAppInfo(kv), siteUrl: originOf(env, url), redirectUri: url.origin + CALLBACK_PATH, origin: url.origin });
    if (p === '/google/app' && m === 'POST') {
      const b = await readBody(req);
      r = await googleSetApp(kv, b, who);
      if (r.error) return fail(r.error);
      await s.log(who, b.clear ? 'Google: credenciales de la app borradas' : 'Google: credenciales de la app guardadas', r.app.clientId || '');
      return json(r);
    }
    if (p === '/google/oauth/start' && m === 'POST') { r = await googleOauthStart(kv, url.origin + CALLBACK_PATH, who); return r.error ? fail(r.error) : json(r); }
    if (p === '/google/connect' && m === 'POST') {
      const b = await readBody(req);
      r = await googleConnect(kv, b, who);
      if (r.error) return fail(r.error);
      await s.log(who, b.key ? 'Google conectado (cuenta de servicio)' : 'Google: propiedad o sitio actualizados', `${r.connection.email} · GA ${r.connection.propertyId || '—'} · SC ${r.connection.scSite || '—'}`);
      return json(r);
    }
    if (p === '/google/disconnect' && m === 'POST') { r = await googleDisconnect(kv); await s.log(who, 'Google desconectado'); return json(r); }
    if (p === '/google/query' && m === 'POST') {
      const b = await readBody(req);
      r = await googleQuery(kv, String(b.api || ''), b.body);
      if (r.error) return json({ ok: false, error: r.error, reason: r.reason || '', detail: r.detail || '' }, r.status || 400);
      if (/\.(create|submit)$/.test(String(b.api))) await s.log(who, `Google: ${b.api}`, JSON.stringify(b.body || {}).slice(0, 200));
      return json(r);
    }
    return fail('Ruta no encontrada.', 404);
  }
  if (p === '/stats' && m === 'GET') return json({ ok: true, ...(await s.stats(url.searchParams.get('days'))), counts: await s.counts() });
  if (p === '/audit' && m === 'GET') { if ((r = need('users'))) return r; return json({ ok: true, items: await s.listAudit() }); }

  /* usuarios y permisos */
  if (p === '/users' && m === 'GET') { if ((r = need('users'))) return r; return json({ ok: true, items: await s.listUsers(), roles: await s.getRoles(), permissions: PERMISSIONS }); }
  if (p === '/users' && m === 'POST') { if ((r = need('users'))) return r; r = await s.createUser(await readBody(req), who); return r.error ? fail(r.error) : json(r); }
  if ((mm = p.match(/^\/users\/(\w+)$/))) {
    if ((r = need('users'))) return r;
    if (m === 'PATCH') { r = await s.updateUser(mm[1], await readBody(req), user.id, who); return r.error ? fail(r.error) : json(r); }
    if (m === 'DELETE') { r = await s.deleteUser(mm[1], user.id, who); return r.error ? fail(r.error) : json(r); }
  }
  if (p === '/roles' && m === 'PUT') { if ((r = need('users'))) return r; r = await s.setRoles((await readBody(req)).roles, who); return r.error ? fail(r.error) : json(r); }

  /* perfil */
  if (p === '/profile' && m === 'PATCH') { r = await s.updateProfile(user.id, await readBody(req), who); return r.error ? fail(r.error) : json(r); }
  if (p === '/password' && m === 'POST') { const b = await readBody(req); r = await s.changePassword(user.id, b.current, b.password, session.tokenHash); return r.error ? fail(r.error) : json(r); }
  if (p === '/recovery-codes' && m === 'POST') return json(await s.createRecoveryCodes(user.id));
  if (p === '/sessions' && m === 'GET') { const items = await s.listSessions(user.id); return json({ ok: true, items: items.map((x) => ({ ...x, current: x.id === session.tokenHash, id: undefined })) }); }
  if (p === '/sessions/revoke-others' && m === 'POST') return json(await s.revokeOtherSessions(user.id, session.tokenHash, who));

  return fail('Ruta no encontrada.', 404);
}

/* ---------- medios públicos ---------- */
async function serveMedia(req, env, ctx, url) {
  const range = req.headers.get('Range');
  if (range) return serveRange(req, env, ctx, url, range);
  const cacheKey = new Request(url.toString(), { method: 'GET' });
  const hit = await caches.default.match(cacheKey).catch(() => null);
  if (hit) return hit;
  const id = url.pathname.slice('/media/'.length);
  if (!/^[\w.-]+$/.test(id)) return new Response('No encontrado', { status: 404 });
  const m = await store(env).getMedia(id);
  if (!m) return new Response('No encontrado', { status: 404 });
  const res = new Response(m.data, {
    headers: {
      'Content-Type': m.type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      'Content-Disposition': `inline; filename="${m.name.replace(/[^\w.-]/g, '_')}"`,
    },
  });
  ctx.waitUntil(caches.default.put(cacheKey, res.clone()).catch(() => {}));
  return res;
}

/* Peticiones parciales (Range): necesarias para reproducir video en Safari/iOS */
async function serveRange(req, env, ctx, url, range) {
  const id = url.pathname.slice('/media/'.length);
  if (!/^[\w.-]+$/.test(id)) return new Response('No encontrado', { status: 404 });
  const m = await store(env).getMedia(id);
  if (!m) return new Response('No encontrado', { status: 404 });
  const size = m.size;
  const match = range.match(/bytes=(\d*)-(\d*)/);
  let start = match && match[1] ? Number(match[1]) : 0;
  let end = match && match[2] ? Number(match[2]) : size - 1;
  if (match && !match[1] && match[2]) { start = Math.max(0, size - Number(match[2])); end = size - 1; }
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  end = Math.min(end, size - 1);
  return new Response(m.data.slice(start, end + 1), {
    status: 206,
    headers: { 'Content-Type': m.type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}

/* Imágenes del radar servidas desde el propio dominio (caché 7 días, sin rastreo de terceros) */
async function newsImage(req, env, ctx, url, id) {
  const key = new Request(url.toString(), { method: 'GET' });
  const hit = await caches.default.match(key).catch(() => null);
  if (hit) return hit;
  const it = await store(env).newsById(id);
  if (!it || !/^https:\/\//.test(it.image || '')) return new Response('', { status: 404 });
  const up = await fetch(it.image, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ElementeRadar/1.0)', Accept: 'image/avif,image/webp,image/*' }, cf: { cacheTtl: 604800, cacheEverything: true } }).catch(() => null);
  const type = up && up.headers.get('Content-Type') || '';
  if (!up || !up.ok || !/^image\//.test(type) || /svg/.test(type)) return new Response('', { status: 404, headers: { 'Cache-Control': 'public, max-age=3600' } });
  const res = new Response(up.body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' } });
  ctx.waitUntil(caches.default.put(key, res.clone()).catch(() => {}));
  return res;
}

/* ---------- tareas programadas ----------
   El radar usa la alarma del Durable Object (ver CmsStore.alarm): cada hora recolecta y comprueba
   enlaces, y a las 15:00 UTC (10:00 en Ecuador) envía el resumen. Si se añaden cron triggers en
   wrangler.jsonc, este manejador también los atiende. */
async function runCron(event, env) {
  const s = store(env);
  if (event.cron === '0 15 * * *') return s.newsTask('digest', {});
  await s.newsTask('ingest', {});
  return s.newsTask('check', { limit: 10 });
}

/* ---------- SEO: sitemap, robots, redirecciones y sugerencias con IA ---------- */
async function sitemap(env, url) {
  const C = await publishedContent(env);
  const origin = originOf(env, url);
  const seo = ((C.settings || {}).seo) || {};
  const urls = seo.indexing === false || seo.sitemap === false ? [] : listRoutes(C).filter((u) => u !== '404.html' && !seoMetaOf(C, u).noindex && !(seoMetaOf(C, u).canonical || '').startsWith('http'));
  const prio = (u) => (u === 'index.html' ? '1.0' : !u.includes('/') ? '0.8' : '0.6');
  const today = new Date((C.meta || {}).updated || Date.now()).toISOString().slice(0, 10);
  const multi = i18nOn(C);
  const alt = (u) => (multi ? ['es', 'en'].map((l) => `<xhtml:link rel="alternate" hreflang="${l === 'es' ? 'es-EC' : 'en'}" href="${origin}${langPath(l, u)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${origin}${langPath('es', u)}"/>` : '');
  const entries = urls.flatMap((u) => (multi ? ['es', 'en'] : ['es']).map((l) => `  <url><loc>${origin}${langPath(l, u)}</loc>${alt(u)}<lastmod>${today}</lastmod><priority>${prio(u)}</priority></url>`));
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${multi ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ''}>\n${entries.join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600', ...SECURITY } });
}
async function robots(env, url) {
  const C = await publishedContent(env);
  const seo = ((C.settings || {}).seo) || {};
  const origin = originOf(env, url);
  const extra = String(seo.robotsExtra || '').split('\n').map((l) => l.trim()).filter((l) => /^(dis)?allow:\s*\/\S*$/i.test(l));
  const body = seo.indexing === false ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n${extra.join('\n')}${extra.length ? '\n' : ''}\nSitemap: ${origin}/sitemap.xml\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600', ...SECURITY } });
}
const normRedirect = (p) => { p = String(p || '').trim().replace(/^https?:\/\/[^/]+/i, ''); if (!p.startsWith('/')) p = `/${p}`; return decodeURI(p).replace(/\/+$/, '').toLowerCase() || '/'; };
async function findRedirect(env, url) {
  const C = await publishedContent(env).catch(() => null);
  const list = ((C || {}).seo || {}).redirects || [];
  if (!list.length) return null;
  const path = normRedirect(url.pathname);
  for (const r of list) {
    if (!r || !r.from || r.enabled === false) continue;
    const from = normRedirect(r.from);
    const wild = from.endsWith('*');
    if (wild ? path.startsWith(from.slice(0, -1)) : path === from || path === from.replace(/\.html$/, '')) {
      const type = Number(r.type) || 301;
      if (type === 410) return new Response('Esta página ya no existe.', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex', ...SECURITY } });
      let to = String(r.to || '/').trim();
      if (wild && to.endsWith('*')) to = to.slice(0, -1) + path.slice(from.length - 1).replace(/^\//, '');
      const target = new URL(to, url.origin);
      if (target.href === url.href) return null;
      return new Response(null, { status: [301, 302, 307, 308].includes(type) ? type : 301, headers: { Location: target.href, 'Cache-Control': type === 301 || type === 308 ? 'public, max-age=3600' : 'no-store' } });
    }
  }
  return null;
}
const clipTxt = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s; };
function parseAiJson(t) {
  if (t && typeof t === 'object') return t;
  const m = String(t || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}
/* Traducción con IA (CMS → Idiomas): Workers AI, sin claves. Respeta *énfasis*, saltos de línea y {variables}. */
async function aiTranslate(env, b) {
  const texts = (Array.isArray(b.texts) ? b.texts : []).map((t) => String(t || '')).filter((t) => t.trim()).slice(0, 25);
  const target = b.lang === 'en' ? 'en' : null;
  if (!target) return { ok: false, error: 'Idioma no admitido.' };
  if (!texts.length) return { ok: true, translations: {} };
  if (texts.some((t) => t.length > 6000)) return { ok: false, error: 'Hay un texto demasiado largo para traducirlo de una vez.' };
  if (!env.AI) return { ok: false, error: 'La IA de Cloudflare no está disponible en este entorno (en el sitio publicado sí funciona). Escribe la traducción a mano.' };
  const system = 'You are a senior native English copywriter and translator for Elemente, a digital agency in Ecuador that builds websites, online stores, digital catalogs, landing pages, CRM, ERP and web apps. Translate Spanish website copy into natural, persuasive US English (not word-for-word). Keep a similar length. Preserve exactly: *asterisks* around emphasized words (move them to the matching English words), the | character, line breaks, {placeholders}, HTML tags, emails, URLs, numbers, brand names (Elemente, WhatsApp…) and acronyms (CRM, ERP, UX/UI, SEO). Keep ALL CAPS if the source is in caps. "IA" means AI. Answer ONLY with valid JSON, no markdown.';
  const user = `Translate each string of this JSON array. Return {"t": [...]} with the translations in the same order and the same number of items (${texts.length}).\n${JSON.stringify(texts)}`;
  const out = {};
  for (const model of ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct']) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 3800, temperature: 0.2 });
      const j = parseAiJson(r && (r.response ?? r.result ?? r));
      const list = j && Array.isArray(j.t) ? j.t : Array.isArray(j) ? j : null;
      if (list && list.length === texts.length) { texts.forEach((t, i) => { const v = typeof list[i] === 'string' ? list[i].trim() : ''; if (v) out[t] = v; }); break; }
    } catch (e) { /* se intenta con el siguiente modelo */ }
  }
  /* Respaldo: modelo de traducción directa, texto por texto */
  for (const t of texts) {
    if (out[t]) continue;
    try { const r = await env.AI.run('@cf/meta/m2m100-1.2b', { text: t, source_lang: 'spanish', target_lang: 'english' }); if (r && r.translated_text) out[t] = String(r.translated_text).trim(); } catch (e) { /* sin traducción */ }
  }
  const missing = texts.filter((t) => !out[t]).length;
  return { ok: true, source: 'ai', translations: out, missing };
}

/* Sugerencias SEO: Workers AI (sin claves) con respaldo heurístico si la IA no está disponible */
async function seoSuggest(env, url, b) {
  const s = store(env);
  const C = b.content && typeof b.content === 'object' ? b.content : (await s.getDraft()).content;
  const page = normalizePath(`/${String(b.route || 'index.html').replace(/^\//, '')}`);
  const html = renderRoute(page, C, { siteUrl: originOf(env, url), preview: true, api: false });
  if (!html) return { ok: false, error: 'No se encontró la página.' };
  const data = extractHtml(html);
  const S = C.settings || {};
  const sep = ((S.seo || {}).separator) || '|';
  const pageTitle = page === 'index.html' ? (data.title || '').replace(`${S.siteName} — `, '') : (data.title || '').split(` ${sep} `)[0];
  const auto = heuristicSuggest({ data, pageTitle, siteName: S.siteName || 'Elemente', sep, focus: String(b.focus || '').trim() });
  if (!env.AI) return { ok: true, source: 'auto', note: 'La IA de Cloudflare no está disponible en este entorno: se usaron sugerencias automáticas.', suggestion: auto };
  const ctx = [`Sitio: ${S.siteName} — ${S.slogan || ''}. ${S.description || ''}`, `Ubicación del negocio: ${S.location || 'Ecuador'}`, `URL de la página: /${page === 'index.html' ? '' : page}`, `Título actual: ${data.title}`, `Meta descripción actual: ${data.desc}`, `H1: ${data.h1.join(' / ')}`, `Subtítulos: ${data.headings.filter((x) => x.level > 1).map((x) => x.text).slice(0, 14).join(' / ')}`, b.focus ? `Frase clave elegida por el usuario: ${b.focus}` : '', `Texto (extracto): ${clipTxt(data.text, 2600)}`].filter(Boolean).join('\n');
  const system = 'Eres un consultor SEO senior experto en Google, en español de Latinoamérica (Ecuador). Respondes SOLO con un objeto JSON válido, sin texto adicional, sin markdown.';
  const user = `${ctx}\n\nDevuelve un JSON con estas claves:\n"focus": la frase clave principal (2 a 4 palabras, la búsqueda real con más intención comercial para esta página${b.focus ? '; usa la frase elegida por el usuario' : ''}),\n"related": 3 a 5 frases clave relacionadas o sinónimos (array),\n"title": título SEO de 45 a 60 caracteres que empiece con la frase clave y termine con " ${sep} ${S.siteName}",\n"desc": meta descripción de 130 a 155 caracteres, persuasiva, con la frase clave y una llamada a la acción,\n"ogTitle": título para redes sociales (máx. 70 caracteres, atractivo, sin el nombre del sitio),\n"ogDesc": descripción para redes sociales (máx. 180 caracteres),\n"tips": 3 a 5 mejoras concretas y breves para que el contenido de esta página posicione mejor con la frase clave (array de textos).\nNo inventes datos, precios ni testimonios.`;
  const models = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'];
  let out = null; let lastErr = '';
  for (const model of models) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 900, temperature: 0.4 });
      out = parseAiJson(r && (r.response ?? r.result ?? r));
      if (out && out.title) break;
    } catch (e) { lastErr = String((e && e.message) || e).slice(0, 160); }
  }
  if (!out || !out.title) return { ok: true, source: 'auto', note: `La IA no respondió${lastErr ? ` (${lastErr})` : ''}: se usaron sugerencias automáticas.`, suggestion: auto };
  const str = (v) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim();
  const arr = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
  const focus = clipTxt(str(out.focus) || auto.focus, 60).toLowerCase();
  const suggestion = {
    focus,
    related: arr(out.related).map((x) => x.toLowerCase()).filter((x) => x !== focus).slice(0, 5),
    title: clipTxt(str(out.title) || auto.title, 70),
    desc: clipTxt(str(out.desc) || auto.desc, 160),
    ogTitle: clipTxt(str(out.ogTitle), 80),
    ogDesc: clipTxt(str(out.ogDesc), 200),
    tips: arr(out.tips).slice(0, 6),
  };
  if (!phraseIn(focus, suggestion.desc) && phraseIn(focus, auto.desc)) suggestion.descAlt = auto.desc;
  return { ok: true, source: 'ai', suggestion };
}

/* ---------- páginas ---------- */
async function servePage(req, env, ctx, url) {
  const s = store(env);
  let content;
  let preview = false;
  if (url.searchParams.get('preview') === 'draft') {
    const sess = await s.session(cookie(req, COOKIE));
    if (sess) { content = (await s.getDraft()).content; preview = true; }
  }
  if (!content) content = await publishedContent(env);
  const page = normalizePath(url.pathname);
  const { lang, page: inner } = splitLang(page);
  const opts = { siteUrl: originOf(env, url), query: Object.fromEntries(url.searchParams) };
  const art = inner.match(/^insights\/([\w-]+)\.html$/);
  if (art) opts.comments = { [art[1]]: await s.approvedComments(art[1]) };
  if (inner === 'noticias.html' && newsOn(content)) {
    const f = newsFilters(url.searchParams);
    const filtered = !!(f.q || f.cat || f.lang || f.type || f.level || f.net || f.tag);
    const week = Date.now() - 7 * 86400000;
    const [list, top, counts, talk, videos, trends, tagCounts] = await Promise.all([s.listNews({ ...f, size: 24 }), s.topNews(Date.now() - 48 * 3600000, 6), s.newsCounts(), filtered ? [] : s.talkNews(week, 8), filtered ? [] : s.videoNews(week, 10), s.trendTags(content.news || {}, 18), s.tagCounts()]);
    opts.news = { ...list, top: filtered ? [] : top, talk, videos, counts, trends, tagCounts, filters: f };
  }
  let body = renderRoute(page, content, opts);
  let status = 200;
  if (!body) { body = renderRoute(lang === 'es' || !i18nOn(content) ? '404.html' : `${lang}/404.html`, content, opts); status = 404; }
  if (preview) body = body.replace('<body', '<body data-cms-draft').replace('</body>', '<div style="position:fixed;left:16px;bottom:16px;z-index:999;background:#00e5e3;color:#050d18;font:600 13px Inter,sans-serif;padding:10px 16px;border-radius:999px">Vista previa del borrador</div></body>');
  return html(body, status, preview ? { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } : {});
}

export default {
  scheduled(event, env, ctx) { ctx.waitUntil(runCron(event, env).catch((e) => console.error('Cron:', e && e.stack ? e.stack : e))); },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          const origin = req.headers.get('Origin');
          if (origin && origin !== url.origin) return fail('Origen no permitido.', 403);
        }
        const pub = await publicApi(req, env, ctx, url);
        if (pub) return pub;
        const auth = await authApi(req, env, url);
        if (auth) return auth;
        if (p.startsWith('/api/admin/')) {
          if (req.method !== 'GET' && req.headers.get('X-CMS') !== '1') return fail('Solicitud no válida.', 403);
          const session = await store(env).session(cookie(req, COOKIE));
          if (!session) return fail('Tu sesión ha caducado. Inicia sesión de nuevo.', 401);
          if (p === '/api/admin/me') return json({ ok: true, user: session.user, perms: session.perms });
          return await adminApi(req, env, url, session);
        }
        return fail('Ruta no encontrada.', 404);
      }
      if (p.startsWith('/media/')) return await serveMedia(req, env, ctx, url);
      let nw;
      if ((nw = p.match(/^\/noticias\/ir\/([a-f0-9]+)$/)) && req.method === 'POST') { ctx.waitUntil(store(env).clickNews(nw[1])); return new Response(null, { status: 204 }); }
      if ((nw = p.match(/^\/noticias\/ir\/([a-f0-9]+)$/))) {
        const target = await store(env).clickNews(nw[1]);
        return target ? new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer-when-downgrade' } }) : Response.redirect(new URL('/noticias.html', url), 302);
      }
      if ((nw = p.match(/^\/noticias\/img\/([a-f0-9]+)$/))) return await newsImage(req, env, ctx, url, nw[1]);
      if (p === '/sitemap.xml') return await sitemap(env, url);
      if (p === '/robots.txt') return await robots(env, url);
      if (p === '/admin') return Response.redirect(new URL('/admin/', url), 301);
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Método no permitido', { status: 405 });
      const redir = await findRedirect(env, url);
      if (redir) return redir;
      /* Archivos estáticos con extensión distinta de .html → assets */
      if (/\.(?!html$)[a-z0-9]+$/i.test(p)) return env.ASSETS.fetch(req);
      return await servePage(req, env, ctx, url);
    } catch (err) {
      console.error('Error del Worker:', err && err.stack ? err.stack : err);
      if (p.startsWith('/api/')) return fail('Error interno. Inténtalo de nuevo.', 500);
      return env.ASSETS.fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
