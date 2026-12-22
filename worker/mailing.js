/* Elemente — Mailing: correos de campañas, firma de enlaces (baja y aperturas) y envío por lotes (Resend). */
import { compileMail, fillMail, fillText, mailToText } from '../src/site/mailer.js';
import { computeQuote, steps, questionsOf, optionsOf } from '../src/site/quote.js';

export const MAIL_SOURCES = { cotizador: 'Cotizador', contacto: 'Formulario de contacto', comentarios: 'Comentarios', manual: 'Añadidos a mano', importado: 'Importados (CSV)' };
export const TEMPLATE_KEYS = ['quoteClient', 'quoteFinal', 'quoteTeam'];
export const BATCH = 40;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sign(secret, msg, len = 24) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(msg)))).slice(0, len);
}

/* Diseño guardado desde el CMS: solo los campos conocidos y con tamaño limitado */
export function cleanDesign(d) {
  const x = d && typeof d === 'object' ? d : {};
  const blocks = (Array.isArray(x.blocks) ? x.blocks : []).slice(0, 80).filter((b) => b && typeof b === 'object' && typeof b.type === 'string');
  const out = { enabled: x.enabled !== false, name: String(x.name || '').slice(0, 120), subject: String(x.subject || '').slice(0, 250), preheader: String(x.preheader || '').slice(0, 250), style: x.style && typeof x.style === 'object' ? x.style : {}, blocks };
  if (JSON.stringify(out).length > 300000) throw new Error('El diseño es demasiado grande.');
  out.html = compileMail(out);
  return out;
}

export const siteVars = (C) => {
  const S = (C && C.settings) || {};
  return { sitio: S.siteName || 'Elemente', correo_sitio: S.email || '', telefono_sitio: S.phoneDisplay || '', whatsapp: S.whatsapp ? `https://wa.me/${String(S.whatsapp).replace(/\D/g, '')}` : '' };
};

/* Correo de una campaña para un destinatario (con enlace de baja obligatorio y píxel de apertura) */
export async function campaignMail(C, camp, r, origin, secret) {
  const vars = { ...siteVars(C), nombre: r.name || '', email: r.email };
  const unsub = `${origin}/api/mail/baja?e=${encodeURIComponent(r.email)}&t=${await sign(secret, r.email)}`;
  const subject = fillText(camp.subject, vars).slice(0, 250) || 'Novedades';
  let html = fillMail(camp.html || compileMail(JSON.parse(camp.design || '{}')), { ...vars, asunto: subject }, { desuscribir: esc(unsub), origen: origin, preheader: esc(fillText(camp.preheader, vars)), cotizacion: '', nota: '' });
  if (!html.includes(esc(unsub))) {
    html = html.replace('</body>', `<div style="padding:8px 12px 24px;text-align:center;font:12px Arial,Helvetica,sans-serif;color:#7a8b9b"><a href="${esc(unsub)}" style="color:#7a8b9b">Darme de baja</a></div></body>`);
  }
  if (r.id) html = html.replace('</body>', `<img src="${origin}/api/mail/o/${r.id}/${await sign(secret, `o${r.id}`, 16)}.gif" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px"></body>`);
  return { to: r.email, subject, html, text: mailToText(html), headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, fromName: camp.from_name || '' };
}

function fromWith(env, name) {
  const base = env.MAIL_FROM || 'Elemente <onboarding@resend.dev>';
  if (!name) return base;
  const addr = (base.match(/<([^>]+)>/) || [null, base])[1];
  return `${String(name).replace(/[<>"\r\n]/g, '').slice(0, 60)} <${addr}>`;
}

/* Lote de hasta 100 correos en una sola llamada a Resend */
export async function sendBatch(env, mails, replyTo) {
  if (!env.RESEND_API_KEY) return { ok: false, status: 'sin-clave', error: 'Falta RESEND_API_KEY en Cloudflare: el envío de campañas necesita Resend.' };
  if (!mails.length) return { ok: true };
  const body = mails.map((m) => ({ from: fromWith(env, m.fromName), to: [m.to], subject: m.subject, html: m.html, text: m.text, headers: m.headers, ...(replyTo ? { reply_to: replyTo } : {}) }));
  const res = await fetch('https://api.resend.com/emails/batch', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
  if (res.ok) return { ok: true };
  return { ok: false, status: res.status === 429 ? 'limite' : 'error', error: (await res.text().catch(() => '')).slice(0, 300) };
}

/* Cotización de ejemplo para previsualizar las plantillas (primera opción de cada pregunta) */
export function sampleQuote(C) {
  const cfg = C.quote || {};
  const answers = {};
  for (const st of steps(cfg)) for (const q of questionsOf(st)) { const o = optionsOf(q)[0]; if (o) answers[q.key] = q.type === 'multi' ? [o.key] : o.key; }
  const result = computeQuote(cfg, answers);
  return { id: 0, number: 'COT-0000', name: 'Cliente de ejemplo', email: 'cliente@ejemplo.com', phone: '+593 99 000 0000', company: 'Empresa de ejemplo', message: 'Este es un comentario de ejemplo.', result, final_total: result.oneTime, admin_note: 'Nota del equipo: aquí va el mensaje que escribes al enviar la propuesta final.' };
}

/* Contenido con las plantillas del CMS (guardadas en la base de datos) */
export const withTemplates = (C, templates) => ({ ...C, mailing: { ...(C.mailing || {}), templates: templates || {} } });

/* Páginas públicas de baja */
export function unsubPage(C, { state, email, action }) {
  const S = (C && C.settings) || {};
  const title = state === 'done' ? 'Listo, te diste de baja' : state === 'bad' ? 'Enlace no válido' : '¿Quieres dejar de recibir nuestros correos?';
  const body = state === 'done' ? `No volverás a recibir campañas de ${esc(S.siteName || 'nuestro equipo')} en <strong>${esc(email)}</strong>. Seguirás recibiendo las respuestas a cotizaciones o mensajes que nos envíes.`
    : state === 'bad' ? 'El enlace está incompleto o caducó. Responde a cualquiera de nuestros correos y te daremos de baja a mano.'
      : `Confirma para dejar de recibir campañas en <strong>${esc(email)}</strong>.<form method="post" action="${esc(action)}" style="margin-top:22px"><button type="submit" style="padding:14px 24px;border:0;border-radius:999px;background:#00e5e3;color:#050d18;font:700 15px Arial,Helvetica,sans-serif;cursor:pointer">Darme de baja</button></form>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title></head><body style="margin:0;background:#050d18;font:16px/1.6 Arial,Helvetica,sans-serif;color:#dfe8ef"><main style="max-width:520px;margin:12vh auto;padding:32px 28px;border:1px solid #1d2c3c;border-radius:18px;background:#0a1626"><div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#00e5e3">${esc(S.siteName || 'Elemente')}</div><h1 style="font-size:24px;line-height:1.25;color:#fff;margin:10px 0 12px">${esc(title)}</h1><p style="margin:0">${body}</p></main></body></html>`;
}
export const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0));
