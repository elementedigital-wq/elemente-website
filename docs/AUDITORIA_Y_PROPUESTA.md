# Elemente · Auditoría del sitio v2 y propuesta de rediseño v3

Fecha: octubre de 2026 · Alcance: `elemente-website` (34 páginas, Cloudflare Workers)

---

## 1. Diagnóstico del sitio anterior (v2)

El sitio publicado en `elemente-website.elemente-digital.workers.dev` se auditó a partir del código
fuente del repositorio (la misma versión desplegada) renderizado en Chromium a 1440 × 900 y 390 × 844.

### Lo que funcionaba
- Contenido sólido y honesto: 6 divisiones, 11 servicios, exploraciones marcadas como conceptuales.
- Buena base técnica: WebP responsivo, `skip-link`, menú con foco atrapado, respeto a movimiento reducido.
- Dirección de arte de imágenes muy consistente (azul profundo + turquesa), poco aprovechada.

### Problemas detectados

| # | Área | Hallazgo | Impacto |
|---|------|----------|---------|
| 1 | UX / render | Las tarjetas y bloques dependían de un `IntersectionObserver` con `opacity:0`; en capturas y scroll rápido quedaban **secciones enteras en blanco** (grilla de divisiones sin imagen, universo creativo vacío). | Alto |
| 2 | Contenido | `servicios/experiencia-eventos.html` publicaba **notas internas de desarrollo** como capacidades (“Inicio”, “Iconografía”, rutas `` `/servicios/…/` ``). | Alto |
| 3 | Rendimiento | `bootstrap-template.css` (164 KB) y `bootstrap-template.js` (78 KB) se versionaban sin usarse en ninguna página. | Medio |
| 4 | Conversión | El formulario dependía de PHP (`api/token.php`), que **no se ejecuta en Workers**: siempre mostraba error. | Alto |
| 5 | Diseño | Home de plantilla corporativa: hero estático, rejillas de tarjetas repetidas, sin ritmo ni jerarquía editorial; las mismas 6 imágenes se repetían 3–4 veces. | Alto |
| 6 | Interacción | Sin micro‑interacciones, transiciones entre páginas ni feedback de hover significativo. | Medio |
| 7 | Marca | Logo claro sobre header blanco en un sitio mayoritariamente oscuro: el header “cortaba” la experiencia. | Medio |
| 8 | Mantenimiento | 34 páginas HTML editadas a mano, con cabeceras/menús duplicados → errores como el #2. Scripts de “reemplazo” que podían devolver el repositorio al ZIP antiguo. | Medio |
| 9 | SEO | Sin `canonical` ni `sitemap` (pendiente de dominio), `404` sin `noindex`, sin manejo de 404 en Workers. | Bajo |

---

## 2. Investigación: referentes Awwwards 2026

Awwwards y el sitio actual no eran accesibles desde el entorno de trabajo (bloqueo de red), por lo que
la investigación se hizo con búsqueda web sobre los listados públicos de Awwwards.

**Ganadores recientes de estudios/agencias (SOTD / SOTM 2026):** Noomo Agency — *The Power of Storytelling*
(SOTD 08‑jun‑2026), SOHub (SOTD 07‑jun‑2026), Floema / Bürocratik (SOTD 13‑may‑2026), Obys (SOTD 04‑may‑2026,
Business & Services Honors), Studio375 (SOTD 30‑abr‑2026), Oryzo AI / Lusion (Site of the Month, abril 2026).

**Patrones recurrentes que se adoptaron:**
1. **WebGL como atmósfera, no como espectáculo** — escenas que acompañan la narrativa (aquí: transición líquida entre diapositivas).
2. **Tipografía cinética de gran formato** — titulares que entran por líneas/palabras con máscara, cursivas editoriales de contraste.
3. **Scroll suave con peso** (Lenis) y **revelados sincronizados con el scroll** (GSAP ScrollTrigger).
4. **Secciones fijadas con desplazamiento horizontal** para galerías.
5. **Cursor contextual, botones magnéticos, imágenes que siguen al puntero.**
6. **Transiciones entre páginas** que mantienen la sensación de aplicación continua.
7. **Preloader con identidad** y grano fílmico sutil.

Fuentes: [Awwwards — design agencies](https://www.awwwards.com/inspiration_search/design-agencies/),
[Awwwards — scroll typography](https://www.awwwards.com/inspiration/scroll-typography-effect),
[Awwwards — big headlines scroll](https://www.awwwards.com/inspiration/big-headlines-scroll),
[Hon Tran — best award‑winning websites 2026](https://www.hontran.dev/blog/best-award-winning-websites-2026),
[Digital Strategy Force — immersive experiences in 2026 Awwwards](https://digitalstrategyforce.com/journal/why-are-immersive-experiences-dominating-the-2026-awwwards/)
(las cifras de este último proceden de una consultora y no se verificaron contra datos primarios).

---

## 3. Propuesta: “Visión en movimiento”

Concepto: el isotipo de Elemente es un **ojo**. Todo el sitio se construye alrededor de *mirar, enfocar y
revelar*: un preloader que dibuja el ojo, un lente que sigue el cursor en el hero con coordenadas, imágenes
que se revelan como un obturador y titulares que aparecen como si se enfocaran.

### 3.1 Hero tipo *Slider Revolution*
- 6 diapositivas a pantalla completa (Visión, Estrategia, Packaging, Retail, Espacios, Digital), cada una con su CTA a servicio o micrositio.
- **Transición WebGL propia** (`hero-gl.js`, sin librerías): barrido orgánico con ruido fractal, desplazamiento, aberración cromática y destello turquesa en el borde, Ken Burns continuo y paralaje con el puntero.
- **Capas animadas por diapositiva**: línea y número del eyebrow, titular por palabras con máscara, texto y CTA escalonados; salida hacia arriba antes de la entrada.
- Contador gigante 01/06 que rueda, barras de progreso por diapositiva, flechas magnéticas, pausa/reanudar, teclado, swipe, badge giratorio “Desliza para descubrir”.
- Al hacer scroll el hero hace *zoom‑out* y el contenido se desvanece (parallax de salida).
- Respaldo sin WebGL: barrido con `clip-path`; sin JS: primera diapositiva estática.

### 3.2 Sistema visual
- Base oscura `#050D18` con secciones claras `#EEF2F6`: **el fondo de la página cambia de tema al hacer scroll** (transición de color de todo el documento, header incluido).
- Tipografía: Inter Tight (display, variante de Inter coherente con el brand deck) + Inter (texto) + **Instrument Serif itálica** solo para palabras de énfasis en turquesa.
- Grano fílmico, radios generosos, líneas finas, numeración editorial (01 / 02…).

### 3.3 Interacciones
Cursor con etiquetas (“Ver”, “Explorar”, “Entrar”, “Hablemos”), botones magnéticos con texto que rueda,
lista de divisiones con imagen flotante que sigue y rota con la velocidad del puntero, especialidades con
miniatura al hover, tarjetas con inclinación 3D, paneles de micrositios que se expanden, marquesinas cuya
velocidad y dirección responden al scroll, galería del universo creativo **fijada con scroll horizontal**,
metodología con contador gigante sincronizado al paso activo, FAQ con apertura animada, navegación
“siguiente servicio” con imagen a sangre y **cortina de transición entre páginas** con el isotipo.

### 3.4 Conversión
- Formulario que funciona en Workers: valida y abre **correo o WhatsApp con el mensaje redactado** (sin almacenar datos).
- CTA circular magnético al final de cada página y footer con “Hablemos de *tu proyecto*” a gran formato.
- WhatsApp flotante que se oculta sobre el hero para no tapar los controles.

### 3.5 Accesibilidad y rendimiento
- Contenido 100 % visible sin JavaScript; animaciones solo sin `prefers-reduced-motion`; red de seguridad que muestra todo si los scripts fallan.
- Slider con `aria-roledescription`, `aria-live` silencioso en autoplay, foco gestionado en diapositivas inactivas.
- Librerías y fuentes alojadas en el dominio (sin CDN ni cookies). Eliminados ~240 KB de código muerto.
- WebGL limitado a DPR 1,5, pausado fuera de pantalla y con la pestaña oculta.

### 3.6 Mantenimiento
- Contenido centralizado en `src/content.json`; `scripts/build.mjs` genera las 34 páginas (cabecera, menú y pie únicos).
- `SITE_URL=… npm run build` añade canonical, `og:url`, `sitemap.xml` y `robots.txt` cuando exista dominio definitivo.
- `wrangler.jsonc` con página 404 propia.

---

## 4. Verificación realizada

- Render en Chromium (escritorio 1440 × 900 y 1280 × 720, móvil táctil 390 × 844) de todas las plantillas: home, servicios, servicio, universo, exploración, micrositio, estudio, metodología, insights, artículo, contacto, privacidad y 404.
- Sin errores de consola ni recursos 404; sin scroll horizontal; enlaces y anclas internas válidos; un único `h1` por página.
- Modos sin JavaScript y con movimiento reducido revisados.
- Pendiente fuera del entorno: prueba en Safari/iOS físico y Lighthouse sobre el dominio publicado.

## 5. Siguientes pasos sugeridos

1. Casos reales autorizados para convertir las exploraciones en portafolio (mayor impacto en conversión).
2. Dominio definitivo + `SITE_URL` para canonical/sitemap y Search Console.
3. Worker de envío de formulario con correo transaccional (Resend/Postmark) y Turnstile.
4. Imagen Open Graph dedicada (1200 × 630) y versión en inglés si hay mercado internacional.
