# Elemente — Marketing Visual Inteligente · Website v3

Sitio corporativo de Elemente rediseñado como una experiencia editorial y cinematográfica:
slider WebGL a pantalla completa en la portada, transiciones entre páginas, scroll suave,
tipografía cinética, secciones que cambian de tema al desplazarse y micro‑interacciones
(cursor contextual, botones magnéticos, imágenes flotantes, scroll horizontal fijado).

Todo es HTML estático servido por Cloudflare Workers (assets). No hay framework ni paso de
compilación en el despliegue.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `public/` | Sitio publicado (34 páginas HTML generadas + `assets/`). |
| `public/assets/css/site.css` | Sistema visual completo (tokens, componentes, responsive, movimiento reducido). |
| `public/assets/js/app.js` | Interacciones: menú, slider, filtros, formulario, scroll, animaciones. |
| `public/assets/js/hero-gl.js` | Motor WebGL del slider de portada (transición con ruido, desplazamiento y aberración cromática). |
| `public/assets/vendor/` | GSAP 3.15 (+ ScrollTrigger, SplitText) y Lenis 1.3, alojados localmente. |
| `src/content.json` | **Fuente de contenido**: servicios, divisiones, exploraciones, micrositios, artículos, metodología. |
| `scripts/build.mjs` | Generador: lee `src/content.json` y escribe todas las páginas en `public/`. |
| `docs/` | Auditoría del sitio anterior y propuesta de rediseño. |
| `documentacion-origen/` | Documentación histórica de la versión 2 (no se publica). |
| `backend-php-reference/` | PHP original del formulario (Workers no ejecuta PHP; solo referencia). |

## Editar contenido

1. Modifica `src/content.json` (o las plantillas en `scripts/build.mjs`).
2. Regenera: `npm run build` (equivale a `node scripts/build.mjs`; requiere Node 18+).
3. Revisa en local: `npm run dev` (Wrangler) o `npx serve public`.
4. Haz commit de `src/`, `scripts/` **y** `public/`: Cloudflare publica `public/` tal cual.

Con el dominio definitivo, genera canonical, `og:url`, `sitemap.xml` y la línea `Sitemap` de `robots.txt`:

```bash
SITE_URL=https://tu-dominio.com npm run build
```

## Despliegue (Cloudflare Workers)

Proyecto `elemente-website` · rama `main` · build command vacío · deploy command `npx wrangler deploy`.
`wrangler.jsonc` sirve `./public` y usa `404.html` para rutas inexistentes.

## Formulario de contacto

Workers no ejecuta PHP. El formulario valida los campos y prepara el mensaje para enviarlo por
**correo** (abre la aplicación de correo del visitante) o por **WhatsApp**; no almacena datos.
Para recibir envíos directos se puede añadir más adelante un Worker con un servicio de correo
transaccional y secretos configurados en Cloudflare.

## Accesibilidad y rendimiento

- Contenido legible sin JavaScript; las animaciones solo se activan si el usuario no pide movimiento reducido.
- Slider con pausa/reanudación, flechas de teclado, gestos táctiles y anuncio de cambios (`aria-live`).
- Menú modal con foco atrapado, `Escape` e `inert` en el fondo.
- Imágenes WebP responsivas (`srcset` 640/1280/1920), carga diferida y dimensiones explícitas.
- Sin cookies ni analítica de terceros. Tipografías y librerías alojadas en el propio dominio.

## Pendientes del titular

Dominio definitivo, datos legales de la política de privacidad, autorización de casos reales para
convertir las exploraciones conceptuales en portafolio, y licencia/vectores oficiales del logotipo.
