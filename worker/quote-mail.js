/* Elemente — Correo de cotizaciones (estimación automática y propuesta final enviada desde el CMS). */
import { money, priceText } from '../src/site/quote.js';
import { compileMail, fillMail, fillText, mailToText } from '../src/site/mailer.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const abs = (origin, href) => (/^https?:\/\//.test(href || '') ? href : `${origin}/${String(href || 'contacto.html').replace(/^\/+/, '')}`);

/* q: registro guardado (con result y final_total). final: usa el precio final ajustado en el CMS */
export function quoteMail(C, q, origin, { final = false } = {}) {
  const cfg = C.quote || {};
  const E = cfg.email || {};
  const S = C.settings || {};
  const r = q.result;
  const hasFinal = final && q.final_total !== null && q.final_total !== undefined && q.final_total !== '';
  const fill = (s) => String(s || '')
    .replace(/\{nombre\}/g, q.name || '')
    .replace(/\{numero\}/g, q.number || '')
    .replace(/\{dias\}/g, String(cfg.validityDays || 30))
    .replace(/\{anticipo\}/g, `${cfg.depositPct || 0} %`);
  /* con precio final: se recalcula IVA, total y anticipo sobre ese valor */
  const base = hasFinal ? Number(q.final_total) : r.oneTime;
  const incl = !!cfg.pricesIncludeTax;
  const rate = Number(cfg.taxRate) || 0;
  const tax = Math.round((incl ? base - base / (1 + rate / 100) : base * rate / 100) * 100) / 100;
  const total = incl ? base : Math.round((base + tax) * 100) / 100;
  const deposit = Math.round(total * (Number(cfg.depositPct) || 0)) / 100;
  const main = hasFinal ? money(cfg, base) : priceText(cfg, r);
  const lineAmount = (l) => (l.mode === 'none' || !l.price ? (cfg.includedLabel || 'Incluido') : l.mode === 'percent' ? `${l.price > 0 ? '+' : '−'}${Math.abs(l.price)} %` : l.mode === 'monthly' ? `${money(cfg, l.price)}/mes` : money(cfg, l.price));
  const groups = {};
  r.lines.forEach((l) => { (groups[l.step] = groups[l.step] || []).push(l); });
  const rows = Object.entries(groups).map(([step, ls]) => `<tr><td colspan="2" style="padding:18px 0 6px;font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#1d5fd1">${esc(step)}</td></tr>${ls.map((l) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ef;font:14px/1.45 Arial,Helvetica,sans-serif;color:#071c30"><span style="color:#7a8b9b">${esc(l.question)}</span><br><strong>${esc(l.option)}</strong></td><td align="right" style="padding:8px 0;border-bottom:1px solid #e3e8ef;font:600 14px Arial,Helvetica,sans-serif;color:#071c30;white-space:nowrap">${esc(lineAmount(l))}</td></tr>`).join('')}`).join('');
  const sum = [
    hasFinal ? null : ['Subtotal de componentes', money(cfg, r.base)],
    !hasFinal && r.pct ? [`Ajustes (${r.pct > 0 ? '+' : '−'}${Math.abs(r.pct)} %)`, money(cfg, r.pctAmount)] : null,
    [hasFinal ? 'Precio final del proyecto' : `Inversión estimada${incl ? '' : ' (sin impuestos)'}`, hasFinal ? money(cfg, base) : priceText(cfg, r)],
    rate ? [`${cfg.taxLabel || 'IVA'} ${rate} %${incl ? ' (incluido)' : ''}`, money(cfg, tax)] : null,
    hasFinal || r.display === 'exact' ? ['Total', money(cfg, total)] : null,
    cfg.depositPct && (hasFinal || r.display === 'exact') ? [`Anticipo (${cfg.depositPct} %)`, money(cfg, deposit)] : null,
    r.monthly ? ['Mensualidad (soporte y mejoras)', `${money(cfg, r.monthlyTotal)}/mes`] : null,
  ].filter(Boolean);
  const cta = abs(origin, E.ctaHref);
  const wa = `https://wa.me/${String(S.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(`Hola, sobre la cotización ${q.number}.`)}`;
  const subject = fill(final ? E.finalSubject || 'Propuesta para tu sitio web' : E.subject || 'Tu cotización de sitio web');
  const note = final && q.admin_note ? `<tr><td style="padding:0 32px 8px"><div style="padding:16px 18px;border-radius:12px;background:#f4f6f9;font:14px/1.6 Arial,Helvetica,sans-serif;color:#071c30;white-space:pre-line">${esc(q.admin_note)}</div></td></tr>` : '';
  /* Bloque «Detalle de la cotización» y variables para las plantillas editables (CMS → Mailing) */
  const quoteRows = `<tr><td style="padding:8px 32px"><div style="padding:22px 24px;border-radius:14px;background:#050d18"><div style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#94abbd">${hasFinal ? 'Precio final' : r.display === 'exact' ? 'Inversión estimada' : 'Rango de inversión estimado'}</div>
<div style="margin-top:6px;font:700 30px/1.15 Arial,Helvetica,sans-serif;color:#00e5e3">${esc(main)}</div>
<div style="margin-top:6px;font:13px Arial,Helvetica,sans-serif;color:#c7d4df">${rate && !incl ? `+ ${esc(cfg.taxLabel || 'IVA')} ${rate} %` : ''}${r.monthly ? `${rate && !incl ? ' · ' : ''}+ ${esc(money(cfg, r.monthly))}/mes` : ''}</div></div></td></tr>
<tr><td style="padding:8px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
<tr><td style="padding:14px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sum.map(([k, v]) => `<tr><td style="padding:7px 0;border-bottom:1px dashed #d5dde6;font:14px Arial,Helvetica,sans-serif;color:#4b6377">${esc(k)}</td><td align="right" style="padding:7px 0;border-bottom:1px dashed #d5dde6;font:700 14px Arial,Helvetica,sans-serif;color:#071c30;white-space:nowrap">${esc(v)}</td></tr>`).join('')}</table></td></tr>
${q.message ? `<tr><td style="padding:6px 32px;font:13px/1.6 Arial,Helvetica,sans-serif;color:#4b6377"><strong>Comentario:</strong> ${esc(q.message)}</td></tr>` : ''}`;
  const tpl = mailTemplate(C, final ? 'quoteFinal' : 'quoteClient');
  if (tpl) {
    const vars = quoteVars(C, q, origin, main);
    const subj = fillText(tpl.subject, vars) || subject;
    const out = fillMail(tpl.html, { ...vars, asunto: subj }, { cotizacion: quoteRows, nota: note, origen: origin, preheader: esc(fillText(tpl.preheader, vars)) });
    return { subject: subj, html: out, text: mailToText(out), total, tax, deposit, main, quoteRows };
  }
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#eef2f6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#050d18;padding:28px 32px"><div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#00e5e3">${esc(S.siteName || 'Elemente')} · Cotización ${esc(q.number)}</div>
<div style="margin-top:10px;font:600 26px/1.2 Arial,Helvetica,sans-serif;color:#ffffff">${final ? 'Propuesta para tu proyecto' : 'Estimación de tu sitio web'}</div></td></tr>
<tr><td style="padding:26px 32px 8px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#071c30">${esc(fill(final ? E.finalIntro || E.intro : E.intro))}</td></tr>
${note}
<tr><td style="padding:8px 32px"><div style="padding:22px 24px;border-radius:14px;background:#050d18"><div style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#94abbd">${hasFinal ? 'Precio final' : r.display === 'exact' ? 'Inversión estimada' : 'Rango de inversión estimado'}</div>
<div style="margin-top:6px;font:700 30px/1.15 Arial,Helvetica,sans-serif;color:#00e5e3">${esc(main)}</div>
<div style="margin-top:6px;font:13px Arial,Helvetica,sans-serif;color:#c7d4df">${rate && !incl ? `+ ${esc(cfg.taxLabel || 'IVA')} ${rate} %` : ''}${r.monthly ? `${rate && !incl ? ' · ' : ''}+ ${esc(money(cfg, r.monthly))}/mes` : ''}</div></div></td></tr>
<tr><td style="padding:8px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
<tr><td style="padding:14px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sum.map(([k, v]) => `<tr><td style="padding:7px 0;border-bottom:1px dashed #d5dde6;font:14px Arial,Helvetica,sans-serif;color:#4b6377">${esc(k)}</td><td align="right" style="padding:7px 0;border-bottom:1px dashed #d5dde6;font:700 14px Arial,Helvetica,sans-serif;color:#071c30;white-space:nowrap">${esc(v)}</td></tr>`).join('')}</table></td></tr>
${q.message ? `<tr><td style="padding:6px 32px;font:13px/1.6 Arial,Helvetica,sans-serif;color:#4b6377"><strong>Tu comentario:</strong> ${esc(q.message)}</td></tr>` : ''}
<tr><td style="padding:22px 32px"><a href="${esc(cta)}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#00e5e3;color:#050d18;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">${esc(E.ctaLabel || 'Agendar una reunión')} ↗</a>
${S.whatsapp ? `&nbsp; <a href="${esc(wa)}" style="display:inline-block;padding:14px 22px;border-radius:999px;border:1px solid #c7d4df;color:#071c30;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">WhatsApp</a>` : ''}</td></tr>
<tr><td style="padding:18px 32px;background:#f4f6f9;font:12px/1.6 Arial,Helvetica,sans-serif;color:#7a8b9b">${esc(fill(E.footer))}<br>${esc(S.siteName || '')} · ${esc(S.email || '')}${S.phoneDisplay ? ` · ${esc(S.phoneDisplay)}` : ''}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${subject}\n\n${fill(final ? E.finalIntro || E.intro : E.intro)}\n\n${final && q.admin_note ? `${q.admin_note}\n\n` : ''}${hasFinal ? 'Precio final' : 'Estimación'}: ${main}${rate && !incl ? ` + ${cfg.taxLabel || 'IVA'} ${rate} %` : ''}${r.monthly ? ` · ${money(cfg, r.monthly)}/mes` : ''}\n\n${r.lines.map((l) => `• ${l.question}: ${l.option} — ${lineAmount(l)}`).join('\n')}\n\n${sum.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${fill(E.footer)}\n${E.ctaLabel || 'Agendar una reunión'}: ${cta}`;
  return { subject, html, text, total, tax, deposit, main, quoteRows };
}

/* Plantilla editable activa (CMS → Mailing → Plantillas). Sin plantilla se usa el diseño integrado. */
export function mailTemplate(C, key) {
  const t = ((C.mailing || {}).templates || {})[key];
  if (!t || t.enabled === false || !Array.isArray(t.blocks) || !t.blocks.length) return null;
  return { ...t, html: t.html || compileMail(t) };
}
export function quoteVars(C, q, origin, price) {
  const cfg = C.quote || {};
  const S = C.settings || {};
  return {
    nombre: q.name || '', email: q.email || '', telefono: q.phone || '—', empresa: q.company || '—', mensaje: q.message || '—', numero: q.number || '',
    precio: price || (q.result ? priceText(cfg, q.result) : ''), dias: String(cfg.validityDays || 30), anticipo: `${cfg.depositPct || 0} %`,
    sitio: S.siteName || 'Elemente', correo_sitio: S.email || '', telefono_sitio: S.phoneDisplay || '',
    whatsapp: `https://wa.me/${String(S.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(`Hola, sobre la cotización ${q.number || ''}.`)}`,
    enlace_cms: `${origin}/admin/#/cotizador/cotizaciones/${q.id || ''}`,
  };
}

/* Aviso interno al equipo cuando llega una cotización */
export function quoteNotice(C, q, origin) {
  const cfg = C.quote || {};
  const r = q.result;
  const subject = `Nueva cotización ${q.number}: ${priceText(cfg, r)} · ${q.name}`;
  const text = `${q.name} (${q.email}${q.phone ? ` · ${q.phone}` : ''}${q.company ? ` · ${q.company}` : ''}) pidió una cotización.\n\nEstimación: ${priceText(cfg, r)}${r.monthly ? ` + ${money(cfg, r.monthly)}/mes` : ''}\n\n${r.lines.map((l) => `• ${l.question}: ${l.option}`).join('\n')}${q.message ? `\n\nComentario: ${q.message}` : ''}\n\nRevísala, ajusta el precio final y envíala desde el CMS: ${origin}/admin/#/cotizador/cotizaciones/${q.id}`;
  const tpl = mailTemplate(C, 'quoteTeam');
  if (tpl) {
    const m = quoteMail(C, q, origin);
    const vars = quoteVars(C, q, origin, m.main);
    const rowsOnly = (m.quoteRows || '');
    const subj = fillText(tpl.subject, vars) || subject;
    const html = fillMail(tpl.html, { ...vars, asunto: subj }, { cotizacion: rowsOnly, nota: '', origen: origin, preheader: esc(fillText(tpl.preheader, vars)) });
    return { subject: subj, text, html };
  }
  return { subject, text };
}
