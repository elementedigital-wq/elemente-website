/* Elemente CMS — Idiomas: versión en inglés del sitio (/en/…).
   Lista cada texto del sitio en español junto a su traducción al inglés para revisarla o reemplazarla,
   traduce con IA (Workers AI) lo que falta y activa o desactiva el selector de idioma. */
import { h, put, icon, clear, state, can, api, toast, changed, debounce, confirmDialog, plain } from './core.js';
import { collectTexts, UI_EN } from '../i18n.js';
import { fold } from '../seo.js';

const D = () => state.draft;
const I18N = () => {
  const C = D();
  if (!C.i18n || typeof C.i18n !== 'object') C.i18n = { enabled: true, switcher: true };
  const I = C.i18n;
  if (!I.en || typeof I.en !== 'object') I.en = {};
  if (!I.manual || typeof I.manual !== 'object') I.manual = {};
  return I;
};
const PAGE = 40;
const STATUS = {
  missing: ['Sin traducir', 'bad'],
  auto: ['Automática', 'ok'],
  manual: ['Corregida a mano', 'good'],
  default: ['Predeterminada', 'ok'],
};

/* Todos los textos: contenido del sitio + textos fijos de la interfaz */
function buildRows() {
  const I = I18N();
  const rows = collectTexts(D()).map((t) => ({ src: t.src, kind: 'content', places: t.places }));
  const seen = new Set(rows.map((r) => r.src));
  for (const k of Object.keys(UI_EN)) if (!seen.has(k)) rows.push({ src: k, kind: 'ui', places: [{ route: 'index.html', label: 'Interfaz (botones, avisos y formularios)' }] });
  rows.forEach((r) => {
    const own = I.en[r.src];
    r.status = typeof own === 'string' && own.trim() ? (I.manual[r.src] ? 'manual' : r.kind === 'ui' ? 'manual' : 'auto') : r.kind === 'ui' ? 'default' : 'missing';
  });
  return rows;
}
const valueOf = (r) => { const v = I18N().en[r.src]; return typeof v === 'string' && v.trim() ? v : r.kind === 'ui' ? UI_EN[r.src] || '' : ''; };

export function viewI18n(main) {
  if (!can('content')) { put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Tu rol no incluye la edición de contenido.'))); return undefined; }
  const I = I18N();
  let rows = buildRows();
  let shown = PAGE;
  let stop = false;
  const f = { q: '', status: '', place: '' };

  const save = debounce(() => changed(), 350);
  const setText = (r, v, { manual = true } = {}) => {
    const val = String(v || '');
    if (!val.trim() || (r.kind === 'ui' && val.trim() === UI_EN[r.src])) { delete I.en[r.src]; delete I.manual[r.src]; }
    else { I.en[r.src] = val; if (manual) I.manual[r.src] = 1; else delete I.manual[r.src]; }
    r.status = I.en[r.src] ? (manual || r.kind === 'ui' ? 'manual' : 'auto') : r.kind === 'ui' ? 'default' : 'missing';
  };

  /* ---------- ajustes ---------- */
  const toggle = (key, label, help) => h('div.i18n-toggle', h('label.switch', h('input', { type: 'checkbox', checked: I[key] !== false, onchange: (e) => { I[key] = e.target.checked; changed(); paintStats(); } }), h('span.switch__ui'), h('span.switch__text', label)), h('p.field__help', help));
  const settings = h('div.card.i18n-set',
    h('div.i18n-set__langs', h('span.i18n-flag', 'ES'), h('span.muted', 'Español · idioma original (lo que editas en el CMS)'), h('span.i18n-flag.i18n-flag--en', 'EN'), h('span.muted', 'English · versión traducida en /en/')),
    toggle('enabled', 'Publicar la versión en inglés', 'Activa las páginas /en/… y el aviso a Google (hreflang y sitemap).'),
    toggle('switcher', 'Mostrar el selector ES / EN', 'Botón de idioma en la cabecera y en el menú.'),
    h('div.row', { style: { gap: '10px', marginTop: '6px', flexWrap: 'wrap' } },
      h('a.btn.btn--ghost', { href: '/en/?preview=draft', target: '_blank', rel: 'noopener' }, icon('eye'), 'Ver el borrador en inglés'),
      h('a.btn.btn--ghost', { href: '/?preview=draft', target: '_blank', rel: 'noopener' }, icon('eye'), 'Ver en español')));

  const stats = h('div.stats.i18n-stats');
  const paintStats = () => {
    const n = (s) => rows.filter((r) => r.status === s).length;
    const content = rows.filter((r) => r.kind === 'content').length;
    const done = rows.filter((r) => r.kind === 'content' && r.status !== 'missing').length;
    const pct = content ? Math.round((done / content) * 100) : 100;
    put(clear(stats),
      h('div.stat', h('strong', `${pct}%`), h('span', 'del contenido traducido')),
      h('div.stat', h('strong', String(n('missing'))), h('span', 'sin traducir')),
      h('div.stat', h('strong', String(n('manual'))), h('span', 'corregidos a mano')),
      h('div.stat', h('strong', String(rows.length)), h('span', 'textos en total')));
    aiAll.disabled = !n('missing');
    clear(aiAll).append(icon('sparkles'), n('missing') ? `Traducir con IA los ${n('missing')} que faltan` : 'Todo está traducido');
  };

  /* ---------- filtros ---------- */
  const search = h('input.input', { type: 'search', placeholder: 'Buscar en español o inglés…', 'aria-label': 'Buscar textos', oninput: debounce((e) => { f.q = e.target.value; shown = PAGE; paintList(); }, 180) });
  const status = h('select.input', { 'aria-label': 'Estado', onchange: (e) => { f.status = e.target.value; shown = PAGE; paintList(); } },
    h('option', { value: '' }, 'Todos los estados'), h('option', { value: 'missing' }, 'Sin traducir'), h('option', { value: 'auto' }, 'Traducción automática'), h('option', { value: 'manual' }, 'Corregidos a mano'), h('option', { value: 'ui' }, 'Interfaz (textos fijos)'));
  const placeSel = h('select.input', { 'aria-label': 'Página', onchange: (e) => { f.place = e.target.value; shown = PAGE; paintList(); } });
  const paintPlaces = () => {
    const labels = [...new Set(rows.flatMap((r) => r.places.map((p) => p.label)))].sort((a, b) => a.localeCompare(b, 'es'));
    put(clear(placeSel), h('option', { value: '' }, 'Todas las páginas'), labels.map((l) => h('option', { value: l, selected: l === f.place }, l)));
  };
  const aiAll = h('button.btn.btn--primary', { type: 'button', onclick: () => translateMissing() });

  const filtered = () => {
    const q = fold(f.q.trim());
    return rows.filter((r) => {
      if (f.status === 'ui' ? r.kind !== 'ui' : f.status && r.status !== f.status) return false;
      if (f.place && !r.places.some((p) => p.label === f.place)) return false;
      if (q && !fold(r.src).includes(q) && !fold(valueOf(r)).includes(q)) return false;
      return true;
    });
  };

  /* ---------- lista ---------- */
  const list = h('div.i18n-list');
  const more = h('button.btn.btn--ghost', { type: 'button', onclick: () => { shown += PAGE; paintList(); } });
  const count = h('span.muted.small');
  function rowEl(r) {
    const badge = h('span.i18n-badge');
    const paintBadge = () => { const [l, k] = STATUS[r.status]; badge.className = `i18n-badge i18n-badge--${k}`; badge.textContent = l; };
    paintBadge();
    const long = r.src.length > 90 || r.src.includes('\n');
    const ta = h(long ? 'textarea.input.i18n-en' : 'input.input.i18n-en', { type: 'text', rows: long ? Math.min(8, Math.ceil(r.src.length / 80) + 1) : undefined, value: valueOf(r), placeholder: 'Escribe la traducción al inglés…', 'aria-label': `Traducción al inglés de: ${plain(r.src).slice(0, 80)}`, lang: 'en', spellcheck: 'true',
      oninput: (e) => { setText(r, e.target.value); paintBadge(); save(); paintStatsSoon(); } });
    if (long) ta.value = valueOf(r);
    const aiBtn = h('button.btn.btn--sm.btn--ghost', { type: 'button', title: 'Traducir este texto con IA', onclick: async () => {
      aiBtn.disabled = true;
      try {
        const res = await api('/api/admin/i18n/translate', { method: 'POST', body: { texts: [r.src], lang: 'en' } });
        if (!res.ok) throw new Error(res.error || 'No se pudo traducir.');
        const v = (res.translations || {})[r.src];
        if (!v) throw new Error('La IA no devolvió una traducción. Escríbela a mano.');
        setText(r, v, { manual: false }); ta.value = v; paintBadge(); changed(); paintStats();
      } catch (e) { toast(e.message, 'error', 6000); } finally { aiBtn.disabled = false; }
    } }, icon('sparkles'), 'IA');
    const reset = r.kind === 'ui' ? h('button.btn.btn--sm.btn--ghost', { type: 'button', title: 'Volver a la traducción predeterminada', onclick: () => { setText(r, ''); ta.value = valueOf(r); paintBadge(); changed(); paintStats(); } }, 'Restablecer') : null;
    const where = r.places.map((p) => h('a.seo-chip', { href: `/en/${p.route === 'index.html' ? '' : p.route}?preview=draft`, target: '_blank', rel: 'noopener', title: 'Ver esta página en inglés' }, p.label));
    return h('div.i18n-row',
      h('div.i18n-row__head', badge, h('div.i18n-row__where', where), h('div.i18n-row__act', aiBtn, reset)),
      h('div.i18n-row__body',
        h('div.i18n-es', { lang: 'es' }, h('small.muted', 'ES'), h('p', r.src)),
        h('label.i18n-enwrap', h('small.muted', 'EN'), ta)));
  }
  function paintList() {
    const all = filtered();
    clear(list);
    if (!all.length) { list.append(h('div.empty', icon('search'), h('p', 'No hay textos con estos filtros.'))); more.hidden = true; count.textContent = ''; return; }
    all.slice(0, shown).forEach((r) => list.append(rowEl(r)));
    count.textContent = `${Math.min(shown, all.length)} de ${all.length} textos`;
    more.hidden = all.length <= shown;
    more.textContent = `Mostrar ${Math.min(PAGE, all.length - shown)} más`;
  }
  const paintStatsSoon = debounce(paintStats, 300);

  /* ---------- traducción masiva ---------- */
  async function translateMissing() {
    const todo = rows.filter((r) => r.status === 'missing');
    if (!todo.length) return;
    if (!(await confirmDialog('Traducir con IA', `Se traducirán ${todo.length} texto${todo.length > 1 ? 's' : ''} que aún no tienen versión en inglés. Lo que ya corregiste a mano no se toca. Revisa el resultado antes de publicar.`, { okLabel: 'Traducir' }))) return;
    stop = false; aiAll.disabled = true;
    let done = 0; let failed = 0; let lastErr = '';
    for (let i = 0; i < todo.length && !stop; i += 20) {
      const batch = todo.slice(i, i + 20);
      aiAll.textContent = `Traduciendo ${Math.min(i + 20, todo.length)} / ${todo.length}…`;
      try {
        const res = await api('/api/admin/i18n/translate', { method: 'POST', body: { texts: batch.map((r) => r.src), lang: 'en' } });
        if (!res.ok) throw new Error(res.error || 'No se pudo traducir.');
        for (const r of batch) { const v = (res.translations || {})[r.src]; if (v) { setText(r, v, { manual: false }); done++; } else failed++; }
        changed({ silent: true });
      } catch (e) { lastErr = e.message; failed += batch.length; if (/no está disponible/.test(e.message)) break; }
    }
    changed();
    paintStats(); paintList();
    if (done) toast(`${done} textos traducidos. Revísalos y pulsa Publicar.`);
    if (failed) toast(`${failed} sin traducir${lastErr ? `: ${lastErr}` : '.'}`, 'warn', 8000);
  }

  /* ---------- traducciones sin uso ---------- */
  const orphans = () => { const used = new Set(rows.map((r) => r.src)); return Object.keys(I.en).filter((k) => !used.has(k)); };
  const clean = h('button.btn.btn--ghost.btn--sm', { type: 'button', onclick: async () => {
    const o = orphans();
    if (!o.length) return toast('No hay traducciones sin uso.');
    if (!(await confirmDialog('Limpiar traducciones sin uso', `Hay ${o.length} traducciones de textos que ya no existen en el sitio (por ejemplo, porque cambiaste el texto en español). ¿Eliminarlas?`, { okLabel: 'Eliminar', danger: true }))) return;
    o.forEach((k) => { delete I.en[k]; delete I.manual[k]; });
    changed(); toast(`${o.length} traducciones eliminadas.`);
  } }, 'Limpiar traducciones sin uso');

  put(main,
    h('header.vhead', h('div', h('h1', 'Idiomas'), h('p.muted', 'El sitio se edita en español y se publica también en inglés (/en/). Revisa cada traducción y reemplázala si no suena bien; los cambios se aplican al pulsar Publicar.'))),
    h('div.alert', icon('globe'), h('div', h('strong', 'Cómo funciona'), h('p', 'Cada texto en español tiene su versión en inglés. Si cambias un texto en español, aparecerá como «Sin traducir» y, mientras tanto, la página en inglés lo mostrará en español: tradúcelo con IA o escríbelo a mano. Mantén los *asteriscos* alrededor de las palabras destacadas.'))),
    settings, stats,
    h('div.row.i18n-tools', search, status, placeSel, h('span', { style: { flex: '1' } }), aiAll),
    list,
    h('div.row', { style: { justifyContent: 'space-between', marginTop: '14px', alignItems: 'center' } }, count, h('div.row', { style: { gap: '8px' } }, more, clean)));
  paintPlaces(); paintStats(); paintList();
  return () => { stop = true; };
}
