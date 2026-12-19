/* Elemente CMS — SEO al estilo Yoast SEO Premium:
   frase clave y relacionadas, vista previa de Google (escritorio/móvil) y redes sociales,
   análisis SEO y de legibilidad con semáforo, enlazado interno sugerido, autollenado con IA
   (Workers AI) y gestor de redirecciones. */
import { h, put, icon, clear, state, can, api, toast, modal, changed, debounce, go, plain, confirmDialog } from './core.js';
import { mediaPicker, thumbUrl } from './fields.js';
import { renderRoute, listRoutes, normalizePath } from '../render.js';
import { isPhp } from './static-build.js';
import { extractHtml, heuristicSuggest, phraseIn, extractDom, analyzeSeo, analyzeReadability, ratingOf, linkSuggestions, fillVars, titleWidth, fold, stem, SCHEMA_TYPES, TITLE_VARS } from '../seo.js';

/* Sugerencias SEO: en Cloudflare las calcula el Worker; en hosting PHP la página se genera aquí
   y el servidor solo consulta la IA (si está activada). */
async function seoSuggest(route, focus) {
  if (!isPhp()) return api('/api/admin/seo/suggest', { method: 'POST', body: { route, focus, content: D() } });
  const C = D();
  const page = normalizePath(`/${String(route || 'index.html').replace(/^\//, '')}`);
  const html = renderRoute(page, C, { siteUrl: state.siteUrl, preview: true, api: false });
  if (!html) throw new Error('No se encontró la página.');
  const data = extractHtml(html);
  const S = C.settings || {};
  const sep = ((S.seo || {}).separator) || '|';
  const pageTitle = page === 'index.html' ? (data.title || '').replace(`${S.siteName} — `, '') : (data.title || '').split(` ${sep} `)[0];
  const auto = heuristicSuggest({ data, pageTitle, siteName: S.siteName || 'Elemente', sep, focus: String(focus || '').trim() });
  const res = await api('/api/admin/seo/suggest', { method: 'POST', body: { page, focus, sep, auto, site: { siteName: S.siteName, slogan: S.slogan, description: S.description, location: S.location }, data: { title: data.title, desc: data.desc, h1: data.h1, headings: (data.headings || []).slice(0, 30), text: String(data.text || '').slice(0, 4000) } } });
  const sg = res.suggestion;
  if (res.source === 'ai' && sg && !phraseIn(sg.focus, sg.desc) && phraseIn(sg.focus, auto.desc)) sg.descAlt = auto.desc;
  return res;
}


const D = () => state.draft;
const seoRoot = () => { const C = D(); if (!C.seo || typeof C.seo !== 'object') C.seo = {}; if (!C.seo.pages || typeof C.seo.pages !== 'object') C.seo.pages = {}; if (!Array.isArray(C.seo.redirects)) C.seo.redirects = []; return C.seo; };
const metaOf = (route, create) => { const P = seoRoot().pages; if (!P[route] && create) P[route] = {}; return P[route] || {}; };
const G = () => (D().settings || {}).seo || {};
const enc = (r) => encodeURIComponent(r);
const dot = (st, title) => h(`span.seo-dot.seo-dot--${st || 'none'}`, { title: title || '' });
const tabs = (cur) => h('div.tabs', [['paginas', 'Páginas y análisis'], ['redirecciones', 'Redirecciones']].map(([k, l]) => h(`a.tab${k === cur ? '.is-active' : ''}`, { href: `#/seo/${k}` }, l)).concat(h('a.tab', { href: '#/ajustes/seo' }, 'Ajustes globales')));

/* Renderiza una página del borrador y extrae su contenido legible */
function readPage(route, C = D()) {
  const html = renderRoute(route, C, { preview: true, api: false, siteUrl: location.origin });
  if (!html) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const title = (doc.querySelector('title') || {}).textContent || '';
  const desc = (doc.querySelector('meta[name="description"]') || { getAttribute: () => '' }).getAttribute('content') || '';
  return { data: extractDom(doc), title, desc };
}
/* Título y descripción automáticos (sin la personalización SEO de la página) */
function autoOf(route) {
  const C = D();
  const pages = { ...seoRoot().pages };
  delete pages[route];
  const r = readPage(route, { ...C, seo: { ...C.seo, pages } });
  if (!r) return { title: '', desc: '', pageTitle: '' };
  const S = C.settings || {};
  const sep = G().separator || '|';
  const pageTitle = route === 'index.html' ? r.title.replace(`${S.siteName} — `, '') : r.title.split(` ${sep} `)[0];
  return { title: r.title, desc: r.desc, pageTitle, data: r.data };
}
function labelOf(route, title) {
  if (route === 'index.html') return 'Inicio (portada)';
  const sep = G().separator || '|';
  return plain(String(title || route).split(` ${sep} `)[0]);
}
const groupOf = (route) => (route.startsWith('servicios/') ? 'Servicios' : route.startsWith('portafolio/') ? 'Portafolio' : route.startsWith('insights/') ? 'Artículos' : route.startsWith('exploraciones/') || route.startsWith('micrositios/') ? 'Universo creativo' : 'Páginas principales');
function evaluate(route, info) {
  const M = metaOf(route);
  const S = D().settings || {};
  const sep = G().separator || '|';
  const title = M.title ? fillVars(M.title, { titulo: info.pageTitle, sitio: S.siteName, sep, sufijo: G().titleSuffix, frase: M.focus }) : info.title;
  const desc = M.desc || info.desc;
  const others = Object.entries(seoRoot().pages).filter(([k, v]) => k !== route && v && v.focus).map(([, v]) => v.focus);
  const seo = analyzeSeo({ focus: M.focus || '', related: M.related || [], title, desc, slug: route, data: info.data, others, isHome: route === 'index.html' });
  const read = analyzeReadability(info.data);
  return { title, desc, seo, read, seoR: ratingOf(seo), readR: ratingOf(read) };
}

export function viewSeo(main, { tab = 'paginas', route } = {}) {
  if (!can('content')) { put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Tu rol no incluye la edición de contenido.'))); return undefined; }
  if (tab === 'editar' && route) return editor(main, route);
  put(main, h('header.vhead', h('div', h('h1', 'SEO'), h('p.muted', 'Optimiza cada página para Google: frase clave, título, descripción, redes sociales y análisis de legibilidad.')),
    h('div.vhead__actions', h('a.btn', { href: '/sitemap.xml', target: '_blank', rel: 'noopener' }, icon('external'), 'sitemap.xml'), h('a.btn', { href: '/robots.txt', target: '_blank', rel: 'noopener' }, icon('external'), 'robots.txt'))), tabs(tab));
  if (tab === 'redirecciones') return redirects(main);
  return overview(main);
}

/* ---------- resumen de todas las páginas ---------- */
function overview(main) {
  const box = h('div');
  put(main, box);
  const routes = listRoutes(D()).filter((r) => r !== '404.html');
  const rows = [];
  let stop = false;
  const stats = h('div.quote-stats');
  const filter = h('select.input.input--sm', { style: { width: 'auto' }, onchange: () => paint() }, [['all', 'Todas las páginas'], ['nofocus', 'Sin frase clave'], ['bad', 'SEO por mejorar'], ['noindex', 'No indexadas']].map(([v, l]) => h('option', { value: v }, l)));
  const bulk = h('button.btn.btn--primary', { type: 'button', onclick: () => bulkFill() }, icon('sparkles'), 'Autocompletar con IA las páginas sin frase clave');
  const table = h('div.card');
  put(box, h('div.alert', icon('sparkles'), h('div', h('strong', 'Cómo usarlo'), h('p', 'Abre una página, escribe la frase clave (la búsqueda con la que quieres aparecer) y sigue el semáforo hasta ponerlo en verde. El botón «Autocompletar con IA» propone frase clave, título, descripción y textos para redes; tú decides qué aplicar.'))), stats, h('div.row', { style: { marginBottom: '14px' } }, filter, h('span', { style: { flex: '1' } }), bulk), table);
  function compute() {
    rows.length = 0;
    for (const route of routes) {
      const info = autoOf(route);
      if (!info.data) continue;
      rows.push({ route, label: labelOf(route, info.title), group: groupOf(route), ...evaluate(route, info), M: metaOf(route) });
    }
  }
  function paint() {
    const f = filter.value;
    const list = rows.filter((r) => f === 'all' || (f === 'nofocus' && !r.M.focus) || (f === 'bad' && r.seoR.status !== 'good') || (f === 'noindex' && r.M.noindex));
    const n = (st) => rows.filter((r) => r.seoR.status === st).length;
    clear(stats).append(
      h('div.card', h('span.muted.small', 'Páginas'), h('strong', String(rows.length))),
      h('div.card', h('span.muted.small', h('span', dot('good')), ' SEO bueno'), h('strong', String(n('good')))),
      h('div.card', h('span.muted.small', h('span', dot('ok')), ' Mejorable'), h('strong', String(n('ok')))),
      h('div.card', h('span.muted.small', h('span', dot('bad')), ' Necesita trabajo'), h('strong', String(n('bad')))),
      h('div.card', h('span.muted.small', 'Sin frase clave'), h('strong', String(rows.filter((r) => !r.M.focus).length))));
    const groups = [...new Set(list.map((r) => r.group))];
    clear(table).append(list.length ? h('div.table-wrap', h('table.table.seo-table',
      h('thead', h('tr', h('th', 'Página'), h('th', 'Frase clave'), h('th', 'SEO'), h('th', 'Legibilidad'), h('th', 'Google'), h('th', ''))),
      h('tbody', groups.flatMap((g) => [h('tr.seo-table__group', h('td', { colspan: '6' }, g)), ...list.filter((r) => r.group === g).map((r) => h('tr', { onclick: () => go(`/seo/editar/${enc(r.route)}`), style: { cursor: 'pointer' } },
        h('td', h('strong', r.label), h('br'), h('small.muted', `/${r.route === 'index.html' ? '' : r.route}`)),
        h('td', r.M.focus ? h('span.seo-kw', r.M.focus) : h('span.muted.small', '— sin definir —'), r.M.cornerstone ? h('span.badge', { title: 'Contenido esencial' }, '★') : null),
        h('td', h('span.seo-score', dot(r.seoR.status), r.seoR.label)),
        h('td', h('span.seo-score', dot(r.readR.status), r.readR.label)),
        h('td', r.M.noindex || G().indexing === false ? h('span.seo-tag.seo-tag--off', 'noindex') : h('span.seo-tag', 'index')),
        h('td', h('a.btn.btn--sm', { href: `#/seo/editar/${enc(r.route)}`, onclick: (e) => e.stopPropagation() }, 'Optimizar'))))])))) : h('p.muted', 'No hay páginas con este filtro.'));
  }
  async function bulkFill() {
    const todo = rows.filter((r) => !r.M.focus);
    if (!todo.length) return toast('Todas las páginas ya tienen frase clave.');
    if (!(await confirmDialog('Autocompletar con IA', `Se pedirán sugerencias para ${todo.length} página${todo.length > 1 ? 's' : ''} sin frase clave. Solo se rellenan los campos vacíos (no se sobrescribe lo que ya escribiste). Revisa el resultado antes de publicar.`, { okLabel: 'Autocompletar' }))) return;
    bulk.disabled = true; stop = false;
    let done = 0; let ai = 0;
    for (const r of todo) {
      if (stop) break;
      bulk.textContent = `Analizando ${done + 1}/${todo.length}: ${r.label}…`;
      try {
        const res = await seoSuggest(r.route, '');
        if (res.suggestion) { applySuggestion(r.route, res.suggestion, { onlyEmpty: true }); if (res.source === 'ai') ai++; }
      } catch (e) { toast(`${r.label}: ${e.message}`, 'warn'); }
      done++;
    }
    changed();
    bulk.disabled = false; clear(bulk).append(icon('sparkles'), 'Autocompletar con IA las páginas sin frase clave');
    toast(`${done} páginas completadas${ai ? ` (${ai} con IA)` : ' con sugerencias automáticas'}. Revisa y publica.`);
    compute(); paint();
  }
  compute(); paint();
  return () => { stop = true; };
}

function applySuggestion(route, s, { onlyEmpty = false, keys } = {}) {
  const M = metaOf(route, true);
  const map = { focus: 'focus', related: 'related', title: 'title', desc: 'desc', ogTitle: 'ogTitle', ogDesc: 'ogDesc' };
  for (const [k, f] of Object.entries(map)) {
    if (keys && !keys.includes(k)) continue;
    const v = s[k];
    if (v == null || (Array.isArray(v) ? !v.length : !String(v).trim())) continue;
    if (onlyEmpty && (Array.isArray(M[f]) ? M[f].length : M[f])) continue;
    M[f] = Array.isArray(v) ? v.slice() : v;
  }
  if (s.tips && s.tips.length) M.aiTips = s.tips.slice(0, 6);
}

/* ---------- editor de una página ---------- */
function editor(main, route) {
  const info = autoOf(route);
  if (!info.data) { put(main, h('div.empty.empty--big', icon('search'), h('h2', 'Página no encontrada'), h('a.btn', { href: '#/seo/paginas' }, 'Volver'))); return undefined; }
  const M = metaOf(route, true);
  const S = D().settings || {};
  const sep = G().separator || '|';
  const label = labelOf(route, info.title);
  const host = location.host;
  const url = `${location.origin}/${route === 'index.html' ? '' : route}`;
  const set = (k, v) => { if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete M[k]; else M[k] = v; changed(); refresh(); };

  /* --- vista previa de Google --- */
  let mode = 'desk';
  const gPrev = h('div.serp');
  const modeBtns = h('div.tabs.tabs--sm', [['desk', 'Escritorio'], ['mobile', 'Móvil']].map(([k, l]) => h(`button.tab${k === mode ? '.is-active' : ''}`, { type: 'button', onclick: (e) => { mode = k; modeBtns.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t === e.currentTarget)); refresh(); } }, l)));
  /* resalta en negrita las palabras de la frase clave, como hace Google */
  const bold = (txt) => {
    const fw = new Set(fold(M.focus || '').split(/\s+/).filter((w) => w.length > 2).map(stem));
    return String(txt).split(/(\s+)/).map((tok) => (fw.size && fw.has(stem(fold(tok).replace(/[^a-z0-9ñ]/g, ''))) ? h('b', tok) : tok));
  };
  const crumbs = route === 'index.html' ? '' : ` › ${route.replace(/\.html$/, '').split('/').join(' › ')}`;

  /* --- campos --- */
  const focus = h('input.input', { value: M.focus || '', placeholder: 'Ej.: diseño de páginas web en Ecuador', oninput: debounce(() => set('focus', focus.value.trim()), 250) });
  const relWrap = h('div.seo-rel');
  const paintRel = () => {
    clear(relWrap);
    (M.related || []).forEach((r, k) => relWrap.append(h('span.seo-chip', r, h('button', { type: 'button', 'aria-label': `Quitar ${r}`, onclick: () => { const a = (M.related || []).slice(); a.splice(k, 1); set('related', a); paintRel(); } }, '×'))));
    const inp = h('input.input.input--sm', { placeholder: 'Añadir frase relacionada y Enter', onkeydown: (e) => { if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); set('related', [...(M.related || []), inp.value.trim()].slice(0, 6)); paintRel(); relWrap.querySelector('input').focus(); } } });
    relWrap.append(inp);
  };
  paintRel();
  const titleIn = h('input.input', { value: M.title || '', placeholder: info.title, oninput: debounce(() => set('title', titleIn.value), 200) });
  const varBtns = h('div.row.seo-vars', TITLE_VARS.map(([v, l]) => h('button.chip', { type: 'button', title: l, onclick: () => { titleIn.value = `${titleIn.value || (M.title ? '' : '%%titulo%% %%sep%% %%sufijo%%')}${titleIn.value ? ' ' : ''}${titleIn.value ? v : ''}`.trim(); set('title', titleIn.value); } }, v)));
  const titleBar = h('div.seo-bar', h('i'));
  const descIn = h('textarea.input', { rows: 3, placeholder: info.desc, oninput: debounce(() => set('desc', descIn.value), 200) }, M.desc || '');
  const descBar = h('div.seo-bar', h('i'));
  const titleMeta = h('small.muted');
  const descMeta = h('small.muted');

  /* --- redes sociales --- */
  let net = 'fb';
  const socPrev = h('div.soc');
  const ogT = h('input.input', { value: M.ogTitle || '', placeholder: info.pageTitle, oninput: debounce(() => set('ogTitle', ogT.value), 200) });
  const ogD = h('textarea.input', { rows: 2, placeholder: 'Vacío = meta descripción', oninput: debounce(() => set('ogDesc', ogD.value), 200) }, M.ogDesc || '');
  const ogImgBox = h('div.row');
  const paintOgImg = () => clear(ogImgBox).append(h('button.btn.btn--sm', { type: 'button', onclick: async () => { const v = await mediaPicker({ current: M.ogImage }); if (v != null) { set('ogImage', v); paintOgImg(); } } }, icon('image'), M.ogImage ? 'Cambiar imagen' : 'Elegir imagen'), M.ogImage ? h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => { set('ogImage', ''); paintOgImg(); } }, 'Quitar') : null, h('small.muted', M.ogImage ? String(M.ogImage).split('/').pop() : 'Vacío = imagen de la página o la global (1200 × 630 px)'));
  paintOgImg();
  const netBtns = h('div.tabs.tabs--sm', [['fb', 'Facebook / LinkedIn / WhatsApp'], ['x', 'X (Twitter)']].map(([k, l]) => h(`button.tab${k === net ? '.is-active' : ''}`, { type: 'button', onclick: (e) => { net = k; netBtns.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t === e.currentTarget)); refresh(); } }, l)));

  /* --- avanzado --- */
  const idx = h('select.input', { onchange: () => set('noindex', idx.value === 'no') }, [['yes', 'Sí, mostrar en Google (recomendado)'], ['no', 'No (noindex)']].map(([v, l]) => h('option', { value: v, selected: (M.noindex ? 'no' : 'yes') === v }, l)));
  const fol = h('input', { type: 'checkbox', checked: !M.nofollow, onchange: () => set('nofollow', !fol.checked) });
  const can_ = h('input.input', { value: M.canonical || '', placeholder: url, oninput: debounce(() => set('canonical', can_.value.trim()), 300) });
  const sch = h('select.input', { onchange: () => set('schema', sch.value) }, SCHEMA_TYPES.map(([v, l]) => h('option', { value: v, selected: (M.schema || '') === v }, l)));
  const corner = h('input', { type: 'checkbox', checked: !!M.cornerstone, onchange: () => set('cornerstone', corner.checked) });

  /* --- análisis --- */
  const seoList = h('div');
  const readList = h('div');
  const seoHead = h('span.seo-score');
  const readHead = h('span.seo-score');
  const linksBox = h('div');
  const tipsBox = h('div');
  const aiBtn = h('button.btn.btn--primary.btn--block', { type: 'button', onclick: () => runAi() }, icon('sparkles'), 'Autocompletar con IA');
  const allPages = listRoutes(D()).filter((r) => r !== '404.html').map((r) => ({ route: r, title: r === route ? label : labelOf(r, (readPage(r) || {}).title), focus: metaOf(r).focus || '' }));

  const list = (items) => h('ul.seo-checks', items.map((it) => h(`li.seo-check.seo-check--${it.status}`, dot(it.status), h('div', h('strong', it.label), ' ', h('span', it.text)))));
  function refresh() {
    const ev = evaluate(route, info);
    /* Google */
    const shownDesc = ev.desc.length > (mode === 'mobile' ? 120 : 158) ? `${ev.desc.slice(0, mode === 'mobile' ? 118 : 155).replace(/\s+\S*$/, '')} …` : ev.desc;
    clear(gPrev).className = `serp serp--${mode}`;
    gPrev.append(h('div.serp__site', h('span.serp__fav', h('img', { src: '/assets/branding/isotipo-32.png', alt: '' })), h('div', h('span.serp__name', S.siteName), h('span.serp__url', `https://${host}${crumbs}`))), h('div.serp__title', ev.title), h('div.serp__desc', bold(shownDesc || 'Google mostrará un fragmento del texto de la página. Escribe una meta descripción.')));
    const tw = titleWidth(ev.title);
    titleBar.firstChild.style.width = `${Math.min(100, (tw / 600) * 100)}%`;
    titleBar.dataset.st = tw > 600 ? 'bad' : tw < 320 ? 'ok' : 'good';
    titleMeta.textContent = `${ev.title.length} caracteres · ≈${tw} px de 600 px${M.title ? '' : ' · automático'}`;
    descBar.firstChild.style.width = `${Math.min(100, (ev.desc.length / 156) * 100)}%`;
    descBar.dataset.st = ev.desc.length > 160 ? 'bad' : ev.desc.length < 110 ? 'ok' : 'good';
    descMeta.textContent = `${ev.desc.length} de 120–156 caracteres${M.desc ? '' : ' · automática'}`;
    /* redes */
    const img = M.ogImage || G().ogImage || 'vision';
    const t = plain(M.ogTitle || info.pageTitle);
    const d = plain(M.ogDesc || ev.desc);
    clear(socPrev).className = `soc soc--${net}`;
    socPrev.append(h('div.soc__img', h('img', { src: thumbUrl(img).replace('-640.', '-1280.'), alt: '' })), h('div.soc__body', h('small', net === 'fb' ? host.toUpperCase() : host), h('strong', t), net === 'fb' ? h('p', d.length > 110 ? `${d.slice(0, 108)}…` : d) : null));
    /* análisis */
    clear(seoHead).append(dot(ev.seoR.status), `SEO: ${ev.seoR.label}`);
    clear(readHead).append(dot(ev.readR.status), `Legibilidad: ${ev.readR.label}`);
    clear(seoList).append(list(ev.seo));
    clear(readList).append(list(ev.read));
    const sug = linkSuggestions(M.focus || '', allPages, route);
    clear(linksBox).append(!M.focus ? h('p.muted.small', 'Escribe la frase clave para ver páginas relacionadas a las que conviene enlazar.') : sug.length ? h('ul.seo-links', sug.map((p) => h('li', h('a', { href: `/${p.route === 'index.html' ? '' : p.route}`, target: '_blank', rel: 'noopener' }, p.title), h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(`/${p.route}`); toast('Enlace copiado'); } }, 'Copiar enlace')))) : h('p.muted.small', 'No encontramos páginas relacionadas con esta frase clave.'));
    clear(tipsBox).append((M.aiTips || []).length ? h('div.card.card--tip', h('h2', icon('sparkles'), 'Ideas de la IA para mejorar el contenido'), h('ul.seo-tips', M.aiTips.map((x) => h('li', x))), h('button.btn.btn--sm.btn--ghost', { type: 'button', style: { color: '#c9d6e2' }, onclick: () => { delete M.aiTips; changed(); refresh(); } }, 'Ocultar ideas')) : '');
  }

  async function runAi() {
    aiBtn.disabled = true; clear(aiBtn).append(icon('sparkles'), 'Analizando la página…');
    try {
      const res = await seoSuggest(route, M.focus || '');
      reviewSuggestion(res);
    } catch (e) { toast(e.message, 'warn'); } finally { aiBtn.disabled = false; clear(aiBtn).append(icon('sparkles'), 'Autocompletar con IA'); }
  }
  function reviewSuggestion(res) {
    const s = res.suggestion || {};
    const rowsDef = [['focus', 'Frase clave'], ['related', 'Frases relacionadas'], ['title', 'Título SEO'], ['desc', 'Meta descripción'], ['ogTitle', 'Título para redes'], ['ogDesc', 'Descripción para redes']].filter(([k]) => (Array.isArray(s[k]) ? s[k].length : s[k]));
    const checks = {};
    const body = h('div.seo-review',
      res.note ? h('div.alert.alert--warn', icon('sparkles'), h('span', res.note)) : h('p.muted', res.source === 'ai' ? 'Propuesta generada con IA a partir del contenido de la página. Marca lo que quieras aplicar; podrás editarlo después.' : 'Sugerencias automáticas.'),
      h('table.table', h('tbody', rowsDef.map(([k, l]) => {
        const cur = M[k];
        checks[k] = h('input', { type: 'checkbox', checked: !(Array.isArray(cur) ? cur.length : cur) || k !== 'focus' });
        const val = Array.isArray(s[k]) ? s[k].join(' · ') : s[k];
        return h('tr', h('td', h('label.check', checks[k], h('span', h('strong', l)))), h('td', h('div', val), cur && (Array.isArray(cur) ? cur.length : true) ? h('small.muted', `Actual: ${Array.isArray(cur) ? cur.join(' · ') : cur}`) : null, k === 'title' || k === 'desc' ? h('small.muted', ` · ${String(val).length} caracteres`) : null));
      }))),
      (s.tips || []).length ? h('div', h('strong', 'Ideas para mejorar el contenido'), h('ul.seo-tips', s.tips.map((t) => h('li', t)))) : null);
    modal({ title: res.source === 'ai' ? 'Sugerencias de la IA' : 'Sugerencias automáticas', body, wide: true, actions: [
      { label: 'Cancelar' },
      { label: 'Aplicar selección', primary: true, onClick: () => {
        applySuggestion(route, s, { keys: Object.keys(checks).filter((k) => checks[k].checked) });
        focus.value = M.focus || ''; titleIn.value = M.title || ''; descIn.value = M.desc || ''; ogT.value = M.ogTitle || ''; ogD.value = M.ogDesc || '';
        paintRel(); changed(); refresh(); toast('Sugerencias aplicadas. Recuerda publicar.');
      } }] });
  }

  const field = (lab, ctrl, help, extra) => h('label.field', h('span.field__label', lab), ctrl, extra || null, help ? h('p.field__help', help) : null);
  put(main,
    h('header.vhead', h('div', h('a.backlink', { href: '#/seo/paginas' }, icon('left'), 'Todas las páginas'), h('h1', label), h('p.muted', h('a', { href: url, target: '_blank', rel: 'noopener' }, url))), h('div.vhead__actions', h('a.btn', { href: url, target: '_blank', rel: 'noopener' }, icon('external'), 'Ver página'))),
    h('div.seo-ed',
      h('div.seo-ed__main',
        h('div.card', h('h2', icon('search'), 'Frase clave'),
          field('Frase clave principal', focus, 'La búsqueda principal con la que quieres que te encuentren. 2–4 palabras. Usa una distinta en cada página.'),
          h('div.field', h('span.field__label', 'Frases clave relacionadas y sinónimos (Premium)'), relWrap, h('p.field__help', 'Variantes que también buscan tus clientes. El análisis revisa que aparezcan en el texto.')),
          h('label.check', corner, h('span', 'Contenido esencial (cornerstone): página clave que debe recibir más enlaces internos.'))),
        h('div.card', h('h2', icon('globe'), 'Vista previa en Google'), modeBtns, gPrev,
          field('Título SEO', titleIn, 'Usa variables o escribe un título propio. Vacío = automático.', h('div', titleBar, titleMeta, varBtns)),
          h('div.field', h('span.field__label', 'URL (slug)'), h('code.seo-slug', `/${route === 'index.html' ? '' : route}`), h('p.field__help', 'El slug se cambia en el contenido de la página (Servicios, Artículos, Proyectos…). Si cambias una URL publicada, crea una redirección 301.')),
          field('Meta descripción', descIn, 'Resume la página e invita al clic. Incluye la frase clave. Vacío = automática.', h('div', descBar, descMeta))),
        h('div.card', h('h2', icon('users'), 'Redes sociales'), netBtns, socPrev, field('Título para redes', ogT), field('Descripción para redes', ogD), h('div.field', h('span.field__label', 'Imagen para redes'), ogImgBox)),
        h('div.card', h('h2', icon('settings'), 'Avanzado'),
          field('¿Mostrar esta página en los resultados de búsqueda?', idx),
          h('label.check', fol, h('span', 'Permitir que Google siga los enlaces de esta página (follow)')),
          field('URL canónica', can_, 'Solo si el contenido original está en otra dirección. Vacío = esta misma página.'),
          field('Tipo de página (Schema.org)', sch, 'Los servicios incluyen automáticamente «Service» y «FAQPage»; los artículos, «Article».'))),
      h('aside.seo-ed__side',
        h('div.card.seo-ai', h('h2', icon('sparkles'), 'Autollenado con IA'), h('p.muted.small', 'Lee el contenido de la página y propone frase clave, frases relacionadas, título, meta descripción, textos para redes e ideas de mejora.'), aiBtn),
        tipsBox,
        h('details.card.seo-panel', { open: true }, h('summary', seoHead), seoList),
        h('details.card.seo-panel', { open: true }, h('summary', readHead), readList),
        h('details.card.seo-panel', h('summary', h('span.seo-score', icon('link'), 'Enlaces internos sugeridos')), linksBox))));
  refresh();
  return undefined;
}

/* ---------- redirecciones ---------- */
function redirects(main) {
  const R = seoRoot().redirects;
  const box = h('div.card');
  const test = h('input.input', { placeholder: '/pagina-antigua.html', oninput: () => paintTest() });
  const testOut = h('p.small');
  const norm = (p) => { p = String(p || '').trim().replace(/^https?:\/\/[^/]+/i, ''); if (!p.startsWith('/')) p = `/${p}`; return p.replace(/\/+$/, '').toLowerCase() || '/'; };
  function match(path) {
    path = norm(path);
    return R.find((r) => { if (!r.from || r.enabled === false) return false; const f = norm(r.from); return f.endsWith('*') ? path.startsWith(f.slice(0, -1)) : path === f || path === f.replace(/\.html$/, ''); });
  }
  function paintTest() { const m = test.value.trim() ? match(test.value) : null; testOut.textContent = !test.value.trim() ? '' : m ? `→ ${m.type || 301} hacia ${m.type === 410 || m.type === '410' ? '(página eliminada)' : m.to}` : 'Ninguna regla coincide: se mostrará la página (o el error 404).'; }
  function paint() {
    clear(box).append(R.length ? h('div.table-wrap', h('table.table',
      h('thead', h('tr', h('th', 'Desde (URL antigua)'), h('th', 'Hacia (URL nueva)'), h('th', 'Tipo'), h('th', 'Activa'), h('th', ''))),
      h('tbody', R.map((r, k) => h('tr',
        h('td', h('input.input.input--sm', { value: r.from || '', placeholder: '/antigua.html', oninput: debounce((e) => { r.from = e.target.value.trim(); changed(); paintTest(); }, 300) })),
        h('td', h('input.input.input--sm', { value: r.to || '', placeholder: '/nueva.html', disabled: String(r.type) === '410', oninput: debounce((e) => { r.to = e.target.value.trim(); changed(); paintTest(); }, 300) })),
        h('td', h('select.input.input--sm', { onchange: (e) => { r.type = Number(e.target.value); changed(); paint(); } }, [[301, '301 permanente'], [302, '302 temporal'], [307, '307 temporal'], [410, '410 eliminada']].map(([v, l]) => h('option', { value: v, selected: Number(r.type || 301) === v }, l)))),
        h('td', h('input', { type: 'checkbox', checked: r.enabled !== false, onchange: (e) => { r.enabled = e.target.checked; changed(); } })),
        h('td', h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: () => { R.splice(k, 1); changed(); paint(); } }, icon('trash')))))))) : h('p.muted', 'Aún no hay redirecciones.'),
    h('div.row', { style: { marginTop: '12px' } }, h('button.btn.btn--primary', { type: 'button', onclick: () => { R.push({ from: '', to: '/', type: 301, enabled: true }); changed(); paint(); } }, icon('plus'), 'Añadir redirección')));
  }
  put(main, h('div.alert', icon('link'), h('div', h('strong', 'Para qué sirven'), h('p', 'Si cambias o eliminas una página, redirige su dirección antigua a la nueva (301) para no perder posiciones en Google ni visitas. Usa * al final para redirigir una carpeta completa (p. ej. /blog/* → /insights.html). Se aplican al publicar.'))), box, h('div.card', { style: { marginTop: '16px' } }, h('h2', icon('search'), 'Probar una dirección'), test, testOut));
  paint();
  return undefined;
}
