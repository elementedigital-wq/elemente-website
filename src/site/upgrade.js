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
  return c;
}
