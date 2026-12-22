/* Elemente CMS — vistas del panel. */
import { h, put, icon, clear, state, can, changed, api, toast, modal, confirmDialog, promptDialog, go, fmtDate, timeAgo, fmtSize, pad, plain, clone, download, replaceDraft, emit, saveNow, slugify } from './core.js';
import { renderFields, renderGroups, mediaPicker, uploadFiles, dropzone, thumbUrl } from './fields.js';
import { createPreview } from './preview.js';
import { SECTION_DEFS, COLLECTIONS, PAGES, SETTINGS, COLOR_FIELDS, PALETTES, EFFECTS, TYPO_GROUP } from './schema.js';
import { ICONS as SITE_ICONS, sanitizeSvg, rich, RESERVED } from '../render.js';
import { dashCard } from './views-analytics.js';

const C = () => state.draft;
const routeOf = (r) => (typeof r === 'function' ? r(C()) : r);

/* ---------- piezas comunes ---------- */
function pageHead(title, sub, actions = []) {
  return h('header.vhead', h('div', h('h1', title), sub ? h('p.muted', sub) : null), actions.length ? h('div.vhead__actions', actions) : null);
}
function noAccess(main, perm) {
  put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', `Tu rol no incluye el permiso “${state.permissions[perm] || perm}”. Pide acceso a un super administrador.`)));
}
/* Pantalla dividida: formulario a la izquierda, vista previa a la derecha */
function splitEditor(main, { title, back, sub, panel, route, onSelect, actions = [] }) {
  const preview = createPreview({ route, onSelect });
  const side = h('aside.editor__panel',
    h('div.editor__head', back ? h('button.iconbtn', { type: 'button', title: 'Volver', onclick: () => (typeof back === 'function' ? back() : go(back)) }, icon('left')) : null, h('div.editor__titles', h('h1', title), sub ? h('p.muted', sub) : null), actions.length ? h('div.row', actions) : null),
    h('div.editor__scroll', panel));
  main.classList.add('main--editor');
  put(main, h('div.editor', side, preview.el));
  return { preview, side, destroy: () => { preview.destroy(); main.classList.remove('main--editor'); } };
}

/* ============================================================
   ESCRITORIO
   ============================================================ */
export async function viewDashboard(main) {
  const u = state.user;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const statsBox = h('div.card.card--chart', h('div.card__head', h('h2', 'Visitas · últimos 30 días'), h('span.muted', 'Cargando…')));
  const topBox = h('div.card', h('div.card__head', h('h2', 'Páginas más vistas')));
  const quick = [
    ['Editar portada', 'builder', '/constructor'], ['Nuevo artículo', 'pen', '/contenido/articles/nuevo'], ['Cambiar colores', 'palette', '/apariencia/colores'],
    ['Subir imágenes', 'image', '/medios'], ['Editar menú', 'menu', '/ajustes/navegacion'], ['Crear página', 'page', '/contenido/customPages/nuevo'],
  ];
  const sec = [];
  if (u.mustChange) sec.push(['Cambia la contraseña inicial', 'Tu cuenta usa la clave entregada al crear el CMS.', '/perfil', 'Cambiar ahora']);
  if (!u.hasRecovery) sec.push(['Genera tus códigos de recuperación', 'Te permiten recuperar el acceso si olvidas la contraseña.', '/perfil', 'Generar']);
  if (!state.emailEnabled) sec.push(['Recuperación por correo desactivada', state.platform === 'php' ? 'Activa el envío de correo en Servidor y hosting para recibir enlaces de recuperación y avisos de mensajes.' : 'Opcional: configura RESEND_API_KEY en Cloudflare para recibir enlaces de recuperación y avisos de mensajes por email.', null, null]);
  put(main, 
    pageHead(`${hello}, ${u.name || 'equipo'}`, 'Este es el centro de control de tu sitio web.', [h('a.btn', { href: '/', target: '_blank', rel: 'noopener' }, icon('external'), 'Ver sitio')]),
    h('div.dash',
      h('div.dash__main',
        h('div.kpis',
          kpi('Borrador', state.dirty ? 'Cambios sin publicar' : 'Al día', state.dirty ? 'warn' : 'ok', state.dirty ? 'Publica para mostrarlos en el sitio.' : 'El sitio muestra la última versión.'),
          kpi('Comentarios', String(state.counts.pendingComments || 0), state.counts.pendingComments ? 'warn' : '', 'pendientes de revisión', '/comentarios'),
          kpi('Mensajes', String(state.counts.newMessages || 0), state.counts.newMessages ? 'warn' : '', 'nuevos del formulario', '/mensajes'),
          kpi('Medios', String(state.counts.media || 0), '', 'archivos en la biblioteca', '/medios')),
        statsBox, topBox),
      h('div.dash__side',
        sec.length ? h('div.card.card--security', h('div.card__head', h('h2', icon('shield'), 'Seguridad')), sec.map(([t, d, href, cta]) => h('div.todo', h('div', h('strong', t), h('p.muted', d)), href ? h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: () => go(href) }, cta) : null))) : h('div.card.card--ok', icon('shield'), h('div', h('strong', 'Cuenta protegida'), h('p.muted', 'Contraseña personalizada y códigos de recuperación listos.'))),
        dashCard(),
        h('div.card', h('div.card__head', h('h2', 'Accesos rápidos')), h('div.quick', quick.map(([l, ic, href]) => h('button.quick__btn', { type: 'button', onclick: () => go(href) }, icon(ic), l)))),
        h('div.card.card--tip', h('h2', icon('sparkles'), 'Consejo'), h('p', 'En el constructor puedes hacer clic directamente sobre una sección de la vista previa para editarla. Usa Ctrl + Z para deshacer y Ctrl + S para guardar.')))));
  try {
    const s = await api('/api/admin/stats?days=30');
    clear(statsBox).append(h('div.card__head', h('h2', 'Visitas · últimos 30 días'), h('strong.big', String(s.total))), chart(s.byDay));
    clear(topBox).append(h('div.card__head', h('h2', 'Páginas más vistas')), s.topPages.length ? h('ol.toplist', s.topPages.map((p) => h('li', h('a', { href: p.path, target: '_blank', rel: 'noopener' }, p.path), h('span', `${p.views}`)))) : h('p.muted', 'Aún no hay visitas registradas.'));
  } catch (e) { clear(statsBox).append(h('p.muted', e.message)); }
}
function kpi(label, value, kind, sub, href) {
  return h(`button.kpi${kind ? `.kpi--${kind}` : ''}`, { type: 'button', onclick: href ? () => go(href) : null, disabled: !href }, h('span.kpi__label', label), h('strong.kpi__value', value), h('span.kpi__sub', sub));
}
function chart(rows) {
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); days.push([d, (rows.find((r) => r.day === d) || {}).views || 0]); }
  const max = Math.max(1, ...days.map((d) => d[1]));
  const W = 600, H = 160, bw = W / days.length;
  const bars = days.map(([d, v], i) => `<g><rect x="${i * bw + 2}" y="${H - (v / max) * (H - 20)}" width="${bw - 4}" height="${(v / max) * (H - 20)}" rx="3"><title>${d}: ${v} visitas</title></rect></g>`).join('');
  return h('div.chart', { html: `<svg viewBox="0 0 ${W} ${H + 18}" preserveAspectRatio="none" role="img" aria-label="Visitas por día">${bars}<text x="0" y="${H + 15}">${days[0][0].slice(5)}</text><text x="${W}" y="${H + 15}" text-anchor="end">hoy</text></svg>` });
}

/* ============================================================
   CONSTRUCTOR (inicio y páginas nuevas)
   ============================================================ */
function sectionSummary(s) {
  const d = SECTION_DEFS[s.type] || { label: s.type };
  const t = s.type === 'hero' ? `${(s.slides || []).length} diapositivas` : s.type === 'marquee' ? (s.words || []).slice(0, 3).join(' · ') : plain(s.title || s.text || '');
  return [d.label, t];
}
function sectionBuilder({ sections, route, title, back, sub, header }) {
  return (main) => {
    let selected = null;
    const panel = h('div');
    const ed = splitEditor(main, { title, back, sub, panel, route, onSelect: (i) => select(i) });
    function select(i) { selected = i; paint(); ed.preview.highlight(i); }
    function paint() {
      clear(panel);
      const list = sections();
      if (selected != null && list[selected]) {
        const s = list[selected];
        const def = SECTION_DEFS[s.type];
        panel.append(
          h('button.backlink', { type: 'button', onclick: () => { selected = null; paint(); ed.preview.highlight(null, false); } }, icon('left'), 'Todas las secciones'),
          h('div.sec-head', icon(def.icon), h('div', h('h2', def.label), h('p.muted', def.desc)), h('label.switch', h('input', { type: 'checkbox', checked: s.enabled !== false, onchange: (e) => { s.enabled = e.target.checked; changed(); } }), h('span.switch__ui'), h('span.switch__text', 'Visible'))),
          renderFields(def.fields, s, { onChange: (k) => { if ((def.rerenderOn || []).includes(k)) paint(); } }));
        return;
      }
      if (header) panel.append(header());
      panel.append(h('div.sections-head', h('h2', 'Secciones'), h('span.badge', String(list.length))), h('p.muted.small', 'Arrastra para reordenar. Haz clic en una sección (aquí o en la vista previa) para editarla.'));
      const ul = h('ol.sections');
      list.forEach((s, i) => {
        const [lab, txt] = sectionSummary(s);
        const def = SECTION_DEFS[s.type] || { icon: 'dot' };
        const li = h(`li.section-item${s.enabled === false ? '.is-hidden' : ''}`, { draggable: 'true' },
          h('span.drag', { title: 'Arrastrar' }, icon('drag')),
          h('button.section-item__main', { type: 'button', onclick: () => select(i) }, icon(def.icon), h('span', h('strong', lab), h('small', txt || '—'))),
          h('div.section-item__actions',
            h('button.iconbtn', { type: 'button', title: s.enabled === false ? 'Mostrar' : 'Ocultar', onclick: () => { s.enabled = s.enabled === false; changed(); paint(); } }, icon(s.enabled === false ? 'eyeoff' : 'eye')),
            h('button.iconbtn', { type: 'button', title: 'Subir', disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; changed(); paint(); } }, icon('up')),
            h('button.iconbtn', { type: 'button', title: 'Bajar', disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; changed(); paint(); } }, icon('down')),
            h('button.iconbtn', { type: 'button', title: 'Duplicar', onclick: () => { const cp = clone(s); if (cp.id) cp.id = `${cp.id}-copia`; list.splice(i + 1, 0, cp); changed(); paint(); } }, icon('copy')),
            h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: async () => { if (await confirmDialog('Eliminar sección', `¿Eliminar la sección “${lab}”? Puedes deshacerlo con Ctrl + Z.`, { okLabel: 'Eliminar', danger: true })) { list.splice(i, 1); changed(); paint(); } } }, icon('trash'))));
        li.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(i)); li.classList.add('is-dragging'); });
        li.addEventListener('dragend', () => li.classList.remove('is-dragging'));
        li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('is-over'); });
        li.addEventListener('dragleave', () => li.classList.remove('is-over'));
        li.addEventListener('drop', (e) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (from === i) return; const [m] = list.splice(from, 1); list.splice(i, 0, m); changed(); paint(); });
        ul.append(li);
      });
      panel.append(ul, h('button.btn.btn--primary.btn--block', { type: 'button', onclick: () => addSection(list) }, icon('plus'), 'Añadir sección'));
    }
    function addSection(list) {
      const m = modal({
        title: 'Añadir sección', wide: true,
        body: h('div.palette', Object.entries(SECTION_DEFS).map(([type, d]) => h('button.palette__item', { type: 'button', onclick: () => {
          const s = { id: `${type}-${Date.now().toString(36).slice(-4)}`, enabled: true, ...d.defaults() };
          const at = selected != null ? selected + 1 : list.length;
          list.splice(at, 0, s); changed(); m.close(); select(at);
        } }, icon(d.icon), h('strong', d.label), h('small', d.desc)))),
      });
    }
    paint();
    return () => ed.destroy();
  };
}
export function viewBuilder(main) {
  if (!can('content')) return noAccess(main, 'content');
  return sectionBuilder({ sections: () => C().home.sections, route: 'index.html', title: 'Constructor de inicio', sub: 'Diseña la portada sección por sección.', header: () => h('div.page-settings', renderGroups([{ ...TYPO_GROUP, title: 'Tipografía de toda la portada' }], C().home)) })(main);
}

/* ============================================================
   COLECCIONES (servicios, artículos, exploraciones…)
   ============================================================ */
export function viewCollection(main, { key }) {
  const def = COLLECTIONS[key];
  if (!def) return go('/escritorio');
  if (!can('content')) return noAccess(main, 'content');
  const list = (C()[key] = C()[key] || []);
  const search = h('input.input.input--search', { type: 'search', placeholder: `Buscar ${def.label.toLowerCase()}…`, oninput: () => paint() });
  const grid = h('div.collection');
  put(main, pageHead(def.label, `${list.length} ${list.length === 1 ? def.singular : def.label.toLowerCase()}`, [search, h('button.btn.btn--primary', { type: 'button', onclick: () => go(`/contenido/${key}/nuevo`) }, icon('plus'), `Añadir ${def.singular}`)]), grid);
  function paint() {
    clear(grid);
    const q = search.value.trim().toLowerCase();
    list.forEach((it, i) => {
      const title = plain(it[def.titleKey] || '');
      if (q && !JSON.stringify(it).toLowerCase().includes(q)) return;
      grid.append(h('article.citem',
        def.thumbKey ? h('button.citem__thumb', { type: 'button', onclick: () => go(`/contenido/${key}/${i}`) }, it[def.thumbKey] ? h('img', { src: thumbUrl(it[def.thumbKey]), alt: '', loading: 'lazy' }) : icon(def.icon)) : h('span.citem__num', pad(i + 1)),
        h('button.citem__body', { type: 'button', onclick: () => go(`/contenido/${key}/${i}`) }, h('strong', title || '(sin título)'), h('small', plain(it[def.subKey] || '').slice(0, 110)), (key === 'customPages' || def.status) && it.published === false ? h('span.tag.tag--warn', 'Borrador') : null, def.status && it.featured ? h('span.tag.tag--approved', '★ Destacado') : null),
        h('div.citem__actions',
          def.route && it.slug !== undefined ? h('a.iconbtn', { href: `/${routeOf(() => def.route(it))}`, target: '_blank', rel: 'noopener', title: 'Ver publicado' }, icon('external')) : null,
          h('button.iconbtn', { type: 'button', title: 'Subir', disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; changed(); paint(); } }, icon('up')),
          h('button.iconbtn', { type: 'button', title: 'Bajar', disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; changed(); paint(); } }, icon('down')),
          h('button.iconbtn', { type: 'button', title: 'Duplicar', onclick: () => { const cp = clone(it); if (cp.slug) cp.slug = uniqueSlug(list, `${cp.slug}-copia`); cp[def.titleKey] = `${it[def.titleKey]} (copia)`; list.splice(i + 1, 0, cp); changed(); paint(); toast('Elemento duplicado'); } }, icon('copy')),
          h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: async () => { if (await confirmDialog(`Eliminar ${def.singular}`, `¿Eliminar “${title}”? Se quitará del sitio al publicar.`, { okLabel: 'Eliminar', danger: true })) { list.splice(i, 1); changed(); paint(); } } }, icon('trash')))));
    });
    if (!grid.children.length) grid.append(h('div.empty', icon(def.icon), h('p', q ? 'Sin resultados.' : 'Aún no hay elementos.')));
  }
  paint();
}
function uniqueSlug(list, base) {
  let s = slugify(base) || 'elemento', n = 2;
  const taken = new Set(list.map((x) => x.slug));
  const orig = s;
  while (taken.has(s) || RESERVED.includes(s)) s = `${orig}-${n++}`;
  return s;
}
export function viewCollectionItem(main, { key, index }) {
  const def = COLLECTIONS[key];
  if (!def) return go('/escritorio');
  if (!can('content')) return noAccess(main, 'content');
  const list = (C()[key] = C()[key] || []);
  if (index === 'nuevo') {
    const it = def.newItem(C());
    if (it.slug !== undefined) it.slug = uniqueSlug(list, it.slug);
    list.push(it); changed();
    go(`/contenido/${key}/${list.length - 1}`);
    return;
  }
  const i = Number(index);
  const it = list[i];
  if (!it) return go(`/contenido/${key}`);
  const route = () => (def.route ? def.route(it) : 'index.html');
  if (def.builder) {
    if (!Array.isArray(it.sections)) it.sections = [];
    return sectionBuilder({ sections: () => it.sections, route: route(), title: plain(it.title) || 'Página', back: `/contenido/${key}`, sub: `/${route()}`, header: () => h('div.page-settings', renderGroups(def.groups, it, { onChange: (k) => { if (k === 'slug') { it.slug = uniqueSlugExcept(list, it.slug, i); } } })) })(main);
  }
  const panel = renderGroups(def.groups, it, { onChange: (k) => { if (k === 'slug') { it.slug = uniqueSlugExcept(list, it.slug, i); ed.preview.setRoute(route()); } } });
  const ed = splitEditor(main, { title: plain(it[def.titleKey]) || def.singular, back: `/contenido/${key}`, sub: def.label, panel, route: route() });
  return () => ed.destroy();
}
function uniqueSlugExcept(list, slug, i) {
  let s = slugify(slug) || 'elemento';
  const taken = new Set(list.filter((_, k) => k !== i).map((x) => x.slug));
  const orig = s; let n = 2;
  while (taken.has(s) || RESERVED.includes(s)) s = `${orig}-${n++}`;
  return s;
}

/* Portafolio: filtros y tarjetas extra */
export function viewPortfolio(main) {
  if (!can('content')) return noAccess(main, 'content');
  const P = (C().portfolio = C().portfolio || { filters: [], extras: [] });
  const panel = renderFields([
    { key: 'filters', label: 'Filtros', type: 'list', addLabel: 'Añadir filtro', itemLabel: (f) => f.label || 'Filtro', fields: [{ key: 'label', label: 'Nombre visible', type: 'text' }, { key: 'key', label: 'Clave', type: 'text', slug: true, help: 'Sin espacios. Se usa para asignar exploraciones al filtro.' }], newItem: () => ({ key: 'nuevo', label: 'Nuevo' }) },
    { key: 'extras', label: 'Tarjetas adicionales de la galería', type: 'list', addLabel: 'Añadir tarjeta', itemThumb: 'image', itemLabel: (e) => e.title || 'Tarjeta', fields: [{ key: 'title', label: 'Título', type: 'text' }, { key: 'tag', label: 'Etiqueta', type: 'text' }, { key: 'image', label: 'Imagen', type: 'image' }, { key: 'desc', label: 'Descripción', type: 'textarea' }, { key: 'href', label: 'Enlace', type: 'link' }, { key: 'categories', label: 'Filtros', type: 'tags' }], newItem: () => ({ title: 'Nueva tarjeta', image: 'branding', href: 'universo-creativo.html', categories: '' }) },
  ], P);
  const ed = splitEditor(main, { title: 'Portafolio', sub: 'Filtros y tarjetas extra del universo creativo', panel, route: 'universo-creativo.html' });
  return () => ed.destroy();
}

/* ============================================================
   PÁGINAS FIJAS
   ============================================================ */
export function viewPages(main) {
  if (!can('content')) return noAccess(main, 'content');
  const custom = C().customPages || [];
  put(main, pageHead('Páginas', 'Edita los textos de cada página o crea páginas nuevas con el constructor.', [h('button.btn.btn--primary', { type: 'button', onclick: () => go('/contenido/customPages/nuevo') }, icon('plus'), 'Crear página')]),
    h('div.cards',
      h('button.pcard.pcard--home', { type: 'button', onclick: () => go('/constructor') }, icon('home'), h('strong', 'Inicio'), h('small', 'Constructor visual de secciones')),
      Object.entries(PAGES).map(([k, p]) => h('button.pcard', { type: 'button', onclick: () => go(`/paginas/${k}`) }, icon('page'), h('strong', p.label), h('small', `/${routeOf(p.route)}`))),
      custom.map((p, i) => h('button.pcard.pcard--custom', { type: 'button', onclick: () => go(`/contenido/customPages/${i}`) }, icon('builder'), h('strong', p.title), h('small', `/${p.slug}.html${p.published === false ? ' · borrador' : ''}`)))));
}
export function viewPage(main, { key }) {
  const def = PAGES[key];
  if (!def) return go('/paginas');
  if (!can('content')) return noAccess(main, 'content');
  const obj = (C().pages[key] = C().pages[key] || {});
  const panel = h('div', def.help ? h('p.note', def.help) : null, renderGroups(def.groups, obj), def.extra ? h('p.note', def.extra) : null);
  const ed = splitEditor(main, { title: def.label, back: '/paginas', sub: `/${routeOf(def.route)}`, panel, route: routeOf(def.route) });
  return () => ed.destroy();
}

/* ============================================================
   AJUSTES
   ============================================================ */
export function viewSettings(main, { key }) {
  const def = SETTINGS[key];
  if (!def) return go('/ajustes/sitio');
  if (!can('settings')) return noAccess(main, 'settings');
  const panel = h('div', def.help ? h('p.note', def.help) : null, renderGroups(def.groups, C().settings));
  if (def.extraHome) panel.append(renderGroups([{ title: 'Portada (SEO)', fields: [{ key: 'seoTitle', label: 'Título de la portada', type: 'text' }, { key: 'seoDescription', label: 'Descripción de la portada', type: 'textarea', counter: 160 }, { key: 'h1', label: 'Encabezado principal (H1, oculto visualmente)', type: 'text' }] }], C().home));
  const ed = splitEditor(main, { title: def.label, sub: 'Ajustes', panel, route: routeOf(def.route) });
  return () => ed.destroy();
}

/* ============================================================
   APARIENCIA
   ============================================================ */
export function viewAppearance(main, { key }) {
  const perm = key === 'logo' ? 'settings' : 'design';
  if (!can(perm)) return noAccess(main, perm);
  const T = (C().theme = C().theme || {});
  const panel = h('div');
  const views = {
    colores: ['Colores', () => {
      T.colors = T.colors || {};
      const fields = renderFields(COLOR_FIELDS.map(([k, l, help]) => ({ key: k, label: l, type: 'color', help })), T.colors);
      return [h('h3.subhead', 'Paletas prediseñadas'), h('div.palettes', PALETTES.map((p) => h('button.palette-card', { type: 'button', onclick: () => { Object.assign(T.colors, p.colors); changed(); rerender(); toast(`Paleta “${p.name}” aplicada`); } }, h('span.palette-card__sw', Object.values(p.colors).slice(0, 6).map((c) => h('i', { style: { background: c } }))), h('span', p.name)))), h('h3.subhead', 'Personalizar'), fields];
    }],
    estilo: ['Estilo del sitio', () => [h('p.note', 'Creative Lab: interfaz oscura modular con titulares anchos (Monument Extended), HUD, glitch y apariciones por paneles. Clásico: el diseño anterior con secciones claras y oscuras. Los efectos se ajustan en «Efectos y animaciones».'), renderFields([{ key: 'style', label: 'Estilo visual', type: 'select', options: [['lab', 'Creative Lab (oscuro, futurista)'], ['classic', 'Clásico (claro y oscuro)']] }], new Proxy(T, { get: (o, k) => (k === 'style' ? o.style || 'classic' : o[k]), set: (o, k, v) => { o[k] = v; return true; } }))]],
    tipografia: ['Tipografía', () => {
      T.fonts = T.fonts || {};
      return [renderFields([{ key: 'display', label: 'Titulares', type: 'font' }, { key: 'body', label: 'Texto', type: 'font' }, { key: 'accent', label: 'Énfasis (palabras destacadas)', type: 'font' }, { key: 'accentItalic', label: 'Énfasis en cursiva', type: 'toggle' }, { key: 'mono', label: 'Etiquetas y datos (monoespaciada)', type: 'font' }], T.fonts),
        renderFields([{ key: 'typeScale', label: 'Tamaño de titulares', type: 'range', min: 0.75, max: 1.3, step: 0.05, unit: '×' }, { key: 'headingWeight', label: 'Grosor de titulares', type: 'range', min: 300, max: 800, step: 100 }, { key: 'headingTracking', label: 'Espaciado entre letras', type: 'range', min: -0.08, max: 0.04, step: 0.005, unit: 'em' }], T)];
    }],
    botones: ['Botones y formas', () => {
      T.buttons = T.buttons || {}; T.radius = T.radius || {};
      const styles = [['pill', 'Píldora'], ['rounded', 'Redondeado'], ['square', 'Recto']];
      const pick = h('div.btn-styles', styles.map(([k, l]) => h(`button.btn-style${(T.buttons.style || 'pill') === k ? '.is-active' : ''}`, { type: 'button', onclick: () => { T.buttons.style = k; changed(); rerender(); } }, h(`span.btn-style__demo.btn-style__demo--${k}`, 'Hablemos ↗'), h('small', l))));
      return [h('h3.subhead', 'Estilo de botón'), pick, renderFields([{ key: 'size', label: 'Altura del botón', type: 'range', min: 44, max: 68, unit: 'px' }, { key: 'uppercase', label: 'Texto en mayúsculas', type: 'toggle' }, { key: 'showIcon', label: 'Mostrar círculo con flecha', type: 'toggle' }], T.buttons),
        h('h3.subhead', 'Esquinas'), renderFields([{ key: 'card', label: 'Tarjetas e imágenes', type: 'range', min: 0, max: 40, unit: 'px' }, { key: 'large', label: 'Imágenes grandes', type: 'range', min: 0, max: 60, unit: 'px' }], T.radius)];
    }],
    efectos: ['Efectos y animaciones', () => {
      T.effects = T.effects || {};
      return [h('p.note', 'Las animaciones se desactivan automáticamente para quienes prefieren movimiento reducido. En la vista previa activa “Animaciones” para verlas.'), renderFields(EFFECTS.map(([k, l, help]) => ({ key: k, label: l, help, type: 'toggle' })), new Proxy(T.effects, { get: (o, k) => (o[k] === undefined ? true : o[k]) }))];
    }],
    logo: ['Logo e identidad', () => {
      const L = (C().settings.logo = C().settings.logo || {});
      return [renderFields([{ key: 'main', label: 'Logotipo (sobre fondo oscuro)', type: 'image', help: 'PNG/WebP con fondo transparente. Recomendado 480×116 px.' }, { key: 'retina', label: 'Logotipo para pantallas retina (2×)', type: 'image', help: 'Opcional, 960×232 px.' }, { key: 'alt', label: 'Texto alternativo del logo', type: 'text' }, { key: 'invertOnLight', label: 'Oscurecer el logo sobre secciones claras', type: 'toggle' }, { key: 'isotipo', label: 'Isotipo (transición entre páginas)', type: 'image' }, { key: 'favicon', label: 'Favicon (icono de la pestaña)', type: 'image', help: 'Cuadrado, 32×32 o 64×64 px.' }], L)];
    }],
    iconos: ['Iconos', () => iconManager()],
    css: ['CSS personalizado', () => [h('p.note', 'Para ajustes finos. Se aplica a todo el sitio después de los estilos base. Ejemplo: .hero__title { letter-spacing: -0.02em; }'), renderFields([{ key: 'customCss', label: 'CSS', type: 'code' }], T)]],
  };
  const v = views[key];
  if (!v) return go('/apariencia/colores');
  const rerender = () => { clear(panel); panel.append(...[].concat(v[1]())); };
  rerender();
  const ed = splitEditor(main, { title: v[0], sub: 'Apariencia', panel, route: key === 'iconos' ? 'nosotros.html' : 'index.html' });
  return () => ed.destroy();
}
function iconManager() {
  const icons = (C().icons = C().icons || []);
  const grid = h('div.icon-grid');
  const paint = () => {
    clear(grid);
    Object.entries(SITE_ICONS).forEach(([id, svg]) => grid.append(h('div.icon-tile', h('span.icon-tile__svg', { html: `<svg viewBox="0 0 24 24">${svg}</svg>` }), h('small', id))));
    icons.forEach((it, i) => grid.append(h('div.icon-tile.icon-tile--custom', h('span.icon-tile__svg', { html: `<svg viewBox="0 0 24 24">${sanitizeSvg(it.svg)}</svg>` }), h('small', it.label || it.id), h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: () => { icons.splice(i, 1); changed(); paint(); } }, icon('trash')))));
  };
  paint();
  const add = async () => {
    const svg = await promptDialog('Añadir icono SVG', 'Pega el código SVG (idealmente de 24×24 con trazo). Se eliminará cualquier script.', '', { multiline: true, okLabel: 'Añadir' });
    if (!svg) return;
    const inner = sanitizeSvg(svg).trim();
    if (!inner) { toast('No se encontró contenido SVG válido.', 'error'); return; }
    const label = (await promptDialog('Nombre del icono', 'Nombre', 'mi-icono')) || 'icono';
    icons.push({ id: `custom-${slugify(label)}-${Date.now().toString(36).slice(-3)}`, label, svg: inner });
    changed(); paint();
  };
  return [h('p.note', 'Los iconos se usan en divisiones, diferenciadores y en la sección “Características”. Los personalizados se dibujan con el color del texto (usa stroke="currentColor").'), h('button.btn.btn--primary', { type: 'button', onclick: add }, icon('plus'), 'Añadir icono SVG'), grid];
}

/* ============================================================
   MEDIOS
   ============================================================ */
export async function viewMedia(main) {
  const grid = h('div.media-grid');
  const status = h('p.muted');
  const opt = h('input', { type: 'checkbox', checked: true });
  const filter = h('select.input', { onchange: () => paint() }, h('option', { value: '' }, 'Todos'), h('option', { value: 'image/' }, 'Imágenes'), h('option', { value: 'video/' }, 'Vídeos'), h('option', { value: 'application/pdf' }, 'PDF'));
  put(main, pageHead('Biblioteca de medios', 'Sube imágenes y úsalas en cualquier parte del sitio.', [filter]),
    can('media') ? h('div.upload-row', dropzone(async (files) => { await uploadFiles(files, { optimize: opt.checked, onProgress: (i, n, name) => (status.textContent = `Subiendo ${i}/${n}: ${name}…`) }); status.textContent = ''; toast('Archivos subidos'); paint(); }), h('label.check', opt, h('span', 'Optimizar automáticamente (WebP, máx. 2400 px)')), status) : null,
    grid);
  async function paint() {
    clear(grid).append(h('p.muted', 'Cargando…'));
    try { state.media = (await api('/api/admin/media')).items; } catch (e) { clear(grid).append(h('p.error', e.message)); return; }
    clear(grid);
    const items = state.media.filter((m) => !filter.value || m.type.startsWith(filter.value));
    if (!items.length) grid.append(h('div.empty', icon('image'), h('p', 'No hay archivos todavía.')));
    items.forEach((m) => grid.append(h('button.media-item', { type: 'button', onclick: () => details(m) }, m.type.startsWith('image/') ? h('img', { src: `/media/${m.id}`, alt: m.alt || '', loading: 'lazy' }) : h('span.media-item__file', icon('page'), m.type.split('/')[1]), h('span.media-item__name', m.name))));
  }
  function details(m) {
    const url = `${location.origin}/media/${m.id}`;
    const alt = h('input.input', { value: m.alt || '' });
    modal({
      title: m.name, wide: true,
      body: h('div.media-detail',
        m.type.startsWith('image/') ? h('img', { src: `/media/${m.id}`, alt: '' }) : h('a.btn', { href: `/media/${m.id}`, target: '_blank' }, 'Abrir archivo'),
        h('div.media-detail__info',
          h('dl', h('dt', 'Tipo'), h('dd', m.type), h('dt', 'Tamaño'), h('dd', fmtSize(m.size)), m.width ? [h('dt', 'Dimensiones'), h('dd', `${m.width} × ${m.height} px`)] : null, h('dt', 'Subido'), h('dd', fmtDate(m.created))),
          h('label.field', h('span.field__label', 'Texto alternativo (accesibilidad y SEO)'), alt),
          h('label.field', h('span.field__label', 'Ruta para usar en el sitio'), h('div.input-group', h('input.input', { value: `/media/${m.id}`, readonly: true }), h('button.mini', { type: 'button', onclick: () => { navigator.clipboard.writeText(url); toast('Enlace copiado'); } }, icon('copy'), 'Copiar'))))),
      actions: [
        ...(can('media') ? [{ label: 'Eliminar', danger: true, onClick: async () => { if (!(await confirmDialog('Eliminar archivo', 'Si este archivo se usa en el sitio, dejará de verse. ¿Continuar?', { okLabel: 'Eliminar', danger: true }))) return false; await api(`/api/admin/media/${m.id}`, { method: 'DELETE' }); toast('Archivo eliminado'); paint(); } }] : []),
        { label: 'Guardar', primary: true, onClick: async () => { if (can('media')) { await api(`/api/admin/media/${m.id}`, { method: 'PATCH', body: { alt: alt.value } }); toast('Guardado'); paint(); } } },
      ],
    });
  }
  paint();
}

/* ============================================================
   COMENTARIOS
   ============================================================ */
export async function viewComments(main, params, query) {
  if (!can('comments')) return noAccess(main, 'comments');
  let status = query.estado || 'pending';
  const tabs = h('div.tabs');
  const list = h('div.comments-admin');
  const CS = C().settings.comments || {};
  put(main, pageHead('Comentarios', CS.enabled ? (CS.moderation !== false ? 'Los comentarios nuevos esperan tu aprobación.' : 'Los comentarios se publican al instante.') : 'Los comentarios están desactivados en Ajustes → Comentarios.', [h('button.btn', { type: 'button', onclick: () => go('/ajustes/comentarios') }, icon('settings'), 'Ajustes')]), tabs, list);
  const titleOf = (slug) => ((C().articles || []).find((a) => a.slug === slug) || {}).title || slug;
  async function paint() {
    clear(tabs).append(...[['pending', 'Pendientes'], ['approved', 'Aprobados'], ['spam', 'Spam'], ['all', 'Todos']].map(([k, l]) => h(`button.tab${k === status ? '.is-active' : ''}`, { type: 'button', onclick: () => { status = k; paint(); } }, l)));
    clear(list).append(h('p.muted', 'Cargando…'));
    let items;
    try { items = (await api(`/api/admin/comments?status=${status}`)).items; } catch (e) { clear(list).append(h('p.error', e.message)); return; }
    clear(list);
    if (!items.length) list.append(h('div.empty', icon('chat'), h('p', 'No hay comentarios en esta bandeja.')));
    items.forEach((c) => {
      const replyBox = h('div.reply', { hidden: true }, h('textarea.input', { rows: 3, placeholder: 'Escribe tu respuesta pública…' }), h('div.row', h('button.btn.btn--primary.btn--sm', { type: 'button', onclick: async () => { const t = replyBox.querySelector('textarea').value.trim(); if (!t) return; await api(`/api/admin/comments/${c.id}/reply`, { method: 'POST', body: { body: t } }); toast('Respuesta publicada'); paint(); } }, 'Publicar respuesta')));
      const act = (s, l) => h('button.btn.btn--sm', { type: 'button', onclick: async () => { await api(`/api/admin/comments/${c.id}`, { method: 'PATCH', body: { status: s } }); toast('Comentario actualizado'); refreshCounts(); paint(); } }, l);
      list.append(h(`article.comment-card.is-${c.status}${c.admin ? '.is-admin' : ''}`,
        h('header', h('span.avatar', (c.name || '?').charAt(0).toUpperCase()), h('div', h('strong', c.name), h('small', [c.email || 'sin correo', ' · ', timeAgo(c.created)])), h('span.tag', { class: `tag--${c.status}` }, { pending: 'Pendiente', approved: 'Aprobado', spam: 'Spam' }[c.status])),
        h('p.comment-card__body', c.body),
        h('a.comment-card__on', { href: `/insights/${c.slug}.html#comentarios`, target: '_blank', rel: 'noopener' }, icon('pen'), titleOf(c.slug)),
        h('div.row',
          c.status !== 'approved' ? act('approved', 'Aprobar') : act('pending', 'Retirar'),
          c.status !== 'spam' ? act('spam', 'Spam') : null,
          !c.admin ? h('button.btn.btn--sm', { type: 'button', onclick: () => { replyBox.hidden = !replyBox.hidden; } }, 'Responder') : null,
          h('button.btn.btn--sm.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Eliminar comentario', 'Se eliminará junto con sus respuestas.', { okLabel: 'Eliminar', danger: true })) { await api(`/api/admin/comments/${c.id}`, { method: 'DELETE' }); refreshCounts(); paint(); } } }, 'Eliminar')),
        replyBox));
    });
  }
  paint();
}
async function refreshCounts() {
  try { const s = await api('/api/admin/stats?days=1'); state.counts = s.counts; emit('counts'); } catch (e) { /* silencioso */ }
}

/* ============================================================
   MENSAJES
   ============================================================ */
export async function viewMessages(main) {
  if (!can('messages')) return noAccess(main, 'messages');
  const list = h('div.inbox');
  const tabs = h('div.tabs');
  let items = [];
  let folder = 'inbox';
  put(main, pageHead('Mensajes', 'Solicitudes recibidas desde el formulario de contacto.', [h('button.btn', { type: 'button', onclick: () => exportCsv() }, icon('download'), 'Exportar CSV')]), tabs, list);
  const svcName = (slug) => ((C().services || []).find((s) => s.slug === slug) || {}).title || slug || '—';
  const labels = { new: 'Nuevo', read: 'Leído', replied: 'Respondido', archived: 'Archivado', spam: 'Spam' };
  async function paint() {
    clear(list).append(h('p.muted', 'Cargando…'));
    let all;
    try { all = (await api('/api/admin/messages')).items; } catch (e) { clear(list).append(h('p.error', e.message)); return; }
    const nSpam = all.filter((m) => m.status === 'spam').length;
    items = all.filter((m) => (folder === 'spam' ? m.status === 'spam' : m.status !== 'spam'));
    clear(tabs).append(...[['inbox', 'Bandeja'], ['spam', `Spam${nSpam ? ` (${nSpam})` : ''}`]].map(([k, l]) => h(`button.tab${k === folder ? '.is-active' : ''}`, { type: 'button', onclick: () => { folder = k; paint(); } }, l)));
    clear(list);
    if (folder === 'spam') list.append(h('p.note.small', icon('shield'), ' Mensajes que el escudo anti-spam puso en cuarentena. No se envió ningún aviso por correo. Si alguno es legítimo, pulsa «No es spam». ', h('a', { href: '#/antispam' }, 'Ver protección anti-spam')));
    if (!items.length) list.append(h('div.empty', icon('mail'), h('p', folder === 'spam' ? 'No hay mensajes en cuarentena.' : 'Aún no hay mensajes. Cuando alguien escriba desde la página de contacto aparecerá aquí.')));
    items.forEach((m) => {
      const set = async (s) => { await api(`/api/admin/messages/${m.id}`, { method: 'PATCH', body: { status: s } }); refreshCounts(); paint(); };
      const wa = String(m.phone || '').replace(/\D/g, '');
      list.append(h(`article.msg.is-${m.status}`,
        h('header', h('span.avatar', (m.name || '?').charAt(0).toUpperCase()), h('div', h('strong', m.name), h('small', `${m.email}${m.company ? ` · ${m.company}` : ''}${m.phone ? ` · ${m.phone}` : ''}`)), h('span.tag', { class: `tag--${m.status}` }, labels[m.status]), h('time.muted', fmtDate(m.created))),
        h('p.msg__service', icon('briefcase'), svcName(m.service)),
        h('p.msg__body', m.body),
        h('div.row',
          h('a.btn.btn--sm.btn--primary', { href: `mailto:${m.email}?subject=${encodeURIComponent(`Re: tu proyecto con ${C().settings.siteName}`)}&body=${encodeURIComponent(`Hola ${m.name},\n\n`)}`, onclick: () => set('replied') }, icon('mail'), 'Responder por correo'),
          wa ? h('a.btn.btn--sm', { href: `https://wa.me/${wa}`, target: '_blank', rel: 'noopener', onclick: () => set('replied') }, 'WhatsApp') : null,
          m.status === 'new' ? h('button.btn.btn--sm', { type: 'button', onclick: () => set('read') }, 'Marcar leído') : null,
          m.status === 'spam' ? h('button.btn.btn--sm', { type: 'button', onclick: () => set('new') }, 'No es spam') : null,
          m.status !== 'archived' && m.status !== 'spam' ? h('button.btn.btn--sm', { type: 'button', onclick: () => set('archived') }, 'Archivar') : null,
          m.status !== 'spam' ? h('button.btn.btn--sm', { type: 'button', onclick: () => set('spam') }, 'Spam') : null,
          h('button.btn.btn--sm.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Eliminar mensaje', 'Esta acción no se puede deshacer.', { okLabel: 'Eliminar', danger: true })) { await api(`/api/admin/messages/${m.id}`, { method: 'DELETE' }); refreshCounts(); paint(); } } }, 'Eliminar'))));
    });
  }
  function exportCsv() {
    const rows = [['Fecha', 'Nombre', 'Correo', 'Empresa', 'Teléfono', 'Servicio', 'Mensaje', 'Estado'], ...items.map((m) => [fmtDate(m.created), m.name, m.email, m.company, m.phone, svcName(m.service), m.body, labels[m.status]])];
    download(`mensajes-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
  }
  paint();
}

/* ============================================================
   USUARIOS Y PERMISOS
   ============================================================ */
export async function viewUsers(main) {
  if (!can('users')) return noAccess(main, 'users');
  const box = h('div');
  put(main, pageHead('Usuarios y permisos', 'Controla quién puede entrar al panel y qué puede hacer.', [h('button.btn.btn--primary', { type: 'button', onclick: () => addUser() }, icon('plus'), 'Añadir usuario')]), box);
  let data;
  async function paint() {
    data = await api('/api/admin/users');
    state.roles = data.roles;
    clear(box).append(
      h('div.card', h('table.table',
        h('thead', h('tr', h('th', 'Usuario'), h('th', 'Rol'), h('th', 'Último acceso'), h('th', 'Estado'), h('th', ''))),
        h('tbody', data.items.map((u) => h('tr',
          h('td', h('div.user-cell', h('span.avatar', (u.name || u.email).charAt(0).toUpperCase()), h('div', h('strong', u.name || '—'), h('small', u.email)))),
          h('td', h('select.input.input--sm', { disabled: u.id === state.user.id, onchange: async (e) => { try { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { role: e.target.value } }); toast('Rol actualizado'); } catch (err) { toast(err.message, 'error'); } paint(); } }, Object.entries(data.roles).map(([k, r]) => h('option', { value: k, selected: k === u.role }, r.label)))),
          h('td', u.lastLogin ? timeAgo(u.lastLogin) : 'Nunca'),
          h('td', h('span.tag', { class: u.active ? 'tag--approved' : 'tag--spam' }, u.active ? 'Activo' : 'Suspendido')),
          h('td.right', u.id !== state.user.id ? h('div.row.row--end',
            h('button.btn.btn--sm', { type: 'button', onclick: async () => { const p = genPass(); if (await confirmDialog('Restablecer contraseña', `Nueva contraseña temporal para ${u.email}:\n\n${p}\n\nCópiala antes de confirmar; deberá cambiarla al entrar.`, { okLabel: 'Aplicar' })) { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { password: p } }); navigator.clipboard && navigator.clipboard.writeText(p); toast('Contraseña restablecida y copiada'); } } }, icon('key')),
            h('button.btn.btn--sm', { type: 'button', onclick: async () => { try { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } }); paint(); } catch (err) { toast(err.message, 'error'); } } }, u.active ? 'Suspender' : 'Activar'),
            h('button.btn.btn--sm.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Eliminar usuario', `¿Eliminar a ${u.email}?`, { okLabel: 'Eliminar', danger: true })) { try { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); paint(); } catch (err) { toast(err.message, 'error'); } } } }, icon('trash'))) : h('span.muted', 'Tú'))))))),
      rolesMatrix(data));
  }
  function genPass() { const a = new Uint8Array(12); crypto.getRandomValues(a); return `${[...a].map((n) => 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 56]).join('')}#7`; }
  function addUser() {
    const email = h('input.input', { type: 'email', placeholder: 'correo@empresa.com' });
    const name = h('input.input');
    const role = h('select.input', Object.entries(data.roles).map(([k, r]) => h('option', { value: k, selected: k === 'editor' }, r.label)));
    const pass = h('input.input', { value: genPass() });
    modal({
      title: 'Añadir usuario',
      body: h('div.fields', h('label.field', h('span.field__label', 'Correo'), email), h('label.field', h('span.field__label', 'Nombre'), name), h('label.field', h('span.field__label', 'Rol'), role), h('label.field', h('span.field__label', 'Contraseña temporal'), pass, h('p.field__help', 'Compártela de forma segura. Se le pedirá cambiarla al entrar.'))),
      actions: [{ label: 'Cancelar' }, { label: 'Crear usuario', primary: true, onClick: async () => { try { await api('/api/admin/users', { method: 'POST', body: { email: email.value, name: name.value, role: role.value, password: pass.value } }); toast('Usuario creado'); paint(); } catch (e) { toast(e.message, 'error'); return false; } } }],
    });
  }
  function rolesMatrix(d) {
    const roles = clone(d.roles);
    const perms = Object.entries(d.permissions);
    const table = h('table.table.matrix',
      h('thead', h('tr', h('th', 'Permiso'), Object.entries(roles).map(([k, r]) => h('th', r.label, k !== 'superadmin' && !['admin', 'editor', 'moderador'].includes(k) ? h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar rol', onclick: () => { delete roles[k]; save(); } }, icon('trash')) : null)))),
      h('tbody', perms.map(([p, label]) => h('tr', h('td', label), Object.entries(roles).map(([k, r]) => h('td.center', h('input', { type: 'checkbox', checked: k === 'superadmin' || r.perms.includes(p), disabled: k === 'superadmin', onchange: (e) => { r.perms = e.target.checked ? [...new Set([...r.perms, p])] : r.perms.filter((x) => x !== p); } })))))));
    async function save() { try { await api('/api/admin/roles', { method: 'PUT', body: { roles } }); toast('Permisos guardados'); paint(); } catch (e) { toast(e.message, 'error'); } }
    return h('div.card', h('div.card__head', h('h2', icon('shield'), 'Permisos por rol'), h('div.row', h('button.btn.btn--sm', { type: 'button', onclick: async () => { const n = await promptDialog('Nuevo rol', 'Nombre del rol', 'Diseñador'); if (n) { roles[slugify(n)] = { label: n, perms: ['content', 'media'] }; save(); } } }, icon('plus'), 'Nuevo rol'), h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: save }, 'Guardar permisos'))),
      h('p.muted.small', 'El super administrador siempre tiene todos los permisos, incluida la gestión de usuarios.'), h('div.table-wrap', table));
  }
  paint();
}

/* ============================================================
   COPIAS Y REVISIONES
   ============================================================ */
export async function viewBackups(main) {
  if (!can('backups')) return noAccess(main, 'backups');
  const list = h('div.card');
  const file = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    try {
      const content = JSON.parse(await f.text());
      if (!(await confirmDialog('Importar copia', 'El contenido importado reemplazará el borrador actual (no se publica hasta que pulses Publicar).', { okLabel: 'Importar' }))) return;
      const r = await api('/api/admin/import', { method: 'POST', body: { content } });
      replaceDraft(content, r.version); state.dirty = true; emit('save'); toast('Copia importada al borrador');
    } catch (e) { toast(e.message || 'Archivo no válido', 'error'); }
  } });
  put(main, pageHead('Copias y revisiones', 'Cada publicación guarda una revisión que puedes restaurar.'),
    h('div.cards.cards--3',
      h('div.card.action-card', icon('download'), h('h3', 'Descargar copia'), h('p.muted', 'Exporta todo el contenido (textos, ajustes, diseño) en un archivo JSON.'), h('div.row', h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: () => download(`elemente-borrador-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(C(), null, 1)) }, 'Borrador'), h('button.btn.btn--sm', { type: 'button', onclick: async () => { const r = await api('/api/admin/content/published'); download(`elemente-publicado-v${r.published.version}.json`, JSON.stringify(r.published.content, null, 1)); } }, 'Publicado'))),
      h('div.card.action-card', icon('upload'), h('h3', 'Importar copia'), h('p.muted', 'Carga un archivo JSON exportado anteriormente en el borrador.'), file, h('button.btn.btn--sm', { type: 'button', onclick: () => file.click() }, 'Elegir archivo')),
      h('div.card.action-card', icon('refresh'), h('h3', 'Restablecer diseño original'), h('p.muted', 'Vuelve al contenido con el que se entregó el sitio (queda en borrador).'), h('button.btn.btn--sm.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Restablecer', 'El borrador volverá al contenido original. Podrás revisarlo antes de publicar.', { okLabel: 'Restablecer', danger: true })) { await api('/api/admin/reset-defaults', { method: 'POST' }); const d = await api('/api/admin/content/draft'); replaceDraft(d.draft.content, d.draft.version); state.dirty = true; emit('save'); toast('Borrador restablecido'); } } }, 'Restablecer'))),
    list);
  async function paint() {
    const { items } = await api('/api/admin/revisions');
    clear(list).append(h('div.card__head', h('h2', 'Historial de publicaciones'), h('span.badge', String(items.length))),
      items.length ? h('table.table', h('thead', h('tr', h('th', 'Versión'), h('th', 'Fecha'), h('th', 'Autor'), h('th', 'Nota'), h('th', ''))), h('tbody', items.map((r) => h('tr', h('td', `v${r.version}`), h('td', fmtDate(r.created)), h('td', r.author), h('td', r.note), h('td.right', h('div.row.row--end',
        h('button.btn.btn--sm', { type: 'button', onclick: async () => { const x = await api(`/api/admin/revisions/${r.id}`); download(`elemente-v${r.version}.json`, JSON.stringify(x.item.content, null, 1)); } }, icon('download')),
        h('button.btn.btn--sm.btn--primary', { type: 'button', onclick: async () => { if (await confirmDialog('Restaurar revisión', `El borrador pasará a la versión v${r.version}. Revísalo y publica para aplicarlo.`, { okLabel: 'Restaurar' })) { await api(`/api/admin/revisions/${r.id}/restore`, { method: 'POST' }); const d = await api('/api/admin/content/draft'); replaceDraft(d.draft.content, d.draft.version); state.dirty = true; emit('save'); toast(`Revisión v${r.version} cargada en el borrador`); } } }, 'Restaurar'))))))) : h('p.muted', 'Aún no hay publicaciones registradas.'));
  }
  paint();
}

/* ============================================================
   ACTIVIDAD
   ============================================================ */
export async function viewActivity(main) {
  if (!can('users')) return noAccess(main, 'users');
  const box = h('div.card');
  put(main, pageHead('Actividad', 'Registro de accesos y acciones importantes.'), box);
  const { items } = await api('/api/admin/audit');
  box.append(items.length ? h('ol.timeline', items.map((a) => h('li', h('time', fmtDate(a.ts)), h('strong', a.user), h('span', a.action), a.detail ? h('small.muted', a.detail) : null))) : h('p.muted', 'Sin actividad registrada.'));
}

/* ============================================================
   PERFIL
   ============================================================ */
export async function viewProfile(main) {
  const u = state.user;
  const name = h('input.input', { value: u.name || '' });
  const email = h('input.input', { type: 'email', value: u.email });
  const cur = h('input.input', { type: 'password', autocomplete: 'current-password' });
  const p1 = h('input.input', { type: 'password', autocomplete: 'new-password', oninput: () => meter() });
  const p2 = h('input.input', { type: 'password', autocomplete: 'new-password' });
  const bar = h('div.strength', h('i'));
  const hint = h('small.muted');
  function meter() {
    const v = p1.value;
    let s = 0;
    if (v.length >= 10) s++; if (v.length >= 14) s++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++; if (/\d/.test(v)) s++; if (/[^\w]/.test(v)) s++;
    bar.dataset.s = String(s);
    hint.textContent = ['Muy débil', 'Débil', 'Aceptable', 'Buena', 'Fuerte', 'Excelente'][s];
  }
  const codesBox = h('div');
  const sessBox = h('div');
  put(main, pageHead('Mi perfil', 'Tus datos de acceso y seguridad.'),
    u.mustChange ? h('div.alert.alert--warn', icon('shield'), h('div', h('strong', 'Estás usando la contraseña inicial.'), h('p', 'Cámbiala ahora por una que solo tú conozcas.'))) : null,
    h('div.cards.cards--2',
      h('div.card', h('h2', icon('user'), 'Datos'), h('label.field', h('span.field__label', 'Nombre'), name), h('label.field', h('span.field__label', 'Correo de acceso'), email),
        h('button.btn.btn--primary', { type: 'button', onclick: async () => { try { const r = await api('/api/admin/profile', { method: 'PATCH', body: { name: name.value, email: email.value } }); state.user = r.user; emit('user'); toast('Perfil actualizado'); } catch (e) { toast(e.message, 'error'); } } }, 'Guardar datos')),
      h('div.card', h('h2', icon('key'), 'Cambiar contraseña'),
        h('label.field', h('span.field__label', 'Contraseña actual'), cur),
        h('label.field', h('span.field__label', 'Nueva contraseña'), p1, bar, hint),
        h('label.field', h('span.field__label', 'Repite la nueva contraseña'), p2),
        h('p.field__help', 'Mínimo 10 caracteres con letras y números. Al cambiarla se cierran tus otras sesiones.'),
        h('button.btn.btn--primary', { type: 'button', onclick: async () => {
          if (p1.value !== p2.value) return toast('Las contraseñas no coinciden.', 'error');
          try { await api('/api/admin/password', { method: 'POST', body: { current: cur.value, password: p1.value } }); cur.value = p1.value = p2.value = ''; meter(); state.user.mustChange = false; emit('user'); toast('Contraseña actualizada'); } catch (e) { toast(e.message, 'error'); }
        } }, 'Actualizar contraseña')),
      h('div.card', h('h2', icon('shield'), 'Códigos de recuperación'),
        h('p.muted', 'Si olvidas tu contraseña podrás restablecerla con uno de estos códigos desde “¿Olvidaste tu contraseña?”. Cada código sirve una sola vez. Guárdalos en un lugar seguro.'),
        h('p', u.hasRecovery ? h('span.tag.tag--approved', 'Códigos activos') : h('span.tag.tag--pending', 'Sin códigos')),
        codesBox,
        h('button.btn.btn--primary', { type: 'button', onclick: async () => {
          if (u.hasRecovery && !(await confirmDialog('Generar nuevos códigos', 'Los códigos anteriores dejarán de funcionar.', { okLabel: 'Generar' }))) return;
          const r = await api('/api/admin/recovery-codes', { method: 'POST' });
          state.user.hasRecovery = true; emit('user');
          const txt = `Códigos de recuperación · ${C().settings.siteName} CMS\nCuenta: ${state.user.email}\nGenerados: ${fmtDate(Date.now())}\n\n${r.codes.join('\n')}\n\nCada código sirve una sola vez.`;
          clear(codesBox).append(h('div.codes', r.codes.map((c) => h('code', c))), h('div.row', h('button.btn.btn--sm', { type: 'button', onclick: () => download('codigos-recuperacion-elemente.txt', txt, 'text/plain') }, icon('download'), 'Descargar'), h('button.btn.btn--sm', { type: 'button', onclick: () => { navigator.clipboard.writeText(txt); toast('Códigos copiados'); } }, icon('copy'), 'Copiar')), h('p.alert.alert--warn', 'Guárdalos ahora: no volverán a mostrarse.'));
        } }, u.hasRecovery ? 'Generar nuevos códigos' : 'Generar códigos')),
      h('div.card', h('h2', icon('desktop'), 'Sesiones activas'), sessBox)));
  async function sessions() {
    const { items } = await api('/api/admin/sessions');
    put(clear(sessBox), h('ul.sessions', items.map((s) => h('li', h('strong', s.current ? 'Este dispositivo' : (s.ua || 'Dispositivo').replace(/\(.*?\)/g, '').slice(0, 60)), h('small.muted', `${s.ip || ''} · activa ${timeAgo(s.last_seen || s.created)} · caduca ${fmtDate(s.expires, false)}`)))),
      items.length > 1 ? h('button.btn.btn--sm', { type: 'button', onclick: async () => { await api('/api/admin/sessions/revoke-others', { method: 'POST' }); toast('Otras sesiones cerradas'); sessions(); } }, 'Cerrar las demás sesiones') : null);
  }
  meter(); sessions();
}
