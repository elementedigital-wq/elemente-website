/* Elemente CMS — publicación en hosting PHP (Hostinger).
   En Cloudflare el Worker genera cada página al vuelo. En un hosting PHP el renderer (JavaScript)
   corre aquí, en el navegador: al publicar se generan todas las páginas con el contenido publicado
   y se suben al servidor, que las sirve tal cual (más rápido y sin Node en el hosting). */
import { api, state, can, h, icon } from './core.js';
import { renderRoute, listAllRoutes, listRoutes, seoMetaOf } from '../render.js';
import { i18nOn, langPath } from '../i18n.js';
import { upgradeContent } from '../upgrade.js';

export const isPhp = () => state.platform === 'php';
export const canBuild = () => can('publish');

let defaults = null;
async function defaultContent() {
  if (!defaults) {
    const res = await fetch(`/admin/default-content.json?v=${encodeURIComponent(state.codeVersion || '')}`, { cache: 'no-cache' });
    if (!res.ok) throw new Error('No se pudo cargar el contenido por defecto del CMS.');
    defaults = await res.json();
  }
  return defaults;
}
const revOf = (C) => Number(((C || {}).meta || {}).rev || 2);

/* Aplica las novedades de la versión del código al contenido publicado y al borrador (equivale a la migración del Worker) */
export async function upgradeStoredContent() {
  if (!isPhp()) return false;
  let touched = false;
  const target = Number(state.defaultRev || 0);
  if (!target) return false;
  if (canBuild() && Number(state.publishedRev || 2) < target) {
    const pub = (await api('/api/admin/content/published')).published;
    if (revOf(pub.content) < target) {
      upgradeContent(pub.content, await defaultContent());
      await api('/api/admin/content/published-upgrade', { method: 'POST', body: { content: pub.content } });
      touched = true;
    }
    state.publishedRev = target;
  }
  if (canBuild() && state.draft && revOf(state.draft) < target) {
    const d = (await api('/api/admin/content/draft')).draft;
    let content = d.content;
    if (revOf(content) < target) {
      upgradeContent(content, await defaultContent());
      const r = await api('/api/admin/content/draft-upgrade', { method: 'POST', body: { content } });
      if (r.skipped) content = (await api('/api/admin/content/draft')).draft.content;
    }
    state.draft = content; state.version = d.version; state.dirty = d.dirty;
    touched = true;
  }
  return touched;
}

/* sitemap.xml con alternativas por idioma (mismo formato que el Worker) */
function sitemapXml(C, origin) {
  const seo = ((C.settings || {}).seo) || {};
  const urls = seo.indexing === false || seo.sitemap === false ? [] : listRoutes(C).filter((u) => u !== '404.html' && !seoMetaOf(C, u).noindex && !(seoMetaOf(C, u).canonical || '').startsWith('http'));
  const prio = (u) => (u === 'index.html' ? '1.0' : !u.includes('/') ? '0.8' : '0.6');
  const today = new Date((C.meta || {}).updated || Date.now()).toISOString().slice(0, 10);
  const multi = i18nOn(C);
  const alt = (u) => (multi ? ['es', 'en'].map((l) => `<xhtml:link rel="alternate" hreflang="${l === 'es' ? 'es-EC' : 'en'}" href="${origin}${langPath(l, u)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${origin}${langPath('es', u)}"/>` : '');
  const entries = urls.flatMap((u) => (multi ? ['es', 'en'] : ['es']).map((l) => `  <url><loc>${origin}${langPath(l, u)}</loc>${alt(u)}<lastmod>${today}</lastmod><priority>${prio(u)}</priority></url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${multi ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ''}>\n${entries.join('\n')}\n</urlset>\n`;
}

/* Aviso de progreso (esquina inferior) */
let bar = null;
function progress(text, pct, kind = '') {
  if (!bar) { bar = h('div.build-bar', { role: 'status', 'aria-live': 'polite' }, h('div.build-bar__text'), h('div.build-bar__track', h('span'))); document.body.append(bar); }
  bar.className = `build-bar${kind ? ` build-bar--${kind}` : ''}`;
  bar.firstChild.textContent = '';
  bar.firstChild.append(icon(kind === 'error' ? 'x' : kind === 'ok' ? 'check' : 'refresh'), text);
  bar.lastChild.firstChild.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}
function hideProgress(ms = 2600) { const b = bar; setTimeout(() => { if (b && bar === b) { b.remove(); bar = null; } }, ms); }

let running = null;
let again = false;
/* Genera y sube todo el sitio con el contenido publicado. Devuelve la información de la publicación. */
export function rebuildSite({ quiet = false } = {}) {
  if (!isPhp() || !canBuild()) return Promise.resolve(null);
  if (running) { again = true; return running; }
  running = (async () => {
    let out = null;
    do {
      again = false;
      out = await buildOnce(quiet);
    } while (again);
    return out;
  })().finally(() => { running = null; });
  return running;
}

async function buildOnce(quiet) {
  const siteUrl = String(state.siteUrl || location.origin).replace(/\/$/, '');
  try {
    progress('Preparando la publicación del sitio…', 2);
    const pub = (await api('/api/admin/content/published')).published;
    const C = pub.content;
    if (revOf(C) < Number(state.defaultRev || 0)) upgradeContent(C, await defaultContent());
    const routes = listAllRoutes(C);
    if (!routes.includes('404.html')) routes.push('404.html');
    const pages = [];
    const total = routes.length + 2;
    for (let i = 0; i < routes.length; i++) {
      const html = renderRoute(routes[i], C, { siteUrl });
      if (html) pages.push({ path: routes[i], html });
      if (i % 8 === 0) { progress(`Generando páginas ${i + 1}/${routes.length}…`, 5 + (i / total) * 45); await new Promise((r) => setTimeout(r)); }
    }
    /* variantes con el aviso «mensaje enviado» del formulario de contacto (sin JavaScript) */
    for (const lang of i18nOn(C) ? ['', 'en/'] : ['']) {
      const html = renderRoute(`${lang}contacto.html`, C, { siteUrl, query: { enviado: '1' } });
      if (html) pages.push({ path: `x-sent/${lang}contacto.html`, html });
    }
    pages.push({ path: 'sitemap.xml', html: sitemapXml(C, siteUrl) });
    const { id } = await api('/api/admin/build/start', { method: 'POST' });
    /* lotes de ~1,5 MB para no superar los límites de subida del hosting */
    let batch = []; let size = 0; let sent = 0;
    const flush = async () => {
      if (!batch.length) return;
      await api('/api/admin/build/pages', { method: 'POST', body: { id, pages: batch } });
      sent += batch.length; batch = []; size = 0;
      progress(`Subiendo páginas ${sent}/${pages.length}…`, 50 + (sent / pages.length) * 45);
    };
    for (const p of pages) {
      const n = p.html.length * 1.2;
      if (size + n > 1500000) await flush();
      batch.push(p); size += n;
    }
    await flush();
    const r = await api('/api/admin/build/commit', { method: 'POST', body: { id, count: pages.length, version: pub.version, siteUrl } });
    state.build = r.build;
    if (quiet) hideProgress(0); else { progress(`Sitio actualizado: ${pages.length} páginas publicadas.`, 100, 'ok'); hideProgress(); }
    return r.build;
  } catch (e) {
    progress(`No se pudo actualizar el sitio: ${e.message}`, 100, 'error');
    hideProgress(9000);
    throw e;
  }
}

/* ¿Hay que regenerar el sitio? (primera vez, nueva versión del código o del contenido) */
export function buildOutdated() {
  if (!isPhp() || !canBuild()) return false;
  const b = state.build;
  return !b || b.codeVersion !== state.codeVersion || Number(b.version || 0) !== Number(state.publishedVersion || 0) || Number(b.at || 0) < Number(state.publishedUpdated || 0);
}
