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
  return c;
}
