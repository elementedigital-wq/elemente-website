/* Verificación invisible anti-spam: token firmado (HMAC) de un solo uso con prueba de trabajo.
   El navegador pide un reto a /api/guard al empezar a escribir, busca un número que haga que
   SHA-256(sal + número) empiece por «d» bits a cero y lo envía con el formulario. Para una persona
   tarda menos de un segundo en segundo plano; para un robot que envía miles de mensajes es caro, y
   un robot que no ejecuta JavaScript no lo tiene. Sin cookies ni datos personales. */
import { b64url, randomId, safeEqual } from './crypto.js';
import { zeroBits } from '../src/site/spam.js';

export const GUARD_TTL = 6 * 3600000;
const enc = new TextEncoder();
const fromB64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), (c) => c.charCodeAt(0)));
async function sign(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export async function issueGuard(secret, form, difficulty) {
  const d = Math.min(20, Math.max(8, Number(difficulty) || 14));
  const salt = randomId(12);
  const p = b64url(enc.encode(JSON.stringify({ f: form, t: Date.now(), s: salt, d })));
  return { c: `${p}.${await sign(secret, p)}`, s: salt, d };
}

/* Devuelve { status: ok|missing|invalid|wrongform|expired, salt, ageMs } (el uso único lo comprueba el almacén) */
export async function verifyGuard(secret, form, token) {
  if (!token) return { status: 'missing' };
  const parts = String(token).split('.');
  if (parts.length !== 3 || parts[0].length > 400) return { status: 'invalid' };
  const [p, sig, n] = parts;
  if (!safeEqual(sig, await sign(secret, p))) return { status: 'invalid' };
  let o;
  try { o = JSON.parse(fromB64url(p)); } catch (e) { return { status: 'invalid' }; }
  if (!o || o.f !== form) return { status: 'wrongform' };
  if (!/^\d{1,10}$/.test(n)) return { status: 'invalid' };
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${o.s}${n}`)));
  if (zeroBits(h) < o.d) return { status: 'invalid' };
  const ageMs = Date.now() - Number(o.t);
  if (!(ageMs >= 0)) return { status: 'invalid' };
  return { status: ageMs > GUARD_TTL ? 'expired' : 'ok', salt: o.s, ageMs };
}

/* Cloudflare Turnstile (opcional) */
export async function turnstileOk(secret, response, ip) {
  if (!response) return false;
  try {
    const body = new FormData();
    body.append('secret', secret);
    body.append('response', String(response).slice(0, 2048));
    if (ip) body.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const j = await r.json();
    return !!j.success;
  } catch (e) { return null; } /* si Cloudflare no responde, no se castiga a la persona */
}
