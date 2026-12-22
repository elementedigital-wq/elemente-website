/* Elemente — idiomas del sitio (español original + inglés).
   Lo usan el renderer (Worker, build y vista previa del CMS), el panel «Idiomas» del CMS y el Worker.

   Cómo funciona
   · El español es el idioma original: lo que se edita en el CMS.
   · La versión en inglés vive en /en/… con el mismo diseño y las mismas direcciones.
   · Las traducciones se guardan como un diccionario «texto en español → texto en inglés»
     (content.i18n.en). Si un texto cambia en español y aún no tiene traducción, se muestra
     en español hasta que se traduzca (con IA o a mano en CMS → Idiomas).
   · Los textos fijos de la interfaz (avisos, etiquetas de accesibilidad…) traen su traducción
     en UI_EN y también se pueden reemplazar desde el CMS. */

export const LANGS = {
  es: { code: 'es', label: 'Español', short: 'ES', html: 'es-EC', og: 'es_EC', locale: 'es-EC' },
  en: { code: 'en', label: 'English', short: 'EN', html: 'en', og: 'en_US', locale: 'en-US' },
};
export const DEFAULT_LANG = 'es';
export const EXTRA_LANGS = ['en'];

export const i18nOn = (C) => !!(C && C.i18n && C.i18n.enabled !== false);

/* Ruta interna (sin prefijo de idioma) ↔ dirección pública */
export function splitLang(page) {
  page = String(page || '');
  if (page === 'en.html' || page === 'en') return { lang: 'en', page: 'index.html' };
  if (page.startsWith('en/')) return { lang: 'en', page: page.slice(3) || 'index.html' };
  return { lang: 'es', page };
}
export const langPath = (lang, page) => `/${lang === 'es' ? '' : `${lang}/`}${page === 'index.html' ? '' : page}`;

/* ---------- qué textos se traducen ---------- */
/* Claves que guardan datos (enlaces, imágenes, identificadores, ajustes…), nunca texto visible */
const SKIP_KEYS = new Set(['key', 'mode', 'type', 'slug', 'id', 'href', 'url', 'src', 'video', 'poster', 'cover', 'coverVideo', 'style', 'theme',
  'mock', 'quoteKey', 'service', 'related', 'visual', 'link', 'links', 'categories', 'icon', 'variant', 'effect', 'display', 'accent', 'size',
  'showIfQuestion', 'showIfValues', 'when', 'code', 'defaultView', 'currency', 'locale', 'notify', 'email', 'recipients', 'whatsapp', 'timezone',
  'separator', 'orgType', 'country', 'col2Source', 'left', 'right', 'top', 'main', 'retina', 'isotipo', 'favicon', 'space_visual', 'color',
  'keywords', 'customCss', 'year', 'logo', 'ogImage', 'twImage', 'canonical', 'schema', 'focus', 'bgType', 'bgPosition', 'svg', 'markup',
  'phone', 'phoneDisplay', 'value', 'num', 'cats', 'cat', 'route', 'from', 'to', 'google', 'bing', 'twitter', 'priceRange', 'city', 'policyHref', 'gaId', 'gtmId', 'tagIds', 'photo', 'typo', 'antispam']);
const SKIP_KEY_RE = /(^image\d*$|Image\d*$|Href$|Url$|^bg[A-Z]|Video$|Poster$|Color$|Key$|^on[A-Z])/;
/* Secciones del contenido que no son texto visible del sitio */
const SKIP_ROOT = new Set(['meta', 'theme', 'icons', 'i18n', 'customPages_', 'seo_']);
const NEWS_KEEP = new Set(['categories']);
const QUOTE_SKIP = new Set(['email', 'notify', 'autoEmail']);

export function translatableValue(v) {
  if (typeof v !== 'string') return false;
  const s = v.trim();
  if (s.length < 2 || !/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(s)) return false;
  if (/^(https?:|mailto:|tel:|\/|#|data:)/i.test(s)) return false;
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(s)) return false;
  if (/^[\w./-]+\.(html|webp|png|jpe?g|svg|mp4|gif|css|js)([?#].*)?$/i.test(s)) return false;
  if (/^[a-z0-9_-]+$/.test(s) && s.length > 1 && !/^[a-z]+$/.test(s)) return false; /* identificadores (con guion o número) */
  if (/^#[0-9a-f]{3,8}$/i.test(s) || /^rgba?\(/i.test(s)) return false;
  if (/^[A-Z0-9_]+$/.test(s) && s.length <= 3) return false;
  return true;
}

/* Recorre los textos traducibles del contenido: cb(valor, ruta[], padre, clave) */
export function eachText(C, cb) {
  const walk = (o, path, root) => {
    if (Array.isArray(o)) { o.forEach((v, i) => (typeof v === 'string' ? keep(o, i, v, path.concat(i), path[path.length - 1]) : walk(v, path.concat(i), root))); return; }
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (SKIP_KEYS.has(k) || SKIP_KEY_RE.test(k)) continue;
      if (root === 'quote' && path.length === 1 && QUOTE_SKIP.has(k)) continue;
      if (typeof v === 'string') keep(o, k, v, path.concat(k), k);
      else walk(v, path.concat(k), root);
    }
  };
  const keep = (parent, k, v, path, key) => {
    if (typeof key === 'string' && (SKIP_KEYS.has(key) || SKIP_KEY_RE.test(key))) return;
    if (translatableValue(v)) cb(v, path, parent, k);
  };
  for (const root of Object.keys(C || {})) {
    if (SKIP_ROOT.has(root)) continue;
    const v = C[root];
    if (root === 'news') { for (const k of NEWS_KEEP) if (v && v[k]) (v[k] || []).forEach((c, i) => c && typeof c.label === 'string' && translatableValue(c.label) && cb(c.label, ['news', k, i, 'label'], c, 'label')); continue; }
    if (root === 'seo') {
      const pages = (v && v.pages) || {};
      for (const r of Object.keys(pages)) for (const k of ['title', 'desc', 'ogTitle', 'ogDesc', 'twTitle', 'twDesc']) if (translatableValue(pages[r][k])) cb(pages[r][k], ['seo', 'pages', r, k], pages[r], k);
      continue;
    }
    walk(v, [root], root);
  }
}

/* ---------- dónde aparece cada texto (para el CMS) ---------- */
const PAGE_OF = { home: 'index.html', servicios: 'servicios.html', universo: 'universo-creativo.html', nosotros: 'nosotros.html', metodologia: 'metodologia.html', insights: 'insights.html', contacto: 'contacto.html', privacidad: 'privacidad.html', notFound: '404.html', portafolio: 'portafolio.html', noticias: 'noticias.html', cotizador: 'cotizador.html' };
const COLL = { services: 'servicios', explorations: 'exploraciones', microsites: 'micrositios', articles: 'insights', projects: 'portafolio' };
export function placeOf(C, path) {
  const [root, a] = path;
  if (root === 'home') return { route: 'index.html', label: 'Inicio' };
  if (root === 'settings') return { route: 'index.html', label: 'Todo el sitio (menú, pie, avisos)' };
  if (root === 'quote') return { route: 'cotizador.html', label: 'Cotizador' };
  if (root === 'news') return { route: 'noticias.html', label: 'Noticias' };
  if (root === 'seo') return { route: a === 'pages' ? path[2] : 'index.html', label: `SEO · ${path[2]}` };
  if (root === 'pages') {
    const route = PAGE_OF[a] || (a === 'service' ? 'servicios.html' : a === 'project' ? 'portafolio.html' : a === 'article' ? 'insights.html' : a === 'exploration' ? 'universo-creativo.html' : a === 'microsite' ? 'universo-creativo.html' : 'index.html');
    return { route, label: `Página · ${a}` };
  }
  if (COLL[root]) {
    const it = (C[root] || [])[a] || {};
    return { route: it.slug ? `${COLL[root]}/${it.slug}.html` : `${COLL[root]}.html`, label: `${{ services: 'Solución', explorations: 'Exploración', microsites: 'Micrositio', articles: 'Artículo', projects: 'Proyecto' }[root]} · ${it.short || it.title || it.label || it.slug || a}` };
  }
  if (root === 'customPages') { const p = (C.customPages || [])[a] || {}; return { route: `${p.slug}.html`, label: `Página · ${p.title || p.slug}` }; }
  if (root === 'portfolio' || root === 'divisions' || root === 'methodology' || root === 'differentiators') return { route: root === 'methodology' ? 'metodologia.html' : root === 'portfolio' ? 'universo-creativo.html' : 'index.html', label: { portfolio: 'Universo creativo', divisions: 'Divisiones', methodology: 'Metodología', differentiators: 'Diferenciales' }[root] };
  return { route: 'index.html', label: root };
}

/* Lista única de textos del contenido: [{ src, places:[{route,label}], count }] */
export function collectTexts(C) {
  const map = new Map();
  eachText(C, (v, path) => {
    const src = v.trim();
    let e = map.get(src);
    if (!e) { e = { src, places: [], count: 0 }; map.set(src, e); }
    e.count++;
    if (e.places.length < 4) { const p = placeOf(C, path); if (!e.places.some((x) => x.label === p.label)) e.places.push(p); }
  });
  return [...map.values()];
}

/* ---------- traducir ---------- */
const store = (C, lang) => ((C && C.i18n) || {})[lang] || {};
const DICTS = new WeakMap();
export function dictFor(C, lang) {
  if (lang === 'es' || !C) return {};
  let d = DICTS.get(C);
  if (d && d[lang]) return d[lang];
  const out = { ...(lang === 'en' ? UI_EN : {}) };
  for (const [k, v] of Object.entries(store(C, lang))) if (typeof v === 'string' && v.trim()) out[k] = v;
  if (!d) DICTS.set(C, (d = {}));
  d[lang] = out;
  return out;
}
const lookup = (dict, v) => {
  if (typeof v !== 'string') return v;
  const t = dict[v] ?? dict[v.trim()];
  return typeof t === 'string' && t.trim() ? t : v;
};

/* Copia del contenido con los textos traducidos (cacheada por objeto de contenido) */
const CACHE = new WeakMap();
export function translateContent(C, lang) {
  if (!C || lang === 'es') return C;
  let byLang = CACHE.get(C);
  if (byLang && byLang[lang]) return byLang[lang];
  const dict = dictFor(C, lang);
  const T = JSON.parse(JSON.stringify({ ...C, i18n: undefined, news: undefined }));
  T.i18n = C.i18n;
  if (C.news) T.news = { ...C.news, categories: JSON.parse(JSON.stringify(C.news.categories || [])) };
  eachText(T, (v, path, parent, k) => { parent[k] = lookup(dict, v); });
  if (T.quote) T.quote.locale = LANGS[lang].locale;
  T.__lang = lang;
  if (!byLang) CACHE.set(C, (byLang = {}));
  byLang[lang] = T;
  return T;
}

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const escT = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (s) => escT(s).replace(/"/g, '&quot;');
/* Patrones con número: «Hace {n} h» → «{n} h ago» */
function patternsOf(dict) {
  const out = [];
  for (const k of Object.keys(dict)) {
    if (!k.includes('{n}')) continue;
    const re = new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\{n\\}', '([\\d.,]+)')}$`);
    out.push([re, dict[k]]);
  }
  return out;
}
export function tr(dict, s, pats) {
  if (!s) return s;
  const hit = dict[s];
  if (typeof hit === 'string' && hit.trim()) return hit;
  for (const [re, to] of pats || []) { const m = s.match(re); if (m) return to.replace('{n}', m[1]); }
  return s;
}

/* Traduce el HTML ya renderizado: textos sueltos y atributos visibles que coinciden con el diccionario
   (lo usan los textos fijos de la interfaz; el contenido ya llega traducido). */
const ATTRS = /(\s(?:aria-label|alt|title|placeholder|data-cursor|data-text|data-label|data-unit|data-empty|data-loading|data-sent|data-error)=")([^"]*)(")/g;
export function localizeHtml(html, dict) {
  const pats = patternsOf(dict);
  const fix = (chunk) => chunk
    .replace(/>([^<>]+)</g, (m, txt) => {
      const t = txt.trim();
      if (!t || t.length > 600) return m;
      const out = tr(dict, unesc(t), pats);
      return out === unesc(t) ? m : `>${txt.replace(t, escT(out))}<`;
    })
    .replace(ATTRS, (m, a, v, b) => { const u = unesc(v.trim()); const out = tr(dict, u, pats); return out === u ? m : `${a}${escA(out)}${b}`; });
  /* No tocar scripts, estilos ni datos estructurados */
  return html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/i).map((part, i) => (i % 2 ? part : fix(part))).join('');
}

/* ---------- textos fijos de la interfaz (renderer y scripts del sitio) ---------- */
export const UI_EN = {
  "Saltar al contenido principal": "Skip to main content",
  "Inicio": "Home",
  "Buscar": "Search",
  "publicaciones": "posts",
  "fuentes": "sources",
  "Todos los temas": "All topics",
  "Sora y video IA": "Sora and AI video",
  "Imagen IA": "AI images",
  "Stable Diffusion y ComfyUI": "Stable Diffusion and ComfyUI",
  "Voz y música IA": "AI voice and music",
  "Agentes IA": "AI agents",
  "Modelos abiertos": "Open models",
  "Ética y regulación IA": "AI ethics and regulation",
  "IA en empresas": "AI in business",
  "Tipografía": "Typography",
  "Ilustración": "Illustration",
  "Diseño editorial": "Editorial design",
  "Diseño 3D": "3D design",
  "Accesibilidad": "Accessibility",
  "Prototipado": "Prototyping",
  "Microinteracciones": "Microinteractions",
  "Diseño web": "Web design",
  "Apps móviles": "Mobile apps",
  "Dashboards y datos": "Dashboards and data",
  "Tipografía cinética": "Kinetic typography",
  "Lottie y Rive": "Lottie and Rive",
  "Animación web": "Web animation",
  "Cavalry y Jitter": "Cavalry and Jitter",
  "Premiere y DaVinci": "Premiere and DaVinci",
  "Unreal y tiempo real": "Unreal and real-time",
  "Notion y productividad": "Notion and productivity",
  "Creadores de contenido": "Content creators",
  "Carrera y portafolio": "Career and portfolio",
  "Publicidad y campañas": "Advertising and campaigns",
  "Premios y festivales": "Awards and festivals",
  "Inspiración": "Inspiration",
  "Opinión de expertos": "Expert opinion",
  "Fotografía": "Photography",
  "Todos los formatos": "All formats",
  "Artículos": "Articles",
  "Comunidad": "Community",
  "Cursos": "Courses",
  "Lanzamientos": "Launches",
  "Redes sociales": "Social media",
  "Todas las fuentes": "All sources",
  "Solo videos": "Videos only",
  "Sitios web y blogs": "Websites and blogs",
  "Cualquier nivel": "Any level",
  "Principiante": "Beginner",
  "Intermedio": "Intermediate",
  "Avanzado": "Advanced",
  "Más recientes": "Newest",
  "Más relevantes": "Most relevant",
  "Abrir en la fuente ↗": "Open at source ↗",
  "El video se carga desde la plataforma original.": "The video loads from the original platform.",
  "Aceptar contenido externo y reproducir": "Accept external content and play",
  "Privacidad": "Privacy",
  "Empresa //": "Company //",
  "Ubicación //": "Location //",
  "Fecha //": "Date //",
  "Hora //": "Time //",
  "Descripción //": "Description //",
  "Nota //": "Note //",
  "Sitios web ✳ Tiendas en línea ✳ Catálogos digitales ✳ Landing pages ✳ CRM ✳ ERP ✳ Web apps ✳&nbsp;": "Websites ✳ Online stores ✳ Digital catalogs ✳ Landing pages ✳ CRM ✳ ERP ✳ Web apps ✳&nbsp;",
  "Navegación principal": "Main navigation",
  "Idioma": "Language",
  "Menú de navegación": "Navigation menu",
  "Cerrar menú": "Close menu",
  "Menú expandido": "Expanded menu",
  "Ruta de navegación": "Breadcrumb",
  "Buscar en el radar": "Search the radar",
  "Ver anteriores: Categorías": "Show previous: Categories",
  "Categorías": "Categories",
  "Ver más: Categorías": "Show more: Categories",
  "Tema": "Topic",
  "Formato": "Format",
  "Fuente": "Source",
  "Nivel": "Level",
  "Orden": "Sort",
  "Reproductor de video": "Video player",
  "Escríbenos": "Contact us",
  "Conversar con Elemente por WhatsApp": "Chat with Elemente on WhatsApp",
  "Marketing Visual Inteligente ·": "Intelligent Visual Marketing ·",
  "Paso 1 de 6 · Elige una o varias soluciones": "Step 1 of 6 · Choose one or more solutions",
  "Paso 2 de 6 · Lo justo para tu proyecto": "Step 2 of 6 · Just what your project needs",
  "(opcional)": "(optional)",
  "Paso 3 de 6 · Cómo se verá y qué dirá": "Step 3 of 6 · How it will look and what it will say",
  "Paso 4 de 6 · Después del lanzamiento": "Step 4 of 6 · After launch",
  "Paso 5 de 6 · Para priorizar lo importante": "Step 5 of 6 · So we can prioritize what matters",
  "Paso 6 de 6 · ¿A dónde te la enviamos?": "Step 6 of 6 · Where should we send it?",
  "Nombre *": "Name *",
  "Correo electrónico *": "Email *",
  "Teléfono / WhatsApp": "Phone / WhatsApp",
  "Empresa": "Company",
  "¿Algo más que debamos saber? (opcional)": "Anything else we should know? (optional)",
  "Ver política": "View policy",
  "Ir a la siguiente sección": "Go to next section",
  "Web y apps": "Web and apps",
  "3 proyectos": "3 projects",
  "Cotiza": "Get a quote",
  "tu proyecto": "for your project",
  "Filtrar proyectos": "Filter projects",
  "Vista": "View",
  "Ver caso": "View case study",
  "Aurora — Sistema de identidad para una marca de bienestar": "Aurora — Identity system for a wellness brand",
  "Línea Botánica — Packaging estructural y gráfico para una familia de productos": "Línea Botánica — Structural and graphic packaging for a product family",
  "Portal Horizonte — Experiencia web y producto digital": "Portal Horizonte — Web experience and digital product",
  "> ELEMENTE.LAB // INICIANDO SISTEMA": "> ELEMENTE.LAB // BOOTING SYSTEM",
  "> CARGANDO MÓDULOS WEB": "> LOADING WEB MODULES",
  "> CALIBRANDO EL OJO": "> CALIBRATING THE EYE",
  "> SINCRONIZANDO DATOS": "> SYNCING DATA",
  "tuempresa.com": "yourcompany.com",
  "tienda.com/productos": "store.com/products",
  "oferta.tuempresa.com": "offer.yourcompany.com",
  "Nuevo": "New",
  "Propuesta": "Proposal",
  "Ganado": "Won",
  "Nueva reserva ✓": "New booking ✓",
  "UX/UI QUE CONVIERTE": "UX/UI THAT CONVERTS",
  "CÓDIGO A MEDIDA": "CUSTOM CODE",
  "DATOS EN TIEMPO REAL": "REAL-TIME DATA",
  "¿QUÉ NECESITAS?": "WHAT DO YOU NEED?",
  "SOLUCIONES": "SOLUTIONS",
  "POR QUÉ ELEMENTE": "WHY ELEMENTE",
  "DATOS": "DATA",
  "NUESTRO ENFOQUE": "OUR APPROACH",
  "MANIFIESTO": "MANIFESTO",
  "DISEÑO BASADO EN DATOS": "DATA-DRIVEN DESIGN",
  "MAPA DE CALOR": "HEATMAP",
  "PORTAFOLIO": "PORTFOLIO",
  "PROYECTOS": "PROJECTS",
  "CÓMO TRABAJAMOS": "HOW WE WORK",
  "PROCESO": "PROCESS",
  "SIN SORPRESAS": "NO SURPRISES",
  "VENTAJAS": "BENEFITS",
  "PREGUNTAS FRECUENTES": "FREQUENTLY ASKED QUESTIONS",
  "PREGUNTAS": "QUESTIONS",
  "HABLEMOS": "LET'S TALK",
  "CONTACTO": "CONTACT",
  "Nombre completo *": "Full name *",
  "Solución de interés": "Solution you're interested in",
  "Cuéntanos tu proyecto: objetivo, plazos, presupuesto *": "Tell us about your project: goal, timeline, budget *",
  "He leído la": "I have read the",
  "política de privacidad": "privacy policy",
  "y acepto que mis datos sean tratados para atender esta solicitud. *": "and agree that my data may be processed to handle this request. *",
  "Ver": "View",
  "7 exploraciones": "7 explorations",
  "BRANDING · Exploración conceptual": "BRANDING · Concept exploration",
  "PACKAGING · Exploración conceptual": "PACKAGING · Concept exploration",
  "SHOPPER MARKETING · Exploración conceptual": "SHOPPER MARKETING · Concept exploration",
  "UX / WEB · Exploración conceptual": "UX / WEB · Concept exploration",
  "EVENTOS · Exploración conceptual": "EVENTS · Concept exploration",
  "Micrositio 01": "Microsite 01",
  "Micrositio 02": "Microsite 02",
  "Micrositio 03": "Microsite 03",
  "Filtrar exploraciones": "Filter explorations",
  "Visualización conceptual: Sistema visual de marca": "Concept visualization: Brand visual system",
  "Visualización conceptual: Packaging en contexto": "Concept visualization: Packaging in context",
  "Visualización conceptual: Retail que conecta": "Concept visualization: Retail that connects",
  "Visualización conceptual: Experiencia digital": "Concept visualization: Digital experience",
  "Visualización conceptual: Espacios de marca": "Concept visualization: Brand spaces",
  "Visualización conceptual: AI Creative Studio": "Concept visualization: AI Creative Studio",
  "Visualización conceptual: Creative Technology Lab": "Concept visualization: Creative Technology Lab",
  "Logotipo original de Elemente": "Original Elemente logo",
  "Etapa 01": "Stage 01",
  "Etapa 02": "Stage 02",
  "Etapa 03": "Stage 03",
  "Etapa 04": "Stage 04",
  "Etapa 05": "Stage 05",
  "Etapa 06": "Stage 06",
  "ESTRATEGIA / IDEAS · Destacado": "STRATEGY / IDEAS · Featured",
  "Leer": "Read",
  "Correo": "Email",
  "Marca: Elemente. Correo de atención:": "Brand: Elemente. Support email:",
  "Pendiente: razón social, RUC, domicilio del responsable y contacto para ejercicio de derechos.": "Pending: legal name, RUC (tax ID), data controller's address and contact for exercising your rights.",
  "Para consultar, rectificar o eliminar tus datos, escribe a": "To access, correct or delete your data, email",
  "La versión definitiva detallará los mecanismos y plazos aplicables.": "The final version will detail the applicable procedures and timeframes.",
  "Solución 01 / 07": "Solution 01 / 07",
  "Cotiza este proyecto": "Get a quote for this project",
  "Prefiero conversarlo": "I'd rather talk it through",
  "Para qué sirve": "What it's for",
  "Pensado para": "Built to",
  "vender y crecer.": "sell and grow.",
  "Qué incluye": "What's included",
  "Funciones y": "Features and",
  "alcance.": "scope.",
  "12 funciones que combinamos según tu proyecto.": "12 features we combine to fit your project.",
  "Entregables": "Deliverables",
  "Lo que": "What",
  "recibes.": "you get.",
  "El alcance exacto, los tiempos y la inversión se detallan en tu cotización.": "The exact scope, timeline and investment are detailed in your quote.",
  "Cómo lo hacemos": "How we do it",
  "De la idea": "From idea",
  "al lanzamiento.": "to launch.",
  "Ver el proceso completo": "See the full process",
  "Resultado": "Result",
  "Más confianza, más contactos": "More trust, more leads",
  "Un sitio claro, rápido y bien posicionado convierte a quien te busca en Google en una conversación comercial.": "A clear, fast, well-ranked site turns people who find you on Google into sales conversations.",
  "Ver portafolio": "View portfolio",
  "nos preguntan.": "people ask us.",
  "Soluciones relacionadas": "Related solutions",
  "Siguiente · 02": "Next · 02",
  "Exploración visual de Sitios web": "Visual exploration of websites",
  "Más servicios": "More services",
  "Siguiente": "Next",
  "Solución 02 / 07": "Solution 02 / 07",
  "Tu tienda vendiendo mientras duermes": "Your store, selling while you sleep",
  "Una tienda bien diseñada reduce el abandono del carrito y convierte más visitas en ventas.": "A well-designed store reduces cart abandonment and turns more visits into sales.",
  "Siguiente · 03": "Next · 03",
  "Exploración visual de Tiendas en línea": "Visual exploration of online stores",
  "Solución 03 / 07": "Solution 03 / 07",
  "8 funciones que combinamos según tu proyecto.": "8 features we combine to fit your project.",
  "Menos PDFs, más pedidos": "Fewer PDFs, more orders",
  "Tus clientes siempre ven la versión correcta y te envían pedidos listos para despachar.": "Your customers always see the right version and send you orders ready to ship.",
  "Siguiente · 04": "Next · 04",
  "Exploración visual de Catálogos digitales": "Visual exploration of digital catalogs",
  "Solución 04 / 07": "Solution 04 / 07",
  "Más resultados por cada anuncio": "More results from every ad",
  "Una página enfocada convierte mejor que enviar tráfico a una página genérica.": "A focused page converts better than sending traffic to a generic one.",
  "Siguiente · 05": "Next · 05",
  "Exploración visual de Landing pages": "Visual exploration of landing pages",
  "Solución 05 / 07": "Solution 05 / 07",
  "Ninguna oportunidad se pierde": "No opportunity slips through",
  "Con un seguimiento ordenado, tu equipo cierra más ventas en menos tiempo.": "With organized follow-up, your team closes more deals in less time.",
  "Siguiente · 06": "Next · 06",
  "Exploración visual de CRM": "Visual exploration of CRM",
  "Solución 06 / 07": "Solution 06 / 07",
  "Tu operación bajo control": "Your operations, under control",
  "Menos errores, menos tiempo digitando y más claridad para decidir.": "Fewer errors, less time on data entry and more clarity to make decisions.",
  "Siguiente · 07": "Next · 07",
  "Exploración visual de ERP": "Visual exploration of ERP",
  "Solución 07 / 07": "Solution 07 / 07",
  "De la idea al producto": "From idea to product",
  "Validamos rápido y construimos lo que tus usuarios realmente necesitan.": "We validate fast and build what your users actually need.",
  "Siguiente · 01": "Next · 01",
  "Exploración visual de Web apps": "Visual exploration of web apps",
  "Exploración conceptual / 01": "Concept exploration / 01",
  "Siguiente exploración · 02": "Next exploration · 02",
  "Más exploraciones": "More explorations",
  "Exploración conceptual / 02": "Concept exploration / 02",
  "Siguiente exploración · 03": "Next exploration · 03",
  "Exploración conceptual / 03": "Concept exploration / 03",
  "Siguiente exploración · 04": "Next exploration · 04",
  "Exploración conceptual / 04": "Concept exploration / 04",
  "Siguiente exploración · 05": "Next exploration · 05",
  "Exploración conceptual / 05": "Concept exploration / 05",
  "Siguiente exploración · 01": "Next exploration · 01",
  "Universos": "Universes",
  "Correo (no se publica)": "Email (won't be published)",
  "Comentario *": "Comment *",
  "Más artículos": "More articles",
  "Branding · Diseño gráfico": "Branding · Graphic design",
  "Branding, Diseño gráfico": "Branding, Graphic design",
  "Siguiente proyecto · 02": "Next project · 02",
  "Más proyectos": "More projects",
  "Siguiente proyecto · 03": "Next project · 03",
  "Antes": "Before",
  "Después": "After",
  "Comparar antes y después": "Compare before and after",
  "Web y apps · UX/UI": "Web and apps · UX/UI",
  "Web y apps, UX/UI": "Web and apps, UX/UI",
  "Siguiente proyecto · 01": "Next project · 01",
  "Visualización conceptual": "Concept visualization",
  "Micrositio": "Microsite",
  "Exploración visual de": "Visual exploration of",
  "exploración": "exploration",
  "exploraciones": "explorations",
  "Revisa los campos obligatorios marcados con *.": "Check the required fields marked with *.",
  "Abrimos WhatsApp con tu mensaje listo para enviar.": "We're opening WhatsApp with your message ready to send.",
  "Enviando…": "Sending…",
  "Gracias. Recibimos tu mensaje.": "Thank you. We got your message.",
  "Abrimos tu aplicación de correo con el mensaje listo. Si no se abre, escríbenos a": "We're opening your email app with the message ready. If it doesn't open, email us at",
  "No pudimos enviar tu comentario. Intenta de nuevo.": "We couldn't send your comment. Please try again.",
  "Gracias. Tu comentario se publicará después de la revisión.": "Thank you. Your comment will be published after review.",
  "Gracias por comentar.": "Thanks for commenting.",
  "Objeto 3D: arrástralo o usa las flechas para girarlo": "3D object: drag it or use the arrow keys to rotate it",
  "Aún no hay publicaciones con estos filtros. El radar se actualiza cada hora.": "No posts match these filters yet. The radar updates every hour.",
  "resultados": "results",
  "No se pudo cargar el radar. Inténtalo de nuevo.": "Couldn't load the radar. Please try again.",
  "Pausar presentación": "Pause slideshow",
  "Reanudar presentación": "Resume slideshow",
  "Mensualidad": "Monthly fee",
  "incluye": "includes",
  "/mes": "/mo",
  "IVA": "VAT",
  "Completa las preguntas marcadas.": "Answer the highlighted questions.",
  "Subtotal de componentes": "Components subtotal",
  "Ajustes por diseño, complejidad y plazo": "Adjustments for design, complexity and timeline",
  "Se aplica la inversión mínima": "Minimum investment applies",
  "Inversión": "Investment",
  "sin impuestos": "before tax",
  "incluido": "included",
  "Hola, hice la cotización": "Hi, I got a quote",
  "en su sitio": "on your website",
  "Me gustaría conversar sobre mi proyecto.": "I'd like to talk about my project.",
  "Cotización": "Quote",
  "¡Listo!": "Done!",
  "Inversión estimada": "Estimated investment",
  "Rango de inversión estimado": "Estimated investment range",
  "válida": "valid for",
  "días": "days",
  "Concepto": "Item",
  "Tu elección": "Your choice",
  "Valor": "Amount",
  "Descargar PDF": "Download PDF",
  "Nueva cotización": "New quote",
  "Hola, envié la solicitud de cotización": "Hi, I sent a quote request",
  "¡Gracias!": "Thank you!",
  "Lo que nos pediste": "What you asked us for",
  "Próximos pasos": "Next steps",
  "Escribe tu nombre.": "Enter your name.",
  "Escribe un correo válido.": "Enter a valid email.",
  "Debes aceptar la política de privacidad.": "You must accept the privacy policy.",
  "No se pudo enviar. Inténtalo de nuevo.": "Couldn't send. Please try again.",
  "El cotizador no está disponible en este momento.": "The quote tool isn't available right now.",
  "Faltan respuestas en el cotizador. Revisa los pasos marcados.": "Some answers are missing in the quote tool. Check the highlighted steps.",
  "Has enviado varias cotizaciones seguidas. Espera un momento o escríbenos por WhatsApp.": "You've sent several quotes in a row. Please wait a moment or message us on WhatsApp.",
  "Los comentarios no están disponibles en este artículo.": "Comments aren't available on this article.",
  "Escribe tu nombre y un comentario.": "Enter your name and a comment.",
  "El correo no es válido.": "The email isn't valid.",
  "Total": "Total",
};
/* Textos que usan los scripts del navegador (app.js y el cotizador): se envían a la página en inglés */
export const UI_JS = ["exploración", "exploraciones", "Revisa los campos obligatorios marcados con *.", "Abrimos WhatsApp con tu mensaje listo para enviar.", "Enviando…", "Gracias. Recibimos tu mensaje.", "Abrimos tu aplicación de correo con el mensaje listo. Si no se abre, escríbenos a", "No pudimos enviar tu comentario. Intenta de nuevo.", "Gracias. Tu comentario se publicará después de la revisión.", "Gracias por comentar.", "Objeto 3D: arrástralo o usa las flechas para girarlo", "Aún no hay publicaciones con estos filtros. El radar se actualiza cada hora.", "resultados", "No se pudo cargar el radar. Inténtalo de nuevo.", "Pausar presentación", "Reanudar presentación", "Mensualidad", "incluye", "/mes", "IVA", "Completa las preguntas marcadas.", "Subtotal de componentes", "Ajustes por diseño, complejidad y plazo", "Se aplica la inversión mínima", "Inversión", "sin impuestos", "incluido", "Total", "Hola, hice la cotización", "en su sitio", "Me gustaría conversar sobre mi proyecto.", "Cotización", "¡Listo!", "Inversión estimada", "Rango de inversión estimado", "válida", "días", "Concepto", "Tu elección", "Valor", "Descargar PDF", "Nueva cotización", "Hola, envié la solicitud de cotización", "¡Gracias!", "Lo que nos pediste", "Próximos pasos", "Escribe tu nombre.", "Escribe un correo válido.", "Debes aceptar la política de privacidad.", "No se pudo enviar. Inténtalo de nuevo.", "El cotizador no está disponible en este momento.", "Faltan respuestas en el cotizador. Revisa los pasos marcados.", "Has enviado varias cotizaciones seguidas. Espera un momento o escríbenos por WhatsApp.", "Los comentarios no están disponibles en este artículo.", "Escribe tu nombre y un comentario.", "El correo no es válido."];
