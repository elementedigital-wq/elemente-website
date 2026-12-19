/* Elemente — motor SEO compartido (CMS, Worker y generador estático).
   · Variables de título (%%titulo%%, %%sitio%%, %%sep%%…)
   · Extracción del texto de una página renderizada
   · Análisis SEO y de legibilidad en español (semáforo, al estilo de Yoast SEO Premium)
   · Sugerencias automáticas sin IA (respaldo del autollenado con IA) */

export const SCHEMA_TYPES = [['', 'Automático según la página'], ['WebPage', 'Página web'], ['AboutPage', 'Página «Nosotros»'], ['ContactPage', 'Página de contacto'], ['CollectionPage', 'Listado / colección'], ['FAQPage', 'Preguntas frecuentes'], ['ItemPage', 'Ficha de un elemento'], ['SearchResultsPage', 'Resultados de búsqueda']];
export const ORG_TYPES = [['Organization', 'Organización'], ['ProfessionalService', 'Servicio profesional'], ['LocalBusiness', 'Negocio local'], ['Corporation', 'Empresa']];
export const TITLE_VARS = [['%%titulo%%', 'Título de la página'], ['%%sitio%%', 'Nombre del sitio'], ['%%sep%%', 'Separador'], ['%%sufijo%%', 'Sufijo de títulos'], ['%%frase%%', 'Frase clave'], ['%%anio%%', 'Año actual']];

const STOP = new Set('a al algo algunas algunos ante antes como con contra cual cuales cuando de del desde donde dos el ella ellas ellos en entre era eran es esa esas ese eso esos esta estas este esto estos fue fueron ha han hasta hay la las le les lo los mas más me mi mis mucho muy ni no nos nuestra nuestras nuestro nuestros o os otra otras otro otros para pero poco por porque que qué se sea ser si sí sin sobre su sus también tan te tiene tienen todo todos tu tus un una unas uno unos y ya yo the and of to for in on with your you our we is are it this that from by at or an be as tú usted ustedes cada cómo cuál vez veces aquí allí así hace hacer puede pueden debe deben será son está están estar tener tenemos hacemos'.split(' '));
const TRANSITIONS = ['además', 'también', 'sin embargo', 'por lo tanto', 'por eso', 'en cambio', 'por ejemplo', 'es decir', 'asimismo', 'finalmente', 'primero', 'luego', 'después', 'mientras', 'aunque', 'porque', 'ya que', 'de hecho', 'en resumen', 'en conclusión', 'por otro lado', 'no obstante', 'incluso', 'en primer lugar', 'por último', 'de esta manera', 'así que', 'entonces', 'igualmente', 'a continuación', 'en consecuencia', 'por consiguiente', 'sobre todo', 'especialmente', 'en definitiva', 'al final', 'mientras tanto', 'de igual forma', 'gracias a', 'con el fin de', 'para que', 'por esta razón', 'como resultado', 'dicho esto', 'en otras palabras', 'en particular', 'por supuesto', 'al mismo tiempo', 'en lugar de', 'además de', 'así como', 'por tanto', 'pues', 'aun así', 'todavía', 'hoy', 'ahora'];

export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s) => fold(s).match(/[a-z0-9ñ]+(?:['’-][a-z0-9ñ]+)*/g) || [];
/* Raíz aproximada en español: «diseño», «diseños», «diseñamos» → «disen»; «tienda», «tiendas» → «tiend» */
export const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w.length > 4 ? w.replace(/(es|s)$/, '') : w);
const contentWords = (s) => words(s).filter((w) => !STOP.has(w));
const plainText = (s) => String(s ?? '').replace(/\*/g, '').replace(/\|/g, ' ');

/* Variables del título SEO */
export function fillVars(tpl, v = {}) {
  return String(tpl || '')
    .replace(/%%titulo%%/g, v.titulo || '')
    .replace(/%%sitio%%/g, v.sitio || '')
    .replace(/%%sep%%/g, v.sep || '|')
    .replace(/%%sufijo%%/g, v.sufijo || v.sitio || '')
    .replace(/%%frase%%/g, v.frase || '')
    .replace(/%%anio%%/g, String(v.anio || new Date().getFullYear()))
    .replace(/\s{2,}/g, ' ').replace(/^\s*[|–—-]\s*|\s*[|–—-]\s*$/g, '').trim();
}

/* Ancho aproximado en píxeles del título en Google (Arial 20 px): límite ≈ 600 px */
const NARROW = 'fijlrtI.,;:!|\'’ ()[]-';
const WIDE = 'mwMWÑ@%';
export function titleWidth(s) {
  let w = 0;
  for (const c of String(s || '')) w += NARROW.includes(c) ? 5.5 : WIDE.includes(c) ? 16 : c === c.toUpperCase() && /[A-ZÁÉÍÓÚ]/.test(c) ? 12.5 : /\d/.test(c) ? 10.5 : 9.6;
  return Math.round(w);
}

/* ---------- extracción del contenido de una página ---------- */
function decode(s) {
  return String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
const strip = (s) => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/* Versión con expresiones regulares (Worker); el CMS usa extractDom con DOMParser */
export function extractHtml(html) {
  html = String(html || '');
  const head = (html.match(/<head>([\s\S]*?)<\/head>/) || [])[1] || '';
  let main = (html.match(/<main[^>]*>([\s\S]*?)<\/main>/) || [])[1] || html;
  main = main.replace(/<(script|style|svg|canvas|template|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<p\b[^>]*class="(?:eyebrow|[^"]*kicker|wcard__tag)[^"]*"[^>]*>[\s\S]*?<\/p>/gi, ' ').replace(/<(div|span|p|ul|i|b)\s[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const all = (re) => [...main.matchAll(re)];
  const headings = all(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi).map((m) => ({ level: Number(m[1]), text: strip(m[2]) })).filter((x) => x.text);
  const paragraphs = all(/<(p|li|blockquote|figcaption|dd)[^>]*>([\s\S]*?)<\/\1>/gi).map((m) => strip(m[2])).filter((t) => t.split(' ').length > 3);
  const images = all(/<img\b[^>]*>/gi).map((m) => ({ alt: decode((m[0].match(/\balt="([^"]*)"/) || [])[1] || ''), src: (m[0].match(/\bsrc="([^"]*)"/) || [])[1] || '' }));
  const links = all(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi).map((m) => ({ href: decode(m[1]), text: strip(m[2]), internal: !/^(https?:)?\/\//.test(m[1]) || /elemente/.test(m[1]) })).filter((l) => l.href && !l.href.startsWith('#') && !/^(mailto|tel|javascript):/.test(l.href));
  return { title: strip((head.match(/<title>([\s\S]*?)<\/title>/) || [])[1]), desc: decode((head.match(/<meta name="description" content="([^"]*)"/) || [])[1] || ''), headings, h1: headings.filter((x) => x.level === 1).map((x) => x.text), paragraphs, text: paragraphs.join('\n'), images, links };
}

/* Etiquetas (antetítulos, categorías): no son párrafos de contenido */
const LABELS = '.eyebrow,[class*="kicker"],.wcard__tag';
/* Versión con DOM (navegador): quita lo decorativo (aria-hidden) antes de leer */
export function extractDom(doc) {
  const main = doc.querySelector('main') || doc.body;
  main.querySelectorAll('script,style,svg,canvas,template,noscript,[aria-hidden="true"],.labbar,.labghost,.mk,.hud').forEach((n) => n.remove());
  const t = (n) => (n.textContent || '').replace(/\s+/g, ' ').trim();
  const headings = [...main.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((n) => ({ level: Number(n.tagName[1]), text: t(n) })).filter((x) => x.text);
  const blocks = [...main.querySelectorAll('p,li,blockquote,figcaption,dd')].filter((n) => !n.querySelector('p,li') && !n.matches(LABELS)).map(t).filter((x) => x.split(' ').length > 3);
  const images = [...main.querySelectorAll('img')].map((n) => ({ alt: n.getAttribute('alt') || '', src: n.getAttribute('src') || '' }));
  const links = [...main.querySelectorAll('a[href]')].map((n) => { const href = n.getAttribute('href'); return { href, text: t(n), internal: !/^(https?:)?\/\//.test(href) }; }).filter((l) => l.href && !l.href.startsWith('#') && !/^(mailto|tel|javascript):/.test(l.href));
  return { title: (doc.querySelector('title') || {}).textContent || '', desc: (doc.querySelector('meta[name="description"]') || { getAttribute: () => '' }).getAttribute('content') || '', headings, h1: headings.filter((x) => x.level === 1).map((x) => x.text), paragraphs: blocks, text: blocks.join('\n'), images, links };
}

/* ---------- utilidades de texto ---------- */
export const sentencesOf = (text) => String(text || '').split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter((s) => words(s).length > 0);
function syllables(w) {
  w = fold(w).replace(/[^a-zñü]/g, '');
  if (!w) return 0;
  const groups = w.match(/[aeiouü]+/g) || [];
  let n = groups.length;
  for (const g of groups) n += (g.match(/[aeo](?=[aeo])/g) || []).length; // hiatos de vocales fuertes
  return Math.max(1, n);
}
/* Coincidencia de la frase clave: todas sus palabras de contenido (singular/plural, sin tildes) en cualquier orden */
export function phraseIn(phrase, text) {
  const need = contentWords(phrase).map(stem);
  if (!need.length) return false;
  const have = new Set(words(text).map(stem));
  return need.every((w) => have.has(w));
}
function countPhrase(phrase, text) {
  const p = contentWords(phrase).map(stem);
  if (!p.length) return 0;
  const exact = fold(phrase).trim();
  const ex = exact ? (fold(text).match(new RegExp(`\\b${exact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')) || []).length : 0;
  const bySentence = sentencesOf(text).filter((s) => phraseIn(phrase, s)).length;
  return Math.max(ex, bySentence);
}

/* ---------- análisis ---------- */
const R = (id, status, label, text) => ({ id, status, label, text, score: status === 'good' ? 9 : status === 'ok' ? 6 : 3 });
export const ratingOf = (list) => {
  if (!list.length) return { score: 0, status: 'none', label: 'Sin analizar' };
  if (list.some((r) => r.id === 'focus')) return { score: 0, status: 'bad', label: 'Sin frase clave' };
  const s = list.reduce((a, r) => a + r.score, 0) / list.length;
  const bad = list.filter((r) => r.status === 'bad').length;
  const st = bad >= 3 || s < 4.8 ? 'bad' : bad || s < 7 ? 'ok' : 'good';
  return { score: Math.round(s * 10) / 10, status: st, label: st === 'good' ? 'Bueno' : st === 'ok' ? 'Mejorable' : 'Necesita trabajo' };
};
const order = { bad: 0, ok: 1, good: 2 };
const sortR = (a) => a.sort((x, y) => order[x.status] - order[y.status]);

/* input: { focus, related[], title, desc, slug, data (extract*), others: frases clave de otras páginas, isHome } */
export function analyzeSeo(input) {
  const { focus = '', title = '', desc = '', slug = '', data = {}, others = [], related = [] } = input;
  const out = [];
  const text = data.text || '';
  const total = words(text).length;
  const fw = contentWords(focus);
  if (!focus.trim()) {
    out.push(R('focus', 'bad', 'Frase clave', 'No has definido una frase clave. Escribe la búsqueda principal con la que quieres que te encuentren (o usa «Autocompletar con IA»).'));
  } else {
    const n = words(focus).length;
    out.push(n > 4 ? R('focusLength', 'ok', 'Longitud de la frase clave', `La frase clave tiene ${n} palabras. Intenta que sea más corta (2 a 4 palabras).`) : R('focusLength', 'good', 'Longitud de la frase clave', '¡Buen trabajo!'));
    const dup = others.filter((o) => o && fold(o).trim() === fold(focus).trim()).length;
    out.push(dup ? R('previous', 'bad', 'Frase clave ya usada', `Ya usaste esta frase clave en ${dup} página${dup > 1 ? 's' : ''}. No compitas contigo mismo: elige una frase distinta para cada página.`) : R('previous', 'good', 'Frase clave ya usada', 'No has usado esta frase clave antes. ¡Muy bien!'));
    const inTitle = phraseIn(focus, title);
    const start = inTitle && fold(title).indexOf(fold(fw[0] || '')) < Math.max(12, fold(title).length / 3);
    out.push(!inTitle ? R('titleKey', 'bad', 'Frase clave en el título SEO', 'La frase clave no aparece en el título SEO. Inclúyela, de preferencia al inicio.') : start ? R('titleKey', 'good', 'Frase clave en el título SEO', 'La frase clave aparece al inicio del título. ¡Excelente!') : R('titleKey', 'ok', 'Frase clave en el título SEO', 'La frase clave está en el título, pero no al inicio. Muévela hacia el principio.'));
    out.push(phraseIn(focus, desc) ? R('descKey', 'good', 'Frase clave en la meta descripción', 'La frase clave aparece en la meta descripción. ¡Bien hecho!') : R('descKey', 'bad', 'Frase clave en la meta descripción', 'La meta descripción no contiene la frase clave. Inclúyela de forma natural.'));
    const slugWords = new Set(words(String(slug).replace(/\.html$/, '').replace(/[/_-]/g, ' ')).map(stem));
    const slugHit = fw.length && fw.filter((w) => slugWords.has(stem(w))).length / fw.length;
    out.push(input.isHome ? R('slugKey', 'good', 'Frase clave en la URL', 'Es la portada: su dirección es la raíz del sitio.') : slugHit >= 0.5 ? R('slugKey', 'good', 'Frase clave en la URL', 'La URL contiene la frase clave. ¡Muy bien!') : R('slugKey', 'ok', 'Frase clave en la URL', 'La URL no contiene la frase clave. Si la página es nueva, usa un slug con la frase clave.'));
    const intro = (data.paragraphs || []).slice(0, 2).join(' ');
    out.push(phraseIn(focus, intro) ? R('intro', 'good', 'Frase clave en la introducción', 'Aparece en el primer párrafo. ¡Bien hecho!') : R('intro', 'bad', 'Frase clave en la introducción', 'La frase clave no aparece en el primer párrafo. Menciónala al inicio para dejar claro el tema.'));
    const occ = countPhrase(focus, text);
    const density = total ? (occ / total) * 100 : 0;
    const dTxt = `La frase clave aparece ${occ} ${occ === 1 ? 'vez' : 'veces'} (${density.toFixed(1)} %).`;
    out.push(occ === 0 ? R('density', 'bad', 'Densidad de la frase clave', `${dTxt} Úsala varias veces en el texto.`) : density > 3.5 ? R('density', 'bad', 'Densidad de la frase clave', `${dTxt} Es demasiado: Google puede verlo como relleno. Usa sinónimos.`) : density < 0.4 && total > 200 ? R('density', 'ok', 'Densidad de la frase clave', `${dTxt} Es poco para la longitud del texto; úsala un par de veces más.`) : R('density', 'good', 'Densidad de la frase clave', `${dTxt} ¡Es una buena cantidad!`));
    const subs = (data.headings || []).filter((x) => x.level >= 2 && x.level <= 3);
    const subHit = subs.filter((x) => phraseIn(focus, x.text)).length;
    out.push(!subs.length ? R('subKey', 'ok', 'Frase clave en subtítulos', 'La página no tiene subtítulos (H2/H3). Añade algunos e incluye la frase clave.') : subHit ? R('subKey', 'good', 'Frase clave en subtítulos', `${subHit} de ${subs.length} subtítulos reflejan el tema. ¡Bien!`) : R('subKey', 'ok', 'Frase clave en subtítulos', 'Ningún subtítulo (H2/H3) contiene la frase clave o sus sinónimos.'));
    const imgs = (data.images || []).filter((i) => i.src);
    const altHit = imgs.filter((i) => phraseIn(focus, i.alt)).length;
    out.push(!imgs.length ? R('imgKey', 'ok', 'Imágenes y texto alternativo', 'La página no tiene imágenes. Añade al menos una con un texto alternativo descriptivo.') : altHit ? R('imgKey', 'good', 'Imágenes y texto alternativo', `${altHit} imagen${altHit > 1 ? 'es' : ''} con la frase clave en el texto alternativo. ¡Bien!`) : R('imgKey', 'ok', 'Imágenes y texto alternativo', 'Ninguna imagen tiene la frase clave en su texto alternativo. Describe al menos una imagen usando el tema.'));
    if (related.filter(Boolean).length) {
      const miss = related.filter(Boolean).filter((r) => !phraseIn(r, `${text} ${title} ${desc}`));
      out.push(miss.length ? R('related', 'ok', 'Frases clave relacionadas', `No aparecen en el texto: ${miss.join(', ')}. Úsalas para cubrir mejor el tema.`) : R('related', 'good', 'Frases clave relacionadas', 'Todas las frases relacionadas aparecen en la página. ¡Excelente!'));
    }
  }
  const tw = titleWidth(title);
  out.push(!title ? R('titleLen', 'bad', 'Ancho del título SEO', 'Escribe un título SEO.') : tw > 600 ? R('titleLen', 'bad', 'Ancho del título SEO', `El título mide ≈${tw} px y Google lo cortará (máx. 600 px). Acórtalo.`) : tw < 320 ? R('titleLen', 'ok', 'Ancho del título SEO', `El título es corto (≈${tw} px). Aprovecha el espacio hasta ~600 px.`) : R('titleLen', 'good', 'Ancho del título SEO', `≈${tw} px de 600 px. ¡Buen trabajo!`));
  const dl = desc.length;
  out.push(!dl ? R('descLen', 'bad', 'Longitud de la meta descripción', 'No hay meta descripción: Google mostrará un fragmento al azar. Escribe una de 120 a 156 caracteres.') : dl > 160 ? R('descLen', 'ok', 'Longitud de la meta descripción', `Tiene ${dl} caracteres; Google cortará lo que pase de ~156.`) : dl < 110 ? R('descLen', 'ok', 'Longitud de la meta descripción', `Tiene ${dl} caracteres. Usa entre 120 y 156 para aprovechar el espacio.`) : R('descLen', 'good', 'Longitud de la meta descripción', `${dl} caracteres. ¡Bien hecho!`));
  out.push(total < 150 ? R('textLen', 'bad', 'Longitud del texto', `El texto tiene ${total} palabras. Es muy poco: apunta a 300 palabras o más.`) : total < 300 ? R('textLen', 'ok', 'Longitud del texto', `El texto tiene ${total} palabras. Lo recomendado son 300 o más.`) : R('textLen', 'good', 'Longitud del texto', `El texto tiene ${total} palabras. ¡Buen trabajo!`));
  const h1 = (data.h1 || []).length;
  out.push(h1 === 1 ? R('h1', 'good', 'Encabezado H1', 'La página tiene un único H1. ¡Correcto!') : h1 === 0 ? R('h1', 'bad', 'Encabezado H1', 'La página no tiene H1. Debe haber un título principal.') : R('h1', 'ok', 'Encabezado H1', `Hay ${h1} encabezados H1. Lo ideal es uno solo.`));
  const internal = (data.links || []).filter((l) => l.internal).length;
  const external = (data.links || []).filter((l) => !l.internal).length;
  out.push(internal >= 2 ? R('internal', 'good', 'Enlaces internos', `${internal} enlaces internos. ¡Bien!`) : R('internal', 'ok', 'Enlaces internos', 'Hay pocos enlaces internos. Enlaza a otras páginas relacionadas de tu sitio.'));
  out.push(external ? R('outbound', 'good', 'Enlaces salientes', `${external} enlace${external > 1 ? 's' : ''} a otros sitios.`) : R('outbound', 'ok', 'Enlaces salientes', 'No hay enlaces a otros sitios. Un enlace a una fuente confiable aporta contexto.'));
  return sortR(out);
}

export function analyzeReadability(data = {}) {
  const out = [];
  const text = data.text || '';
  const sents = sentencesOf(text);
  const wc = words(text).length;
  if (wc < 50) return [R('few', 'ok', 'Texto insuficiente', 'Hay muy poco texto para analizar la legibilidad.')];
  const long = sents.filter((s) => words(s).length > 25).length;
  const pl = sents.length ? (long / sents.length) * 100 : 0;
  out.push(pl > 30 ? R('sentLen', 'bad', 'Longitud de las oraciones', `${pl.toFixed(0)} % de las oraciones tienen más de 25 palabras (máx. recomendado: 25 %). Divide las más largas.`) : pl > 25 ? R('sentLen', 'ok', 'Longitud de las oraciones', `${pl.toFixed(0)} % de las oraciones son largas. Acorta algunas.`) : R('sentLen', 'good', 'Longitud de las oraciones', '¡Muy bien! Las oraciones tienen buena longitud.'));
  const longP = (data.paragraphs || []).filter((p) => words(p).length > 150).length;
  out.push(longP ? R('paraLen', 'bad', 'Longitud de los párrafos', `${longP} párrafo${longP > 1 ? 's' : ''} con más de 150 palabras. Divídelos.`) : R('paraLen', 'good', 'Longitud de los párrafos', 'Ningún párrafo es demasiado largo. ¡Genial!'));
  const subs = (data.headings || []).filter((x) => x.level >= 2).length;
  out.push(wc > 300 && subs < Math.floor(wc / 300) ? R('subDist', 'ok', 'Distribución de subtítulos', 'Hay tramos largos sin subtítulos. Añade un subtítulo cada ~300 palabras.') : R('subDist', 'good', 'Distribución de subtítulos', 'Buen uso de subtítulos.'));
  const passive = sents.filter((s) => /\b(es|son|fue|fueron|será|serán|sido|era|eran|está|están|estaba|estaban)\s+(\w+\s+)?[a-záéíóúñ]+(ado|ada|ados|adas|ido|ida|idos|idas)\b/i.test(s)).length;
  const pp = sents.length ? (passive / sents.length) * 100 : 0;
  out.push(pp > 15 ? R('passive', 'bad', 'Voz pasiva', `${pp.toFixed(0)} % de las oraciones están en voz pasiva (máx. 10 %). Usa voz activa: «diseñamos tu web» en vez de «tu web es diseñada».`) : pp > 10 ? R('passive', 'ok', 'Voz pasiva', `${pp.toFixed(0)} % en voz pasiva. Intenta bajar del 10 %.`) : R('passive', 'good', 'Voz pasiva', 'Usas poca voz pasiva. ¡Bien!'));
  const tr = sents.filter((s) => { const f = ` ${fold(s)} `; return TRANSITIONS.some((t) => f.includes(` ${fold(t)} `) || f.includes(` ${fold(t)},`)); }).length;
  const tp = sents.length ? (tr / sents.length) * 100 : 0;
  out.push(tp < 20 ? R('transition', 'bad', 'Palabras de transición', `Solo ${tp.toFixed(0)} % de las oraciones usan conectores («además», «por eso», «sin embargo»…). Apunta al 30 %.`) : tp < 30 ? R('transition', 'ok', 'Palabras de transición', `${tp.toFixed(0)} % de las oraciones tienen conectores. Añade algunos más (30 %).`) : R('transition', 'good', 'Palabras de transición', '¡Buen uso de conectores!'));
  let run = 1; let maxRun = 1;
  for (let k = 1; k < sents.length; k++) { const a = words(sents[k])[0]; run = a && a === words(sents[k - 1])[0] ? run + 1 : 1; maxRun = Math.max(maxRun, run); }
  out.push(maxRun >= 3 ? R('consec', 'ok', 'Oraciones consecutivas', `${maxRun} oraciones seguidas empiezan con la misma palabra. Varía el inicio.`) : R('consec', 'good', 'Oraciones consecutivas', 'Hay variedad en el inicio de las oraciones. ¡Bien!'));
  const syl = words(text).reduce((a, w) => a + syllables(w), 0);
  const fh = 206.84 - 0.6 * ((syl / wc) * 100) - 1.02 * ((sents.length / wc) * 100);
  const fhR = Math.round(fh);
  out.push(fh >= 60 ? R('ease', 'good', 'Facilidad de lectura (Fernández Huerta)', `Puntaje ${fhR}: fácil de leer. ¡Excelente!`) : fh >= 50 ? R('ease', 'ok', 'Facilidad de lectura (Fernández Huerta)', `Puntaje ${fhR}: algo difícil. Usa palabras y oraciones más cortas.`) : R('ease', 'bad', 'Facilidad de lectura (Fernández Huerta)', `Puntaje ${fhR}: difícil de leer. Simplifica el vocabulario y acorta las oraciones.`));
  return sortR(out);
}

/* Sugerencias de enlazado interno: páginas cuyo título o texto comparte el tema */
export function linkSuggestions(focus, pages, current) {
  const fw = contentWords(focus).map(stem);
  if (!fw.length) return [];
  return pages.filter((p) => p.route !== current).map((p) => {
    const t = new Set(words(`${p.title} ${p.focus || ''} ${p.desc || ''}`).map(stem));
    const hits = fw.filter((w) => t.has(w)).length + (p.focus && phraseIn(p.focus, focus) ? 2 : 0);
    return { ...p, hits };
  }).filter((p) => p.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, 6);
}

/* ---------- sugerencias automáticas (sin IA) ---------- */
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
function clip(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20)).replace(/[,;:.\s]+$/, '')}…`;
}
export function keyphrases(data, n = 5) {
  const grams = (txt, minLen = 4) => {
    const ws = words(txt);
    const out = new Set();
    for (let size = 1; size <= 3; size++) {
      for (let k = 0; k + size <= ws.length; k++) {
        const g = ws.slice(k, k + size);
        if (STOP.has(g[0]) || STOP.has(g[size - 1]) || g.some((w) => /^\d+$/.test(w))) continue;
        if (size === 1 && g[0].length < minLen) continue;
        out.add(g.join(' '));
      }
    }
    return out;
  };
  const head = String(data.title || '').split(/\s[|–—]\s/)[0];
  const strong = [...(data.h1 || []), head];
  const score = new Map();
  const bump = (set, w) => set.forEach((g) => score.set(g, (score.get(g) || 0) + w));
  strong.forEach((t) => bump(grams(t, 3), 6));
  (data.headings || []).filter((x) => x.level > 1).forEach((x) => bump(grams(x.text), 2));
  const body = fold(data.text || '');
  for (const g of [...score.keys()]) {
    const hits = (body.match(new RegExp(`\\b${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')) || []).length;
    score.set(g, (score.get(g) + Math.min(hits, 8) * 1.5) * (g.includes(' ') ? 1.8 : 0.75));
  }
  /* frases frecuentes del texto (para las relacionadas) */
  const freq = new Map();
  for (const sent of sentencesOf(data.text || '')) grams(sent, 6).forEach((g) => { if (g.includes(' ') || g.length >= 7) freq.set(g, (freq.get(g) || 0) + 1); });
  freq.forEach((v, g) => { if (v >= 2 && !score.has(g)) score.set(g, v); });
  const picked = [];
  for (const [k] of [...score.entries()].sort((a, b) => b[1] - a[1])) {
    if (picked.some((p) => p.includes(k) || k.includes(p))) continue;
    picked.push(k);
    if (picked.length >= n) break;
  }
  return picked;
}
/* Recompone un texto con tildes a partir de su versión sin tildes (busca la frase en el texto original) */
function restore(phrase, source) {
  const f = fold(source);
  const i = f.indexOf(phrase);
  return i >= 0 ? source.slice(i, i + phrase.length) : phrase;
}
export function heuristicSuggest({ data, pageTitle = '', siteName = '', sep = '|', focus = '' }) {
  const src = `${(data.h1 || []).join(' ')} ${data.title || ''} ${(data.headings || []).map((x) => x.text).join(' ')} ${data.text || ''}`;
  const keys = keyphrases(data, 6).map((k) => restore(k, src).toLowerCase());
  const fk = focus || keys[0] || plainText(pageTitle).toLowerCase();
  const related = keys.filter((k) => fold(k) !== fold(fk)).slice(0, 4);
  const base = plainText(pageTitle || (data.h1 || [])[0] || '').trim();
  const has = phraseIn(fk, base);
  const options = (has ? [`${base} ${sep} ${siteName}`, base] : [`${cap(fk)}: ${base} ${sep} ${siteName}`, `${cap(fk)}: ${base}`, `${cap(fk)} ${sep} ${base}`]).concat([`${cap(fk)} ${sep} ${siteName}`]);
  let title = options.find((t) => t.length <= 60 && fold(t) !== fold(`${siteName} ${sep} ${siteName}`)) || clip(options[0], 60);
  const sents = sentencesOf(data.text || '');
  const best = sents.filter((s) => phraseIn(fk, s)).concat(sents).filter((s) => words(s).length > 6);
  let desc = '';
  for (const s of best) { if ((`${desc} ${s}`).trim().length > 150) break; desc = `${desc} ${s}`.trim(); }
  if (!desc) desc = best[0] || data.desc || '';
  if (!phraseIn(fk, desc)) desc = `${cap(fk)}: ${desc.charAt(0).toLowerCase()}${desc.slice(1)}`;
  if (desc.length < 120) desc = `${desc.replace(/[.\s]+$/, '')}. Cotiza tu proyecto con ${siteName}.`;
  desc = clip(desc, 156);
  return { focus: fk, related, title, desc, ogTitle: clip(base || title, 70), ogDesc: clip(desc, 200), tips: [], source: 'auto' };
}
