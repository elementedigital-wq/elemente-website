/* Elemente — escudo anti-spam (reglas comunes).
   Se usa en el Worker (Cloudflare) y el CMS; php/lib/spam.php es la versión para Hostinger.
   Cada envío público (contacto, comentarios, cotizador) pasa por estas capas:
   1. Trampa oculta (campo «website» que solo rellenan los robots).
   2. Verificación invisible: un token firmado de un solo uso que el navegador obtiene al empezar a
      escribir y resuelve con una pequeña prueba de trabajo (como ALTCHA o Friendly Captcha). Sin
      cookies ni datos personales. Un robot que envía directo al servidor no lo tiene.
   3. Tiempo mínimo para rellenar, límites por IP y detección de envíos duplicados.
   4. Listas de bloqueo (IP, correos, dominios y palabras) editables en el CMS.
   5. Contenido sospechoso: enlaces, HTML, vocabulario de spam, alfabetos ajenos, texto sin sentido
      y correos desechables.
   6. Cloudflare Turnstile opcional (si guardas sus claves en el CMS).
   Resultado: «ok», «spam» (se guarda en la carpeta de spam, sin correos) o «block» (se descarta
   en silencio: el robot cree que lo logró). */

export const SPAM_DEFAULTS = {
  enabled: true,
  pow: true,
  difficulty: 14,
  minSeconds: 3,
  maxLinks: 1,
  noJs: 'spam',
  builtinWords: true,
  latinOnly: true,
  disposable: true,
  blockWords: '',
  blockEmails: '',
  blockIps: '',
  turnstileSiteKey: '',
};

export const SPAM_FORMS = { contact: 'Formulario de contacto', comments: 'Comentarios', quote: 'Cotizador' };

export const SPAM_REASONS = {
  trampa: 'Rellenó el campo trampa oculto',
  'token-invalido': 'Verificación invisible falsa o manipulada',
  'token-usado': 'Verificación reutilizada (envío repetido por un robot)',
  'token-caducado': 'Verificación caducada (página abierta muchas horas)',
  'sin-verificacion': 'Envío sin la verificación invisible (robot o navegador sin JavaScript)',
  rapido: 'Enviado demasiado rápido para una persona',
  captcha: 'No superó Cloudflare Turnstile',
  'ip-bloqueada': 'IP en la lista de bloqueo',
  'correo-bloqueado': 'Correo o dominio en la lista de bloqueo',
  'palabra-bloqueada': 'Contiene una palabra bloqueada',
  enlaces: 'Demasiados enlaces',
  'nombre-enlace': 'Enlace o correo en el campo del nombre',
  html: 'Código HTML o BBCode en el mensaje',
  vocabulario: 'Vocabulario típico de spam',
  alfabeto: 'Escrito sobre todo en otro alfabeto',
  'sin-sentido': 'Texto aleatorio sin sentido',
  desechable: 'Correo temporal o desechable',
  duplicado: 'Mensaje idéntico a uno reciente',
  sospechoso: 'Varias señales sospechosas a la vez',
};

/* Palabras que por sí solas delatan el spam */
const STRONG_WORDS = ['viagra', 'cialis', 'levitra', 'casino', 'porn', 'porno', 'xxx', 'escort', 'onlyfans', 'nude', 'sexcam', 'hentai', 'replica watches', 'payday loan', 'binary option', 'opciones binarias', 'crypto signals', 'forex signals', 'kamagra', 'tramadol', 'xanax'];
/* Frases frecuentes en spam comercial (cuentan como señal débil: un cliente real también puede hablar de SEO o tráfico) */
const WEAK_WORDS = ['bitcoin', 'crypto', 'criptomoneda', 'forex', 'backlink', 'guest post', 'seo services', 'seo expert', 'first page of google', 'rank your website', 'increase your traffic', 'web traffic', 'buy followers', 'comprar seguidores', 'make money', 'ganar dinero', 'work from home', 'trabaja desde casa', 'loan', 'préstamo rápido', 'click here', 'haz clic aquí', 'limited time', '100% free', 'dating', 'betting', 'apuestas', 'unsubscribe', 'lead generation', 'outsourcing', 'app development company', 'dear sir', 'dear website owner', 'i noticed your website', 'we are a team of', 'whatsapp me', 'telegram'];
const DISPOSABLE = ['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', '10minutemail.net', 'temp-mail.org', 'tempmail.com', 'tempmail.net', 'tempmailo.com', 'tempr.email', 'yopmail.com', 'yopmail.net', 'trashmail.com', 'trashmail.de', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc', 'mohmal.com', 'emailondeck.com', 'fakeinbox.com', 'throwawaymail.com', 'mintemail.com', 'mytemp.email', 'spamgourmet.com', 'mailnesia.com', 'mailcatch.com', 'moakt.com', 'tmail.ws', 'tmpmail.org', 'tmpmail.net', 'burnermail.io', 'inboxkitten.com', 'mail.tm', 'emailfake.com', 'luxusmail.org', 'harakirimail.com', 'mailpoof.com', 'spambox.us', 'grr.la', 'mailsac.com', 'discard.email', 'linshiyouxiang.net', 'byom.de', 'cock.li'];

const list = (v) => String(v || '').split(/[\n,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
const LETTER = /\p{L}/gu;
const LATIN = /[\p{Script=Latin}]/gu;

export function spamConfig(C) {
  const a = ((C || {}).settings || {}).antispam || {};
  return { ...SPAM_DEFAULTS, ...a };
}

export function ipBlocked(ip, cfg) {
  const v = String(ip || '').toLowerCase();
  if (!v) return false;
  return list(cfg.blockIps).some((r) => (r.endsWith('*') ? v.startsWith(r.slice(0, -1)) : r.endsWith('.') || r.endsWith(':') ? v.startsWith(r) : v === r));
}
export function emailBlocked(email, cfg) {
  const e = String(email || '').toLowerCase().trim();
  if (!e) return false;
  const dom = e.split('@')[1] || '';
  return list(cfg.blockEmails).some((r) => (r.includes('@') && !r.startsWith('@') ? e === r : dom === r.replace(/^@/, '') || dom.endsWith(`.${r.replace(/^@/, '')}`)));
}
export function isDisposable(email) {
  const dom = String(email || '').toLowerCase().split('@')[1] || '';
  return !!dom && DISPOSABLE.some((d) => dom === d || dom.endsWith(`.${d}`));
}
const hasWord = (text, w) => (/^[\p{L}\d ]+$/u.test(w) ? new RegExp(`(^|[^\\p{L}\\d])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\d])`, 'iu').test(text) : text.includes(w));
/* Palabras largas sin vocales o con mayúsculas y minúsculas mezcladas al azar («xKqTzpLmw»): típico de robots */
function gibberish(text) {
  const words = String(text).match(/\p{L}{9,}/gu) || [];
  return words.some((w) => !/[aeiouáéíóúüyàèìòù]/i.test(w) || (/[a-z]/.test(w) && (w.slice(1).match(/[A-Z]/g) || []).length >= 3 && !/^[A-Z]+$/.test(w)));
}
export function linkCount(text) { return (String(text || '').match(/(https?:\/\/|www\.)[^\s<>"']+/gi) || []).length; }

/* input: { form, cfg, honeypot, guard: {status, ageMs}, turnstile: null|true|false, ip, email, name, text, duplicate } */
export function spamCheck(input) {
  const cfg = { ...SPAM_DEFAULTS, ...(input.cfg || {}) };
  const reasons = [];
  const block = (r) => ({ action: 'block', reasons: [r] });
  if (input.honeypot) return block('trampa');
  if (cfg.enabled === false) return { action: 'ok', reasons };
  if (ipBlocked(input.ip, cfg)) return block('ip-bloqueada');
  if (emailBlocked(input.email, cfg)) return block('correo-bloqueado');
  if (input.turnstile === false) return block('captcha');
  const g = input.guard || {};
  if (cfg.pow !== false) {
    if (g.status === 'invalid' || g.status === 'wrongform') return block('token-invalido');
    if (g.status === 'reused') return block('token-usado');
    if (g.status === 'missing') { if (cfg.noJs === 'block') return block('sin-verificacion'); reasons.push('sin-verificacion'); }
    if (g.status === 'expired') reasons.push('token-caducado');
    if (g.status === 'ok' && g.ageMs < Math.max(0, Number(cfg.minSeconds) || 0) * 1000) reasons.push('rapido');
  }
  const name = String(input.name || '');
  const text = String(input.text || '');
  const all = `${name}\n${text}`.toLowerCase();
  let weak = 0;
  if (linkCount(text) > Math.max(0, Number(cfg.maxLinks ?? 1))) reasons.push('enlaces');
  if (/https?:\/\/|www\.|\.(com|net|ru|xyz|top|info)\b|@/i.test(name)) reasons.push('nombre-enlace');
  if (/<\s*a\s|<\/?(div|span|script|iframe|img|p|b|strong)\b[^>]*>|\[(url|link|img)[=\]]/i.test(all)) reasons.push('html');
  const bw = list(cfg.blockWords);
  if (bw.some((w) => hasWord(all, w))) reasons.push('palabra-bloqueada');
  if (cfg.builtinWords !== false) {
    if (STRONG_WORDS.some((w) => hasWord(all, w))) reasons.push('vocabulario');
    else weak += WEAK_WORDS.filter((w) => hasWord(all, w)).length;
  }
  if (cfg.latinOnly !== false) {
    const letters = (all.match(LETTER) || []).length;
    const latin = (all.match(LATIN) || []).length;
    if (letters >= 12 && latin / letters < 0.7) reasons.push('alfabeto');
  }
  if (gibberish(`${name} ${text}`)) weak += 1;
  if (cfg.disposable !== false && isDisposable(input.email)) reasons.push('desechable');
  if (input.duplicate) reasons.push('duplicado');
  if (weak >= 2) reasons.push('sospechoso');
  return { action: reasons.length ? 'spam' : 'ok', reasons };
}

/* Bits a cero al inicio de un resumen SHA-256 (prueba de trabajo) */
export function zeroBits(bytes) {
  let n = 0;
  for (const b of bytes) { if (b === 0) { n += 8; continue; } n += Math.clz32(b) - 24; break; }
  return n;
}
/* Huella del contenido para detectar duplicados */
export function contentKey(form, email, text) {
  const s = `${form}|${String(email || '').toLowerCase().trim()}|${String(text || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 400)}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + s.length.toString(36);
}
