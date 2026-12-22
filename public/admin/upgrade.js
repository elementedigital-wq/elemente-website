/* Elemente — migraciones del contenido guardado en el CMS.
   Añade a un contenido existente las novedades de cada versión sin pisar lo que
   ya se editó. Idempotente: usa meta.rev. */

const OLD_PRIVACY_6 = 'Este sitio no utiliza cookies de analítica ni publicidad.';

export function upgradeContent(content, defaults) {
  if (!content || typeof content !== 'object') return content;
  const c = content;
  c.meta = c.meta || {};
  const rev = Number(c.meta.rev || 2);
  if (rev < 3) {
    /* rev 3: portafolio de proyectos, barra de cookies y consentimiento */
    if (!Array.isArray(c.projects)) c.projects = JSON.parse(JSON.stringify(defaults.projects || []));
    c.pages = c.pages || {};
    if (!c.pages.portafolio) c.pages.portafolio = JSON.parse(JSON.stringify(defaults.pages.portafolio));
    if (!c.pages.project) c.pages.project = JSON.parse(JSON.stringify(defaults.pages.project));
    c.settings = c.settings || {};
    if (!c.settings.cookies) c.settings.cookies = JSON.parse(JSON.stringify(defaults.settings.cookies));
    const nav = (c.settings.nav = c.settings.nav || []);
    if (!nav.some((n) => n.href === 'portafolio.html')) {
      const i = nav.findIndex((n) => n.href === 'universo-creativo.html');
      nav.splice(i >= 0 ? i + 1 : nav.length, 0, { label: 'Portafolio', href: 'portafolio.html', image: 'packaging', inHeader: true });
    }
    const secs = ((c.home = c.home || {}).sections = c.home.sections || []);
    if (!secs.some((s) => s.type === 'projects')) {
      const def = (defaults.home.sections || []).find((s) => s.type === 'projects');
      const i = secs.findIndex((s) => s.type === 'explorations');
      if (def) secs.splice(i >= 0 ? i + 1 : Math.max(0, secs.length - 1), 0, JSON.parse(JSON.stringify(def)));
    }
    const block = ((c.pages.privacidad || {}).blocks || []).find((b) => String(b.title || '').startsWith('6.'));
    const newBlock = ((defaults.pages.privacidad || {}).blocks || []).find((b) => String(b.title || '').startsWith('6.'));
    if (block && newBlock && String(block.text || '').startsWith(OLD_PRIVACY_6)) Object.assign(block, newBlock);
    c.meta.rev = 3;
  }
  if (Number(c.meta.rev) < 4) {
    /* rev 4: radar de noticias */
    if (!c.news) c.news = JSON.parse(JSON.stringify(defaults.news));
    c.pages = c.pages || {};
    if (!c.pages.noticias) c.pages.noticias = JSON.parse(JSON.stringify(defaults.pages.noticias));
    const nav = ((c.settings = c.settings || {}).nav = c.settings.nav || []);
    if (!nav.some((n) => n.href === 'noticias.html')) {
      const i = nav.findIndex((n) => n.href === 'insights.html');
      nav.splice(i >= 0 ? i + 1 : nav.length, 0, { label: 'Noticias', href: 'noticias.html', image: 'ideas', inHeader: true });
    }
    c.meta.rev = 4;
  }
  if (Number(c.meta.rev) < 5) {
    /* rev 5: radar ampliado (más fuentes, comunidades, opiniones y videos reproducibles) */
    const D = defaults.news || {};
    const N = (c.news = c.news || JSON.parse(JSON.stringify(D)));
    N.categories = N.categories || [];
    for (const dc of D.categories || []) {
      const cur = N.categories.find((x) => x.key === dc.key);
      if (!cur) N.categories.push(JSON.parse(JSON.stringify(dc)));
      else cur.keywords = [...new Set([...(cur.keywords || []), ...(dc.keywords || [])])];
    }
    N.sources = N.sources || [];
    const ids = new Set(N.sources.map((x) => x.id));
    const urls = new Set(N.sources.map((x) => x.url));
    for (const ds of D.sources || []) if (!ids.has(ds.id) && !urls.has(ds.url)) N.sources.push(JSON.parse(JSON.stringify(ds)));
    N.exclude = [...new Set([...(N.exclude || []), ...(D.exclude || [])])];
    if (!N.intervalMin) N.intervalMin = D.intervalMin || 20;
    if (!N.batchSize || N.batchSize <= 4) N.batchSize = D.batchSize || 15;
    const P = (c.pages = c.pages || {}).noticias = c.pages.noticias || {};
    const DP = (defaults.pages || {}).noticias || {};
    const OLD = { kicker: 'Radar creativo · se actualiza cada hora', lead: 'Noticias, lanzamientos, tutoriales y cursos gratuitos curados automáticamente de sitios, blogs y canales de expertos en español e inglés.', emptyText: 'Aún no hay publicaciones con estos filtros. El radar se actualiza cada hora.' };
    for (const [k, v] of Object.entries(DP)) if (P[k] === undefined || P[k] === OLD[k]) P[k] = v;
    const ck = (c.settings || {}).cookies;
    if (ck) {
      if (ck.text) ck.text = ck.text.replace('videos de YouTube o Vimeo', 'videos de YouTube, TikTok, Instagram o Vimeo');
      if (ck.mediaText) ck.mediaText = ck.mediaText.replace('de YouTube o Vimeo', 'de YouTube, TikTok, Instagram o Vimeo');
    }
    c.meta.rev = 5;
  }
  if (Number(c.meta.rev) < 6) {
    /* rev 6: temas de tendencia, fuentes pedidas (IA y diseño), más fuentes en español y comunidades de expertos */
    const D = defaults.news || {};
    const N = (c.news = c.news || JSON.parse(JSON.stringify(D)));
    if (!Array.isArray(N.trends) || !N.trends.length) N.trends = JSON.parse(JSON.stringify(D.trends || []));
    N.sources = N.sources || [];
    const ids = new Set(N.sources.map((x) => x.id));
    const urls = new Set(N.sources.map((x) => String(x.url || '').replace(/\/$/, '')));
    for (const ds of D.sources || []) if (!ids.has(ds.id) && !urls.has(String(ds.url).replace(/\/$/, ''))) N.sources.push(JSON.parse(JSON.stringify(ds)));
    const P = (c.pages = c.pages || {}).noticias = c.pages.noticias || {};
    const DP = (defaults.pages || {}).noticias || {};
    if (P.trendsLabel === undefined) P.trendsLabel = DP.trendsLabel || 'Tendencias';
    if (DP.lead && /más de \d+ sitios/.test(P.lead || '')) P.lead = DP.lead;
    c.meta.rev = 6;
  }
  if (Number(c.meta.rev) < 7) {
    /* rev 7: interruptor de Noticias, desactivado por defecto (sin botón en el menú, sin recolección ni correo) */
    c.news = c.news || JSON.parse(JSON.stringify(defaults.news || {}));
    c.news.enabled = false;
    c.meta.rev = 7;
  }
  if (Number(c.meta.rev) < 8) {
    /* rev 8: cotizador de sitios web (página, botón en el menú y precios editables) */
    if (!c.quote) c.quote = JSON.parse(JSON.stringify(defaults.quote || {}));
    c.pages = c.pages || {};
    if (!c.pages.cotizador) c.pages.cotizador = JSON.parse(JSON.stringify((defaults.pages || {}).cotizador || {}));
    const nav = ((c.settings = c.settings || {}).nav = c.settings.nav || []);
    if (!nav.some((n) => n.href === 'cotizador.html')) {
      const i = nav.findIndex((n) => n.href === 'contacto.html');
      nav.splice(i >= 0 ? i : nav.length, 0, { label: 'Cotizador', href: 'cotizador.html', image: 'vision', inHeader: true });
    }
    c.meta.rev = 8;
  }
  if (Number(c.meta.rev) < 9) {
    /* rev 9: nuevo enfoque comercial en soluciones web (sitios, tiendas, catálogos, landings, CRM, ERP y web apps).
       Antes de aplicarlo, el Durable Object guarda una copia del sitio anterior en «Copias y revisiones». */
    const copy = (v) => JSON.parse(JSON.stringify(v));
    for (const k of ['services', 'divisions', 'methodology', 'differentiators', 'home', 'quote']) if (defaults[k]) c[k] = copy(defaults[k]);
    const S = (c.settings = c.settings || {});
    const D = defaults.settings || {};
    S.description = D.description;
    S.seo = { ...(S.seo || {}), titleSuffix: (D.seo || {}).titleSuffix };
    for (const k of ['header', 'menu', 'footer', 'cta']) S[k] = { ...(S[k] || {}), ...copy(D[k] || {}) };
    S.contactForm = { ...(S.contactForm || {}), title: (D.contactForm || {}).title, orientationLabel: (D.contactForm || {}).orientationLabel };
    /* menú: conserva los enlaces propios que no existían en la versión anterior */
    const known = new Set(['nosotros.html', 'servicios.html', 'universo-creativo.html', 'portafolio.html', 'metodologia.html', 'insights.html', 'noticias.html', 'cotizador.html', 'contacto.html']);
    const custom = (S.nav || []).filter((n) => n && n.href && !known.has(n.href));
    S.nav = [...copy(D.nav || []), ...custom];
    c.pages = c.pages || {};
    for (const k of ['servicios', 'service', 'nosotros', 'metodologia', 'contacto', 'cotizador']) c.pages[k] = { ...(c.pages[k] || {}), ...copy((defaults.pages || {})[k] || {}) };
    c.meta.rev = 9;
  }
  if (Number(c.meta.rev) < 10) {
    /* rev 10: portada de ventas con el estilo «Mosaico» (elegido por el propietario) */
    ((c.home || {}).sections || []).forEach((sec) => { if (sec && sec.type === 'webhero') sec.variant = 'mosaic'; });
    c.meta.rev = 10;
  }
  if (Number(c.meta.rev) < 11) {
    /* rev 11: tipografía tecnológica, cursor ojo, partículas, Sky Box 3D y mapa de calor */
    const T = (c.theme = c.theme || {});
    const DT = defaults.theme || {};
    T.fonts = { ...(T.fonts || {}), ...JSON.parse(JSON.stringify(DT.fonts || {})) };
    T.headingTracking = DT.headingTracking;
    T.effects = { ...(T.effects || {}), eyeCursor: true, particles: true };
    const secs = ((c.home = c.home || {}).sections = (c.home.sections || []));
    const def = (type) => JSON.parse(JSON.stringify(((defaults.home || {}).sections || []).find((x) => x.type === type) || null));
    const after = (type, sec) => { if (!sec || secs.some((x) => x.type === sec.type)) return; const i = secs.findIndex((x) => x.type === type); secs.splice(i >= 0 ? i + 1 : secs.length, 0, sec); };
    after('solutions', def('skybox'));
    after('manifesto', def('heatmap'));
    c.meta.rev = 11;
  }
  if (Number(c.meta.rev) < 12) {
    /* rev 12: estilo «Creative Lab» — interfaz oscura modular, Monument Extended, glitch y HUD */
    const T = (c.theme = c.theme || {});
    const DT = JSON.parse(JSON.stringify(defaults.theme || {}));
    T.style = 'lab';
    T.colors = { ...(T.colors || {}), bgDark: (DT.colors || {}).bgDark || '#03070c', bgDark2: (DT.colors || {}).bgDark2 || '#0a1622' };
    T.fonts = { ...(T.fonts || {}), ...(DT.fonts || {}) };
    T.headingWeight = DT.headingWeight;
    T.headingTracking = DT.headingTracking;
    T.buttons = { ...(T.buttons || {}), style: 'square', uppercase: true };
    T.effects = { ...(T.effects || {}), glitch: true, hud: true, crt: true };
    const dh = ((defaults.home || {}).sections || []).find((x) => x.type === 'webhero') || {};
    ((c.home || {}).sections || []).forEach((sec) => {
      if (sec && sec.type === 'webhero') {
        if (!Array.isArray(sec.notes)) sec.notes = JSON.parse(JSON.stringify(dh.notes || []));
        if (!sec.windowLabel) sec.windowLabel = dh.windowLabel || '';
      }
    });
    c.meta.rev = 12;
  }
  if (Number(c.meta.rev) < 13) {
    /* rev 13: video en bucle «núcleo cibernético» de fondo en la portada y SEO avanzado (frase clave, análisis, redirecciones) */
    const dh = ((defaults.home || {}).sections || []).find((x) => x.type === 'webhero') || {};
    ((c.home || {}).sections || []).forEach((sec) => {
      if (sec && sec.type === 'webhero' && !sec.bgType) {
        for (const k of ['bgType', 'bgVideo', 'bgPoster', 'bgImage', 'bgOverlay', 'bgPosition', 'bgSpeed', 'bgMobile']) if (dh[k] !== undefined) sec[k] = dh[k];
      }
    });
    const S = (c.settings = c.settings || {});
    const DS = ((defaults.settings || {}).seo) || {};
    S.seo = { ...DS, ...(S.seo || {}) };
    for (const k of ['separator', 'orgType', 'country']) if (!S.seo[k]) S.seo[k] = DS[k];
    if (S.seo.sitemap === undefined) S.seo.sitemap = true;
    if (!c.seo || typeof c.seo !== 'object') c.seo = { pages: {}, redirects: [] };
    if (!c.seo.pages) c.seo.pages = {};
    if (!Array.isArray(c.seo.redirects)) c.seo.redirects = [];
    c.meta.rev = 13;
  }
  if (Number(c.meta.rev) < 14) {
    /* rev 14: sitio bilingüe (español + inglés en /en/) con diccionario de traducciones editable */
    const DI = defaults.i18n || {};
    const I = (c.i18n = c.i18n && typeof c.i18n === 'object' ? c.i18n : {});
    if (I.enabled === undefined) I.enabled = DI.enabled !== false;
    if (I.switcher === undefined) I.switcher = DI.switcher !== false;
    I.en = I.en && typeof I.en === 'object' ? I.en : {};
    /* Solo añade traducciones que faltan: nunca pisa las que ya se corrigieron a mano */
    for (const [k, v] of Object.entries(DI.en || {})) if (!(k in I.en)) I.en[k] = v;
    I.manual = I.manual && typeof I.manual === 'object' ? I.manual : {};
    c.meta.rev = 14;
  }
  if (Number(c.meta.rev) < 15) {
    /* rev 15: SEO de todas las páginas (frase clave, títulos, descripciones), textos ampliados con enlaces
       y entradas optimizadas. Solo cambia lo que sigue igual al texto original: respeta lo editado a mano. */
    const D = defaults || {};
    replaceUnedited(c, D, SEO15_SET);
    for (const path of SEO15_MORE) {
      const t = getAt(c, path);
      const d = getAt(D, path);
      if (t.ok && t.value && d.ok && d.value && !(Array.isArray(t.value.more) && t.value.more.length) && Array.isArray(d.value.more)) t.value.more = JSON.parse(JSON.stringify(d.value.more));
    }
    const secs = ((c.home = c.home || {}).sections = c.home.sections || []);
    const homeText = ((D.home || {}).sections || []).find((x) => x && x.id === 'desarrollo-web');
    if (homeText && !secs.some((x) => x && x.id === 'desarrollo-web')) {
      const k = secs.findIndex((x) => x && x.type === 'faq');
      secs.splice(k >= 0 ? k : secs.length, 0, JSON.parse(JSON.stringify(homeText)));
    }
    c.seo = c.seo && typeof c.seo === 'object' ? c.seo : {};
    const pages = (c.seo.pages = c.seo.pages && typeof c.seo.pages === 'object' ? c.seo.pages : {});
    for (const [route, meta] of Object.entries(((D.seo || {}).pages) || {})) {
      const cur = pages[route];
      if (!cur || !String(cur.focus || '').trim()) pages[route] = { ...JSON.parse(JSON.stringify(meta)), ...(cur || {}), focus: meta.focus, related: (cur && cur.related && cur.related.length ? cur.related : meta.related) || [] };
    }
    const I = (c.i18n = c.i18n && typeof c.i18n === 'object' ? c.i18n : {});
    I.en = I.en && typeof I.en === 'object' ? I.en : {};
    for (const [k, v] of Object.entries(((D.i18n || {}).en) || {})) if (!(k in I.en)) I.en[k] = v;
    c.meta.rev = 15;
  }
  if (Number(c.meta.rev) < 16) {
    /* rev 16: Elemente no vende hosting, dominio, SSL ni copias de seguridad: solo los recomienda.
       Textos y cotizador ajustados (el plan mensual pasa a ser de soporte, sin hosting). */
    const D = defaults || {};
    replaceUnedited(c, D, REV16_SET);
    const I = (c.i18n = c.i18n && typeof c.i18n === 'object' ? c.i18n : {});
    I.en = I.en && typeof I.en === 'object' ? I.en : {};
    for (const [k, v] of Object.entries(((D.i18n || {}).en) || {})) if (!(k in I.en)) I.en[k] = v;
    c.meta.rev = 16;
  }
  if (Number(c.meta.rev) < 17) {
    /* rev 17: conexión con Google Analytics 4 (desactivada hasta que se pegue el ID de medición) */
    const D = defaults || {};
    const S = (c.settings = c.settings || {});
    if (!S.analytics || typeof S.analytics !== 'object') S.analytics = JSON.parse(JSON.stringify(((D.settings || {}).analytics) || { enabled: false, gaId: '', events: true }));
    const K = S.cookies && typeof S.cookies === 'object' ? S.cookies : null;
    const dk = (D.settings || {}).cookies || {};
    if (K && !K.analyticsTextGa && dk.analyticsTextGa) K.analyticsTextGa = dk.analyticsTextGa;
    const I = (c.i18n = c.i18n && typeof c.i18n === 'object' ? c.i18n : {});
    I.en = I.en && typeof I.en === 'object' ? I.en : {};
    for (const [k, v] of Object.entries(((D.i18n || {}).en) || {})) if (!(k in I.en)) I.en[k] = v;
    c.meta.rev = 17;
  }
  if (Number(c.meta.rev) < 18) {
    /* rev 18: fotografías de las tarjetas de soluciones, de los pasos del proceso y de los pasos de
       los micrositios. Solo se añaden donde no hay imagen (no pisa lo que ya se eligió en el CMS). */
    const D = defaults || {};
    const bySlug = (list) => new Map((list || []).filter((o) => o && o.slug).map((o) => [o.slug, o]));
    const dSvc = bySlug(D.services);
    for (const s of Array.isArray(c.services) ? c.services : []) {
      const d = s && dSvc.get(s.slug);
      if (d && d.photo && !s.photo) s.photo = d.photo;
    }
    const dMet = D.methodology || [];
    (Array.isArray(c.methodology) ? c.methodology : []).forEach((m, k) => {
      const d = dMet.find((x) => x.title === (m || {}).title) || dMet[k];
      if (m && d && d.image && !m.image) m.image = d.image;
    });
    const dMic = bySlug(D.microsites);
    for (const m of Array.isArray(c.microsites) ? c.microsites : []) {
      const d = m && dMic.get(m.slug);
      if (!d || !Array.isArray(m.steps)) continue;
      m.steps.forEach((st, k) => {
        const ds = (d.steps || []).find((x) => x.title === (st || {}).title) || (d.steps || [])[k];
        if (st && ds && ds.image && !st.image) st.image = ds.image;
      });
    }
    c.meta.rev = 18;
  }
  if (Number(c.meta.rev) < 19) {
    /* rev 19: escudo anti-spam (ajustes por defecto; no pisa lo ya configurado) */
    c.settings = c.settings || {};
    const dA = ((defaults || {}).settings || {}).antispam || {};
    const A = (c.settings.antispam = c.settings.antispam && typeof c.settings.antispam === 'object' ? c.settings.antispam : {});
    for (const [k, v] of Object.entries(dA)) if (!(k in A)) A[k] = v;
    c.meta.rev = 19;
  }
  if (Number(c.meta.rev) < 20) {
    /* rev 20: tarjetas de soluciones con imágenes listas (sin interfaz animada ni chip encima).
       Solo se cambia la foto si sigue siendo la original; si ya elegiste otra en el CMS, se respeta. */
    for (const s of Array.isArray(c.services) ? c.services : []) {
      if (!s || typeof s !== 'object') continue;
      if (typeof s.photo === 'string' && /^svc-(sitios-web|tiendas|catalogos|landing|crm|erp|webapps)$/.test(s.photo)) s.photo = `sol-${s.photo.slice(4)}`;
      if (s.photoPlain === undefined) s.photoPlain = true;
      const d = ((defaults || {}).services || []).find((x) => x && x.slug === s.slug);
      if (d && d.photoAlt && !s.photoAlt && s.photo === d.photo) s.photoAlt = d.photoAlt;
    }
    const I = (c.i18n = c.i18n && typeof c.i18n === 'object' ? c.i18n : {});
    I.en = I.en && typeof I.en === 'object' ? I.en : {};
    for (const s of ((defaults || {}).services || [])) { const t = s && s.photoAlt && (((defaults.i18n || {}).en) || {})[s.photoAlt]; if (t && !(s.photoAlt in I.en)) I.en[s.photoAlt] = t; }
    c.meta.rev = 20;
  }
  return c;
}

/* Reemplaza cada texto por el nuevo de los valores por defecto solo si sigue igual al original
   (old === null: solo si el campo está vacío o no existe) */
function replaceUnedited(c, D, list) {
  for (const [path, old] of list) {
    const cur = getAt(c, path);
    const next = getAt(D, path);
    const same = old === null ? !cur.ok || cur.value === undefined || cur.value === '' : cur.ok && cur.value === old;
    if (same && next.ok && typeof next.value === 'string' && walkPath(c, path)) setAt(c, path, next.value);
  }
}

/* Rutas tipo «services[slug=crm].lead», «home.sections[id=inicio].text» o «a.b[2]» */
function walkPath(o, path) {
  const toks = String(path).split('.');
  let cur = o;
  for (let n = 0; n < toks.length; n++) {
    const m = toks[n].match(/^(\w+)(?:\[(.+?)\])?$/);
    if (!m || !cur || typeof cur !== 'object') return null;
    const last = n === toks.length - 1;
    if (last && m[2] === undefined) return { parent: cur, key: m[1] };
    cur = cur[m[1]];
    if (m[2] !== undefined) {
      if (!Array.isArray(cur)) return null;
      const eq = m[2].indexOf('=');
      const idx = eq > 0 ? cur.findIndex((it) => it && String(it[m[2].slice(0, eq)]) === m[2].slice(eq + 1)) : Number(m[2]);
      if (idx < 0 || idx >= cur.length) return null;
      if (last) return { parent: cur, key: idx };
      cur = cur[idx];
    }
  }
  return { parent: { v: cur }, key: 'v' };
}
function getAt(o, path) {
  const w = walkPath(o, path);
  return w && w.parent && w.key in w.parent ? { ok: true, value: w.parent[w.key] } : { ok: false };
}
function setAt(o, path, value) {
  const w = walkPath(o, path);
  if (w && w.parent) w.parent[w.key] = value;
}

/* rev 15: textos originales (antes del SEO) que se reemplazan solo si no se editaron */
const SEO15_SET = [
  ["home.sections[id=inicio].text", "Diseñamos y desarrollamos soluciones web a la medida de tu negocio: rápidas, fáciles de administrar y pensadas para convertir visitas en clientes."],
  ["home.sections[id=soluciones].text", "Siete soluciones para vender más, atender mejor y ordenar tu negocio. Cotiza la tuya en 2 minutos o pregúntanos cuál te conviene."],
  ["home.sections[id=universo-3d].text", "Diseño, código y datos trabajando juntos: sitios, tiendas y sistemas conectados en un mismo universo digital que vende por ti."],
  ["home.sections[id=enfoque].text", "No hacemos sitios para que se vean bonitos y se olviden. Diseñamos cada página, tienda o sistema para atraer clientes, facilitar la compra y ahorrarte horas de trabajo. Y tú mantienes el control: editas tus contenidos, ves tus resultados y creces con nosotros."],
  ["home.sections[id=datos].text", "Usamos mapas de calor, grabaciones de sesión y analítica para saber qué leen, dónde hacen clic y qué los detiene. Así cada mensaje y cada botón quedan en el lugar correcto."],
  ["home.sections[id=preguntas].items[0].a", "Depende del alcance. En nuestro cotizador eliges lo que necesitas y en 2 minutos recibes la cotización detallada en tu correo. Si prefieres, escríbenos por WhatsApp y te orientamos."],
  ["home.sections[id=preguntas].items[4].a", "Trabajamos por etapas: un anticipo para iniciar y el saldo contra entrega. En proyectos grandes dividimos los pagos por módulos."],
  ["home.sections[id=preguntas].items[3].a", "Te ayudamos a contratarlos o usamos los que ya tienes. Nuestros planes de mantenimiento incluyen hosting, SSL, copias de seguridad y actualizaciones."],
  ["pages.servicios.lead", "Desde tu primera página hasta el sistema que ordena toda tu empresa: diseñamos, desarrollamos y te acompañamos."],
  ["services[slug=sitios-web].lead", "Diseñamos sitios web rápidos, modernos y fáciles de administrar que presentan tu empresa con claridad y generan solicitudes de clientes."],
  ["services[slug=crm].lead", "Desarrollamos un CRM adaptado a tu forma de vender: embudo de ventas, cotizaciones, seguimiento y reportes, sin pagar por funciones que no usas."],
  ["pages.cotizador.lead", "Elige lo que necesitas, responde unas preguntas rápidas y te enviamos la cotización detallada directo a tu correo."],
  ["pages.cotizador.contactLead", "Revisaremos tus respuestas y te llegará al correo el detalle de la inversión, los tiempos y los próximos pasos."],
  ["pages.contacto.lead", "Escríbenos y te orientamos sin costo. Si ya sabes lo que necesitas, cotiza en línea en 2 minutos."],
  ["pages.metodologia.lead", "Un proceso claro de seis etapas, con avances semanales y precio cerrado por etapas."],
  ["pages.nosotros.lead", "Somos un estudio ecuatoriano que diseña y desarrolla sitios web, tiendas en línea, catálogos digitales, landing pages, CRM, ERP y web apps para empresas que quieren crecer."],
  ["pages.privacidad.lead", "Información preliminar sobre el tratamiento de datos para solicitudes de contacto."],
  ["pages.universo.lead", "Exploraciones creativas originales para visualizar posibles soluciones en identidad, packaging, retail, web y espacios de marca."],
  ["pages.portafolio.lead", "Casos de identidad, packaging, retail, digital y espacios de marca: del desafío a la solución."],
  ["explorations[slug=sistema-de-identidad].desc", "Exploración de arquitectura gráfica, aplicaciones editoriales y lenguaje de marca consistente."],
  ["explorations[slug=packaging-en-contexto].desc", "Investigación visual de envases, jerarquía en anaquel y estructuras listas para evaluar técnicamente."],
  ["explorations[slug=retail-que-conecta].desc", "Propuesta conceptual de exhibición y organización visual de productos dentro de espacios comerciales."],
  ["explorations[slug=experiencia-digital].desc", "Exploración de una interfaz web con narrativa editorial, navegación accesible y foco en conversión."],
  ["explorations[slug=espacios-de-marca].desc", "Conceptualización de una experiencia visual de exhibición con identidad y aplicaciones espaciales."],
  ["microsites[slug=packaging-studio].desc", "Un recorrido por las capacidades de Elemente en diseño gráfico y estructural de empaques, preprensa y visualización 3D."],
  ["microsites[slug=packaging-studio].intro[0]", "Integramos diferenciación visual, comunicación comercial y criterios técnicos de producción para desarrollar empaques coherentes con el producto."],
  ["microsites[slug=packaging-studio].intro[1]", "Empaques pensados para destacar, informar y pasar del concepto a la producción."],
  ["microsites[slug=retail-lab].desc", "Shopper marketing, exhibidores, material POP y espacios comerciales diseñados para comunicar con intención."],
  ["microsites[slug=retail-lab].intro[0]", "Transformamos espacios comerciales en experiencias visuales que mejoran la presentación, visibilidad y comunicación de marcas y productos."],
  ["microsites[slug=retail-lab].intro[1]", "Soluciones visuales para convertir el punto de venta en un contacto de marca coherente y atractivo."],
  ["microsites[slug=brand-spaces].desc", "Diseño conceptual de stands, escenografías y experiencias visuales para entornos corporativos y de exhibición."],
  ["microsites[slug=brand-spaces].intro[0]", "Conceptualizamos y diseñamos entornos visuales para ferias, congresos, exposiciones y experiencias corporativas; sin gestión operativa del evento."],
  ["microsites[slug=brand-spaces].intro[1]", "Presencia de marca coherente en escenarios, soportes y espacios de exhibición."],
  ["pages.insights.lead", "Reflexiones sobre estrategia, diseño visual, empaques, tecnología y experiencias en el punto de venta."],
  ["articles[slug=estrategia-antes-de-estetica].intro", "Antes de elegir una tipografía o un color, conviene definir qué desafío empresarial debe resolver la comunicación."],
  ["articles[slug=packaging-entre-diseno-y-produccion].intro", "Un empaque no se resuelve solamente en pantalla. Debe comunicar en el anaquel y responder a las características de su fabricación."],
  ["articles[slug=shopper-marketing-visual].intro", "En un punto de venta, la comunicación visual convive con cientos de estímulos y necesita transmitir su mensaje con claridad."],
  ["articles[slug=del-prototipo-al-mvp].intro", "Un prototipo ayuda a evaluar recorridos y jerarquías. Un MVP permite probar una parte funcional del producto con usuarios. Son entregables distintos y deben responder a preguntas distintas."],
  ["articles[slug=ia-con-direccion-de-arte].intro", "Generar una imagen es solo una parte de la producción visual. Una marca necesita intención, consistencia, legibilidad y control sobre las aplicaciones finales."],
  ["articles[slug=visualizacion-3d-para-decidir].intro", "Un render puede ayudar a comparar materiales, acabados y jerarquías visuales antes de producir una pieza física. Su utilidad depende de las preguntas que se quieren resolver."],
  ["projects[slug=aurora-identidad].subtitle", "Sistema de identidad para una marca de bienestar"],
  ["projects[slug=aurora-identidad].blocks[0].caption", "Aplicaciones editoriales del sistema."],
  ["projects[slug=linea-botanica-packaging].summary", "Diseño estructural, sistema gráfico y visualización 3D de una línea de cuidado personal pensada para destacar en anaquel."],
  ["projects[slug=linea-botanica-packaging].blocks[2].caption", "Simulación en punto de venta."],
  ["projects[slug=portal-horizonte-digital].subtitle", "Experiencia web y producto digital"],
  ["projects[slug=portal-horizonte-digital].blocks[0].caption", "La pantalla se endereza al hacer scroll."],
  ["services[slug=sitios-web].imageAlt", null],
  ["services[slug=landing-pages].imageAlt", null],
  ["services[slug=crm].imageAlt", null],
  ["services[slug=erp].imageAlt", null],
  ["services[slug=web-apps].imageAlt", null],
  ["pages.servicios.imageAlt", "Interfaces digitales con luz turquesa"],
  ["pages.nosotros.imageAlt", "Universo Elemente: exploración visual"],
  ["pages.metodologia.imageAlt", "Plano y volumen: exploración visual del proceso"],
];
/* rev 15: objetos que reciben el texto ampliado (more) si aún no tienen uno */
const SEO15_MORE = ["pages.servicios", "services[slug=sitios-web]", "services[slug=tiendas-en-linea]", "services[slug=catalogos-digitales]", "services[slug=landing-pages]", "services[slug=crm]", "services[slug=erp]", "services[slug=web-apps]", "pages.cotizador", "pages.contacto", "pages.metodologia", "pages.nosotros", "pages.universo", "pages.portafolio", "explorations[slug=sistema-de-identidad]", "explorations[slug=packaging-en-contexto]", "explorations[slug=retail-que-conecta]", "explorations[slug=experiencia-digital]", "explorations[slug=espacios-de-marca]", "microsites[slug=packaging-studio]", "microsites[slug=retail-lab]", "microsites[slug=brand-spaces]", "pages.insights", "articles[slug=estrategia-antes-de-estetica]", "articles[slug=packaging-entre-diseno-y-produccion]", "articles[slug=shopper-marketing-visual]", "articles[slug=del-prototipo-al-mvp]", "articles[slug=ia-con-direccion-de-arte]", "articles[slug=visualizacion-3d-para-decidir]", "projects[slug=aurora-identidad]", "projects[slug=linea-botanica-packaging]", "projects[slug=portal-horizonte-digital]"];
/* rev 16: textos que mencionaban hosting, dominio, SSL o seguridad como servicio propio */
const REV16_SET = [
  ["home.sections[id=incluye].items[3].title", "Seguridad"],
  ["home.sections[id=incluye].items[3].text", "Certificado SSL, copias de seguridad y buenas prácticas."],
  ["home.sections[id=desarrollo-web].paragraphs[0]", "Hoy tu cliente te busca en Google antes de escribirte. Por eso, el desarrollo web en Ecuador ya no es un lujo: es la base para vender. Además, diseñamos y desarrollamos tu [sitio web](servicios/sitios-web.html), tu [tienda en línea](servicios/tiendas-en-linea.html) o tu sistema con un solo equipo en Ecuador. Así como cuidamos el diseño, también cuidamos la velocidad, la seguridad y el SEO."],
  ["home.sections[id=preguntas].items[3].a", "Te ayudamos a contratarlos o usamos los que ya tienes. Además, nuestros planes de mantenimiento incluyen hosting, SSL, copias de seguridad y actualizaciones."],
  ["pages.metodologia.validateParagraphs[0]", "Probamos en celulares y computadoras, medimos la velocidad de carga, revisamos SEO técnico, formularios, pagos, correos automáticos y seguridad."],
  ["pages.metodologia.validateParagraphs[1]", "Configuramos dominio, correo, analítica y copias de seguridad, y te entregamos accesos y capacitación antes de salir en vivo."],
  ["pages.metodologia.more[0].text", "Un proyecto web se complica cuando nadie sabe qué viene después. Por eso dividimos nuestro proceso de desarrollo web en seis etapas, cada una con entregables claros. Primero conversamos 30 minutos, sin costo, sobre tu negocio y tus metas. Luego te enviamos el alcance, los tiempos y un precio cerrado por etapa. Por lo tanto, desde el inicio sabes qué recibes y cuánto pagas.\n\nDespués diseñamos las pantallas clave y las validamos contigo antes de programar. De esta manera, evitas cambios caros a mitad de camino. Mientras programamos, ves avances cada semana y puedes opinar a tiempo. Además, el precio cerrado por etapa te ayuda a planificar tu inversión. Esta forma de trabajo sigue las ideas de la [Agile Alliance](https://www.agilealliance.org): ciclos cortos y entregas frecuentes.\n\nAntes de publicar, probamos todo en celulares y computadoras, medimos la velocidad y revisamos formularios, pagos y seguridad. También configuramos dominio, correo, analítica y copias de seguridad. Finalmente, te capacitamos para que administres tu sitio y seguimos contigo con soporte. Después del lanzamiento, ofrecemos además planes de mantenimiento mensuales. ¿Quieres empezar? Mira nuestras [soluciones](servicios.html), [cotiza tu proyecto](cotizador.html) en 2 minutos o [agenda tu diagnóstico](contacto.html)."],
  ["methodology[4].text", "Probamos en celulares y computadoras, configuramos dominio, correo y analítica, y publicamos."],
  ["pages.nosotros.more[0].text", "Un sitio bonito no basta si no trae clientes. Por eso, en nuestro estudio de diseño web empezamos por tus metas y no por una plantilla. Primero te escuchamos en un diagnóstico gratuito de 30 minutos. Luego te damos una propuesta clara, con precio cerrado por etapa.\n\nAdemás, trabajamos con un [proceso de seis etapas](metodologia.html) y avances semanales. Así ves cómo avanza tu web desde el inicio y opinas a tiempo. También cuidamos la velocidad, la seguridad y el SEO, porque Google premia las páginas rápidas y útiles. Su [guía de SEO para principiantes](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) lo explica muy bien."],
  ["pages.cotizador.includes[2]", "Opciones de mantenimiento"],
  ["pages.cotizador.more[1].text", "Al cotizar tu página web, influyen sobre todo el número de páginas o productos, los medios de pago y las integraciones. Por ejemplo, un [sitio web corporativo](servicios/sitios-web.html) requiere menos trabajo que una [tienda en línea](servicios/tiendas-en-linea.html) con inventario y facturación. También suma si necesitas que escribamos los textos o preparemos las imágenes. Incluso puedes combinar varias soluciones, por ejemplo una tienda conectada a un CRM.\n\nEn cambio, la base técnica va incluida en todos los proyectos: diseño adaptable, administrador, SSL y SEO según la [guía de Google](https://developers.google.com/search/docs/fundamentals/seo-starter-guide). Además, la cotización incluye opciones de mantenimiento, así que sabes qué pasa después del lanzamiento. Al final, tú decides el alcance y te mostramos qué conviene hacer primero. Si prefieres conversarlo antes, entonces [escríbenos](contacto.html) y te respondemos en 24 horas."],
  ["services[slug=sitios-web].intro[1]", "Incluye un administrador para que actualices textos, imágenes y servicios cuando quieras, y una base técnica sólida: velocidad, seguridad, SEO y analítica."],
  ["services[slug=sitios-web].caps[8]", "Certificado SSL y copias de seguridad"],
  ["services[slug=sitios-web].faq[2].a", "Te ayudamos a contratarlos o usamos los que ya tienes. El plan de mantenimiento incluye hosting, SSL y actualizaciones."],
  ["services[slug=sitios-web].more[0].text", "Un buen diseño de páginas web no empieza por los colores. Primero definimos qué debe hacer tu visitante: llamarte, escribirte o pedir una cotización. Luego ordenamos tus servicios, tus casos y tus datos de contacto para que esa ruta sea corta. Por eso cada página tiene un objetivo claro y un botón visible. Por ejemplo, un sitio corporativo de 5 a 10 páginas suele estar listo en 3 a 5 semanas.\n\nAdemás, tu sitio web corporativo se adapta a celulares, tablets y computadoras. También incluye un administrador de contenidos para que cambies textos, fotos y servicios sin depender de nadie. Al mismo tiempo, cuidamos el SEO técnico, la seguridad y la velocidad según la [guía de SEO de Google](https://developers.google.com/search/docs/fundamentals/seo-starter-guide). Además, configuramos Google Analytics y Search Console para que midas visitas y contactos desde el primer día. Incluso puedes sumar un blog, varios idiomas o tus redes sociales.\n\nSi tu meta es una campaña puntual, quizá te convenga una [landing page](servicios/landing-pages.html). En cambio, si quieres vender en línea, mira nuestras [tiendas en línea](servicios/tiendas-en-linea.html). Y si ya tienes un sitio, también lo rediseñamos y migramos tu contenido. ¿Listo para empezar? Entonces [cotiza tu sitio](cotizador.html) en 2 minutos."],
  ["services[slug=tiendas-en-linea].lead", "Creamos tiendas en línea seguras y fáciles de usar, con pagos integrados, control de inventario y todo lo necesario para vender desde el primer día."],
  ["services[slug=crm].deliverables[0]", "Sistema en la nube con tu marca"],
  ["services[slug=erp].deliverables[0]", "Sistema en la nube con tu marca"],
  ["services[slug=erp].faq[2].a", "En la nube, con copias de seguridad automáticas y acceso por roles."],
  ["services[slug=erp].more[0].text", "Muchas empresas usan un programa para facturar, otro para el inventario y varias hojas de Excel para todo lo demás. Por eso los datos no cuadran y tu equipo pierde horas digitando. En cambio, un sistema ERP a medida conecta ventas, compras, bodegas y finanzas en una sola plataforma. Así como ordena tus datos, también te da reportes y tableros para decidir con números reales.\n\nAdemás, no tienes que implementarlo todo de una vez. Primero desarrollamos el módulo que más te urge, por ejemplo inventario y kardex. Luego sumamos compras, cuentas por cobrar, punto de venta o nómina, a tu ritmo. De esta manera, cada etapa tiene precio cerrado y avances semanales. Por lo general, la primera etapa de un ERP está lista desde las 6 semanas.\n\nTambién integramos la facturación electrónica del [SRI](https://www.sri.gob.ec) con tu firma electrónica, o nos conectamos con tu proveedor actual. Incluso enlazamos tu ERP con tu [tienda en línea](servicios/tiendas-en-linea.html) y tu [CRM](servicios/crm.html), para que la información fluya sola entre varias sucursales. Además, la información vive en la nube, con copias de seguridad automáticas y acceso por roles. ¿No sabes por dónde empezar? [Cuéntanos tu operación](contacto.html) y te orientamos sin costo."],
  ["services[slug=web-apps].caps[11]", "Escalabilidad en la nube"],
  ["differentiators[3].title", "Rápido y seguro"],
  ["differentiators[3].text", "Sitios veloces, con SSL, copias de seguridad y buenas prácticas de SEO."],
  ["quote.steps[key=crecimiento].questions[key=mantenimiento].label", "Hosting y mantenimiento"],
  ["quote.steps[key=crecimiento].questions[key=mantenimiento].help", null],
  ["quote.steps[key=crecimiento].questions[key=mantenimiento].options[key=basico].label", "Básico: hosting, SSL y actualizaciones"],
];
