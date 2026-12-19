/* Elemente CMS — «Analítica»: panel resumido al estilo Site Kit de Google.
   Reúne Google Analytics 4 (visitantes, sesiones, páginas, canales, dispositivos, países,
   eventos clave y tiempo real), Search Console (clics, impresiones, consultas, sitemaps e
   inspección de URL) y PageSpeed Insights (Core Web Vitals), además de acciones rápidas y el
   asistente de conexión. Los datos de Google pasan por el servidor (/api/admin/google/*), que
   firma con la cuenta de servicio; la clave nunca llega al navegador. */
import { h, put, icon, clear, state, can, api, toast, confirmDialog, changed, download } from './core.js';
import { listRoutes } from '../render.js';

const RANGES = [['7', '7 días'], ['14', '14 días'], ['28', '28 días'], ['90', '90 días']];
const LEAD_EVENTS = [['generate_lead', 'Formularios enviados (cotizador, contacto y WhatsApp)'], ['contact', 'Clics en WhatsApp, correo o teléfono']];
const nf = new Intl.NumberFormat('es-EC');
const num = (v) => nf.format(Math.round(Number(v) || 0));
const pct = (v, d = 1) => `${(Number(v || 0) * 100).toFixed(d).replace('.', ',')} %`;
const dur = (s) => { s = Math.round(Number(s) || 0); return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`; };
const dec = (v, d = 1) => (Number(v) || 0).toFixed(d).replace('.', ',');
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const S = () => (state.draft && state.draft.settings) || {};
const siteBase = () => String(state.siteUrl || location.origin).replace(/\/$/, '');
const pageUrl = (route, base = siteBase()) => `${base}/${route === 'index.html' ? '' : route}`;
/* Dominio que corresponde al sitio de Search Console (puede ser distinto del dominio del CMS) */
function scBase() {
  const site = String((conn && conn.scSite) || '');
  if (/^https?:\/\//.test(site)) return site.replace(/\/$/, '');
  const d = site.replace(/^sc-domain:/, '');
  if (!d) return siteBase();
  try { const host = new URL(siteBase()).hostname; if (host === d || host.endsWith(`.${d}`)) return siteBase(); } catch (e) { /* sin URL válida */ }
  return `https://${d}`;
}

let range = '28';
let conn = null;
const cache = new Map();
let rtTimer = null;

/* ---------- llamadas ---------- */
async function gq(apiName, body) { return (await api('/api/admin/google/query', { method: 'POST', body: { api: apiName, body } })).data || {}; }
async function cached(key, fn) {
  if (cache.has(key)) return cache.get(key);
  const p = fn();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}
async function loadConn(force) {
  if (conn && !force) return conn;
  const r = await api('/api/admin/google');
  conn = r.connection || { connected: false };
  return conn;
}

/* Filas de un informe de GA4 → objetos { dim: valor, métrica: número, _range } */
function rowsOf(rep) {
  if (!rep) return [];
  const dims = (rep.dimensionHeaders || []).map((d) => d.name);
  const mets = (rep.metricHeaders || []).map((m) => m.name);
  return (rep.rows || []).map((r) => {
    const o = {};
    (r.dimensionValues || []).forEach((v, i) => { o[dims[i]] = v.value; });
    (r.metricValues || []).forEach((v, i) => { o[mets[i]] = Number(v.value) || 0; });
    o._range = o.dateRange || 'actual';
    return o;
  });
}
const gaRanges = (n) => [{ startDate: `${n}daysAgo`, endDate: 'yesterday', name: 'actual' }, { startDate: `${n * 2}daysAgo`, endDate: `${n + 1}daysAgo`, name: 'anterior' }];
const KPI_METRICS = ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration', 'keyEvents', 'bounceRate'];

async function gaReport(n) {
  const R = gaRanges(n);
  const cur = [R[0]];
  const top = (dim, metrics, limit = 10, extra = {}) => ({ dateRanges: cur, dimensions: [].concat(dim).map((name) => ({ name })), metrics: metrics.map((name) => ({ name })), orderBys: [{ metric: { metricName: metrics[0] }, desc: true }], limit, ...extra });
  const [a, b] = await Promise.all([
    gq('ga.batch', { requests: [
      { dateRanges: R, metrics: KPI_METRICS.map((name) => ({ name })) },
      { dateRanges: R, dimensions: [{ name: 'date' }], metrics: ['activeUsers', 'sessions', 'screenPageViews', 'keyEvents'].map((name) => ({ name })), orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 400 },
      top(['pagePath', 'pageTitle'], ['screenPageViews', 'activeUsers', 'userEngagementDuration'], 12),
      top('sessionDefaultChannelGroup', ['sessions', 'activeUsers', 'keyEvents'], 10),
      top('deviceCategory', ['activeUsers', 'sessions'], 5),
    ] }),
    gq('ga.batch', { requests: [
      top('country', ['activeUsers', 'sessions'], 8),
      top('city', ['activeUsers'], 8),
      top('sessionSourceMedium', ['sessions', 'activeUsers', 'keyEvents'], 10),
      top('eventName', ['eventCount', 'totalUsers'], 15),
      top('landingPagePlusQueryString', ['sessions', 'engagementRate', 'keyEvents'], 10),
    ] }),
  ]);
  const ra = a.reports || [];
  const rb = b.reports || [];
  const kpiRows = rowsOf(ra[0]);
  const pick = (name) => kpiRows.find((r) => r._range === name) || {};
  const series = rowsOf(ra[1]);
  return {
    cur: pick('actual'), prev: pick('anterior'),
    series: { cur: series.filter((r) => r._range === 'actual'), prev: series.filter((r) => r._range === 'anterior') },
    pages: rowsOf(ra[2]), channels: rowsOf(ra[3]), devices: rowsOf(ra[4]),
    countries: rowsOf(rb[0]), cities: rowsOf(rb[1]), sources: rowsOf(rb[2]), events: rowsOf(rb[3]), landing: rowsOf(rb[4]),
  };
}
async function scReport(n) {
  const end = daysAgo(2);
  const start = daysAgo(n + 1);
  const pEnd = daysAgo(n + 2);
  const pStart = daysAgo(2 * n + 1);
  const q = (body) => gq('sc.query', { startDate: iso(start), endDate: iso(end), ...body });
  const [tot, prev, series, queries, pages] = await Promise.all([
    q({}), gq('sc.query', { startDate: iso(pStart), endDate: iso(pEnd) }),
    q({ dimensions: ['date'], rowLimit: 500 }), q({ dimensions: ['query'], rowLimit: 15 }), q({ dimensions: ['page'], rowLimit: 10 }),
  ]);
  const row = (r) => ((r.rows || [])[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 });
  return { cur: row(tot), prev: row(prev), series: (series.rows || []).map((r) => ({ date: r.keys[0], ...r })), queries: queries.rows || [], pages: pages.rows || [], from: iso(start), to: iso(end) };
}

/* ---------- piezas visuales ---------- */
function delta(cur, prev, invert = false) {
  if (!prev) return h('span.ga-delta.ga-delta--na', cur ? 'nuevo' : '—');
  const d = (cur - prev) / prev;
  const good = invert ? d < 0 : d > 0;
  return h(`span.ga-delta${Math.abs(d) < 0.005 ? '' : good ? '.ga-delta--up' : '.ga-delta--down'}`, `${d > 0 ? '▲' : d < 0 ? '▼' : '•'} ${Math.abs(d * 100).toFixed(1).replace('.', ',')} %`);
}
function card(title, sub, body, actions) {
  return h('section.card.ga-card', h('div.card__head.ga-card__head', h('div', h('h2', title), sub ? h('p.muted.small', sub) : null), actions ? h('div.row', actions) : null), body);
}
const empty = (t) => h('p.muted.small.ga-empty', t || 'Sin datos en este periodo.');
function loading(t = 'Cargando datos de Google…') { return h('div.ga-loading', h('span.ga-spin'), t); }
function errorBox(e, retry) {
  const d = (e && e.data) || {};
  return h('div.ga-error', icon('shield'), h('div', h('strong', e.message || 'No se pudo cargar.'), d.detail && d.detail !== e.message ? h('p.muted.small', d.detail) : null, d.reason === 'not-connected' || d.reason === 'no-property' || d.reason === 'no-site' ? h('a.btn.btn--sm', { href: '#/analitica/conexion' }, 'Ir a Conexión') : retry ? h('button.btn.btn--sm', { type: 'button', onclick: retry }, icon('refresh'), 'Reintentar') : null));
}
/* Gráfico de líneas: periodo actual (relleno) y anterior (punteado) */
function lineChart(cur, prev, label, fmt = num) {
  const W = 720, H = 210, P = 28;
  const n = Math.max(cur.length, 2);
  const max = Math.max(1, ...cur.map((x) => x.v), ...prev.map((x) => x.v));
  const X = (i) => P + (i / (n - 1)) * (W - P * 2);
  const Y = (v) => H - 24 - (v / max) * (H - 44);
  const path = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  const area = cur.length ? `${path(cur)}L${X(cur.length - 1).toFixed(1)},${H - 24}L${X(0)},${H - 24}Z` : '';
  const ticks = [0, 0.5, 1].map((t) => `<line x1="${P}" x2="${W - P}" y1="${Y(max * t)}" y2="${Y(max * t)}" class="ga-grid"/><text x="${P - 6}" y="${Y(max * t) + 4}" text-anchor="end">${fmt(max * t)}</text>`).join('');
  const hit = cur.map((p, i) => `<rect x="${X(i) - (W - P * 2) / n / 2}" y="0" width="${(W - P * 2) / n}" height="${H - 24}" class="ga-hit"><title>${p.label}: ${fmt(p.v)} ${label}${prev[i] ? ` · periodo anterior: ${fmt(prev[i].v)}` : ''}</title></rect>`).join('');
  const lab = (i) => (cur[i] ? cur[i].label : '');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label} por día">${ticks}<path d="${area}" class="ga-area"/>${prev.length ? `<path d="${path(prev)}" class="ga-line ga-line--prev"/>` : ''}<path d="${path(cur)}" class="ga-line"/>${hit}<text x="${P}" y="${H - 6}">${lab(0)}</text><text x="${W / 2}" y="${H - 6}" text-anchor="middle">${lab(Math.floor((cur.length - 1) / 2))}</text><text x="${W - P}" y="${H - 6}" text-anchor="end">${lab(cur.length - 1)}</text></svg>`;
  return h('div.ga-chart', { html: svg });
}
const shortDate = (s) => { const d = String(s).replace(/-/g, ''); return `${d.slice(6, 8)}/${d.slice(4, 6)}`; };
function bars(rows, { label, value, fmt = num, sub, href }) {
  const max = Math.max(1, ...rows.map(value));
  return h('ol.ga-bars', rows.map((r) => h('li', h('div.ga-bars__top', href ? h('a', { href: href(r), target: '_blank', rel: 'noopener', title: label(r) }, label(r)) : h('span', { title: label(r) }, label(r)), h('strong', fmt(value(r)))), h('div.ga-bars__track', h('span', { style: { width: `${Math.max(2, (value(r) / max) * 100)}%` } })), sub ? h('span.ga-bars__sub.muted', sub(r)) : null)));
}
function table(cols, rows) {
  return h('div.ga-tablewrap', h('table.ga-table', h('thead', h('tr', cols.map((c) => h(`th${c.num ? '.num' : ''}`, c.label)))), h('tbody', rows.map((r) => h('tr', cols.map((c) => h(`td${c.num ? '.num' : ''}`, c.render ? c.render(r) : c.get(r))))))));
}
function donut(rows, value, label) {
  const total = rows.reduce((a, r) => a + value(r), 0) || 1;
  const colors = ['var(--navy)', 'var(--mint-d)', '#7f93a8', '#c7d2de', '#e3e8ef'];
  let acc = 0;
  const R = 54, C = 2 * Math.PI * R;
  const segs = rows.map((r, i) => { const f = value(r) / total; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${colors[i % colors.length]}" stroke-width="22" stroke-dasharray="${(f * C).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-acc * C).toFixed(2)}" transform="rotate(-90 70 70)"><title>${label(r)}: ${(f * 100).toFixed(1)} %</title></circle>`; acc += f; return s; }).join('');
  return h('div.ga-donut', h('div', { html: `<svg viewBox="0 0 140 140" role="img" aria-label="Reparto por dispositivo">${segs}</svg>` }), h('ul', rows.map((r, i) => h('li', h('span.ga-swatch', { style: { background: colors[i % colors.length] } }), h('span', label(r)), h('strong', `${((value(r) / total) * 100).toFixed(0)} %`)))));
}
const DEVICE = { desktop: 'Ordenador', mobile: 'Móvil', tablet: 'Tablet', 'smart tv': 'Smart TV' };
const CHANNEL = { 'Organic Search': 'Búsqueda orgánica', Direct: 'Directo', Referral: 'Referencias', 'Organic Social': 'Redes sociales', 'Paid Search': 'Búsqueda de pago', 'Paid Social': 'Redes de pago', Email: 'Correo', Display: 'Display', Unassigned: 'Sin asignar', 'Organic Video': 'Video orgánico', 'Organic Shopping': 'Shopping orgánico', 'Cross-network': 'Varias redes', Affiliates: 'Afiliados', SMS: 'SMS', 'Mobile Push Notifications': 'Notificaciones' };
const csv = (name, cols, rows) => download(name, `\uFEFF${[cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => c.get(r)))].map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')}`, 'text/csv;charset=utf-8');
const gaLink = (path) => `https://analytics.google.com/analytics/web/#/p${conn.propertyId}/${path}`;
const scLink = (path = '') => `https://search.google.com/search-console${path}?resource_id=${encodeURIComponent(conn.scSite)}`;

/* ============================================================
   VISTA
   ============================================================ */
export async function viewAnalytics(main, params) {
  if (!can('settings')) { put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'La analítica requiere el permiso «Ajustes del sitio».'))); return; }
  const tab = params.tab === 'conexion' ? 'conexion' : 'panel';
  clearInterval(rtTimer);
  const head = h('header.vhead', h('div', h('h1', 'Analítica'), h('p.muted', 'Resumen de Google Analytics, Search Console y PageSpeed de tu sitio, al estilo de Site Kit.')), h('div.vhead__actions'));
  const tabs = h('div.tabs', [['panel', 'Panel'], ['conexion', 'Conexión y ajustes']].map(([k, l]) => h(`a.tab${k === tab ? '.is-active' : ''}`, { href: `#/analitica${k === 'panel' ? '' : `/${k}`}` }, l)));
  const body = h('div.ga');
  put(main, head, tabs, body);
  body.append(loading('Comprobando la conexión con Google…'));
  try { await loadConn(true); } catch (e) { put(clear(body), errorBox(e)); return; }
  clear(body);
  if (tab === 'conexion') return connectionView(body);
  panelView(body, head.querySelector('.vhead__actions'));
  return () => clearInterval(rtTimer); /* detener el refresco de tiempo real al salir */
}

/* ---------- panel ---------- */
function panelView(body, actions) {
  const ready = conn.connected && conn.propertyId;
  const sel = h('select.input.input--sm.ga-range', { 'aria-label': 'Periodo', onchange: (e) => { range = e.target.value; draw(); } }, RANGES.map(([v, l]) => h('option', { value: v, selected: v === range }, `Últimos ${l}`)));
  put(actions,
    ready ? sel : null,
    ready ? h('button.btn.btn--sm', { type: 'button', title: 'Volver a pedir los datos a Google', onclick: () => { cache.clear(); draw(); } }, icon('refresh'), 'Actualizar') : null,
    ready ? h('a.btn.btn--sm', { href: gaLink('reports/intelligenthome'), target: '_blank', rel: 'noopener' }, icon('external'), 'Abrir Analytics') : null);
  const nav = h('nav.ga-nav', { 'aria-label': 'Secciones' }, [['ga-resumen', 'Resumen'], ['ga-trafico', 'Tráfico'], ['ga-contenido', 'Contenido'], ['ga-conversiones', 'Conversiones'], ['ga-busqueda', 'Búsqueda'], ['ga-velocidad', 'Velocidad'], ['ga-acciones', 'Acciones']].map(([id, l]) => h('a', { href: `#${id}`, onclick: (e) => { e.preventDefault(); const t = document.getElementById(id); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, l)));
  const zone = h('div.ga-zone');
  put(body, ready ? nav : null, checklist(), zone);
  function draw() {
    clear(zone);
    clearInterval(rtTimer);
    if (!ready) { zone.append(setupHero(), ownStats(), speedCard()); return; }
    const resumen = h('div#ga-resumen.ga-sec');
    const trafico = h('div#ga-trafico.ga-sec');
    const contenido = h('div#ga-contenido.ga-sec');
    const conversiones = h('div#ga-conversiones.ga-sec');
    const busqueda = h('div#ga-busqueda.ga-sec');
    put(zone, resumen, trafico, contenido, conversiones, busqueda, h('div#ga-velocidad.ga-sec', speedCard()), h('div#ga-acciones.ga-sec', actionsCard(), ownStats()));
    [resumen, trafico, contenido, conversiones].forEach((el) => el.append(loading()));
    const n = Number(range);
    cached(`ga:${n}`, () => gaReport(n)).then((R) => {
      put(clear(resumen), overview(R, n), realtimeCard());
      put(clear(trafico), h('div.ga-grid2', card('Canales de tráfico', 'Sesiones por canal: de dónde llegan tus visitas.', R.channels.length ? bars(R.channels, { label: (r) => CHANNEL[r.sessionDefaultChannelGroup] || r.sessionDefaultChannelGroup, value: (r) => r.sessions, sub: (r) => `${num(r.activeUsers)} usuarios · ${num(r.keyEvents)} eventos clave` }) : empty()),
        card('Dispositivos', 'Usuarios activos por tipo de dispositivo.', R.devices.length ? donut(R.devices, (r) => r.activeUsers, (r) => DEVICE[r.deviceCategory] || r.deviceCategory) : empty())),
      h('div.ga-grid2', card('Fuente / medio', 'Sitios, buscadores y campañas que envían visitas.', R.sources.length ? table([{ label: 'Fuente / medio', get: (r) => r.sessionSourceMedium }, { label: 'Sesiones', num: true, get: (r) => num(r.sessions) }, { label: 'Eventos clave', num: true, get: (r) => num(r.keyEvents) }], R.sources) : empty()),
        card('Países y ciudades', 'Ubicación de los usuarios activos.', R.countries.length ? h('div.ga-split', bars(R.countries, { label: (r) => r.country, value: (r) => r.activeUsers }), bars(R.cities, { label: (r) => (r.city === '(not set)' ? 'Sin determinar' : r.city), value: (r) => r.activeUsers })) : empty())));
      const pageCols = [{ label: 'Página', render: (r) => h('a', { href: siteBase() + r.pagePath, target: '_blank', rel: 'noopener', title: r.pagePath }, h('strong', r.pageTitle && r.pageTitle !== '(not set)' ? r.pageTitle : r.pagePath), h('span.muted.small', r.pagePath)), get: (r) => r.pagePath }, { label: 'Vistas', num: true, get: (r) => num(r.screenPageViews) }, { label: 'Usuarios', num: true, get: (r) => num(r.activeUsers) }, { label: 'Tiempo medio', num: true, get: (r) => dur(r.activeUsers ? r.userEngagementDuration / r.activeUsers : 0) }];
      const landCols = [{ label: 'Página de entrada', get: (r) => r.landingPagePlusQueryString }, { label: 'Sesiones', num: true, get: (r) => num(r.sessions) }, { label: 'Interacción', num: true, get: (r) => pct(r.engagementRate, 0) }, { label: 'Eventos clave', num: true, get: (r) => num(r.keyEvents) }];
      put(clear(contenido), card('Páginas más vistas', 'Las páginas que más visitas reciben en el periodo.', R.pages.length ? table(pageCols, R.pages) : empty(), [h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => csv(`paginas-${n}d.csv`, pageCols, R.pages) }, icon('download'), 'CSV')]),
        card('Páginas de entrada', 'Por dónde entran las personas a tu sitio y si terminan convirtiendo.', R.landing.length ? table(landCols, R.landing) : empty(), [h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => csv(`entradas-${n}d.csv`, landCols, R.landing) }, icon('download'), 'CSV')]));
      put(clear(conversiones), conversionsCard(R));
    }).catch((e) => { [resumen, trafico, contenido, conversiones].forEach((el) => clear(el)); resumen.append(errorBox(e, () => { cache.clear(); draw(); })); });
    searchSection(busqueda, n);
  }
  draw();
}

/* Lista de comprobación de la configuración (como el «Setup» de Site Kit) */
function checklist() {
  const A = S().analytics || {};
  const cookies = (S().cookies || {}).enabled !== false;
  const tag = A.enabled && /^G-[A-Z0-9]{4,15}$/i.test(String(A.gaId || '').trim());
  const items = [
    [conn.connected, 'Cuenta de Google conectada', 'Conecta una cuenta de servicio para leer tus informes.', '#/analitica/conexion'],
    [!!conn.propertyId, 'Propiedad de Analytics elegida', 'Elige de qué propiedad GA4 se leen los datos.', '#/analitica/conexion'],
    [!!conn.scSite, 'Search Console vinculado', 'Muestra clics, impresiones y búsquedas en Google.', '#/analitica/conexion'],
    [tag, 'Etiqueta GA4 activa en el sitio', 'Pega el ID G- y activa la conexión en Ajustes → Google Analytics.', '#/ajustes/analitica'],
    [cookies, 'Barra de cookies activada', 'Google Analytics solo mide a quien acepta «Estadísticas».', '#/ajustes/cookies'],
  ];
  const done = items.filter((i) => i[0]).length;
  if (done === items.length) return null;
  return h('section.card.ga-check', h('div.card__head', h('h2', icon('check'), `Configuración: ${done} de ${items.length}`), h('div.ga-progress', h('span', { style: { width: `${(done / items.length) * 100}%` } }))),
    h('ul', items.map(([ok, t, d, href]) => h(`li${ok ? '.is-done' : ''}`, h('span.ga-tick', ok ? icon('check') : ''), h('div', h('strong', t), ok ? null : h('p.muted.small', d)), ok ? null : h('a.btn.btn--sm', { href }, 'Configurar')))));
}

function overview(R, n) {
  const M = [
    ['activeUsers', 'Usuarios', num], ['newUsers', 'Usuarios nuevos', num], ['sessions', 'Sesiones', num], ['screenPageViews', 'Vistas de página', num],
    ['engagementRate', 'Tasa de interacción', (v) => pct(v)], ['averageSessionDuration', 'Duración media', dur], ['keyEvents', 'Eventos clave', num], ['bounceRate', 'Tasa de rebote', (v) => pct(v), true],
  ];
  const chartable = ['activeUsers', 'sessions', 'screenPageViews', 'keyEvents'];
  let metric = 'activeUsers';
  const chartBox = h('div');
  const tiles = h('div.ga-kpis');
  const paint = () => {
    put(clear(tiles), ...M.map(([k, l, f, inv]) => h(`button.ga-kpi${k === metric ? '.is-active' : ''}`, { type: 'button', disabled: !chartable.includes(k), title: chartable.includes(k) ? 'Ver en el gráfico' : '', onclick: () => { metric = k; paint(); } }, h('span.ga-kpi__label', l), h('strong.ga-kpi__value', f(R.cur[k] || 0)), h('span.ga-kpi__sub', delta(R.cur[k] || 0, R.prev[k] || 0, inv), h('span.muted', ` vs ${n} días anteriores`)))));
    const label = (M.find((m) => m[0] === metric) || [])[1] || '';
    const cur = R.series.cur.map((r) => ({ label: shortDate(r.date), v: r[metric] || 0 }));
    const prev = R.series.prev.map((r) => ({ label: shortDate(r.date), v: r[metric] || 0 }));
    put(clear(chartBox), cur.length ? lineChart(cur, prev, label.toLowerCase()) : empty('Aún no hay datos diarios. Si acabas de instalar la etiqueta, espera 24–48 horas.'), h('div.ga-legend', h('span.ga-legend__cur', label), h('span.ga-legend__prev', 'Periodo anterior')));
  };
  paint();
  return card('Resumen de tráfico', `Últimos ${n} días (hasta ayer) comparados con los ${n} días anteriores.`, h('div', tiles, chartBox), [h('a.btn.btn--sm.btn--ghost', { href: gaLink('reports/reportinghub'), target: '_blank', rel: 'noopener' }, icon('external'), 'Informes')]);
}

function realtimeCard() {
  const box = h('div.ga-rt', loading('Consultando tiempo real…'));
  const load = () => gq('ga.realtime', { dimensions: [{ name: 'unifiedScreenName' }], metrics: [{ name: 'activeUsers' }], limit: 6, metricAggregations: ['TOTAL'] }).then((d) => {
    const rows = rowsOf(d);
    const total = Number((((d.totals || [])[0] || {}).metricValues || [{}])[0].value || 0) || rows.reduce((a, r) => a + r.activeUsers, 0);
    put(clear(box), h('div.ga-rt__now', h('span.ga-pulse'), h('strong', num(total)), h('span', total === 1 ? 'usuario activo ahora' : 'usuarios activos ahora')), h('p.muted.small', 'Últimos 30 minutos · se actualiza cada minuto.'), rows.length ? bars(rows, { label: (r) => r.unifiedScreenName, value: (r) => r.activeUsers }) : h('p.muted.small', 'Nadie navegando en este momento (o no aceptaron cookies de estadísticas).'));
  }).catch((e) => { clearInterval(rtTimer); put(clear(box), errorBox(e)); });
  load();
  clearInterval(rtTimer);
  rtTimer = setInterval(() => { if (document.getElementById('ga-resumen')) load(); else clearInterval(rtTimer); }, 60000);
  return card('Tiempo real', null, box, [h('a.btn.btn--sm.btn--ghost', { href: gaLink('realtime/overview'), target: '_blank', rel: 'noopener' }, icon('external'), 'Abrir')]);
}

function conversionsCard(R) {
  const box = h('div');
  const evRows = R.events;
  const counts = Object.fromEntries(evRows.map((r) => [r.eventName, r.eventCount]));
  const paint = (keyNames, err) => {
    put(clear(box), 
      h('div.ga-leads', LEAD_EVENTS.map(([name, desc]) => {
        const isKey = keyNames && keyNames.includes(name);
        return h('div.ga-lead', h('div', h('code', name), h('p.muted.small', desc)), h('strong.ga-lead__n', num(counts[name] || 0)),
          keyNames == null ? null : isKey ? h('span.ga-pill.ga-pill--ok', icon('check'), 'Evento clave') : h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: async (e) => { e.target.disabled = true; try { await gq('ga.keyEvent.create', { eventName: name }); toast(`«${name}» ahora es un evento clave.`); paint([...keyNames, name]); } catch (er) { e.target.disabled = false; toast(er.message, 'error', 9000); } } }, 'Marcar como evento clave'));
      })),
      err ? h('p.muted.small', `No se pudieron leer los eventos clave: ${err}`) : null,
      h('h3.ga-sub', 'Todos los eventos'),
      evRows.length ? table([{ label: 'Evento', get: (r) => r.eventName }, { label: 'Veces', num: true, get: (r) => num(r.eventCount) }, { label: 'Usuarios', num: true, get: (r) => num(r.totalUsers) }], evRows) : empty());
  };
  paint(null);
  gq('ga.keyEvents').then((d) => paint((d.keyEvents || []).map((k) => k.eventName))).catch((e) => paint([], e.message));
  return card('Conversiones', 'Los formularios y clics de contacto que envía el sitio. Márcalos como eventos clave para verlos como conversiones en Analytics.', box, [h('a.btn.btn--sm.btn--ghost', { href: gaLink('admin/events'), target: '_blank', rel: 'noopener' }, icon('external'), 'Eventos')]);
}

/* ---------- Search Console ---------- */
function searchSection(el, n) {
  if (!conn.scSite) {
    el.append(card('Búsqueda en Google', 'Clics, impresiones y consultas de Search Console.', h('div.ga-cta', h('p', 'Vincula Search Console para ver con qué búsquedas te encuentran en Google y en qué posición apareces.'), h('a.btn.btn--primary.btn--sm', { href: '#/analitica/conexion' }, 'Vincular Search Console'))));
    return;
  }
  el.append(loading('Cargando Search Console…'));
  cached(`sc:${n}`, () => scReport(n)).then((R) => {
    const M = [['clicks', 'Clics', num], ['impressions', 'Impresiones', num], ['ctr', 'CTR medio', (v) => pct(v)], ['position', 'Posición media', (v) => dec(v), true]];
    let metric = 'clicks';
    const tiles = h('div.ga-kpis.ga-kpis--4');
    const chartBox = h('div');
    const paint = () => {
      put(clear(tiles), ...M.map(([k, l, f, inv]) => h(`button.ga-kpi${k === metric ? '.is-active' : ''}`, { type: 'button', onclick: () => { metric = k; paint(); } }, h('span.ga-kpi__label', l), h('strong.ga-kpi__value', f(R.cur[k] || 0)), h('span.ga-kpi__sub', delta(R.cur[k] || 0, R.prev[k] || 0, inv)))));
      const cur = R.series.map((r) => ({ label: shortDate(r.date), v: r[metric] || 0 }));
      put(clear(chartBox), cur.length ? lineChart(cur, [], metric === 'position' ? 'posición' : metric, metric === 'ctr' ? (v) => pct(v, 0) : metric === 'position' ? (v) => dec(v) : num) : empty('Sin datos todavía: Search Console tarda unos días en reunir información de un sitio nuevo.'));
    };
    paint();
    const qCols = [{ label: 'Búsqueda', get: (r) => r.keys[0] }, { label: 'Clics', num: true, get: (r) => num(r.clicks) }, { label: 'Impresiones', num: true, get: (r) => num(r.impressions) }, { label: 'CTR', num: true, get: (r) => pct(r.ctr) }, { label: 'Posición', num: true, get: (r) => dec(r.position) }];
    const pCols = [{ label: 'Página', render: (r) => h('a', { href: r.keys[0], target: '_blank', rel: 'noopener' }, r.keys[0].replace(/^https?:\/\/[^/]+/, '') || '/'), get: (r) => r.keys[0] }, { label: 'Clics', num: true, get: (r) => num(r.clicks) }, { label: 'Impresiones', num: true, get: (r) => num(r.impressions) }, { label: 'Posición', num: true, get: (r) => dec(r.position) }];
    put(clear(el), 
      card('Búsqueda en Google', `Search Console · ${R.from} a ${R.to} (los datos llegan con 2–3 días de retraso).`, h('div', tiles, chartBox), [h('a.btn.btn--sm.btn--ghost', { href: scLink('/performance/search-analytics'), target: '_blank', rel: 'noopener' }, icon('external'), 'Abrir')]),
      h('div.ga-grid2',
        card('Búsquedas principales', 'Lo que escribe la gente en Google antes de encontrarte.', R.queries.length ? table(qCols, R.queries) : empty(), [h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => csv(`busquedas-${n}d.csv`, qCols, R.queries) }, icon('download'), 'CSV')]),
        card('Páginas con más clics', 'Páginas que más visitas traen desde Google.', R.pages.length ? table(pCols, R.pages) : empty())),
      h('div.ga-grid2', inspectCard(), sitemapCard()));
  }).catch((e) => { put(clear(el), card('Búsqueda en Google', null, errorBox(e, () => { cache.delete(`sc:${n}`); clear(el); searchSection(el, n); }))); });
}
function inspectCard() {
  const routes = listRoutes(state.draft || {});
  const base = scBase();
  const sel = h('select.input.input--sm', routes.map((r) => h('option', { value: pageUrl(r, base) }, r === 'index.html' ? '/ (inicio)' : `/${r}`)));
  const out = h('div.ga-inspect');
  const VERDICT = { PASS: ['ok', 'Indexada en Google'], PARTIAL: ['warn', 'Indexada con advertencias'], FAIL: ['err', 'No indexada'], NEUTRAL: ['warn', 'Excluida o sin datos'], VERDICT_UNSPECIFIED: ['warn', 'Sin datos'] };
  const run = async (btn) => {
    btn.disabled = true;
    put(clear(out), loading('Preguntando a Google…'));
    try {
      const d = await gq('sc.inspect', { url: sel.value });
      const ix = (d.inspectionResult || {}).indexStatusResult || {};
      const [k, t] = VERDICT[ix.verdict] || VERDICT.VERDICT_UNSPECIFIED;
      put(clear(out), h(`div.ga-verdict.ga-verdict--${k}`, h('strong', t), ix.coverageState ? h('span', ix.coverageState) : null),
        h('dl.ga-dl', [['Último rastreo', ix.lastCrawlTime ? new Date(ix.lastCrawlTime).toLocaleString('es-EC') : '—'], ['Robots.txt', ix.robotsTxtState || '—'], ['Indexación permitida', ix.indexingState || '—'], ['Canónica de Google', ix.googleCanonical || '—'], ['Rastreada como', ix.crawledAs || '—']].map(([a, b]) => [h('dt', a), h('dd', b)])),
        (d.inspectionResult || {}).inspectionResultLink ? h('a.btn.btn--sm', { href: d.inspectionResult.inspectionResultLink, target: '_blank', rel: 'noopener' }, icon('external'), 'Ver en Search Console (y solicitar indexación)') : null);
    } catch (e) { put(clear(out), errorBox(e)); }
    btn.disabled = false;
  };
  return card('¿Está indexada esta página?', `Inspección de URL de Search Console en ${base.replace(/^https?:\/\//, '')}.`, h('div', h('div.row.ga-inline', sel, h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: (e) => run(e.currentTarget) }, icon('search'), 'Inspeccionar')), out));
}
function sitemapCard() {
  const box = h('div', loading('Leyendo sitemaps…'));
  const feed = `${scBase()}/sitemap.xml`;
  const load = () => gq('sc.sitemaps').then((d) => {
    const list = d.sitemap || [];
    put(clear(box), list.length ? h('ul.ga-maps', list.map((m) => h('li', h('div', h('strong', m.path.replace(/^https?:\/\/[^/]+/, '')), h('span.muted.small', `Enviado ${m.lastSubmitted ? new Date(m.lastSubmitted).toLocaleDateString('es-EC') : '—'} · leído ${m.lastDownloaded ? new Date(m.lastDownloaded).toLocaleDateString('es-EC') : 'pendiente'}`)), m.errors > 0 ? h('span.ga-pill.ga-pill--err', `${m.errors} errores`) : m.isPending ? h('span.ga-pill', 'Pendiente') : h('span.ga-pill.ga-pill--ok', `${num(((m.contents || [])[0] || {}).submitted || 0)} URLs`)))) : h('p.muted.small', 'Aún no hay sitemaps enviados a Google.'),
      h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: async (e) => { e.currentTarget.disabled = true; try { await gq('sc.sitemap.submit', { feed }); toast('Sitemap enviado a Google.'); load(); } catch (er) { toast(er.message, 'error', 9000); e.target.disabled = false; } } }, icon('upload'), list.some((m) => m.path === feed) ? 'Volver a enviar sitemap.xml' : 'Enviar sitemap.xml a Google'));
  }).catch((e) => put(clear(box), errorBox(e)));
  load();
  return card('Sitemap', `Ayuda a Google a descubrir todas tus páginas (${feed.replace(/^https?:\/\//, '')}).`, box);
}

/* ---------- PageSpeed Insights (llamada pública desde el navegador) ---------- */
function speedCard() {
  const routes = listRoutes(state.draft || {});
  const sel = h('select.input.input--sm', routes.slice(0, 60).map((r) => h('option', { value: pageUrl(r) }, r === 'index.html' ? '/ (inicio)' : `/${r}`)));
  let strategy = 'mobile';
  const strat = h('div.tabs.tabs--sm', [['mobile', 'Móvil'], ['desktop', 'Ordenador']].map(([k, l]) => h(`button.tab${k === strategy ? '.is-active' : ''}`, { type: 'button', onclick: (e) => { strategy = k; [...strat.children].forEach((b) => b.classList.toggle('is-active', b === e.currentTarget)); } }, l)));
  const out = h('div.ga-speed', h('p.muted.small', 'Mide la velocidad real (Core Web Vitals de usuarios de Chrome) y de laboratorio. Tarda unos 20–40 segundos.'));
  const run = async (btn) => {
    btn.disabled = true;
    put(clear(out), loading('Analizando con PageSpeed Insights…'));
    try {
      const u = `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(sel.value)}&strategy=${strategy}&category=performance&category=accessibility&category=best-practices&category=seo&locale=es`;
      const res = await fetch(u);
      const d = await res.json();
      if (!res.ok) throw new Error(res.status === 429 ? 'PageSpeed está saturado en este momento (cuota pública). Inténtalo en unos minutos.' : ((d.error || {}).message || `Error ${res.status}`));
      const L = d.lighthouseResult || {};
      const cats = L.categories || {};
      const A = L.audits || {};
      const ring = (label, c) => { const s = Math.round(((c || {}).score || 0) * 100); const k = s >= 90 ? 'ok' : s >= 50 ? 'warn' : 'err'; return h(`div.ga-ring.ga-ring--${k}`, h('div', { style: `--v:${s}` }, h('strong', String(s))), h('span', label)); };
      const field = (d.loadingExperience || {}).metrics || {};
      const F = [['LARGEST_CONTENTFUL_PAINT_MS', 'LCP', (v) => `${dec(v / 1000)} s`], ['INTERACTION_TO_NEXT_PAINT', 'INP', (v) => `${num(v)} ms`], ['CUMULATIVE_LAYOUT_SHIFT_SCORE', 'CLS', (v) => dec(v / 100, 2)]];
      const CAT = { FAST: ['ok', 'Bueno'], AVERAGE: ['warn', 'Mejorable'], SLOW: ['err', 'Malo'] };
      const opp = Object.values(A).filter((a) => a.details && a.details.type === 'opportunity' && a.score !== null && a.score < 0.9).sort((x, y) => (y.details.overallSavingsMs || 0) - (x.details.overallSavingsMs || 0)).slice(0, 5);
      put(clear(out), 
        h('div.ga-rings', ring('Rendimiento', cats.performance), ring('Accesibilidad', cats.accessibility), ring('Buenas prácticas', cats['best-practices']), ring('SEO', cats.seo)),
        h('h3.ga-sub', 'Usuarios reales (últimos 28 días)'),
        Object.keys(field).length ? h('div.ga-cwv', F.map(([k, l, f]) => { const m = field[k]; if (!m) return null; const [c, t] = CAT[m.category] || ['warn', '—']; return h(`div.ga-cwv__item.ga-cwv--${c}`, h('span', l), h('strong', f(m.percentile)), h('small', t)); })) : h('p.muted.small', 'Google aún no tiene suficientes visitas reales de esta página; abajo están los datos de laboratorio.'),
        h('h3.ga-sub', 'Laboratorio'),
        h('dl.ga-dl', [['first-contentful-paint', 'Primer contenido (FCP)'], ['largest-contentful-paint', 'Mayor contenido (LCP)'], ['total-blocking-time', 'Bloqueo total (TBT)'], ['cumulative-layout-shift', 'Cambio de diseño (CLS)'], ['speed-index', 'Índice de velocidad']].map(([k, l]) => [h('dt', l), h('dd', (A[k] || {}).displayValue || '—')])),
        opp.length ? h('div', h('h3.ga-sub', 'Oportunidades de mejora'), h('ul.ga-opps', opp.map((a) => h('li', h('strong', a.title), a.details.overallSavingsMs ? h('span.muted.small', ` · ahorro estimado ${dec(a.details.overallSavingsMs / 1000)} s`) : null)))) : null,
        h('a.btn.btn--sm', { href: `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(sel.value)}&form_factor=${strategy}`, target: '_blank', rel: 'noopener' }, icon('external'), 'Informe completo'));
    } catch (e) { put(clear(out), errorBox(e)); }
    btn.disabled = false;
  };
  return card('Velocidad del sitio', 'PageSpeed Insights de Google: Core Web Vitals y puntuaciones.', h('div', h('div.row.ga-inline', sel, strat, h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: (e) => run(e.currentTarget) }, icon('rocket'), 'Medir')), out));
}

/* ---------- acciones rápidas ---------- */
function actionsCard() {
  const site = siteBase();
  const A = [
    ['Informes de Analytics', 'Todos los informes y exploraciones.', gaLink('reports/intelligenthome'), 'activity'],
    ['Tiempo real', 'Quién está en el sitio ahora mismo.', gaLink('realtime/overview'), 'eye'],
    ['Eventos y conversiones', 'Gestiona eventos clave.', gaLink('admin/events'), 'star'],
    ['Search Console', 'Rendimiento, indexación y errores.', conn.scSite ? scLink() : 'https://search.google.com/search-console', 'search'],
    ['Probar la etiqueta', 'Tag Assistant de Google.', `https://tagassistant.google.com/?url=${encodeURIComponent(site)}`, 'code'],
    ['Resultados enriquecidos', 'Valida los datos estructurados.', `https://search.google.com/test/rich-results?url=${encodeURIComponent(site)}`, 'sparkles'],
    ['PageSpeed web', 'Informe completo de velocidad.', `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(site)}`, 'rocket'],
    ['Ajustes de la etiqueta', 'ID G-, eventos y texto de cookies.', '#/ajustes/analitica', 'settings'],
  ];
  return card('Acciones', 'Atajos a las herramientas de Google para tu sitio.', h('div.ga-actions', A.map(([t, d, href, ic]) => h('a.ga-action', { href, target: href.startsWith('#') ? null : '_blank', rel: href.startsWith('#') ? null : 'noopener' }, icon(ic), h('span', h('strong', t), h('small.muted', d))))));
}

/* Estadística propia del CMS (sin cookies): sirve de referencia y funciona sin Google */
function ownStats() {
  const box = h('div', loading('Cargando…'));
  api('/api/admin/stats?days=30').then((s) => {
    put(clear(box), h('div.ga-own', h('div', h('strong.ga-kpi__value', num(s.total)), h('span.muted.small', 'vistas en 30 días')), (s.topPages || []).length ? bars(s.topPages.slice(0, 6), { label: (r) => r.path, value: (r) => r.views, href: (r) => r.path }) : h('p.muted.small', 'Sin visitas registradas todavía.')),
      h('p.muted.small', 'Cuenta todas las vistas de página sin cookies ni datos personales. Google Analytics solo cuenta a quienes aceptan «Estadísticas», por eso sus cifras suelen ser menores.'));
  }).catch((e) => put(clear(box), h('p.muted.small', e.message)));
  return card('Medición propia del CMS', 'Contador anónimo del servidor, siempre activo.', box);
}

function setupHero() {
  return h('section.card.ga-hero', h('div', h('span.ga-hero__badge', icon('activity'), 'Google Analytics · Search Console · PageSpeed'), h('h2', 'Conecta Google para ver tus informes aquí'),
    h('p', 'Verás visitantes, sesiones, páginas más vistas, canales, dispositivos, países, conversiones de formularios, búsquedas en Google y velocidad, sin salir del CMS. La conexión usa una cuenta de servicio con el acceso que tú le des en Analytics y Search Console; la clave se guarda en el servidor y nunca se muestra.'),
    h('div.row', h('a.btn.btn--primary', { href: '#/analitica/conexion' }, 'Empezar la conexión'), h('a.btn', { href: '#/ajustes/analitica' }, 'Ajustes de la etiqueta'))),
  h('div.ga-hero__art', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 160 120"><rect x="10" y="70" width="22" height="40" rx="4"/><rect x="42" y="50" width="22" height="60" rx="4"/><rect x="74" y="30" width="22" height="80" rx="4"/><rect x="106" y="12" width="22" height="98" rx="4"/><path d="M8 60 L52 40 L86 22 L140 6" fill="none" stroke-width="4"/></svg>' }));
}

/* ============================================================
   CONEXIÓN Y AJUSTES
   ============================================================ */
function connectionView(body) {
  const step = (n, title, done, ...content) => h(`section.card.ga-step${done ? '.is-done' : ''}`, h('div.ga-step__head', h('span.ga-step__n', done ? icon('check') : String(n)), h('h2', title)), h('div.ga-step__body', ...content));
  const link = (href, t) => h('a', { href, target: '_blank', rel: 'noopener' }, t);
  const c = conn;

  /* 1 · crear la cuenta de servicio */
  const s1 = step(1, 'Crea una cuenta de servicio en Google Cloud', c.connected,
    h('ol.ga-howto',
      h('li', 'Entra en ', link('https://console.cloud.google.com/projectcreate', 'Google Cloud'), ' con tu cuenta de Google y crea un proyecto (por ejemplo «elemente-analitica»). Es gratis y no necesita tarjeta.'),
      h('li', 'Activa estas APIs en el proyecto: ', link('https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com', 'Google Analytics Data API'), ', ', link('https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com', 'Google Analytics Admin API'), ' y ', link('https://console.cloud.google.com/apis/library/searchconsole.googleapis.com', 'Google Search Console API'), '.'),
      h('li', 'Ve a ', link('https://console.cloud.google.com/iam-admin/serviceaccounts', 'IAM → Cuentas de servicio'), ', pulsa «Crear cuenta de servicio», ponle un nombre y termina (no necesita roles del proyecto).'),
      h('li', 'Abre la cuenta creada → pestaña «Claves» → «Agregar clave» → «Crear clave nueva» → JSON. Se descargará un archivo .json.')));

  /* 2 · subir la clave */
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const paste = h('textarea.input.input--code', { rows: 4, placeholder: '{ "type": "service_account", ... }', spellcheck: 'false', autocomplete: 'off' });
  const send = async (raw, btn) => {
    if (!String(raw || '').trim()) { toast('Elige el archivo .json o pega su contenido.', 'error'); return; }
    btn.disabled = true;
    try { await api('/api/admin/google/connect', { method: 'POST', body: { key: String(raw) } }); paste.value = ''; cache.clear(); toast('Cuenta de servicio conectada.'); await loadConn(true); clear(body); connectionView(body); }
    catch (e) { toast(e.message, 'error', 9000); }
    btn.disabled = false;
  };
  file.onchange = async () => { const f = file.files[0]; if (f) send(await f.text(), upBtn); file.value = ''; };
  const upBtn = h('button.btn.btn--primary', { type: 'button', onclick: () => file.click() }, icon('upload'), c.connected ? 'Reemplazar clave (.json)' : 'Subir archivo .json');
  const s2 = step(2, 'Sube la clave JSON', c.connected,
    c.connected ? h('div.ga-conn', icon('key'), h('div', h('strong', c.email), h('span.muted.small', `Proyecto ${c.project || '—'} · conectado ${c.connectedAt ? new Date(c.connectedAt).toLocaleString('es-EC') : ''}${c.by ? ` por ${c.by}` : ''}`)), h('button.btn.btn--sm', { type: 'button', onclick: () => navigator.clipboard.writeText(c.email).then(() => toast('Correo copiado.')) }, icon('copy'), 'Copiar correo')) : null,
    h('p.muted.small', 'La clave se comprueba con Google y se guarda solo en el servidor (base de datos del CMS). No se muestra de nuevo, no se incluye en las copias de migración y puedes revocarla cuando quieras en Google Cloud.'),
    h('div.row', upBtn, file),
    h('details.ga-paste', h('summary', 'o pega el contenido del archivo'), paste, h('button.btn.btn--sm', { type: 'button', onclick: (e) => send(paste.value, e.currentTarget) }, 'Conectar')));

  /* 3 · dar acceso */
  const s3 = step(3, 'Da acceso a la cuenta de servicio', !!(c.propertyId && c.scSite),
    c.connected ? h('p', 'Agrega este correo como usuario: ', h('code.ga-code', c.email)) : h('p.muted', 'Primero sube la clave para ver el correo de la cuenta de servicio.'),
    h('ul.ga-howto',
      h('li', h('strong', 'Google Analytics: '), 'Administrar → Gestión de acceso a la propiedad → «+» → Agregar usuarios → pega el correo → rol «Lector». Usa «Editor» si quieres marcar eventos clave desde aquí.'),
      h('li', h('strong', 'Search Console: '), link('https://search.google.com/search-console/users', 'Configuración → Usuarios y permisos'), ' → Agregar usuario → pega el correo → permiso «Completo» (necesario para enviar sitemaps).')));

  /* 4 · elegir propiedad y sitio */
  const pick = h('div', c.connected ? loading('Buscando tus propiedades y sitios…') : h('p.muted', 'Disponible al conectar la cuenta de servicio.'));
  const s4 = step(4, 'Elige la propiedad de Analytics y el sitio de Search Console', !!(c.propertyId && c.scSite), pick);
  if (c.connected) fillPick(pick);

  /* 5 · etiqueta del sitio */
  const tag = h('div', h('p.muted', 'Comprueba que el sitio envía datos a la misma propiedad.'));
  const s5 = step(5, 'Etiqueta de Google Analytics en el sitio', tagOk(), tag);
  if (c.connected && c.propertyId) fillTag(tag);

  put(body, h('div.ga-steps', s1, s2, s3, s4, s5),
    c.connected ? h('section.card.ga-danger', h('div', h('h2', 'Desconectar Google'), h('p.muted.small', 'Borra la clave y la configuración del servidor. La etiqueta del sitio (ID G-) sigue funcionando; se gestiona en Ajustes → Google Analytics.')),
      h('button.btn.btn--danger', { type: 'button', onclick: async () => { if (!(await confirmDialog('Desconectar Google', 'Se borrará la clave de la cuenta de servicio de este servidor. El panel dejará de mostrar datos de Google hasta que vuelvas a conectarla.', { okLabel: 'Desconectar', danger: true }))) return; await api('/api/admin/google/disconnect', { method: 'POST' }); cache.clear(); toast('Google desconectado.'); await loadConn(true); clear(body); connectionView(body); } }, 'Desconectar')) : null);
}
function tagOk() { const A = S().analytics || {}; return !!(A.enabled && /^G-[A-Z0-9]{4,15}$/i.test(String(A.gaId || '').trim())); }

async function fillPick(box) {
  const [acc, sites] = await Promise.allSettled([gq('ga.accounts'), gq('sc.sites')]);
  const props = [];
  if (acc.status === 'fulfilled') (acc.value.accountSummaries || []).forEach((a) => (a.propertySummaries || []).forEach((p) => props.push({ id: String(p.property || '').split('/')[1], name: p.displayName, account: a.displayName })));
  const siteList = sites.status === 'fulfilled' ? (sites.value.siteEntry || []).filter((s) => s.permissionLevel !== 'siteUnverifiedUser') : [];
  const pSel = h('select.input', h('option', { value: '' }, props.length ? 'Elige una propiedad…' : 'Sin propiedades visibles'), props.map((p) => h('option', { value: p.id, selected: p.id === conn.propertyId }, `${p.name} · ${p.account} (${p.id})`)));
  const pMan = h('input.input', { placeholder: 'o escribe el ID numérico de la propiedad', value: props.some((p) => p.id === conn.propertyId) ? '' : conn.propertyId || '', inputmode: 'numeric' });
  const host = (() => { try { return new URL(siteBase()).hostname.replace(/^www\./, ''); } catch (e) { return ''; } })();
  const sSel = h('select.input', h('option', { value: '' }, siteList.length ? 'Elige un sitio…' : 'Sin sitios visibles'), siteList.map((s) => h('option', { value: s.siteUrl, selected: s.siteUrl === conn.scSite || (!conn.scSite && host && s.siteUrl.includes(host)) }, `${s.siteUrl}${s.permissionLevel ? ` · ${{ siteOwner: 'propietario', siteFullUser: 'completo', siteRestrictedUser: 'restringido' }[s.permissionLevel] || s.permissionLevel}` : ''}`)));
  const sMan = h('input.input', { placeholder: 'o escribe https://tudominio.com/ o sc-domain:tudominio.com', value: siteList.some((s) => s.siteUrl === conn.scSite) ? '' : conn.scSite || '' });
  const save = async (btn) => {
    const pid = pMan.value.trim() || pSel.value;
    const p = props.find((x) => x.id === pid) || {};
    btn.disabled = true;
    try { await api('/api/admin/google/connect', { method: 'POST', body: { propertyId: pid, propertyName: p.name || '', account: p.account || '', scSite: sMan.value.trim() || sSel.value } }); cache.clear(); toast('Conexión guardada.'); await loadConn(true); location.hash = '#/analitica'; }
    catch (e) { toast(e.message, 'error', 9000); btn.disabled = false; }
  };
  put(clear(box), 
    acc.status === 'rejected' ? h('p.ga-warn', `Analytics: ${acc.reason.message}`) : !props.length ? h('p.ga-warn', 'La cuenta de servicio aún no ve ninguna propiedad. Revisa el paso 3 (puede tardar unos minutos) o escribe el ID de la propiedad.') : null,
    h('div.field', h('label', 'Propiedad de Google Analytics 4'), pSel, pMan),
    sites.status === 'rejected' ? h('p.ga-warn', `Search Console: ${sites.reason.message}`) : !siteList.length ? h('p.ga-warn', 'La cuenta de servicio aún no ve ningún sitio de Search Console. Revisa el paso 3 o escríbelo a mano (opcional).') : null,
    h('div.field', h('label', 'Sitio de Search Console (opcional)'), sSel, sMan),
    h('div.row', h('button.btn.btn--primary', { type: 'button', onclick: (e) => save(e.currentTarget) }, 'Guardar y ver el panel'), h('button.btn', { type: 'button', onclick: () => { put(clear(box), loading('Buscando…')); fillPick(box); } }, icon('refresh'), 'Buscar de nuevo')));
}

async function fillTag(box) {
  const A = S().analytics || {};
  const current = String(A.gaId || '').trim().toUpperCase();
  let streams = [];
  try { streams = ((await gq('ga.streams')).dataStreams || []).filter((s) => s.webStreamData); }
  catch (e) { put(clear(box), errorBox(e)); return; }
  const ids = streams.map((s) => s.webStreamData.measurementId);
  const match = current && ids.includes(current);
  const use = (id) => { const st = state.draft.settings; st.analytics = { ...(st.analytics || {}), enabled: true, gaId: id }; changed(); toast(`ID ${id} aplicado. Guarda y publica para activarlo en el sitio.`, 'ok', 7000); clear(box); fillTag(box); };
  put(clear(box), 
    h('p', 'En el sitio: ', current ? h('code.ga-code', current) : h('span.muted', 'sin ID'), A.enabled ? '' : h('span.ga-pill', 'desactivada'), match && A.enabled ? h('span.ga-pill.ga-pill--ok', icon('check'), 'coincide con la propiedad') : null),
    streams.length ? h('ul.ga-maps', streams.map((s) => h('li', h('div', h('strong', s.displayName || 'Flujo web'), h('span.muted.small', `${s.webStreamData.measurementId} · ${s.webStreamData.defaultUri || ''}`)), s.webStreamData.measurementId === current && A.enabled ? h('span.ga-pill.ga-pill--ok', 'En uso') : h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: () => use(s.webStreamData.measurementId) }, 'Usar este ID')))) : h('p.ga-warn', 'Esta propiedad no tiene un flujo de datos web. Créalo en Analytics → Administrar → Flujos de datos → Web.'),
    h('p.muted.small', 'Más opciones (eventos, texto de cookies) en ', h('a', { href: '#/ajustes/analitica' }, 'Ajustes → Google Analytics'), '.'));
}

/* Tarjeta resumida para el Escritorio */
export function dashCard() {
  if (!can('settings')) return null;
  const box = h('div', loading('Consultando Google…'));
  const el = h('div.card', h('div.card__head', h('h2', icon('activity'), 'Google Analytics')), box);
  loadConn(true).then(async (c) => {
    if (!c.connected || !c.propertyId) { put(clear(box), h('p.muted.small', 'Conecta Google para ver visitantes, búsquedas y velocidad en el panel de Analítica.'), h('a.btn.btn--sm.btn--primary', { href: '#/analitica' }, 'Configurar')); return; }
    const d = await cached('dash', () => gq('ga.batch', { requests: [{ dateRanges: gaRanges(28), metrics: ['activeUsers', 'sessions', 'keyEvents'].map((name) => ({ name })) }] }));
    const rows = rowsOf((d.reports || [])[0]);
    const cur = rows.find((r) => r._range === 'actual') || {};
    const prev = rows.find((r) => r._range === 'anterior') || {};
    put(clear(box), h('p.muted.small', 'Últimos 28 días'), h('div.dash-ga', [['activeUsers', 'Usuarios'], ['sessions', 'Sesiones'], ['keyEvents', 'Conversiones']].map(([k, l]) => h('div', h('span.muted.small', l), h('strong', num(cur[k] || 0)), delta(cur[k] || 0, prev[k] || 0)))), h('a.btn.btn--sm', { href: '#/analitica' }, 'Ver panel completo'));
  }).catch((e) => put(clear(box), h('p.muted.small', e.message), h('a.btn.btn--sm', { href: '#/analitica' }, 'Abrir Analítica')));
  return el;
}
