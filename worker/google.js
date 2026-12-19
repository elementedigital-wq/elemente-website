/* Elemente CMS — conexión con Google (Analytics 4 y Search Console) para el panel «Analítica».
   Usa una cuenta de servicio de Google Cloud: la clave privada se guarda solo en el servidor
   (nunca vuelve al navegador) y el servidor firma un JWT RS256 para pedir un token de acceso.
   El navegador solo puede pedir las consultas de la lista blanca de abajo, siempre sobre la
   propiedad y el sitio elegidos al conectar. El equivalente PHP está en php/lib/google.php. */

export const GOOGLE_KEY = 'google:conn';
const TOKEN_KEY = 'google:token';
const SCOPES = 'https://www.googleapis.com/auth/analytics.edit https://www.googleapis.com/auth/webmasters';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const WM = 'https://www.googleapis.com/webmasters/v3';
const MAX_BODY = 20000;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (s) => b64url(new TextEncoder().encode(s));
const now = () => Date.now();

/* ---------- clave de la cuenta de servicio ---------- */
export function parseServiceKey(raw) {
  let k = raw;
  if (typeof raw === 'string') { try { k = JSON.parse(raw); } catch (e) { return { error: 'El archivo no es un JSON válido. Sube el archivo .json que descargaste de Google Cloud.' }; } }
  if (!k || typeof k !== 'object') return { error: 'Falta la clave de la cuenta de servicio.' };
  if (k.type !== 'service_account') return { error: 'Ese JSON no es una clave de cuenta de servicio (type debe ser "service_account").' };
  const email = String(k.client_email || '').trim();
  const pem = String(k.private_key || '');
  if (!/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(email)) return { error: 'La clave no tiene un client_email válido de cuenta de servicio.' };
  if (!/-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/.test(pem)) return { error: 'La clave no contiene private_key en formato PEM.' };
  return { sa: { client_email: email, private_key: pem, private_key_id: String(k.private_key_id || '').slice(0, 80), project_id: String(k.project_id || '').slice(0, 120) } };
}
export const validProperty = (p) => /^\d{5,15}$/.test(String(p || ''));
export const validSite = (s) => /^(https?:\/\/[^\s/]+\/([^\s]*\/)?|sc-domain:[a-z0-9.-]+\.[a-z]{2,})$/i.test(String(s || ''));
/* La URL pertenece a la propiedad de Search Console elegida */
export function urlInSite(u, site) {
  let url;
  try { url = new URL(String(u)); } catch (e) { return false; }
  if (!/^https?:$/.test(url.protocol)) return false;
  if (String(site).startsWith('sc-domain:')) { const d = site.slice(10).toLowerCase(); const h = url.hostname.toLowerCase(); return h === d || h.endsWith(`.${d}`); }
  return url.href.startsWith(site);
}
/* Datos públicos de la conexión (sin la clave) */
export function publicConn(c) {
  if (!c || !c.sa) return { connected: false };
  return { connected: true, email: c.sa.client_email, project: c.sa.project_id || '', propertyId: c.propertyId || '', propertyName: c.propertyName || '', account: c.account || '', scSite: c.scSite || '', connectedAt: c.connectedAt || 0, by: c.by || '' };
}

/* ---------- token de acceso ---------- */
function pemToDer(pem) {
  const b = atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}
export async function signJwt(sa, iat = Math.floor(now() / 1000)) {
  const head = { alg: 'RS256', typ: 'JWT' };
  if (sa.private_key_id) head.kid = sa.private_key_id;
  const claims = { iss: sa.client_email, scope: SCOPES, aud: TOKEN_URL, iat, exp: iat + 3600 };
  const input = `${b64urlText(JSON.stringify(head))}.${b64urlText(JSON.stringify(claims))}`;
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input));
  return `${input}.${b64url(sig)}`;
}
async function fetchToken(sa, fetchFn) {
  let jwt;
  try { jwt = await signJwt(sa); } catch (e) { return { error: 'No se pudo leer la clave privada de la cuenta de servicio.' }; }
  const res = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${jwt}` });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) return { error: `Google rechazó la clave: ${data.error_description || data.error || res.status}. Revisa que la cuenta de servicio exista y la clave no esté revocada.` };
  return { token: data.access_token, exp: now() + (Number(data.expires_in) || 3600) * 1000 };
}
/* kv: { get(k), set(k, v), del(k) } (asíncronos) */
async function accessToken(kv, conn, fetchFn, force = false) {
  const cached = force ? null : await kv.get(TOKEN_KEY);
  if (cached && cached.token && cached.exp > now() + 120000 && cached.email === conn.sa.client_email) return { token: cached.token };
  const t = await fetchToken(conn.sa, fetchFn);
  if (t.error) return t;
  await kv.set(TOKEN_KEY, { token: t.token, exp: t.exp, email: conn.sa.client_email });
  return { token: t.token };
}

/* ---------- consultas permitidas ---------- */
const enc = encodeURIComponent;
const QUERIES = {
  'ga.accounts': { method: 'GET', url: () => `${ADMIN}/accountSummaries?pageSize=200` },
  'ga.streams': { method: 'GET', prop: true, url: (c) => `${ADMIN}/properties/${c.propertyId}/dataStreams?pageSize=50` },
  'ga.keyEvents': { method: 'GET', prop: true, url: (c) => `${ADMIN}/properties/${c.propertyId}/keyEvents?pageSize=200` },
  'ga.keyEvent.create': {
    method: 'POST', prop: true, url: (c) => `${ADMIN}/properties/${c.propertyId}/keyEvents`,
    body: (b) => (/^[a-z][a-z0-9_]{0,39}$/i.test(String((b || {}).eventName || '')) ? { eventName: b.eventName, countingMethod: 'ONCE_PER_EVENT' } : { error: 'Nombre de evento no válido.' }),
  },
  'ga.batch': { method: 'POST', prop: true, url: (c) => `${DATA}/properties/${c.propertyId}:batchRunReports`, body: (b) => (b && Array.isArray(b.requests) && b.requests.length && b.requests.length <= 5 ? { requests: b.requests } : { error: 'Consulta no válida.' }) },
  'ga.realtime': { method: 'POST', prop: true, url: (c) => `${DATA}/properties/${c.propertyId}:runRealtimeReport`, body: (b) => (b && typeof b === 'object' ? b : {}) },
  'sc.sites': { method: 'GET', url: () => `${WM}/sites` },
  'sc.query': { method: 'POST', site: true, url: (c) => `${WM}/sites/${enc(c.scSite)}/searchAnalytics/query`, body: (b) => (b && typeof b === 'object' ? b : {}) },
  'sc.sitemaps': { method: 'GET', site: true, url: (c) => `${WM}/sites/${enc(c.scSite)}/sitemaps` },
  'sc.sitemap.submit': {
    method: 'PUT', site: true, url: (c, b) => `${WM}/sites/${enc(c.scSite)}/sitemaps/${enc(b.feed)}`,
    check: (c, b) => (b && urlInSite(b.feed, c.scSite) && /\.xml(\?.*)?$/i.test(String(b.feed)) ? null : 'El sitemap debe ser un .xml dentro del sitio de Search Console.'),
  },
  'sc.inspect': {
    method: 'POST', site: true, url: () => 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
    check: (c, b) => (b && urlInSite(b.url, c.scSite) ? null : 'La URL debe pertenecer al sitio de Search Console.'),
    body: (b, c) => ({ inspectionUrl: String(b.url), siteUrl: c.scSite, languageCode: 'es' }),
  },
};
export const QUERY_NAMES = Object.keys(QUERIES);

/* Mensaje claro para los errores más comunes de Google */
export function googleError(status, data, api) {
  const e = (data && data.error) || {};
  const msg = String(e.message || (typeof data.error === 'string' ? data.error : '') || `Error ${status}`).slice(0, 400);
  const st = String(e.status || '');
  const sc = String(api || '').startsWith('sc.');
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(msg + st)) {
    const which = sc ? 'Google Search Console API' : api === 'ga.batch' || api === 'ga.realtime' ? 'Google Analytics Data API' : 'Google Analytics Admin API';
    return { error: `Activa la «${which}» en tu proyecto de Google Cloud (APIs y servicios → Biblioteca) y vuelve a intentarlo en unos minutos.`, reason: 'api-disabled', detail: msg };
  }
  if (status === 403 || st === 'PERMISSION_DENIED') {
    return { error: sc ? 'La cuenta de servicio no tiene acceso a este sitio. Agrégala como usuario en Search Console (Configuración → Usuarios y permisos) con permiso «Completo».' : 'La cuenta de servicio no tiene acceso a esta propiedad. Agrégala en Google Analytics (Administrar → Gestión de acceso a la propiedad) como «Lector», o «Editor» para marcar eventos clave.', reason: 'permission', detail: msg };
  }
  if (status === 429 || st === 'RESOURCE_EXHAUSTED') return { error: 'Google limitó temporalmente las consultas (cuota). Espera unos minutos.', reason: 'quota', detail: msg };
  if (status === 409 || st === 'ALREADY_EXISTS') return { error: 'Ya existe.', reason: 'exists', detail: msg };
  return { error: `Google respondió: ${msg}`, reason: 'google', detail: msg };
}

export async function googleQuery(kv, api, body, fetchFn = fetch) {
  const q = QUERIES[api];
  if (!q) return { error: 'Consulta no permitida.', status: 400 };
  const conn = await kv.get(GOOGLE_KEY);
  if (!conn || !conn.sa) return { error: 'Google no está conectado. Conéctalo en Analítica → Conexión.', status: 409, reason: 'not-connected' };
  if (q.prop && !validProperty(conn.propertyId)) return { error: 'Elige una propiedad de Google Analytics en Analítica → Conexión.', status: 409, reason: 'no-property' };
  if (q.site && !validSite(conn.scSite)) return { error: 'Elige un sitio de Search Console en Analítica → Conexión.', status: 409, reason: 'no-site' };
  const b = body && typeof body === 'object' ? body : {};
  if (JSON.stringify(b).length > MAX_BODY) return { error: 'Consulta demasiado grande.', status: 400 };
  const bad = q.check ? q.check(conn, b) : null;
  if (bad) return { error: bad, status: 400 };
  let payload;
  if (q.method === 'POST' || q.method === 'PUT') {
    payload = q.body ? q.body(b, conn) : undefined;
    if (payload && payload.error) return { error: payload.error, status: 400 };
  }
  const call = async (force) => {
    const t = await accessToken(kv, conn, fetchFn, force);
    if (t.error) return { tokenError: t.error };
    const res = await fetchFn(q.url(conn, b), { method: q.method, headers: { Authorization: `Bearer ${t.token}`, ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: payload !== undefined ? JSON.stringify(payload) : undefined });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: { message: text.slice(0, 200) } }; }
    return { res, data };
  };
  let r = await call(false);
  if (r.tokenError) return { error: r.tokenError, status: 424, reason: 'token' };
  if (r.res.status === 401) { r = await call(true); if (r.tokenError) return { error: r.tokenError, status: 424, reason: 'token' }; }
  if (!r.res.ok) return { ...googleError(r.res.status, r.data, api), status: r.res.status === 429 ? 429 : 424 };
  return { ok: true, data: r.data };
}

/* Conectar o actualizar: clave nueva (opcional), propiedad y sitio */
export async function googleConnect(kv, b, who, fetchFn = fetch) {
  const prev = (await kv.get(GOOGLE_KEY)) || null;
  let sa = prev && prev.sa;
  if (b.key) {
    const p = parseServiceKey(b.key);
    if (p.error) return { error: p.error };
    const t = await fetchToken(p.sa, fetchFn);
    if (t.error) return { error: t.error };
    sa = p.sa;
    await kv.set(TOKEN_KEY, { token: t.token, exp: t.exp, email: sa.client_email });
  }
  if (!sa) return { error: 'Sube la clave JSON de la cuenta de servicio.' };
  const next = { sa, propertyId: prev ? prev.propertyId || '' : '', propertyName: prev ? prev.propertyName || '' : '', account: prev ? prev.account || '' : '', scSite: prev ? prev.scSite || '' : '', connectedAt: prev && !b.key ? prev.connectedAt : now(), by: who };
  if (b.propertyId !== undefined) {
    if (b.propertyId && !validProperty(b.propertyId)) return { error: 'El ID de propiedad debe ser numérico (por ejemplo 412345678).' };
    next.propertyId = String(b.propertyId || '');
    next.propertyName = String(b.propertyName || '').slice(0, 120);
    next.account = String(b.account || '').slice(0, 120);
  }
  if (b.scSite !== undefined) {
    if (b.scSite && !validSite(b.scSite)) return { error: 'El sitio de Search Console debe ser una URL con / final (https://tudominio.com/) o sc-domain:tudominio.com.' };
    next.scSite = String(b.scSite || '');
  }
  await kv.set(GOOGLE_KEY, next);
  return { ok: true, connection: publicConn(next) };
}
export async function googleDisconnect(kv) { await kv.del(GOOGLE_KEY); await kv.del(TOKEN_KEY); return { ok: true, connection: { connected: false } }; }
