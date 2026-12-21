/* Medición propia del sitio (sin cookies de terceros ni datos personales).
   Clasifica cada visita como lo hace Google Analytics: canal, fuente, dispositivo,
   navegador y país. Solo se guardan contadores agregados por día. */
const SEARCH = [['google', 'Google'], ['bing', 'Bing'], ['yahoo', 'Yahoo'], ['duckduckgo', 'DuckDuckGo'], ['ecosia', 'Ecosia'], ['yandex', 'Yandex'], ['baidu', 'Baidu'], ['brave', 'Brave'], ['qwant', 'Qwant'], ['startpage', 'Startpage'], ['perplexity', 'Perplexity'], ['chatgpt', 'ChatGPT'], ['openai', 'ChatGPT'], ['claude', 'Claude'], ['gemini', 'Gemini'], ['copilot', 'Copilot']];
const SOCIAL = [['facebook', 'Facebook'], ['fb.', 'Facebook'], ['instagram', 'Instagram'], ['t.co', 'X (Twitter)'], ['twitter', 'X (Twitter)'], ['x.com', 'X (Twitter)'], ['linkedin', 'LinkedIn'], ['lnkd.in', 'LinkedIn'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['youtu.be', 'YouTube'], ['pinterest', 'Pinterest'], ['reddit', 'Reddit'], ['whatsapp', 'WhatsApp'], ['wa.me', 'WhatsApp'], ['threads', 'Threads'], ['telegram', 'Telegram'], ['behance', 'Behance']];
const AI = ['Perplexity', 'ChatGPT', 'Claude', 'Gemini', 'Copilot'];
const MAIL = /mail\.|outlook|gmail|yahoo\.com\/mail/;

export function hostOf(u) {
  try { return new URL(String(u)).hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '').replace(/^l\./, '').replace(/^lm\./, ''); } catch (e) { return ''; }
}
const match = (list, host) => { for (const [k, n] of list) if (host === k || host.includes(k.endsWith('.') ? k : `${k}.`) || host.startsWith(k)) return n; return ''; };

export function classifyHit({ ref = '', utmSource = '', utmMedium = '', ua = '', country = '' } = {}) {
  const host = hostOf(ref);
  const us = String(utmSource || '').toLowerCase().slice(0, 60);
  const um = String(utmMedium || '').toLowerCase().slice(0, 60);
  let channel = 'Directo';
  let source = '(directo)';
  if (um || us) {
    source = us || host || '(campaña)';
    if (/cpc|ppc|paid|ads?$/.test(um)) channel = /social|fb|ig|meta|tiktok/.test(`${um} ${us}`) ? 'Redes de pago' : 'Búsqueda de pago';
    else if (/mail/.test(um)) channel = 'Correo';
    else if (/social|sm|rss/.test(um) || match(SOCIAL, us)) channel = 'Redes sociales';
    else if (/display|banner/.test(um)) channel = 'Display';
    else channel = 'Campañas';
  } else if (host) {
    const se = match(SEARCH, host);
    const so = match(SOCIAL, host);
    if (se) { channel = AI.includes(se) ? 'Asistentes de IA' : 'Búsqueda orgánica'; source = se; }
    else if (so) { channel = 'Redes sociales'; source = so; }
    else if (MAIL.test(host)) { channel = 'Correo'; source = host; }
    else { channel = 'Referencias'; source = host; }
  }
  const u = String(ua);
  const device = /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(u) ? 'Tablet' : /Mobi|iPhone|iPod|Android|Opera Mini|IEMobile/i.test(u) ? 'Móvil' : 'Ordenador';
  const browser = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Otro';
  const os = /Windows/.test(u) ? 'Windows' : /iPhone|iPad|iPod/.test(u) ? 'iOS' : /Mac OS X/.test(u) ? 'macOS' : /Android/.test(u) ? 'Android' : /Linux/.test(u) ? 'Linux' : 'Otro';
  const cc = /^[A-Z]{2}$/.test(String(country).toUpperCase()) && !/^(XX|T1)$/i.test(country) ? String(country).toUpperCase() : '';
  return { channel, source: source.slice(0, 80), device, browser, os, country: cc };
}
