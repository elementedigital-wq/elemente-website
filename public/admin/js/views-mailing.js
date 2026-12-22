/* Elemente CMS — Mailing: campañas por correo a los contactos del sitio, libreta de contactos
   (cotizador, contacto, comentarios, añadidos e importados) y plantillas editables de los correos
   del cotizador. Todos los diseños se arman con el editor visual de bloques (mail-editor.js). */
import { h, put, icon, clear, state, can, api, toast, confirmDialog, modal, go, fmtDate, timeAgo, debounce, download } from './core.js';
import { renderFields } from './fields.js';
import { mailEditor } from './mail-editor.js';
import { compileMail, fillMail, defaultMailTemplates, defaultCampaignDesign, MAIL_STYLE } from '../mailer.js';

const SOURCES = { cotizador: 'Cotizador', contacto: 'Formulario de contacto', comentarios: 'Comentarios', manual: 'Añadidos a mano', importado: 'Importados (CSV)' };
const CSTATUS = { borrador: ['Borrador', 'pending'], enviando: ['Enviando…', 'read'], pausada: ['En pausa', 'spam'], enviada: ['Enviada', 'approved'] };
const QSTATUS = { pendiente: ['En cola', 'pending'], enviando: ['Enviando', 'read'], enviado: ['Enviado', 'approved'], error: ['Error', 'spam'], omitido: ['Omitido (baja)', 'spam'] };
const TPL = { quoteClient: ['Estimación al cliente', 'Se envía al cliente apenas termina el cotizador (si está activado el envío automático).'], quoteFinal: ['Propuesta final al cliente', 'La envías desde «Cotizaciones recibidas» con el precio final.'], quoteTeam: ['Aviso al equipo', 'Llega a los correos de «Avisar al equipo» con cada cotización nueva.'] };
const nf = new Intl.NumberFormat('es-EC');
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)} %` : '—');
const tabs = (cur) => h('div.tabs', [['campanas', 'Campañas'], ['contactos', 'Contactos'], ['plantillas', 'Plantillas del cotizador']].map(([k, l]) => h(`a.tab${k === cur ? '.is-active' : ''}`, { href: `#/mailing/${k}` }, l)));
const siteVars = () => { const S = (state.draft && state.draft.settings) || {}; return { sitio: S.siteName || 'Elemente', correo_sitio: S.email || '', telefono_sitio: S.phoneDisplay || '', whatsapp: S.whatsapp ? `https://wa.me/${String(S.whatsapp).replace(/\D/g, '')}` : '' }; };
const sampleCampaign = () => ({ ...siteVars(), nombre: 'María', email: 'maria@ejemplo.com' });
const sampleQuote = () => ({ ...siteVars(), nombre: 'María Pérez', email: 'maria@ejemplo.com', telefono: '+593 99 000 0000', empresa: 'Café Andino', mensaje: 'Quiero vender en línea.', numero: 'COT-0123', precio: '$1.800 – $2.200', dias: String((state.draft.quote || {}).validityDays || 30), anticipo: `${(state.draft.quote || {}).depositPct || 50} %`, enlace_cms: '#' });
const withHtml = (d) => ({ ...d, html: compileMail(d) });
const mailNote = (enabled) => (enabled ? null : h('div.alert.alert--warn', icon('mail'), h('div', h('strong', 'El envío de correos no está configurado.'), h('p.small', 'En Cloudflare añade RESEND_API_KEY; en Hostinger revisa CMS → Servidor y hosting. Puedes preparar todo y enviar cuando esté listo.'))));
const alive = (el) => document.body.contains(el);

export function viewMailing(main, { tab = 'campanas', id } = {}) {
  if (!can('mailing')) { put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Tu rol no incluye Mailing. Un superadministrador puede activarlo en Usuarios y permisos.'))); return; }
  put(main, h('header.vhead', h('div', h('h1', 'Mailing'), h('p.muted', 'Campañas por correo para los contactos del sitio y diseño de los correos del cotizador, con editor visual de bloques.'))), tabs(tab));
  const box = h('div');
  put(main, box);
  if (tab === 'contactos') return contacts(box);
  if (tab === 'plantillas') return templates(box);
  if (id) return campaign(box, id);
  return campaigns(box);
}

/* ---------- campañas ---------- */
async function campaigns(box) {
  const list = h('div.card');
  put(box, h('div.row', { style: { marginBottom: '14px' } }, h('p.muted.small', { style: { flex: '1', margin: 0 } }, 'Envía solo a personas que aceptaron recibir tus correos. Cada correo incluye el enlace «Darme de baja» y las bajas se respetan siempre.'),
    h('button.btn.btn--primary', { type: 'button', onclick: create }, icon('plus'), 'Nueva campaña')), list);
  async function create() {
    try {
      const d = defaultCampaignDesign(siteVars().sitio);
      const r = await api('/api/admin/mailing/campaigns', { method: 'POST', body: { name: 'Nueva campaña', subject: '', preheader: '', design: withHtml(d), segment: {} } });
      go(`/mailing/campanas/${r.item.id}`);
    } catch (e) { toast(e.message, 'error'); }
  }
  let timer;
  async function load() {
    let d;
    try { d = await api('/api/admin/mailing/campaigns'); } catch (e) { clear(list).append(h('p.error', e.message)); return; }
    clear(list);
    const note = mailNote(d.emailEnabled); if (note) list.append(note);
    list.append(d.items.length ? h('div.table-wrap', h('table.table',
      h('thead', h('tr', h('th', 'Campaña'), h('th', 'Estado'), h('th', 'Enviados'), h('th', 'Aperturas'), h('th', 'Fecha'))),
      h('tbody', d.items.map((c) => {
        const [sl, st] = CSTATUS[c.status] || CSTATUS.borrador;
        return h('tr.quote-row', { tabindex: 0, onclick: () => go(`/mailing/campanas/${c.id}`), onkeydown: (e) => { if (e.key === 'Enter') go(`/mailing/campanas/${c.id}`); } },
          h('td', h('strong', c.name), h('br'), h('small.muted', c.subject || 'Sin asunto')),
          h('td', h('span.tag', { class: `tag--${st}`, title: c.last_error || '' }, sl)),
          h('td', c.total ? `${nf.format(c.sent)} / ${nf.format(c.total)}${c.failed ? ` · ${c.failed} con error` : ''}` : '—'),
          h('td', c.sent ? `${nf.format(c.opens)} (${pct(c.opens, c.sent)})` : '—'),
          h('td', { title: fmtDate(c.started || c.updated) }, timeAgo(c.started || c.updated || c.created)));
      })))) : h('div.empty', icon('mail'), h('p', 'Aún no hay campañas. Crea la primera con «Nueva campaña».')));
    clearTimeout(timer);
    if (d.items.some((c) => c.status === 'enviando') && alive(list)) timer = setTimeout(async () => { await api('/api/admin/mailing/tick', { method: 'POST' }).catch(() => {}); if (alive(list)) load(); }, 2500);
  }
  load();
}

async function campaign(box, id) {
  put(box, h('p.muted', 'Cargando…'));
  let c;
  try { c = (await api(`/api/admin/mailing/campaigns/${id}`)).item; } catch (e) { clear(box).append(h('p.error', e.message)); return; }
  clear(box);
  if (c.status !== 'borrador') return campaignReport(box, c);
  const design = JSON.parse(c.design || '{}');
  const meta = { name: c.name, subject: c.subject, preheader: c.preheader, from_name: c.from_name || '' };
  const seg = { all: false, sources: [], tags: [], ...JSON.parse(c.segment || '{}') };
  let dirty = false;
  const saveBtn = h('button.btn.btn--primary', { type: 'button', onclick: () => save() }, icon('check'), 'Guardar');
  const mark = () => { dirty = true; saveBtn.textContent = 'Guardar cambios'; };
  const save = async (quiet) => {
    try {
      await api(`/api/admin/mailing/campaigns/${id}`, { method: 'PUT', body: { ...meta, design: withHtml(design), segment: seg } });
      dirty = false; saveBtn.textContent = 'Guardado'; if (!quiet) toast('Campaña guardada');
      return true;
    } catch (e) { toast(e.message, 'error'); return false; }
  };
  const audience = h('strong.me-aud', '…');
  const countAud = debounce(async () => { try { const r = await api('/api/admin/mailing/audience', { method: 'POST', body: { segment: seg } }); audience.textContent = `${nf.format(r.count)} destinatarios`; } catch (e) { audience.textContent = e.message; } }, 300);
  const segBox = h('div.me-seg');
  (async () => {
    let d = { counts: { sources: {}, activos: 0 }, tags: {} };
    try { d = await api('/api/admin/mailing/contacts?per=1'); } catch (e) { /* se muestra vacío */ }
    const chk = (label, checked, on, count) => h('label.chip', h('input', { type: 'checkbox', checked, onchange: (e) => { on(e.target.checked); mark(); countAud(); } }), label, count !== undefined ? h('small.muted', ` ${count}`) : null);
    put(segBox,
      h('p.field__label', 'Destinatarios'),
      h('div.me-chips', chk('Todos los contactos activos', seg.all, (v) => { seg.all = v; }, d.counts.activos)),
      h('p.small.muted', 'O solo los que vienen de:'),
      h('div.me-chips', Object.entries(SOURCES).map(([k, l]) => chk(l, seg.sources.includes(k), (v) => { seg.sources = v ? [...seg.sources, k] : seg.sources.filter((x) => x !== k); }, d.counts.sources[k] || 0))),
      Object.keys(d.tags || {}).length ? h('p.small.muted', 'O con estas etiquetas:') : null,
      Object.keys(d.tags || {}).length ? h('div.me-chips', Object.entries(d.tags).map(([t, n]) => chk(`#${t}`, seg.tags.includes(t), (v) => { seg.tags = v ? [...seg.tags, t] : seg.tags.filter((x) => x !== t); }, n))) : null,
      h('p', 'Se enviará a ', audience, h('span.muted.small', ' (sin contar a quienes se dieron de baja).')));
    countAud();
  })();
  const ed = mailEditor({ design, kind: 'campaign', sampleVars: sampleCampaign(), onChange: mark });
  const metaFields = [
    { key: 'name', label: 'Nombre interno', type: 'text' },
    { key: 'subject', label: 'Asunto', type: 'text', counter: true, help: 'Puedes personalizarlo: «{nombre}, tenemos novedades para ti».' },
    { key: 'preheader', label: 'Texto de vista previa', type: 'text', help: 'La línea gris que aparece junto al asunto en la bandeja de entrada.' },
    { key: 'from_name', label: 'Nombre del remitente (opcional)', type: 'text', placeholder: siteVars().sitio, help: 'Se envía desde la dirección configurada en el servidor (MAIL_FROM).' },
  ];
  put(box,
    h('div.row', { style: { marginBottom: '14px', flexWrap: 'wrap' } },
      h('a.btn.btn--ghost', { href: '#/mailing/campanas' }, icon('left'), 'Campañas'), h('span', { style: { flex: '1' } }),
      h('button.btn', { type: 'button', onclick: async () => { if (dirty && !(await save(true))) return; testDialog(`/api/admin/mailing/campaigns/${id}/test`); } }, icon('mail'), 'Enviar prueba'),
      saveBtn,
      h('button.btn.btn--accent', { type: 'button', onclick: send }, icon('rocket'), 'Enviar campaña')),
    h('div.ga-grid2.me-meta', h('div.card', renderFields(metaFields, meta, { noDraft: true, onChange: mark })), h('div.card', segBox)),
    h('div.card.me-card', ed.el));
  async function send() {
    if (!meta.subject) { toast('Escribe el asunto antes de enviar.', 'error'); return; }
    if (!(await save(true))) return;
    if (!(await confirmDialog('Enviar campaña', `Se enviará «${meta.subject}» a ${audience.textContent}. Cada correo incluye el enlace de baja. ¿Enviar ahora?`, { okLabel: 'Enviar ahora' }))) return;
    try {
      const r = await api(`/api/admin/mailing/campaigns/${id}/send`, { method: 'POST', body: { segment: seg } });
      toast(`Enviando a ${nf.format(r.total)} contactos…`);
      clear(box); campaign(box, id);
    } catch (e) { toast(e.message, 'error'); }
  }
  window.addEventListener('beforeunload', (e) => { if (dirty && alive(box)) { e.preventDefault(); e.returnValue = ''; } }, { once: true });
}

async function campaignReport(box, c) {
  const head = h('div');
  const prog = h('div.card');
  const rec = h('div.card');
  const frame = h('iframe.me-frame.me-frame--report', { title: 'Correo enviado', sandbox: 'allow-same-origin' });
  put(box, h('div.row', { style: { marginBottom: '14px' } }, h('a.btn.btn--ghost', { href: '#/mailing/campanas' }, icon('left'), 'Campañas'), h('span', { style: { flex: '1' } }), head), prog, h('div.ga-grid2', rec, h('div.card', h('h3', 'Correo'), frame)));
  frame.srcdoc = fillMail(c.html || '', sampleCampaign(), { origen: location.origin, desuscribir: '#', preheader: '' });
  let filter = '';
  let timer;
  const paint = (it, pending) => {
    const [sl, st] = CSTATUS[it.status] || CSTATUS.borrador;
    put(clear(head),
      it.status === 'enviando' ? h('button.btn', { type: 'button', onclick: async () => { try { await api(`/api/admin/mailing/campaigns/${it.id}/pause`, { method: 'POST' }); refresh(); } catch (e) { toast(e.message, 'error'); } } }, 'Pausar') : null,
      it.status === 'pausada' ? h('button.btn.btn--primary', { type: 'button', onclick: async () => { try { await api(`/api/admin/mailing/campaigns/${it.id}/resume`, { method: 'POST' }); refresh(); } catch (e) { toast(e.message, 'error'); } } }, 'Reanudar') : null,
      h('button.btn', { type: 'button', onclick: async () => { try { const r = await api(`/api/admin/mailing/campaigns/${it.id}/duplicate`, { method: 'POST' }); go(`/mailing/campanas/${r.item.id}`); } catch (e) { toast(e.message, 'error'); } } }, icon('copy'), 'Duplicar'),
      h('button.btn.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Eliminar campaña', 'Se borran la campaña y su historial de envíos.', { okLabel: 'Eliminar', danger: true })) { await api(`/api/admin/mailing/campaigns/${it.id}`, { method: 'DELETE' }); go('/mailing/campanas'); } } }, icon('trash')));
    const done = it.sent + it.failed;
    put(clear(prog),
      h('div.row', h('h2', { style: { margin: 0, flex: '1' } }, it.name), h('span.tag', { class: `tag--${st}` }, sl)),
      h('p.muted', `Asunto: ${it.subject}`),
      h('div.me-progress', h('span', { style: { width: `${it.total ? Math.round((done / it.total) * 100) : 0}%` } })),
      h('div.quote-stats', h('div.card', h('span.muted.small', 'Destinatarios'), h('strong', nf.format(it.total))), h('div.card', h('span.muted.small', 'Enviados'), h('strong', nf.format(it.sent))),
        h('div.card', h('span.muted.small', 'Aperturas'), h('strong', `${nf.format(it.opens)} · ${pct(it.opens, it.sent)}`)), h('div.card', h('span.muted.small', 'Con error'), h('strong', nf.format(it.failed)))),
      it.last_error ? h('p.error.small', it.last_error) : null,
      h('p.muted.small', it.status === 'enviando' ? `Quedan ${nf.format(pending ?? Math.max(0, it.total - done))}. El envío sigue en segundo plano aunque cierres esta pantalla (en Hostinger, con el cron o las visitas al sitio).` : it.finished ? `Terminó ${fmtDate(it.finished)}. Las aperturas son aproximadas: algunos correos bloquean las imágenes.` : ''));
  };
  async function loadRecipients() {
    let d;
    try { d = await api(`/api/admin/mailing/campaigns/${c.id}/recipients${filter ? `?status=${filter}` : ''}`); } catch (e) { clear(rec).append(h('p.error', e.message)); return; }
    clear(rec).append(h('div.row', h('h3', { style: { margin: 0, flex: '1' } }, 'Destinatarios'),
      h('select.input.input--sm', { style: { width: 'auto' }, onchange: (e) => { filter = e.target.value; loadRecipients(); } }, [['', 'Todos'], ...Object.entries(QSTATUS).map(([k, [l]]) => [k, l])].map(([k, l]) => h('option', { value: k, selected: k === filter }, l)))),
    d.items.length ? h('div.table-wrap', h('table.table', h('thead', h('tr', h('th', 'Contacto'), h('th', 'Estado'), h('th', 'Abierto'))),
      h('tbody', d.items.map((r) => { const [l, t] = QSTATUS[r.status] || ['—', '']; return h('tr', h('td', h('strong', r.name || r.email), r.name ? h('br') : null, r.name ? h('small.muted', r.email) : null), h('td', h('span.tag', { class: `tag--${t}`, title: r.error || '' }, l)), h('td', r.opened ? timeAgo(r.opened) : '—')); })))) : h('p.muted', 'Sin destinatarios en este filtro.'));
  }
  async function refresh() {
    clearTimeout(timer);
    let it = c;
    let pending;
    try {
      if (it.status === 'enviando') { const t = await api('/api/admin/mailing/tick', { method: 'POST' }); pending = t.pending; }
      it = (await api(`/api/admin/mailing/campaigns/${c.id}`)).item;
    } catch (e) { toast(e.message, 'error'); }
    c = it;
    paint(it, pending);
    loadRecipients();
    if (it.status === 'enviando' && alive(prog)) timer = setTimeout(refresh, 2500);
  }
  paint(c); refresh();
}

function testDialog(path, extra = {}) {
  const input = h('input.input', { type: 'email', value: (state.user && state.user.email) || '', placeholder: 'tu@correo.com' });
  modal({ title: 'Enviar una prueba', body: h('label.field', h('span.field__label', 'Enviar a'), input, h('p.field__help', 'Llega con «[Prueba]» en el asunto y datos de ejemplo.')),
    actions: [{ label: 'Cancelar' }, { label: 'Enviar prueba', primary: true, onClick: async () => { try { await api(path, { method: 'POST', body: { ...extra, to: input.value.trim() } }); toast(`Prueba enviada a ${input.value.trim()}`); return true; } catch (e) { toast(e.message, 'error'); return false; } } }] });
}

/* ---------- contactos ---------- */
function contacts(box) {
  const f = { q: '', status: '', source: '', tag: '', page: 1 };
  const kpis = h('div.quote-stats');
  const table = h('div.card');
  const pager = h('div.row');
  const tagSel = h('select.input.input--sm', { style: { width: 'auto' }, onchange: (e) => { f.tag = e.target.value; f.page = 1; load(); } });
  const q = h('input.input.input--search', { type: 'search', placeholder: 'Buscar por correo, nombre o etiqueta…', oninput: debounce(() => { f.q = q.value; f.page = 1; load(); }, 350) });
  const sel = (key, opts) => h('select.input.input--sm', { style: { width: 'auto' }, onchange: (e) => { f[key] = e.target.value; f.page = 1; load(); } }, opts.map(([k, l]) => h('option', { value: k }, l)));
  put(box,
    h('div.alert', icon('shield'), h('div', h('strong', 'Contactos registrados en la base de datos del sitio'), h('p.small', 'Se reúnen solos desde el cotizador, el formulario de contacto y los comentarios (sin spam). Escribe solo a quienes aceptaron recibir tus correos; las bajas se respetan siempre y nunca se comparten los correos con terceros.'))),
    kpis,
    h('div.row', { style: { marginBottom: '14px', flexWrap: 'wrap' } }, q,
      sel('source', [['', 'Todos los orígenes'], ...Object.entries(SOURCES)]), sel('status', [['', 'Activos y bajas'], ['activos', 'Solo activos'], ['baja', 'Dados de baja']]), tagSel,
      h('span', { style: { flex: '1' } }),
      h('button.btn.btn--sm', { type: 'button', onclick: () => editContact() }, icon('plus'), 'Añadir'),
      h('button.btn.btn--sm', { type: 'button', onclick: importDialog }, icon('upload'), 'Importar CSV'),
      h('button.btn.btn--sm', { type: 'button', onclick: exportCsv }, icon('download'), 'Exportar CSV')),
    table, pager);
  async function load() {
    let d;
    try { d = await api(`/api/admin/mailing/contacts?${new URLSearchParams(f)}`); } catch (e) { clear(table).append(h('p.error', e.message)); return; }
    clear(kpis).append(
      h('div.card', h('span.muted.small', 'Contactos'), h('strong', nf.format(d.counts.all))),
      h('div.card', h('span.muted.small', 'Activos'), h('strong', nf.format(d.counts.activos))),
      h('div.card', h('span.muted.small', 'Dados de baja'), h('strong', nf.format(d.counts.baja))),
      h('div.card', h('span.muted.small', 'Del cotizador'), h('strong', nf.format(d.counts.sources.cotizador || 0))));
    clear(tagSel).append(h('option', { value: '' }, 'Todas las etiquetas'), ...Object.keys(d.tags || {}).sort().map((t) => h('option', { value: t, selected: t === f.tag }, `#${t} (${d.tags[t]})`)));
    clear(table).append(d.items.length ? h('div.table-wrap', h('table.table',
      h('thead', h('tr', h('th', 'Contacto'), h('th', 'Origen'), h('th', 'Etiquetas'), h('th', 'Alta'), h('th', 'Estado'), h('th', ''))),
      h('tbody', d.items.map((c) => h('tr',
        h('td', h('strong', c.name || c.email), c.name ? h('br') : null, c.name ? h('small.muted', c.email) : null),
        h('td', String(c.sources || '').split(',').filter(Boolean).map((s) => h('span.tag', SOURCES[s] || s))),
        h('td', String(c.tags || '').split(',').filter(Boolean).map((t) => h('span.tag.tag--read', `#${t}`))),
        h('td', { title: fmtDate(c.created) }, fmtDate(c.created, false)),
        h('td', c.unsub ? h('span.tag.tag--spam', { title: fmtDate(c.unsub) }, 'Dado de baja') : h('span.tag.tag--approved', 'Activo')),
        h('td.td-actions', h('button.iconbtn', { type: 'button', title: 'Editar', onclick: () => editContact(c) }, icon('pen')),
          h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: async () => { if (await confirmDialog('Eliminar contacto', `¿Eliminar ${c.email} de la libreta? Si vuelve a escribir por el sitio, reaparecerá. Para que no reciba campañas, márcalo como dado de baja.`, { okLabel: 'Eliminar', danger: true })) { await api('/api/admin/mailing/contacts/delete', { method: 'POST', body: { email: c.email } }); load(); } } }, icon('trash')))))))) : h('div.empty', icon('users'), h('p', 'No hay contactos con estos filtros. Llegan solos cuando alguien cotiza, escribe o comenta en el sitio; también puedes añadirlos o importarlos.')));
    const pages = Math.ceil(d.total / d.per);
    put(clear(pager), pages > 1 ? [h('button.btn.btn--sm', { type: 'button', disabled: f.page <= 1, onclick: () => { f.page--; load(); } }, icon('left'), 'Anterior'), h('span.muted.small', `Página ${f.page} de ${pages} · ${nf.format(d.total)} contactos`), h('button.btn.btn--sm', { type: 'button', disabled: f.page >= pages, onclick: () => { f.page++; load(); } }, 'Siguiente', icon('right'))] : h('span.muted.small', `${nf.format(d.total)} contactos`));
  }
  function editContact(c) {
    const o = c ? { email: c.email, name: c.name, tags: String(c.tags || '').split(',').filter(Boolean).join(', '), unsub: !!c.unsub } : { email: '', name: '', tags: '', unsub: false };
    const fields = [{ key: 'email', label: 'Correo', type: 'text' }, { key: 'name', label: 'Nombre', type: 'text' }, { key: 'tags', label: 'Etiquetas', type: 'text', help: 'Separadas por comas (ej.: clientes, vip). Sirven para enviar campañas a un grupo.' }, { key: 'unsub', label: 'Dado de baja (no recibe campañas)', type: 'toggle', defaultOn: false }];
    const body = renderFields(fields, o, { noDraft: true });
    if (c) body.querySelector('input').disabled = true;
    modal({ title: c ? 'Editar contacto' : 'Añadir contacto', body: h('div', body, c ? null : h('p.note.small', 'Añade solo a personas que te dieron permiso para escribirles.')),
      actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: async () => { try { await api('/api/admin/mailing/contacts', { method: 'POST', body: o }); toast('Contacto guardado'); load(); return true; } catch (e) { toast(e.message, 'error'); return false; } } }] });
  }
  function importDialog() {
    const ta = h('textarea.input', { rows: 8, placeholder: 'correo,nombre,etiquetas\nana@empresa.com,Ana Ruiz,clientes\n…' });
    const file = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', onchange: async () => { const fl = file.files[0]; if (fl) ta.value = await fl.text(); } });
    const tags = h('input.input', { placeholder: 'Etiquetas para todos (opcional), ej.: feria-2026' });
    const consent = h('input', { type: 'checkbox' });
    modal({ title: 'Importar contactos', wide: true,
      body: h('div', h('p.muted.small', 'Pega o sube un CSV con columnas correo, nombre y etiquetas (la primera fila puede ser el encabezado). Máximo 5.000 por vez.'), file, ta, tags,
        h('label.switch', { style: { marginTop: '12px' } }, consent, h('span.switch__ui'), h('span.switch__text', 'Confirmo que estas personas aceptaron recibir correos de nuestra empresa.'))),
      actions: [{ label: 'Cancelar' }, { label: 'Importar', primary: true, onClick: async () => {
        if (!consent.checked) { toast('Confirma que tienes el permiso de estas personas.', 'error'); return false; }
        const rows = parseCsv(ta.value);
        if (!rows.length) { toast('No encontré correos en el texto.', 'error'); return false; }
        try { const r = await api('/api/admin/mailing/contacts/import', { method: 'POST', body: { rows, tags: tags.value } }); toast(`${r.added} nuevos · ${r.updated} actualizados${r.invalid ? ` · ${r.invalid} no válidos` : ''}`); load(); return true; } catch (e) { toast(e.message, 'error'); return false; }
      } }] });
  }
  async function exportCsv() {
    try {
      const d = await api(`/api/admin/mailing/contacts?${new URLSearchParams({ ...f, all: '1', page: 1 })}`);
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = [['correo', 'nombre', 'origen', 'etiquetas', 'alta', 'estado'].join(',')].concat(d.items.map((c) => [c.email, c.name, String(c.sources).split(',').filter(Boolean).join(' '), String(c.tags).split(',').filter(Boolean).join(' '), new Date(c.created).toISOString().slice(0, 10), c.unsub ? 'baja' : 'activo'].map(cell).join(',')));
      download('contactos.csv', `\uFEFF${rows.join('\n')}`, 'text/csv');
    } catch (e) { toast(e.message, 'error'); }
  }
  load();
}

export function parseCsv(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const cells = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',' || ch === ';' || ch === '\t') { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    const email = (cells.find((c) => /@/.test(c)) || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) continue;
    const rest = cells.map((c) => c.trim()).filter((c) => c && c !== email);
    out.push({ email, name: rest[0] || '', tags: rest.slice(1).join(',') });
  }
  return out;
}

/* ---------- plantillas del cotizador ---------- */
async function templates(box) {
  put(box, h('p.muted', 'Cargando…'));
  let d;
  try { d = await api('/api/admin/mailing/templates'); } catch (e) { clear(box).append(h('p.error', e.message)); return; }
  clear(box);
  const defs = defaultMailTemplates(state.draft);
  const saved = d.templates || {};
  const T = {};
  const dirty = new Set();
  for (const k of Object.keys(TPL)) T[k] = saved[k] ? JSON.parse(JSON.stringify(saved[k])) : JSON.parse(JSON.stringify(defs[k]));
  let cur = 'quoteClient';
  const pane = h('div');
  const saveBtn = h('button.btn.btn--primary', { type: 'button', onclick: save }, icon('check'), 'Guardar plantillas');
  const sub = h('div.tabs');
  put(box,
    mailNote(d.emailEnabled),
    h('div.row', { style: { marginBottom: '12px', flexWrap: 'wrap' } }, sub, h('span', { style: { flex: '1' } }),
      h('button.btn', { type: 'button', onclick: preview }, icon('eye'), 'Ver con datos reales'),
      h('button.btn', { type: 'button', onclick: () => testDialog('/api/admin/mailing/templates/render', { key: cur, design: withHtml(T[cur]) }) }, icon('mail'), 'Enviar prueba'),
      saveBtn),
    pane);
  const paintTabs = () => clear(sub).append(...Object.entries(TPL).map(([k, [l]]) => h(`a.tab${k === cur ? '.is-active' : ''}`, { href: '#', onclick: (e) => { e.preventDefault(); cur = k; paintTabs(); paint(); } }, l, saved[k] ? null : h('small.muted', ' · integrado'))));
  function paint() {
    const t = T[cur];
    const mark = () => { dirty.add(cur); saveBtn.textContent = 'Guardar cambios'; };
    const fields = [
      { key: 'enabled', label: 'Usar esta plantilla', type: 'toggle', help: 'Apagada, se usa el diseño integrado de siempre (con los textos de Cotizador → Correos).' },
      { key: 'subject', label: 'Asunto', type: 'text', help: 'Variables: {nombre}, {numero}, {precio}…' },
      { key: 'preheader', label: 'Texto de vista previa', type: 'text' },
    ];
    clear(pane).append(
      h('div.card.me-meta1', h('p.muted.small', TPL[cur][1]), renderFields(fields, t, { noDraft: true, onChange: mark }),
        h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: async () => { if (await confirmDialog('Restablecer plantilla', 'Vuelve al diseño inicial de esta plantilla. Pierdes los cambios no guardados.', { okLabel: 'Restablecer' })) { T[cur] = JSON.parse(JSON.stringify(defs[cur])); mark(); paint(); } } }, icon('undo'), 'Restablecer diseño')),
      h('div.card.me-card', mailEditor({ design: t, kind: 'quote', sampleVars: sampleQuote(), onChange: mark }).el));
  }
  async function save() {
    const out = {};
    for (const k of Object.keys(TPL)) if (saved[k] || dirty.has(k)) out[k] = withHtml(T[k]);
    try {
      const r = await api('/api/admin/mailing/templates', { method: 'PUT', body: { templates: out } });
      Object.assign(saved, r.templates || {});
      dirty.clear(); saveBtn.textContent = 'Guardado'; paintTabs();
      toast('Plantillas guardadas: los próximos correos del cotizador usan este diseño.');
    } catch (e) { toast(e.message, 'error'); }
  }
  async function preview() {
    try {
      const r = await api('/api/admin/mailing/templates/render', { method: 'POST', body: { key: cur, design: withHtml(T[cur]) } });
      const fr = h('iframe.me-frame.me-frame--modal', { title: 'Vista previa', sandbox: 'allow-same-origin' });
      fr.srcdoc = r.html || '<p style="font:14px Arial;padding:24px">Esta plantilla está apagada: se usa el diseño integrado.</p>';
      modal({ title: r.subject, wide: true, body: h('div', r.sample ? h('p.muted.small', 'Aún no hay cotizaciones reales: se usa una de ejemplo.') : h('p.muted.small', 'Con los datos de la última cotización recibida.'), fr) });
    } catch (e) { toast(e.message, 'error'); }
  }
  paintTabs(); paint();
}

export { MAIL_STYLE };
