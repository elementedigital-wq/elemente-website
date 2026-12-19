# Elemente — Marketing Visual Inteligente · Website v3

Sitio corporativo de Elemente rediseñado como una experiencia editorial y cinematográfica:
slider WebGL a pantalla completa en la portada, transiciones entre páginas, scroll suave,
tipografía cinética, secciones que cambian de tema al desplazarse y micro‑interacciones
(cursor contextual, botones magnéticos, imágenes flotantes, scroll horizontal fijado).

Incluye un **CMS completo** en `/admin/` (estilo WordPress + Elementor) para editar textos,
imágenes, banners, colores, tipografías, botones, efectos, iconos, logo, secciones, menús, páginas,
comentarios, usuarios y permisos, además de un **micrositio de portafolio** con casos de estudio (fotos, videos y
mockups 3D interactivos), un **radar de noticias** auto‑actualizable (IA, diseño, multimedia, UX/UI y motion,
ES/EN, con resumen diario por correo a las 10:00) y una **barra de cookies** con consentimiento. Guía de uso: [`docs/CMS_GUIA.md`](docs/CMS_GUIA.md).

## Arquitectura

```
Visitante ──► Cloudflare Worker (worker/index.js)
               ├─ páginas  → render.js + contenido publicado (Durable Object SQLite)
               ├─ /api/*   → comentarios, contacto, acceso y API del CMS
               ├─ /media/* → archivos subidos desde la biblioteca
               └─ /assets/*, /admin/* → archivos estáticos de public/
```

| Ruta | Contenido |
| --- | --- |
| `worker/index.js` | Worker: enrutado, sesiones, API REST, render en vivo con caché, respaldo estático. |
| `worker/store.js` | Durable Object `CmsStore` (SQLite): contenido, borrador/publicado, revisiones, usuarios, sesiones, medios, comentarios, mensajes, estadísticas, auditoría. |
| `src/site/quote.js` | Cotizador: motor de cálculo compartido (navegador, Worker y CMS): preguntas condicionales, precios fijos, porcentajes y mensualidades, IVA, rango y redondeo. |
| `worker/quote-mail.js` | Correos del cotizador (estimación al cliente, propuesta final y aviso al equipo). |
| `public/assets/js/quote-ui.js` | Asistente por pasos del cotizador con estimación en vivo y resultado imprimible. |
| `worker/news.js` | Radar de noticias: lectura RSS/Atom/YouTube/Reddit/Hacker News con descubrimiento automático de feeds (y lectura de páginas sin RSS), temas de tendencia, filtros, categorías (incl. opiniones), detección de videos de YouTube/TikTok/Instagram/Vimeo para reproducir sin API, discusiones y comentarios, aprendizaje por clics, verificación de enlaces y correo diario. |
| `worker/crypto.js` | PBKDF2‑SHA256, tokens y códigos de recuperación (WebCrypto). |
| `src/site/render.js` | **Renderer isomórfico**: lo usan el Worker, el build estático y la vista previa del CMS. |
| `src/site/upgrade.js` | Migraciones del contenido guardado (añade novedades sin pisar lo editado). |
| `src/content.json` | Contenido original (semilla del CMS en el primer despliegue y «restablecer diseño»). |
| `public/admin/` | Panel del CMS (SPA sin dependencias: `js/core.js`, `fields.js`, `schema.js`, `preview.js`, `views.js`, `main.js`). |
| `public/assets/` | CSS, JS del sitio, GSAP/Lenis locales, tipografías, imágenes. |
| `public/*.html` | Versión estática generada (respaldo si el almacenamiento falla). |
| `scripts/build.mjs` | Genera `public/*.html` y copia `render.js` al panel. |

## Desarrollo

```bash
npm run build   # regenera public/*.html y public/admin/render.js
npm run dev     # wrangler dev → http://localhost:8787 (sitio) y /admin/ (panel)
```

Haz commit de `src/`, `worker/`, `scripts/` **y** `public/` (incluido `public/admin/render.js`).

## Despliegue (Cloudflare Workers)

Proyecto `elemente-website` · rama `main` · deploy command `npx wrangler deploy`.
El primer despliegue crea el Durable Object `CmsStore` (migración `v1`, SQLite, disponible en el plan
gratuito) y lo inicializa con `src/content.json` y el super usuario. No hay bases de datos que crear.

Tareas programadas: la **alarma del Durable Object** recolecta noticias y comprueba enlaces cada 20 minutos (configurable en el CMS) y envía el resumen diario a las 15:00 UTC (10:00 en Ecuador). No usa cron triggers.

Secretos/variables opcionales (`RESEND_API_KEY` — necesario para el correo diario —, `MAIL_FROM`, `ADMIN_RESET_KEY`, `SITE_URL`): ver la guía del CMS.

## Despliegue en Hostinger (PHP + Git)

El mismo repositorio funciona en un hosting PHP 8.1+: `index.php` + `.htaccess` + `php/` replican el Worker
(API del CMS, SQLite, medios, comentarios, cotizador, radar de noticias, sitemap). Al publicar, el CMS genera
las páginas en el navegador con `render.js` y las sube al servidor. Los datos viven fuera de `public_html`
(`elemente-data/`). Incluye exportación desde Cloudflare e importación en Hostinger desde
**CMS → Servidor y hosting**. Guía paso a paso: [`docs/HOSTINGER.md`](docs/HOSTINGER.md).

## Seguridad del CMS

- Contraseñas con PBKDF2‑SHA256 (100 000 iteraciones); la clave inicial solo existe como hash.
- Sesión en cookie `__Host-` HttpOnly, Secure, SameSite=Strict; cabecera `X-CMS` y verificación de origen en escrituras.
- Bloqueo tras 5 intentos fallidos (15 min) y límite por IP; códigos de recuperación de un solo uso (hash).
- Roles y permisos por área (contenido, diseño, ajustes, medios, publicar, comentarios, mensajes, copias, usuarios).
- Todo el contenido se escapa al renderizar; SVG saneados por lista blanca; medios servidos con CSP `sandbox`.
- Comentarios y formulario con campo trampa y límite de envíos.

## Accesibilidad y rendimiento

- Contenido legible sin JavaScript; las animaciones solo se activan si el usuario no pide movimiento reducido.
- Slider con pausa/reanudación, flechas de teclado, gestos táctiles y anuncio de cambios (`aria-live`).
- Menú modal con foco atrapado, `Escape` e `inert` en el fondo.
- Imágenes WebP responsivas (`srcset` 640/1280/1920), carga diferida y dimensiones explícitas.
- Barra de consentimiento: las visitas solo se cuentan (de forma anónima, en el propio Worker) si el visitante acepta estadísticas, y los videos de YouTube/Vimeo solo se cargan si acepta contenido externo. Sin analítica de terceros. Tipografías incluidas y librerías alojadas en el dominio; las de Google Fonts solo se cargan si se eligen en el CMS.

## Pendientes del titular

Dominio definitivo, datos legales de la política de privacidad, autorización de casos reales para
convertir las exploraciones conceptuales en portafolio, y licencia/vectores oficiales del logotipo.
