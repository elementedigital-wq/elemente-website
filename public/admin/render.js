/* Elemente — renderer isomórfico.
   Convierte el contenido (src/content.json o el guardado en el CMS) en HTML.
   Lo usan: scripts/build.mjs (sitio estático), worker/index.js (sitio en vivo)
   y el editor del CMS (vista previa instantánea en el navegador).
   Sin dependencias ni APIs de Node. */
import { steps as qSteps, questionsOf as qQuestions, optionsOf as qOptions, optionHint } from './quote.js';
import { fillVars } from './seo.js';
import { LANGS, i18nOn, splitLang, langPath, translateContent, dictFor, localizeHtml, UI_JS } from './i18n.js';

/* Idioma de la página que se está generando (el render es síncrono). En inglés las páginas viven en /en/…:
   los enlaces internos relativos siguen dentro de /en/ y los recursos (assets) suben un nivel. */
let LANG = 'es';
let DICT = {};
const t = (s) => (typeof DICT[s] === 'string' && DICT[s].trim() ? DICT[s] : s);
const ar = (r) => (LANG === 'es' || r === '/' ? r : `../${r}`);

export const VERSION = '4.7.0';

/* ---------- bibliotecas editables desde el CMS ---------- */
export const BUILTIN_IMAGES = ['vision', 'strategy', 'graphic', 'packaging', 'digital', 'structure', 'events', 'branding', 'retail', 'ideas', 'stage', 'process', 'retail-space', 'core',
  /* Tarjetas de soluciones, pasos del proceso y pasos de los micrositios (fotografía editorial) */
  'svc-sitios-web', 'svc-tiendas', 'svc-catalogos', 'svc-landing', 'svc-crm', 'svc-erp', 'svc-webapps',
  /* Imágenes listas de las tarjetas de soluciones (sin interfaz encima) */
  'sol-sitios-web', 'sol-tiendas', 'sol-catalogos', 'sol-landing', 'sol-crm', 'sol-erp', 'sol-webapps',
  'paso-diagnostico', 'paso-propuesta', 'paso-diseno', 'paso-desarrollo', 'paso-lanzamiento', 'paso-soporte',
  'pack-concepto', 'pack-estructura', 'pack-grafico', 'pack-visualizacion', 'pack-arte-final',
  'retail-contexto', 'retail-visibilidad', 'retail-diseno', 'retail-simulacion', 'retail-produccion',
  'eventos-idea', 'eventos-grafico', 'eventos-espacio', 'eventos-visualizacion', 'eventos-especificaciones'];

export const FONT_LIBRARY = {
  'Inter': { local: true, stack: 'Inter,system-ui,sans-serif' },
  'Inter Tight': { local: true, stack: "'Inter Tight',Inter,system-ui,sans-serif" },
  'Monument Extended': { local: true, stack: "'Monument Extended','Space Grotesk',system-ui,sans-serif" },
  'Instrument Serif': { local: true, stack: "'Instrument Serif',Georgia,serif" },
  'Poppins': { google: 'Poppins:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400', stack: 'Poppins,sans-serif' },
  'Montserrat': { google: 'Montserrat:ital,wght@0,300..800;1,400', stack: 'Montserrat,sans-serif' },
  'DM Sans': { google: 'DM+Sans:ital,opsz,wght@0,9..40,300..700;1,9..40,400', stack: "'DM Sans',sans-serif" },
  'Manrope': { google: 'Manrope:wght@300..800', stack: 'Manrope,sans-serif' },
  'Space Grotesk': { google: 'Space+Grotesk:wght@300..700', stack: "'Space Grotesk',sans-serif" },
  'Sora': { google: 'Sora:wght@300..800', stack: 'Sora,sans-serif' },
  'Outfit': { google: 'Outfit:wght@300..800', stack: 'Outfit,sans-serif' },
  'Plus Jakarta Sans': { google: 'Plus+Jakarta+Sans:ital,wght@0,300..800;1,400', stack: "'Plus Jakarta Sans',sans-serif" },
  'Syne': { google: 'Syne:wght@400..800', stack: 'Syne,sans-serif' },
  'Unbounded': { google: 'Unbounded:wght@300..800', stack: 'Unbounded,sans-serif' },
  'Bricolage Grotesque': { google: 'Bricolage+Grotesque:opsz,wght@12..96,300..800', stack: "'Bricolage Grotesque',sans-serif" },
  'Urbanist': { google: 'Urbanist:ital,wght@0,300..800;1,400', stack: 'Urbanist,sans-serif' },
  'Raleway': { google: 'Raleway:ital,wght@0,300..800;1,400', stack: 'Raleway,sans-serif' },
  'Archivo': { google: 'Archivo:ital,wght@0,300..800;1,400', stack: 'Archivo,sans-serif' },
  'Bebas Neue': { google: 'Bebas+Neue', stack: "'Bebas Neue',sans-serif" },
  'Playfair Display': { google: 'Playfair+Display:ital,wght@0,400..800;1,400..800', stack: "'Playfair Display',serif" },
  'Fraunces': { google: 'Fraunces:ital,opsz,wght@0,9..144,300..800;1,9..144,300..800', stack: 'Fraunces,serif' },
  'Cormorant Garamond': { google: 'Cormorant+Garamond:ital,wght@0,400..700;1,400..700', stack: "'Cormorant Garamond',serif" },
  'DM Serif Display': { google: 'DM+Serif+Display:ital@0;1', stack: "'DM Serif Display',serif" },
  'Lora': { google: 'Lora:ital,wght@0,400..700;1,400..700', stack: 'Lora,serif' },
  'Libre Caslon Text': { google: 'Libre+Caslon+Text:ital,wght@0,400;0,700;1,400', stack: "'Libre Caslon Text',serif" },
  /* tecnológicas */
  'JetBrains Mono': { google: 'JetBrains+Mono:ital,wght@0,300..700;1,400', stack: "'JetBrains Mono',ui-monospace,monospace" },
  'Space Mono': { google: 'Space+Mono:ital,wght@0,400;0,700;1,400', stack: "'Space Mono',ui-monospace,monospace" },
  'IBM Plex Mono': { google: 'IBM+Plex+Mono:ital,wght@0,300;0,400;0,500;0,600;1,400', stack: "'IBM Plex Mono',ui-monospace,monospace" },
  'Chakra Petch': { google: 'Chakra+Petch:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400', stack: "'Chakra Petch',sans-serif" },
  'Orbitron': { google: 'Orbitron:wght@400..900', stack: 'Orbitron,sans-serif' },
  'Exo 2': { google: 'Exo+2:ital,wght@0,300..800;1,400', stack: "'Exo 2',sans-serif" },
  'Rajdhani': { google: 'Rajdhani:wght@400;500;600;700', stack: 'Rajdhani,sans-serif' },
  'Michroma': { google: 'Michroma', stack: 'Michroma,sans-serif' },
};

/* Iconos de trazo 24×24 (editables y ampliables con SVG propios desde el CMS) */
export const ICONS = {
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="m12 12 9-9m-5 0h5v5"/>',
  bulb: '<path d="M8 17c0-4-3-4-3-8a7 7 0 0 1 14 0c0 4-3 4-3 8M8 17h8m-7 4h6m-3-4v-6"/>',
  design: '<path d="m4 16 12-12 4 4L8 20H4v-4Zm9-9 4 4M4 4h5M4 4v5m16 6v5h-5"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10 9-5M3 7l9 5v10M7 4.5l10 5.5v5"/>',
  retail: '<path d="M3 10h18M5 10v11h14V10M2 10l3-7h14l3 7M9 21v-7h6v7"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 22h8m-4-5v5m-8-9h16"/>',
  space: '<path d="M3 21V5l9-3 9 3v16M3 7l9 3 9-3M12 10v11M7 21v-8m10 8v-8"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18 9.5l-4.2 1.8L12 16l-1.8-4.7L6 9.5l4.2-1.8L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7l10-5Z"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
  cube: '<path d="M21 16V8l-9-5-9 5v8l9 5 9-5Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/>',
  camera: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
  megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1ZM19 8a5 5 0 0 1 0 8"/>',
  rocket: '<path d="M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2M9 15l-3-3c1-4 4.5-9 12-9 0 7.5-5 11-9 12Z"/><circle cx="15" cy="9" r="1.5"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"/>',
  palette: '<path d="M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16.5" cy="10.5" r="1"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2Z"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8Z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3 6.3-2.1Z"/>',
};

/* ---------- utilidades ---------- */
export const esc = (s = '') => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n) => String(n).padStart(2, '0');
/* Titular con énfasis: "Texto *énfasis*" (o el formato antiguo "Texto|énfasis") */
export function rich(s) {
  s = String(s ?? '');
  if (s.includes('*')) return esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');
  const [a, b] = s.split('|');
  return b === undefined ? esc(a) : `${esc(a.trimEnd())} <em>${esc(b)}</em>`;
}
const plain = (s) => String(s ?? '').replace(/\*/g, '').replace(/\|/g, ' ');
/* Párrafo: escapa, enlaza correos y respeta saltos de línea */
const para = (s) => esc(s).replace(/([\w.+-]+@[\w-]+\.[\w.-]+)/g, '<a href="mailto:$1">$1</a>').replace(/\n/g, '<br>');
/* Párrafo con enlaces en formato [texto](ruta-interna.html) o [texto](https://sitio-externo) */
const MD_LINK = /\[([^\]\n]{1,200})\]\(((?:https?:\/\/)?[^\s()<>"]{1,300})\)/g;
const paraL = (x, s) => para(s).replace(MD_LINK, (m, label, u) => {
  const ext = /^https?:\/\//i.test(u);
  const href = ext ? u : link(x.r, u.replace(/&amp;/g, '&'));
  return `<a href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
});
/* Sección de texto ampliado (SEO): [{ title, text }] — editable desde el CMS en cada página */
function moreSection(x, items, theme = 'light') {
  const list = (items || []).filter((b) => b && (String(b.title || '').trim() || String(b.text || '').trim()));
  if (!list.length) return '';
  return `<section class="section section--more" data-theme="${theme}">
  <div class="wrap prose">
    ${list.map((b) => `${b.title ? `<h2 data-reveal>${esc(b.title)}</h2>` : ''}${String(b.text || '').split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p data-reveal>${paraL(x, p)}</p>`).join('')}`).join('\n    ')}
  </div>
</section>`;
}
const SAFE_URL = /^(https?:|mailto:|tel:|#|\/|[\w.-]+(\/|\.html|$))/i;
function link(r, href) {
  href = String(href ?? '').trim();
  if (!href || !SAFE_URL.test(href) || /^javascript:/i.test(href)) return '#';
  if (LANG !== 'es' && /^\/(?!\/|en\/|assets\/|media\/|api\/|admin\/|noticias\/ir\/)/.test(href)) return esc(`/${LANG}${href}`);
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(href)) return esc(href);
  return esc(r + href);
}
const external = (href) => /^https?:/i.test(String(href || ''));
const tgt = (href) => (external(href) ? ' target="_blank" rel="noopener noreferrer"' : '');
const cssColor = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(String(v || '')) || /^rgba?\([\d\s.,%]+\)$/i.test(String(v || '')) ? v : d);
const num = (v, d, min = -Infinity, max = Infinity) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };

/* Ruta de imagen: clave interna (con srcset), /media/… del CMS o URL */
function imgSrc(r, v) {
  v = String(v || '');
  r = ar(r);
  if (BUILTIN_IMAGES.includes(v)) return `${r}assets/images/${v}-1280.webp`;
  if (/^(https?:)?\/\//.test(v) || v.startsWith('/')) return v;
  return v ? r + v : `${r}assets/images/vision-1280.webp`;
}
function img(r, v, { alt = '', sizes = '100vw', cls = '', eager = false, w = 1536, h = 1024 } = {}) {
  v = String(v || 'vision');
  const loading = eager ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"';
  const c = cls ? ` class="${cls}"` : '';
  if (BUILTIN_IMAGES.includes(v)) {
    const a = ar(r);
    const set = [640, 1280, 1920].map((s) => `${a}assets/images/${v}-${s}.webp ${s}w`).join(', ');
    return `<img${c} src="${a}assets/images/${v}-1280.webp" srcset="${set}" sizes="${sizes}" width="${w}" height="${h}" ${loading} decoding="async" alt="${esc(alt)}">`;
  }
  return `<img${c} src="${esc(imgSrc(r, v))}" width="${w}" height="${h}" ${loading} decoding="async" alt="${esc(alt)}">`;
}

const ARROW = '<svg class="i-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
const ARROW_R = '<svg class="i-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>';
const ARROW_L = '<svg class="i-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6"/></svg>';
const ARROW_D = '<svg class="i-arrow" viewBox="0 0 24 24"><path d="M12 4v16m-6-6 6 6 6-6"/></svg>';
const PLUS = '<svg class="i-plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>';
const WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5A11 11 0 0 0 3.3 17.2L2 22l4.9-1.3A11 11 0 0 0 20.5 3.5Zm-8.5 17a9 9 0 0 1-4.6-1.3l-.3-.2-2.9.8.8-2.8-.2-.3A9 9 0 1 1 12 20.5Zm5-6.7c-.3-.1-1.6-.8-1.9-.9-.3-.1-.4-.1-.6.1l-.9 1.1c-.2.2-.3.2-.6.1a7.4 7.4 0 0 1-3.6-3.2c-.3-.5.3-.4.8-1.4.1-.2 0-.3 0-.4l-.9-2c-.2-.6-.5-.5-.6-.5h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-1 2.3 5.3 5.3 0 0 0 1.1 2.8 12 12 0 0 0 4.6 4.1c1.7.7 2.4.8 3.2.7.5-.1 1.6-.7 1.9-1.3.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.5-.3Z"/></svg>';

/* Saneado por lista blanca: solo formas geométricas y atributos de presentación */
const SVG_TAGS = ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g'];
const SVG_ATTRS = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'points', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule'];
export function sanitizeSvg(markup) {
  const out = [];
  String(markup || '').replace(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g, (_, close, tag, attrs, self) => {
    tag = tag.toLowerCase();
    if (!SVG_TAGS.includes(tag)) return '';
    if (close) { if (tag === 'g') out.push('</g>'); return ''; }
    const kept = [];
    String(attrs).replace(/([a-zA-Z][\w:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g, (m, name, _q, v1, v2) => {
      name = name.toLowerCase();
      const v = (v1 ?? v2 ?? '').replace(/[<>"]/g, '');
      if (SVG_ATTRS.includes(name) && !/url\s*\(|javascript:|expression/i.test(v)) kept.push(`${name}="${v}"`);
      return '';
    });
    out.push(`<${tag}${kept.length ? ` ${kept.join(' ')}` : ''}${self || ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'].includes(tag) ? '/' : ''}>`);
    return '';
  });
  return out.join('');
}
function icon(C, id, cls = 'i-service') {
  const custom = (C.icons || []).find((i) => i.id === id);
  const body = custom ? sanitizeSvg(custom.svg) : ICONS[id] || ICONS.sparkles;
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

/* ---------- contexto de render ---------- */
/* Interruptor de Noticias (CMS → Noticias): apagado, el botón sale del menú y la página no existe */
export const quoteOn = (C) => !!(C && C.quote && C.quote.enabled !== false && (C.quote.steps || []).length);
export const newsOn = (C) => !!(C && C.news && C.news.enabled !== false);
const isNewsHref = (h) => /^(\.\.\/|\/)*noticias(\.html)?([?#].*)?$/.test(String(h || ''));
function makeCtx(C, page, opts = {}) {
  const depth = page.split('/').length - 1;
  const r = page === '404.html' ? (LANG === 'es' ? '/' : `/${LANG}/`) : '../'.repeat(depth);
  const hideNav = (n) => (!newsOn(C) && isNewsHref(n.href)) || (!quoteOn(C) && /^(\.\.\/|\/)*cotizador(\.html)?([?#].*)?$/.test(String(n.href || '')));
  const S = opts.preview ? C.settings : { ...C.settings, nav: (C.settings.nav || []).filter((n) => !hideNav(n)) };
  const svcs = C.services || [];
  return {
    C, S, page, r, opts, lang: LANG,
    svc: (slug) => svcs.find((s) => s.slug === slug),
    svcIndex: (slug) => svcs.findIndex((s) => s.slug === slug),
    wa: (msg) => `https://wa.me/${String(S.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(msg || S.whatsappMessage || '')}`,
  };
}
const btn = (x, href, label, variant = 'primary', extra = '') =>
  label ? `<a class="btn btn--${variant}" href="${link(x.r, href)}"${tgt(href)} data-magnetic${extra}><span class="btn__label"><span data-text="${esc(label)}">${esc(label)}</span></span><span class="btn__icon">${ARROW}</span></a>` : '';
const tlink = (x, href, label, extra = '') => (label ? `<a class="tlink" href="${link(x.r, href)}"${tgt(href)}${extra}><span>${esc(label)}</span>${ARROW}</a>` : '');
const eyebrow = (txt, n) => (txt || n ? `<p class="eyebrow">${n ? `<span class="eyebrow__num">${esc(n)}</span>` : ''}${txt ? `<span>${esc(txt)}</span>` : ''}</p>` : '');
const sec = (x, i) => (x.opts.preview && i !== undefined ? ` data-cms-section="${i}"` : '');

/* ---------- tema → variables CSS ---------- */
function themeStyle(C) {
  const T = C.theme || {};
  const c = T.colors || {};
  const f = T.fonts || {};
  const font = (name, d) => (FONT_LIBRARY[name] || FONT_LIBRARY[d]).stack;
  const rad = T.radius || {};
  const b = T.buttons || {};
  const btnR = b.style === 'square' ? 0 : b.style === 'rounded' ? 12 : num(rad.button, 999, 0, 999);
  const css = `:root{--navy-950:${cssColor(c.bgDark, '#050d18')};--navy-900:${cssColor(c.bgDark2, '#071c30')};--paper:${cssColor(c.bgLight, '#eef2f6')};--white:${cssColor(c.surfaceLight, '#fff')};--mint:${cssColor(c.accent, '#00e5e3')};--blue-brand:${cssColor(c.accentLight, '#004e8c')};--c-on-dark:${cssColor(c.textOnDark, '#eaf3f8')};--c-muted-dark:${cssColor(c.mutedOnDark, '#94abbd')};--c-on-light:${cssColor(c.textOnLight, '#071c30')};--c-muted-light:${cssColor(c.mutedOnLight, '#4b6377')};--c-btn-text:${cssColor(c.buttonText, '#050d18')};--f-display:${font(f.display, 'Inter Tight')};--f-body:${font(f.body, 'Inter')};--f-serif:${font(f.accent, 'Instrument Serif')};--f-mono:${font(f.mono, 'JetBrains Mono')};--em-style:${f.accentItalic === false ? 'normal' : 'italic'};--type-scale:${num(T.typeScale, 1, 0.7, 1.4)};--h-weight:${num(T.headingWeight, 500, 300, 800)};--h-track:${num(T.headingTracking, -0.038, -0.08, 0.05)}em;--r-md:${num(rad.card, 14, 0, 60)}px;--r-lg:${num(rad.large, 28, 0, 80)}px;--btn-r:${btnR}px;--btn-h:${num(b.size, 58, 40, 72)}px;--btn-case:${b.uppercase ? 'uppercase' : 'none'}}${b.showIcon === false ? '.btn__icon{display:none}.btn{padding-right:28px}' : ''}`;
  const custom = String(T.customCss || '').replace(/<\/?style/gi, '');
  return `<style id="theme">${css}${custom ? `\n/* CSS personalizado */\n${custom}` : ''}</style>`;
}
/* Tipografía por sección o por página: { headFont, headSize (%), textFont, textSize (%) }.
   Devuelve las variables CSS que sobrescriben el tema solo dentro de ese bloque. */
function typoCss(x, t) {
  if (!t || typeof t !== 'object') return '';
  const out = [];
  const add = (name, v) => { const lib = FONT_LIBRARY[v]; if (lib) { out.push(`${name}:${lib.stack}`); if (x) (x.fonts = x.fonts || new Set()).add(v); } };
  add('--f-display', t.headFont);
  add('--f-body', t.textFont);
  const hs = num(t.headSize, 100, 50, 200);
  const ts = num(t.textSize, 100, 60, 180);
  if (hs !== 100) out.push(`--hx:${+(hs / 100).toFixed(3)}`);
  if (ts !== 100) out.push(`--tx:${+(ts / 100).toFixed(3)}`);
  if (t.textFont || ts !== 100) out.push('font-family:var(--f-body)', 'font-size:calc(1rem*var(--tx,1))');
  return out.join(';');
}
/* Inserta el estilo en la primera etiqueta del bloque (respeta un style existente) */
function withTypo(html, css) {
  if (!css || !html) return html;
  const end = html.indexOf('>');
  if (end < 0) return html;
  const tag = html.slice(0, end);
  if (/\sstyle="/.test(tag)) return html.replace(/\sstyle="/, (m) => `${m}${css};`);
  return `${tag} style="${css}"${html.slice(end)}`;
}
const PAGE_TYPO = { 'index.html': 'home', 'servicios.html': 'servicios', 'cotizador.html': 'cotizador', 'noticias.html': 'noticias', 'portafolio.html': 'portafolio', 'universo-creativo.html': 'universo', 'nosotros.html': 'nosotros', 'metodologia.html': 'metodologia', 'insights.html': 'insights', 'contacto.html': 'contacto', 'privacidad.html': 'privacidad', '404.html': 'notFound' };
const PAGE_TYPO_DIR = { servicios: 'service', exploraciones: 'exploration', micrositios: 'microsite', insights: 'article', portafolio: 'project' };
function pageTypo(x) {
  const page = String(x.page || '');
  const key = PAGE_TYPO[page] || PAGE_TYPO_DIR[page.split('/')[0]] || '';
  if (key === 'home') return (x.C.home || {}).typo;
  return key ? ((x.C.pages || {})[key] || {}).typo : null;
}
function fontLinks(C, extra = []) {
  const f = (C.theme || {}).fonts || {};
  const fams = [...new Set([f.display, f.body, f.accent, f.mono, ...extra])].map((n) => FONT_LIBRARY[n]).filter((x) => x && x.google).map((x) => `family=${x.google}`);
  return fams.length ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fams.join('&')}&display=swap">\n` : '';
}

/* ---------- piezas globales ---------- */
/* Selector de idioma: enlaza a la misma página en el otro idioma */
function langSwitch(x, cls = '') {
  const I = x.C.i18n || {};
  if (!i18nOn(x.C) || I.switcher === false) return '';
  const target = x.page === '404.html' ? 'index.html' : x.page;
  const links = ['es', 'en'].map((l) => `<a class="lang-switch__opt" href="${esc(langPath(l, target))}" hreflang="${LANGS[l].html}" lang="${l}"${l === x.lang ? ' aria-current="true"' : ''} data-lang="${l}"><span class="sr-only">${LANGS[l].label}</span><span aria-hidden="true">${LANGS[l].short}</span></a>`).join('<i aria-hidden="true">/</i>');
  return `<nav class="lang-switch ${cls}" aria-label="${x.lang === 'es' ? 'Idioma' : 'Language'}" data-lang-switch>${links}</nav>`;
}

function header(x) {
  const { S, r, page } = x;
  const H = S.header || {};
  const L = S.logo || {};
  const links = (S.nav || []).filter((n) => n.inHeader !== false && n.label)
    .map((n) => `<a href="${link(r, n.href)}"${page === n.href ? ' aria-current="page"' : ''} class="nav__link"><span class="nav__roll"><span data-text="${esc(n.label)}">${esc(n.label)}</span></span></a>`).join('');
  const logo = `<img class="brand__logo" src="${esc(imgSrc(r, L.main))}"${L.retina ? ` srcset="${esc(imgSrc(r, L.main))} 1x, ${esc(imgSrc(r, L.retina))} 2x"` : ''} width="480" height="116" alt="${esc(L.alt || S.siteName)}">`;
  return `<header class="header" data-header>
  <div class="header__inner">
    <a class="brand" href="${r}index.html" aria-label="${esc(S.siteName)} — Inicio">${logo}</a>
    <nav class="nav" aria-label="Navegación principal">${links}</nav>
    <div class="header__actions">
      ${langSwitch(x)}
      ${H.showCta !== false && H.ctaLabel ? `<a class="btn btn--primary btn--sm header__cta" href="${link(r, H.ctaHref)}" data-magnetic><span class="btn__label"><span data-text="${esc(H.ctaLabel)}">${esc(H.ctaLabel)}</span></span><span class="btn__icon">${ARROW}</span></a>` : ''}
      <button class="menu-btn" type="button" aria-controls="menu" aria-expanded="false" data-menu-open><span class="menu-btn__label">${esc(H.menuLabel || 'Menú')}</span><span class="menu-btn__lines" aria-hidden="true"><i></i><i></i></span></button>
    </div>
  </div>
</header>`;
}

function menu(x) {
  const { C, S, r } = x;
  const M = S.menu || {};
  const items = (S.nav || []).filter((n) => n.label).map((n, i) =>
    `<li><a href="${link(r, n.href)}" data-menu-preview="${esc(imgSrc(r, n.image || 'vision'))}"><span class="menu__num">${pad(i + 1)}</span><span class="menu__word"><span>${esc(n.label)}</span></span></a></li>`).join('');
  return `<div class="menu" id="menu" role="dialog" aria-modal="true" aria-label="Menú de navegación" hidden data-menu>
  <div class="menu__bg" aria-hidden="true"></div>
  <div class="menu__inner">
    <div class="menu__top">
      <a class="brand" href="${r}index.html" aria-label="${esc(S.siteName)} — Inicio"><img class="brand__logo" src="${esc(imgSrc(r, (S.logo || {}).main))}" width="480" height="116" alt="${esc(S.siteName)}"></a>
      <button class="menu-btn is-open" type="button" data-menu-close aria-label="Cerrar menú"><span class="menu-btn__label">${esc((S.header || {}).closeLabel || 'Cerrar')}</span><span class="menu-btn__lines" aria-hidden="true"><i></i><i></i></span></button>
    </div>
    <div class="menu__grid">
      <nav aria-label="Menú expandido"><ol class="menu__list">${items}</ol></nav>
      <div class="menu__preview" aria-hidden="true"><img src="${esc(imgSrc(r, ((S.nav || [])[0] || {}).image || 'vision'))}" alt="" width="1280" height="853" loading="lazy"></div>
      <div class="menu__aside">
        ${M.showServices !== false ? `<p class="eyebrow"><span>${esc(M.servicesTitle)}</span></p><div class="menu__services">${(C.services || []).map((s) => `<a href="${r}servicios/${esc(s.slug)}.html">${esc(s.short)}</a>`).join('')}</div>` : ''}
        ${M.showMicrosites !== false ? `<p class="eyebrow"><span>${esc(M.micrositesTitle)}</span></p><div class="menu__services">${(C.microsites || []).map((m) => `<a href="${r}micrositios/${esc(m.slug)}.html">${esc(m.label)}</a>`).join('')}</div>` : ''}
        ${langSwitch(x, 'lang-switch--menu')}<div class="menu__contact"><a href="mailto:${esc(S.email)}">${esc(S.email)}</a><a href="${esc(x.wa())}" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a></div>
      </div>
    </div>
  </div>
</div>`;
}

function footer(x) {
  const { C, S, r } = x;
  const F = S.footer || {};
  const marqueeTxt = esc(F.marquee || '');
  return `<footer class="footer" data-theme="dark">
  <div class="wrap">
    <div class="footer__cta">
      ${eyebrow(F.kicker)}
      <a class="footer__big" href="${link(r, F.bigHref || 'contacto.html')}" data-cursor="Escríbenos"><span class="footer__big-line"><span>${esc(F.bigLine1)}</span></span><span class="footer__big-line"><span><em>${esc(F.bigLine2)}</em> ${ARROW}</span></span></a>
    </div>
    <div class="footer__grid">
      <div class="footer__brand">
        <img class="brand__logo" src="${esc(imgSrc(r, (S.logo || {}).main))}" width="480" height="116" alt="${esc((S.logo || {}).alt || S.siteName)}" loading="lazy">
        <p>${esc(F.description)}</p>
      </div>
      <div><h2 class="footer__h">${esc(F.col1)}</h2><ul>${(S.nav || []).filter((n) => n.label).map((n) => `<li><a href="${link(r, n.href)}">${esc(n.label)}</a></li>`).join('')}</ul></div>
      <div><h2 class="footer__h">${esc(F.col2)}</h2><ul>${(F.col2Source === 'microsites' ? (C.microsites || []).map((m) => `<li><a href="${r}micrositios/${esc(m.slug)}.html">${esc(m.label)}</a></li>`) : (C.services || []).map((v) => `<li><a href="${r}servicios/${esc(v.slug)}.html">${esc(v.short || v.title)}</a></li>`)).join('')}${(C.customPages || []).filter((p) => p.inFooter).map((p) => `<li><a href="${r}${esc(p.slug)}.html">${esc(p.title)}</a></li>`).join('')}<li><a href="${r}privacidad.html">Privacidad</a></li></ul></div>
      <div><h2 class="footer__h">${esc(F.col3)}</h2><ul><li><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></li><li><a href="${esc(x.wa())}" target="_blank" rel="noopener noreferrer">WhatsApp · ${esc(S.phoneDisplay)}</a></li>${(S.socials || []).filter((s) => s.url).map((s) => `<li><a href="${link(r, s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)} ↗</a></li>`).join('')}</ul></div>
    </div>
    ${isLab(C) ? labFooterData(x) : ''}
    <div class="footer__bottom">
      <span>© <span data-year>${new Date().getFullYear()}</span> ${esc(F.copyright)}</span>
      <span>${esc(S.location)} · <span data-clock data-tz="${esc(S.timezone || 'America/Guayaquil')}" data-label="${esc(S.clockLabel || '')}">${esc(S.clockLabel || '')}</span></span>
      <span class="footer__links">${(S.cookies || {}).enabled !== false && S.cookies ? `<button class="footer__top" type="button" data-cookie-open hidden>${esc(S.cookies.reopenLabel || 'Preferencias de cookies')}</button>` : ''}<button class="footer__top" type="button" data-scroll-top>${esc(F.backToTop || 'Volver arriba ↑')}</button></span>
    </div>
  </div>
  ${isLab(C) ? `<div class="labword" aria-hidden="true"><span data-ghost>${esc(up(S.siteName || 'Elemente'))}</span></div>` : ''}
  ${F.showMarquee !== false && marqueeTxt ? `<div class="footer__marquee" aria-hidden="true" data-marquee="-1"><div class="marquee__track"><span>${marqueeTxt}&nbsp;</span><span>${marqueeTxt}&nbsp;</span></div></div>` : ''}
</footer>`;
}

/* ---------- Creative Lab: interfaz oscura modular (HUD, barras de módulo, código de barras) ---------- */
const isLab = (C) => ((C.theme || {}).style || 'classic') === 'lab';
const up = (t) => plain(t).toUpperCase();
/* Código de barras decorativo y determinista a partir de un texto */
function barcode(text, h = 34) {
  let xpos = 0;
  const bars = [];
  String(text || 'ELEMENTE').toUpperCase().split('').forEach((ch, k) => {
    const c = ch.charCodeAt(0) + k * 7;
    [1 + (c % 3), 1 + ((c >> 2) % 2), 1 + ((c >> 3) % 3), 1 + ((c >> 1) % 2)].forEach((w, j) => {
      if (j % 2 === 0) bars.push(`<rect x="${xpos}" y="0" width="${w}" height="${h}"/>`);
      xpos += w + (j % 2 ? 1 : 0);
    });
  });
  return `<svg class="barcode" viewBox="0 0 ${xpos} ${h}" preserveAspectRatio="none" aria-hidden="true">${bars.join('')}</svg>`;
}
function labHud(x, E) {
  if (E.hud === false) return '';
  const S = x.S;
  const ticks = Array.from({ length: 12 }, (_, k) => `<span>${pad(12 - k)}</span>`).join('');
  return `<div class="hud" aria-hidden="true">
  <i class="hud__c hud__c--tl"></i><i class="hud__c hud__c--tr"></i><i class="hud__c hud__c--bl"></i><i class="hud__c hud__c--br"></i>
  <div class="hud__ticks">${ticks}</div>
  <div class="hud__meta"><span class="hud__dot"></span><b>${esc(up(S.siteName || 'Elemente'))}.LAB</b><span data-hud-clock data-tz="${esc(S.timezone || 'America/Guayaquil')}">--:--:--</span><span>${esc(S.coords || '00°10′S 78°28′W')}</span></div>
  <div class="hud__side"><span data-hud-sec>SEC.00</span><span class="hud__bar"><i data-hud-bar></i></span><span data-hud-pct>000%</span></div>
</div>
<div class="lab-grid" aria-hidden="true" data-lab-grid></div>${E.crt === false ? '' : '<div class="lab-crt" aria-hidden="true"></div>'}
`;
}
const LAB_SKIP = ['hero', 'webhero', 'marquee', 'skybox', 'banner'];
const LAB_NAMES = { solutions: 'Soluciones', stats: 'Datos', manifesto: 'Manifiesto', heatmap: 'Mapa de calor', projects: 'Proyectos', steps: 'Proceso', features: 'Ventajas', faq: 'Preguntas', talk: 'Contacto', cta: 'Acción', text: 'Texto', gallery: 'Galería', quote: 'Testimonio', divisions: 'Áreas', explorations: 'Exploraciones', microsites: 'Micrositios', lab: 'Laboratorio', insights: 'Insights' };
/* Añade a cada sección su barra de módulo [ 03 ] NOMBRE ——— ELMT/SOLU-03 + y una palabra fantasma en parallax */
function labify(html, s, n) {
  if (!html || LAB_SKIP.includes(s.type) || !/^<section\b/.test(html)) return html;
  const name = up(s.eyebrow || LAB_NAMES[s.type] || s.type);
  const ghost = up(LAB_NAMES[s.type] || s.eyebrow || s.type);
  const code = `ELMT/${String(s.type).slice(0, 4).toUpperCase()}-${pad(n)}`;
  const bar = `<div class="labbar" aria-hidden="true"><div class="wrap labbar__in"><span class="labbar__id">[ ${pad(n)} ]</span><span class="labbar__name" data-scramble>${esc(name)}</span><span class="labbar__line"></span><span class="labbar__code">${code}</span><span class="labbar__plus">+</span></div></div><div class="labghost" aria-hidden="true"><span data-ghost>${esc(ghost)}</span></div>`;
  const end = html.indexOf('>');
  return `${html.slice(0, end + 1)}\n  ${bar}${html.slice(end + 1)}`.replace(/^<section class="/, '<section class="is-mod ');
}
function labFooterData(x) {
  const { S } = x;
  const F = S.footer || {};
  return `<div class="labdata">
      <div class="labdata__cell labdata__mark">${barcode(S.siteName || 'ELEMENTE', 40)}<b>${esc(up(S.siteName || 'Elemente'))}®</b></div>
      <div class="labdata__cell"><small>Empresa //</small><b>${esc(up(S.siteName || 'Elemente'))}.DIGITAL</b><small>Ubicación //</small><b>${esc(up(S.location || ''))}</b></div>
      <div class="labdata__cell"><small>Fecha //</small><b data-lab-date>--/--/----</b><small>Hora //</small><b data-hud-clock data-tz="${esc(S.timezone || 'America/Guayaquil')}">--:--:--</b></div>
      <div class="labdata__cell labdata__desc"><small>Descripción //</small><p>${esc(F.description || S.description || '')}</p></div>
      <div class="labdata__cell labdata__note"><small>Nota //</small><p>© <span data-year>${new Date().getFullYear()}</span> ${esc(F.copyright || '')}</p></div>
    </div>`;
}

const PRELOADER = (S, lab) => `<div class="preloader${lab ? ' preloader--lab' : ''}" aria-hidden="true">
  ${lab ? `<ol class="preloader__log"><li>&gt; ${esc(String(S.siteName || 'Elemente').toUpperCase())}.LAB // INICIANDO SISTEMA</li><li>&gt; CARGANDO MÓDULOS WEB <i></i><b>OK</b></li><li>&gt; CALIBRANDO EL OJO <i></i><b>OK</b></li><li>&gt; SINCRONIZANDO DATOS <i></i><b>OK</b></li></ol><div class="preloader__code">${barcode(S.siteName || 'ELEMENTE')}<span>${esc(S.location || '')}</span></div>` : ''}
  <div class="preloader__eye"><svg viewBox="0 0 120 64"><path class="preloader__lid" d="M4 32C22 8 44 4 60 4s38 4 56 28C98 56 76 60 60 60S22 56 4 32Z"/><circle class="preloader__iris" cx="60" cy="32" r="17"/><circle class="preloader__pupil" cx="60" cy="32" r="6"/></svg></div>
  <div class="preloader__count"><span data-preloader-count>0</span><sup>%</sup></div>
  <p class="preloader__tag">${esc(S.slogan)}</p>
  <div class="preloader__bar"><i data-preloader-bar></i></div>
</div>
`;

/* Metadatos SEO por página (panel SEO del CMS) */
export const seoMetaOf = (C, page) => (((C.seo || {}).pages || {})[page]) || {};
const BREAD_PARENT = { servicios: ['servicios.html', 'servicios'], insights: ['insights.html', 'insights'], portafolio: ['portafolio.html', 'portafolio'], exploraciones: ['universo-creativo.html', 'universo'] };
const AUTO_SCHEMA = { 'contacto.html': 'ContactPage', 'nosotros.html': 'AboutPage', 'servicios.html': 'CollectionPage', 'portafolio.html': 'CollectionPage', 'insights.html': 'CollectionPage', 'noticias.html': 'CollectionPage', 'universo-creativo.html': 'CollectionPage' };
const absUrl = (siteUrl, v) => (!v ? '' : BUILTIN_IMAGES.includes(v) ? `${siteUrl}/assets/images/${v}-1280.webp` : /^https?:/.test(v) ? v : siteUrl + imgSrc('/', v));
function jsonLd(x, { M, fullTitle, metaDesc, canonical, ogUrl, siteUrl, extra = [], title }) {
  const { C, S, page } = x;
  const seo = S.seo || {};
  const home = `${siteUrl}/`;
  const orgId = `${home}#organizacion`;
  const org = { '@type': seo.orgType || 'Organization', '@id': orgId, name: S.siteName, url: home, slogan: S.slogan, description: S.description, email: S.email, sameAs: (S.socials || []).map((s) => s.url).filter(Boolean), contactPoint: { '@type': 'ContactPoint', contactType: 'sales', telephone: `+${String(S.whatsapp || '').replace(/\D/g, '')}`, availableLanguage: i18nOn(C) ? ['es', 'en'] : 'es' } };
  const logo = absUrl(siteUrl, seo.logo || (S.logo || {}).isotipo || '/assets/branding/isotipo-192.png');
  if (logo) org.logo = logo;
  if (seo.orgType === 'LocalBusiness' || seo.orgType === 'ProfessionalService') { org.address = { '@type': 'PostalAddress', addressLocality: seo.city || S.location || 'Ecuador', addressCountry: seo.country || 'EC' }; if (logo) org.image = logo; if (seo.priceRange) org.priceRange = seo.priceRange; org.areaServed = { '@type': 'Country', name: seo.country === 'EC' || !seo.country ? 'Ecuador' : seo.country }; }
  const graph = [org, { '@type': 'WebSite', '@id': `${home}#sitio`, url: home, name: S.siteName, inLanguage: i18nOn(C) ? ['es-EC', 'en'] : 'es-EC', publisher: { '@id': orgId } }];
  if (siteUrl) {
    const url = canonical || siteUrl + langPath(x.lang, page);
    const webPage = { '@type': M.schema || AUTO_SCHEMA[page] || 'WebPage', '@id': `${url}#pagina`, url, name: fullTitle, description: metaDesc, inLanguage: LANGS[x.lang].html, isPartOf: { '@id': `${home}#sitio` }, about: { '@id': orgId } };
    if (ogUrl) webPage.primaryImageOfPage = { '@type': 'ImageObject', url: ogUrl };
    if (page !== 'index.html') {
      const items = [[t('Inicio'), siteUrl + langPath(x.lang, 'index.html')]];
      const par = BREAD_PARENT[page.split('/')[0]];
      if (par && page.includes('/')) items.push([plain(((C.pages || {})[par[1]] || {}).seoTitle || par[1]), siteUrl + langPath(x.lang, par[0])]);
      items.push([plain(title), url]);
      webPage.breadcrumb = { '@type': 'BreadcrumbList', itemListElement: items.map(([name, item], k) => ({ '@type': 'ListItem', position: k + 1, name, item })) };
    }
    graph.push(webPage, ...extra.map((e) => ({ ...e, ...(e['@type'] === 'Article' ? { mainEntityOfPage: { '@id': `${url}#pagina` }, publisher: { '@id': orgId }, author: { '@id': orgId } } : e['@type'] === 'Service' ? { provider: { '@id': orgId }, url } : {}) })));
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

function layout(x, { title, desc, body, cls = '', heroPreload, ogImage, noindex, accent, modules = [], jsonld = [], ogType = 'website', typo }) {
  const mainTypo = typoCss(x, typo || pageTypo(x));
  const { C, S, r, page, opts } = x;
  const E = (C.theme || {}).effects || {};
  const seo = S.seo || {};
  const M = seoMetaOf(C, page);
  const isHome = page === 'index.html';
  const sep = seo.separator || '|';
  const autoTitle = isHome ? `${S.siteName} — ${plain(title)}` : `${plain(title)} ${sep} ${seo.titleSuffix || S.siteName}`;
  const fullTitle = M.title ? fillVars(M.title, { titulo: plain(title), sitio: S.siteName, sep, sufijo: seo.titleSuffix, frase: M.focus }) || autoTitle : autoTitle;
  const metaDesc = plain(M.desc || desc);
  const siteUrl = (opts.siteUrl || '').replace(/\/$/, '');
  const canonical = /^https?:\/\//.test(M.canonical || '') ? M.canonical : siteUrl ? siteUrl + langPath(x.lang, page) : '';
  const og = M.ogImage || ogImage || seo.ogImage || 'vision';
  const ogUrl = siteUrl ? absUrl(siteUrl, og) : '';
  const twUrl = siteUrl && M.twImage ? absUrl(siteUrl, M.twImage) : ogUrl;
  const cfg = {
    effects: E, page, preview: !!opts.preview, api: opts.api !== false,
    comments: !!(S.comments || {}).enabled,
    lang: x.lang,
  };
  const gt = googleTagsOf(S);
  if ((gt.ga || gt.gtm || gt.extra.length) && !opts.preview) {
    if (gt.ga) cfg.ga = gt.ga;
    if (gt.gtm) cfg.gtm = gt.gtm;
    if (gt.extra.length) cfg.gtags = gt.extra;
    if ((S.analytics || {}).events !== false) cfg.gaEvents = true;
  }
  if (x.lang !== 'es') cfg.i18n = Object.fromEntries(UI_JS.filter((k) => t(k) !== k).map((k) => [k, t(k)]));
  const indexable = seo.indexing !== false && !noindex && !M.noindex && !opts.preview;
  const robots = indexable ? `${M.nofollow ? 'index,nofollow' : 'index,follow'},max-image-preview:large,max-snippet:-1,max-video-preview:-1` : `noindex${M.nofollow ? ',nofollow' : ''}`;
  const ogTitle = plain(M.ogTitle || title);
  const ogDesc = plain(M.ogDesc || metaDesc);
  const preloaderOn = isHome && E.preloader !== false && !opts.preview;
  const lab = isLab(C);
  const L = LANGS[x.lang];
  const multi = i18nOn(C) && siteUrl && indexable && page !== '404.html';
  const alternates = multi ? ['es', 'en'].map((l) => `<link rel="alternate" hreflang="${LANGS[l].html}" href="${esc(siteUrl + langPath(l, page))}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${esc(siteUrl + langPath('es', page))}">\n` : '';
  return `<!DOCTYPE html>
<html lang="${L.html}" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${opts.base ? `<base href="${esc(opts.base)}">\n` : ''}<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(metaDesc)}">
<meta name="robots" content="${robots}">
<meta name="theme-color" content="${esc(cssColor(((C.theme || {}).colors || {}).bgDark, '#050d18'))}">
${seo.google ? `<meta name="google-site-verification" content="${esc(seo.google)}">\n` : ''}${seo.bing ? `<meta name="msvalidate.01" content="${esc(seo.bing)}">\n` : ''}${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n<meta property="og:url" content="${esc(canonical)}">\n` : ''}${ogUrl ? `<meta property="og:image" content="${esc(ogUrl)}">\n` : ''}<meta property="og:type" content="${ogType}"><meta property="og:locale" content="${L.og}">${i18nOn(C) ? Object.values(LANGS).filter((o) => o.og !== L.og).map((o) => `<meta property="og:locale:alternate" content="${o.og}">`).join('') : ''}<meta property="og:site_name" content="${esc(S.siteName)}">
<meta property="og:title" content="${esc(ogTitle)}"><meta property="og:description" content="${esc(ogDesc)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(plain(M.twTitle || ogTitle))}"><meta name="twitter:description" content="${esc(plain(M.twDesc || ogDesc))}">${twUrl ? `<meta name="twitter:image" content="${esc(twUrl)}">` : ''}${seo.twitter ? `<meta name="twitter:site" content="@${esc(String(seo.twitter).replace(/^@/, ''))}">` : ''}
${alternates}<link rel="icon" href="${esc(imgSrc(r, (S.logo || {}).favicon || '/assets/branding/isotipo-32.png'))}">
<link rel="apple-touch-icon" href="${esc(imgSrc(r, (S.logo || {}).isotipo || '/assets/branding/isotipo-192.png'))}">
<link rel="preload" href="${ar(r)}assets/fonts/InterTight-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${ar(r)}assets/fonts/Inter.woff2" as="font" type="font/woff2" crossorigin>
${[((C.theme || {}).fonts || {}).display, ((C.theme || {}).fonts || {}).accent].includes('Monument Extended') ? `<link rel="preload" href="${ar(r)}assets/fonts/MonumentExtended-Ultrabold.woff2" as="font" type="font/woff2" crossorigin>\n` : ''}${fontLinks(C, [...(x.fonts || [])])}${heroPreload && BUILTIN_IMAGES.includes(heroPreload) ? `<link rel="preload" as="image" href="${ar(r)}assets/images/${heroPreload}-1920.webp" imagesrcset="${ar(r)}assets/images/${heroPreload}-640.webp 640w, ${ar(r)}assets/images/${heroPreload}-1280.webp 1280w, ${ar(r)}assets/images/${heroPreload}-1920.webp 1920w" imagesizes="100vw" fetchpriority="high">\n` : ''}<link rel="stylesheet" href="${ar(r)}assets/css/site.css?v=${VERSION}">
${themeStyle(C)}
${accent && cssColor(accent, '') ? `<style>:root{--mint:${cssColor(accent, '')}}</style>\n` : ''}<script>window.__EL=${JSON.stringify(cfg).replace(/</g, '\\u003c')};(function(d,w){var h=d.documentElement,s,e=w.__EL.effects||{};h.className=h.className.replace('no-js','js');try{s=w.sessionStorage}catch(x){}if(!w.matchMedia('(prefers-reduced-motion: reduce)').matches&&e.textReveal!==false){h.classList.add('js-anim');try{if(e.pageTransitions!==false&&s&&s.getItem('el-nav')==='1'){h.classList.add('is-entering');s.removeItem('el-nav')}if(${preloaderOn}&&s&&!s.getItem('el-seen'))h.classList.add('show-preloader')}catch(x){}w.setTimeout(function(){if(!h.classList.contains('is-ready'))h.classList.remove('js-anim','is-entering','show-preloader')},3500)}})(document,window)</script>
<script type="application/ld+json">${jsonLd(x, { M, fullTitle, metaDesc, canonical, ogUrl, siteUrl, extra: jsonld, title })}</script>
</head>
<body class="${cls}${lab ? ' ui-lab' : ''}${E.grain === false ? ' no-grain' : ''}${E.cursor === false ? ' no-cursor' : ''}${(S.logo || {}).invertOnLight === false ? ' no-logo-invert' : ''}" data-page="${esc(page)}">
<a class="skip-link" href="#contenido">Saltar al contenido principal</a>
${preloaderOn ? PRELOADER(S, lab) : ''}${lab ? labHud(x, E) : ''}<div class="curtain" aria-hidden="true"><div class="curtain__panel"></div><div class="curtain__logo"><img src="${esc(imgSrc(r, (S.logo || {}).isotipo))}" alt="" width="96" height="96"></div></div>
${header(x)}
${menu(x)}
<main id="contenido"${mainTypo ? ` style="${mainTypo}"` : ''}>
${body}
</main>
${footer(x)}
${E.whatsappFloat !== false ? `<a class="wa-float" href="${esc(x.wa())}" target="_blank" rel="noopener noreferrer" aria-label="Conversar con ${esc(S.siteName)} por WhatsApp" data-magnetic>${WA_ICON}</a>` : ''}
${cookieBar(x)}<div class="cursor${E.eyeCursor !== false ? ' cursor--eye' : ''}" aria-hidden="true"><div class="cursor__ring"><span class="cursor__label"></span></div><div class="cursor__dot">${E.eyeCursor !== false ? EYE_CURSOR : ''}</div></div>
${E.grain === false ? '' : '<div class="grain" aria-hidden="true"></div>'}
<script src="${ar(r)}assets/vendor/gsap.min.js" defer></script>
<script src="${ar(r)}assets/vendor/ScrollTrigger.min.js" defer></script>
<script src="${ar(r)}assets/vendor/SplitText.min.js" defer></script>
<script src="${ar(r)}assets/vendor/lenis.min.js" defer></script>
${isHome && E.webgl !== false ? `<script src="${ar(r)}assets/js/hero-gl.js?v=${VERSION}" defer></script>\n` : ''}<script src="${ar(r)}assets/js/app.js?v=${VERSION}" defer></script>
${body.includes('class="cf-turnstile"') ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>\n' : ''}${modules.map((m) => `<script type="module" src="${ar(r)}assets/js/${m}?v=${VERSION}"></script>
`).join('')}${opts.preview ? PREVIEW_SCRIPT : ''}</body>
</html>
`;
}

/* En la vista previa del CMS: clic en una sección → seleccionarla en el editor */
/* Cursor en forma de ojo (el isotipo de Elemente): el iris mira hacia donde te mueves y parpadea al hacer clic */
const EYE_CURSOR = '<svg class="eye" viewBox="0 0 64 40"><defs><clipPath id="eyeClip"><path d="M2 20C11 7 21 2 32 2s21 5 30 18c-9 13-19 18-30 18S11 33 2 20Z"/></clipPath></defs><path class="eye__shape" d="M2 20C11 7 21 2 32 2s21 5 30 18c-9 13-19 18-30 18S11 33 2 20Z"/><g clip-path="url(#eyeClip)"><g class="eye__iris"><circle r="11" cx="32" cy="20"/><circle class="eye__pupil" r="5" cx="32" cy="20"/><circle class="eye__shine" r="2" cx="35" cy="16"/></g><rect class="eye__lid" x="0" y="-40" width="64" height="40"/></g></svg>';
const PREVIEW_SCRIPT = `<style>[data-cms-section]{position:relative}[data-cms-section]:hover{outline:2px dashed var(--mint);outline-offset:-2px;cursor:pointer}[data-cms-section].cms-active{outline:2px solid var(--mint);outline-offset:-2px}</style>
<script>(function(){document.addEventListener('click',function(e){var a=e.target.closest('a');var s=e.target.closest('[data-cms-section]');if(a&&!a.closest('[data-menu]'))e.preventDefault();if(s){e.preventDefault();parent.postMessage({type:'cms-select',section:+s.dataset.cmsSection},'*')}},true);window.addEventListener('message',function(e){if(e.data&&e.data.type==='cms-highlight'){document.querySelectorAll('.cms-active').forEach(function(n){n.classList.remove('cms-active')});var n=document.querySelector('[data-cms-section="'+e.data.section+'"]');if(n){n.classList.add('cms-active');if(e.data.scroll)n.scrollIntoView({behavior:'smooth',block:'start'})}}})})()</script>
`;

/* ---------- bloques reutilizables ---------- */
function pageHero(x, { kicker, crumbs = [], title, lead, image, alt = '', actions = '', visual = '', photo = '' }) {
  const { r } = x;
  const bc = crumbs.length ? `<nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a>${crumbs.map(([h, l]) => (h ? `<span>/</span><a href="${h}">${esc(l)}</a>` : `<span>/</span><span aria-current="page">${esc(l)}</span>`)).join('')}</nav>` : '';
  return `<section class="phero${image || visual || photo ? ' phero--media' : ''}${visual || photo ? ' phero--mock' : ''}${photo ? ' phero--photo' : ''}" data-theme="dark">
  <div class="wrap phero__inner">
    <div class="phero__copy">
      ${bc}
      ${eyebrow(kicker)}
      <h1 class="phero__title" data-split="hero">${rich(title)}</h1>
      ${lead ? `<p class="phero__lead" data-reveal>${esc(lead)}</p>` : ''}
      ${actions ? `<div class="phero__actions" data-reveal>${actions}</div>` : ''}
    </div>
    <button type="button" class="phero__badge" data-scroll-next aria-label="Ir a la siguiente sección" data-magnetic="0.3">
      <svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="pbadge" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0"/></defs><text><textPath href="#pbadge" textLength="286" lengthAdjust="spacing">${esc(x.S.slogan)} ·</textPath></text></svg>
      <span class="hero__badge-arrow">${ARROW_D}</span>
    </button>
  </div>
  ${photo ? `<figure class="phero__media phero__media--photo pcard" data-reveal="clip">${photo}</figure>` : visual ? `<figure class="phero__media phero__media--mock" data-reveal>${visual}</figure>` : ''}${!visual && image ? `<figure class="phero__media" data-reveal="clip"><div class="phero__img" data-parallax="12">${img(r, image, { alt, eager: true, sizes: '(max-width:900px) 100vw, 60vw' })}</div></figure>` : ''}
</section>`;
}

function ctaBand(x, o = {}, i) {
  const G = x.S.cta || {};
  const d = o.useGlobal === false ? o : { ...G, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && typeof v !== 'boolean')) };
  const label = String(d.buttonLabel || 'Iniciar proyecto').split(' ');
  return `<section class="cta" data-theme="${o.theme === 'dark' ? 'dark' : 'light'}"${sec(x, i)}>
  <div class="wrap cta__inner">
    ${eyebrow(d.kicker)}
    <h2 class="cta__title" data-split>${rich(d.title)}</h2>
    ${d.text ? `<p class="cta__text" data-reveal>${esc(d.text)}</p>` : ''}
    <a class="cta__circle" href="${link(x.r, d.href || 'contacto.html')}" data-magnetic="0.4" data-cursor="${esc(d.buttonLabel || 'Hablemos')}"><span>${esc(label[0])}${label.length > 1 ? `<br>${esc(label.slice(1).join(' '))}` : ''}</span>${ARROW}</a>
  </div>
</section>`;
}

function workCard(x, { href, image, alt, tag, title, desc, cat = '', big = false }) {
  return `<article class="wcard${big ? ' wcard--big' : ''}"${cat ? ` data-category="${esc(cat)}"` : ''} data-reveal>
  <a href="${link(x.r, href)}" data-cursor="Ver">
    <div class="wcard__media"><div class="wcard__img" data-parallax="8">${img(x.r, image, { alt, sizes: big ? '(max-width:900px) 100vw, 60vw' : '(max-width:900px) 100vw, 33vw' })}</div></div>
    <div class="wcard__info"><p class="wcard__tag">${esc(tag)}</p><h3 class="wcard__title">${esc(title)} ${ARROW}</h3>${desc ? `<p class="wcard__desc">${esc(desc)}</p>` : ''}</div>
  </a>
</article>`;
}

function divisionList(x) {
  const { C, r } = x;
  return `<ol class="dlist" data-hover-media>
${(C.divisions || []).map((d, i) => `  <li class="dlist__row" data-media="${esc(imgSrc(r, d.visual))}" data-reveal>
    <span class="dlist__num">${pad(i + 1)}</span>
    <div class="dlist__head"><h3 class="dlist__title">${esc(d.title)}</h3><p class="dlist__desc">${esc(d.desc)}</p></div>
    <div class="dlist__links">${(d.links || []).map((l) => x.svc(l)).filter(Boolean).map((s) => `<a href="${r}servicios/${esc(s.slug)}.html">${esc(s.short)} ${ARROW}</a>`).join('')}</div>
    <span class="dlist__icon">${icon(C, d.icon)}</span>
    <div class="dlist__thumb">${img(r, d.visual, { alt: '', sizes: '(max-width:900px) 100vw, 1px' })}</div>
  </li>`).join('\n')}
</ol>
<div class="hover-media" aria-hidden="true"><div class="hover-media__inner"><img alt="" width="640" height="427"></div></div>`;
}

function marquee(words, dir = 1, variant = '', attrs = '') {
  const list = (words || []).filter(Boolean);
  if (!list.length) return '';
  const line = list.map((w) => `<span class="marquee__word">${esc(w)}</span><span class="marquee__star">✳</span>`).join('');
  return `<div class="marquee${variant ? ` marquee--${esc(variant)}` : ''}" aria-hidden="true" data-marquee="${Number(dir) < 0 ? -1 : 1}"${attrs}><div class="marquee__track"><div class="marquee__group">${line}</div><div class="marquee__group">${line}</div></div></div>`;
}

function stepsBlock(x, { theme = 'light', eyebrowTxt, n, title, items, button, cls = '', id = '', kicker = '' }, i) {
  return `<section class="steps${cls}"${id ? ` id="${esc(id)}"` : ''} data-steps data-theme="${theme}"${sec(x, i)}>
  <div class="wrap steps__grid">
    <div class="steps__sticky">
      ${eyebrow(eyebrowTxt, n)}
      <h2 class="shead__title" data-split>${rich(title)}</h2>
      <div class="steps__counter" aria-hidden="true"><span class="steps__counter-num" data-steps-num>01</span><span class="steps__counter-total">/ ${pad(items.length)}</span></div>
      ${button || ''}
    </div>
    <ol class="steps__list">${items.map((s, k) => `<li class="step${s.image ? ' step--media' : ''}"><span class="step__num">${pad(k + 1)}</span><div>${kicker ? `<p class="step__kicker">${esc(kicker)} ${pad(k + 1)}</p>` : ''}<h3 class="step__title">${esc(s.title)}</h3><p>${esc(s.text)}</p>${s.image ? `<figure class="step__media" data-reveal="clip"><div class="step__img" data-parallax="6">${img(x.r, s.image, { alt: plain(s.imageAlt || s.title), sizes: '(max-width:900px) 92vw, 44vw' })}</div><figcaption class="step__chip"><span>${pad(k + 1)}</span>${esc(s.title)}</figcaption></figure>` : ''}</div></li>`).join('')}</ol>
  </div>
</section>`;
}

/* ---------- secciones del constructor (inicio y páginas personalizadas) ---------- */
/* ---------- Ilustraciones de cada solución web (HTML/CSS puro, animadas con sutileza) ---------- */
const MOCK_KINDS = ['web', 'shop', 'catalog', 'landing', 'crm', 'erp', 'app'];
const lines = (n, cls = '') => Array.from({ length: n }, (_, k) => `<i class="mk__l${cls}" style="--w:${[92, 74, 58, 84, 66, 48][k % 6]}%"></i>`).join('');
const chrome = (url) => `<div class="mk__bar"><span></span><span></span><span></span><em>${esc(url)}</em></div>`;
export function mock(kind, { label = '', parallax = 0 } = {}) {
  const k = MOCK_KINDS.includes(kind) ? kind : 'web';
  const inner = {
    web: `${chrome('tuempresa.com')}<div class="mk__body"><div class="mk__nav"><b></b><i></i><i></i><i></i><u></u></div><div class="mk__hero"><div>${lines(3, ' mk__l--h')}<span class="mk__btn"></span></div><div class="mk__pic"></div></div><div class="mk__cards"><div></div><div></div><div></div></div></div>`,
    shop: `${chrome('tienda.com/productos')}<div class="mk__body"><div class="mk__nav"><b></b><i></i><i></i><u class="mk__cart" data-n="3"></u></div><div class="mk__grid">${Array.from({ length: 6 }, (_, n) => `<div class="mk__prod" style="--d:${n * 0.12}s"><span></span><i class="mk__l" style="--w:70%"></i><em></em></div>`).join('')}</div></div>`,
    catalog: `<div class="mk__phone"><div class="mk__notch"></div><div class="mk__body"><div class="mk__nav mk__nav--sm"><b></b><u></u></div><div class="mk__grid mk__grid--2">${Array.from({ length: 4 }, (_, n) => `<div class="mk__prod" style="--d:${n * 0.15}s"><span></span><i class="mk__l" style="--w:80%"></i></div>`).join('')}</div><span class="mk__wa">WhatsApp</span></div></div>`,
    landing: `${chrome('oferta.tuempresa.com')}<div class="mk__body mk__body--center"><span class="mk__tag"></span>${lines(2, ' mk__l--h mk__l--c')}${lines(1, ' mk__l--c')}<span class="mk__btn mk__btn--pulse"></span><div class="mk__form"><i></i><i></i><span></span></div><div class="mk__logos"><i></i><i></i><i></i><i></i></div></div>`,
    crm: `<div class="mk__app"><aside><b></b><i></i><i></i><i></i><i></i></aside><div class="mk__body"><div class="mk__kanban">${['Nuevo', 'Propuesta', 'Ganado'].map((col, c) => `<div class="mk__col"><small>${col}</small>${Array.from({ length: 3 - (c === 2 ? 1 : 0) }, (_, n) => `<div class="mk__deal${c === 1 && n === 0 ? ' mk__deal--move' : ''}"><i class="mk__l" style="--w:${70 - n * 12}%"></i><em></em></div>`).join('')}</div>`).join('')}</div></div></div>`,
    erp: `<div class="mk__app"><aside><b></b><i></i><i></i><i></i><i></i></aside><div class="mk__body"><div class="mk__kpis"><div><small></small><b></b></div><div><small></small><b></b></div><div><small></small><b></b></div></div><div class="mk__chart">${[46, 70, 52, 84, 63, 92, 76].map((h, n) => `<span style="--h:${h}%;--d:${n * 0.08}s"></span>`).join('')}</div><div class="mk__table">${Array.from({ length: 3 }, () => `<div><i></i><i></i><i></i></div>`).join('')}</div></div></div>`,
    app: `<div class="mk__phone mk__phone--app"><div class="mk__notch"></div><div class="mk__body"><div class="mk__user"><span></span><div>${lines(2)}</div></div><div class="mk__list">${Array.from({ length: 3 }, (_, n) => `<div><span></span><i class="mk__l" style="--w:${78 - n * 14}%"></i><em class="${n === 0 ? 'is-on' : ''}"></em></div>`).join('')}</div><div class="mk__tabs"><i></i><i></i><i></i><i></i></div></div><div class="mk__toast">Nueva reserva ✓</div></div>`,
  }[k];
  return `<div class="mk mk--${k}" aria-hidden="true"${label ? ` data-label="${esc(label)}"` : ''}${parallax ? ` data-parallax="${parallax}"` : ''}>${inner}</div>`;
}
const svcMock = (s) => s.mock || ({ 'tiendas-en-linea': 'shop', 'catalogos-digitales': 'catalog', 'landing-pages': 'landing', crm: 'crm', erp: 'erp', 'web-apps': 'app' })[s.slug] || 'web';
/* Tarjeta fotográfica: imagen lista (photoPlain) o imagen de fondo + interfaz animada flotando encima + chip */
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
function photoCard(x, s, { sizes = '(max-width:900px) 92vw, 30vw', eager = false } = {}) {
  const chip = (s.points || []).filter(Boolean)[0] || s.badge || '';
  return `<span class="pcard__img">${img(x.r, s.photo, { alt: plain(s.photoAlt || ''), sizes, eager })}</span>${s.photoPlain ? '' : `<span class="pcard__ui">${mock(svcMock(s))}</span>`}${chip && !s.photoPlain ? `<span class="pcard__chip">${CHECK}${esc(chip)}</span>` : ''}`;
}
const quoteHref = (x, s) => `${x.r}cotizador.html${s && s.quoteKey ? `?servicio=${encodeURIComponent(s.quoteKey)}` : ''}`;

/* Cloudflare Turnstile (opcional, CMS → Protección anti-spam): casilla de verificación de Cloudflare */
function turnstileBox(x) {
  const A = (x.S || {}).antispam || {};
  if (A.enabled === false || !/^[\w-]{10,100}$/.test(String(A.turnstileSiteKey || ''))) return '';
  return `<div class="cf-turnstile" data-sitekey="${esc(A.turnstileSiteKey)}" data-theme="auto" data-size="flexible" data-language="${x.lang === 'en' ? 'en' : 'es'}" data-appearance="interaction-only"></div>`;
}

/* Formulario de proyecto (contacto y bloque «¿Lo conversamos?») */
function projectForm(x, { sent = false, title, hint } = {}) {
  const F = x.S.contactForm || {};
  const S = x.S;
  const options = (x.C.services || []).map((s) => `<option value="${esc(s.slug)}">${esc(s.short || s.title)}</option>`).join('');
  return `<form class="form" id="project-form" method="post" action="/api/contact" novalidate data-reveal data-guard="contact" data-email="${esc(S.email)}" data-wa="${esc(String(S.whatsapp || '').replace(/\D/g, ''))}" data-success="${esc(F.success)}">
      <h3 class="form__title">${esc(title || F.title)}</h3>
      <p class="form__hint">${esc(hint || F.hint)}</p>
      <div class="hp" aria-hidden="true"><label>Sitio web<input name="website" tabindex="-1" autocomplete="off"></label></div><input type="hidden" name="_g" value="">
      <div class="field"><input id="f-name" name="name" type="text" autocomplete="name" required placeholder=" " maxlength="120"><label for="f-name">Nombre completo *</label></div>
      <div class="field"><input id="f-company" name="company" type="text" autocomplete="organization" placeholder=" " maxlength="120"><label for="f-company">Empresa</label></div>
      <div class="field"><input id="f-email" name="email" type="email" autocomplete="email" required placeholder=" " maxlength="160"><label for="f-email">Correo electrónico *</label></div>
      <div class="field"><input id="f-phone" name="phone" type="tel" autocomplete="tel" placeholder=" " maxlength="40"><label for="f-phone">Teléfono / WhatsApp</label></div>
      <div class="field field--select"><select id="service" name="service"><option value="">¿Qué necesitas?</option>${options}<option value="orientacion">${esc(F.orientationLabel || 'Necesito orientación')}</option></select><label for="service">Solución de interés</label></div>
      <div class="field"><textarea id="f-msg" name="message" rows="4" required placeholder=" " maxlength="3000"></textarea><label for="f-msg">Cuéntanos tu proyecto: objetivo, plazos, presupuesto *</label></div>
      <label class="check"><input type="checkbox" name="privacy" required><span>He leído la <a href="${x.r}privacidad.html">política de privacidad</a> y acepto que mis datos sean tratados para atender esta solicitud. *</span></label>
      ${turnstileBox(x)}
      <div class="form__actions">
        <button class="btn btn--primary" type="submit" data-send="api" data-magnetic><span class="btn__label"><span data-text="${esc(F.sendLabel)}">${esc(F.sendLabel)}</span></span><span class="btn__icon">${ARROW}</span></button>
        <button class="btn btn--ghost" type="submit" data-send="whatsapp" data-magnetic><span class="btn__label"><span data-text="${esc(F.waLabel)}">${esc(F.waLabel)}</span></span><span class="btn__icon">${ARROW}</span></button>
      </div>
      <p class="form__feedback${sent ? ' is-success' : ''}" id="form-feedback" role="status" aria-live="polite">${sent ? esc(F.success) : ''}</p>
      <p class="form__hint">${esc(F.privacyNote)}</p>
    </form>`;
}

/* ---------- Elemente Sky Box: diorama 3D (divs y SVG) que se inclina con el mouse y se acerca con el scroll ---------- */
const cube = (cls, style) => `<div class="sky__cube ${cls}" style="${style}"><i></i><i></i><i></i><i></i><i></i><i></i></div>`;
const EYE_EMBLEM = '<svg viewBox="0 0 120 120" class="sky__eye-svg"><defs><radialGradient id="skyIris" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7ffcfb"/><stop offset=".55" stop-color="#00e5e3"/><stop offset="1" stop-color="#004e8c"/></radialGradient></defs><ellipse class="sky__orbit" cx="60" cy="60" rx="56" ry="18" transform="rotate(-18 60 60)"/><ellipse class="sky__orbit sky__orbit--b" cx="60" cy="60" rx="50" ry="14" transform="rotate(32 60 60)"/><path class="sky__eye-shape" d="M14 60C27 41 42 34 60 34s33 7 46 26C93 79 78 86 60 86S27 79 14 60Z"/><circle cx="60" cy="60" r="17" fill="url(#skyIris)"/><circle cx="60" cy="60" r="7.5" fill="#050d18"/><circle cx="65" cy="54" r="3" fill="#fff"/></svg>';
const FX_SECTIONS = {
  skybox(x, s, i) {
    const svcs = (x.C.services || []).filter((v) => v && v.slug).slice(0, 4);
    const stars = Array.from({ length: 64 }, (_, k) => `<span style="left:${(k * 37) % 100}%;top:${(k * 61) % 100}%;--t:${(k % 7) * 0.4}s"></span>`).join('');
    const screens = svcs.map((v, k) => `<div class="sky__screen sky__screen--${k}">${mock(svcMock(v))}<span>${esc(v.short || v.title)}</span></div>`).join('');
    return `<section class="sky"${s.id ? ` id="${esc(s.id)}"` : ''} data-sky data-theme="dark"${sec(x, i)}>
  <div class="sky__sticky">
    <div class="sky__scene">
      <div class="sky__box" data-sky-box>
        <div class="sky__frame"><span class="sky__frame-label">${esc(s.frameLabel || 'Elemente · Universo digital')}</span></div>
        <div class="sky__inner">
          <div class="sky__bg" aria-hidden="true"></div>
          <div class="sky__stars" aria-hidden="true">${stars}</div>
          <div class="sky__waves" aria-hidden="true"></div>
          <div class="sky__sun" aria-hidden="true"></div>
          <svg class="sky__floor" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: 21 }, (_, n) => `<line x1="${n * 5}" y1="40" x2="${50 + (n * 5 - 50) * 0.18}" y2="0"/>`).join('')}${[0.6, 2, 4.2, 7.4, 12, 18.4, 27, 40].map((y) => `<line x1="0" y1="${y}" x2="100" y2="${y}"/>`).join('')}</svg>
          ${cube('sky__cube--a', '--x:12%;--y:22%;--z:120px;--s:64px;--d:0s')}
          ${cube('sky__cube--b', '--x:78%;--y:18%;--z:60px;--s:46px;--d:-3s')}
          ${cube('sky__cube--c', '--x:86%;--y:62%;--z:170px;--s:70px;--d:-6s')}
          ${cube('sky__cube--d', '--x:24%;--y:70%;--z:40px;--s:38px;--d:-2s')}
          ${cube('sky__cube--e', '--x:50%;--y:12%;--z:-40px;--s:26px;--d:-8s')}
          <div class="sky__beam" aria-hidden="true"></div>
          <div class="sky__eye" aria-hidden="true">${EYE_EMBLEM}</div>
          <div class="sky__screens" aria-hidden="true">${screens}</div>
        </div>
      </div>
    </div>
    <div class="wrap sky__copy">
      ${eyebrow(s.eyebrow, s.num)}
      <h2 class="sky__title">${rich(s.title || '')}</h2>
      ${s.text ? `<p class="sky__text">${esc(s.text)}</p>` : ''}
      ${s.buttonLabel ? `<div class="sky__cta">${btn(x, s.buttonHref || 'cotizador.html', s.buttonLabel)}</div>` : ''}
    </div>
    <p class="sky__hint" aria-hidden="true">${esc(s.hint || 'Mueve el mouse · desplázate')}</p>
  </div>
</section>`;
  },

  /* Mapa de calor interactivo sobre una página de ejemplo (colores Elemente) */
  heatmap(x, s, i) {
    return `<section class="section hm"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap hm__grid">
    <div class="hm__copy">
      ${eyebrow(s.eyebrow, s.num)}
      <h2 class="shead__title" data-split>${rich(s.title)}</h2>
      ${s.text ? `<p class="hm__text" data-reveal>${esc(s.text)}</p>` : ''}
      ${(s.points || []).filter(Boolean).length ? `<ul class="hm__points" data-reveal>${s.points.filter(Boolean).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      ${s.buttonLabel ? `<div data-reveal>${btn(x, s.buttonHref || 'cotizador.html', s.buttonLabel, 'dark')}</div>` : ''}
    </div>
    <div class="hm__stage" data-heatmap data-cursor="${esc(s.cursorLabel || 'Explora')}">
      <div class="hm__page">${mock('landing')}</div>
      <canvas class="hm__canvas" aria-hidden="true"></canvas>
      <div class="hm__legend"><span>${esc(s.lowLabel || 'Poca atención')}</span><i></i><span>${esc(s.highLabel || 'Mucha atención')}</span></div>
      <p class="hm__live"><b></b>${esc(s.liveLabel || 'Mapa de calor en vivo · mueve el cursor')}</p>
    </div>
  </div>
</section>`;
  },
};

/* Ventana tipo terminal con reglas numeradas, asas de selección y notas técnicas (Creative Lab) */
function labWindow(s, inner) {
  const ticks = Array.from({ length: 12 }, (_, k) => `<span>${pad(12 - k)}</span>`).join('');
  const notes = (Array.isArray(s.notes) ? s.notes : []).filter(Boolean).slice(0, 3);
  return `<div class="labwin">
  <div class="labwin__bar"><span class="labwin__url"><i></i>${esc(up(s.windowLabel || 'https://elemente.lab/soluciones'))}</span><span class="labwin__btns" aria-hidden="true"><i></i><i></i><i></i></span></div>
  <div class="labwin__rule" aria-hidden="true">${ticks}</div>
  <div class="labwin__body">${inner}<i class="labwin__h labwin__h--tl"></i><i class="labwin__h labwin__h--tr"></i><i class="labwin__h labwin__h--bl"></i><i class="labwin__h labwin__h--br"></i>
    ${notes.length ? `<ul class="wh__notes" aria-hidden="true">${notes.map((t, k) => `<li class="wh__note wh__note--${k}"><i class="wh__note-node"></i><i class="wh__note-line"></i><span><b>[${pad(k + 1)}]</b> ${esc(up(t))}</span></li>`).join('')}</ul>` : ''}
  </div>
  <div class="labwin__rule labwin__rule--b" aria-hidden="true">${ticks}</div>
</div>`;
}

/* Fondo del banner principal: imagen o video en bucle (subido al CMS o del sitio) con velo para legibilidad */
function heroBg(x, s) {
  const type = s.bgType === 'video' || s.bgType === 'image' ? s.bgType : '';
  if (!type) return '';
  const shade = num(s.bgOverlay, 55, 0, 95) / 100;
  const pos = ['center', 'top', 'bottom', 'left', 'right'].includes(s.bgPosition) ? s.bgPosition : 'center';
  const veil = `<span class="wh__bg-shade" style="--shade:${shade}"></span>`;
  if (type === 'image' && s.bgImage) return `<div class="wh__bg" aria-hidden="true" style="--bg-pos:${pos}">${img(x.r, s.bgImage, { alt: '', cls: 'wh__bg-media', eager: true, sizes: '100vw' })}${veil}</div>`;
  if (type === 'video' && videoKind(s.bgVideo) === 'file') {
    const poster = s.bgPoster ? ` poster="${esc(imgSrc(x.r, s.bgPoster))}"` : '';
    return `<div class="wh__bg wh__bg--video${s.bgMobile === false ? ' wh__bg--desk' : ''}" aria-hidden="true" style="--bg-pos:${pos}"><video class="wh__bg-media" src="${esc(imgSrc(x.r, s.bgVideo))}"${poster} muted loop playsinline preload="none" disablepictureinpicture data-bgvideo${s.bgSpeed && Number(s.bgSpeed) !== 1 ? ` data-speed="${num(s.bgSpeed, 1, 0.25, 2)}"` : ''}></video>${s.bgPoster ? img(x.r, s.bgPoster, { alt: '', cls: 'wh__bg-poster', eager: true, sizes: '100vw' }) : ''}${veil}</div>`;
  }
  return '';
}

const WEB_SECTIONS = {
  /* Portada de ventas: 3 variantes visuales (dispositivos, mosaico, tipográfica) */
  webhero(x, s, i) {
    const svcs = (x.C.services || []).filter((v) => v && v.slug);
    const words = (s.words || []).filter(Boolean).length ? s.words.filter(Boolean) : svcs.map((v) => v.short || v.title);
    const variant = ['devices', 'mosaic', 'type'].includes(s.variant) ? s.variant : 'devices';
    const rot = `<span class="wh__rot" data-rotator data-interval="${num(s.interval, 2.6, 1.2, 8) * 1000}">${words.map((w, k) => `<span class="wh__word${k === 0 ? ' is-active' : ''}">${esc(w)}</span>`).join('')}</span>`;
    const ctas = `<div class="wh__ctas">${btn(x, s.ctaHref || 'cotizador.html', s.ctaLabel || 'Cotiza tu proyecto')}${s.ctaHref2 || s.ctaLabel2 ? `<a class="btn btn--ghost" href="${s.ctaHref2 === 'whatsapp' ? esc(x.wa(s.waMessage || '')) : link(x.r, s.ctaHref2 || 'contacto.html')}"${s.ctaHref2 === 'whatsapp' ? ' target="_blank" rel="noopener noreferrer"' : ''} data-magnetic><span class="btn__label"><span data-text="${esc(s.ctaLabel2 || 'Hablemos')}">${esc(s.ctaLabel2 || 'Hablemos')}</span></span><span class="btn__icon">${ARROW}</span></a>` : ''}</div>`;
    const trust = (s.trust || []).filter(Boolean).length ? `<ul class="wh__trust">${s.trust.filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    const kinds = svcs.map(svcMock);
    let visual = '';
    if (variant === 'devices') {
      visual = `<div class="wh__stage" data-rotator-stage data-depth-scene>${svcs.map((v, k) => `<div class="wh__screen${k === 0 ? ' is-active' : ''}">${mock(kinds[k])}</div>`).join('')}<div class="wh__float wh__float--a">${mock('catalog')}</div><div class="wh__chip wh__chip--b"><b>+</b> ${esc(s.chipText || 'Nueva cotización recibida')}</div></div>`;
    } else if (variant === 'mosaic') {
      visual = `<div class="wh__mosaic" data-depth-scene>${svcs.slice(0, 7).map((v, k) => `<a class="wh__tile wh__tile--${k}" href="${quoteHref(x, v)}" data-cursor="Cotizar" data-depth="${[14, 22, 30, 18, 26, 12, 34][k % 7]}">${mock(kinds[k])}<span>${esc(v.short || v.title)}</span></a>`).join('')}</div>`;
    } else {
      visual = `<ul class="wh__pills">${svcs.map((v) => `<li><a href="${quoteHref(x, v)}">${esc(v.short || v.title)} ${ARROW}</a></li>`).join('')}</ul>`;
    }
    const bg = heroBg(x, s);
    return `<section class="wh wh--${variant}${bg ? ' wh--has-bg' : ''}"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="dark"${sec(x, i)}>
  ${s.h1 !== false ? `<h1 class="sr-only">${esc((x.C.home || {}).h1 || x.S.siteName)}</h1>` : ''}
  ${bg}
  <div class="wh__glow" aria-hidden="true"></div>
  ${((x.C.theme || {}).effects || {}).particles !== false ? '<canvas class="fx-particles" data-particles aria-hidden="true"></canvas>' : ''}
  <div class="wrap wh__grid">
    <div class="wh__copy">
      ${s.kicker ? `<p class="wh__kicker"><span></span>${esc(s.kicker)}</p>` : ''}
      <h2 class="wh__title">${rich(s.title || '')} ${rot}</h2>
      ${s.text ? `<p class="wh__text">${esc(s.text)}</p>` : ''}
      ${ctas}
      ${trust}
    </div>
    <div class="wh__visual">${isLab(x.C) ? labWindow(s, visual) : visual}</div>
  </div>
</section>`;
  },

  /* «¿Qué necesitas?»: tarjetas de soluciones con ilustración, puntos y botón para cotizar */
  solutions(x, s, i) {
    const svcs = (x.C.services || []).filter((v) => v && v.slug);
    return `<section class="section sol"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'light'}"${sec(x, i)}>
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>
      <div class="shead__side">${s.text ? `<p data-reveal>${esc(s.text)}</p>` : ''}${s.helpLabel ? `<a class="tlink" href="${esc(x.wa(s.helpMessage || 'Hola, no sé qué solución necesito. ¿Me orientan?'))}" target="_blank" rel="noopener noreferrer"><span>${esc(s.helpLabel)}</span>${ARROW}</a>` : ''}</div>
    </div>
    <div class="sol__grid">
      ${svcs.map((v, k) => `<article class="sol__card" data-reveal data-spotlight>
        ${v.photo ? `<a class="sol__media sol__media--photo pcard" href="${x.r}servicios/${esc(v.slug)}.html" tabindex="-1" aria-hidden="true">${photoCard(x, v)}</a>` : `<a class="sol__media" href="${x.r}servicios/${esc(v.slug)}.html" tabindex="-1" aria-hidden="true">${mock(svcMock(v), { parallax: 8 })}</a>`}
        <div class="sol__body">
          <p class="sol__num">${pad(k + 1)}${v.badge ? ` · <span>${esc(v.badge)}</span>` : ''}</p>
          <h3 class="sol__title"><a href="${x.r}servicios/${esc(v.slug)}.html">${esc(v.short || v.title)}</a></h3>
          <p class="sol__desc">${esc(v.outcome || v.desc)}</p>
          ${(v.points || []).length ? `<ul class="sol__points">${v.points.slice(0, 3).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
          <div class="sol__actions"><a class="btn btn--dark btn--sm" href="${quoteHref(x, v)}"><span class="btn__label"><span data-text="${esc(s.quoteLabel || 'Cotizar')}">${esc(s.quoteLabel || 'Cotizar')}</span></span><span class="btn__icon">${ARROW}</span></a><a class="tlink" href="${x.r}servicios/${esc(v.slug)}.html"><span>${esc(s.moreLabel || 'Ver detalles')}</span>${ARROW}</a></div>
        </div>
      </article>`).join('\n      ')}
    </div>
  </div>
</section>`;
  },

  /* «¿Lo conversamos 30 minutos?»: invitación directa con canales y formulario */
  talk(x, s, i) {
    const S = x.S;
    return `<section class="talk"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="dark"${sec(x, i)}>
  <div class="talk__arc" aria-hidden="true" data-parallax="18"></div>
  ${((x.C.theme || {}).effects || {}).particles !== false ? '<canvas class="fx-particles fx-particles--soft" data-particles data-density="0.6" aria-hidden="true"></canvas>' : ''}
  <div class="wrap talk__grid">
    <div class="talk__copy">
      ${eyebrow(s.eyebrow, s.num)}
      <h2 class="talk__title" data-split>${rich(s.title)}</h2>
      ${s.text ? `<p class="talk__text" data-reveal>${esc(s.text)}</p>` : ''}
      ${(s.points || []).filter(Boolean).length ? `<ul class="talk__points" data-reveal>${s.points.filter(Boolean).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      <div class="talk__channels" data-reveal>
        <a class="btn" href="${esc(x.wa(s.waMessage || ''))}" target="_blank" rel="noopener noreferrer" data-magnetic><span class="btn__label"><span data-text="${esc(s.waLabel || 'Escríbenos por WhatsApp')}">${esc(s.waLabel || 'Escríbenos por WhatsApp')}</span></span><span class="btn__icon">${ARROW}</span></a>
        <a class="tlink" href="${x.r}cotizador.html"><span>${esc(s.quoteLabel || 'Prefiero cotizar en línea')}</span>${ARROW}</a>
      </div>
      <p class="talk__direct" data-reveal>${S.phoneDisplay ? `<a href="tel:+${esc(String(S.whatsapp || '').replace(/\D/g, ''))}">${esc(S.phoneDisplay)}</a>` : ''}${S.email ? `<a href="mailto:${esc(S.email)}">${esc(S.email)}</a>` : ''}</p>
    </div>
    ${s.showForm === false ? '' : `<div class="talk__form">${projectForm(x, { title: s.formTitle, hint: s.formHint })}</div>`}
  </div>
</section>`;
  },
};

const SECTIONS = {
  hero(x, s, i) {
    const slides = (s.slides || []).filter((sl) => sl && (sl.title || sl.image));
    if (!slides.length) return '';
    const n = slides.length;
    const imgs = slides.map((sl, k) => img(x.r, sl.image, { alt: '', cls: `hero__img${k === 0 ? ' is-active' : ''}`, eager: k === 0 })).join('');
    const items = slides.map((sl, k) => `<article class="hero__slide${k === 0 ? ' is-active' : ''}" data-slide="${k}" aria-roledescription="diapositiva" aria-label="${k + 1} de ${n}: ${esc(sl.label)}"${k ? ' aria-hidden="true"' : ''}>
      <p class="hero__eyebrow"><span class="hero__eyebrow-num">${pad(k + 1)}</span><span class="hero__eyebrow-line"></span><span>${esc(sl.label)}</span></p>
      <h2 class="hero__title">${rich(sl.title)}</h2>
      ${sl.text ? `<p class="hero__text">${esc(sl.text)}</p>` : ''}
      <div class="hero__cta">${btn(x, sl.ctaHref, sl.ctaLabel, 'primary', k ? ' tabindex="-1"' : '')}${tlink(x, sl.linkHref, sl.linkLabel, k ? ' tabindex="-1"' : '')}</div>
    </article>`).join('\n    ');
    const nav = slides.map((sl, k) => `<li><button type="button" class="hero__dot${k === 0 ? ' is-active' : ''}" data-goto="${k}" aria-label="Ir a la diapositiva ${k + 1}: ${esc(sl.label)}"${k === 0 ? ' aria-current="true"' : ''}><span class="hero__dot-num">${pad(k + 1)}</span><span class="hero__dot-label">${esc(sl.label)}</span><span class="hero__dot-bar"><i></i></span></button></li>`).join('');
    const next = ((x.C.home || {}).sections || [])[i + 1];
    return `<section class="hero${s.showCounter === false ? ' hero--no-count' : ''}" data-hero data-autoplay="${num(s.autoplay, 7, 2, 30)}" data-transition="${num(s.transition, 1.7, 0.4, 4)}" data-theme="dark" aria-roledescription="carrusel" aria-label="${esc(x.S.siteName)} — destacados"${sec(x, i)}>
  ${s.h1 !== false ? `<h1 class="sr-only">${esc((x.C.home || {}).h1 || x.S.siteName)}</h1>` : ''}
  <div class="hero__media" data-hero-media>
    <div class="hero__imgs">${imgs}</div>
    <canvas class="hero__canvas" aria-hidden="true"></canvas>
    <div class="hero__shade"></div>
  </div>
  ${((x.C.theme || {}).effects || {}).lens !== false ? '<div class="hero__lens" aria-hidden="true"><span class="hero__lens-ring"></span><span class="hero__lens-coords" data-lens-coords>X 0.50 · Y 0.50</span></div>' : ''}
  <div class="hero__stage" aria-live="polite">
    ${items}
  </div>
  <div class="hero__ui">
    <div class="hero__count" aria-hidden="true"><span class="hero__count-cur"><span data-count>01</span></span><span class="hero__count-sep"></span><span class="hero__count-total">${pad(n)}</span></div>
    <ol class="hero__nav">${nav}</ol>
    <div class="hero__ctrls">
      <button type="button" class="hero__ctrl" data-prev aria-label="Diapositiva anterior" data-magnetic>${ARROW_L}</button>
      <button type="button" class="hero__ctrl hero__ctrl--pause" data-toggle aria-label="Pausar presentación" aria-pressed="false" data-magnetic><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5-12-7.5Z"/></svg></button>
      <button type="button" class="hero__ctrl" data-next aria-label="Diapositiva siguiente" data-magnetic>${ARROW_R}</button>
    </div>
  </div>
  ${s.showBadge !== false ? `<a class="hero__badge" href="#${esc((next && next.id) || 'contenido')}" aria-label="Desliza para descubrir" data-magnetic="0.3">
    <svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="badge-path" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0"/></defs><text><textPath href="#badge-path" textLength="286" lengthAdjust="spacing">${esc(s.badgeText || 'Desliza para descubrir ·')}</textPath></text></svg>
    <span class="hero__badge-arrow">${ARROW_D}</span>
  </a>` : ''}
</section>`;
  },
  marquee(x, s, i) {
    if (((x.C.theme || {}).effects || {}).marquees === false) return '';
    return marquee(s.words, s.direction, s.variant, `${s.id ? ` id="${esc(s.id)}"` : ''}${sec(x, i)}`);
  },
  manifesto(x, s, i) {
    const pillars = (x.C.differentiators || []).slice(0, num(s.pillarsCount, 3, 0, 6));
    return `<section class="manifesto" id="${esc(s.id || 'manifiesto')}" data-theme="${s.theme || 'light'}"${sec(x, i)}>
  <div class="wrap manifesto__grid">
    <div class="manifesto__aside">
      ${eyebrow(s.eyebrow, s.num)}
      ${s.image ? `<figure class="manifesto__eye" data-reveal="clip"><div data-parallax="10">${img(x.r, s.image, { alt: s.imageAlt, w: 988, h: 665 })}</div>${s.caption ? `<figcaption>${esc(s.caption)}</figcaption>` : ''}</figure>` : ''}
    </div>
    <div class="manifesto__copy">
      <h2 class="manifesto__title" data-split>${rich(s.title)}</h2>
      ${s.text ? `<p class="manifesto__text" data-scrub-words>${esc(s.text)}</p>` : ''}
      ${pillars.length ? `<div class="manifesto__pillars">${pillars.map((p, k) => `<div class="pillar" data-reveal><span class="pillar__num">${pad(k + 1)}</span><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p></div>`).join('')}</div>` : ''}
      ${btn(x, s.buttonHref, s.buttonLabel, 'dark')}
    </div>
  </div>
</section>`;
  },
  divisions(x, s, i) {
    return `<section class="section" id="${esc(s.id || 'servicios')}" data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>
      <div class="shead__side">${s.text ? `<p data-reveal>${esc(s.text)}</p>` : ''}${tlink(x, s.linkHref, s.linkLabel)}</div>
    </div>
    ${divisionList(x)}
  </div>
</section>`;
  },
  explorations(x, s, i) {
    const list = (x.C.explorations || []).slice(0, num(s.count, 5, 1, 20));
    return `<section class="hscroll" id="${esc(s.id || 'universo')}" data-hscroll data-theme="${s.theme || 'dark'}" aria-labelledby="hs-${i}"${sec(x, i)}>
  <div class="hscroll__pin">
    <div class="wrap hscroll__head">
      ${eyebrow(s.eyebrow, s.num)}
      <h2 class="shead__title" id="hs-${i}" data-split>${rich(s.title)}</h2>
      ${s.note ? `<p class="hscroll__note">${esc(s.note)}</p>` : ''}
    </div>
    <div class="hscroll__track" data-hscroll-track>
      ${list.map((e, k) => `<article class="hcard">
        <a href="${x.r}exploraciones/${esc(e.slug)}.html" data-cursor="Explorar">
          <div class="hcard__media"><div class="hcard__img">${img(x.r, e.visual, { alt: `${t('Visualización conceptual')}: ${e.title}`, sizes: '(max-width:900px) 85vw, 42vw' })}</div><span class="hcard__num">${pad(k + 1)}</span></div>
          <div class="hcard__info"><p class="wcard__tag">${esc(e.tag)} · ${esc(x.C.pages.exploration.kicker)}</p><h3 class="hcard__title">${esc(e.title)} ${ARROW}</h3><p>${esc(e.desc)}</p></div>
        </a>
      </article>`).join('\n      ')}
      ${s.endLabel ? `<div class="hcard hcard--end"><a href="${link(x.r, s.endHref || 'universo-creativo.html')}" data-cursor="Ver todo"><span class="hcard__end-label">${esc(s.endLabel)}</span><span class="hcard__end-icon">${ARROW}</span></a></div>` : ''}
    </div>
    <div class="wrap hscroll__progress" aria-hidden="true"><span class="hscroll__bar"><i data-hscroll-bar></i></span></div>
  </div>
</section>`;
  },
  steps(x, s, i) {
    return stepsBlock(x, { theme: s.theme || 'light', eyebrowTxt: s.eyebrow, n: s.num, title: s.title, items: x.C.methodology || [], id: s.id, button: btn(x, s.buttonHref, s.buttonLabel, 'dark') }, i);
  },
  microsites(x, s, i) {
    return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    <div class="shead"><div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div></div>
    <div class="panels">
      ${(x.C.microsites || []).map((m, k) => `<a class="panel${k === 0 ? ' is-active' : ''}" href="${x.r}micrositios/${esc(m.slug)}.html" data-cursor="Entrar">
        <div class="panel__img">${img(x.r, m.visual, { alt: '', sizes: '(max-width:900px) 100vw, 60vw' })}</div>
        <span class="panel__vlabel">${esc(m.label)}</span>
        <div class="panel__info"><span class="panel__num">${t('Micrositio')} ${pad(k + 1)}</span><h3 class="panel__title">${esc(m.title)}</h3><p>${esc(m.desc)}</p><span class="tlink"><span>${esc(s.linkLabel || 'Entrar')}</span>${ARROW}</span></div>
      </a>`).join('\n      ')}
    </div>
  </div>
</section>`;
  },
  lab(x, s, i) {
    const items = (s.items || []).map((it) => ({ it, sv: x.svc(it.service) })).filter((o) => o.sv);
    return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>
      <div class="shead__side">${s.text ? `<p data-reveal>${esc(s.text)}</p>` : ''}</div>
    </div>
    <div class="lab">
      ${items.map(({ it, sv }, k) => `<a class="lab__card" href="${x.r}servicios/${esc(sv.slug)}.html" data-tilt data-reveal data-cursor="Ver">
        <div class="lab__img">${img(x.r, it.image || sv.visual, { alt: '', sizes: '(max-width:900px) 100vw, 33vw' })}</div>
        <div class="lab__body"><span class="lab__num">${pad(k + 1)}</span><h3>${esc(sv.short)}</h3><p>${esc(sv.desc)}</p><span class="lab__go">${ARROW}</span></div>
      </a>`).join('\n      ')}
    </div>
  </div>
</section>`;
  },
  insights(x, s, i) {
    const list = (x.C.articles || []).slice(0, num(s.count, 3, 1, 12));
    return `<section class="section section--tight"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'light'}"${sec(x, i)}>
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>
      <div class="shead__side">${tlink(x, s.linkHref, s.linkLabel)}</div>
    </div>
    <div class="grid3">${list.map((a) => workCard(x, { href: `insights/${a.slug}.html`, image: a.visual, alt: '', tag: a.tag, title: a.title, desc: a.intro })).join('\n      ')}</div>
  </div>
</section>`;
  },
  cta(x, s, i) { return ctaBand(x, s, i); },
  banner(x, s, i) {
    const h = { m: 'banner--m', l: 'banner--l', full: 'banner--full' }[s.height] || 'banner--l';
    return `<section class="banner ${h}${s.align === 'center' ? ' banner--center' : ''}"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="dark"${sec(x, i)}>
  <div class="banner__media"><div class="banner__img" data-parallax="14">${img(x.r, s.image, { alt: s.imageAlt || '' })}</div><div class="banner__shade" style="opacity:${num(s.overlay, 60, 0, 95) / 100}"></div></div>
  <div class="wrap banner__copy">
    ${eyebrow(s.eyebrow, s.num)}
    <h2 class="banner__title" data-split>${rich(s.title)}</h2>
    ${s.text ? `<p class="phero__lead" data-reveal>${esc(s.text)}</p>` : ''}
    ${s.buttonLabel || s.linkLabel ? `<div class="phero__actions" data-reveal>${btn(x, s.buttonHref, s.buttonLabel)}${tlink(x, s.linkHref, s.linkLabel)}</div>` : ''}
  </div>
</section>`;
  },
  text(x, s, i) {
    return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'light'}"${sec(x, i)}>
  <div class="wrap intro">
    ${eyebrow(s.eyebrow, s.num)}
    <h2 class="intro__title" data-split>${rich(s.title)}</h2>
    <div class="intro__cols">${(s.paragraphs || []).filter(Boolean).map((p) => `<p data-reveal>${paraL(x, p)}</p>`).join('')}</div>
    ${s.buttonLabel ? `<div class="intro__foot" data-reveal>${btn(x, s.buttonHref, s.buttonLabel, 'dark')}</div>` : ''}
  </div>
</section>`;
  },
  gallery(x, s, i) {
    const cols = num(s.columns, 3, 2, 4);
    return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    ${s.title || s.eyebrow ? `<div class="shead"><div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div></div>` : ''}
    <div class="gallery" style="--cols:${cols}">${(s.images || []).filter((g) => g.image).map((g) => `<figure class="gallery__item" data-reveal><div class="gallery__img">${img(x.r, g.image, { alt: g.alt || g.caption || '', sizes: `(max-width:900px) 100vw, ${Math.round(100 / cols)}vw` })}</div>${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div>
  </div>
</section>`;
  },
  stats(x, s, i) {
    return `<section class="section section--tight"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    ${s.title || s.eyebrow ? `<div class="shead"><div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div></div>` : ''}
    <div class="stats">${(s.items || []).filter((it) => it.value).map((it) => `<div class="stats__item" data-reveal><span class="stats__value" data-count-to="${esc(it.value)}">${esc(it.value)}</span><span class="stats__label">${esc(it.label)}</span></div>`).join('')}</div>
  </div>
</section>`;
  },
  quote(x, s, i) {
    return `<section class="section section--statement"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    ${eyebrow(s.eyebrow, s.num)}
    <blockquote class="quote"><p class="statement" data-scrub-words>${esc(s.text)}</p>${s.author ? `<footer class="quote__by" data-reveal><strong>${esc(s.author)}</strong>${s.role ? ` · ${esc(s.role)}` : ''}</footer>` : ''}</blockquote>
  </div>
</section>`;
  },
  faq(x, s, i) {
    return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap faq">
    <div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>
    <div class="faq__list">${(s.items || []).filter((q) => q.q).map((q) => `<details class="faq__item" data-reveal><summary><span>${esc(q.q)}</span>${PLUS}</summary><div class="faq__a"><p>${para(q.a)}</p></div></details>`).join('')}</div>
  </div>
</section>`;
  },
  features(x, s, i) {
    return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    ${s.title || s.eyebrow ? `<div class="shead"><div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>${s.text ? `<div class="shead__side"><p data-reveal>${esc(s.text)}</p></div>` : ''}</div>` : ''}
    <div class="values">${(s.items || []).filter((it) => it.title).map((it, k) => `<div class="values__item" data-reveal data-tilt><span class="values__num">${it.icon ? icon(x.C, it.icon) : pad(k + 1)}</span><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></div>`).join('')}</div>
  </div>
</section>`;
  },
};
SECTIONS.projects = (x, s, i) => projectsSection(x, s, i);
Object.assign(SECTIONS, WEB_SECTIONS, FX_SECTIONS);
export const SECTION_TYPES = Object.keys(SECTIONS);

function renderSections(x, sections) {
  const lab = isLab(x.C);
  let n = 0;
  return (sections || []).map((s, i) => {
    if (!s || s.enabled === false || !SECTIONS[s.type]) return '';
    const out = withTypo(SECTIONS[s.type](x, s, i), typoCss(x, s.typo));
    return lab && out ? labify(out, s, ++n) : out;
  }).join('\n');
}

/* ---------- páginas ---------- */
function pageHome(x) {
  const H = x.C.home || {};
  const first = (H.sections || []).find((s) => s.enabled !== false && s.type === 'hero');
  const heroImg = first && first.slides && first.slides[0] && first.slides[0].image;
  return layout(x, { title: H.seoTitle, desc: H.seoDescription, body: renderSections(x, H.sections), cls: 'is-home', heroPreload: heroImg });
}

function pageServicios(x) {
  const P = x.C.pages.servicios;
  const { r } = x;
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle)]], title: P.title, lead: P.lead, image: P.image, alt: P.imageAlt, actions: `${btn(x, '#especialidades', P.primaryLabel)}${tlink(x, 'contacto.html', P.secondaryLabel)}` })}
<section class="section" data-theme="light">
  <div class="wrap">
    <div class="shead"><div>${eyebrow(P.divisionsEyebrow, '01')}<h2 class="shead__title" data-split>${rich(P.divisionsTitle)}</h2></div></div>
    ${divisionList(x)}
  </div>
</section>
<section class="section" id="especialidades" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow(P.specialtiesEyebrow, '02')}<h2 class="shead__title" data-split>${rich(P.specialtiesTitle)}</h2></div>
    <div class="shead__side"><p data-reveal>${esc(P.specialtiesText)}</p></div></div>
    <ol class="slist">
      ${(x.C.services || []).map((s, k) => `<li class="slist__item" data-reveal>
        <a href="servicios/${esc(s.slug)}.html" class="slist__link" data-cursor="Ver">
          <span class="slist__num">${pad(k + 1)}</span>
          <span class="slist__title"><span>${esc(s.title)}</span></span>
          <span class="slist__desc">${esc(s.desc)}</span>
          <span class="slist__img${s.mock || s.quoteKey ? ' slist__img--mock' : ''}">${s.mock || s.quoteKey ? mock(svcMock(s)) : img(r, s.visual, { alt: '', sizes: '240px' })}</span>
          <span class="slist__go">${ARROW}</span>
        </a>
      </li>`).join('\n      ')}
    </ol>
  </div>
</section>
${P.statement ? `<section class="section section--statement" data-theme="dark">
  <div class="wrap">
    <h2 class="statement" data-scrub-words>${esc(P.statement)}</h2>
    <div class="statement__foot" data-reveal>${tlink(x, 'cotizador.html', P.statementLink)}</div>
  </div>
</section>` : ''}
${moreSection(x, P.more)}
${ctaBand(x)}`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function pageService(x, s, i) {
  const P = x.C.pages.service;
  const list = x.C.services;
  const { r } = x;
  const next = list[(i + 1) % list.length];
  const prev = list[(i - 1 + list.length) % list.length];
  const capsText = String(P.capsText || '').replace('{n}', (s.caps || []).length);
  const body = `${pageHero(x, {
    kicker: `${P.kicker} ${pad(i + 1)} / ${pad(list.length)}`,
    crumbs: [[`${r}servicios.html`, plain(x.C.pages.servicios.seoTitle)], [null, s.short]],
    title: s.title, lead: s.lead, image: s.heroImage || s.visual, alt: s.imageAlt || `${t('Exploración visual de')} ${s.short}`,
    visual: s.heroImage ? '' : s.mock || s.quoteKey ? mock(svcMock(s)) : '',
    photo: !s.heroImage && s.photo ? photoCard(x, s, { sizes: '(max-width:900px) 100vw, 92vw', eager: true }) : '',
    actions: `${s.quoteKey ? btn(x, `cotizador.html?servicio=${encodeURIComponent(s.quoteKey)}`, P.requestLabel) : btn(x, `contacto.html?servicio=${s.slug}`, P.requestLabel)}${tlink(x, s.quoteKey ? `contacto.html?servicio=${s.slug}` : '#capacidades', s.quoteKey ? P.askLabel || 'Prefiero conversarlo' : P.capsLink)}`,
  })}
${(s.intro || []).length ? `<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow(P.introEyebrow, '01')}
    <h2 class="intro__title" data-split>${rich(s.introTitle || P.introTitle)}</h2>
    <div class="intro__cols">${(s.intro || []).map((p) => `<p data-reveal>${esc(p)}</p>`).join('')}</div>
  </div>
</section>` : ''}
${(s.caps || []).length ? `<section class="section" id="capacidades" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow(P.capsEyebrow, '02')}<h2 class="shead__title" data-split>${rich(P.capsTitle)}</h2></div><div class="shead__side"><p data-reveal>${esc(capsText)}</p></div></div>
    <ol class="caps">${s.caps.map((c, k) => `<li class="caps__item" data-reveal><span class="caps__num">${pad(k + 1)}</span><span class="caps__txt">${esc(String(c).replace(/\.$/, ''))}</span></li>`).join('')}</ol>
  </div>
</section>` : ''}
${(s.deliverables || []).length ? `<section class="section" data-theme="light">
  <div class="wrap deliver">
    <div>${eyebrow(P.deliverEyebrow, '03')}<h2 class="shead__title" data-split>${rich(P.deliverTitle)}</h2><p class="deliver__note" data-reveal>${esc(P.deliverNote)}</p></div>
    <ul class="deliver__list">${s.deliverables.map((d, k) => `<li class="deliver__card" data-reveal><span class="deliver__num">${pad(k + 1)}</span><h3>${esc(d)}</h3></li>`).join('')}</ul>
  </div>
</section>` : ''}
${(s.steps || []).length ? `<section class="section" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow(P.processEyebrow, '04')}<h2 class="shead__title" data-split>${rich(P.processTitle)}</h2></div><div class="shead__side">${tlink(x, 'metodologia.html', P.processLink)}</div></div>
    <ol class="flow">${s.steps.map((st, k) => `<li class="flow__step" data-reveal><span class="flow__num">${pad(k + 1)}</span><span class="flow__line" aria-hidden="true"></span><h3>${esc(st)}</h3></li>`).join('')}</ol>
  </div>
</section>` : ''}
${s.value && s.value.title ? `<section class="section" data-theme="light">
  <div class="wrap value">
    <figure class="value__media" data-reveal="clip"><div data-parallax="10">${img(r, s.valueImage || s.visual, { alt: `${t('Exploración visual de')} ${s.short}`, sizes: '(max-width:900px) 100vw, 50vw' })}</div></figure>
    <div class="value__copy">
      ${eyebrow(P.valueEyebrow, '05')}
      <h2 class="shead__title" data-split>${rich(s.value.title)}</h2>
      <p data-reveal>${esc(s.value.text)}</p>
      <p class="note" data-reveal>${esc(P.valueNote)}</p>
      ${tlink(x, P.valueHref || 'universo-creativo.html', P.valueLink)}
    </div>
  </div>
</section>` : ''}
${(s.faq || []).length ? `<section class="section" data-theme="dark">
  <div class="wrap faq">
    <div>${eyebrow(P.faqEyebrow, '06')}<h2 class="shead__title" data-split>${rich(P.faqTitle)}</h2></div>
    <div class="faq__list">${s.faq.map((q) => `<details class="faq__item" data-reveal><summary><span>${esc(q.q)}</span>${PLUS}</summary><div class="faq__a"><p>${para(q.a)}</p></div></details>`).join('')}</div>
  </div>
</section>` : ''}
${moreSection(x, s.more)}
${(s.related || []).length ? `<section class="section section--tight" data-theme="dark">
  <div class="wrap">
    ${eyebrow(P.relatedTitle)}
    <div class="related">${s.related.map((slug) => { const k = x.svcIndex(slug); const o = list[k]; return o ? `<a class="related__item" href="${esc(slug)}.html" data-reveal><span class="related__num">${pad(k + 1)}</span><span>${esc(o.title)}</span>${ARROW}</a>` : ''; }).join('')}</div>
  </div>
</section>` : ''}
${list.length > 1 ? `<nav class="nextnav" aria-label="Más servicios" data-theme="dark">
  <a class="nextnav__prev" href="${esc(prev.slug)}.html">${ARROW_L}<span><small>${esc(P.prevLabel)}</small>${esc(prev.short)}</span></a>
  <a class="nextnav__next" href="${esc(next.slug)}.html" data-cursor="Siguiente">
    <span class="nextnav__img">${img(r, next.visual, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>${esc(P.nextLabel)} · ${pad(((i + 1) % list.length) + 1)}</small><span class="nextnav__title">${esc(next.short)}</span></span>${ARROW_R}
  </a>
</nav>` : ''}`;
  const faqLd = (s.faq || []).filter((q) => q && q.q && q.a);
  const ld = [{ '@type': 'Service', name: plain(s.title), serviceType: plain(s.short || s.title), description: plain(s.lead || s.desc || ''), areaServed: { '@type': 'Country', name: 'Ecuador' } }];
  if (faqLd.length) ld.push({ '@type': 'FAQPage', mainEntity: faqLd.map((q) => ({ '@type': 'Question', name: plain(q.q), acceptedAnswer: { '@type': 'Answer', text: plain(q.a) } })) });
  return layout(x, { title: s.seoTitle || s.title, desc: s.seoDescription || s.lead, body, ogImage: s.visual, jsonld: ld });
}

function pageUniverso(x) {
  const P = x.C.pages.universo;
  const PF = x.C.portfolio || {};
  const E = x.C.pages.exploration;
  const cards = [
    ...(x.C.explorations || []).map((e) => ({ href: `exploraciones/${e.slug}.html`, image: e.visual, tag: `${e.tag} · ${E.kicker}`, title: e.title, desc: e.desc, cat: e.categories })),
    ...(PF.extras || []).map((e) => ({ href: e.href, image: e.image, tag: e.tag, title: e.title, desc: e.desc, cat: e.categories })),
  ];
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle)]], title: P.title, lead: P.lead })}
<section class="section section--flush-top" data-theme="dark">
  <div class="wrap">
    ${P.note ? `<p class="note note--wide" data-reveal>${esc(P.note)}</p>` : ''}
    ${P.showFilters !== false ? `<div class="filters" role="group" aria-label="Filtrar exploraciones" data-filters hidden>
      <button type="button" class="chip" data-filter="all" aria-pressed="true">Todo</button>${(PF.filters || []).map((f) => `<button type="button" class="chip" data-filter="${esc(f.key)}" aria-pressed="false">${esc(f.label)}</button>`).join('')}
      <span class="filters__status" role="status" aria-live="polite">${cards.length} exploraciones</span>
    </div>` : ''}
    <div class="masonry" data-filter-grid>
      ${cards.map((c, k) => workCard(x, { ...c, alt: `${t('Visualización conceptual')}: ${c.title}`, big: k === 0 || k === 3 })).join('\n      ')}
    </div>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap">
    <div class="shead"><div>${eyebrow(P.micrositesEyebrow)}<h2 class="shead__title" data-split>${rich(P.micrositesTitle)}</h2></div></div>
    <div class="grid3">${(x.C.microsites || []).map((m, k) => workCard(x, { href: `micrositios/${m.slug}.html`, image: m.visual, alt: '', tag: `${t('Micrositio')} ${pad(k + 1)}`, title: m.title })).join('')}</div>
  </div>
</section>
${moreSection(x, P.more)}
${ctaBand(x)}`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function pageExploration(x, e, i) {
  const P = x.C.pages.exploration;
  const list = x.C.explorations;
  const { r } = x;
  const prev = list[(i - 1 + list.length) % list.length];
  const next = list[(i + 1) % list.length];
  const s = x.svc(e.service);
  const body = `<section class="xhero" data-theme="dark">
  <div class="xhero__media" data-reveal="clip"><div class="xhero__img" data-parallax="14">${img(r, e.visual, { alt: `${t('Visualización conceptual')}: ${e.title}`, eager: true })}</div></div>
  <div class="wrap xhero__copy">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}universo-creativo.html">${esc(plain(x.C.pages.universo.seoTitle))}</a><span>/</span><span aria-current="page">${esc(e.tag)}</span></nav>
    ${eyebrow(`${P.kicker} / ${pad(i + 1)}`)}
    <h1 class="phero__title" data-split="hero">${esc(e.title)}</h1>
  </div>
</section>
<section class="section" data-theme="light">
  <div class="wrap xbody">
    <div>${eyebrow(P.purposeEyebrow)}<h2 class="shead__title" data-split>${rich(e.h2)}</h2></div>
    <div class="xbody__copy">
      <p class="lead" data-reveal>${esc(e.desc)}</p>
      <ul class="xbody__list">${(e.bullets || []).map((b, k) => `<li data-reveal><span>${pad(k + 1)}</span>${esc(b)}</li>`).join('')}</ul>
      ${P.note ? `<p class="note" data-reveal>${esc(P.note)}</p>` : ''}
      ${s ? `${btn(x, `servicios/${s.slug}.html`, P.serviceLabel, 'dark')}\n      ${tlink(x, `servicios/${s.slug}.html`, s.title)}` : ''}
    </div>
  </div>
</section>
${moreSection(x, e.more, 'dark')}
${list.length > 1 ? `<nav class="nextnav" aria-label="Más exploraciones" data-theme="dark">
  <a class="nextnav__prev" href="${esc(prev.slug)}.html">${ARROW_L}<span><small>${esc(P.prevLabel)}</small>${esc(prev.title)}</span></a>
  <a class="nextnav__next" href="${esc(next.slug)}.html" data-cursor="Siguiente">
    <span class="nextnav__img">${img(r, next.visual, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>${esc(P.nextLabel)} · ${pad(((i + 1) % list.length) + 1)}</small><span class="nextnav__title">${esc(next.title)}</span></span>${ARROW_R}
  </a>
</nav>` : ''}`;
  return layout(x, { title: `${e.title} — ${P.kicker}`, desc: e.desc, body, ogImage: e.visual });
}

function pageMicrosite(x, m, i) {
  const P = x.C.pages.microsite;
  const s = x.svc(m.service);
  const { r } = x;
  const body = `<section class="mhero" data-theme="dark">
  <div class="mhero__media"><div class="mhero__img" data-parallax="18">${img(r, m.visual, { alt: '', eager: true })}</div><div class="mhero__shade"></div></div>
  <div class="wrap mhero__copy">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}universo-creativo.html">Universos</a><span>/</span><span aria-current="page">${esc(m.label)}</span></nav>
    ${eyebrow(m.eyebrow, pad(i + 1))}
    <h1 class="mhero__title" data-split="hero">${esc(m.title)}</h1>
    <p class="phero__lead" data-reveal>${esc(m.desc)}</p>
    <div class="phero__actions" data-reveal>${btn(x, `contacto.html?servicio=${m.service}`, P.primaryLabel)}${tlink(x, '#proceso', P.processLink)}</div>
  </div>
  <span class="mhero__giant" aria-hidden="true">${esc(m.label)}</span>
</section>
${marquee([m.label, `Universo ${x.S.siteName}`, s ? s.short : ''], 1)}
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow(P.introEyebrow)}
    <h2 class="intro__title" data-split>${rich(m.h2)}</h2>
    <div class="intro__cols">${(m.intro || []).map((p) => `<p data-reveal>${esc(p)}</p>`).join('')}</div>
  </div>
</section>
${stepsBlock(x, { theme: 'dark', eyebrowTxt: P.processEyebrow, title: P.processTitle, items: m.steps || [], cls: ' steps--micro', id: 'proceso' })}
<section class="section" data-theme="light">
  <div class="wrap value">
    <figure class="value__media" data-reveal="clip"><div data-parallax="10">${img(r, m.space_visual, { alt: P.appsCaption, sizes: '(max-width:900px) 100vw, 50vw' })}</div><figcaption>${esc(P.appsCaption)}</figcaption></figure>
    <div class="value__copy">
      ${eyebrow(P.appsEyebrow)}
      <h2 class="shead__title" data-split>${rich(P.appsTitle)}</h2>
      <h3 class="value__sub">${esc(m.apps_title)}</h3>
      <ul class="checklist">${(m.apps || []).map((a) => `<li data-reveal>${esc(a)}</li>`).join('')}</ul>
      <p class="note" data-reveal>${esc(P.appsNote)}</p>
      ${s ? btn(x, `servicios/${s.slug}.html`, P.serviceLabel, 'dark') : ''}
    </div>
  </div>
</section>
${moreSection(x, m.more, 'dark')}
${ctaBand(x, { title: P.ctaTitle, href: `contacto.html?servicio=${m.service}` })}`;
  return layout(x, { title: m.title, desc: m.desc, body, cls: 'is-micro', ogImage: m.visual });
}

function pageNosotros(x) {
  const P = x.C.pages.nosotros;
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle)]], title: P.title, lead: P.lead, image: P.image, alt: P.imageAlt })}
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow(P.introEyebrow, '01')}
    <h2 class="intro__title" data-split>${rich(P.introTitle)}</h2>
    <div class="intro__cols">${(P.introParagraphs || []).map((p) => `<p data-reveal>${para(p)}</p>`).join('')}</div>
  </div>
</section>
<section class="section" data-theme="dark">
  <div class="wrap">
    <div class="shead"><div>${eyebrow(P.valuesEyebrow, '02')}<h2 class="shead__title" data-split>${rich(P.valuesTitle)}</h2></div></div>
    <div class="values">${(x.C.differentiators || []).map((d, k) => `<div class="values__item" data-reveal data-tilt><span class="values__num">${d.icon ? icon(x.C, d.icon) : pad(k + 1)}</span><h3>${esc(d.title)}</h3><p>${esc(d.text)}</p></div>`).join('')}</div>
  </div>
</section>
${marquee(P.marquee, 1, 'outline')}
<section class="section" data-theme="light">
  <div class="wrap value">
    <figure class="value__media value__media--logo" data-reveal="clip">${img(x.r, P.identityImage, { alt: `Logotipo original de ${x.S.siteName}`, w: 1536, h: 1536 })}</figure>
    <div class="value__copy">
      ${eyebrow(P.identityEyebrow, '03')}
      <h2 class="shead__title" data-split>${rich(P.identityTitle)}</h2>
      ${(P.identityParagraphs || []).map((p) => `<p data-reveal>${para(p)}</p>`).join('')}
    </div>
  </div>
</section>
${moreSection(x, P.more)}
${ctaBand(x)}`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function pageMetodologia(x) {
  const P = x.C.pages.metodologia;
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle)]], title: P.title, lead: P.lead, image: P.image, alt: P.imageAlt })}
${stepsBlock(x, { theme: 'dark', eyebrowTxt: P.stepsEyebrow, title: P.stepsTitle, items: x.C.methodology || [], cls: ' steps--big', kicker: P.stepLabel })}
<section class="section" data-theme="light">
  <div class="wrap intro">
    ${eyebrow(P.validateEyebrow)}
    <h2 class="intro__title" data-split>${rich(P.validateTitle)}</h2>
    <div class="intro__cols">${(P.validateParagraphs || []).map((p) => `<p data-reveal>${para(p)}</p>`).join('')}</div>
  </div>
</section>
${moreSection(x, P.more)}
${ctaBand(x)}`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function pageInsights(x) {
  const P = x.C.pages.insights;
  const [first, ...rest] = x.C.articles || [];
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle)]], title: P.title, lead: P.lead })}
<section class="section section--flush-top" data-theme="dark">
  <div class="wrap">
    ${first ? `<a class="feature" href="insights/${esc(first.slug)}.html" data-cursor="Leer" data-reveal>
      <div class="feature__img"><div data-parallax="10">${img(x.r, first.visual, { alt: '', sizes: '(max-width:900px) 100vw, 60vw' })}</div></div>
      <div class="feature__info"><p class="wcard__tag">${esc(first.tag)} · ${esc(P.featuredLabel)}</p><h2 class="feature__title">${esc(first.title)}</h2><p>${esc(first.intro)}</p><span class="tlink"><span>${esc(P.readLabel)}</span>${ARROW}</span></div>
    </a>` : ''}
    <div class="grid3 grid3--mt">${rest.map((a) => workCard(x, { href: `insights/${a.slug}.html`, image: a.visual, alt: '', tag: a.tag, title: a.title, desc: a.intro })).join('')}</div>
  </div>
</section>
${moreSection(x, P.more)}
${ctaBand(x)}`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function commentsBlock(x, a) {
  const CS = x.S.comments || {};
  if (!CS.enabled || a.comments === false) return '';
  const list = ((x.opts.comments || {})[a.slug] || []);
  const fmt = (ts) => { try { return new Date(ts).toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
  const sent = x.opts.query && x.opts.query.comentario === 'enviado';
  return `<section class="comments" id="comentarios" data-theme="light">
  <div class="wrap prose">
    <h2 class="comments__title">${esc(CS.title)} <span class="comments__count">${list.length}</span></h2>
    ${CS.intro ? `<p class="comments__intro">${esc(CS.intro)}</p>` : ''}
    <ol class="comments__list">${list.length ? list.map((c) => `<li class="comment${c.admin ? ' comment--admin' : ''}${c.parent ? ' comment--reply' : ''}"><div class="comment__head"><span class="comment__avatar" aria-hidden="true">${esc(String(c.name || '?').trim().charAt(0).toUpperCase())}</span><strong>${esc(c.name)}</strong>${c.admin ? `<span class="comment__badge">${esc(x.S.siteName)}</span>` : ''}<time datetime="${new Date(c.created).toISOString()}">${fmt(c.created)}</time></div><p>${esc(c.body).replace(/\n/g, '<br>')}</p></li>`).join('') : `<li class="comments__empty">${esc(CS.emptyText)}</li>`}</ol>
    <form class="form comments__form" method="post" action="/api/comments" data-comment-form data-guard="comments">
      <input type="hidden" name="slug" value="${esc(a.slug)}">
      <div class="hp" aria-hidden="true"><label>Sitio web<input name="website" tabindex="-1" autocomplete="off"></label></div><input type="hidden" name="_g" value="">
      <div class="comments__row">
        <div class="field"><input id="c-name" name="name" required maxlength="80" placeholder=" " autocomplete="name"><label for="c-name">Nombre *</label></div>
        <div class="field"><input id="c-email" name="email" type="email" maxlength="160" placeholder=" " autocomplete="email"><label for="c-email">Correo (no se publica)</label></div>
      </div>
      <div class="field"><textarea id="c-body" name="body" required maxlength="2000" rows="4" placeholder=" "></textarea><label for="c-body">Comentario *</label></div>
${turnstileBox(x)}
      <div class="form__actions"><button class="btn btn--dark" type="submit" data-magnetic><span class="btn__label"><span data-text="${esc(CS.buttonLabel)}">${esc(CS.buttonLabel)}</span></span><span class="btn__icon">${ARROW}</span></button></div>
      <p class="form__feedback${sent ? ' is-success' : ''}" role="status" aria-live="polite">${sent ? 'Gracias. Tu comentario se publicará después de la revisión.' : ''}</p>
    </form>
  </div>
</section>`;
}

function pageArticle(x, a, i) {
  const P = x.C.pages.article;
  const list = x.C.articles;
  const s = x.svc(a.service);
  const k = x.svcIndex(a.service);
  const next = list[(i + 1) % list.length];
  const { r } = x;
  const body = `<article class="article">
<header class="ahero" data-theme="dark">
  <div class="wrap ahero__inner">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}insights.html">${esc(plain(x.C.pages.insights.seoTitle))}</a><span>/</span><span aria-current="page">${esc(a.tag)}</span></nav>
    ${eyebrow(a.tag)}
    <h1 class="ahero__title" data-split="hero">${esc(a.title)}</h1>
    <p class="phero__lead" data-reveal>${esc(a.intro)}</p>
  </div>
  <figure class="ahero__media wrap" data-reveal="clip"><div data-parallax="10">${img(r, a.visual, { alt: plain(a.imageAlt || a.title), eager: true, sizes: '(max-width:1440px) 92vw, 1320px' })}</div></figure>
</header>
<div class="section" data-theme="light">
  <div class="wrap prose">
    ${(a.body || []).map((b) => `${b.title ? `<h2 data-reveal>${esc(b.title)}</h2>` : ''}${String(b.text || '').split(/\n{2,}/).map((p) => `<p data-reveal>${paraL(x, p)}</p>`).join('')}`).join('\n    ')}
    ${(a.more || []).filter((b) => b && (b.title || b.text)).map((b) => `${b.title ? `<h2 data-reveal>${esc(b.title)}</h2>` : ''}${String(b.text || '').split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p data-reveal>${paraL(x, p)}</p>`).join('')}`).join('\n    ')}
    ${s ? `<aside class="prose__aside" data-reveal><p class="eyebrow"><span>${esc(P.relatedLabel)}</span></p><a href="${r}servicios/${esc(s.slug)}.html" class="related__item"><span class="related__num">${pad(k + 1)}</span><span>${esc(s.title)}</span>${ARROW}</a></aside>` : ''}
  </div>
</div>
</article>
${commentsBlock(x, a)}
<nav class="nextnav" aria-label="Más artículos" data-theme="dark">
  <a class="nextnav__prev" href="${r}insights.html">${ARROW_L}<span><small>${esc(P.backLabel)}</small>${esc(P.allLabel)}</span></a>
  ${list.length > 1 ? `<a class="nextnav__next" href="${esc(next.slug)}.html" data-cursor="Leer">
    <span class="nextnav__img">${img(r, next.visual, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>${esc(P.nextLabel)}</small><span class="nextnav__title">${esc(next.title)}</span></span>${ARROW_R}
  </a>` : ''}
</nav>`;
  const artImg = x.opts.siteUrl ? absUrl(x.opts.siteUrl.replace(/\/$/, ''), a.visual) : '';
  return layout(x, { title: a.seoTitle || a.title, desc: a.seoDescription || a.intro, body, ogImage: a.visual, ogType: 'article', jsonld: [{ '@type': 'Article', headline: plain(a.title).slice(0, 110), description: plain(a.intro || ''), inLanguage: 'es-EC', ...(artImg ? { image: artImg } : {}), ...(a.date ? { datePublished: a.date } : {}), articleSection: plain(a.tag || '') }] });
}

function pageContacto(x) {
  const P = x.C.pages.contacto;
  const F = x.S.contactForm || {};
  const S = x.S;
  const sent = x.opts.query && x.opts.query.enviado === '1';
  const options = (x.C.services || []).map((s) => `<option value="${esc(s.slug)}">${esc(s.title)}</option>`).join('');
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle)]], title: P.title, lead: P.lead })}
<section class="section section--flush-top" data-theme="dark">
  <div class="wrap contact">
    <div class="contact__info">
      ${eyebrow(P.infoEyebrow)}
      <h2 class="shead__title" data-split>${rich(P.infoTitle)}</h2>
      <p data-reveal>${esc(P.infoText)}</p>
      <div class="contact__channels">
        <a class="channel" href="mailto:${esc(S.email)}" data-reveal><span class="channel__k">Correo</span><span class="channel__v">${esc(S.email)}</span>${ARROW}</a>
        <a class="channel" href="${esc(x.wa())}" target="_blank" rel="noopener noreferrer" data-reveal><span class="channel__k">WhatsApp</span><span class="channel__v">${esc(S.phoneDisplay)}</span>${ARROW}</a>
      </div>
      ${P.note ? `<p class="note" data-reveal>${esc(P.note)}</p>` : ''}
    </div>
    ${projectForm(x, { sent })}
  </div>
</section>
${moreSection(x, P.more)}`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function pagePrivacidad(x) {
  const P = x.C.pages.privacidad;
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, 'Privacidad']], title: P.title, lead: P.lead })}
<section class="section section--flush-top" data-theme="light">
  <div class="wrap prose">
    ${P.status ? `<p class="note note--wide">${para(P.status)}</p>` : ''}
    ${(P.blocks || []).map((b) => `<h2>${esc(b.title)}</h2>${String(b.text || '').split(/\n{2,}/).map((p) => `<p>${para(p)}</p>`).join('')}`).join('\n    ')}
  </div>
</section>`;
  return layout(x, { title: P.seoTitle, desc: P.seoDescription, body });
}

function pageNotFound(x) {
  const P = x.C.pages.notFound;
  const body = `<section class="nf" data-theme="dark">
  <div class="nf__eye" aria-hidden="true"><svg viewBox="0 0 120 64"><path d="M4 32C22 8 44 4 60 4s38 4 56 28C98 56 76 60 60 60S22 56 4 32Z"/><circle cx="60" cy="32" r="17" data-eye-iris/></svg></div>
  <div class="wrap nf__copy">
    <p class="nf__code">${esc(P.code)}</p>
    <h1 class="phero__title" data-split="hero">${rich(P.title)}</h1>
    <p class="phero__lead">${esc(P.text)}</p>
    <div class="phero__actions">${btn(x, '/index.html', P.primaryLabel)}${tlink(x, '/servicios.html', P.secondaryLabel)}</div>
  </div>
</section>`;
  return layout(x, { title: 'Página no encontrada', desc: plain(P.text), body, noindex: true });
}

function pageCustom(x, p) {
  const body = `${p.hideHero ? '' : pageHero(x, { kicker: p.kicker, crumbs: [[null, p.title]], title: p.heroTitle || p.title, lead: p.lead, image: p.image, alt: p.imageAlt || '' })}
${renderSections(x, p.sections)}`;
  return layout(x, { title: p.seoTitle || p.title, desc: p.seoDescription || p.lead || '', body, noindex: p.noindex, typo: p.typo });
}

/* RADAR DE NOTICIAS */
const NEWS_TYPES = [['', 'Todos los formatos'], ['article', 'Artículos'], ['video', 'Videos'], ['discussion', 'Comunidad'], ['course', 'Cursos'], ['tutorial', 'Tutoriales'], ['launch', 'Lanzamientos'], ['social', 'Redes sociales']];
const NEWS_NETS = [['', 'Todas las fuentes'], ['video', 'Solo videos'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['reddit', 'Reddit'], ['hackernews', 'Hacker News'], ['web', 'Sitios web y blogs']];
const NET_LABEL = { yt: 'YouTube', tt: 'TikTok', ig: 'Instagram', vm: 'Vimeo' };
const NEWS_LEVELS = [['', 'Cualquier nivel'], ['beginner', 'Principiante'], ['intermediate', 'Intermedio'], ['advanced', 'Avanzado']];
const TYPE_ICON = { video: '▶', course: '🎓', tutorial: '✎', launch: '✦', social: '◎', discussion: '💬', article: '' };
const TYPE_ONE = { article: 'Artículo', video: 'Video', discussion: 'Comunidad', course: 'Curso', tutorial: 'Tutorial', launch: 'Lanzamiento', social: 'Redes' };
const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5-12-7.5Z"/></svg>';
const CHEV = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d === 'prev' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg>`;
/* Carril horizontal con flechas (categorías, tendencias, franjas destacadas) */
const rail = (inner, { label = '', cls = '', track = '' } = {}) => `<div class="nw-rail ${cls}" data-rail>
  <button type="button" class="nw-rail__btn nw-rail__btn--prev" data-rail-prev aria-label="Ver anteriores${label ? `: ${esc(label)}` : ''}" disabled>${CHEV('prev')}</button>
  <div class="nw-rail__track ${track}" data-rail-track${label ? ` role="group" aria-label="${esc(label)}"` : ''}>${inner}</div>
  <button type="button" class="nw-rail__btn nw-rail__btn--next" data-rail-next aria-label="Ver más${label ? `: ${esc(label)}` : ''}">${CHEV('next')}</button>
</div>`;
function ago(ts) {
  const s = Math.max(0, (Date.now() - Number(ts)) / 1000);
  if (s < 3600) return `hace ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  if (s < 86400 * 30) return `hace ${Math.round(s / 86400)} d`;
  return new Date(Number(ts)).toLocaleDateString('es-EC', { day: 'numeric', month: 'short' });
}
function newsCard(C, it, { big = false } = {}) {
  const cats = ((C.news || {}).categories || []);
  const keys = String(it.categories || '').split(' ').filter(Boolean);
  const first = cats.find((c) => c.key === keys[0]) || {};
  const typeLabel = TYPE_ONE[it.type] || '';
  const levelLabel = it.level ? (NEWS_LEVELS.find(([k]) => k === it.level) || [, ''])[1] : '';
  const embed = /^(yt|tt|ig|vm):[\w-]{3,40}$/.test(it.embed || '') ? it.embed : '';
  const pv = embed.slice(0, 2);
  const vertical = pv === 'tt' || pv === 'ig';
  const initial = esc(String(it.sourceName || '?').trim().charAt(0).toUpperCase());
  const pic = `${it.image ? `<img src="/noticias/img/${esc(it.id)}" alt="" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('is-empty');this.remove()">` : ''}<span class="nw__ph" aria-hidden="true"><b>${embed ? esc(NET_LABEL[pv]) : initial}</b><small>${esc(first.label || '')}</small></span>`;
  const badge = it.type && it.type !== 'article' ? `<span class="nw__type">${TYPE_ICON[it.type] || ''} ${esc(embed ? NET_LABEL[pv] : typeLabel)}</span>` : '';
  /* Los videos se reproducen aquí mismo (YouTube, TikTok, Instagram o Vimeo); el resto abre la fuente */
  const mediaBlock = embed
    ? `<button type="button" class="nw__media nw__media--play${it.image ? '' : ' is-empty'}${vertical ? ' is-vertical' : ''}" data-news-play="${esc(embed)}" data-id="${esc(it.id)}" data-title="${esc(it.title)}" data-href="/noticias/ir/${esc(it.id)}" aria-label="Reproducir: ${esc(it.title)}">${pic}${badge}<span class="nw__playbtn" aria-hidden="true">${PLAY_SVG}</span></button>`
    : '';
  const tagDefs = (C.news || {}).trends || [];
  const tagList = String(it.tags || '').split(' ').filter(Boolean).slice(0, 3).map((k) => tagDefs.find((t) => t.key === k)).filter(Boolean);
  const talk = it.discuss ? `<a class="nw__talk" href="${esc(it.discuss)}" target="_blank" rel="noopener nofollow">💬 ${it.comments ? `${Number(it.comments)} comentario${Number(it.comments) === 1 ? '' : 's'} · ` : ''}Ver la discusión ↗</a>` : '';
  return `<article class="nw${big ? ' nw--big' : ''}${it.status === 'pinned' ? ' nw--pinned' : ''}${embed ? ' nw--video' : ''}" style="--c:${cssColor(first.color, '#00e5e3')}">
  ${mediaBlock}<a class="nw__link" href="/noticias/ir/${esc(it.id)}" target="_blank" rel="noopener" data-cursor="Abrir">
    ${embed ? '' : `<div class="nw__media${it.image ? '' : ' is-empty'}">${pic}
      ${badge}
      <span class="nw__go">Abrir en ${esc(it.sourceName || 'la fuente')} ↗</span>
    </div>`}
    <div class="nw__body">
      <div class="nw__cats">${keys.slice(0, 3).map((k) => { const c = cats.find((x) => x.key === k); return c ? `<span style="--c:${cssColor(c.color, '#00e5e3')}">${esc(c.label)}</span>` : ''; }).join('')}${it.free ? '<span class="nw__free">Gratis</span>' : ''}</div>
      <h3 class="nw__title">${esc(it.title)}</h3>
      ${it.summary ? `<p class="nw__sum">${esc(it.summary)}</p>` : ''}
      ${tagList.length ? `<p class="nw__tags">${tagList.map((t) => `<span>#${esc(t.label)}</span>`).join('')}</p>` : ''}
      <p class="nw__meta"><span class="nw__src"><i aria-hidden="true">${esc(String(it.sourceName || '?').trim().charAt(0).toUpperCase())}</i>${esc(it.sourceName || '')}</span><span>${it.lang === 'en' ? 'EN' : 'ES'}</span>${levelLabel ? `<span>${esc(levelLabel)}</span>` : ''}<time datetime="${new Date(Number(it.published)).toISOString()}">${ago(it.published)}</time></p>
    </div>
  </a>${talk}
</article>`;
}
export function newsCards(C, items = []) { return items.map((it) => newsCard(C, it)).join('\n'); }

function pageNoticias(x) {
  const C = x.C;
  const P = (C.pages || {}).noticias || {};
  const N = C.news || {};
  const data = x.opts.news || null;
  const f = (data && data.filters) || x.opts.query || {};
  const counts = (data && data.counts) || { total: 0, cats: {}, langs: {} };
  const qs = (patch) => { const o = { q: f.q || '', cat: f.cat || '', tag: f.tag || '', lang: f.lang || '', type: f.type || '', level: f.level || '', net: f.net || '', sort: f.sort || '', ...patch }; const s = Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'); return `noticias.html${s ? `?${s}` : ''}`; };
  const sources = (N.sources || []).filter((s) => s.enabled !== false).length;
  const updated = counts.updated ? ago(counts.updated) : '';
  const chips = [`<a class="nw-chip${!f.cat ? ' is-active' : ''}" href="${qs({ cat: '' })}" data-news-cat="">${esc(P.allLabel || 'Todo')}<small>${counts.total || ''}</small></a>`, ...(N.categories || []).map((c) => `<a class="nw-chip${f.cat === c.key ? ' is-active' : ''}" href="${qs({ cat: c.key })}" data-news-cat="${esc(c.key)}" style="--c:${cssColor(c.color, '#00e5e3')}"><i></i>${esc(c.label)}<small>${(counts.cats || {})[c.key] || ''}</small></a>`)].join('');
  const sel = (name, opts, val) => `<select class="nw-select" name="${name}" data-news-filter="${name}" aria-label="${({ type: 'Formato', level: 'Nivel', net: 'Fuente' })[name] || 'Orden'}">${opts.map(([k, l]) => `<option value="${esc(k)}"${String(val || '') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  /* Temas de tendencia: carril con los que más crecen + selector con todos, agrupados */
  const trendDefs = N.trends || [];
  const tagCounts = (data && data.tagCounts) || {};
  const hot = (data && data.trends) || [];
  const trendChips = hot.map((t) => `<a class="nw-chip nw-chip--trend${f.tag === t.key ? ' is-active' : ''}${t.hot ? ' is-hot' : ''}" href="${qs({ tag: f.tag === t.key ? '' : t.key })}" data-news-tag="${esc(t.key)}">${t.hot ? '<span aria-hidden="true">🔥</span>' : '<span aria-hidden="true">#</span>'}${esc(t.label)}<small>${t.count}</small></a>`).join('');
  const groups = [...new Set(trendDefs.map((t) => t.group || 'Otros'))];
  const tagSelect = trendDefs.length ? `<select class="nw-select" name="tag" data-news-filter="tag" aria-label="Tema"><option value="">Todos los temas</option>${groups.map((g) => `<optgroup label="${esc(g)}">${trendDefs.filter((t) => (t.group || 'Otros') === g).map((t) => `<option value="${esc(t.key)}"${f.tag === t.key ? ' selected' : ''}>${esc(t.label)}${tagCounts[t.key] ? ` (${tagCounts[t.key]})` : ''}</option>`).join('')}</optgroup>`).join('')}</select>` : '';
  const items = data ? data.items : [];
  const top = data ? data.top || [] : [];
  const talk = data ? data.talk || [] : [];
  const videos = data ? data.videos || [] : [];
  const strip = (title, lead, list, cls) => (list.length ? `<div class="nw-best ${cls}"><h2 class="nw-h">${esc(title)}</h2>${lead ? `<p class="nw-lead">${esc(lead)}</p>` : ''}${rail(list.map((it) => newsCard(C, it, { big: true })).join(''), { label: title, cls: 'nw-rail--cards', track: 'nw-best__row' })}</div>` : '');
  const body = `<section class="nw-hero" data-theme="dark">
  <div class="wrap">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${x.r}index.html">Inicio</a><span>/</span><span aria-current="page">${esc(plain(P.seoTitle || 'Noticias'))}</span></nav>
    ${eyebrow(P.kicker)}
    <h1 class="phero__title" data-split="hero">${rich(P.title)}</h1>
    ${P.lead ? `<p class="phero__lead" data-reveal>${esc(P.lead)}</p>` : ''}
    <form class="nw-search" action="noticias.html" method="get" role="search" data-news-form data-reveal>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
      <input type="search" name="q" value="${esc(f.q || '')}" placeholder="${esc(P.searchPlaceholder || 'Buscar…')}" aria-label="Buscar en el radar" autocomplete="off">
      ${f.cat ? `<input type="hidden" name="cat" value="${esc(f.cat)}">` : ''}
      <button type="submit">Buscar</button>
    </form>
    <p class="nw-stats" data-reveal><span><strong>${counts.total || 0}</strong> publicaciones</span><span><strong>${sources}</strong> fuentes</span>${updated ? `<span>actualizado ${esc(updated)}</span>` : ''}<span>ES · EN</span></p>
  </div>
</section>
<section class="nw-page" data-theme="light" data-news data-api="${x.opts.api === false ? '0' : '1'}">
  <div class="nw-bar">
    <div class="wrap">
      ${rail(chips, { label: 'Categorías', track: 'nw-chips' })}
      ${trendChips ? `<div class="nw-trends"><span class="nw-trends__label">${esc(P.trendsLabel || 'Tendencias')}</span>${rail(trendChips, { label: P.trendsLabel || 'Tendencias', cls: 'nw-rail--trends', track: 'nw-chips' })}</div>` : ''}
      <div class="nw-filters">
        <div class="nw-seg" role="group" aria-label="Idioma">${[['', 'ES + EN'], ['es', 'Español'], ['en', 'English']].map(([k, l]) => `<a href="${qs({ lang: k })}" data-news-lang="${k}" class="${(f.lang || '') === k ? 'is-active' : ''}">${l}</a>`).join('')}</div>
        ${tagSelect}${sel('type', NEWS_TYPES, f.type)}${sel('net', NEWS_NETS, f.net)}${sel('level', NEWS_LEVELS, f.level)}${sel('sort', [['', 'Más recientes'], ['relevantes', 'Más relevantes']], f.sort)}
        <span class="nw-count" role="status" aria-live="polite" data-news-count>${data ? `${data.total} resultados` : ''}</span>
      </div>
    </div>
  </div>
  <div class="wrap">
    ${strip(P.bestTitle || 'Lo mejor de hoy', '', top, 'nw-best--top')}
    ${strip(P.talkTitle || 'Se comenta: nuevas herramientas IA', P.talkLead || '', talk, 'nw-best--talk')}
    ${strip(P.videosTitle || 'Videos para ver aquí', P.videosLead || '', videos, 'nw-best--videos')}
    <div class="nw-grid" data-news-grid>${items.length ? newsCards(C, items) : ''}</div>
    <p class="nw-empty" data-news-empty${items.length ? ' hidden' : ''}>${esc(data || x.opts.api === false ? P.emptyText : 'Cargando el radar…')}</p>
    <div class="nw-more"><a class="btn btn--dark" href="${qs({ page: (Number(f.page) || 1) + 1 })}" data-news-more data-page="${Number(f.page) || 1}"${data && data.pages > (Number(f.page) || 1) ? '' : ' hidden'}><span class="btn__label"><span data-text="${esc(P.moreLabel || 'Cargar más')}">${esc(P.moreLabel || 'Cargar más')}</span></span><span class="btn__icon">${ARROW_D}</span></a></div>
    ${P.note ? `<p class="note nw-note">${esc(P.note)}</p>` : ''}
  </div>
  <dialog class="nw-player" data-news-player aria-label="Reproductor de video">
    <div class="nw-player__box">
      <div class="nw-player__head"><p class="nw-player__title" data-player-title></p><a class="nw-player__src" data-player-src href="#" target="_blank" rel="noopener">Abrir en la fuente ↗</a><button type="button" class="nw-player__close" data-player-close aria-label="Cerrar">✕</button></div>
      <div class="nw-player__frame" data-player-frame></div>
      <p class="nw-player__note" data-player-note hidden>El video se carga desde la plataforma original. <button type="button" class="nw-player__ok" data-player-consent>Aceptar contenido externo y reproducir</button></p>
    </div>
  </dialog>
</section>`;
  return layout(x, { title: P.seoTitle || 'Noticias', desc: P.seoDescription || P.lead, body, cls: 'is-news' });
}

/* COTIZADOR DE SITIOS WEB: asistente por pasos (estimación en vivo en el navegador; precio oficial calculado en el Worker) */
function pageCotizador(x) {
  const C = x.C;
  const Q = C.quote || {};
  const P = (C.pages || {}).cotizador || {};
  const S = x.S;
  const steps = qSteps(Q);
  const total = steps.length + 1;
  const stepTxt = (n) => esc(String(P.stepLabel || 'Paso {n} de {total}').replace('{n}', n).replace('{total}', total));
  const startsHidden = (q) => !!(q.showIfQuestion && String(q.showIfValues || '').split(/[\s,]+/).some((v) => v && !v.startsWith('!')));
  const question = (q, si) => {
    const multi = q.type === 'multi';
    const id = `qz-${esc(q.key)}`;
    return `<div class="qz-q" data-q="${esc(q.key)}" data-type="${multi ? 'multi' : 'single'}" data-required="${q.required === false ? '0' : '1'}"${q.showIfQuestion ? ` data-showif-q="${esc(q.showIfQuestion)}" data-showif-v="${esc(q.showIfValues || '')}"` : ''}${startsHidden(q) ? ' hidden' : ''}>
        <p class="qz-q__label" id="${id}">${esc(q.label)}${q.required === false ? ' <small>(opcional)</small>' : ''}</p>
        ${q.help ? `<p class="qz-q__help">${esc(q.help)}</p>` : ''}
        <div class="qz-opts" role="${multi ? 'group' : 'radiogroup'}" aria-labelledby="${id}">
          ${qOptions(q).map((o) => `<label class="qz-opt${o.desc ? ' qz-opt--desc' : ''}"><input type="${multi ? 'checkbox' : 'radio'}" name="${esc(q.key)}" value="${esc(o.key)}"><span class="qz-opt__box"><span class="qz-opt__tick" aria-hidden="true"></span><span class="qz-opt__text"><strong>${esc(o.label)}</strong>${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span>${Q.showOptionPrices ? `<em class="qz-opt__price">${esc(optionHint(Q, o))}</em>` : ''}</span></label>`).join('')}
        </div>
      </div>`;
  };
  /* La configuración (sin datos internos) viaja al navegador para calcular en vivo */
  /* Sin estimación en pantalla, los precios no viajan al navegador: solo llegan por correo */
  const hidePrices = Q.showLive === false && Q.showResultPrice === false;
  const pubSteps = hidePrices ? steps.map((st) => ({ ...st, questions: (st.questions || []).map((q) => ({ ...q, options: (q.options || []).map((o) => ({ key: o.key, label: o.label, desc: o.desc, enabled: o.enabled })) })) })) : steps;
  const pub = { ...Q, notify: undefined, email: undefined, steps: pubSteps, minTotal: hidePrices ? undefined : Q.minTotal };
  const texts = { stepLabel: P.stepLabel, requiredText: P.requiredText, successTitle: P.successTitle, successSent: P.successSent, successNoMail: P.successNoMail, printLabel: P.printLabel, restartLabel: P.restartLabel, sideEmpty: P.sideEmpty, talkLabel: P.talkLabel, summaryTitle: P.summaryTitle, nextTitle: P.nextTitle, nextSteps: P.nextSteps };
  const body = `${pageHero(x, { kicker: P.kicker, crumbs: [[null, plain(P.seoTitle || 'Cotizador')]], title: P.title, lead: P.lead, actions: (P.badges || []).length ? `<ul class="qz-badges">${P.badges.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : '' })}
<section class="section section--flush-top qz-page" data-theme="light">
  <div class="wrap qz" data-quote data-api="${x.opts.api === false ? '0' : '1'}" data-brand="${esc(S.siteName || '')}" data-contact="${esc([S.email, S.phoneDisplay, x.opts.siteUrl].filter(Boolean).join(' · '))}" data-logo="${esc(imgSrc(x.r, (S.logo || {}).isotipo || (S.logo || {}).main || ''))}" data-wa="${esc(String(S.whatsapp || '').replace(/\D/g, ''))}">
    <script type="application/json" data-quote-config>${JSON.stringify({ cfg: pub, texts }).replace(/</g, '\\u003c')}</script>
    <div class="qz__main">
      <ol class="qz-steps" data-quote-steps>
        ${[...steps.map((s) => s.title), P.contactTitle || 'Recibe tu cotización'].map((t, i) => `<li${i === 0 ? ' class="is-current" aria-current="step"' : ''}><button type="button" data-goto="${i}"${i ? ' disabled' : ''}><span class="qz-steps__n">${i + 1}</span><span class="qz-steps__t">${esc(t)}</span></button></li>`).join('')}
      </ol>
      <form class="qz-form" data-quote-form data-guard="quote" novalidate>
        <div class="hp" aria-hidden="true"><label>Sitio web<input name="website" tabindex="-1" autocomplete="off"></label></div><input type="hidden" name="_g" value="">
        ${steps.map((st, si) => `<fieldset class="qz-step" data-step="${si}"${si ? ' hidden' : ''}>
          <legend class="qz-step__title">${esc(st.title)}</legend>
          <p class="qz-step__meta">${stepTxt(si + 1)}${st.subtitle ? ` · ${esc(st.subtitle)}` : ''}</p>
          ${qQuestions(st).map((q) => question(q, si)).join('')}
        </fieldset>`).join('')}
        <fieldset class="qz-step qz-step--contact" data-step="${steps.length}" hidden>
          <legend class="qz-step__title">${esc(P.contactTitle || 'Recibe tu cotización')}</legend>
          <p class="qz-step__meta">${stepTxt(total)}${P.contactSubtitle ? ` · ${esc(P.contactSubtitle)}` : ''}</p>
          ${P.contactLead ? `<p class="qz-step__lead">${esc(P.contactLead)}</p>` : ''}
          <div class="qz-fields">
            <div class="field"><input id="qz-name" name="name" type="text" autocomplete="name" required placeholder=" " maxlength="120"><label for="qz-name">Nombre *</label></div>
            <div class="field"><input id="qz-email" name="email" type="email" autocomplete="email" required placeholder=" " maxlength="160"><label for="qz-email">Correo electrónico *</label></div>
            <div class="field"><input id="qz-phone" name="phone" type="tel" autocomplete="tel" placeholder=" " maxlength="40"><label for="qz-phone">Teléfono / WhatsApp</label></div>
            <div class="field"><input id="qz-company" name="company" type="text" autocomplete="organization" placeholder=" " maxlength="120"><label for="qz-company">Empresa</label></div>
            <div class="field qz-fields__wide"><textarea id="qz-msg" name="message" rows="3" placeholder=" " maxlength="2000"></textarea><label for="qz-msg">¿Algo más que debamos saber? (opcional)</label></div>
          </div>
          <label class="check"><input type="checkbox" name="consent" required><span>${esc(P.consentText || 'Acepto la política de privacidad.')} <a href="${x.r}privacidad.html">Ver política</a> *</span></label>
        </fieldset>
        ${turnstileBox(x)}
        <div class="qz-nav">
          <button type="button" class="btn btn--ghost qz-nav__prev" data-quote-prev hidden aria-label="${esc(P.prevLabel || 'Paso anterior')}"><span class="qz-nav__back" aria-hidden="true">${ARROW_L}</span><span class="btn__label"><span data-text="${esc(P.prevLabel || 'Paso anterior')}">${esc(P.prevLabel || 'Paso anterior')}</span></span></button>
          <p class="qz-nav__error" role="alert" data-quote-error></p>
          <button type="button" class="btn btn--dark qz-nav__next" data-quote-next><span class="btn__label"><span data-text="${esc(P.nextLabel || 'Siguiente paso')}">${esc(P.nextLabel || 'Siguiente paso')}</span></span><span class="btn__icon">${ARROW_R}</span></button>
          <button type="submit" class="btn qz-nav__submit" data-quote-submit hidden><span class="btn__label"><span data-text="${esc(P.submitLabel || 'Ver mi cotización')}">${esc(P.submitLabel || 'Ver mi cotización')}</span></span><span class="btn__icon">${ARROW_R}</span></button>
        </div>
      </form>
      <div class="qz-result" data-quote-result hidden tabindex="-1"></div>
      <noscript><p class="note">${esc(P.noscript || '')} <a href="${x.r}contacto.html">Contacto</a></p></noscript>
    </div>
    <aside class="qz-side" aria-label="${esc(P.sideTitle || 'Tu estimación')}">
      ${Q.showLive === false && (P.howSteps || []).length ? `<div class="qz-card qz-card--how"><p class="qz-card__k">${esc(P.howTitle || 'Cómo funciona')}</p><ol class="qz-how">${P.howSteps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>` : ''}
      <div class="qz-card" data-quote-summary${Q.showLive === false ? ' hidden' : ''}>
        <p class="qz-card__k">${esc(P.sideTitle || 'Tu estimación')}</p>
        <p class="qz-card__price is-empty" data-quote-price aria-live="polite">${esc(P.sideEmpty || '')}</p>
        <p class="qz-card__sub" data-quote-sub></p>
        <ul class="qz-card__lines" data-quote-lines></ul>
        ${P.sideNote ? `<p class="qz-card__note">${esc(P.sideNote)}</p>` : ''}
      </div>
      ${(P.includes || []).length ? `<div class="qz-card qz-card--soft"><p class="qz-card__k">${esc(P.includesTitle || 'Qué incluye')}</p><ul class="qz-card__check">${P.includes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
      ${P.talkTitle ? `<div class="qz-card qz-card--talk"><p class="qz-card__k">${esc(P.talkTitle)}</p>${P.talkText ? `<p>${esc(P.talkText)}</p>` : ''}<a class="qz-card__link" href="${esc(x.wa('Hola, quiero cotizar un sitio web.'))}" target="_blank" rel="noopener noreferrer">${esc(P.talkLabel || 'WhatsApp')} ${ARROW}</a></div>` : ''}
    </aside>
    <div class="qz-bar" data-quote-bar${Q.showLive === false ? ' hidden' : ''}><span>${esc(P.sideTitle || 'Tu estimación')}</span><strong data-quote-bar-price>—</strong></div>
  </div>
</section>
${moreSection(x, P.more)}`;
  return layout(x, { title: P.seoTitle || 'Cotizador', desc: P.seoDescription || P.lead, body, cls: 'is-quote', modules: ['quote-ui.js'] });
}

/* PORTAFOLIO */
const publishedProjects = (C, opts = {}) => (C.projects || []).filter((p) => p && p.slug && (opts.preview || p.published !== false));
const catLabel = (C, key) => ((((C.pages || {}).portafolio || {}).categories || []).find((c) => c.key === key) || {}).label || key;
const cats = (C, p) => String(p.categories || '').split(/\s+/).filter(Boolean);

/* Video: archivo propio (mp4/webm) o YouTube/Vimeo (con consentimiento) */
export function videoKind(src) {
  src = String(src || '');
  if (/youtu\.?be/.test(src)) return 'youtube';
  if (/vimeo\.com/.test(src)) return 'vimeo';
  if (/\.(mp4|webm|mov)(\?|$)/i.test(src) || /^\/media\/[\w.-]+$/.test(src)) return 'file';
  return '';
}
function embedUrl(src) {
  src = String(src || '');
  let m = src.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0`;
  m = src.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}?autoplay=1&dnt=1`;
  return '';
}
function videoEl(x, src, { poster = '', cls = '', autoplay = true, controls = false } = {}) {
  const kind = videoKind(src);
  if (kind === 'file') return `<video class="${cls}" src="${esc(imgSrc(x.r, src))}"${poster ? ` poster="${esc(imgSrc(x.r, poster))}"` : ''} muted loop playsinline preload="metadata"${autoplay ? ' data-autoplay' : ''}${controls ? ' controls' : ''}></video>`;
  if (kind) {
    const url = embedUrl(src);
    return `<div class="embed ${cls}" data-embed="${esc(url)}">${poster ? img(x.r, poster, { alt: '', cls: 'embed__poster' }) : ''}<button type="button" class="embed__play" data-embed-play><span class="embed__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5-12-7.5Z"/></svg></span><span class="embed__label">Reproducir video</span><small class="embed__note">Se cargará desde ${kind === 'youtube' ? 'YouTube' : 'Vimeo'}. Requiere aceptar contenido externo.</small></button></div>`;
  }
  return '';
}
const media = (x, src, opts = {}) => (videoKind(src) === 'file' ? videoEl(x, src, opts) : img(x.r, src, opts));

/* Mockups con efectos: dispositivos, caja 3D, tarjeta 360°, capas y antes/después */
function mockup(x, b) {
  const style = b.style || 'laptop';
  const fx = b.effect || '';
  const bg = cssColor(b.bg, '');
  const screen = b.video && videoKind(b.video) === 'file' ? videoEl(x, b.video, { poster: b.image, cls: 'mock__media' }) : img(x.r, b.image, { alt: b.alt || b.caption || '', cls: 'mock__media', sizes: '(max-width:900px) 90vw, 900px' });
  const face = (v, side) => `<div class="mock__face mock__face--${side}">${v ? img(x.r, v, { alt: '', sizes: '400px' }) : ''}</div>`;
  let inner = '';
  if (style === 'laptop') inner = `<div class="mock__device mock__device--laptop" data-mock-target><div class="mock__lid"><div class="mock__screen">${screen}</div></div><div class="mock__base"></div></div>`;
  else if (style === 'phone') inner = `<div class="mock__device mock__device--phone" data-mock-target><div class="mock__screen">${screen}</div><span class="mock__notch"></span></div>`;
  else if (style === 'tablet') inner = `<div class="mock__device mock__device--tablet" data-mock-target><div class="mock__screen">${screen}</div></div>`;
  else if (style === 'box') inner = `<div class="mock__box" data-rotate${fx === 'spin' ? ' data-spin' : ''} data-mock-target>${face(b.image, 'front')}${face(b.image2 || b.image, 'back')}${face(b.left || b.image2 || b.image, 'left')}${face(b.right || b.image2 || b.image, 'right')}${face(b.top || b.image, 'top')}${face(b.bottom || b.top || b.image, 'bottom')}</div>`;
  else if (style === 'card360') inner = `<div class="mock__card" data-rotate data-axis="y"${fx === 'spin' ? ' data-spin' : ''} data-mock-target>${face(b.image, 'front')}${face(b.image2 || b.image, 'back')}</div>`;
  else if (style === 'layers') inner = `<div class="mock__layers" data-mock-target>${[b.image, b.image2, b.image3].filter(Boolean).map((v, k) => `<div class="mock__layer" data-depth="${(k + 1) * 14}">${img(x.r, v, { alt: '', sizes: '(max-width:900px) 80vw, 700px' })}</div>`).join('')}</div>`;
  else if (style === 'compare') inner = `<div class="mock__compare" data-compare style="--pos:50%"><div class="mock__compare-a">${img(x.r, b.image, { alt: 'Antes', sizes: '(max-width:900px) 100vw, 1100px' })}</div><div class="mock__compare-b">${img(x.r, b.image2 || b.image, { alt: 'Después', sizes: '(max-width:900px) 100vw, 1100px' })}</div><span class="mock__compare-handle" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 6-6 6 6 6M15 6l6 6-6 6"/></svg></span><input class="mock__compare-input" type="range" min="0" max="100" value="50" aria-label="Comparar antes y después"></div>`;
  return `<figure class="mock mock--${esc(style)}${fx ? ` mock--fx-${esc(fx)}` : ''}" data-mock="${esc(fx)}"${bg ? ` style="--mock-bg:${bg}"` : ''}>
  <div class="mock__stage">${inner}</div>
  ${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}
</figure>`;
}

const BLOCKS = {
  image: (x, b) => `<figure class="pj-figure pj-figure--${esc(b.size || 'wide')}" data-reveal="clip"><div class="pj-figure__img"${b.size === 'full' ? ' data-parallax="10"' : ''}>${img(x.r, b.image, { alt: b.alt || b.caption || '', sizes: '100vw' })}</div>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`,
  gallery: (x, b) => `<div class="wrap"><div class="gallery" style="--cols:${num(b.columns, 3, 2, 4)}">${(b.images || []).filter((g) => g.image).map((g) => `<figure class="gallery__item" data-reveal><div class="gallery__img">${media(x, g.image, { alt: g.caption || '', sizes: '(max-width:900px) 100vw, 33vw' })}</div>${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div></div>`,
  video: (x, b) => `<figure class="pj-figure pj-figure--${esc(b.size || 'wide')} pj-video" data-reveal>${videoEl(x, b.src, { poster: b.poster, cls: 'pj-video__el', autoplay: b.autoplay !== false, controls: b.autoplay === false })}${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`,
  mockup: (x, b) => `<div class="wrap">${mockup(x, b)}</div>`,
  text: (x, b) => `<div class="wrap pj-text"><h2 class="shead__title" data-split>${rich(b.title)}</h2><div class="pj-text__body">${String(b.text || '').split(/\n{2,}/).map((p) => `<p data-reveal>${para(p)}</p>`).join('')}</div></div>`,
  quote: (x, b) => `<div class="wrap"><blockquote class="quote"><p class="statement" data-scrub-words>${esc(b.text)}</p>${b.author ? `<footer class="quote__by" data-reveal><strong>${esc(b.author)}</strong></footer>` : ''}</blockquote></div>`,
  stats: (x, b) => `<div class="wrap"><div class="stats">${(b.items || []).filter((it) => it.value).map((it) => `<div class="stats__item" data-reveal><span class="stats__value">${esc(it.value)}</span><span class="stats__label">${esc(it.label)}</span></div>`).join('')}</div></div>`,
};

function projectCard(x, p, i, { big = false } = {}) {
  const C = x.C;
  const hoverVideo = videoKind(p.coverVideo) === 'file' ? `<video class="pfc__video" src="${esc(imgSrc(x.r, p.coverVideo))}" muted loop playsinline preload="none" data-hover-play></video>` : '';
  return `<article class="pfc${big ? ' pfc--big' : ''}" data-category="${esc(p.categories || '')}" data-media="${esc(imgSrc(x.r, p.cover))}" data-reveal${p.accent ? ` style="--pfc-accent:${cssColor(p.accent, 'var(--mint)')}"` : ''}>
  <a href="${x.r}portafolio/${esc(p.slug)}.html" data-cursor="Ver caso">
    <div class="pfc__media"><div class="pfc__img">${img(x.r, p.cover, { alt: `${p.title} — ${p.subtitle || ''}`, sizes: big ? '(max-width:900px) 100vw, 66vw' : '(max-width:900px) 100vw, 33vw' })}</div>${hoverVideo}<span class="pfc__num">${pad(i + 1)}</span></div>
    <div class="pfc__info">
      <span class="pfc__idx">${pad(i + 1)}</span>
      <h3 class="pfc__title">${esc(p.title)}</h3>
      <span class="pfc__client">${esc(p.client)}</span>
      <span class="pfc__cats">${cats(C, p).map((k) => `<span>${esc(catLabel(C, k))}</span>`).join('')}</span>
      <span class="pfc__year">${esc(p.year)}</span>
      <span class="pfc__go">${ARROW}</span>
      ${p.subtitle ? `<p class="pfc__sub">${esc(p.subtitle)}</p>` : ''}
    </div>
  </a>
</article>`;
}

function pagePortafolio(x) {
  const C = x.C;
  const P = (C.pages || {}).portafolio || {};
  const list = publishedProjects(C, x.opts).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  const used = new Set(list.flatMap((p) => cats(C, p)));
  const filters = (P.categories || []).filter((c) => used.has(c.key));
  const view = P.defaultView === 'list' ? 'list' : 'grid';
  const body = `<section class="pf-hero" data-theme="dark">
  <div class="wrap pf-hero__inner">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${x.r}index.html">Inicio</a><span>/</span><span aria-current="page">${esc(plain(P.seoTitle || 'Portafolio'))}</span></nav>
    ${eyebrow(P.kicker)}
    <h1 class="phero__title" data-split="hero">${rich(P.title)}</h1>
    <div class="pf-hero__foot">
      ${P.lead ? `<p class="phero__lead" data-reveal>${esc(P.lead)}</p>` : ''}
      <p class="pf-hero__count" data-reveal><strong>${pad(list.length)}</strong><span>${esc(P.countLabel || 'proyectos')}</span></p>
    </div>
  </div>
  ${P.giant ? `<span class="pf-hero__giant" aria-hidden="true">${esc(P.giant)}</span>` : ''}
</section>
${marquee(P.marquee, 1, 'outline')}
<section class="section section--flush-top pf" data-theme="dark">
  <div class="wrap">
    <div class="pf-bar">
      ${P.showFilters !== false && filters.length ? `<div class="filters" role="group" aria-label="Filtrar proyectos" data-filters data-unit="${esc(P.countLabel || 'proyectos')}" hidden><button type="button" class="chip" data-filter="all" aria-pressed="true">${esc(P.allLabel || 'Todos')}</button>${filters.map((f) => `<button type="button" class="chip" data-filter="${esc(f.key)}" aria-pressed="false">${esc(f.label)}</button>`).join('')}<span class="filters__status" role="status" aria-live="polite">${list.length} ${esc(P.countLabel || 'proyectos')}</span></div>` : '<div></div>'}
      <div class="pf-views" role="group" aria-label="Vista" data-pf-views hidden><button type="button" data-view="grid" aria-pressed="${view === 'grid'}">${esc(P.gridLabel || 'Cuadrícula')}</button><button type="button" data-view="list" aria-pressed="${view === 'list'}">${esc(P.listLabel || 'Lista')}</button></div>
    </div>
    ${list.length ? `<div class="pf-grid" data-view="${view}" data-filter-grid data-hover-media>${list.map((p, k) => projectCard(x, p, k, { big: k === 0 && p.featured })).join('\n')}</div>
    <div class="hover-media" aria-hidden="true"><div class="hover-media__inner"><img alt="" width="640" height="427"></div></div>` : `<div class="pf-empty"><p>${esc(P.emptyText)}</p></div>`}
    ${P.note ? `<p class="note pf-note" data-reveal>${esc(P.note)}</p>` : ''}
  </div>
</section>
${moreSection(x, P.more)}
${ctaBand(x)}`;
  return layout(x, { title: P.seoTitle || 'Portafolio', desc: P.seoDescription || P.lead, body, cls: 'is-portfolio' });
}

function pageProject(x, p, i) {
  const C = x.C;
  const P = (C.pages || {}).project || {};
  const list = publishedProjects(C, x.opts);
  const next = list[(i + 1) % list.length];
  const { r } = x;
  const services = (p.services || []).map((s) => x.svc(s)).filter(Boolean);
  const heroMedia = videoKind(p.coverVideo) === 'file' ? videoEl(x, p.coverVideo, { poster: p.cover, cls: 'pj-hero__video' }) : img(r, p.cover, { alt: '', eager: true });
  const body = `<section class="pj-hero" data-theme="dark">
  <div class="pj-hero__media"><div class="pj-hero__img" data-parallax="14">${heroMedia}</div><div class="pj-hero__shade"></div></div>
  <div class="wrap pj-hero__copy">
    <nav class="crumbs" aria-label="Ruta de navegación"><a href="${r}index.html">Inicio</a><span>/</span><a href="${r}portafolio.html">${esc(plain(((C.pages || {}).portafolio || {}).seoTitle || 'Portafolio'))}</a><span>/</span><span aria-current="page">${esc(p.title)}</span></nav>
    ${eyebrow(cats(C, p).map((k) => catLabel(C, k)).join(' · '), `${pad(i + 1)} / ${pad(list.length)}`)}
    <h1 class="pj-hero__title" data-split="hero">${esc(p.title)}</h1>
    ${p.subtitle ? `<p class="phero__lead" data-reveal>${esc(p.subtitle)}</p>` : ''}
  </div>
</section>
<section class="section pj-meta" data-theme="dark">
  <div class="wrap">
    <dl class="pj-meta__grid">
      ${p.client ? `<div data-reveal><dt>${esc(P.clientLabel)}</dt><dd>${esc(p.client)}</dd></div>` : ''}
      ${p.year ? `<div data-reveal><dt>${esc(P.yearLabel)}</dt><dd>${esc(p.year)}${p.location ? ` · ${esc(p.location)}` : ''}</dd></div>` : ''}
      ${services.length ? `<div data-reveal><dt>${esc(P.servicesLabel)}</dt><dd>${services.map((s) => `<a href="${r}servicios/${esc(s.slug)}.html">${esc(s.short)}</a>`).join('<br>')}</dd></div>` : ''}
      ${cats(C, p).length ? `<div data-reveal><dt>${esc(P.categoryLabel)}</dt><dd>${cats(C, p).map((k) => esc(catLabel(C, k))).join(', ')}</dd></div>` : ''}
    </dl>
    ${p.summary ? `<p class="pj-meta__summary" data-scrub-words>${esc(p.summary)}</p>` : ''}
    ${p.link ? `<div data-reveal>${btn(x, p.link, P.liveLabel || 'Ver proyecto')}</div>` : ''}
  </div>
</section>
${p.challenge || p.solution ? `<section class="section" data-theme="light">
  <div class="wrap pj-cs">
    ${p.challenge ? `<div><h2 class="shead__title" data-split>${rich(P.challengeTitle)}</h2><p class="lead" data-reveal>${para(p.challenge)}</p></div>` : ''}
    ${p.solution ? `<div><h2 class="shead__title" data-split>${rich(P.solutionTitle)}</h2><p class="lead" data-reveal>${para(p.solution)}</p></div>` : ''}
  </div>
</section>` : ''}
<div class="pj-blocks" data-theme="dark">
${(p.blocks || []).filter((b) => b && BLOCKS[b.type]).map((b) => `<section class="pj-block pj-block--${esc(b.type)}">${BLOCKS[b.type](x, b)}</section>`).join('\n')}
</div>
${moreSection(x, p.more)}
${(p.results || []).length ? `<section class="section section--tight" data-theme="dark"><div class="wrap">${eyebrow(P.resultsTitle)}<div class="stats">${p.results.filter((it) => it.value).map((it) => `<div class="stats__item" data-reveal><span class="stats__value">${esc(it.value)}</span><span class="stats__label">${esc(it.label)}</span></div>`).join('')}</div></div></section>` : ''}
${(p.credits || []).length ? `<section class="section section--tight" data-theme="dark"><div class="wrap pj-credits">${eyebrow(P.creditsTitle)}<dl>${p.credits.filter((c) => c.role || c.name).map((c) => `<div data-reveal><dt>${esc(c.role)}</dt><dd>${esc(c.name)}</dd></div>`).join('')}</dl></div></section>` : ''}
${ctaBand(x, { title: P.ctaTitle })}
${list.length > 1 ? `<nav class="nextnav" aria-label="Más proyectos" data-theme="dark">
  <a class="nextnav__prev" href="${r}portafolio.html">${ARROW_L}<span><small>${esc(P.backLabel)}</small>${esc(plain(((C.pages || {}).portafolio || {}).seoTitle || 'Portafolio'))}</span></a>
  <a class="nextnav__next" href="${esc(next.slug)}.html" data-cursor="Siguiente">
    <span class="nextnav__img">${img(r, next.cover, { alt: '', sizes: '100vw' })}</span>
    <span class="nextnav__label"><small>${esc(P.nextLabel)} · ${pad(((i + 1) % list.length) + 1)}</small><span class="nextnav__title">${esc(next.title)}</span></span>${ARROW_R}
  </a>
</nav>` : ''}`;
  return layout(x, { title: p.seoTitle || `${p.title}${p.subtitle ? ` — ${p.subtitle}` : ''}`, desc: p.seoDescription || p.summary, body, ogImage: p.cover, accent: p.accent, cls: 'is-project' });
}

function projectsSection(x, s, i) {
  const list = publishedProjects(x.C, x.opts);
  const featured = [...list.filter((p) => p.featured), ...list.filter((p) => !p.featured)].slice(0, num(s.count, 3, 1, 12));
  if (!featured.length) return '';
  return `<section class="section"${s.id ? ` id="${esc(s.id)}"` : ''} data-theme="${s.theme || 'dark'}"${sec(x, i)}>
  <div class="wrap">
    <div class="shead">
      <div>${eyebrow(s.eyebrow, s.num)}<h2 class="shead__title" data-split>${rich(s.title)}</h2></div>
      <div class="shead__side">${s.text ? `<p data-reveal>${esc(s.text)}</p>` : ''}${tlink(x, s.linkHref, s.linkLabel)}</div>
    </div>
    <div class="pf-grid pf-grid--home" data-view="grid">${featured.map((p, k) => projectCard(x, p, k, { big: k === 0 && featured.length > 2 })).join('\n')}</div>
  </div>
</section>`;
}

/* Google Analytics 4: ID de medición válido (G-XXXXXXXXXX) y etiquetas activadas en Ajustes → Google Analytics */
export function gaIdOf(S) {
  const A = (S && S.analytics) || {};
  const id = String(A.gaId || '').trim().toUpperCase();
  return A.enabled && /^G-[A-Z0-9]{4,15}$/.test(id) ? id : '';
}
/* Todas las etiquetas de Google: GA4, contenedor de Tag Manager y etiquetas extra (AW-, GT-, DC-, G-) */
export function googleTagsOf(S) {
  const A = (S && S.analytics) || {};
  if (!A.enabled) return { ga: '', gtm: '', extra: [] };
  const ga = gaIdOf(S);
  const gtm = String(A.gtmId || '').trim().toUpperCase();
  const extra = [...new Set(String(A.tagIds || '').toUpperCase().split(/[\s,;]+/).filter((x) => /^(G|AW|GT|DC)-[A-Z0-9-]{4,20}$/.test(x) && x !== ga))].slice(0, 6);
  return { ga, gtm: /^GTM-[A-Z0-9]{4,12}$/.test(gtm) ? gtm : '', extra };
}

/* Barra de cookies: consentimiento para estadísticas y contenido externo */
function cookieBar(x) {
  const K = x.S.cookies;
  if (!K || K.enabled === false || x.opts.preview) return '';
  const row = (key, title, text, locked) => `<label class="ck-row"><span class="ck-row__txt"><strong>${esc(title)}</strong><small>${esc(text)}</small></span><span class="ck-switch"><input type="checkbox" data-consent="${key}"${locked ? ' checked disabled' : ''}><i></i></span></label>`;
  return `<div class="cookies cookies--${K.style === 'bar' ? 'bar' : 'card'}" data-cookies role="dialog" aria-live="polite" aria-labelledby="ck-title" hidden>
  <div class="cookies__inner">
    <p class="cookies__title" id="ck-title">${esc(K.title)}</p>
    <p class="cookies__text">${esc(K.text)} ${K.policyHref ? `<a href="${link(x.r, K.policyHref)}">${esc(K.policyLabel)}</a>` : ''}</p>
    <div class="cookies__prefs" data-cookie-prefs hidden>
      ${row('necessary', K.necessaryTitle, K.necessaryText, true)}
      ${row('analytics', K.analyticsTitle, (({ ga, gtm, extra }) => ga || gtm || extra.length)(googleTagsOf(x.S)) && K.analyticsTextGa ? K.analyticsTextGa : K.analyticsText)}
      ${row('media', K.mediaTitle, K.mediaText)}
    </div>
    <div class="cookies__actions">
      <button type="button" class="ck-btn ck-btn--ghost" data-cookie-reject>${esc(K.rejectLabel)}</button>
      <button type="button" class="ck-btn ck-btn--ghost" data-cookie-toggle>${esc(K.settingsLabel)}</button>
      <button type="button" class="ck-btn ck-btn--primary" data-cookie-save hidden>${esc(K.saveLabel)}</button>
      <button type="button" class="ck-btn ck-btn--primary" data-cookie-accept>${esc(K.acceptLabel)}</button>
    </div>
  </div>
</div>
`;
}


/* ---------- API pública ---------- */
const FIXED = {
  'noticias.html': pageNoticias,
  'cotizador.html': pageCotizador,
  'portafolio.html': pagePortafolio,
  'index.html': pageHome, 'servicios.html': pageServicios, 'universo-creativo.html': pageUniverso, 'nosotros.html': pageNosotros,
  'metodologia.html': pageMetodologia, 'insights.html': pageInsights, 'contacto.html': pageContacto, 'privacidad.html': pagePrivacidad, '404.html': pageNotFound,
};
export const RESERVED = Object.keys(FIXED).map((p) => p.replace('.html', '')).concat(['servicios', 'exploraciones', 'micrositios', 'insights', 'portafolio', 'noticias', 'cotizador', 'admin', 'api', 'media', 'assets', 'en']);

/* Normaliza "/servicios/x", "/servicios/x/", "/" → "servicios/x.html", "index.html" */
export function normalizePath(pathname) {
  let p = decodeURIComponent(String(pathname || '/')).replace(/^\/+/, '');
  if (p === '' || p.endsWith('/')) p = p ? `${p.replace(/\/$/, '')}.html` : 'index.html';
  if (!/\.[a-z0-9]+$/i.test(p)) p += '.html';
  return p;
}

/* Devuelve el HTML de una ruta o null si no existe. opts: {preview, siteUrl, comments, query, base} */
export function renderRoute(pathname, C, opts = {}) {
  const { lang, page } = splitLang(normalizePath(pathname));
  if (lang === 'es') return renderPage(page, C, opts);
  if (!i18nOn(C) && !opts.preview) return null;
  const prev = [LANG, DICT];
  LANG = lang;
  DICT = dictFor(C, lang);
  try {
    const out = renderPage(page, translateContent(C, lang), opts);
    return out && localizeHtml(out, DICT);
  } finally { [LANG, DICT] = prev; }
}
function renderPage(page, C, opts) {
  const m = page.match(/^(servicios|exploraciones|micrositios|insights|portafolio)\/([\w-]+)\.html$/);
  if (page === 'noticias.html' && !newsOn(C) && !opts.preview) return null;
  if (page === 'cotizador.html' && !quoteOn(C) && !opts.preview) return null;
  if (FIXED[page]) return FIXED[page](makeCtx(C, page, opts));
  if (m) {
    const [, col, slug] = m;
    const map = { servicios: ['services', pageService], exploraciones: ['explorations', pageExploration], micrositios: ['microsites', pageMicrosite], insights: ['articles', pageArticle], portafolio: ['projects', pageProject] };
    const [key, fn] = map[col];
    const list = key === 'projects' ? publishedProjects(C, opts) : C[key] || [];
    const i = list.findIndex((it) => it.slug === slug);
    if (i < 0) return null;
    return fn(makeCtx(C, page, opts), list[i], i);
  }
  const custom = (C.customPages || []).find((p) => `${p.slug}.html` === page && p.published !== false);
  if (custom) return pageCustom(makeCtx(C, page, opts), custom);
  return null;
}

/* Todas las direcciones públicas: español y, si está activo, inglés (/en/…) */
export function listAllRoutes(C) {
  const es = listRoutes(C);
  return i18nOn(C) ? es.concat(es.map((p) => `en/${p}`)) : es;
}
export function listRoutes(C) {
  return [
    ...Object.keys(FIXED).filter((p) => (p !== 'noticias.html' || newsOn(C)) && (p !== 'cotizador.html' || quoteOn(C))),
    ...(C.services || []).map((s) => `servicios/${s.slug}.html`),
    ...(C.explorations || []).map((e) => `exploraciones/${e.slug}.html`),
    ...(C.microsites || []).map((m) => `micrositios/${m.slug}.html`),
    ...(C.articles || []).map((a) => `insights/${a.slug}.html`),
    ...publishedProjects(C).map((p) => `portafolio/${p.slug}.html`),
    ...(C.customPages || []).filter((p) => p.published !== false).map((p) => `${p.slug}.html`),
  ];
}
