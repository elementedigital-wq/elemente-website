#!/usr/bin/env node
/* Elemente — generador estático.
   Lee src/content.json y escribe todas las páginas HTML en public/.
   Uso: node scripts/build.mjs  (sin dependencias). */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public');
const C = JSON.parse(readFileSync(join(ROOT, 'src/content.json'), 'utf8'));
const VERSION = '3.0.0';
/* Dominio definitivo (opcional): SITE_URL=https://dominio node scripts/build.mjs
   Añade canonical, og:url, sitemap.xml y la línea Sitemap en robots.txt. */
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
const { brand } = C;
const WA = `https://wa.me/${brand.whatsapp}?text=${encodeURIComponent('Hola, Elemente. Me gustaría recibir asesoría sobre un proyecto de marketing visual para mi empresa.')}`;

/* ---------- helpers ---------- */
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n) => String(n).padStart(2, '0');
const svc = (slug) => C.services.find((s) => s.slug === slug);
const arrow = '<svg class="i-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
const arrowRight = '<svg class="i-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';
const arrowLeft = '<svg class="i-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6"/></svg>';
const plus = '<svg class="i-plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>';
const icon = (r, id) => `<svg class="i-service" aria-hidden="true"><use href="${r}assets/branding/icons.svg#${id}"></use></svg>`;
const DIV_ICONS = ['target', 'design', 'box', 'screen', 'bulb', 'space'];

function img(r, key, { alt = '', sizes = '100vw', cls = '', eager = false, w = 1536, h = 1024 } = {}) {
  const set = [640, 1280, 1920].map((s) => `${r}assets/images/${key}-${s}.webp ${s}w`).join(', ');
  return `<img${cls ? ` class="${cls}"` : ''} src="${r}assets/images/${key}-1280.webp" srcset="${set}" sizes="${sizes}" width="${w}" height="${h}" ${eager ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"'} decoding="async" alt="${esc(alt)}">`;
}
const btn = (href, label, variant = 'primary', extra = '') =>
  `<a class="btn btn--${variant}" href="${href}" data-magnetic${extra}><span class="btn__label"><span data-text="${esc(label)}">${esc(label)}</span></span><span class="btn__icon">${arrow}</span></a>`;
const tlink = (href, label, extra = '') => `<a class="tlink" href="${href}"${extra}><span>${esc(label)}</span>${arrow}</a>`;
/* Heading with optional italic emphasis: "Texto normal|énfasis" */
const em = (s) => {
  const [a, b] = String(s).split('|');
  return b === undefined ? esc(a) : `${esc(a.trimEnd())} <em>${esc(b)}</em>`;
};
const eyebrow = (txt, num) => `<p class="eyebrow">${num ? `<span class="eyebrow__num">${esc(num)}</span>` : ''}<span>${esc(txt)}</span></p>`;

/* ---------- navigation ---------- */
const NAV = [
  ['nosotros.html', 'Estudio', 'ideas'],
  ['servicios.html', 'Servicios', 'vision'],
  ['universo-creativo.html', 'Universo', 'branding'],
  ['metodologia.html', 'Metodología', 'process'],
  ['insights.html', 'Insights', 'strategy'],
  ['contacto.html', 'Contacto', 'stage'],
];

function header(r, page) {
  const links = NAV.slice(0, 5)
    .map(([href, label]) => `<a href="${r}${href}"${page === href ? ' aria-current="page"' : ''} class="nav__link"><span class="nav__roll"><span data-text="${label}">${label}</span></span></a>`)
    .join('');
  return `<header class="header" data-header>
  <div class="header__inner">
    <a class="brand" href="${r}index.html" aria-label="Elemente — Inicio">
      <img class="brand__logo" src="${r}assets/branding/elemente-oscuro-480.webp" srcset="${r}assets/branding/elemente-oscuro-480.webp 480w, ${r}assets/branding/elemente-oscuro-960.webp 960w" sizes="190px" width="480" height="116" alt="Elemente · Marketing Visual Inteligente">
    </a>
    <nav class="nav" aria-label="Navegación principal">${links}</nav>
    <div class="header__actions">
      <a class="btn btn--primary btn--sm header__cta" href="${r}contacto.html" data-magnetic><span class="btn__label"><span data-text="Hablemos">Hablemos</span></span><span class="btn__icon">${arrow}</span></a>
      <button class="menu-btn" type="button" aria-controls="menu" aria-expanded="false" data-menu-open><span class="menu-btn__label">Menú</span><span class="menu-btn__lines" aria-hidden="true"><i></i><i></i></span></button>
    </div>
  </div>
</header>`;
}

function menu(r) {
  const items = NAV.map(
    ([href, label, vis], i) =>
      `<li><a href="${r}${href}" data-menu-preview="${r}assets/images/${vis}-1280.webp"><span class="menu__num">${pad(i + 1)}</span><span class="menu__word"><span>${label}</span></span></a></li>`,
  ).join('');
  const services = C.services.map((s) => `<a href="${r}servicios/${s.slug}.html">${esc(s.short)}</a>`).join('');
  return `<div class="menu" id="menu" role="dialog" aria-modal="true" aria-label="Menú de navegación" hidden data-menu>
  <div class="menu__bg" aria-hidden="true"></div>
  <div class="menu__inner">
    <div class="menu__top">
      <a class="brand" href="${r}index.html" aria-label="Elemente — Inicio"><img class="brand__logo" src="${r}assets/branding/elemente-oscuro-480.webp" width="480" height="116" alt="Elemente"></a>
      <button class="menu-btn is-open" type="button" data-menu-close aria-label="Cerrar menú"><span class="menu-btn__label">Cerrar</span><span class="menu-btn__lines" aria-hidden="true"><i></i><i></i></span></button>
    </div>
    <div class="menu__grid">
      <nav aria-label="Menú expandido"><ol class="menu__list">${items}</ol></nav>
      <div class="menu__preview" aria-hidden="true"><img src="${r}assets/images/vision-1280.webp" alt="" width="1280" height="853" loading="lazy"></div>
      <div class="menu__aside">
        <p class="eyebrow"><span>11 especialidades</span></p>
        <div class="menu__services">${services}</div>
        <p class="eyebrow"><span>Micrositios</span></p>
        <div class="menu__services">${C.microsites.map((m) => `<a href="${r}micrositios/${m.slug}.html">${esc(m.eyebrow.split('/').pop().trim().toLowerCase().replace(/^./, (c) => c.toUpperCase()))}</a>`).join('')}</div>
        <div class="menu__contact"><a href="mailto:${brand.email}">${brand.email}</a><a href="${WA}" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a></div>
      </div>
    </div>
  </div>
</div>`;
}

function footer(r) {
  return `<footer class="footer" data-theme="dark">
  <div class="wrap">
    <div class="footer__cta">
      <p class="eyebrow"><span>Tu siguiente paso</span></p>
      <a class="footer__big" href="${r}contacto.html" data-cursor="Escríbenos"><span class="footer__big-line"><span>Hablemos de</span></span><span class="footer__big-line"><span><em>tu proyecto</em> ${arrow}</span></span></a>
    </div>
    <div class="footer__grid">
      <div class="footer__brand">
        <img class="brand__logo" src="${r}assets/branding/elemente-oscuro-480.webp" width="480" height="116" alt="Elemente · Marketing Visual Inteligente" loading="lazy">
        <p>Estudio de estrategia visual, diseño creativo, experiencias digitales y tecnología aplicada a las marcas.</p>
      </div>
      <div><h2 class="footer__h">Explorar</h2><ul>${NAV.map(([h, l]) => `<li><a href="${r}${h}">${l}</a></li>`).join('')}</ul></div>
      <div><h2 class="footer__h">Universos</h2><ul>${C.microsites.map((m) => `<li><a href="${r}micrositios/${m.slug}.html">${esc(m.eyebrow.split('/').pop().trim().replace(/^(.)(.*)$/, (_, a, b) => a + b.toLowerCase()))}</a></li>`).join('')}<li><a href="${r}privacidad.html">Privacidad</a></li></ul></div>
      <div><h2 class="footer__h">Contacto</h2><ul><li><a href="mailto:${brand.email}">${brand.email}</a></li><li><a href="${WA}" target="_blank" rel="noopener noreferrer">WhatsApp · +593 98 430 1392</a></li><li><a href="https://www.facebook.com/share/1ELhCWuN2U/" target="_blank" rel="noopener noreferrer">Facebook ↗</a></li><li><a href="https://www.tiktok.com/@elemente.mk" target="_blank" rel="noopener noreferrer">TikTok ↗</a></li></ul></div>
    </div>
    <div class="footer__bottom">
      <span>© <span data-year>2026</span> Elemente · Marketing Visual Inteligente</span>
      <span>Ecuador · <span data-clock>GYE</span></span>
      <button class="footer__top" type="button" data-scroll-top>Volver arriba ↑</button>
    </div>
  </div>
  <div class="footer__marquee" aria-hidden="true" data-marquee="-1"><div class="marquee__track"><span>Marketing Visual Inteligente ✳ Estrategia × Creatividad × Tecnología ✳&nbsp;</span><span>Marketing Visual Inteligente ✳ Estrategia × Creatividad × Tecnología ✳&nbsp;</span></div></div>
</footer>`;
}

function layout({ r = '', page, title, desc, body, cls = '', preload = '', heroPreload }) {
  const fullTitle = page === 'index.html' ? `Elemente — ${title}` : `${title} | Elemente — Marketing Visual Inteligente`;
  return `<!DOCTYPE html>
<html lang="es-EC" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${page === '404.html' ? 'noindex' : 'index,follow'}">
<meta name="theme-color" content="#050d18">
${SITE_URL ? `<link rel="canonical" href="${SITE_URL}/${page === 'index.html' ? '' : page}">\n<meta property="og:url" content="${SITE_URL}/${page === 'index.html' ? '' : page}">\n<meta property="og:image" content="${SITE_URL}/assets/images/${heroPreload || 'vision'}-1280.webp">` : ''}
<meta property="og:type" content="website"><meta property="og:locale" content="es_EC"><meta property="og:site_name" content="Elemente">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${r}assets/branding/isotipo-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="${r}assets/branding/isotipo-192.png">
<link rel="preload" href="${r}assets/fonts/InterTight-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${r}assets/fonts/Inter.woff2" as="font" type="font/woff2" crossorigin>
${heroPreload ? `<link rel="preload" as="image" href="${r}assets/images/${heroPreload}-1920.webp" imagesrcset="${r}assets/images/${heroPreload}-640.webp 640w, ${r}assets/images/${heroPreload}-1280.webp 1280w, ${r}assets/images/${heroPreload}-1920.webp 1920w" imagesizes="100vw" fetchpriority="high">\n` : ''}<link rel="stylesheet" href="${r}assets/css/site.css?v=${VERSION}">
<script>(function(d,w){var h=d.documentElement,s;h.className=h.className.replace('no-js','js');try{s=w.sessionStorage}catch(e){}if(!w.matchMedia('(prefers-reduced-motion: reduce)').matches){h.classList.add('js-anim');try{if(s&&s.getItem('el-nav')==='1'){h.classList.add('is-entering');s.removeItem('el-nav')}if(${page === 'index.html'}&&s&&!s.getItem('el-seen'))h.classList.add('show-preloader')}catch(e){}w.setTimeout(function(){if(!h.classList.contains('is-ready'))h.classList.remove('js-anim','is-entering','show-preloader')},3500)}})(document,window)</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Elemente","slogan":"Marketing Visual Inteligente","description":"Estudio de estrategia visual, diseño creativo, experiencias digitales y tecnología aplicada a las marcas.","email":"${brand.email}","sameAs":["https://www.facebook.com/share/1ELhCWuN2U/","https://www.tiktok.com/@elemente.mk"],"contactPoint":{"@type":"ContactPoint","contactType":"sales","telephone":"+593984301392","availableLanguage":"es"}}</script>
${preload}</head>
<body class="${cls}" data-page="${page}">
<a class="skip-link" href="#contenido">Saltar al contenido principal</a>
${page === 'index.html' ? preloader() : ''}<div class="curtain" aria-hidden="true"><div class="curtain__panel"></div><div class="curtain__logo"><img src="${r}assets/branding/isotipo-192.webp" alt="" width="96" height="96"></div></div>
${header(r, page)}
${menu(r)}
<main id="contenido">
${body}
</main>
${footer(r)}
<a class="wa-float" href="${WA}" target="_blank" rel="noopener noreferrer" aria-label="Conversar con Elemente por WhatsApp" data-magnetic><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5A11 11 0 0 0 3.3 17.2L2 22l4.9-1.3A11 11 0 0 0 20.5 3.5Zm-8.5 17a9 9 0 0 1-4.6-1.3l-.3-.2-2.9.8.8-2.8-.2-.3A9 9 0 1 1 12 20.5Zm5-6.7c-.3-.1-1.6-.8-1.9-.9-.3-.1-.4-.1-.6.1l-.9 1.1c-.2.2-.3.2-.6.1a7.4 7.4 0 0 1-3.6-3.2c-.3-.5.3-.4.8-1.4.1-.2 0-.3 0-.4l-.9-2c-.2-.6-.5-.5-.6-.5h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-1 2.3 5.3 5.3 0 0 0 1.1 2.8 12 12 0 0 0 4.6 4.1c1.7.7 2.4.8 3.2.7.5-.1 1.6-.7 1.9-1.3.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.5-.3Z"/></svg></a>
<div class="cursor" aria-hidden="true"><div class="cursor__ring"><span class="cursor__label"></span></div><div class="cursor__dot"></div></div>
<div class="grain" aria-hidden="true"></div>
<script src="${r}assets/vendor/gsap.min.js" defer></script>
<script src="${r}assets/vendor/ScrollTrigger.min.js" defer></script>
<script src="${r}assets/vendor/SplitText.min.js" defer></script>
<script src="${r}assets/vendor/lenis.min.js" defer></script>
${page === 'index.html' ? `<script src="${r}assets/js/hero-gl.js?v=${VERSION}" defer></script>\n` : ''}<script src="${r}assets/js/app.js?v=${VERSION}" defer></script>
</body>
</html>
`;
}

function preloader() {
  return `<div class="preloader" aria-hidden="true">
  <div class="preloader__eye"><svg viewBox="0 0 120 64"><path class="preloader__lid" d="M4 32C22 8 44 4 60 4s38 4 56 28C98 56 76 60 60 60S22 56 4 32Z"/><circle class="preloader__iris" cx="60" cy="32" r="17"/><circle class="preloader__pupil" cx="60" cy="32" r="6"/></svg></div>
  <div class="preloader__count"><span data-preloader-count>0</span><sup>%</sup></div>
  <p class="preloader__tag">Marketing Visual Inteligente</p>
  <div class="preloader__bar"><i data-preloader-bar></i></div>
</div>
`;
}

/* Page hero shared by inner pages */
function pageHero(r, { kicker, crumbs = [], title, lead, visual, alt = '', actions = '', side = '' }) {
  const bc = crumbs.length
    ? `<nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a>${crumbs.map(([h, l]) => (h ? `<span>/</span><a href="${h}">${esc(l)}</a>` : `<span>/</span><span aria-current="page">${esc(l)}</span>`)).join('')}</nav>`
    : '';
  return `<section class="phero${visual ? ' phero--media' : ''}" data-theme="dark">
  <div class="wrap phero__inner">
    <div class="phero__copy">
      ${bc}
      ${kicker ? eyebrow(kicker) : ''}
      <h1 class="phero__title" data-split="hero">${em(title)}</h1>
      ${lead ? `<p class="phero__lead" data-reveal>${esc(lead)}</p>` : ''}
      ${actions ? `<div class="phero__actions" data-reveal>${actions}</div>` : ''}
    </div>
    ${side || `<button type="button" class="phero__badge" data-scroll-next aria-label="Ir a la siguiente sección" data-magnetic="0.3">
      <svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="pbadge" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0"/></defs><text><textPath href="#pbadge" textLength="286" lengthAdjust="spacing">Marketing Visual Inteligente ·</textPath></text></svg>
      <span class="hero__badge-arrow"><svg class="i-arrow" viewBox="0 0 24 24"><path d="M12 4v16m-6-6 6 6 6-6"/></svg></span>
    </button>`}
  </div>
  ${visual ? `<figure class="phero__media" data-reveal="clip"><div class="phero__img" data-parallax="12">${img(r, visual, { alt, eager: true, sizes: '(max-width:900px) 100vw, 60vw' })}</div></figure>` : ''}
</section>`;
}

function ctaBand(r, { kicker = 'Iniciemos la conversación', title = 'Tu próximo gran proyecto|comienza con una conversación.', text = 'Conversemos sobre los desafíos de tu marca y el valor que una solución visual bien pensada puede aportar.', href = 'contacto.html' } = {}) {
  return `<section class="cta" data-theme="light">
  <div class="wrap cta__inner">
    ${eyebrow(kicker)}
    <h2 class="cta__title" data-split>${em(title)}</h2>
    <p class="cta__text" data-reveal>${esc(text)}</p>
    <a class="cta__circle" href="${r}${href}" data-magnetic="0.4" data-cursor="Hablemos"><span>Iniciar<br>proyecto</span>${arrow}</a>
  </div>
</section>`;
}

/* ---------- reusable blocks ---------- */
function workCard(r, { href, visual, alt, tag, title, desc, cat = '', big = false }) {
  return `<article class="wcard${big ? ' wcard--big' : ''}"${cat ? ` data-category="${cat}"` : ''} data-reveal>
  <a href="${href}" data-cursor="Ver">
    <div class="wcard__media"><div class="wcard__img" data-parallax="8">${img(r, visual, { alt, sizes: big ? '(max-width:900px) 100vw, 60vw' : '(max-width:900px) 100vw, 33vw' })}</div></div>
    <div class="wcard__info"><p class="wcard__tag">${esc(tag)}</p><h3 class="wcard__title">${esc(title)} ${arrow}</h3>${desc ? `<p class="wcard__desc">${esc(desc)}</p>` : ''}</div>
  </a>
</article>`;
}

function divisionList(r) {
  return `<ol class="dlist" data-hover-media>
${C.divisions
  .map(
    (d, i) => `  <li class="dlist__row" data-media="${r}assets/images/${d.visual}-1280.webp" data-reveal>
    <span class="dlist__num">${pad(i + 1)}</span>
    <div class="dlist__head"><h3 class="dlist__title">${esc(d.title)}</h3><p class="dlist__desc">${esc(d.desc)}</p></div>
    <div class="dlist__links">${d.links.map((l) => `<a href="${r}servicios/${l}.html">${esc(svc(l).short)} ${arrow}</a>`).join('')}</div>
    <span class="dlist__icon">${icon(r, DIV_ICONS[i])}</span>
    <div class="dlist__thumb">${img(r, d.visual, { alt: '', sizes: '(max-width:900px) 100vw, 1px' })}</div>
  </li>`,
  )
  .join('\n')}
</ol>
<div class="hover-media" aria-hidden="true"><div class="hover-media__inner"><img alt="" width="640" height="427"></div></div>`;
}

function marquee(words, dir = 1, cls = '') {
  const line = words.map((w) => `<span class="marquee__word">${esc(w)}</span><span class="marquee__star">✳</span>`).join('');
  return `<div class="marquee ${cls}" aria-hidden="true" data-marquee="${dir}"><div class="marquee__track"><div class="marquee__group">${line}</div><div class="marquee__group">${line}</div></div></div>`;
}

/* ---------- pages ---------- */
const pages = {};

/* HOME */
const SLIDES = [
  { vis: 'vision', label: 'Visión', title: 'Convertimos creatividad, estrategia y tecnología en|experiencias de marca.', text: 'Conectamos lo que tu marca es con todo lo que puede llegar a ser.', href: 'servicios.html', cta: 'Explorar soluciones', link: ['universo-creativo.html', 'Nuestro universo'] },
  { vis: 'strategy', label: 'Estrategia', title: 'La estrategia correcta cambia la|manera de crecer.', text: 'Diagnóstico, posicionamiento y dirección para decidir con claridad.', href: 'servicios/consultoria-estrategica.html', cta: 'Estrategia de marca', link: ['servicios/branding-identidad.html', 'Branding e identidad'] },
  { vis: 'packaging', label: 'Packaging', title: 'Diseñar el empaque es diseñar la|primera experiencia.', text: 'Diseño gráfico y estructural, preprensa y visualización 3D.', href: 'micrositios/packaging-studio.html', cta: 'Packaging Studio', link: ['servicios/packaging-empaques.html', 'Ver servicio'] },
  { vis: 'retail', label: 'Retail', title: 'El punto de venta también|cuenta historias.', text: 'Shopper marketing, exhibidores y espacios comerciales que comunican con intención.', href: 'micrositios/retail-lab.html', cta: 'Retail Lab', link: ['servicios/shopper-marketing.html', 'Ver servicio'] },
  { vis: 'events', label: 'Espacios', title: 'Una marca puede|convertirse en espacio.', text: 'Stands, escenografías y experiencias visuales para entornos de exhibición.', href: 'micrositios/brand-spaces.html', cta: 'Brand Spaces', link: ['servicios/experiencia-eventos.html', 'Ver servicio'] },
  { vis: 'digital', label: 'Digital', title: 'Interfaces que convierten ideas en|productos digitales.', text: 'Web, e-commerce, apps y prototipos con foco en la experiencia.', href: 'servicios/desarrollo-web.html', cta: 'Web y e-commerce', link: ['servicios/diseno-web-apps.html', 'Apps y Web Apps'] },
];

function hero() {
  const n = SLIDES.length;
  const imgs = SLIDES.map((s, i) => img('', s.vis, { alt: '', cls: `hero__img${i === 0 ? ' is-active' : ''}`, eager: i === 0 })).join('');
  const slides = SLIDES.map(
    (s, i) => `<article class="hero__slide${i === 0 ? ' is-active' : ''}" data-slide="${i}" aria-roledescription="diapositiva" aria-label="${i + 1} de ${n}: ${s.label}"${i ? ' aria-hidden="true"' : ''}>
      <p class="hero__eyebrow"><span class="hero__eyebrow-num">${pad(i + 1)}</span><span class="hero__eyebrow-line"></span><span>${s.label}</span></p>
      <h2 class="hero__title">${em(s.title)}</h2>
      <p class="hero__text">${esc(s.text)}</p>
      <div class="hero__cta">${btn(s.href, s.cta, 'primary', i ? ' tabindex="-1"' : '')}${tlink(s.link[0], s.link[1], i ? ' tabindex="-1"' : '')}</div>
    </article>`,
  ).join('\n    ');
  const nav = SLIDES.map(
    (s, i) => `<li><button type="button" class="hero__dot${i === 0 ? ' is-active' : ''}" data-goto="${i}" aria-label="Ir a la diapositiva ${i + 1}: ${s.label}"${i === 0 ? ' aria-current="true"' : ''}><span class="hero__dot-num">${pad(i + 1)}</span><span class="hero__dot-label">${s.label}</span><span class="hero__dot-bar"><i></i></span></button></li>`,
  ).join('');
  return `<section class="hero" data-hero data-theme="dark" aria-roledescription="carrusel" aria-label="Elemente — destacados">
  <h1 class="sr-only">Elemente — Estrategia visual, diseño y tecnología creativa</h1>
  <div class="hero__media" data-hero-media>
    <div class="hero__imgs">${imgs}</div>
    <canvas class="hero__canvas" aria-hidden="true"></canvas>
    <div class="hero__shade"></div>
  </div>
  <div class="hero__lens" aria-hidden="true"><span class="hero__lens-ring"></span><span class="hero__lens-coords" data-lens-coords>X 0.50 · Y 0.50</span></div>
  <div class="hero__stage" aria-live="polite">
    ${slides}
  </div>
  <div class="hero__ui">
    <div class="hero__count" aria-hidden="true"><span class="hero__count-cur"><span data-count>01</span></span><span class="hero__count-sep"></span><span class="hero__count-total">${pad(n)}</span></div>
    <ol class="hero__nav">${nav}</ol>
    <div class="hero__ctrls">
      <button type="button" class="hero__ctrl" data-prev aria-label="Diapositiva anterior" data-magnetic>${arrowLeft}</button>
      <button type="button" class="hero__ctrl hero__ctrl--pause" data-toggle aria-label="Pausar presentación" aria-pressed="false" data-magnetic><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5-12-7.5Z"/></svg></button>
      <button type="button" class="hero__ctrl" data-next aria-label="Diapositiva siguiente" data-magnetic>${arrowRight}</button>
    </div>
  </div>
  <a class="hero__badge" href="#manifiesto" aria-label="Desliza para descubrir" data-magnetic="0.3">
    <svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="badge-path" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0"/></defs><text><textPath href="#badge-path" textLength="286" lengthAdjust="spacing">Desliza para descubrir · Elemente ·</textPath></text></svg>
    <span class="hero__badge-arrow"><svg class="i-arrow" viewBox="0 0 24 24"><path d="M12 4v16m-6-6 6 6 6-6"/></svg></span>
  </a>
</section>`;
}

pages['index.html'] = () => {
  const r = '';
  const ex = C.explorations;
  const body = `${hero()}
${marquee(['Estrategia', 'Branding', 'Packaging', 'Retail', 'Digital', 'Inteligencia artificial', 'Creative technology', 'Espacios de marca'], 1, 'marquee--hero')}

<section class="manifesto" id="manifiesto" data-theme="light">
  <div class="wrap manifesto__grid">
    <div class="manifesto__aside">
      ${eyebrow('Nuestro pensamiento', '01')}
      <figure class="manifesto__eye" data-reveal="clip"><div data-parallax="10"><img src="assets/images/brand-eye.webp" width="988" height="665" alt="Mirada iluminada en azul y turquesa del sistema gráfico de Elemente" loading="lazy" decoding="async"></div><figcaption>Una mirada que conecta ideas.</figcaption></figure>
    </div>
    <div class="manifesto__copy">
      <h2 class="manifesto__title" data-split>Pensamiento estratégico. <em>Expresión extraordinaria.</em></h2>
      <p class="manifesto__text" data-scrub-words>En Elemente entendemos que cada desafío de comunicación representa una oportunidad para construir una solución visual más estratégica. Combinamos análisis, creatividad y criterio técnico para desarrollar experiencias de marca coherentes, funcionales y pensadas para su aplicación real.</p>
      <div class="manifesto__pillars">
        ${C.differentiators.slice(0, 3).map(([t, d], i) => `<div class="pillar" data-reveal><span class="pillar__num">${pad(i + 1)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}
      </div>
      ${btn('nosotros.html', 'Conoce Elemente', 'dark')}
    </div>
  </div>
</section>

<section class="section" id="servicios" data-theme="dark">
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow('Qué hacemos', '02')}<h2 class="shead__title" data-split>Soluciones que conectan <em>negocio y diseño.</em></h2></div>
      <div class="shead__side"><p data-reveal>Seis divisiones y once especialidades para acompañar a las marcas desde el planteamiento estratégico hasta cada aplicación visual.</p>${tlink('servicios.html', 'Todos los servicios')}</div>
    </div>
    ${divisionList(r)}
  </div>
</section>

<section class="hscroll" data-hscroll data-theme="dark" aria-labelledby="universo-title">
  <div class="hscroll__pin">
    <div class="wrap hscroll__head">
      ${eyebrow('Universo creativo', '03')}
      <h2 class="shead__title" id="universo-title" data-split>De la idea a su <em>aplicación real.</em></h2>
      <p class="hscroll__note">Exploraciones originales que muestran nuestras capacidades. No representan clientes ni proyectos ejecutados.</p>
    </div>
    <div class="hscroll__track" data-hscroll-track>
      ${ex
        .map(
          (e, i) => `<article class="hcard">
        <a href="exploraciones/${e.slug}.html" data-cursor="Explorar">
          <div class="hcard__media"><div class="hcard__img">${img(r, e.visual, { alt: `Visualización conceptual: ${e.title}`, sizes: '(max-width:900px) 85vw, 42vw' })}</div><span class="hcard__num">${e.num}</span></div>
          <div class="hcard__info"><p class="wcard__tag">${esc(e.tag)} · Exploración conceptual</p><h3 class="hcard__title">${esc(e.title)} ${arrow}</h3><p>${esc(e.desc)}</p></div>
        </a>
      </article>`,
        )
        .join('\n      ')}
      <div class="hcard hcard--end"><a href="universo-creativo.html" data-cursor="Ver todo"><span class="hcard__end-label">Ver universo creativo</span><span class="hcard__end-icon">${arrow}</span></a></div>
    </div>
    <div class="wrap hscroll__progress" aria-hidden="true"><span class="hscroll__bar"><i data-hscroll-bar></i></span></div>
  </div>
</section>

<section class="steps" data-steps data-theme="light">
  <div class="wrap steps__grid">
    <div class="steps__sticky">
      ${eyebrow('Cómo trabajamos', '04')}
      <h2 class="shead__title" data-split>De la estrategia a la <em>experiencia visual.</em></h2>
      <div class="steps__counter" aria-hidden="true"><span class="steps__counter-num" data-steps-num>01</span><span class="steps__counter-total">/ 07</span></div>
      ${btn('metodologia.html', 'Nuestra metodología', 'dark')}
    </div>
    <ol class="steps__list">
      ${C.methodology.map(([n, t, d]) => `<li class="step" data-step="${n}"><span class="step__num">${n}</span><div><h3 class="step__title">${esc(t)}</h3><p>${esc(d)}</p></div></li>`).join('\n      ')}
    </ol>
  </div>
</section>

<section class="section" data-theme="dark">
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow('Universos especializados', '05')}<h2 class="shead__title" data-split>Una misma visión. <em>Diferentes contextos.</em></h2></div>
    </div>
    <div class="panels">
      ${C.microsites
        .map(
          (m, i) => `<a class="panel${i === 0 ? ' is-active' : ''}" href="micrositios/${m.slug}.html" data-cursor="Entrar">
        <div class="panel__img">${img(r, m.visual, { alt: '', sizes: '(max-width:900px) 100vw, 60vw' })}</div>
        <span class="panel__vlabel">${esc(m.eyebrow.split('/').pop().trim())}</span>
        <div class="panel__info"><span class="panel__num">Micrositio ${m.num}</span><h3 class="panel__title">${esc(m.title)}</h3><p>${esc(m.desc)}</p><span class="tlink"><span>Entrar al universo</span>${arrow}</span></div>
      </a>`,
        )
        .join('\n      ')}
    </div>
  </div>
</section>

${marquee(['Apps y Web Apps', 'Creative Technology Lab', 'AI Creative Studio', '3D e interacción'], -1, 'marquee--outline')}

<section class="section" data-theme="dark">
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow('Innovación con dirección creativa', '06')}<h2 class="shead__title" data-split>Tecnología que amplía <em>las posibilidades.</em></h2></div>
      <div class="shead__side"><p data-reveal>La tecnología amplía las posibilidades; la dirección creativa mantiene la intención y la coherencia.</p></div>
    </div>
    <div class="lab">
      ${['diseno-web-apps', 'creative-technology', 'ai-creative-studio']
        .map((slug, i) => {
          const s = svc(slug);
          const vis = slug === 'ai-creative-studio' ? 'ideas' : s.visual;
          return `<a class="lab__card" href="servicios/${slug}.html" data-tilt data-reveal data-cursor="Ver">
        <div class="lab__img">${img(r, vis, { alt: '', sizes: '(max-width:900px) 100vw, 33vw' })}</div>
        <div class="lab__body"><span class="lab__num">${pad(i + 1)}</span><h3>${esc(s.short)}</h3><p>${esc(s.desc)}</p><span class="lab__go">${arrow}</span></div>
      </a>`;
        })
        .join('\n      ')}
    </div>
  </div>
</section>

<section class="section section--tight" data-theme="light">
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow('Pensamiento visual', '07')}<h2 class="shead__title" data-split>Ideas para <em>mirar más allá.</em></h2></div>
      <div class="shead__side">${tlink('insights.html', 'Explorar ideas')}</div>
    </div>
    <div class="grid3">
      ${C.articles.slice(0, 3).map((a) => workCard(r, { href: `insights/${a.slug}.html`, visual: a.visual, alt: '', tag: a.tag, title: a.title, desc: a.intro })).join('\n      ')}
    </div>
  </div>
</section>
${ctaBand(r)}`;
  return layout({ r, page: 'index.html', title: 'Estrategia visual, diseño y tecnología creativa', desc: 'Diseñamos identidades, experiencias visuales, plataformas digitales y soluciones creativas inteligentes para marcas que buscan diferenciarse.', body, cls: 'is-home', heroPreload: 'vision' });
};

/* SERVICIOS (hub) */
pages['servicios.html'] = () => {
  const r = '';
  const body = `${pageHero(r, {
    kicker: '6 divisiones / 11 especialidades',
    crumbs: [[null, 'Servicios']],
    title: 'Ideas que evolucionan.|Experiencias que impactan.',
    lead: 'Estrategia, creatividad, tecnología y diseño conectados para transformar marcas, productos y negocios.',
    visual: 'vision',
    alt: 'Lente de cristal atravesada por luz turquesa',
    actions: `${btn('#especialidades', 'Explorar servicios')}${tlink('contacto.html', 'Iniciar un proyecto')}`,
  })}
<section class="section" data-theme="light">
  <div class="wrap">
    <div class="shead"><div>${eyebrow('Nuestro universo', '01')}<h2 class="shead__title" data-split>Seis formas de <em>conectar ideas.</em></h2></div></div>
    ${divisionList(r)}
  </div>
</section>
<section class="section" id="especialidades" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow('Especialidades', '02')}<h2 class="shead__title" data-split>Once especialidades. <em>Una visión conectada.</em></h2></div>
    <div class="shead__side"><p data-reveal>Selecciona una especialidad para conocer capacidades, entregables y preguntas frecuentes.</p></div></div>
    <ol class="slist">
      ${C.services
        .map(
          (s) => `<li class="slist__item" data-reveal>
        <a href="servicios/${s.slug}.html" class="slist__link" data-cursor="Ver">
          <span class="slist__num">${pad(s.num)}</span>
          <span class="slist__title"><span>${esc(s.title)}</span></span>
          <span class="slist__desc">${esc(s.desc)}</span>
          <span class="slist__img">${img(r, s.visual, { alt: '', sizes: '240px' })}</span>
          <span class="slist__go">${arrow}</span>
        </a>
      </li>`,
        )
        .join('\n      ')}
    </ol>
  </div>
</section>
<section class="section section--statement" data-theme="dark">
  <div class="wrap">
    <h2 class="statement" data-scrub-words>Estrategia + Diseño + Inteligencia Artificial + Tecnología. Conectamos disciplinas según el desafío de tu marca.</h2>
    <div class="statement__foot" data-reveal>${tlink('universo-creativo.html', 'Ver exploraciones conceptuales')}</div>
  </div>
</section>
${ctaBand(r)}`;
  return layout({ r, page: 'servicios.html', title: 'Servicios', desc: 'Seis divisiones y once especialidades: estrategia, branding, diseño, packaging, retail, web, apps, creative technology, IA y 3D.', body });
};

/* SERVICE DETAIL */
function servicePage(s, i) {
  const r = '../';
  const next = C.services[(i + 1) % C.services.length];
  const prev = C.services[(i - 1 + C.services.length) % C.services.length];
  const body = `${pageHero(r, {
    kicker: `Servicio ${pad(s.num)} / 11`,
    crumbs: [[`${r}servicios.html`, 'Servicios'], [null, s.short]],
    title: s.title,
    lead: s.lead,
    visual: s.visual === 'graphic' && s.slug === 'ai-creative-studio' ? 'ideas' : s.visual,
    alt: `Exploración visual de ${s.short}`,
    actions: `${btn(`${r}contacto.html?servicio=${s.slug}`, 'Solicitar propuesta')}${tlink('#capacidades', 'Ver capacidades')}`,
  })}
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow('Enfoque', '01')}
    <h2 class="intro__title" data-split>Diseño con una <em>intención comercial.</em></h2>
    <div class="intro__cols">${(s.intro || []).map((p) => `<p data-reveal>${esc(p)}</p>`).join('')}</div>
  </div>
</section>
<section class="section" id="capacidades" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow('Capacidades', '02')}<h2 class="shead__title" data-split>Capacidades y <em>aplicaciones.</em></h2></div><div class="shead__side"><p data-reveal>${s.caps.length} capacidades que se combinan según el alcance de cada proyecto.</p></div></div>
    <ol class="caps">${s.caps.map((c, k) => `<li class="caps__item" data-reveal><span class="caps__num">${pad(k + 1)}</span><span class="caps__txt">${esc(c.replace(/\.$/, ''))}</span></li>`).join('')}</ol>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap deliver">
    <div>${eyebrow('Entregables', '03')}<h2 class="shead__title" data-split>Qué recibe <em>tu equipo.</em></h2><p class="deliver__note" data-reveal>Formatos, derechos de uso, revisiones y archivos editables se detallan en la propuesta comercial.</p></div>
    <ul class="deliver__list">${(s.deliverables || []).map((d, k) => `<li class="deliver__card" data-reveal><span class="deliver__num">${pad(k + 1)}</span><h3>${esc(d)}</h3></li>`).join('')}</ul>
  </div>
</section>
<section class="section" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow('Proceso', '04')}<h2 class="shead__title" data-split>Del desafío <em>a la solución.</em></h2></div><div class="shead__side">${tlink(`${r}metodologia.html`, 'Conoce nuestra metodología')}</div></div>
    <ol class="flow">${(s.steps || []).map((st, k) => `<li class="flow__step" data-reveal><span class="flow__num">${pad(k + 1)}</span><span class="flow__line" aria-hidden="true"></span><h3>${esc(st)}</h3></li>`).join('')}</ol>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap value">
    <figure class="value__media" data-reveal="clip"><div data-parallax="10">${img(r, s.visual, { alt: `Exploración visual de ${s.short}`, sizes: '(max-width:900px) 100vw, 50vw' })}</div></figure>
    <div class="value__copy">
      ${eyebrow('Valor para tu marca', '05')}
      <h2 class="shead__title" data-split>${esc(s.value?.title || '')}</h2>
      <p data-reveal>${esc(s.value?.text || '')}</p>
      <p class="note" data-reveal>Las imágenes muestran conceptos visuales; no se presentan como resultados comerciales de clientes.</p>
      ${tlink(`${r}universo-creativo.html`, 'Ver exploraciones conceptuales')}
    </div>
  </div>
</section>
<section class="section" data-theme="dark">
  <div class="wrap faq">
    <div>${eyebrow('Preguntas frecuentes', '06')}<h2 class="shead__title" data-split>Lo que suelen <em>preguntarnos.</em></h2></div>
    <div class="faq__list">${(s.faq || []).map(([q, a]) => `<details class="faq__item" data-reveal><summary><span>${esc(q)}</span>${plus}</summary><div class="faq__a"><p>${esc(a)}</p></div></details>`).join('')}</div>
  </div>
</section>
<section class="section section--tight" data-theme="dark">
  <div class="wrap">
    ${eyebrow('Servicios que se complementan')}
    <div class="related">${(s.related || []).map((slug) => { const x = svc(slug); return `<a class="related__item" href="${slug}.html" data-reveal><span class="related__num">${pad(x.num)}</span><span>${esc(x.title)}</span>${arrow}</a>`; }).join('')}</div>
  </div>
</section>
<nav class="nextnav" aria-label="Más servicios" data-theme="dark">
  <a class="nextnav__prev" href="${prev.slug}.html">${arrowLeft}<span><small>Anterior</small>${esc(prev.short)}</span></a>
  <a class="nextnav__next" href="${next.slug}.html" data-cursor="Siguiente">
    <span class="nextnav__img">${img(r, next.visual, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>Siguiente servicio · ${pad(next.num)}</small><span class="nextnav__title">${esc(next.short)}</span></span>${arrowRight}
  </a>
</nav>`;
  return layout({ r, page: `servicios/${s.slug}.html`, title: s.title, desc: s.lead, body });
}

/* UNIVERSO CREATIVO */
const PORTFOLIO = [
  { href: 'servicios/ai-creative-studio.html', visual: 'ideas', tag: 'AI Visuals · Concepto creativo', title: 'AI Creative Studio', desc: 'Exploramos nuevas posibilidades de imagen con inteligencia artificial, dirección de arte y criterio profesional.', cat: 'ai' },
  { href: 'servicios/creative-technology.html', visual: 'structure', tag: 'Creative Technology · Concepto creativo', title: 'Creative Technology Lab', desc: 'Desarrollamos herramientas especializadas para simplificar tareas de diseño, revisión gráfica y configuración visual.', cat: 'technology' },
];
const EX_CATS = { 'sistema-de-identidad': 'branding grafico', 'packaging-en-contexto': 'packaging', 'retail-que-conecta': 'retail', 'experiencia-digital': 'digital ux', 'espacios-de-marca': 'eventos 3d' };
const FILTERS = [['all', 'Todo'], ['branding', 'Branding'], ['grafico', 'Diseño gráfico'], ['packaging', 'Packaging'], ['retail', 'Retail'], ['digital', 'Web'], ['ux', 'UX/UI'], ['ai', 'AI Visuals'], ['technology', 'Creative Technology'], ['3d', 'Visualización 3D'], ['eventos', 'Eventos']];

pages['universo-creativo.html'] = () => {
  const r = '';
  const cards = [
    ...C.explorations.map((e) => ({ href: `exploraciones/${e.slug}.html`, visual: e.visual, tag: `${e.tag} · Exploración conceptual`, title: e.title, desc: e.desc, cat: EX_CATS[e.slug] })),
    ...PORTFOLIO,
  ];
  const body = `${pageHero(r, {
    kicker: 'Galería conceptual',
    crumbs: [[null, 'Universo creativo']],
    title: 'Ideas, sistemas|y aplicaciones.',
    lead: 'Exploraciones creativas originales para visualizar posibles soluciones en identidad, packaging, retail, web y espacios de marca.',
  })}
<section class="section section--flush-top" data-theme="dark">
  <div class="wrap">
    <p class="note note--wide" data-reveal>Todas las composiciones de esta galería son ilustraciones conceptuales. No son casos de éxito ni proyectos realizados para terceros.</p>
    <div class="filters" role="group" aria-label="Filtrar exploraciones" data-filters hidden>
      ${FILTERS.map(([k, l], i) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${i === 0}">${l}</button>`).join('')}
      <span class="filters__status" role="status" aria-live="polite">${cards.length} exploraciones</span>
    </div>
    <div class="masonry" data-filter-grid>
      ${cards.map((c, i) => workCard(r, { ...c, alt: `Visualización conceptual: ${c.title}`, big: i === 0 || i === 3 })).join('\n      ')}
    </div>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap">
    <div class="shead"><div>${eyebrow('Experiencias especializadas')}<h2 class="shead__title" data-split>Conoce <em>cada universo.</em></h2></div></div>
    <div class="grid3">${C.microsites.map((m) => workCard(r, { href: `micrositios/${m.slug}.html`, visual: m.visual, alt: '', tag: `Micrositio ${m.num}`, title: m.title })).join('')}</div>
  </div>
</section>
${ctaBand(r)}`;
  return layout({ r, page: 'universo-creativo.html', title: 'Universo creativo', desc: 'Exploraciones conceptuales de Elemente en identidad, packaging, retail, web, IA y espacios de marca.', body });
};

/* EXPLORATION DETAIL */
function explorationPage(e, i) {
  const r = '../';
  const list = C.explorations;
  const prev = list[(i - 1 + list.length) % list.length];
  const next = list[(i + 1) % list.length];
  const s = svc(e.service);
  const body = `<section class="xhero" data-theme="dark">
  <div class="xhero__media" data-reveal="clip"><div class="xhero__img" data-parallax="14">${img(r, e.visual, { alt: `Visualización conceptual: ${e.title}`, eager: true })}</div></div>
  <div class="wrap xhero__copy">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}universo-creativo.html">Universo creativo</a><span>/</span><span aria-current="page">${esc(e.tag)}</span></nav>
    ${eyebrow(`Exploración conceptual / ${e.num}`)}
    <h1 class="phero__title" data-split="hero">${esc(e.title)}</h1>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap xbody">
    <div>${eyebrow('Propósito de la exploración')}<h2 class="shead__title" data-split>${esc(e.h2)}</h2></div>
    <div class="xbody__copy">
      <p class="lead" data-reveal>${esc(e.desc)}</p>
      <ul class="xbody__list">${e.bullets.map((b, k) => `<li data-reveal><span>${pad(k + 1)}</span>${esc(b)}</li>`).join('')}</ul>
      <p class="note" data-reveal>Visualización original ilustrativa de capacidades. No constituye un caso real ni garantiza una ejecución específica.</p>
      ${btn(`${r}servicios/${e.service}.html`, 'Conoce el servicio', 'dark')}
      ${tlink(`${r}servicios/${e.service}.html`, s.title)}
    </div>
  </div>
</section>
<nav class="nextnav" aria-label="Más exploraciones" data-theme="dark">
  <a class="nextnav__prev" href="${prev.slug}.html">${arrowLeft}<span><small>Anterior</small>${esc(prev.title)}</span></a>
  <a class="nextnav__next" href="${next.slug}.html" data-cursor="Siguiente">
    <span class="nextnav__img">${img(r, next.visual, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>Siguiente exploración · ${next.num}</small><span class="nextnav__title">${esc(next.title)}</span></span>${arrowRight}
  </a>
</nav>`;
  return layout({ r, page: `exploraciones/${e.slug}.html`, title: `${e.title} — Exploración conceptual`, desc: e.desc, body });
}

/* MICROSITE */
function micrositePage(m) {
  const r = '../';
  const s = svc(m.service);
  const label = m.eyebrow.split('/').pop().trim();
  const body = `<section class="mhero" data-theme="dark">
  <div class="mhero__media"><div class="mhero__img" data-parallax="18">${img(r, m.visual, { alt: '', eager: true })}</div><div class="mhero__shade"></div></div>
  <div class="wrap mhero__copy">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}universo-creativo.html">Universos</a><span>/</span><span aria-current="page">${esc(label)}</span></nav>
    ${eyebrow(m.eyebrow, m.num)}
    <h1 class="mhero__title" data-split="hero">${esc(m.title)}</h1>
    <p class="phero__lead" data-reveal>${esc(m.desc)}</p>
    <div class="phero__actions" data-reveal>${btn(`${r}contacto.html?servicio=${m.service}`, 'Hablemos de tu proyecto')}${tlink('#proceso', 'Cómo lo pensamos')}</div>
  </div>
  <span class="mhero__giant" aria-hidden="true">${esc(label)}</span>
</section>
${marquee([label, 'Universo Elemente', s.short], 1)}
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow('Un universo, muchas aplicaciones')}
    <h2 class="intro__title" data-split>${esc(m.h2)}</h2>
    <div class="intro__cols">${m.intro.map((p) => `<p data-reveal>${esc(p)}</p>`).join('')}</div>
  </div>
</section>
<section class="steps steps--micro" id="proceso" data-steps data-theme="dark">
  <div class="wrap steps__grid">
    <div class="steps__sticky">
      ${eyebrow('Desarrollo conceptual')}
      <h2 class="shead__title" data-split>Cómo <em>lo pensamos.</em></h2>
      <div class="steps__counter" aria-hidden="true"><span class="steps__counter-num" data-steps-num>01</span><span class="steps__counter-total">/ ${pad(m.steps.length)}</span></div>
    </div>
    <ol class="steps__list">${m.steps.map(([t, d], k) => `<li class="step"><span class="step__num">${pad(k + 1)}</span><div><h3 class="step__title">${esc(t.charAt(0) + t.slice(1).toLowerCase())}</h3><p>${esc(d)}</p></div></li>`).join('')}</ol>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap value">
    <figure class="value__media" data-reveal="clip"><div data-parallax="10">${img(r, m.space_visual, { alt: 'Estudio visual: aplicación conceptual', sizes: '(max-width:900px) 100vw, 50vw' })}</div><figcaption>Estudio visual / aplicación conceptual</figcaption></figure>
    <div class="value__copy">
      ${eyebrow('Posibles aplicaciones')}
      <h2 class="shead__title" data-split>Lo visual cobra sentido <em>en contexto.</em></h2>
      <h3 class="value__sub">${esc(m.apps_title)}</h3>
      <ul class="checklist">${m.apps.map((a) => `<li data-reveal>${esc(a)}</li>`).join('')}</ul>
      <p class="note" data-reveal>Se trata de capacidades disponibles, no de una promesa de alcance automático.</p>
      ${btn(`${r}servicios/${m.service}.html`, 'Ver servicio y capacidades', 'dark')}
    </div>
  </div>
</section>
${ctaBand(r, { title: `Llevemos tu marca|al siguiente nivel.`, href: `contacto.html?servicio=${m.service}` })}`;
  return layout({ r, page: `micrositios/${m.slug}.html`, title: m.title, desc: m.desc, body, cls: 'is-micro' });
}

/* NOSOTROS */
pages['nosotros.html'] = () => {
  const r = '';
  const body = `${pageHero(r, {
    kicker: 'Elemente — Estudio creativo',
    crumbs: [[null, 'Estudio']],
    title: 'La inteligencia detrás|de lo visual.',
    lead: 'Somos una propuesta de consultoría estratégica y diseño visual que transforma objetivos empresariales en soluciones creativas coherentes.',
    visual: 'ideas',
    alt: 'Universo Elemente: exploración visual',
  })}
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow('Lo que nos mueve', '01')}
    <h2 class="intro__title" data-split>Ver antes de crear. <em>Comprender antes de diseñar.</em></h2>
    <div class="intro__cols"><p data-reveal>Creemos en una creatividad que parte del contexto del negocio, se construye con criterio visual y puede trasladarse a soportes reales.</p><p data-reveal>Entendemos el diseño como una herramienta de comunicación, diferenciación y experiencia. Por eso integramos consultoría, identidad, comunicación gráfica, empaques, retail y experiencia digital.</p></div>
  </div>
</section>
<section class="section" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow('Nuestra forma de pensar', '02')}<h2 class="shead__title" data-split>Creatividad con <em>criterio de negocio.</em></h2></div></div>
    <div class="values">${C.differentiators.map(([t, d], i) => `<div class="values__item" data-reveal data-tilt><span class="values__num">${pad(i + 1)}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>
  </div>
</section>
${marquee(['Visión', 'Observación', 'Análisis', 'Creatividad'], 1, 'marquee--outline')}
<section class="section" data-theme="light">
  <div class="wrap value">
    <figure class="value__media value__media--logo" data-reveal="clip"><img src="assets/branding/elemente-logo-original.jpg" width="1536" height="1536" alt="Logotipo original de Elemente" loading="lazy"></figure>
    <div class="value__copy">
      ${eyebrow('Nuestra identidad', '03')}
      <h2 class="shead__title" data-split>Una perspectiva <em>diferente.</em></h2>
      <p data-reveal>El isotipo original de Elemente, con su silueta semejante a un ojo, inspira nuestra narrativa de visión, observación, análisis y creatividad.</p>
      <p data-reveal>Su reinterpretación conceptual en el sitio nunca reemplaza ni altera el logotipo de la marca.</p>
    </div>
  </div>
</section>
${ctaBand(r)}`;
  return layout({ r, page: 'nosotros.html', title: 'Estudio', desc: 'Elemente: consultoría estratégica y diseño visual que transforma objetivos empresariales en soluciones creativas coherentes.', body });
};

/* METODOLOGIA */
pages['metodologia.html'] = () => {
  const r = '';
  const body = `${pageHero(r, {
    kicker: 'Metodología',
    crumbs: [[null, 'Metodología']],
    title: 'De la estrategia a la|experiencia visual.',
    lead: 'Un proceso consultivo organizado en siete etapas, adaptable al alcance real de cada proyecto.',
    visual: 'process',
    alt: 'Plano y volumen: exploración visual del proceso',
  })}
<section class="steps steps--big" data-steps data-theme="dark">
  <div class="wrap steps__grid">
    <div class="steps__sticky">
      ${eyebrow('Así construimos valor')}
      <h2 class="shead__title" data-split>Un buen resultado empieza con <em>buenas preguntas.</em></h2>
      <div class="steps__counter" aria-hidden="true"><span class="steps__counter-num" data-steps-num>01</span><span class="steps__counter-total">/ 07</span></div>
    </div>
    <ol class="steps__list">${C.methodology.map(([n, t, d]) => `<li class="step"><span class="step__num">${n}</span><div><p class="step__kicker">Etapa ${n}</p><h3 class="step__title">${esc(t)}</h3><p>${esc(d)}</p></div></li>`).join('')}</ol>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow('Lo que validamos')}
    <h2 class="intro__title" data-split>La creatividad se comprueba <em>en su contexto.</em></h2>
    <div class="intro__cols"><p data-reveal>Revisamos coherencia de marca, jerarquía, legibilidad, formatos, especificaciones y pertinencia comercial antes de cerrar cada solución.</p><p data-reveal>La fabricación, impresión, montaje o ejecución de terceros se incluye únicamente si está expresamente acordada en la propuesta comercial.</p></div>
  </div>
</section>
${ctaBand(r)}`;
  return layout({ r, page: 'metodologia.html', title: 'Metodología', desc: 'Un proceso consultivo de siete etapas: descubrimiento, diagnóstico, concepto, diseño, validación, entrega y aprendizaje.', body });
};

/* INSIGHTS */
pages['insights.html'] = () => {
  const r = '';
  const [first, ...rest] = C.articles;
  const body = `${pageHero(r, {
    kicker: 'Ideas y conocimiento',
    crumbs: [[null, 'Insights']],
    title: 'Diseñar también|es pensar.',
    lead: 'Reflexiones sobre estrategia, diseño visual, empaques, tecnología y experiencias en el punto de venta.',
  })}
<section class="section section--flush-top" data-theme="dark">
  <div class="wrap">
    <a class="feature" href="insights/${first.slug}.html" data-cursor="Leer" data-reveal>
      <div class="feature__img"><div data-parallax="10">${img(r, first.visual, { alt: '', sizes: '(max-width:900px) 100vw, 60vw' })}</div></div>
      <div class="feature__info"><p class="wcard__tag">${esc(first.tag)} · Destacado</p><h2 class="feature__title">${esc(first.title)}</h2><p>${esc(first.intro)}</p><span class="tlink"><span>Leer artículo</span>${arrow}</span></div>
    </a>
    <div class="grid3 grid3--mt">${rest.map((a) => workCard(r, { href: `insights/${a.slug}.html`, visual: a.visual, alt: '', tag: a.tag, title: a.title, desc: a.intro })).join('')}</div>
  </div>
</section>
${ctaBand(r)}`;
  return layout({ r, page: 'insights.html', title: 'Insights', desc: 'Ideas de Elemente sobre estrategia, diseño visual, packaging, retail, producto digital, IA y visualización 3D.', body });
};

function articlePage(a, i) {
  const r = '../';
  const s = svc(a.service);
  const next = C.articles[(i + 1) % C.articles.length];
  const body = `<article class="article">
<header class="ahero" data-theme="dark">
  <div class="wrap ahero__inner">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}insights.html">Insights</a><span>/</span><span aria-current="page">${esc(a.tag)}</span></nav>
    ${eyebrow(a.tag)}
    <h1 class="ahero__title" data-split="hero">${esc(a.title)}</h1>
    <p class="phero__lead" data-reveal>${esc(a.intro)}</p>
  </div>
  <figure class="ahero__media wrap" data-reveal="clip"><div data-parallax="10">${img(r, a.visual, { alt: '', eager: true, sizes: '(max-width:1440px) 92vw, 1320px' })}</div></figure>
</header>
<div class="section" data-theme="light">
  <div class="wrap prose">
    ${a.body.map(([h, p]) => `<h2 data-reveal>${esc(h)}</h2><p data-reveal>${esc(p)}</p>`).join('\n    ')}
    <aside class="prose__aside" data-reveal><p class="eyebrow"><span>Servicio relacionado</span></p><a href="${r}servicios/${a.service}.html" class="related__item"><span class="related__num">${pad(s.num)}</span><span>${esc(s.title)}</span>${arrow}</a></aside>
  </div>
</div>
</article>
<nav class="nextnav" aria-label="Más artículos" data-theme="dark">
  <a class="nextnav__prev" href="${r}insights.html">${arrowLeft}<span><small>Volver</small>Todos los artículos</span></a>
  <a class="nextnav__next" href="${next.slug}.html" data-cursor="Leer">
    <span class="nextnav__img">${img(r, next.visual, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>Siguiente artículo</small><span class="nextnav__title">${esc(next.title)}</span></span>${arrowRight}
  </a>
</nav>`;
  return layout({ r, page: `insights/${a.slug}.html`, title: a.title, desc: a.intro, body });
}

/* CONTACTO */
pages['contacto.html'] = () => {
  const r = '';
  const options = C.services.map((s) => `<option value="${s.slug}">${esc(s.title)}</option>`).join('');
  const body = `${pageHero(r, {
    kicker: 'Contacto',
    crumbs: [[null, 'Contacto']],
    title: 'Hablemos de tu|próximo proyecto.',
    lead: 'Cuéntanos qué necesita tu empresa. Transformemos ese desafío en una solución visual inteligente.',
  })}
<section class="section section--flush-top" data-theme="dark">
  <div class="wrap contact">
    <div class="contact__info">
      ${eyebrow('Iniciemos la conversación')}
      <h2 class="shead__title" data-split>Una buena idea empieza <em>por escucharte.</em></h2>
      <p data-reveal>Comparte los objetivos de tu empresa, el contexto y las soluciones que estás buscando.</p>
      <div class="contact__channels">
        <a class="channel" href="mailto:${brand.email}" data-reveal><span class="channel__k">Correo</span><span class="channel__v">${brand.email}</span>${arrow}</a>
        <a class="channel" href="${WA}" target="_blank" rel="noopener noreferrer" data-reveal><span class="channel__k">WhatsApp</span><span class="channel__v">+593 98 430 1392</span>${arrow}</a>
      </div>
      <p class="note" data-reveal>La disponibilidad y los tiempos de respuesta se coordinan directamente durante el contacto.</p>
    </div>
    <form class="form" id="project-form" novalidate data-reveal data-email="${brand.email}" data-wa="${brand.whatsapp}">
      <h3 class="form__title">Cuéntanos tu proyecto.</h3>
      <p class="form__hint">Los campos marcados con * son obligatorios.</p>
      <div class="field"><input id="f-name" name="name" type="text" autocomplete="name" required placeholder=" " maxlength="120"><label for="f-name">Nombre completo *</label></div>
      <div class="field"><input id="f-company" name="company" type="text" autocomplete="organization" placeholder=" " maxlength="120"><label for="f-company">Empresa</label></div>
      <div class="field"><input id="f-email" name="email" type="email" autocomplete="email" required placeholder=" " maxlength="160"><label for="f-email">Correo electrónico *</label></div>
      <div class="field field--select"><select id="service" name="service"><option value="">Selecciona un servicio</option>${options}<option value="orientacion">Necesito orientación</option></select><label for="service">Servicio de interés</label></div>
      <div class="field"><textarea id="f-msg" name="message" rows="5" required placeholder=" " maxlength="3000"></textarea><label for="f-msg">Cuéntanos tu proyecto *</label></div>
      <label class="check"><input type="checkbox" name="privacy" required><span>He leído la <a href="privacidad.html">política de privacidad</a> y acepto que mis datos sean tratados para atender esta solicitud. *</span></label>
      <div class="form__actions">
        <button class="btn btn--primary" type="submit" data-send="email" data-magnetic><span class="btn__label"><span data-text="Enviar por correo">Enviar por correo</span></span><span class="btn__icon">${arrow}</span></button>
        <button class="btn btn--ghost" type="submit" data-send="whatsapp" data-magnetic><span class="btn__label"><span data-text="Enviar por WhatsApp">Enviar por WhatsApp</span></span><span class="btn__icon">${arrow}</span></button>
      </div>
      <p class="form__feedback" id="form-feedback" role="status" aria-live="polite"></p>
      <p class="form__hint">El formulario prepara tu mensaje en tu aplicación de correo o en WhatsApp; no almacenamos datos en este sitio.</p>
    </form>
  </div>
</section>`;
  return layout({ r, page: 'contacto.html', title: 'Contacto', desc: 'Hablemos de tu próximo proyecto de estrategia visual, branding, packaging, retail o experiencia digital.', body });
};

/* PRIVACIDAD */
pages['privacidad.html'] = () => {
  const r = '';
  const body = `${pageHero(r, { kicker: 'Legal', crumbs: [[null, 'Privacidad']], title: 'Política de privacidad.', lead: 'Información preliminar sobre el tratamiento de datos para solicitudes de contacto.' })}
<section class="section section--flush-top" data-theme="light">
  <div class="wrap prose">
    <p class="note note--wide"><strong>Estado: documento preliminar.</strong> Esta política debe ser revisada y completada con la información jurídica de la entidad responsable.</p>
    <h2>1. Responsable y contacto</h2><p>Marca: Elemente. Correo de atención: <a href="mailto:${brand.email}">${brand.email}</a>. <em>Pendiente: razón social, RUC, domicilio del responsable y contacto para ejercicio de derechos.</em></p>
    <h2>2. Datos tratados</h2><p>El formulario de contacto no envía ni almacena datos en este sitio: prepara un mensaje con nombre, correo electrónico, empresa (opcional), servicio de interés y descripción del proyecto, que se abre en tu aplicación de correo o en WhatsApp para que decidas si enviarlo.</p>
    <h2>3. Finalidad y conservación</h2><p>Atender la consulta y preparar una respuesta o propuesta comercial a solicitud del interesado. <em>Pendiente: determinar y publicar plazos de conservación y base legal conforme a la normativa aplicable.</em></p>
    <h2>4. Destinatarios y proveedores</h2><p>Los mensajes que decidas enviar se procesan a través del proveedor de correo o de WhatsApp que utilices. El sitio se sirve mediante Cloudflare. <em>Pendiente: identificar proveedores, ubicación de tratamiento y posibles transferencias.</em></p>
    <h2>5. Derechos</h2><p>Para consultas relacionadas con tus datos, escribe a <a href="mailto:${brand.email}">${brand.email}</a>. La versión definitiva detallará los mecanismos y plazos aplicables para ejercer tus derechos.</p>
    <h2>6. Cookies y cambios</h2><p>Este sitio no utiliza cookies de analítica ni publicidad. Solo usa almacenamiento local de sesión para recordar si ya viste la animación de entrada. La política puede actualizarse cuando se defina el responsable y se completen los requisitos legales.</p>
  </div>
</section>`;
  return layout({ r, page: 'privacidad.html', title: 'Política de privacidad', desc: 'Información preliminar sobre el tratamiento de datos para solicitudes de contacto con Elemente.', body });
};

/* 404 */
pages['404.html'] = () => {
  const r = '/';
  const body = `<section class="nf" data-theme="dark">
  <div class="nf__eye" aria-hidden="true"><svg viewBox="0 0 120 64"><path d="M4 32C22 8 44 4 60 4s38 4 56 28C98 56 76 60 60 60S22 56 4 32Z"/><circle cx="60" cy="32" r="17" data-eye-iris/></svg></div>
  <div class="wrap nf__copy">
    <p class="nf__code">404</p>
    <h1 class="phero__title" data-split="hero">Esta página <em>no está aquí.</em></h1>
    <p class="phero__lead">Pero siempre hay una nueva perspectiva desde donde comenzar.</p>
    <div class="phero__actions">${btn('/index.html', 'Volver al inicio')}${tlink('/servicios.html', 'Ver servicios')}</div>
  </div>
</section>`;
  return layout({ r, page: '404.html', title: 'Página no encontrada', desc: 'La página solicitada no existe.', body });
};

/* ---------- write ---------- */
const write = (rel, html) => {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, html);
};
let count = 0;
for (const [rel, fn] of Object.entries(pages)) { write(rel, fn()); count++; }
C.services.forEach((s, i) => { write(`servicios/${s.slug}.html`, servicePage(s, i)); count++; });
C.explorations.forEach((e, i) => { write(`exploraciones/${e.slug}.html`, explorationPage(e, i)); count++; });
C.microsites.forEach((m) => { write(`micrositios/${m.slug}.html`, micrositePage(m)); count++; });
C.articles.forEach((a, i) => { write(`insights/${a.slug}.html`, articlePage(a, i)); count++; });
const urls = [...Object.keys(pages).filter((p) => p !== '404.html'), ...C.services.map((s) => `servicios/${s.slug}.html`), ...C.explorations.map((e) => `exploraciones/${e.slug}.html`), ...C.microsites.map((m) => `micrositios/${m.slug}.html`), ...C.articles.map((a) => `insights/${a.slug}.html`)];
let robots = 'User-agent: *\nAllow: /\n';
if (SITE_URL) {
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE_URL}/${u === 'index.html' ? '' : u}</loc></url>`).join('\n')}\n</urlset>\n`);
  robots += `Sitemap: ${SITE_URL}/sitemap.xml\n`;
}
write('robots.txt', robots);
console.log(`✓ ${count} páginas generadas en public/${SITE_URL ? ` · sitemap para ${SITE_URL}` : ' · sin SITE_URL: se omiten canonical y sitemap'}`);
