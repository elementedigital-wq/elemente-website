/* Elemente — Correos por bloques (estilo Brevo).
   Un diseño es { subject, preheader, style: {...}, blocks: [...] }. compileMail() lo convierte en un
   HTML de correo compatible (tablas y estilos en línea) con marcadores que el servidor completa al
   enviar: {nombre}, {email}… (texto, se escapan) y {{cotizacion}}, {{nota}}, {{desuscribir}},
   {{origen}}, {{preheader}} (HTML ya preparado). Así Cloudflare y Hostinger solo rellenan el HTML. */

export const MAIL_STYLE = { bg: '#eef2f6', card: '#ffffff', text: '#071c30', muted: '#7a8b9b', accent: '#00e5e3', dark: '#050d18', font: 'Arial,Helvetica,sans-serif', width: 640, radius: 16 };

export const MAIL_BLOCKS = {
  header: { label: 'Cabecera', icon: 'layers' },
  heading: { label: 'Título', icon: 'pen' },
  text: { label: 'Texto', icon: 'pages' },
  image: { label: 'Imagen', icon: 'image' },
  imagetext: { label: 'Imagen + texto', icon: 'grid' },
  button: { label: 'Botón', icon: 'link' },
  divider: { label: 'Separador', icon: 'menu' },
  spacer: { label: 'Espacio', icon: 'down' },
  quote: { label: 'Detalle de la cotización', icon: 'briefcase', only: 'quote' },
  note: { label: 'Nota del equipo (propuesta)', icon: 'chat', only: 'quote' },
  footer: { label: 'Pie', icon: 'mail' },
  html: { label: 'HTML libre', icon: 'code' },
};

/* Variables disponibles según el tipo de correo */
export const MAIL_VARS = {
  quote: [['{nombre}', 'Nombre del cliente'], ['{email}', 'Correo del cliente'], ['{telefono}', 'Teléfono'], ['{empresa}', 'Empresa'], ['{mensaje}', 'Comentario del cliente'], ['{numero}', 'Número de cotización'], ['{precio}', 'Precio o rango'], ['{dias}', 'Días de validez'], ['{anticipo}', 'Anticipo (%)'], ['{sitio}', 'Nombre del sitio'], ['{correo_sitio}', 'Correo del sitio'], ['{telefono_sitio}', 'Teléfono del sitio'], ['{whatsapp}', 'Enlace de WhatsApp'], ['{enlace_cms}', 'Enlace a la cotización en el CMS']],
  campaign: [['{nombre}', 'Nombre del contacto'], ['{email}', 'Correo del contacto'], ['{sitio}', 'Nombre del sitio'], ['{correo_sitio}', 'Correo del sitio'], ['{telefono_sitio}', 'Teléfono del sitio'], ['{whatsapp}', 'Enlace de WhatsApp']],
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const color = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(String(v || '')) ? v : d);
const num = (v, d, min = 0, max = 2000) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const align = (v) => (['left', 'center', 'right'].includes(v) ? v : 'left');

/* Enlaces e imágenes: absolutas, relativas al sitio ({{origen}}) o imágenes incluidas del sitio */
export function mailUrl(v, kind = 'link') {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^(https?:|mailto:|tel:)/i.test(s) || /^\{[a-z_]+\}$/.test(s) || s.startsWith('{{')) return s;
  if (/^javascript:/i.test(s)) return '';
  if (kind === 'image' && /^[a-z0-9-]+$/i.test(s)) return `{{origen}}/assets/images/${s}-1280.webp`;
  return `{{origen}}/${s.replace(/^\/+/, '')}`;
}

/* Texto con formato sencillo: **negrita**, *cursiva*, [texto](enlace), saltos de línea y párrafos */
export function mailRich(s, linkColor) {
  return String(s || '').split(/\n{2,}/).map((p) => esc(p)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+?)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${esc(mailUrl(u.replace(/&amp;/g, '&')))}" style="color:${linkColor};text-decoration:underline">${t}</a>`)
    .replace(/\n/g, '<br>')).map((p) => `<p style="margin:0 0 12px">${p}</p>`).join('').replace(/<p style="margin:0 0 12px">((?:(?!<p).)*)<\/p>$/, '<p style="margin:0">$1</p>');
}

const td = (inner, { pad = '8px 32px', bg = '', extra = '' } = {}) => `<tr><td style="padding:${pad};${bg ? `background:${bg};` : ''}${extra}">${inner}</td></tr>`;

function block(b, st) {
  const F = st.font;
  const pad = (top, bottom) => `${num(b.padTop, top, 0, 120)}px 32px ${num(b.padBottom, bottom, 0, 120)}px`;
  const bg = b.bg ? color(b.bg, '') : '';
  switch (b.type) {
    case 'header': {
      const hb = color(b.bg, st.dark);
      const logo = b.logo ? `<img src="${esc(mailUrl(b.logo, 'image'))}" alt="${esc(b.logoAlt || '')}" width="${num(b.logoWidth, 140, 40, 400)}" style="display:block;border:0;max-width:100%;height:auto;margin:0 ${align(b.align) === 'center' ? 'auto' : '0'} 14px">` : '';
      return td(`${logo}${b.eyebrow ? `<div style="font:700 12px ${F};letter-spacing:.2em;text-transform:uppercase;color:${color(b.accent, st.accent)}">${esc(b.eyebrow)}</div>` : ''}${b.title ? `<div style="margin-top:${b.eyebrow ? 10 : 0}px;font:600 ${num(b.size, 26, 14, 48)}px/1.2 ${F};color:${color(b.color, '#ffffff')}">${esc(b.title)}</div>` : ''}`, { pad: pad(28, 28), bg: hb, extra: `text-align:${align(b.align)}` });
    }
    case 'heading':
      return td(`<div style="font:700 ${num(b.size, 22, 12, 48)}px/1.25 ${F};color:${color(b.color, st.text)};text-align:${align(b.align)}">${esc(b.text)}</div>`, { pad: pad(18, 6), bg });
    case 'text':
      return td(`<div style="font:${num(b.size, 15, 11, 24)}px/1.6 ${F};color:${color(b.color, st.text)};text-align:${align(b.align)}">${mailRich(b.text, color(b.link, '#1d5fd1'))}</div>`, { pad: pad(10, 10), bg });
    case 'image': {
      const src = mailUrl(b.src, 'image');
      if (!src) return '';
      const w = num(b.width, 100, 10, 100);
      const img = `<img src="${esc(src)}" alt="${esc(b.alt || '')}" width="${Math.round((st.width - 64) * w / 100)}" style="display:inline-block;border:0;width:${w}%;max-width:100%;height:auto;border-radius:${num(b.radius, 12, 0, 40)}px">`;
      return td(b.href ? `<a href="${esc(mailUrl(b.href))}" target="_blank">${img}</a>` : img, { pad: b.full ? '0' : pad(10, 10), bg, extra: `text-align:${align(b.align || 'center')};line-height:0` });
    }
    case 'imagetext': {
      const src = mailUrl(b.src, 'image');
      const img = src ? `<img src="${esc(src)}" alt="${esc(b.alt || '')}" width="240" style="display:block;border:0;width:100%;max-width:240px;height:auto;border-radius:${num(b.radius, 12, 0, 40)}px">` : '';
      const txt = `${b.title ? `<div style="font:700 18px/1.3 ${F};color:${st.text};margin:0 0 8px">${esc(b.title)}</div>` : ''}<div style="font:14px/1.6 ${F};color:${st.text}">${mailRich(b.text, '#1d5fd1')}</div>${b.btnLabel ? `<div style="margin-top:12px"><a href="${esc(mailUrl(b.btnHref))}" style="font:700 14px ${F};color:${color(b.btnColor, '#1d5fd1')};text-decoration:none">${esc(b.btnLabel)} →</a></div>` : ''}`;
      const cells = [`<td width="44%" valign="top" style="padding:0 ${b.side === 'right' ? '0 0 16px' : '16px 0 0'}">${b.href ? `<a href="${esc(mailUrl(b.href))}">${img}</a>` : img}</td>`, `<td valign="top">${txt}</td>`];
      if (b.side === 'right') cells.reverse();
      return td(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells.join('')}</tr></table>`, { pad: pad(12, 12), bg });
    }
    case 'button': {
      const outline = b.style === 'outline';
      const c = color(b.bg, st.accent);
      const a = `<a href="${esc(mailUrl(b.href))}" target="_blank" style="display:${b.full ? 'block' : 'inline-block'};padding:14px 26px;border-radius:${num(b.radius, 999, 0, 999)}px;${outline ? `border:2px solid ${c};color:${c}` : `background:${c};color:${color(b.color, st.dark)}`};font:700 15px ${F};text-decoration:none;text-align:center">${esc(b.label || 'Botón')}</a>`;
      const second = b.label2 ? `&nbsp; <a href="${esc(mailUrl(b.href2))}" target="_blank" style="display:inline-block;padding:12px 24px;border-radius:${num(b.radius, 999, 0, 999)}px;border:2px solid #c7d4df;color:${st.text};font:700 15px ${F};text-decoration:none">${esc(b.label2)}</a>` : '';
      return td(a + second, { pad: pad(14, 14), bg, extra: `text-align:${align(b.align)}` });
    }
    case 'divider':
      return td(`<div style="height:1px;line-height:1px;font-size:1px;background:${color(b.color, '#e3e8ef')}">&nbsp;</div>`, { pad: pad(12, 12), bg });
    case 'spacer':
      return td(`<div style="height:${num(b.height, 24, 4, 200)}px;line-height:1px;font-size:1px">&nbsp;</div>`, { pad: '0', bg });
    case 'quote':
      return '{{cotizacion}}';
    case 'note':
      return '{{nota}}';
    case 'footer': {
      const fc = color(b.color, st.muted);
      const unsub = b.unsubscribe !== false ? `<br><a href="{{desuscribir}}" style="color:${fc};text-decoration:underline">${esc(b.unsubLabel || 'Darme de baja')}</a>` : '';
      return td(`<div style="font:12px/1.6 ${F};color:${fc};text-align:${align(b.align)}">${mailRich(b.text, fc)}${unsub}</div>`, { pad: pad(18, 18), bg: color(b.bg, '#f4f6f9') });
    }
    case 'html':
      return td(String(b.code || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, ''), { pad: pad(8, 8), bg });
    default:
      return '';
  }
}

/* Diseño → HTML completo del correo (con marcadores) */
export function compileMail(design, opts = {}) {
  const d = design || {};
  const st = { ...MAIL_STYLE, ...(d.style || {}) };
  st.bg = color(st.bg, MAIL_STYLE.bg); st.card = color(st.card, MAIL_STYLE.card); st.text = color(st.text, MAIL_STYLE.text);
  st.accent = color(st.accent, MAIL_STYLE.accent); st.dark = color(st.dark, MAIL_STYLE.dark); st.muted = color(st.muted, MAIL_STYLE.muted);
  st.width = num(st.width, 640, 480, 760);
  st.font = String(st.font || MAIL_STYLE.font).replace(/[<>;{}"]/g, '');
  const rows = (d.blocks || []).map((b, i) => {
    if (!b || !b.type || b.hidden === true) return '';
    if (opts.editor && (b.type === 'quote' || b.type === 'note')) {
      const label = b.type === 'quote' ? '🧾 Detalle de la cotización: precio o rango, opciones elegidas, IVA, anticipo y mensualidad' : '📝 Nota del equipo (la que escribes al enviar la propuesta final)';
      return `<tr data-b="${i}"><td style="padding:8px 32px"><div style="padding:22px;border:2px dashed #9fb3c4;border-radius:14px;text-align:center;font:14px/1.5 ${st.font};color:#4b6377">${label}</div></td></tr>`;
    }
    const out = block(b, st);
    if (opts.editor && !out) return `<tr data-b="${i}"><td style="padding:8px 32px"><div style="padding:26px;border:2px dashed #c7d4df;border-radius:12px;text-align:center;font:14px ${st.font};color:#7a8b9b">${esc((MAIL_BLOCKS[b.type] || {}).label || 'Bloque')}: complétalo en el panel derecho</div></td></tr>`;
    return opts.editor ? out.replace(/^<tr>/, `<tr data-b="${i}">`) : out;
  }).join('\n');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>{asunto}</title></head>
<body style="margin:0;padding:0;background:${st.bg}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">{{preheader}}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${st.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="${st.width}" cellpadding="0" cellspacing="0" style="max-width:${st.width}px;width:100%;background:${st.card};border-radius:${num(st.radius, 16, 0, 40)}px;overflow:hidden">
${rows}
</table></td></tr></table></body></html>`;
}

/* Rellena un HTML compilado. vars: texto (se escapa). raw: fragmentos HTML ({{clave}}) */
export function fillMail(html, vars = {}, raw = {}) {
  let out = String(html || '');
  for (const [k, v] of Object.entries(raw)) out = out.split(`{{${k}}}`).join(String(v ?? ''));
  out = out.replace(/\{\{(cotizacion|nota|desuscribir|preheader)\}\}/g, '');
  return out.replace(/\{([a-z_]+)\}/g, (m, k) => (k in vars ? esc(vars[k]) : m));
}
export const fillText = (s, vars = {}) => String(s || '').replace(/\{([a-z_]+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m));

/* Versión de texto para clientes de correo sin HTML */
export function mailToText(html) {
  return String(html || '').replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<div style="display:none[\s\S]*?<\/div>/i, '')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, u, t) => `${t.replace(/<[^>]+>/g, '')} (${u})`)
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* Plantillas iniciales: reproducen el diseño actual de los correos del cotizador con los textos de
   «Cotizador → Correos» (C = contenido), para que al personalizarlas nada cambie hasta que edites. */
export function defaultMailTemplates(C = {}) {
  const E = ((C.quote || {}).email) || {};
  const cta = E.ctaLabel || 'Agendar una reunión';
  const href = E.ctaHref || 'contacto.html';
  const foot = (t) => ({ type: 'footer', text: `${t ? `${t}\n` : ''}{sitio} · {correo_sitio} · {telefono_sitio}`, unsubscribe: false });
  return {
    quoteClient: { enabled: true, name: 'Estimación al cliente', subject: E.subject || 'Tu cotización de sitio web · {numero}', preheader: 'Tu estimación está lista: {precio}', style: { ...MAIL_STYLE }, blocks: [
      { type: 'header', eyebrow: '{sitio} · Cotización {numero}', title: 'Estimación de tu sitio web' },
      { type: 'text', text: E.intro || 'Hola {nombre}, gracias por cotizar con nosotros.', padTop: 26 },
      { type: 'quote' },
      { type: 'button', label: `${cta} ↗`, href, label2: 'WhatsApp', href2: '{whatsapp}' },
      foot(E.footer),
    ] },
    quoteFinal: { enabled: true, name: 'Propuesta final al cliente', subject: E.finalSubject || 'Propuesta para tu sitio web · {numero}', preheader: 'Tu propuesta final: {precio}', style: { ...MAIL_STYLE }, blocks: [
      { type: 'header', eyebrow: '{sitio} · Cotización {numero}', title: 'Propuesta para tu proyecto' },
      { type: 'text', text: E.finalIntro || E.intro || 'Hola {nombre}, te compartimos la propuesta final de tu proyecto.', padTop: 26 },
      { type: 'note' },
      { type: 'quote' },
      { type: 'button', label: `${cta} ↗`, href, label2: 'WhatsApp', href2: '{whatsapp}' },
      foot(E.footer),
    ] },
    quoteTeam: { enabled: true, name: 'Aviso al equipo', subject: 'Nueva cotización {numero}: {precio} · {nombre}', preheader: '{nombre} pidió una cotización', style: { ...MAIL_STYLE }, blocks: [
      { type: 'header', eyebrow: 'Nueva cotización {numero}', title: '{nombre} pidió una cotización', size: 22 },
      { type: 'text', text: '**Correo:** {email}\n**Teléfono:** {telefono}\n**Empresa:** {empresa}\n**Comentario:** {mensaje}', padTop: 22 },
      { type: 'quote' },
      { type: 'button', label: 'Revisar y enviar la propuesta ↗', href: '{enlace_cms}' },
      foot('Aviso automático del cotizador de {sitio}.'),
    ] },
  };
}

export function defaultCampaignDesign(siteName = 'Elemente') {
  return { style: { ...MAIL_STYLE }, blocks: [
    { type: 'header', eyebrow: siteName, title: 'Novedades para tu negocio' },
    { type: 'image', src: 'sol-sitios-web', alt: '', full: true },
    { type: 'heading', text: 'Hola {nombre} 👋' },
    { type: 'text', text: 'Escribe aquí tu mensaje. Usa **negrita**, *cursiva* y [enlaces](https://ejemplo.com).' },
    { type: 'button', label: 'Ver más ↗', href: 'index.html' },
    { type: 'footer', text: 'Recibes este correo porque nos escribiste o cotizaste en {sitio}.\n{sitio} · {correo_sitio}', unsubscribe: true },
  ] };
}
