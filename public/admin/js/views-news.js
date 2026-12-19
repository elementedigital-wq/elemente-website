/* Elemente CMS — Radar de noticias: publicaciones, fuentes, resumen diario y ajustes. */
import { h, put, icon, clear, state, can, api, toast, modal, confirmDialog, go, fmtDate, timeAgo, parseHash } from './core.js';
import { renderGroups } from './fields.js';
import { createPreview } from './preview.js';
import { NEWS_GROUPS, PAGES } from './schema.js';
import { isPhp, rebuildSite } from './static-build.js';

const C = () => state.draft;
const TYPES = [['article', 'Artículo'], ['video', 'Video'], ['discussion', 'Comunidad / discusión'], ['course', 'Curso'], ['tutorial', 'Tutorial'], ['launch', 'Lanzamiento'], ['social', 'Redes sociales']];
const STATUS = { visible: ['Visible', 'approved'], pinned: ['Fijada', 'read'], hidden: ['Oculta', 'pending'], broken: ['Enlace roto', 'spam'] };
const catsOf = () => ((C().news || {}).categories || []);
const NETS = [['', 'Todas las redes'], ['video', 'Con video reproducible'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['reddit', 'Reddit'], ['hackernews', 'Hacker News'], ['web', 'Web'], ['vimeo', 'Vimeo'], ['facebook', 'Facebook']];
const EMBED_LABEL = { yt: 'YouTube', tt: 'TikTok', ig: 'Instagram', vm: 'Vimeo' };
const backoffMs = (fails) => (fails >= 3 ? Math.min(24, 2 ** (fails - 2)) * 3600000 : 0);

export function viewNews(main, { tab = 'publicaciones' } = {}) {
  if (!can('news')) {
    put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Tu rol no incluye el radar de noticias.')));
    return;
  }
  const tabs = [['publicaciones', 'Publicaciones'], ['fuentes', 'Fuentes'], ['resumen', 'Resumen diario'], ['ajustes', 'Ajustes y categorías']];
  if (tab === 'ajustes') return newsSettings(main, tabs);
  put(main,
    h('header.vhead', h('div', h('h1', 'Radar de noticias'), h('p.muted', 'Curaduría automática de IA, diseño, multimedia, UX/UI y motion en español e inglés: sitios, blogs, YouTube, Reddit, Hacker News y videos de TikTok e Instagram. Se actualiza cada 20 minutos.')),
      h('div.vhead__actions', h('a.btn', { href: '/noticias.html', target: '_blank', rel: 'noopener' }, icon('external'), 'Ver página'))),
    h('div.tabs', tabs.map(([k, l]) => h(`a.tab${k === tab ? '.is-active' : ''}`, { href: `#/noticias/${k}` }, l))));
  const box = h('div');
  put(main, newsSwitch(), box);
  if (tab === 'fuentes') return sourcesTab(box);
  if (tab === 'resumen') return digestTab(box);
  return itemsTab(box);
}

/* ---------- interruptor general de Noticias ---------- */
export const newsActive = () => !!((C().news || {}).enabled !== false && C().news);
function newsSwitch() {
  const on = newsActive();
  const input = h('input', { type: 'checkbox', checked: on, role: 'switch', 'aria-label': 'Noticias activado' });
  const title = h('strong');
  const text = h('p.muted.small');
  const card = h('div.card.news-switch', h('label.switch.switch--big', input, h('span.switch__ui'), h('span', title)), text);
  const paint = (v) => {
    card.classList.toggle('is-off', !v);
    title.textContent = v ? 'Noticias activado' : 'Noticias desactivado';
    text.textContent = v
      ? 'El botón «Noticias» aparece en el menú del sitio, el radar busca contenido cada 20 minutos y cada día a las 10:00 se envía el correo con lo mejor.'
      : 'El botón «Noticias» no aparece en el sitio y la página no se muestra. No se busca contenido en las fuentes ni se envía el correo diario. Puedes seguir configurando fuentes, categorías y temas; lo guardado se conserva.';
  };
  paint(on);
  input.addEventListener('change', async () => {
    const v = input.checked;
    input.disabled = true;
    try {
      const r = await api('/api/admin/news/active', { method: 'POST', body: { enabled: v } });
      (state.draft.news = state.draft.news || {}).enabled = r.enabled;
      if (isPhp()) rebuildSite().catch(() => {});
      paint(r.enabled);
      toast(r.enabled ? 'Noticias activado: el botón ya está en el menú y el radar empieza a buscar contenido.' : 'Noticias desactivado: se ocultó del sitio y se detuvieron la búsqueda y el correo diario.');
      document.querySelectorAll('[data-needs-news]').forEach((b) => { b.disabled = !r.enabled; });
    } catch (e) { input.checked = !v; toast(e.message, 'error'); }
    input.disabled = false;
  });
  return card;
}

/* ---------- publicaciones ---------- */
function itemsTab(box) {
  const f = { q: '', status: 'all', cat: '', lang: '', net: '', page: 1 };
  const q = h('input.input.input--search', { type: 'search', placeholder: 'Buscar en el radar…', oninput: debounce(() => { f.q = q.value; f.page = 1; load(); }, 350) });
  const sel = (key, opts) => h('select.input.input--sm', { style: { width: 'auto' }, onchange: (e) => { f[key] = e.target.value; f.page = 1; load(); } }, opts.map(([k, l]) => h('option', { value: k }, l)));
  const grid = h('div.news-admin');
  const info = h('span.muted.small');
  const more = h('button.btn.btn--sm', { type: 'button', hidden: true, onclick: () => { f.page++; load(true); } }, 'Cargar más');
  put(box,
    h('div.row', { style: { marginBottom: '16px' } }, q,
      sel('status', [['all', 'Todos los estados'], ['visible', 'Visibles'], ['pinned', 'Fijadas'], ['hidden', 'Ocultas'], ['broken', 'Enlaces rotos']]),
      sel('cat', [['', 'Todas las categorías'], ...catsOf().map((c) => [c.key, c.label])]),
      sel('lang', [['', 'ES + EN'], ['es', 'Español'], ['en', 'Inglés']]),
      sel('net', NETS),
      info,
      h('span', { style: { flex: '1' } }),
      h('button.btn', { type: 'button', onclick: addBulk }, icon('copy'), 'Añadir varios'),
      h('button.btn.btn--primary', { type: 'button', onclick: () => addLink() }, icon('plus'), 'Añadir enlace')),
    grid, h('div.row', { style: { justifyContent: 'center', marginTop: '16px' } }, more));
  async function load(append) {
    if (!append) clear(grid).append(h('p.muted', 'Cargando…'));
    let d;
    try { d = await api(`/api/admin/news?${new URLSearchParams({ ...f, size: 30 })}`); } catch (e) { clear(grid).append(h('p.error', e.message)); return; }
    if (!append) clear(grid);
    info.textContent = `${d.total} publicaciones · ${d.counts.total} visibles en el sitio${d.counts.updated ? ` · última recolección ${timeAgo(d.counts.updated)}` : ''}`;
    if (!d.items.length && !append) grid.append(h('div.empty', icon('globe'), h('p', d.counts.total ? 'Sin resultados con estos filtros.' : 'El radar aún está vacío. Ve a «Fuentes» y pulsa «Actualizar todo», o espera a la próxima recolección automática (cada 20 minutos).')));
    d.items.forEach((it) => grid.append(card(it)));
    more.hidden = !(d.pages > f.page);
  }
  function card(it) {
    const [label, tone] = STATUS[it.status] || STATUS.visible;
    const set = async (patch, msg) => { try { await api(`/api/admin/news/${it.id}`, { method: 'PATCH', body: patch }); toast(msg); f.page = 1; load(); } catch (e) { toast(e.message, 'error'); } };
    return h(`article.news-card.is-${it.status}`,
      h('div.news-card__img', it.image ? h('img', { src: `/noticias/img/${it.id}`, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }) : null, h('span.tag', { class: `tag--${tone}` }, label), it.embed ? h('span.news-card__play', { title: 'Se reproduce en la página' }, `▶ ${EMBED_LABEL[it.embed.slice(0, 2)] || 'Video'}`) : null),
      h('div.news-card__body',
        h('strong', it.title),
        h('small.muted', `${it.sourceName} · ${it.lang.toUpperCase()} · ${(TYPES.find(([k]) => k === it.type) || [, it.type])[1]} · ${timeAgo(it.published)} · ${it.clicks} clics${it.comments ? ` · ${it.comments} comentarios` : ''}`),
        it.discuss ? h('a.small', { href: it.discuss, target: '_blank', rel: 'noopener' }, '💬 Ver discusión') : null,
        h('div.chips.chips--sm', String(it.categories || '').split(' ').filter(Boolean).map((k) => h('span.chip', ((catsOf().find((c) => c.key === k) || {}).label) || k)))),
      h('div.news-card__actions',
        h('a.iconbtn', { href: it.url, target: '_blank', rel: 'noopener', title: 'Abrir original' }, icon('external')),
        h('button.iconbtn', { type: 'button', title: it.status === 'pinned' ? 'Quitar de destacados' : 'Fijar (aparece primero y en el correo)', onclick: () => set({ status: it.status === 'pinned' ? 'visible' : 'pinned' }, it.status === 'pinned' ? 'Publicación desfijada' : 'Publicación fijada') }, icon('star')),
        h('button.iconbtn', { type: 'button', title: it.status === 'hidden' || it.status === 'broken' ? 'Mostrar' : 'Ocultar', onclick: () => set({ status: it.status === 'hidden' || it.status === 'broken' ? 'visible' : 'hidden' }, 'Visibilidad actualizada') }, icon(it.status === 'hidden' ? 'eye' : 'eyeoff')),
        h('button.iconbtn', { type: 'button', title: 'Editar', onclick: () => edit(it) }, icon('pen')),
        h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: async () => { if (await confirmDialog('Eliminar publicación', 'Se quitará del radar. Si la fuente la vuelve a publicar podría reaparecer; para evitarlo, ocúltala.', { okLabel: 'Eliminar', danger: true })) { await api(`/api/admin/news/${it.id}`, { method: 'DELETE' }); load(); } } }, icon('trash'))));
  }
  function edit(it) {
    const title = h('input.input', { value: it.title });
    const summary = h('textarea.input', { rows: 4 }, it.summary || '');
    const cur = new Set(String(it.categories || '').split(' ').filter(Boolean));
    const chips = h('div.chips', catsOf().map((c) => { const i = h('input', { type: 'checkbox', checked: cur.has(c.key), onchange: () => (i.checked ? cur.add(c.key) : cur.delete(c.key)) }); return h('label.chip', i, h('span', c.label)); }));
    const type = h('select.input', TYPES.map(([k, l]) => h('option', { value: k, selected: k === it.type }, l)));
    const lang = h('select.input', [['es', 'Español'], ['en', 'Inglés']].map(([k, l]) => h('option', { value: k, selected: k === it.lang }, l)));
    const free = h('input', { type: 'checkbox', checked: !!it.free });
    modal({
      title: 'Editar publicación', wide: true,
      body: h('div.fields', h('label.field', h('span.field__label', 'Título'), title), h('label.field', h('span.field__label', 'Resumen'), summary), h('div.field', h('span.field__label', 'Categorías'), chips), h('div.row', h('label.field', h('span.field__label', 'Formato'), type), h('label.field', h('span.field__label', 'Idioma'), lang), h('label.check', free, h('span', 'Gratis')))),
      actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: async () => { try { await api(`/api/admin/news/${it.id}`, { method: 'PATCH', body: { title: title.value, summary: summary.value, categories: [...cur].join(' '), type: type.value, lang: lang.value, free: free.checked } }); toast('Publicación actualizada'); load(); } catch (e) { toast(e.message, 'error'); return false; } } }],
    });
  }
  function addLink(prefill = '') {
    const url = h('input.input', { type: 'url', value: prefill, placeholder: 'https://www.tiktok.com/@…/video/… · https://www.instagram.com/reel/… · https://youtu.be/… · cualquier enlace' });
    const title = h('input.input', { placeholder: 'Opcional: se obtiene automáticamente cuando el sitio lo permite' });
    const summary = h('textarea.input', { rows: 3, placeholder: 'Opcional' });
    const cur = new Set();
    const chips = h('div.chips', catsOf().map((c) => { const i = h('input', { type: 'checkbox', onchange: () => (i.checked ? cur.add(c.key) : cur.delete(c.key)) }); return h('label.chip', i, h('span', c.label)); }));
    const lang = h('select.input', [['es', 'Español'], ['en', 'Inglés']].map(([k, l]) => h('option', { value: k }, l)));
    const pin = h('input', { type: 'checkbox', checked: true });
    modal({
      title: 'Añadir enlace al radar', wide: true,
      body: h('div.fields',
        h('p.note', 'Los videos de YouTube, TikTok, Instagram (posts y reels) y Vimeo se reproducen dentro de la página Noticias, sin salir del sitio y sin API. El título y la miniatura de YouTube, TikTok y Vimeo se obtienen solos; Instagram y Facebook no los comparten: escribe el título tú. También sirve para cursos, artículos o anuncios que quieras destacar.'),
        h('label.field', h('span.field__label', 'Enlace *'), url), h('label.field', h('span.field__label', 'Título'), title), h('label.field', h('span.field__label', 'Resumen'), summary),
        h('div.field', h('span.field__label', 'Categorías'), chips), h('div.row', h('label.field', h('span.field__label', 'Idioma'), lang), h('label.check', pin, h('span', 'Fijar (destacado y en el correo)')))),
      actions: [{ label: 'Cancelar' }, { label: 'Añadir', primary: true, onClick: async () => { try { await api('/api/admin/news', { method: 'POST', body: { url: url.value, title: title.value, summary: summary.value, categories: [...cur].join(' '), lang: lang.value, pin: pin.checked } }); toast('Enlace añadido al radar'); load(); } catch (e) { toast(e.message, 'error'); return false; } } }],
    });
  }
  function addBulk() {
    const lines = h('textarea.input', { rows: 9, placeholder: 'https://www.tiktok.com/@adobe/video/7300000000000000000\nhttps://www.instagram.com/reel/C1abcDEF/ | Tutorial de tipografía cinética\nhttps://youtu.be/xxxxxxxxxxx\nhttps://un-blog.com/articulo' });
    const cur = new Set();
    const chips = h('div.chips', catsOf().map((c) => { const i = h('input', { type: 'checkbox', onchange: () => (i.checked ? cur.add(c.key) : cur.delete(c.key)) }); return h('label.chip', i, h('span', c.label)); }));
    const lang = h('select.input', [['es', 'Español'], ['en', 'Inglés']].map(([k, l]) => h('option', { value: k }, l)));
    const pin = h('input', { type: 'checkbox' });
    const out = h('div');
    modal({
      title: 'Añadir varios enlaces o videos', wide: true,
      body: h('div.fields',
        h('p.note', 'Pega hasta 25 enlaces, uno por línea. Puedes añadir un título después de una barra: enlace | título. Ideal para guardar de una vez los videos de TikTok, Instagram y YouTube que encuentres. Si no marcas categorías, se asignan automáticamente.'),
        h('label.field', h('span.field__label', 'Enlaces'), lines),
        h('div.field', h('span.field__label', 'Categorías (opcional)'), chips),
        h('div.row', h('label.field', h('span.field__label', 'Idioma'), lang), h('label.check', pin, h('span', 'Fijar todos'))), out),
      actions: [{ label: 'Cerrar' }, { label: 'Añadir', primary: true, onClick: async () => {
        try {
          const r = await api('/api/admin/news/bulk', { method: 'POST', body: { lines: lines.value, categories: [...cur].join(' '), lang: lang.value, pin: pin.checked } });
          clear(out).append(h('ul.list', r.results.map((x) => h('li', x.ok ? `✓ ${x.title}` : `✗ ${x.url} — ${x.error}`))));
          toast(`${r.added} de ${r.results.length} enlaces añadidos`);
          load();
        } catch (e) { toast(e.message, 'error'); }
        return false;
      } }],
    });
  }
  load();
  /* ?add=enlace (desde el marcador «Enviar al radar») abre el formulario ya relleno */
  const pre = parseHash().query.add;
  if (pre) { addLink(pre); history.replaceState(null, '', '#/noticias/publicaciones'); }
}

/* ---------- fuentes ---------- */
function sourcesTab(box) {
  const table = h('div.card');
  const progress = h('span.muted.small');
  const refreshAll = h('button.btn.btn--primary', { type: 'button', 'data-needs-news': '', disabled: !newsActive(), onclick: async () => {
    refreshAll.disabled = true;
    let total = 0, added = 0;
    try {
      for (let i = 0; i < 40; i++) {
        const r = await api('/api/admin/news/refresh', { method: 'POST', body: {} });
        total += r.processed || 0; added += (r.report || []).reduce((n, x) => n + (x.added || 0), 0);
        progress.textContent = `Procesadas ${total} fuentes · ${added} publicaciones nuevas…`;
        if (!r.processed || total >= sources().length) break;
      }
      toast(`Radar actualizado: ${added} publicaciones nuevas`);
    } catch (e) { toast(e.message, 'error'); }
    refreshAll.disabled = false; paint();
  } }, icon('refresh'), 'Actualizar todo ahora');
  const check = h('button.btn', { type: 'button', 'data-needs-news': '', disabled: !newsActive(), onclick: async () => { check.disabled = true; try { const r = await api('/api/admin/news/check', { method: 'POST' }); toast(`Enlaces comprobados: ${r.checked} · rotos: ${r.broken}`); } catch (e) { toast(e.message, 'error'); } check.disabled = false; } }, icon('link'), 'Comprobar enlaces');
  const sources = () => ((C().news || {}).sources || []);
  put(box, h('div.row', { style: { marginBottom: '16px' } }, refreshAll, check, h('button.btn', { type: 'button', onclick: () => go('/noticias/ajustes') }, icon('settings'), 'Editar fuentes'), progress),
    h('p.note', 'Cada 20 minutos se leen automáticamente las fuentes con más tiempo sin revisar y se comprueban enlaces: los que devuelven 404 se ocultan solos. Si la dirección de una fuente es una página web o un canal de YouTube (youtube.com/@canal), el radar encuentra su feed solo. Las fuentes que fallan seguido se reintentan cada vez más espaciado (hasta 24 h) para no gastar recursos; revísalas o desactívalas en Ajustes. Los cambios de fuentes se aplican al publicar.'),
    h('details.note', h('summary', h('strong', 'Marcador «Enviar al radar» (para guardar TikToks, reels y videos mientras navegas)')),
      h('p', 'Arrastra este botón a la barra de marcadores de tu navegador. Cuando estés viendo un video de TikTok, Instagram o YouTube (o cualquier artículo), púlsalo y se abrirá el CMS con el enlace listo para añadir.'),
      h('a.btn.btn--sm', { href: `javascript:void(open('${location.origin}/admin/#/noticias/publicaciones?add='+encodeURIComponent(location.href)))`, onclick: (e) => { e.preventDefault(); toast('Arrástralo a la barra de marcadores'); } }, '＋ Enviar al radar')),
    table);
  async function paint() {
    let st = [];
    try { st = (await api('/api/admin/news/sources')).items; } catch (e) { toast(e.message, 'error'); }
    const byId = Object.fromEntries(st.map((x) => [x.id, x]));
    clear(table).append(h('div.table-wrap', h('table.table',
      h('thead', h('tr', h('th', 'Fuente'), h('th', 'Red'), h('th', 'Idioma'), h('th', 'Estado'), h('th', 'Última lectura'), h('th', 'Publicaciones'), h('th', 'Clics / aprendizaje'), h('th', ''))),
      h('tbody', sources().map((src) => {
        const x = byId[src.id] || {};
        const wait = !x.ok && x.fetched ? x.fetched + backoffMs(x.fails || 0) - Date.now() : 0;
        const status = src.enabled === false ? h('span.tag', 'Desactivada') : !x.fetched ? h('span.tag.tag--pending', 'Pendiente') : x.ok ? h('span.tag.tag--approved', 'Funciona') : h('span.tag.tag--spam', { title: x.error }, wait > 0 ? `En espera (${x.fails} fallos · reintento en ${Math.ceil(wait / 3600000)} h)` : x.fails > 2 ? `Falla (${x.fails})` : 'Error');
        return h('tr',
          h('td', h('strong', src.name), h('br'), h('small.muted', { title: src.url }, String(src.url || '').replace(/^https?:\/\//, '').slice(0, 52)), x.resolved && x.orig === src.url ? h('div', h('small.muted', { title: x.resolved }, x.resolved.startsWith('html:') ? 'Sin RSS: se lee la lista de artículos de la página' : `Feed encontrado: ${x.resolved.replace(/^https?:\/\//, '').slice(0, 60)}`)) : null, x.error && !x.ok ? h('div', h('small.error', x.error)) : null),
          h('td', src.network || src.kind), h('td', (src.lang || 'es').toUpperCase()), h('td', status),
          h('td', x.fetched ? timeAgo(x.fetched) : '—'), h('td', `${x.total || 0}${x.added ? ` (+${x.added})` : ''}`), h('td', `${x.clicks || 0}${x.boost ? ` · +${x.boost}` : ''}`),
          h('td.right', src.enabled !== false ? h('button.btn.btn--sm', { type: 'button', onclick: async (e) => { e.target.disabled = true; try { const r = await api('/api/admin/news/refresh', { method: 'POST', body: { source: src.id } }); const rep = (r.report || [])[0] || {}; toast(rep.error ? `${src.name}: ${rep.error}` : `${src.name}: ${rep.found} leídas, ${rep.added} nuevas`, rep.error ? 'error' : 'ok'); } catch (err) { toast(err.message, 'error'); } paint(); } }, 'Actualizar') : null));
      })))));
  }
  paint();
}

/* ---------- resumen diario ---------- */
function digestTab(box) {
  const D = (C().news || {}).digest || {};
  const frame = h('iframe.digest-frame', { title: 'Vista previa del correo', src: '/api/admin/news/digest/preview' });
  const hist = h('div.card');
  const send = h('button.btn.btn--primary', { type: 'button', 'data-needs-news': '', disabled: !newsActive(), onclick: async () => {
    if (!(await confirmDialog('Enviar resumen ahora', `Se enviará a: ${D.recipients || 'elemente.digital@gmail.com'}`, { okLabel: 'Enviar' }))) return;
    send.disabled = true;
    try { const r = await api('/api/admin/news/digest/send', { method: 'POST' }); toast(r.status === 'enviado' ? `Resumen enviado a ${r.to.join(', ')}` : r.error || 'No se envió', r.status === 'enviado' ? 'ok' : 'warn', 7000); } catch (e) { toast(e.message, 'error'); }
    send.disabled = false; paint();
  } }, icon('mail'), 'Enviar ahora');
  put(box,
    h('div.cards.cards--2',
      h('div.card', h('h2', icon('mail'), 'Envío automático'),
        h('p', !newsActive() ? 'En pausa: Noticias está desactivado.' : D.enabled === false ? 'Desactivado.' : h('span', 'Todos los días a las ', h('strong', '10:00 (hora de Ecuador)'), ' a ', h('strong', D.recipients || 'elemente.digital@gmail.com'), '.')),
        h('p.muted.small', `Incluye las ${D.count || 12} publicaciones más relevantes de las últimas 24 horas, agrupadas por categoría. Las fijadas siempre entran.`),
        state.emailEnabled ? h('p.alert', icon('check'), h('div', h('strong', 'Envío de correo configurado.'))) : h('div.alert.alert--warn', icon('shield'), h('div', h('strong', 'Falta configurar el envío de correo'), h('p', state.platform === 'php' ? 'Actívalo en Servidor y hosting → «Envío de correo». Hasta entonces el resumen se genera cada día (lo ves aquí) pero no se envía.' : 'Crea una cuenta gratuita en resend.com con elemente.digital@gmail.com, genera una API key y añádela en Cloudflare → Workers → elemente-website → Settings → Variables and Secrets como secreto RESEND_API_KEY. Hasta entonces el resumen se genera cada día (lo ves aquí) pero no se envía.'))),
        h('div.row', send, h('button.btn', { type: 'button', onclick: () => go('/noticias/ajustes') }, icon('settings'), 'Destinatarios y textos'))),
      h('div.card', h('h2', icon('eye'), 'Vista previa del correo de hoy'), frame)),
    hist);
  const sched = h('p.muted.small');
  box.prepend(h('div.note', sched));
  api('/api/admin/news/sources').then((x) => { const sc = x.schedule || {}; sched.textContent = `Próximo correo: ${fmtDate(sc.nextDigest)} · última recolección automática: ${sc.lastRun ? `${timeAgo(sc.lastRun.ts)}${sc.lastRun.ok ? '' : ` (error: ${sc.lastRun.error})`}` : 'pendiente (se inicia sola tras el despliegue)'}`; }).catch(() => {});
  async function paint() {
    const r = await api('/api/admin/news/digests');
    clear(hist).append(h('div.card__head', h('h2', 'Historial de envíos')), r.items.length ? h('table.table', h('thead', h('tr', h('th', 'Fecha'), h('th', 'Destinatarios'), h('th', 'Estado'), h('th', 'Publicaciones'), h('th', ''))), h('tbody', r.items.map((d) => h('tr', h('td', fmtDate(d.ts)), h('td', d.recipients), h('td', h('span.tag', { class: d.status === 'enviado' ? 'tag--approved' : d.status === 'error' ? 'tag--spam' : 'tag--pending', title: d.error || '' }, d.status === 'sin-clave' ? 'Generado (sin envío)' : d.status)), h('td', String(d.count)), h('td.right', h('a.btn.btn--sm', { href: `/api/admin/news/digests/${d.id}`, target: '_blank', rel: 'noopener' }, 'Ver')))))) : h('p.muted', 'Aún no se ha generado ningún resumen.'));
  }
  paint();
}

/* ---------- ajustes (fuentes, categorías, correo, textos) ---------- */
function newsSettings(main, tabs) {
  const panel = h('div',
    h('div.tabs', tabs.map(([k, l]) => h(`a.tab${k === 'ajustes' ? '.is-active' : ''}`, { href: `#/noticias/${k}` }, l))),
    h('p.note', 'Los cambios se guardan como borrador y se aplican a la recolección y al correo al pulsar Publicar.'),
    renderGroups(NEWS_GROUPS, (C().news = C().news || {})),
    h('h3.subhead', 'Textos de la página'),
    renderGroups(PAGES.noticias.groups, (C().pages.noticias = C().pages.noticias || {})));
  const preview = createPreview({ route: 'noticias.html' });
  const side = h('aside.editor__panel', h('div.editor__head', h('div.editor__titles', h('h1', 'Radar de noticias'), h('p.muted', 'Fuentes, categorías, resumen y textos'))), h('div.editor__scroll', panel));
  main.classList.add('main--editor');
  main.append(h('div.editor', side, preview.el));
  return () => { preview.destroy(); main.classList.remove('main--editor'); };
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
