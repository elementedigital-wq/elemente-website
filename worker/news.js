/* Elemente — Radar de noticias.
   Recolecta feeds RSS/Atom (sitios, blogs y canales de YouTube; redes sociales
   mediante puentes RSS), normaliza, deduplica, categoriza en español e inglés,
   puntúa y aprende de los clics. Detecta videos de YouTube, TikTok, Instagram y
   Vimeo (en el enlace o incrustados en el artículo) para reproducirlos en la
   página sin API externas, y guarda el enlace a la discusión (Reddit, Hacker
   News, comentarios del blog). Se ejecuta por lotes desde la alarma del Durable
   Object para respetar los límites de CPU. Sin dependencias. */

const UA = 'Mozilla/5.0 (compatible; ElementeRadar/1.0; +https://elemente-website.elemente-digital.workers.dev/noticias.html)';
const MAX_FEED_BYTES = 400_000;
export const DEFAULT_ORIGIN = 'https://elemente-website.elemente-digital.workers.dev';

/* ---------- texto ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', iexcl: '¡', iquest: '¿', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', copy: '©', reg: '®', trade: '™' };
export function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENT[n] !== undefined ? ENT[n] : m));
}
const safeChar = (n) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '');
export const stripTags = (s) => decode(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
export function clip(s, n) {
  s = String(s || '').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20)).replace(/[\s,.;:–—-]+$/, '')}…`;
}
/* minúsculas, sin acentos ni signos, con espacios a los lados: " texto normalizado " */
export const norm = (s) => ` ${String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()} `;

/* ---------- URLs ---------- */
export function cleanUrl(u, base) {
  try {
    const url = new URL(decode(String(u || '').trim()), base);
    if (!/^https?:$/.test(url.protocol)) return '';
    url.protocol = 'https:';
    url.hash = '';
    [...url.searchParams.keys()].forEach((k) => { if (/^(utm_|fbclid|gclid|mc_|ref$|source$|cmpid|ncid|ito$)/i.test(k)) url.searchParams.delete(k); });
    return url.toString();
  } catch (e) { return ''; }
}
/* Video reproducible sin API: "yt:ID", "tt:ID", "ig:CODIGO" o "vm:ID" */
export function videoRef(u) {
  const s = String(u || '');
  let m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/);
  if (m) return `yt:${m[1]}`;
  m = s.match(/tiktok\.com\/(?:@[\w.-]+\/video|embed(?:\/v2)?|player\/v1|v)\/(\d{8,22})/);
  if (m) return `tt:${m[1]}`;
  m = s.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]{5,40})/);
  if (m) return `ig:${m[1]}`;
  m = s.match(/vimeo\.com\/(?:video\/)?(\d{5,12})/);
  if (m) return `vm:${m[1]}`;
  return '';
}
/* Busca un video incrustado dentro del HTML del artículo */
function findEmbed(html) {
  const h = decode(String(html || ''));
  const cands = [];
  let m;
  const re = /(?:cite|data-instgrm-permalink|src|href|data-video-id)=["']([^"']+)["']/gi;
  while ((m = re.exec(h)) && cands.length < 60) cands.push(m[1]);
  for (const c of cands) { const v = videoRef(c); if (v) return v; }
  return '';
}
export async function hashId(text) {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 9).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- lectura de feeds (RSS 2.0, Atom, YouTube) ---------- */
const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
};
const attr = (block, name, attrName) => {
  const m = block.match(new RegExp(`<${name}\\b[^>]*\\b${attrName}=["']([^"']+)["']`, 'i'));
  return m ? m[1] : '';
};
function blocks(xml, name, max) {
  const out = [];
  const open = new RegExp(`<${name}[\\s>]`, 'gi');
  const close = `</${name}>`;
  let m;
  while (out.length < max && (m = open.exec(xml))) {
    const end = xml.indexOf(close, m.index);
    if (end < 0) break;
    out.push(xml.slice(m.index, end));
    open.lastIndex = end + close.length;
  }
  return out;
}
export function parseFeed(xml, { max = 12, baseUrl } = {}) {
  xml = String(xml || '').slice(0, MAX_FEED_BYTES);
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const items = [];
  for (const b of blocks(xml, isAtom ? 'entry' : 'item', max)) {
    let link = '';
    if (isAtom) {
      link = attr(b.replace(/<link[^>]*rel=["'](?!alternate)[^"']*["'][^>]*>/gi, ''), 'link', 'href') || attr(b, 'link', 'href');
    } else link = stripTags(tag(b, 'link')) || stripTags(tag(b, 'guid'));
    const title = stripTags(tag(b, 'title'));
    const rawDesc = tag(b, 'media:description') || tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded') || tag(b, 'content');
    const head = (tag(b, 'content:encoded') || tag(b, 'content') || rawDesc).slice(0, 6000);
    const vid = stripTags(tag(b, 'yt:videoId'));
    let image = vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : attr(b, 'media:thumbnail', 'url') || attr(b.replace(/<media:content\b[^>]*medium=["'](?:video|audio)["'][^>]*>/gi, ''), 'media:content', 'url') || '';
    if (!image) { const enc = b.match(/<enclosure\b[^>]*type=["']image[^"']*["'][^>]*>/i); if (enc) image = attr(enc[0], 'enclosure', 'url'); }
    if (!image) { const im = decode(head).match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i); if (im) image = im[1]; }
    /* discusión y número de comentarios (RSS <comments>, slash:comments, Hacker News, Reddit) */
    let discuss = stripTags(tag(b, 'comments'));
    const plain = stripTags(rawDesc);
    const cm = tag(b, 'slash:comments') || tag(b, 'thr:total') || (plain.match(/#\s*Comments:\s*(\d+)/i) || [])[1] || '';
    let external = '';
    if (/reddit\.com\/r\//.test(link)) {
      const ext = decode(rawDesc).match(/<a href="([^"]+)">\[link\]<\/a>/i);
      if (ext && !/reddit\.com|redd\.it/.test(ext[1])) external = ext[1];
      discuss = link;
      if (external) link = external;
    }
    const points = (plain.match(/Points:\s*(\d+)/i) || [])[1];
    const embed = (vid ? `yt:${vid}` : '') || videoRef(link) || videoRef(external) || findEmbed(head);
    const date = stripTags(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    const author = stripTags(tag(b, 'dc:creator') || tag(tag(b, 'author'), 'name') || tag(b, 'author'));
    const url = cleanUrl(link, baseUrl);
    if (!url || !title) continue;
    const ts = Date.parse(date);
    const hn = /news\.ycombinator\.com/.test(discuss) && points;
    const summary = hn ? `${points} puntos y ${Number(cm) || 0} comentarios en Hacker News.` : /reddit\.com\/r\//.test(discuss) ? plain.replace(/submitted by\s+\/u\/\S+.*$/i, '').replace(/\[(link|comments)\]/gi, '').trim() : plain;
    if (!image && embed.startsWith('yt:')) image = `https://i.ytimg.com/vi/${embed.slice(3)}/hqdefault.jpg`;
    const disc = cleanUrl(discuss, url);
    items.push({ url, title: clip(title, 180), summary: clip(summary.replace(/^(Article URL|URL):\s*\S+\s*/i, '').replace(/Comments URL:\s*\S+\s*Points:\s*\d+\s*#\s*Comments:\s*\d+/i, '').trim(), 300), image: image ? cleanUrl(image, url) : '', published: Number.isFinite(ts) ? ts : Date.now(), author: clip(author, 80), video: vid || '', embed, discuss: disc && disc !== url ? disc : (/reddit\.com\/r\//.test(url) ? url : Number(cm) > 0 ? `${url}#comments` : ''), comments: Number(cm) || 0 });
  }
  return items;
}

/* ---------- clasificación ---------- */
const LEVELS = [['beginner', [' principiante', ' principiantes', ' beginner', ' beginners', ' basico ', ' basic ', ' desde cero', ' from scratch', ' introduccion', ' introduction', ' intro ', ' 101 ']], ['advanced', [' avanzado', ' avanzados', ' advanced', ' experto ', ' pro tips', ' masterclass']], ['intermediate', [' intermedio', ' intermediate']]];
const FREE = [' gratis ', ' gratuito ', ' gratuitos ', ' gratuita ', ' gratuitas ', ' free ', ' sin costo ', ' open source ', ' codigo abierto '];
export function classify(item, source, cfg) {
  const text = norm(`${item.title} ${item.summary}`);
  const cats = new Set();
  let topic = false;
  for (const c of cfg.categories || []) {
    const hits = (c.keywords || []).filter((k) => text.includes(norm(k))).length;
    if (hits) { cats.add(c.key); if (c.topic !== false) topic = topic || c.topic === true; }
  }
  const fromSource = String(source.categories || '').split(/\s+/).filter(Boolean);
  const isFree = FREE.some((w) => text.includes(w));
  if (cats.has('cursos') && !isFree && !fromSource.includes('cursos')) cats.delete('cursos');
  /* En medios generales solo entra lo que toca un tema central (IA, diseño, multimedia, UX/UI, motion) */
  const hasTopicFlags = (cfg.categories || []).some((c) => c.topic === true);
  const matched = hasTopicFlags ? topic : cats.size > 0;
  if (!source.filter) fromSource.forEach((k) => cats.add(k));
  let type = 'article';
  if (source.kind === 'youtube' || item.video || item.embed || /youtube\.com|youtu\.be|vimeo\.com/.test(item.url)) type = 'video';
  else if (source.network === 'reddit' || source.network === 'hackernews' || /reddit\.com\/r\/|news\.ycombinator\.com/.test(item.url)) type = 'discussion';
  else if (source.kind === 'social' || /instagram\.com|tiktok\.com|facebook\.com|x\.com\/|twitter\.com/.test(item.url)) type = 'social';
  else if (cats.has('cursos')) type = 'course';
  else if (cats.has('tutoriales')) type = 'tutorial';
  else if (cats.has('herramientas')) type = 'launch';
  let level = '';
  for (const [lv, words] of LEVELS) if (words.some((w) => text.includes(w))) { level = lv; break; }
  const excluded = (cfg.exclude || []).some((w) => text.includes(norm(w)));
  return { categories: [...cats], type, level, free: isFree, relevant: !excluded && cats.size > 0 && (!source.filter || matched), matched };
}

/* Temas de tendencia (After Effects, Figma, Sora, branding…): etiquetas finas por palabras clave */
export function tagsFor(item, cfg) {
  const text = norm(`${item.title} ${item.summary || ''}`);
  return (cfg.trends || []).filter((t) => (t.keywords || []).some((k) => k && text.includes(norm(k)))).map((t) => t.key).slice(0, 8);
}
export const trendsSig = (cfg) => JSON.stringify((cfg.trends || []).map((t) => [t.key, t.keywords])).length + ':' + (cfg.trends || []).map((t) => `${t.key}${(t.keywords || []).join(',')}`).join('|').split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);

/* Puntuación base: peso de la fuente, coincidencias, imagen, frescura y novedad */
const BOOST = [' lanza', ' launch', ' release', ' nuevo ', ' nueva ', ' new ', ' gratis ', ' free ', ' tutorial', ' curso', ' course', ' guia', ' guide', ' ya disponible', ' now available', ' introducing'];
export function baseScore(item, source, cls) {
  const text = norm(`${item.title} ${item.summary}`);
  let s = Number(source.weight || 3) * 10;
  s += Math.min(cls.categories.length, 3) * 4;
  s += BOOST.filter((w) => text.includes(w)).length * 3;
  if (item.image) s += 6;
  if (cls.free) s += 5;
  if (item.embed) s += 4;
  if (item.firstSeen) s -= 4;
  if (item.comments) s += Math.min(12, Math.round(Math.log2(1 + item.comments) * 2));
  if (item.summary && item.summary.length > 80) s += 3;
  return Math.round(s);
}

/* ---------- recolección por lotes ---------- */
const isFeed = (t) => /<(rss|feed|rdf:RDF)[\s>]/i.test(t.slice(0, 4000));
async function getText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined, headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5' }, redirect: 'follow', cf: { cacheTtl: 900 } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.text()).slice(0, MAX_FEED_BYTES);
}
/* Busca el feed anunciado en una página (sitio web o canal de YouTube): <link rel="alternate" type="application/rss+xml"> */
export function discoverFeed(html, base) {
  const links = String(html || '').match(/<link\b[^>]*>/gi) || [];
  for (const l of links) {
    if (!/rel=["']?alternate/i.test(l) || !/type=["']?application\/(rss|atom)\+xml/i.test(l)) continue;
    const h = l.match(/href=["']([^"']+)["']/i);
    if (h && !/comments\/feed/i.test(h[1])) { try { return new URL(decode(h[1]), base).toString(); } catch (e) { /* sigue */ } }
  }
  return '';
}
/* Rutas habituales de feeds para sitios que no anuncian el suyo */
const PROBES = ['feed', 'rss.xml', 'feed.xml', 'rss', 'atom.xml', 'index.xml'];
function probeUrls(pageUrl) {
  const u = new URL(pageUrl);
  const path = u.pathname.replace(/\/+$/, '');
  const out = [];
  if (path) PROBES.slice(0, 3).forEach((p) => out.push(`${u.origin}${path}/${p}`));
  PROBES.forEach((p) => out.push(`${u.origin}/${p}`));
  return [...new Set(out)];
}

/* Páginas sin RSS: lee la lista de artículos del HTML (enlaces bajo la misma sección, con título) */
const SKIP_PATH = /\/(tag|tags|category|categories|categoria|categorias|author|autor|page|pagina|search|buscar|login|signup|register|cart|privacy|privacidad|terms|cookies|about|contact|contacto|careers|jobs)(\/|$)|\.(jpg|png|gif|webp|svg|pdf|zip|xml)$/i;
export function parseHtmlList(html, pageUrl, { max = 12 } = {}) {
  html = String(html || '').slice(0, MAX_FEED_BYTES).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, ' ');
  const page = new URL(pageUrl);
  const section = page.pathname.replace(/\/+$/, '').split('/').filter(Boolean)[0] || '';
  const seen = new Map();
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  let n = 0;
  while ((m = re.exec(html)) && n++ < 3000 && seen.size < max * 3) {
    const href = (m[1].match(/href=["']([^"'#]+)["']/i) || [])[1];
    if (!href) continue;
    let u;
    try { u = new URL(decode(href), page); } catch (e) { continue; }
    if (u.host !== page.host || SKIP_PATH.test(u.pathname)) continue;
    const segs = u.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (section && segs[0] !== section) continue;
    if (segs.length < (section ? 2 : 1) || u.pathname.replace(/\/+$/, '') === page.pathname.replace(/\/+$/, '')) continue;
    if (!/[a-z0-9]-[a-z0-9]|\d{3,}/i.test(segs[segs.length - 1])) continue;
    const inner = m[2];
    const heading = (inner.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i) || [])[1];
    const title = clip(stripTags(heading || inner).replace(/^(read more|leer más|ver más)$/i, ''), 180);
    const key = cleanUrl(u.toString());
    const img = (inner.match(/<img\b[^>]*\b(?:src|data-src)=["']([^"']+)["']/i) || [])[1] || '';
    const prev = seen.get(key);
    if (title.length >= 20 && title.split(' ').length >= 4) {
      if (!prev || prev.title.length < title.length) seen.set(key, { url: key, title, summary: '', image: img && !/^data:/.test(img) ? cleanUrl(img, page) : (prev && prev.image) || '', published: Date.now(), author: '', video: '', embed: videoRef(key), discuss: '', comments: 0, firstSeen: true });
    } else if (prev && !prev.image && img) prev.image = cleanUrl(img, page);
  }
  return [...seen.values()].slice(0, max);
}

/* Lee la fuente: feed directo, feed anunciado, rutas habituales o, si no hay RSS, la lista de la página. Recuerda lo encontrado. */
async function fetchFeed(src, known, budget = { probes: 6 }) {
  if (known && known.startsWith('html:')) return { html: await getText(known.slice(5)), url: known };
  const first = known || src.url;
  let text = await getText(first).catch((e) => { if (known) return getText(src.url); throw e; });
  if (isFeed(text)) return { text, url: first };
  if (src.kind === 'html') return { html: text, url: `html:${src.url}` };
  const page = text;
  const found = discoverFeed(page, src.url);
  if (found) {
    const t = await getText(found).catch(() => '');
    if (isFeed(t)) return { text: t, url: found };
  }
  for (const cand of probeUrls(src.url)) {
    if (budget.probes-- <= 0) break;
    const t = await getText(cand).catch(() => '');
    if (isFeed(t)) return { text: t, url: cand };
  }
  if (parseHtmlList(page, src.url).length >= 3) return { html: page, url: `html:${src.url}` };
  throw new Error('No se encontró RSS ni una lista de artículos en la página');
}
/* Fuentes con errores repetidos esperan cada vez más antes de reintentar (máx. 24 h) */
export const backoffMs = (fails) => (fails >= 3 ? Math.min(24, 2 ** (fails - 2)) * 3600000 : 0);

/* Procesa las fuentes con más tiempo sin actualizar. Devuelve un resumen. */
export async function ingest(env, store, content, { limit, onlyId } = {}) {
  const cfg = content.news || {};
  if (cfg.enabled === false) return { skipped: true };
  const sources = (cfg.sources || []).filter((s) => s.enabled !== false && s.url && (!onlyId || s.id === onlyId));
  const states = Object.fromEntries((await store.newsSourceStates()).map((r) => [r.id, r]));
  const t = Date.now();
  const due = sources.filter((s) => onlyId || !states[s.id] || t - (states[s.id].fetched || 0) >= backoffMs(states[s.id].fails || 0));
  const queue = due.sort((a, b) => ((states[a.id] || {}).fetched || 0) - ((states[b.id] || {}).fetched || 0)).slice(0, onlyId ? 1 : Math.min(40, limit || cfg.batchSize || 15));
  const report = [];
  const budget = { probes: 8 };
  const one = async (src) => {
    try {
      const st = states[src.id] || {};
      const known = st.resolved && st.orig === src.url ? st.resolved : '';
      const { text: xml, html: page, url: feedUrl } = await fetchFeed(src, known, budget);
      const parsed = page ? parseHtmlList(page, feedUrl.slice(5), { max: cfg.perSource || 12 }) : parseFeed(xml, { max: cfg.perSource || 12, baseUrl: src.url });
      const items = [];
      const learned = Number((states[src.id] || {}).boost || 0);
      for (const it of parsed) {
        if (Date.now() - it.published > (cfg.maxAgeDays || 90) * 86400000) continue;
        const cls = classify(it, src, cfg);
        if (!cls.relevant) continue;
        items.push({
          id: await hashId(it.url), url: it.url, title: it.title, summary: it.summary, image: it.image, published: Math.min(it.published, Date.now()),
          source: src.id, sourceName: src.name, network: src.network || (src.kind === 'youtube' ? 'youtube' : 'web'), lang: src.lang || 'es',
          categories: cls.categories.join(' '), type: cls.type, level: cls.level, free: cls.free ? 1 : 0, score: baseScore(it, src, cls) + learned,
          embed: it.embed || '', discuss: it.discuss || '', comments: it.comments || 0, tags: tagsFor(it, cfg).join(' '),
        });
      }
      const added = await store.upsertNews(items);
      await store.setNewsSourceState(src.id, { ok: true, fetched: Date.now(), found: parsed.length, added, error: '', orig: src.url, resolved: feedUrl !== src.url ? feedUrl : '' });
      report.push({ id: src.id, name: src.name, found: parsed.length, kept: items.length, added });
    } catch (e) {
      await store.setNewsSourceState(src.id, { ok: false, fetched: Date.now(), found: 0, added: 0, error: String(e.message || e).slice(0, 160) });
      report.push({ id: src.id, name: src.name, error: String(e.message || e) });
    }
  };
  /* varias fuentes a la vez (lectura en paralelo, guardado inmediato) */
  for (let i = 0; i < queue.length; i += 5) await Promise.all(queue.slice(i, i + 5).map(one));
  await store.pruneNews(cfg.maxAgeDays || 90);
  return { processed: report.length, report, remaining: Math.max(0, sources.length - report.length) };
}

/* ---------- verificación de enlaces ---------- */
export async function checkLinks(store, limit = 20) {
  const items = await store.newsForLinkCheck(limit);
  let broken = 0;
  for (const it of items) {
    let status = 0;
    try {
      let res = await fetch(it.url, { method: 'HEAD', redirect: 'follow', headers: { 'User-Agent': UA } });
      if (res.status === 405 || res.status === 403 || res.status === 400) res = await fetch(it.url, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': UA, Range: 'bytes=0-2048' } });
      status = res.status;
    } catch (e) { status = 0; }
    const dead = status === 404 || status === 410;
    if (dead) broken++;
    await store.markNewsChecked(it.id, status, dead);
  }
  return { checked: items.length, broken };
}

/* Añadir un enlace manual (publicación de Instagram, TikTok, Facebook, curso…) */
/* Enlaces cortos (vm.tiktok.com, youtu.be, instagr.am…): sigue la redirección para obtener el enlace final */
export async function resolveUrl(url) {
  if (!/(?:vm|vt)\.tiktok\.com|tiktok\.com\/t\/|instagr\.am|fb\.watch|bit\.ly|t\.co\//.test(url)) return url;
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': UA } });
    return cleanUrl(r.url || url) || url;
  } catch (e) { return url; }
}
const oembed = async (endpoint) => { const r = await fetch(endpoint, { headers: { 'User-Agent': UA, Accept: 'application/json' } }); return r.ok ? r.json() : null; };
export async function fetchMeta(url) {
  const out = { title: '', summary: '', image: '' };
  try {
    const ref = videoRef(url);
    /* oEmbed públicos (sin clave): YouTube, TikTok y Vimeo */
    if (ref.startsWith('yt:')) {
      const j = await oembed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ref.slice(3)}`)}`).catch(() => null);
      return { title: clip((j && j.title) || '', 180), summary: j && j.author_name ? `Video de ${j.author_name} en YouTube` : '', image: `https://i.ytimg.com/vi/${ref.slice(3)}/hqdefault.jpg`, author: (j && j.author_name) || '' };
    }
    if (/tiktok\.com/.test(url)) {
      const j = await oembed(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`).catch(() => null);
      if (j) return { title: clip(j.title || `Video de @${j.author_unique_id || j.author_name || ''} en TikTok`, 180), summary: j.author_name ? `@${j.author_unique_id || j.author_name} en TikTok` : '', image: j.thumbnail_url || '', author: j.author_name || '' };
    }
    if (ref.startsWith('vm:')) {
      const j = await oembed(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`).catch(() => null);
      if (j) return { title: clip(j.title || '', 180), summary: clip(j.description || (j.author_name ? `Video de ${j.author_name} en Vimeo` : ''), 300), image: j.thumbnail_url || '', author: j.author_name || '' };
    }
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow' });
    if (!res.ok) return out;
    const html = (await res.text()).slice(0, 200000);
    const meta = (p) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']*)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${p}["']`, 'i')); return m ? decode(m[1]) : ''; };
    out.title = clip(meta('og:title') || stripTags(tag(html, 'title')), 180);
    out.summary = clip(meta('og:description') || meta('description'), 300);
    out.image = cleanUrl(meta('og:image'), url);
  } catch (e) { /* sin metadatos */ }
  return out;
}

/* ---------- resumen diario por correo ---------- */
const escH = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function digestHtml(content, items, origin, trends = []) {
  const cfg = (content.news || {}).digest || {};
  const cats = (content.news || {}).categories || [];
  const label = (k) => (cats.find((c) => c.key === k) || {}).label || k;
  const color = (k) => (cats.find((c) => c.key === k) || {}).color || '#00e5e3';
  const date = new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Guayaquil' });
  const groups = {};
  items.forEach((it) => { const k = String(it.categories || '').split(' ')[0] || 'otros'; (groups[k] = groups[k] || []).push(it); });
  const link = (it) => `${origin}/noticias/ir/${it.id}?d=1`;
  const typeLabel = { video: 'Video', course: 'Curso', tutorial: 'Tutorial', launch: 'Lanzamiento', social: 'Redes', article: 'Artículo' };
  const card = (it) => `<tr><td style="padding:14px 0;border-bottom:1px solid #e3e8ef">
    <a href="${escH(link(it))}" style="color:#071c30;text-decoration:none;font:600 17px/1.35 Arial,Helvetica,sans-serif">${escH(it.title)}</a>
    <div style="margin:6px 0 0;font:13px/1.5 Arial,Helvetica,sans-serif;color:#4b6377">${escH(it.summary || '')}</div>
    <div style="margin:8px 0 0;font:12px Arial,Helvetica,sans-serif;color:#7a8b9b">${escH(it.sourceName || it.source)} · ${it.lang === 'en' ? 'EN' : 'ES'} · ${escH(typeLabel[it.type] || 'Artículo')}${it.free ? ' · Gratis' : ''}</div>
  </td></tr>`;
  const sections = Object.entries(groups).map(([k, list]) => `<tr><td style="padding:26px 0 4px"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${escH(color(k))};color:#050d18;font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase">${escH(label(k))}</span></td></tr>${list.map(card).join('')}`).join('');
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escH(cfg.subject || 'Radar Elemente')}</title></head>
<body style="margin:0;background:#eef2f6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#050d18;padding:28px 32px"><div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#00e5e3">Radar Elemente</div>
<div style="margin-top:10px;font:600 26px/1.2 Arial,Helvetica,sans-serif;color:#ffffff">Lo mejor de IA, diseño, multimedia, UX/UI y motion</div>
<div style="margin-top:8px;font:13px Arial,Helvetica,sans-serif;color:#94abbd;text-transform:capitalize">${escH(date)}</div></td></tr>
<tr><td style="padding:24px 32px 8px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#071c30">${escH(cfg.intro || '')}</td></tr>
${trends.length ? `<tr><td style="padding:6px 32px 0"><div style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7a8b9b;margin-bottom:8px">Tendencias de hoy</div>${trends.map((t) => `<a href="${escH(origin)}/noticias.html?tag=${encodeURIComponent(t.key)}" style="display:inline-block;margin:0 6px 6px 0;padding:6px 12px;border-radius:999px;background:#eef2f6;color:#071c30;font:600 12px Arial,Helvetica,sans-serif;text-decoration:none">${t.hot ? '🔥 ' : '#'}${escH(t.label)} · ${t.count}</a>`).join('')}</td></tr>` : ''}
<tr><td style="padding:0 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sections || '<tr><td style="padding:20px 0;font:14px Arial;color:#4b6377">Hoy no hubo novedades relevantes en las fuentes.</td></tr>'}</table></td></tr>
<tr><td style="padding:28px 32px"><a href="${escH(origin)}/noticias.html" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#00e5e3;color:#050d18;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">Ver todo el radar ↗</a></td></tr>
<tr><td style="padding:18px 32px;background:#f4f6f9;font:12px/1.5 Arial,Helvetica,sans-serif;color:#7a8b9b">Resumen automático del radar de noticias de Elemente. Los enlaces llevan a las fuentes originales. Puedes cambiar los destinatarios o desactivar este correo en el CMS → Noticias → Resumen diario.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${cfg.subject || 'Radar Elemente'} — ${date}\n\n${cfg.intro || ''}\n\n${trends.length ? `Tendencias: ${trends.map((t) => `${t.label} (${t.count})`).join(', ')}\n\n` : ''}${Object.entries(groups).map(([k, list]) => `${label(k).toUpperCase()}\n${list.map((it) => `• ${it.title}\n  ${it.sourceName} · ${link(it)}`).join('\n')}`).join('\n\n')}\n\nVer todo: ${origin}/noticias.html`;
  return { html, text, subject: `${cfg.subject || 'Radar Elemente'} · ${new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'short', timeZone: 'America/Guayaquil' })}` };
}

export async function sendDigest(env, store, content, origin, { force = false } = {}) {
  const cfg = (content.news || {}).digest || {};
  if ((content.news || {}).enabled === false) return { ok: false, status: 'pausado', error: 'Noticias está desactivado: no se envía el correo.' };
  if (!force && cfg.enabled === false) return { ok: false, error: 'El resumen diario está desactivado.' };
  let items = await store.topNews(Date.now() - 26 * 3600000, cfg.count || 12);
  if (items.length < 5) items = await store.topNews(Date.now() - 72 * 3600000, cfg.count || 12);
  const mail = digestHtml(content, items, origin, await store.trendTags((content.news || {}), 8));
  const to = String(cfg.recipients || 'elemente.digital@gmail.com').split(/[,;\s]+/).filter((e) => /@/.test(e)).slice(0, 10);
  let status = 'sin-clave';
  let error = '';
  if (env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM || 'Radar Elemente <onboarding@resend.dev>', to, subject: mail.subject, html: mail.html, text: mail.text }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    status = res.ok ? 'enviado' : 'error';
    if (!res.ok) error = (await res.text()).slice(0, 300);
  } else error = 'Falta RESEND_API_KEY en Cloudflare: el resumen se generó pero no se envió.';
  await store.saveDigest({ ts: Date.now(), to: to.join(', '), status, error, count: items.length, subject: mail.subject, html: mail.html });
  return { ok: status === 'enviado', status, error, count: items.length, to };
}
