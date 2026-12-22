/* Elemente CMS — Cotizador: cotizaciones recibidas (precio final y envío al cliente) y configuración de precios. */
import { h, put, icon, clear, state, can, api, toast, confirmDialog, go, fmtDate, timeAgo } from './core.js';
import { renderGroups } from './fields.js';
import { createPreview } from './preview.js';
import { QUOTE_GROUPS, PAGES } from './schema.js';
import { money, priceText } from '../quote.js';

const cfg = () => state.draft.quote || {};
const STATUS = { nueva: ['Nueva', 'pending'], contactado: ['Contactado', 'read'], enviada: ['Propuesta enviada', 'read'], aceptada: ['Aceptada', 'approved'], rechazada: ['Rechazada', 'spam'], spam: ['Spam (cuarentena)', 'archived'] };
const MAIL = { enviado: ['Correo enviado', 'approved'], error: ['Error al enviar', 'spam'], 'sin-clave': ['Correo sin configurar', 'pending'] };
const tabs = (cur) => h('div.tabs', [['cotizaciones', 'Cotizaciones recibidas'], ['configurar', 'Precios, pasos y textos']].map(([k, l]) => h(`a.tab${k === cur ? '.is-active' : ''}`, { href: `#/cotizador/${k}` }, l)));
const lineAmount = (c, l) => (l.mode === 'none' || !l.price ? (c.includedLabel || 'Incluido') : l.mode === 'percent' ? `${l.price > 0 ? '+' : '−'}${Math.abs(l.price)} %` : l.mode === 'monthly' ? `${money(c, l.price)}/mes` : money(c, l.price));

export function viewQuote(main, { tab = 'cotizaciones', id } = {}) {
  if (!can('quotes')) {
    put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Tu rol no incluye el cotizador.')));
    return undefined;
  }
  if (tab === 'configurar') return settings(main);
  put(main,
    h('header.vhead', h('div', h('h1', 'Cotizador'), h('p.muted', 'Cotizaciones que los clientes generan en el sitio. Ajusta el precio final y envíalo por correo.')),
      h('div.vhead__actions', h('a.btn', { href: '/cotizador.html', target: '_blank', rel: 'noopener' }, icon('external'), 'Ver cotizador'))),
    tabs('cotizaciones'));
  const box = h('div');
  put(main, box);
  if (id) return detail(box, id);
  return inbox(box);
}

/* aviso sobre el envío de correos */
function mailAlert(d) {
  if (!d.emailEnabled) return h('div.alert.alert--warn', icon('mail'), h('div', h('strong', 'El envío de correos aún no está configurado'), h('p', state.platform === 'php' ? 'Las cotizaciones se guardan aquí, pero el envío de correo está desactivado. Actívalo en Servidor y hosting → «Envío de correo» (el correo del hosting funciona sin claves).' : 'Las cotizaciones se guardan aquí y el cliente ve su resultado en pantalla, pero no se envía el correo. Para activarlo: crea una cuenta en resend.com, verifica tu dominio (p. ej. elemente.digital) y añade en Cloudflare → Workers → elemente-website → Settings → Variables and Secrets el secreto RESEND_API_KEY y la variable MAIL_FROM (p. ej. «Elemente <hola@tudominio.com>»). Mientras tanto puedes usar «Abrir en mi correo» en cada cotización.')));
  if (!d.customFrom) return h('div.alert.alert--warn', icon('mail'), h('div', h('strong', 'Falta un remitente propio (MAIL_FROM)'), h('p', 'Con el remitente de prueba de Resend solo llegan correos a la cuenta dueña de Resend. Para enviar cotizaciones a tus clientes verifica tu dominio en Resend y define la variable MAIL_FROM en Cloudflare.')));
  return null;
}

function inbox(box) {
  const f = { status: 'all', q: '', page: 1 };
  const stats = h('div.quote-stats');
  const table = h('div.card');
  const more = h('button.btn.btn--sm', { type: 'button', hidden: true, onclick: () => { f.page++; load(true); } }, 'Cargar más');
  const alertBox = h('div');
  const q = h('input.input.input--search', { type: 'search', placeholder: 'Buscar por nombre, correo, empresa o número…', oninput: debounce(() => { f.q = q.value; f.page = 1; load(); }, 350) });
  const sel = h('select.input.input--sm', { style: { width: 'auto' }, onchange: (e) => { f.status = e.target.value; f.page = 1; load(); } }, [['all', 'Todos los estados'], ...Object.entries(STATUS).map(([k, [l]]) => [k, l])].map(([k, l]) => h('option', { value: k }, l)));
  put(box, alertBox, stats, h('div.row', { style: { marginBottom: '14px' } }, q, sel, h('span', { style: { flex: '1' } }), h('a.btn.btn--sm', { href: '/api/admin/quotes/export.csv', download: 'cotizaciones.csv' }, icon('download'), 'Exportar CSV')), table, h('div.row', { style: { justifyContent: 'center', marginTop: '14px' } }, more));
  let rows = [];
  async function load(append) {
    let d;
    try { d = await api(`/api/admin/quotes?${new URLSearchParams({ ...f, size: 30 })}`); } catch (e) { clear(table).append(h('p.error', e.message)); return; }
    clear(alertBox); const a = mailAlert(d); if (a) alertBox.append(a);
    clear(stats).append(
      h('div.card', h('span.muted.small', 'Total recibidas'), h('strong', String(d.stats.total))),
      h('div.card', h('span.muted.small', 'Nuevas sin atender'), h('strong', String(d.stats.pending))),
      h('div.card', h('span.muted.small', 'Últimos 30 días'), h('strong', String(d.stats.last30.n || 0))),
      h('div.card', h('span.muted.small', 'Aceptadas (30 días)'), h('strong', String(d.stats.last30.won || 0))));
    rows = append ? rows.concat(d.items) : d.items;
    const c = cfg();
    clear(table).append(rows.length ? h('div.table-wrap', h('table.table',
      h('thead', h('tr', h('th', 'Número'), h('th', 'Fecha'), h('th', 'Cliente'), h('th', 'Estimación'), h('th', 'Precio final'), h('th', 'Estado'), h('th', 'Correo'))),
      h('tbody', rows.map((it) => {
        const [sl, st] = STATUS[it.status] || STATUS.nueva;
        const [ml, mt] = MAIL[it.email_status] || ['—', ''];
        return h('tr.quote-row', { onclick: () => go(`/cotizador/cotizaciones/${it.id}`), tabindex: 0, onkeydown: (e) => { if (e.key === 'Enter') go(`/cotizador/cotizaciones/${it.id}`); } },
          h('td', h('strong', it.number)), h('td', { title: fmtDate(it.created) }, timeAgo(it.created)),
          h('td', h('strong', it.name), h('br'), h('small.muted', `${it.email}${it.company ? ` · ${it.company}` : ''}`)),
          h('td', priceText(c, it.result), it.result.monthly ? h('small.muted', ` + ${money(c, it.result.monthly)}/mes`) : null),
          h('td', it.final_total !== null && it.final_total !== undefined ? h('strong', money(c, it.final_total)) : h('span.muted', '—')),
          h('td', h('span.tag', { class: `tag--${st}` }, sl)), h('td', mt ? h('span.tag', { class: `tag--${mt}`, title: it.email_error || '' }, ml) : '—'));
      })))) : h('div.empty', icon('mail'), h('p', 'Aún no hay cotizaciones. Cuando un cliente complete el cotizador del sitio, aparecerá aquí.')));
    more.hidden = !(d.pages > f.page);
  }
  load();
}

async function detail(box, id) {
  put(box, h('p.muted', 'Cargando…'));
  let q;
  let list;
  try { q = (await api(`/api/admin/quotes/${id}`)).item; list = await api('/api/admin/quotes?size=1'); } catch (e) { put(clear(box), h('p.error', e.message)); return; }
  const c = cfg();
  const r = q.result;
  const groups = {};
  r.lines.forEach((l) => { (groups[l.step] = groups[l.step] || []).push(l); });
  const finalIn = h('input.input.input--amount', { type: 'number', step: 'any', min: 0, value: q.final_total ?? r.oneTime, inputmode: 'decimal' });
  const note = h('textarea.input', { rows: 5, placeholder: 'Mensaje personal que se incluye en el correo (alcance, plazos, condiciones…)' }, q.admin_note || '');
  const status = h('select.input', Object.entries(STATUS).map(([k, [l]]) => h('option', { value: k, selected: k === q.status }, l)));
  const totals = h('div');
  const frame = h('iframe.quote-email', { title: 'Vista previa del correo', src: `/api/admin/quotes/${q.id}/email?final=1` });
  const mailInfo = h('p.muted.small');
  const fallback = h('div');
  const paintTotals = () => {
    const base = Number(finalIn.value) || 0;
    const rate = Number(c.taxRate) || 0;
    const incl = !!c.pricesIncludeTax;
    const tax = incl ? base - base / (1 + rate / 100) : base * rate / 100;
    const total = incl ? base : base + tax;
    clear(totals).append(h('dl.kv',
      h('dt', 'Estimación del cotizador'), h('dd', priceText(c, r)),
      h('dt', `${c.taxLabel || 'IVA'} ${rate} %`), h('dd', money(c, Math.round(tax * 100) / 100)),
      h('dt', 'Total para el cliente'), h('dd', h('strong', money(c, Math.round(total * 100) / 100))),
      c.depositPct ? h('dt', `Anticipo (${c.depositPct} %)`) : null, c.depositPct ? h('dd', money(c, Math.round(total * c.depositPct) / 100)) : null,
      r.monthly ? h('dt', 'Mensualidad') : null, r.monthly ? h('dd', `${money(c, r.monthlyTotal)}/mes`) : null));
  };
  const paintMail = (it) => { const [ml] = MAIL[it.email_status] || ['Sin enviar']; mailInfo.textContent = `${ml}${it.sent_at ? ` · última vez ${timeAgo(it.sent_at)}` : ''}${it.email_error ? ` · ${it.email_error}` : ''}`; };
  finalIn.addEventListener('input', paintTotals);
  const save = async (silent) => {
    const res = await api(`/api/admin/quotes/${q.id}`, { method: 'PATCH', body: { finalTotal: finalIn.value, adminNote: note.value, status: status.value } });
    q = res.item;
    frame.src = `/api/admin/quotes/${q.id}/email?final=1&t=${Date.now()}`;
    if (!silent) toast('Cotización guardada');
  };
  const send = h('button.btn.btn--primary', { type: 'button', onclick: async () => {
    if (!(await confirmDialog('Enviar propuesta al cliente', `Se enviará a ${q.email} con el precio final de ${money(c, Number(finalIn.value) || 0)}${c.taxRate ? ` + ${c.taxLabel || 'IVA'}` : ''}.`, { okLabel: 'Enviar' }))) return;
    send.disabled = true;
    try {
      const res = await api(`/api/admin/quotes/${q.id}/send`, { method: 'POST', body: { finalTotal: finalIn.value, adminNote: note.value } });
      q = res.item; paintMail(q); status.value = q.status;
      frame.src = `/api/admin/quotes/${q.id}/email?final=1&t=${Date.now()}`;
      clear(fallback);
      if (res.sent) toast(`Propuesta enviada a ${q.email}`);
      else {
        toast(res.status === 'sin-clave' ? 'El correo no está configurado: usa «Abrir en mi correo».' : `No se pudo enviar: ${res.error}`, 'warn', 8000);
        fallback.append(h('a.btn', { href: res.mailto }, icon('mail'), 'Abrir en mi correo'));
      }
    } catch (e) { toast(e.message, 'error'); }
    send.disabled = false;
  } }, icon('mail'), 'Enviar al cliente por correo');
  put(clear(box),
    h('div.row', { style: { marginBottom: '14px' } }, h('button.btn.btn--sm', { type: 'button', onclick: () => go('/cotizador/cotizaciones') }, icon('left'), 'Volver'), h('span', { style: { flex: '1' } }),
      h('a.btn.btn--sm', { href: `/api/admin/quotes/${q.id}/email?final=1`, target: '_blank', rel: 'noopener' }, icon('external'), 'Ver / imprimir'),
      h('button.btn.btn--sm.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Eliminar cotización', `Se eliminará ${q.number}.`, { okLabel: 'Eliminar', danger: true })) { await api(`/api/admin/quotes/${q.id}`, { method: 'DELETE' }); toast('Cotización eliminada'); go('/cotizador/cotizaciones'); } } }, icon('trash'), 'Eliminar')),
    mailAlert(list) || '',
    h('div.quote-detail',
      h('div',
        h('div.card', h('p.muted.small', `${q.number} · ${fmtDate(q.created)}`), h('h2', q.name),
          h('p', h('a', { href: `mailto:${q.email}` }, q.email), q.phone ? [' · ', h('a', { href: `https://wa.me/${String(q.phone).replace(/\D/g, '')}`, target: '_blank', rel: 'noopener' }, `${q.phone} (WhatsApp)`)] : null, q.company ? ` · ${q.company}` : ''),
          q.message ? h('p.note', q.message) : null,
          h('p.quote-big', priceText(c, r), r.monthly ? h('small.muted', ` + ${money(c, r.monthly)}/mes`) : null)),
        h('div.card', h('h3', 'Lo que eligió el cliente'), h('table.quote-lines', h('tbody', Object.entries(groups).map(([st, ls]) => [h('tr.grp', h('td', { colspan: 2 }, st)), ...ls.map((l) => h('tr', h('td', h('span.muted', l.question), h('br'), l.option), h('td', lineAmount(c, l))))]))),
          h('dl.kv', h('dt', 'Subtotal'), h('dd', money(c, r.base)), r.pct ? h('dt', `Ajustes (${r.pct} %)`) : null, r.pct ? h('dd', money(c, r.pctAmount)) : null, r.minApplied ? h('dt', 'Inversión mínima aplicada') : null, r.minApplied ? h('dd', money(c, c.minTotal)) : null, h('dt', 'Cálculo'), h('dd', money(c, r.oneTime)))),
        h('div.card', h('h3', 'Vista previa del correo'), frame)),
      h('div',
        h('div.card', h('h3', 'Precio final y envío'),
          h('label.field', h('span.field__label', 'Precio final (sin impuestos)'), h('div.amount', finalIn)),
          totals,
          h('label.field', h('span.field__label', 'Mensaje para el cliente (opcional)'), note),
          h('label.field', h('span.field__label', 'Estado'), status),
          h('div.row', h('button.btn', { type: 'button', onclick: () => save().catch((e) => toast(e.message, 'error')) }, icon('check'), 'Guardar'), send),
          mailInfo, fallback))));
  paintTotals();
  paintMail(q);
}

function settings(main) {
  const panel = h('div',
    tabs('configurar'),
    h('p.note', 'Cambia precios, pasos, preguntas, condiciones y textos. La vista previa se actualiza al instante; el cotizador del sitio cambia al pulsar Publicar.'),
    renderGroups(QUOTE_GROUPS, (state.draft.quote = state.draft.quote || {})),
    h('h3.subhead', 'Textos de la página'),
    renderGroups(PAGES.cotizador.groups, (state.draft.pages.cotizador = state.draft.pages.cotizador || {})));
  const preview = createPreview({ route: 'cotizador.html' });
  const side = h('aside.editor__panel', h('div.editor__head', h('div.editor__titles', h('h1', 'Cotizador'), h('p.muted', 'Precios, pasos, correos y textos'))), h('div.editor__scroll', panel));
  main.classList.add('main--editor');
  main.append(h('div.editor', side, preview.el));
  return () => { preview.destroy(); main.classList.remove('main--editor'); };
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
