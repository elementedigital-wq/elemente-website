/* Elemente CMS — conexión con Google (Analytics 4, Search Console y Tag Manager) para el panel «Analítica».
   Dos formas de conectar:
   · «Iniciar sesión con Google» (OAuth, como Site Kit de WordPress): la persona entra con su cuenta de
     Google, acepta los permisos y elige la propiedad. El servidor guarda solo el token de actualización.
   · Cuenta de servicio (alternativa avanzada): clave JSON y JWT RS256 firmado en el servidor.
   Las claves y tokens se guardan solo en el servidor y nunca vuelven al navegador. El navegador solo
   puede pedir las consultas de la lista blanca, siempre sobre la propiedad y el sitio elegidos.
   El equivalente PHP está en php/lib/google.php. */

export const GOOGLE_KEY = 'google:conn';
const TOKEN_KEY = 'google:token';
const APP_KEY = 'google:app';
const STATE_KEY = 'google:state';
const API_SCOPES = 'https://www.googleapis.com/auth/analytics.edit https://www.googleapis.com/auth/webmasters https://www.googleapis.com/auth/tagmanager.readonly';
const OAUTH_SCOPES = `openid email ${API_SCOPES}`;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const DATA = 'https://analyticsdata.googleapis.com/v1beta';
const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const WM = 'https://www.googleapis.com/webmasters/v3';
const GTM = 'https://tagmanager.googleapis.com/tagmanager/v2';
const MAX_BODY = 20000;
export const CALLBACK_PATH = '/api/google/callback';

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (s) => b64url(new TextEncoder().encode(s));
const now = () => Date.now();
const form = (o) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
const randomState = () => b64url(crypto.getRandomValues(new Uint8Array(24)));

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
export const validClientId = (s) => /^[\w-]{6,120}\.apps\.googleusercontent\.com$/.test(String(s || '').trim());
const validSecret = (s) => /^[\w-]{10,100}$/.test(String(s || '').trim());
/* La URL pertenece a la propiedad de Search Console elegida */
export function urlInSite(u, site) {
  let url;
  try { url = new URL(String(u)); } catch (e) { return false; }
  if (!/^https?:$/.test(url.protocol)) return false;
  if (String(site).startsWith('sc-domain:')) { const d = site.slice(10).toLowerCase(); const h = url.hostname.toLowerCase(); return h === d || h.endsWith(`.${d}`); }
  return url.href.startsWith(site);
}
const modeOf = (c) => (c && c.oauth && c.oauth.refresh_token ? 'oauth' : c && c.sa ? 'sa' : '');
/* Datos públicos de la conexión (sin claves ni tokens) */
export function publicConn(c) {
  const mode = modeOf(c);
  if (!mode) return { connected: false };
  return {
    connected: true, mode, email: mode === 'oauth' ? c.oauth.email || '' : c.sa.client_email, project: mode === 'sa' ? c.sa.project_id || '' : '',
    scopes: mode === 'oauth' ? String(c.oauth.scope || '') : API_SCOPES,
    propertyId: c.propertyId || '', propertyName: c.propertyName || '', account: c.account || '', scSite: c.scSite || '', connectedAt: c.connectedAt || 0, by: c.by || '',
  };
}
export function publicApp(a) { return a && a.clientId ? { configured: true, clientId: a.clientId, updated: a.at || 0 } : { configured: false }; }

/* ---------- tokens ---------- */
function pemToDer(pem) {
  const b = atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out.buffer;
}
export async function signJwt(sa, iat = Math.floor(now() / 1000)) {
  const head = { alg: 'RS256', typ: 'JWT' };
  if (sa.private_key_id) head.kid = sa.private_key_id;
  const claims = { iss: sa.client_email, scope: API_SCOPES, aud: TOKEN_URL, iat, exp: iat + 3600 };
  const input = `${b64urlText(JSON.stringify(head))}.${b64urlText(JSON.stringify(claims))}`;
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input));
  return `${input}.${b64url(sig)}`;
}
async function postToken(fetchFn, params) {
  const res = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(params) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && !!data.access_token, data };
}
async function fetchSaToken(sa, fetchFn) {
  let jwt;
  try { jwt = await signJwt(sa); } catch (e) { return { error: 'No se pudo leer la clave privada de la cuenta de servicio.' }; }
  const r = await postToken(fetchFn, { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt });
  if (!r.ok) return { error: `Google rechazó la clave: ${r.data.error_description || r.data.error || 'error'}. Revisa que la cuenta de servicio exista y la clave no esté revocada.` };
  return { token: r.data.access_token, exp: now() + (Number(r.data.expires_in) || 3600) * 1000 };
}
async function fetchOauthToken(kv, conn, fetchFn) {
  const app = await kv.get(APP_KEY);
  if (!app || !app.clientId) return { error: 'Faltan las credenciales de la app de Google. Configúralas en Analítica → Conexión.', reason: 'no-app' };
  const r = await postToken(fetchFn, { grant_type: 'refresh_token', refresh_token: conn.oauth.refresh_token, client_id: app.clientId, client_secret: app.clientSecret });
  if (!r.ok) {
    const e = String(r.data.error || '');
    if (e === 'invalid_grant') return { error: 'El acceso a Google caducó o fue revocado. Pulsa «Iniciar sesión con Google» otra vez.', reason: 'reauth' };
    if (e === 'invalid_client' || e === 'unauthorized_client') return { error: 'Google rechazó las credenciales de la app (ID de cliente o secreto). Revísalas en Analítica → Conexión.', reason: 'no-app' };
    return { error: `Google no renovó el acceso: ${r.data.error_description || e || 'error'}.`, reason: 'token' };
  }
  return { token: r.data.access_token, exp: now() + (Number(r.data.expires_in) || 3600) * 1000 };
}
/* kv: { get(k), set(k, v), del(k) } (asíncronos) */
async function accessToken(kv, conn, fetchFn, force = false) {
  const who = modeOf(conn) === 'oauth' ? `oauth:${conn.oauth.email}:${conn.connectedAt}` : conn.sa.client_email;
  const cached = force ? null : await kv.get(TOKEN_KEY);
  if (cached && cached.token && cached.exp > now() + 120000 && cached.email === who) return { token: cached.token };
  const t = modeOf(conn) === 'oauth' ? await fetchOauthToken(kv, conn, fetchFn) : await fetchSaToken(conn.sa, fetchFn);
  if (t.error) return t;
  await kv.set(TOKEN_KEY, { token: t.token, exp: t.exp, email: who });
  return { token: t.token };
}

/* ---------- «Iniciar sesión con Google» (OAuth) ---------- */
export async function googleSetApp(kv, b, who) {
  const prev = (await kv.get(APP_KEY)) || {};
  if (b.clear) { await kv.del(APP_KEY); return { ok: true, app: { configured: false } }; }
  const clientId = String(b.clientId || '').trim();
  const secret = String(b.clientSecret || '').trim() || (prev.clientId === clientId ? prev.clientSecret : '');
  if (!validClientId(clientId)) return { error: 'El ID de cliente debe terminar en .apps.googleusercontent.com.' };
  if (!validSecret(secret)) return { error: 'Pega el secreto del cliente (empieza normalmente por GOCSPX-).' };
  const app = { clientId, clientSecret: secret, at: now(), by: who };
  await kv.set(APP_KEY, app);
  return { ok: true, app: publicApp(app) };
}
export async function googleAppInfo(kv) { return publicApp(await kv.get(APP_KEY)); }
export async function googleOauthStart(kv, redirectUri, who) {
  const app = await kv.get(APP_KEY);
  if (!app || !app.clientId) return { error: 'Primero guarda el ID de cliente y el secreto de la app de Google.' };
  const state = randomState();
  await kv.set(STATE_KEY, { state, exp: now() + 15 * 60000, who, redirectUri });
  const url = `${AUTH_URL}?${form({ client_id: app.clientId, redirect_uri: redirectUri, response_type: 'code', scope: OAUTH_SCOPES, access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true', state })}`;
  return { ok: true, url };
}
function jwtPayload(t) {
  try { const p = String(t || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(p + '='.repeat((4 - (p.length % 4)) % 4))))); } catch (e) { return {}; }
}
/* Vuelta desde Google: valida el estado, cambia el código por tokens y guarda la conexión */
export async function googleOauthCallback(kv, params, fetchFn = fetch) {
  const st = await kv.get(STATE_KEY);
  if (params.error) { if (st && st.state === params.state) await kv.del(STATE_KEY); return { error: params.error === 'access_denied' ? 'Cancelaste el acceso en Google.' : `Google devolvió: ${params.error}` }; }
  if (!st || !params.state || st.state !== params.state || st.exp < now()) return { error: 'La solicitud caducó o no es válida. Vuelve a pulsar «Iniciar sesión con Google».' };
  await kv.del(STATE_KEY);
  const app = await kv.get(APP_KEY);
  if (!app || !app.clientId) return { error: 'Faltan las credenciales de la app de Google.' };
  const r = await postToken(fetchFn, { grant_type: 'authorization_code', code: String(params.code || ''), client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: st.redirectUri });
  if (!r.ok) return { error: `Google no aceptó el inicio de sesión: ${r.data.error_description || r.data.error || 'error'}.` };
  if (!r.data.refresh_token) return { error: 'Google no entregó acceso permanente. Quita el acceso de la app en myaccount.google.com/permissions y vuelve a intentarlo.' };
  const scope = String(r.data.scope || '');
  const email = String(jwtPayload(r.data.id_token).email || '').slice(0, 160);
  const prev = (await kv.get(GOOGLE_KEY)) || {};
  const conn = { oauth: { refresh_token: r.data.refresh_token, email, scope }, propertyId: prev.propertyId || '', propertyName: prev.propertyName || '', account: prev.account || '', scSite: prev.scSite || '', connectedAt: now(), by: st.who };
  await kv.set(GOOGLE_KEY, conn);
  await kv.set(TOKEN_KEY, { token: r.data.access_token, exp: now() + (Number(r.data.expires_in) || 3600) * 1000, email: `oauth:${email}:${conn.connectedAt}` });
  const missing = [['analytics', 'Google Analytics'], ['webmasters', 'Search Console'], ['tagmanager', 'Tag Manager']].filter(([k]) => !scope.includes(k)).map(([, l]) => l);
  return { ok: true, email, who: st.who, missing };
}
/* Página mínima que vuelve al panel (navegación del mismo sitio para que la cookie de sesión viaje) */
export function callbackPage(r) {
  const q = r.ok ? `google=ok${r.missing && r.missing.length ? `&faltan=${encodeURIComponent(r.missing.join(', '))}` : ''}` : `google=error&msg=${encodeURIComponent(r.error || 'Error')}`;
  const to = `/admin/#/analitica/conexion?${q}`;
  return `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Conectando con Google…</title><p style="font:15px system-ui;padding:24px">Volviendo al panel… <a href="${to.replace(/&/g, '&amp;')}">Continuar</a></p><script>location.replace(${JSON.stringify(to)})</script>`;
}

/* ---------- consultas permitidas ---------- */
const enc = encodeURIComponent;
const SCOPE_OF = { ga: 'analytics', sc: 'webmasters', gtm: 'tagmanager' };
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
  'gtm.accounts': { method: 'GET', url: () => `${GTM}/accounts` },
  'gtm.containers': { method: 'GET', url: (c, b) => `${GTM}/accounts/${b.accountId}/containers`, check: (c, b) => (b && /^\d{1,20}$/.test(String(b.accountId || '')) ? null : 'Cuenta de Tag Manager no válida.') },
};
export const QUERY_NAMES = Object.keys(QUERIES);

/* Mensaje claro para los errores más comunes de Google */
export function googleError(status, data, api) {
  const e = (data && data.error) || {};
  const msg = String(e.message || (typeof data.error === 'string' ? data.error : '') || `Error ${status}`).slice(0, 400);
  const st = String(e.status || '');
  const kind = String(api || '').split('.')[0];
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(msg + st)) {
    const which = kind === 'sc' ? 'Google Search Console API' : kind === 'gtm' ? 'Tag Manager API' : api === 'ga.batch' || api === 'ga.realtime' ? 'Google Analytics Data API' : 'Google Analytics Admin API';
    return { error: `Activa la «${which}» en tu proyecto de Google Cloud (APIs y servicios → Biblioteca) y vuelve a intentarlo en unos minutos.`, reason: 'api-disabled', detail: msg };
  }
  if (/insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(msg + st + JSON.stringify(e.details || ''))) return { error: 'No concediste ese permiso en la pantalla de Google. Pulsa «Iniciar sesión con Google» y marca todas las casillas.', reason: 'scope', detail: msg };
  if (status === 403 || st === 'PERMISSION_DENIED') {
    const t = kind === 'sc' ? 'Tu cuenta no tiene acceso a este sitio de Search Console (se necesita permiso «Completo» o «Propietario» para enviar sitemaps).' : kind === 'gtm' ? 'Tu cuenta no tiene acceso a esa cuenta de Tag Manager.' : 'Tu cuenta no tiene acceso a esta propiedad de Analytics (se necesita rol «Editor» para marcar eventos clave).';
    return { error: t, reason: 'permission', detail: msg };
  }
  if (status === 429 || st === 'RESOURCE_EXHAUSTED') return { error: 'Google limitó temporalmente las consultas (cuota). Espera unos minutos.', reason: 'quota', detail: msg };
  if (status === 409 || st === 'ALREADY_EXISTS') return { error: 'Ya existe.', reason: 'exists', detail: msg };
  return { error: `Google respondió: ${msg}`, reason: 'google', detail: msg };
}

export async function googleQuery(kv, api, body, fetchFn = fetch) {
  const q = QUERIES[api];
  if (!q) return { error: 'Consulta no permitida.', status: 400 };
  const conn = await kv.get(GOOGLE_KEY);
  if (!modeOf(conn)) return { error: 'Google no está conectado. Conéctalo en Analítica → Conexión.', status: 409, reason: 'not-connected' };
  if (q.prop && !validProperty(conn.propertyId)) return { error: 'Elige una propiedad de Google Analytics en Analítica → Conexión.', status: 409, reason: 'no-property' };
  if (q.site && !validSite(conn.scSite)) return { error: 'Elige un sitio de Search Console en Analítica → Conexión.', status: 409, reason: 'no-site' };
  if (modeOf(conn) === 'oauth' && conn.oauth.scope && !conn.oauth.scope.includes(SCOPE_OF[api.split('.')[0]])) return { error: 'No concediste ese permiso en la pantalla de Google. Pulsa «Iniciar sesión con Google» y marca todas las casillas.', status: 409, reason: 'scope' };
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
    if (t.error) return { tokenError: t };
    const res = await fetchFn(q.url(conn, b), { method: q.method, headers: { Authorization: `Bearer ${t.token}`, ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: payload !== undefined ? JSON.stringify(payload) : undefined });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { error: { message: text.slice(0, 200) } }; }
    return { res, data };
  };
  let r = await call(false);
  if (r.tokenError) return { error: r.tokenError.error, status: 424, reason: r.tokenError.reason || 'token' };
  if (r.res.status === 401) { r = await call(true); if (r.tokenError) return { error: r.tokenError.error, status: 424, reason: r.tokenError.reason || 'token' }; }
  if (!r.res.ok) return { ...googleError(r.res.status, r.data, api), status: r.res.status === 429 ? 429 : 424 };
  return { ok: true, data: r.data };
}

/* Conectar con cuenta de servicio y/o guardar la propiedad y el sitio elegidos */
export async function googleConnect(kv, b, who, fetchFn = fetch) {
  const prev = (await kv.get(GOOGLE_KEY)) || null;
  let next = prev ? { ...prev } : null;
  if (b.key) {
    const p = parseServiceKey(b.key);
    if (p.error) return { error: p.error };
    const t = await fetchSaToken(p.sa, fetchFn);
    if (t.error) return { error: t.error };
    next = { sa: p.sa, propertyId: prev ? prev.propertyId || '' : '', propertyName: prev ? prev.propertyName || '' : '', account: prev ? prev.account || '' : '', scSite: prev ? prev.scSite || '' : '', connectedAt: now(), by: who };
    await kv.set(TOKEN_KEY, { token: t.token, exp: t.exp, email: p.sa.client_email });
  }
  if (!modeOf(next)) return { error: 'Primero inicia sesión con Google (o sube la clave de una cuenta de servicio).' };
  if (b.propertyId !== undefined) {
    const pid = String(b.propertyId || '').replace(/^properties\//, '').trim();
    if (pid && !validProperty(pid)) return { error: 'El número de propiedad debe tener solo dígitos (por ejemplo 412345678).' };
    next.propertyId = pid;
    next.propertyName = String(b.propertyName || '').slice(0, 120);
    next.account = String(b.account || '').slice(0, 120);
  }
  if (b.scSite !== undefined) {
    if (b.scSite && !validSite(b.scSite)) return { error: 'El sitio de Search Console debe ser una URL con / final (https://tudominio.com/) o sc-domain:tudominio.com.' };
    next.scSite = String(b.scSite || '');
  }
  next.by = who;
  await kv.set(GOOGLE_KEY, next);
  return { ok: true, connection: publicConn(next) };
}
export async function googleDisconnect(kv, fetchFn = fetch) {
  const c = await kv.get(GOOGLE_KEY);
  if (modeOf(c) === 'oauth') { try { await fetchFn(`https://oauth2.googleapis.com/revoke?token=${enc(c.oauth.refresh_token)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); } catch (e) { /* revocación opcional */ } }
  await kv.del(GOOGLE_KEY); await kv.del(TOKEN_KEY);
  return { ok: true, connection: { connected: false } };
}
