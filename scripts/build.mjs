#!/usr/bin/env node
/* Elemente — generador estático (respaldo y vista local).
   En producción el Worker renderiza las páginas con el contenido del CMS; este
   script genera public/*.html con src/content.json para servir de respaldo.
   Uso: node scripts/build.mjs   ·   SITE_URL=https://dominio node scripts/build.mjs */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderRoute, listRoutes, listAllRoutes } from '../src/site/render.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public');
const C = JSON.parse(readFileSync(join(ROOT, 'src/content.json'), 'utf8'));
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');

const write = (rel, data) => {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
};
const routes = listRoutes(C);
for (const route of listAllRoutes(C)) write(route, renderRoute(route, C, { siteUrl: SITE_URL, api: false }));
if (!listAllRoutes(C).includes('en/noticias.html')) rmSync(join(OUT, 'en/noticias.html'), { force: true });
if (!routes.includes('noticias.html')) rmSync(join(OUT, 'noticias.html'), { force: true });

/* El CMS usa el mismo renderer para la vista previa en el navegador */
mkdirSync(join(OUT, 'admin'), { recursive: true });
copyFileSync(join(ROOT, 'src/site/render.js'), join(OUT, 'admin/render.js'));
/* Motor del cotizador: compartido por la página (cálculo en vivo), el CMS y el Worker */
copyFileSync(join(ROOT, 'src/site/quote.js'), join(OUT, 'admin/quote.js'));
copyFileSync(join(ROOT, 'src/site/quote.js'), join(OUT, 'assets/js/quote.js'));
/* Motor SEO: lo usan el renderer (variables de título), el panel SEO del CMS y el Worker */
copyFileSync(join(ROOT, 'src/site/seo.js'), join(OUT, 'admin/seo.js'));
/* Idiomas: lo usan el renderer (páginas /en/), el panel «Idiomas» del CMS y el Worker */
copyFileSync(join(ROOT, 'src/site/i18n.js'), join(OUT, 'admin/i18n.js'));
/* Hosting PHP (Hostinger): el CMS genera las páginas en el navegador y aplica las novedades del contenido */
copyFileSync(join(ROOT, 'src/site/upgrade.js'), join(OUT, 'admin/upgrade.js'));
copyFileSync(join(ROOT, 'src/site/spam.js'), join(OUT, 'admin/spam.js'));
/* motor de correos por bloques (editor de Mailing del CMS) */
copyFileSync(join(ROOT, 'src/site/mailer.js'), join(OUT, 'admin/mailer.js'));
copyFileSync(join(ROOT, 'src/content.json'), join(OUT, 'admin/default-content.json'));

let robots = 'User-agent: *\nAllow: /\nDisallow: /admin/\n';
if (SITE_URL) {
  const urls = routes.filter((u) => u !== '404.html');
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE_URL}/${u === 'index.html' ? '' : u}</loc></url>`).join('\n')}\n</urlset>\n`);
  robots += `Sitemap: ${SITE_URL}/sitemap.xml\n`;
}
write('robots.txt', robots);
console.log(`✓ ${listAllRoutes(C).length} páginas generadas en public/${SITE_URL ? ` · sitemap para ${SITE_URL}` : ''}`);
