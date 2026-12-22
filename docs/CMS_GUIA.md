# Elemente CMS · Guía de uso

Panel de administración del sitio: **https://TU-DOMINIO/admin/**
(en el despliegue actual: `https://elemente-website.elemente-digital.workers.dev/admin/`).

## 1. Acceso

| Dato | Valor inicial |
| --- | --- |
| Usuario (super administrador) | `elemente.digital@gmail.com` |
| Contraseña inicial | la entregada al crear el CMS |

> **Primer acceso:** el panel te pedirá cambiar la contraseña inicial y generar tus **códigos de
> recuperación**. Hazlo cuanto antes: la clave inicial se compartió por chat.

- **Recordarme 30 días**: mantiene la sesión abierta en ese navegador. Sin marcarlo, la sesión dura 12 horas.
- Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.

### ¿Olvidaste tu contraseña?
En la pantalla de acceso pulsa **«¿Olvidaste tu contraseña?»**:

1. **Código de recuperación** (recomendado): escribe tu correo, uno de los 8 códigos que generaste en
   *Mi perfil* y la nueva contraseña. Cada código sirve una sola vez.
2. **Enlace por correo**: disponible si se configura `RESEND_API_KEY` (ver §6). Recibirás un enlace válido 30 minutos.
3. **Clave de emergencia**: si se configura el secreto `ADMIN_RESET_KEY` en Cloudflare, puede usarse como código.

### Cambiar la contraseña
*Mi perfil → Cambiar contraseña*. Mínimo 10 caracteres con letras y números. Al cambiarla se cierran
tus otras sesiones. En *Mi perfil* también puedes ver y cerrar sesiones abiertas en otros dispositivos.

## 2. Cómo funciona: borrador y publicación
- Todo lo que cambias se **guarda solo** como borrador (indicador arriba: *Guardando… / Borrador guardado*).
- El sitio público **no cambia** hasta que pulsas **Publicar** (botón turquesa con punto rojo cuando hay cambios).
- Cada publicación crea una **revisión** que puedes restaurar en *Copias y revisiones*.
- **Deshacer / rehacer**: flechas de la barra superior o `Ctrl + Z` / `Ctrl + Shift + Z`. `Ctrl + S` guarda al instante.
- **Descartar cambios** devuelve el borrador a lo publicado.
- **Vista previa en vivo** a la derecha de cada editor, con modos escritorio / tableta / móvil y la casilla
  *Animaciones*. El icono ↗ abre el borrador completo en otra pestaña.

## 3. Qué puedes editar

| Menú | Qué controla |
| --- | --- |
| **Escritorio** | Visitas de los últimos 30 días, páginas más vistas, pendientes y accesos rápidos. |
| **Constructor de inicio** | La portada sección por sección (estilo Elementor): añadir, ocultar, duplicar, reordenar (arrastrando) y eliminar secciones. **Haz clic en cualquier sección de la vista previa para editarla.** |
| **Páginas** | Textos de Servicios, Universo, Estudio, Metodología, Insights, Contacto, Privacidad, 404 y plantillas de servicio/exploración/micrositio/artículo. Desde aquí también se crean **páginas nuevas** con el constructor. |
| **Portafolio** | Proyectos reales: crear, publicar o dejar en borrador, destacar, ordenar. Cada caso incluye portada (imagen o video), cliente, año, categorías, servicios, desafío/solución, **galería de bloques** (imagen, galería, video, mockup, texto, cita, cifras), resultados, créditos y color de acento propio. *Textos y categorías* define los filtros del micrositio. |
| **Contenido** | Servicios, divisiones, exploraciones, filtros del portafolio, micrositios, artículos, etapas de metodología y diferenciadores: crear, duplicar, ordenar y eliminar. |
| **Comentarios** | Aprobar, retirar, marcar como spam, eliminar y responder públicamente. |
| **Mensajes** | Solicitudes del formulario de contacto: responder por correo o WhatsApp, archivar, exportar CSV. |
| **Medios** | Subir imágenes (se optimizan a WebP, máx. 2400 px), editar texto alternativo, copiar ruta, eliminar. |
| **Apariencia** | Colores (6 paletas o a medida), tipografías (incluidas o Google Fonts), tamaño/grosor de titulares, estilo y tamaño de botones, esquinas, efectos y animaciones (activar/desactivar cada uno), logo, isotipo, favicon, iconos (añadir SVG propios) y CSS personalizado. |
| **Ajustes** | Identidad, contacto y redes, menú y cabecera, pie de página, llamada a la acción global, SEO, Google Analytics, comentarios y formulario. |
| **Analítica** | Panel resumido de Google Analytics, Search Console y PageSpeed (estilo Site Kit) y asistente de conexión. |
| **Usuarios y permisos** | Crear usuarios, asignar roles, suspender, restablecer contraseñas y editar la matriz de permisos por rol (crear roles nuevos). |
| **Copias y revisiones** | Descargar/importar copia JSON, restaurar revisiones, volver al diseño original. |
| **Actividad** | Registro de accesos y acciones (publicaciones, cambios de usuarios…). |

### Secciones disponibles en el constructor
Slider principal (WebGL) · Cinta de texto · Manifiesto · Divisiones de servicio · Galería horizontal ·
Proceso · Paneles de micrositios · Tarjetas 3D · Últimos artículos · Llamada a la acción ·
**Banner con imagen** · **Texto** · **Galería de imágenes** · **Cifras** · **Cita / testimonio** ·
**Preguntas frecuentes** · **Características con iconos** · **Proyectos destacados**.

### Titulares con palabras destacadas
Escribe entre asteriscos la parte que debe verse en cursiva y color de acento:
`Soluciones que conectan *negocio y diseño.*` → el botón **Destacar** lo hace por ti con el texto seleccionado.

## 4. Roles y permisos
| Rol | Permisos por defecto |
| --- | --- |
| Super administrador | Todo, incluida la gestión de usuarios (no se puede limitar). |
| Administrador | Todo excepto usuarios. |
| Editor | Contenido, medios y comentarios (no puede publicar ni cambiar el diseño). |
| Moderador | Comentarios y mensajes. |

Los permisos se editan en *Usuarios y permisos → Permisos por rol*.

## 5. Comentarios y formulario
- Los comentarios se activan en *Ajustes → Comentarios*. Con «Revisar antes de publicar» quedan pendientes hasta tu aprobación. Cada artículo puede desactivarlos individualmente.
- Los mensajes del formulario de contacto se guardan en *Mensajes* (también funciona sin JavaScript). El visitante puede enviarlos además por WhatsApp.
- Protección: campo trampa anti‑bots y límite de envíos por conexión.

## 5b. Portafolio de proyectos (micrositio)
Pestaña **Portafolio** del menú del sitio (`/portafolio.html`), con vista **cuadrícula o lista**, filtros por
categoría, video al pasar el cursor por la tarjeta y una página de caso por proyecto (`/portafolio/<url>.html`).

**Publicar un proyecto:** *Portafolio → Añadir proyecto*, completa los datos, activa **Publicado** y pulsa
**Publicar** arriba. Con **Destacado** aparece primero y en la sección de la portada.

**Bloques de la galería del caso** (añade los que quieras y ordénalos):

| Bloque | Opciones |
| --- | --- |
| Imagen | Ancho amplio, a sangre (pantalla completa, con parallax) o contenido; pie de foto. |
| Galería | 2–4 columnas con pies de foto. |
| Video | MP4 subido a Medios (reproducción automática en silencio o con controles) o enlace de **YouTube/Vimeo**. |
| Mockup | **Laptop**, **teléfono** o **tableta** (con imagen o video en pantalla), **caja/packaging 3D** (6 caras), **tarjeta que gira 360°**, **capas con profundidad** y **antes/después** con deslizador. |
| Texto, cita, cifras | Bloques editoriales. |

**Efectos de los mockups:** *Inclinar con el cursor*, *Giro automático 360°* (la caja y la tarjeta siempre se pueden
girar arrastrando o con las flechas del teclado), *Animar al hacer scroll* (la laptop se abre al desplazarse) y *Flotar*.
Los efectos se desactivan para quienes prefieren movimiento reducido.

**Videos:** sube MP4 (H.264, sin audio, máx. 12 MB) en *Medios* o pega un enlace de YouTube/Vimeo. Los videos externos
solo se cargan cuando el visitante acepta «Contenido externo» en la barra de cookies.

Los 3 proyectos incluidos son **conceptuales de muestra**: reemplázalos por casos reales autorizados o desactívalos.

## 5c. Barra de cookies
*Ajustes → Barra de cookies*: activar/desactivar, estilo (tarjeta en la esquina o barra inferior), todos los textos
y el enlace a la política. El visitante puede **aceptar todo**, quedarse con **solo necesarias** o **configurar**:
- **Necesarias**: siempre activas (preferencias guardadas en su navegador).
- **Estadísticas**: solo si las acepta se cuenta su visita (anónima, sin terceros). El escritorio del CMS muestra únicamente estas visitas.
- **Contenido externo**: habilita videos de YouTube/Vimeo.

El enlace «Preferencias de cookies» del pie de página permite cambiar la elección en cualquier momento.

## 5d. Radar de noticias (botón «Noticias» del menú)
Página `/noticias.html` estilo Pinterest/Dribbble que se **actualiza sola cada 20 minutos** con lo último en
inteligencia artificial, diseño gráfico, multimedia, UX/UI y motion design, en español e inglés: noticias, lanzamientos,
**opiniones y reseñas de nuevas herramientas IA**, discusiones de comunidades, tutoriales, cursos gratis y **videos de
YouTube, TikTok, Instagram y Vimeo que se reproducen dentro de la página** (sin API ni claves).

**Interruptor general (CMS → Noticias, arriba de todo)**: viene **desactivado**. Apagado, el botón «Noticias» no aparece
en el menú ni en el pie, la página `/noticias.html` no existe, no se busca contenido en las fuentes, no se comprueban
enlaces y **no se envía el correo de las 10:00** (tampoco a mano). Se puede seguir configurando todo y lo guardado se
conserva. Al activarlo, el cambio es inmediato (no hace falta pulsar Publicar): el botón vuelve al menú y el radar empieza
a buscar contenido en unos segundos; el siguiente correo sale a las 10:00. Cada cambio queda registrado en *Actividad*.

**Cómo funciona**
1. **Recolección**: cada 20 minutos se lee un lote de 15 fuentes, 5 a la vez: sitios y blogs (RSS/Atom), canales de
   YouTube, comunidades de Reddit, Hacker News y Medium. Si una dirección es una página web o un canal
   (`https://www.youtube.com/@canal`), el radar **descubre su feed solo**. Las fuentes que fallan seguido se reintentan
   cada vez más espaciado (hasta 24 h) y se marcan en el CMS. Si una página no anuncia su feed, se prueban las rutas
   habituales (`/feed`, `/rss.xml`…) y, si no tiene RSS (p. ej. Anthropic, AI at Meta), **se lee la lista de artículos
   de la propia página** (tipo de fuente «Página sin RSS»).
2. **Filtro**: descarta lo que no trata de IA, diseño, multimedia, UX/UI o motion (en medios generales), lo que contiene
   palabras excluidas (casino, cripto…) y los duplicados (mismo enlace o mismo título).
3. **Categorías**: asigna categorías por palabras clave en ambos idiomas (IA, Diseño gráfico, Multimedia y video,
   UX/UI, Motion design, Cursos gratis, Tutoriales, Apps y lanzamientos, Expertos y tendencias), además del formato
   (artículo, video, curso, tutorial, lanzamiento, redes), el nivel (principiante, intermedio, avanzado) y si es gratis.
4. **Aprendizaje continuo**: las publicaciones y fuentes cuyos enlaces más se abren (o cuyos videos más se reproducen)
   ganan peso automáticamente; también suman las que tienen más comentarios en su comunidad.
4a. **Tendencias**: además de las categorías, cada publicación recibe **temas** finos (65 de serie, en 7 grupos: IA,
   Diseño, UX/UI, Motion, Plataformas y apps, Creativos y comunidad, Redes y video; p. ej. *After Effects*, *Figma*,
   *Sora y video IA*, *Branding*, *Agentes IA*, *Vibe coding*). La barra «Tendencias» muestra los que más publicaciones
   tienen en las últimas 72 horas (🔥 = crecen rápido frente a las dos semanas anteriores) y el selector «Todos los temas»
   los lista todos. Se editan en *Ajustes y categorías → Temas de tendencia*; al cambiarlos se re‑etiqueta todo lo guardado.
   El correo diario incluye las tendencias del día.
4b. **Lo que se comenta**: de Reddit, Hacker News y los blogs se guarda el enlace a la discusión y el número de
   comentarios. La franja «Se comenta: nuevas herramientas IA» reúne reseñas, pruebas y debates (categoría
   *Opiniones y reseñas*), con las de IA primero.
4c. **Videos sin API**: se detectan videos de YouTube, TikTok, Instagram (posts y reels) y Vimeo en el enlace de la
   publicación o **incrustados dentro del artículo**. En la página se reproducen en un visor propio (tras aceptar
   contenido externo en la barra de cookies) y hay una franja «Videos para ver aquí» y el filtro *Fuente → Solo videos*.
5. **Enlaces que funcionan**: cada tarjeta pasa por `/noticias/ir/…` (limpia parámetros de rastreo y cuenta clics);
   cada hora se comprueban enlaces y los que devuelven 404 se ocultan solos. Las fuentes que fallan se marcan en el CMS.
6. **Búsqueda**: por texto, categoría, idioma, formato, nivel y orden (recientes o relevantes). Los enlaces de filtros
   se pueden compartir (p. ej. `/noticias.html?cat=cursos&lang=es`).

**En el CMS → Noticias**
- *Publicaciones*: buscar y filtrar por red, **fijar** (aparece primero y entra en el correo), ocultar, editar categorías
  y textos, eliminar, **añadir enlaces a mano** y **«Añadir varios»**: pega hasta 25 enlaces de TikTok, Instagram,
  YouTube o artículos (uno por línea, `enlace | título` opcional). El título y la miniatura de YouTube, TikTok y Vimeo
  se obtienen solos.
- *Fuentes*: estado de cada fuente (funciona, error, en espera, feed descubierto), «Actualizar todo ahora»,
  «Comprobar enlaces» y el marcador **«Enviar al radar»**: arrástralo a la barra de marcadores y, mientras ves un TikTok,
  un reel o cualquier página, púlsalo para abrir el CMS con el enlace listo para añadir.
- *Resumen diario*: vista previa del correo, envío inmediato e historial.
- *Ajustes y categorías*: fuentes (añadir/pausar, idioma, peso), categorías y palabras clave, palabras excluidas,
  destinatarios y textos del correo, y textos de la página. Se aplican al **Publicar**.

**Redes sociales**: Instagram y TikTok no ofrecen un feed público de perfiles. Sus videos entran al radar de tres formas,
todas sin API: (1) cuando aparecen en otras fuentes (posts de Reddit, artículos que los incrustan), (2) con «Añadir
varios» o el marcador «Enviar al radar», y (3) opcionalmente, creando un feed con un puente (RSS.app, RSSHub) y
pegándolo como fuente de tipo «Red social» (hay dos ejemplos en pausa). En todos los casos se reproducen en la página.

**Correo diario a las 10:00 (Ecuador)**: se envía a `elemente.digital@gmail.com` con las publicaciones más relevantes de
las últimas 24 horas. Requiere una vez el secreto `RESEND_API_KEY` en Cloudflare (ver §6): crea una cuenta gratuita en
resend.com **con elemente.digital@gmail.com** (así puede enviar a ese correo sin verificar un dominio), genera una API
key y guárdala en *Workers → elemente-website → Settings → Variables and Secrets*. Sin la clave, el resumen se genera
cada día y se ve en el CMS, pero no se envía.

## 5f. Enfoque comercial: soluciones web
El sitio está orientado a vender **sitios web, tiendas en línea, catálogos digitales, landing pages, CRM, ERP y web apps**.
- **Servicios** (*Contenido → Servicios*): cada solución tiene su página, un *beneficio principal*, *tres beneficios*, una
  etiqueta opcional (p. ej. «Más pedido»), la **opción del cotizador** que se marca al pulsar «Cotizar» y la
  **ilustración** (sitio, tienda, catálogo, landing, CRM, ERP o web app; se dibujan con código, no son imágenes).
- **Portada** (*Constructor de inicio*), tres bloques nuevos:
  - *Portada de ventas*: titular con palabra que rota, dos botones (cotizar y WhatsApp), sellos de confianza y
    **tres estilos visuales**: *Dispositivos* (la ilustración cambia con cada palabra), *Mosaico* (todas las soluciones
    a la vista) y *Tipográfico* (titular gigante y botones de soluciones). Cambia el estilo en el campo «Estilo visual».
  - *Soluciones (¿Qué necesitas?)*: tarjetas con ilustración, beneficios y botones «Cotizar» y «Ver detalles».
  - *¿Lo conversamos? (contacto)*: invitación a una llamada de 30 minutos con WhatsApp, correo, teléfono y formulario.
- Al publicar esta versión se guardó una **copia automática del sitio anterior** en *Copias y revisiones*; desde ahí
  puedes revisarla o restaurarla.

## 5g. Efectos creativos y tipografía tecnológica
- **Tipografía** (*Apariencia → Tipografía*): titulares en *Space Grotesk*, textos en *Inter* y una tercera fuente
  **monoespaciada** («Etiquetas y datos») para etiquetas, números y palabras destacadas (*JetBrains Mono* por defecto;
  también Space Mono, IBM Plex Mono, Chakra Petch, Orbitron, Exo 2, Rajdhani o Michroma).
- **Efectos** (*Apariencia → Efectos*), cada uno con su interruptor:
  - *Cursor en forma de ojo*: el iris sigue el movimiento del mouse y parpadea al hacer clic (solo en computadora).
  - *Partículas interactivas*: constelación en la portada y en «¿Lo conversamos?» que se une al cursor, se aparta
    a su paso y estalla al hacer clic.
  - El parallax por profundidad (mosaico, ilustraciones) y el brillo que sigue al cursor en las tarjetas se apagan
    junto con las animaciones generales.
- **Nuevos bloques del Constructor de inicio**:
  - *Universo 3D (Sky Box)*: un diorama en perspectiva con estrellas, olas, cubos flotantes, un ojo y las pantallas de
    tus soluciones. El mouse lo inclina y al desplazarte gira hasta quedar de frente. Editable: etiqueta, título,
    texto, botón, rótulo del marco y pista.
  - *Mapa de calor*: una página de ejemplo donde el cursor «pinta» la atención en los colores de Elemente (azul → menta
    → blanco). Si nadie mueve el mouse, simula miradas sobre el titular, el botón y el formulario.
- Quien tenga activada la opción del sistema «reducir movimiento» ve versiones estáticas de todos los efectos.
- Antes de esta actualización se guardó otra **copia automática** en *Copias y revisiones*.

## 5h. Estilo «Creative Lab» (interfaz oscura futurista)
- **Apariencia → Estilo del sitio**: *Creative Lab* (oscuro, modular, futurista) o *Clásico* (secciones claras y oscuras).
- **Tipografía**: titulares en *Monument Extended* (Ultrabold, en mayúsculas) con palabras destacadas en su versión
  Regular color menta; etiquetas y datos en *JetBrains Mono*. Las fuentes se alojan en el propio sitio.
  > Monument Extended es de Pangram Pangram: su versión gratuita es solo para uso personal. Para un sitio comercial
  > conviene adquirir la licencia (o elegir otra fuente de titulares en *Apariencia → Tipografía*).
- **Qué cambia**: fondo casi negro, retícula con cruces, barra técnica en cada sección (`[ 03 ] NOMBRE —— ELMT/SOLU-03 +`),
  palabra gigante en contorno con parallax, tarjetas modulares con esquinas que se dibujan al aparecer, botones con
  esquinas cortadas, portada dentro de una ventana tipo terminal con reglas numeradas y notas técnicas, pantalla de
  carga con secuencia de arranque y pie con código de barras, fecha y hora en vivo.
- **Efectos** (*Apariencia → Efectos*): *Efecto glitch*, *HUD del laboratorio* (esquinas, reloj, coordenadas, progreso)
  y *Líneas de escaneo*, cada uno con su interruptor.
- **Portada** (*Constructor → Portada de ventas*): «Rótulo de la ventana» y «Notas técnicas» (hasta 3).

## 5i. Fondo del banner principal (imagen o video)
*Constructor → Portada de ventas → Fondo del banner*:
- **Fondo**: *Sin fondo*, *Imagen de fondo* o *Video en bucle*. Al cambiarlo aparecen los campos que corresponden.
- **Imagen de fondo** / **Video de fondo (MP4)**: elige uno de la biblioteca o **sube el tuyo** (video MP4 H.264 sin
  audio, idealmente de menos de 8 MB y de 6 a 15 s, que empiece y termine igual para que el bucle no se note).
- **Imagen mientras carga el video**: se ve mientras carga el video, en móviles con ahorro de datos y para quien tiene
  activado «reducir movimiento».
- **Oscurecer el fondo** (0–95 %): sube el valor si el texto pierde contraste. **Encuadre** y **Velocidad** del video.
- **Reproducir el video también en celulares**: si lo desactivas, en teléfonos solo se muestra el póster (ahorra datos).
- Video actual: «Viaje al núcleo» (`/assets/video/nucleo-loop.mp4`), generado con IA en Higgsfield, 8 s en bucle.
  El video se reproduce solo cuando el banner está en pantalla y se pausa al cambiar de pestaña.

## 5j. Imágenes del sitio (generadas con IA)
Las 13 imágenes de servicios, proyectos y artículos se regeneraron con IA (Higgsfield) en el estilo azul/cian del
sitio, conservando sus nombres, por lo que **todo lo que ya las usaba se actualizó solo**. Se añadió una nueva,
*core* (núcleo cibernético). Para cambiar cualquiera: en el campo de imagen de la sección, proyecto o artículo pulsa
**Elegir** y escoge otra de *Imágenes del sitio* o **sube una nueva** (JPG, PNG o WEBP, hasta 12 MB).

**Tarjetas con foto (2026-12).** Se generaron 28 imágenes más con IA, todas reemplazables:
- **Soluciones** (*Contenido → Servicios → Imágenes → Foto de la tarjeta*): foto de fondo, la interfaz flotante
  del servicio encima y una etiqueta blanca con su primer beneficio. Se usa en la portada y en el encabezado de
  cada página de servicio. Activa *Mostrar solo la foto* para quitar la interfaz; deja la foto vacía para volver
  a la ilustración anterior.
- **Proceso** (*Contenido → Metodología*, campo *Imagen*): cada paso muestra su imagen con número y título.
  Aparece en la portada y en *Metodología*.
- **Micrositios** (*Contenido → Micrositios → Pasos*, campo *Imagen*): una imagen por paso en Packaging, Retail
  y Espacios de marca.

**Imágenes de las tarjetas «¿Qué necesitas?»**: desde la versión 4.6.1 las tarjetas muestran una imagen lista, sin la interfaz animada ni el chip encima. Para cambiarlas, ve a **Constructor de inicio**, haz clic en la sección «Soluciones» y usa **Imágenes de las tarjetas** (una por servicio). También se cambian en Contenido → Servicios → Imágenes. Si quieres volver a mostrar la interfaz animada en un servicio, desactiva allí «Mostrar solo la imagen».

## 5j-bis. Fuente y tamaño por sección y por página
Además de la tipografía global (*Apariencia → Tipografía*), ahora puedes cambiar la fuente y el tamaño en una
parte concreta del sitio:
- **Una sección de la portada o de una página nueva**: abre la sección en el constructor → grupo *Tipografía*.
- **Toda la portada**: *Constructor de inicio* → *Tipografía de toda la portada* (arriba de la lista).
- **Una página interna** (Servicios, Metodología, Contacto, plantillas de servicio, micrositio, artículo…):
  *Páginas → la página → Tipografía (fuente y tamaño)*. **Páginas nuevas**: grupo *Tipografía*.

Campos: *Fuente de los títulos*, *Tamaño de los títulos* (50–200 %), *Fuente de los textos*, *Tamaño de los
textos* (60–180 %; párrafos, botones, etiquetas y listas). «Igual que el tema» y 100 % (botón **Normal**) dejan
la tipografía global. Lo de la sección manda sobre lo de la página. Las fuentes de Google se cargan solas.

## 5k. SEO (estilo Yoast) con autocompletado por IA
Menú **SEO** del CMS:
- **Páginas y análisis**: todas las páginas con su semáforo de **SEO** y **legibilidad**, si se indexan y su frase
  clave. **Optimizar** abre el editor de la página. El botón **Autocompletar con IA las páginas sin frase clave**
  rellena solo los campos vacíos de esas páginas.
- **Editor de página**:
  - **Frase clave objetivo** y **frases relacionadas**; marca de **contenido esencial** (cornerstone).
  - **Vista previa de Google** (escritorio/móvil), **título SEO** con variables (`%%titulo%%`, `%%sitio%%`,
    `%%sep%%`, `%%sufijo%%`, `%%frase%%`, `%%anio%%`) y barra de longitud en píxeles, **meta descripción** con barra de caracteres.
  - **Redes sociales**: título, descripción e imagen para Facebook/LinkedIn y para X, con vista previa.
  - **Avanzado**: permitir indexar, seguir enlaces, URL canónica y tipo de datos estructurados (Schema).
  - **Análisis SEO** (frase clave en título, descripción, URL, introducción, subtítulos y textos alternativos;
    densidad; longitud; enlaces internos y externos…), **legibilidad** (frases y párrafos largos, voz pasiva,
    conectores, índice Fernández Huerta) y **sugerencias de enlaces internos**.
  - **Autocompletar con IA**: lee el contenido de la página y propone frase clave, frases relacionadas, título,
    meta descripción y textos para redes, además de consejos. Revisas las propuestas, marcas las que quieres y pulsas
    **Aplicar**. Usa *Workers AI* de Cloudflare (no necesita clave); si no está disponible, usa un análisis automático
    del texto.
- **Redirecciones**: de una URL antigua a una nueva (301, 302, 307, 308 o 410 «eliminada»), con comodín `*` y un
  probador de URL.
- **Ajustes globales** (*Ajustes → SEO*): indexación del sitio, sufijo y separador del título, sitemap, reglas extra
  de robots.txt, imagen y usuario de X para redes, tipo de organización y datos para Schema, y códigos de verificación
  de Google Search Console y Bing.
- El sitio genera solo `/sitemap.xml` y `/robots.txt`, y añade datos estructurados (Organization, WebSite, WebPage,
  BreadcrumbList; Service y FAQPage en soluciones; Article en artículos). Los cambios se aplican al **Publicar**.

## 5l. Idiomas: sitio en español e inglés (menú «Idiomas»)

El sitio se edita **en español** y se publica también **en inglés** en `/en/…` con las mismas direcciones. Por ejemplo, `/servicios/sitios-web.html` en inglés es `/en/servicios/sitios-web.html`.

- **Selector de idioma.** En la cabecera aparece el botón **ES / EN** y también en el menú desplegable. Al pulsarlo se abre la misma página en el otro idioma.
- **Activar o desactivar.** En **Idiomas** hay dos interruptores:
  - **Publicar la versión en inglés:** si lo apagas, las páginas `/en/` dejan de existir y Google deja de verlas.
  - **Mostrar el selector ES / EN:** oculta solo el botón; las páginas siguen existiendo.
- **Reemplazar una traducción.**
  1. Busca el texto en español o en inglés, o filtra por página.
  2. Escribe tu versión en el campo **EN**. Queda marcada como «Corregida a mano».
  3. Pulsa **Publicar**.
- **Vista previa.** Los botones de lugar de cada texto (por ejemplo «Servicio · Sitios web») abren esa página en inglés con el borrador. «Ver el borrador en inglés» abre la portada.
- **Textos nuevos o cambiados.** Si editas un texto en español, aparece como **«Sin traducir»**. Mientras tanto, la página en inglés lo muestra en español. Tienes dos opciones:
  - pulsar **IA** en esa fila;
  - pulsar **«Traducir con IA los N que faltan»**. Esta opción no toca lo corregido a mano.

  La traducción con IA usa Workers AI de Cloudflare: no necesita claves y solo funciona en el sitio publicado.
- **Textos de la interfaz.** Botones, avisos y formularios ya vienen traducidos («Predeterminada»). Si cambias uno, puedes volver al original con **Restablecer**.
- **Reglas al traducir.** Respeta los `*asteriscos*` (palabra destacada) y el símbolo `|` (salto de línea en títulos).
- **Limpiar traducciones sin uso.** Borra las traducciones de textos en español que ya no existen.
- **SEO.** Cada página en inglés incluye:
  - `lang="en"`;
  - su propia URL canónica;
  - las etiquetas `hreflang` hacia la versión en español;
  - su entrada en `sitemap.xml`.

  Los títulos y descripciones SEO también se traducen desde **Idiomas**.
- **Qué queda en español:**
  - los correos que recibe el equipo (cotizaciones, mensajes y comentarios);
  - las publicaciones del radar de noticias, que llegan de fuentes externas.

## 5m. Google Analytics, Tag Manager y panel «Analítica» (estilo Site Kit)
**Etiquetas del sitio** (*Ajustes → Google Analytics y Tag Manager*): ID de medición `G-…`, contenedor de
Google Tag Manager `GTM-…` (opcional) y otras etiquetas de Google (`AW-` de Google Ads, `GT-`, `DC-`, separadas
por comas). Activa las etiquetas, guarda y publica. Todas se cargan solo si el visitante acepta «Estadísticas»
en la barra de cookies (modo de consentimiento); la publicidad personalizada queda siempre desactivada. Si
dejas activados los eventos, el sitio envía `generate_lead` (cotizador, formulario de contacto y WhatsApp) y
`contact` (clics en WhatsApp, correo o teléfono), también al `dataLayer` de Tag Manager. Si tu contenedor de
Tag Manager ya incluye la etiqueta de Analytics, deja vacío el ID `G-` para no contar las visitas dos veces.

**Modo rápido: solo con el ID (sin Google Cloud).** En *Analítica → Panel* pega tu **ID de medición** `G-…`
(Google Analytics → Administrar → Flujos de datos → tu web) y pulsa *Guardar ID*; luego **Publica**. Con eso:
1. Se instala la etiqueta de Google en todas las páginas (Google Analytics empieza a recibir datos).
2. Debajo ves al instante gráficos tipo Site Kit medidos por el propio CMS: visitas (sesiones), visitantes
   nuevos, vistas de página, páginas por visita (con comparación y gráfico diario), *Todo el tráfico* por canal
   (directo, búsqueda orgánica, redes sociales, referencias, correo, campañas, asistentes de IA), buscadores
   (Google, Bing, ChatGPT…), fuentes, páginas más vistas y de entrada, dispositivos, países, navegadores y
   sistemas. Sin cookies de terceros y solo para quien acepta «Estadísticas». Son cifras muy parecidas a las de
   Google, pero no idénticas. El país solo se conoce en Cloudflare o si tu dominio en Hostinger pasa por Cloudflare.
3. **Cifras exactas de Google sin Google Cloud** (opcional): crea un informe gratuito en
   [Looker Studio](https://lookerstudio.google.com) con tu propiedad de GA4 → *Compartir → Insertar informe →
   Habilitar inserción* → copia la URL y pégala en la tarjeta *Informe de Google Analytics*. Se muestra dentro
   del CMS. Para verlo hay que tener sesión en Google con acceso al informe (o compartirlo por enlace).

Google no entrega sus datos a otra web solo con el ID de propiedad: por eso existen estas dos vías sin pasos
técnicos. La conexión completa (*Conexión y ajustes*) sigue disponible como opción avanzada.

**Panel Analítica conectado** (menú **Analítica**, permiso «Ajustes del sitio»): un resumen como el de Site Kit para
WordPress, sin salir del CMS.
- **Resumen**: usuarios, usuarios nuevos, sesiones, vistas, tasa de interacción, duración media, eventos clave y
  rebote, comparados con el periodo anterior (7, 14, 28 o 90 días), gráfico diario (haz clic en una métrica
  para verla) y **tiempo real** (se actualiza cada minuto).
- **Tráfico**: canales, dispositivos, fuente/medio, países y ciudades.
- **Contenido**: páginas más vistas y páginas de entrada (exportables a CSV).
- **Conversiones**: cuántas veces ocurrieron `generate_lead` y `contact`, con botón **Marcar como evento clave**.
- **Búsqueda** (Search Console): clics, impresiones, CTR, posición media, búsquedas y páginas principales,
  **inspección de URL** (¿está indexada?) y **envío del sitemap** a Google.
- **Velocidad**: PageSpeed Insights (Core Web Vitals reales y de laboratorio, oportunidades de mejora).
- **Acciones**: atajos a Analytics, tiempo real, eventos, Search Console, Tag Assistant, resultados enriquecidos
  y PageSpeed. Además, la **medición propia del CMS** (contador anónimo sin cookies) sirve de referencia.

**Conectar Google** (*Analítica → Conexión y ajustes*), igual que Site Kit: inicias sesión y eliges la propiedad.
Google no entrega datos solo con el número de propiedad: siempre exige iniciar sesión. Site Kit usa una app que
Google aprobó para WordPress; aquí usas una app propia que se crea **una sola vez**:
1. **App de Google (una vez, ~5 minutos)**. En Google Cloud crea un proyecto y activa *Analytics Data*,
   *Analytics Admin*, *Search Console* y *Tag Manager API*. En *Google Auth Platform* configura la pantalla de
   consentimiento (tipo «Externo») y pulsa **Publicar app** (en producción; si queda «en prueba», la conexión
   caduca a los 7 días). En *Clientes* crea un cliente de tipo «Aplicación web» y, en «URIs de redireccionamiento
   autorizados», pega la dirección que muestra el CMS (`https://TU-DOMINIO/api/google/callback`; agrega una por
   cada dominio desde el que abras el CMS). Pega en el CMS el ID de cliente y el secreto: el secreto se guarda
   solo en el servidor y no vuelve al navegador.
2. **Iniciar sesión con Google**: elige la cuenta que administra Analytics y marca todas las casillas. Si aparece
   «Google no verificó esta app», es normal (la app es tuya): *Configuración avanzada → Ir a …*.
3. **Elige la propiedad** (aparece con su número; también puedes escribirlo) y el sitio de Search Console. Si el
   sitio aún no tiene ID `G-`, se completa solo con el flujo web de esa propiedad.
4. **Etiquetas**: confirma el ID `G-` y, si usas Tag Manager, elige el contenedor (**Usar este contenedor**).
   Guarda y publica.

No hace falta agregar ningún correo en Analytics ni en Search Console. **Desconectar** revoca el acceso en tu
cuenta de Google y conserva la app y las etiquetas. Como **método alternativo** (avanzado) sigue disponible la
cuenta de servicio con clave JSON; si Analytics rechaza su correo («no coincide con ninguna cuenta de Google»),
usa el inicio de sesión.

Notas: GA solo cuenta a quien acepta cookies, por eso sus cifras suelen ser menores que la medición propia.
Search Console muestra datos con 2–3 días de retraso. Los accesos de Google no se incluyen en la exportación
de migración: si cambias de hosting, agrega la nueva URI de redirección en tu cliente de Google, vuelve a pegar
las credenciales y a iniciar sesión.

## 5n. Protección anti-spam (menú «Protección anti-spam»)

Los comentarios, el formulario de contacto y el cotizador pasan por un **escudo de varias capas**. Funciona solo, sin casillas molestas para tus clientes:

1. **Trampa oculta**: un campo invisible para las personas que los robots suelen rellenar.
2. **Verificación invisible**: cuando alguien empieza a escribir, el navegador resuelve un pequeño cálculo en segundo plano. El envío lleva un código firmado por el servidor que **solo sirve una vez** y caduca. No usa cookies ni datos personales.
3. **Tiempo mínimo**: si el formulario se envía en menos de 3 segundos (ajustable), es un robot.
4. **Límites por IP**: 5 comentarios y 5 mensajes cada 10 minutos, 8 cotizaciones por hora. Además, las visitas de las estadísticas se cuentan como máximo 300 por hora por IP.
5. **Mensajes repetidos**: el mismo texto del mismo correo en 24 horas va a cuarentena.
6. **Reglas de contenido**: demasiados enlaces, enlaces en el nombre, código HTML, vocabulario típico de spam (casino, fármacos, adultos, «SEO services»…), textos en otros alfabetos y correos desechables (yopmail, mailinator…).
7. **Tus listas de bloqueo**: palabras, correos o dominios (`@dominio.com`) e IP (`203.0.113.*`), una por línea.
8. **Cloudflare Turnstile (opcional)**: una capa extra gratuita de Cloudflare.

**Qué pasa con cada envío detenido**

- **Bloqueado**: la persona ve «enviado», pero no se guarda nada ni te llega correo. Esto pasa con la trampa, un código falso o reutilizado, tus listas de bloqueo o Turnstile fallido.
- **En cuarentena**: se guarda en la carpeta **Spam** de Mensajes, Comentarios o Cotizador, **sin enviar ningún correo**. Así nadie puede usar tu cotizador para mandar correos a terceros. Si algo legítimo cae ahí, pulsa **«No es spam»** o cambia su estado.

**El panel** muestra los intentos detenidos por día, por formulario y por motivo, junto con el registro de los últimos intentos. Desde el registro puedes **«Bloquear IP»** o **«Bloquear correo»** con un clic: se añade a la lista y se aplica al **publicar**. En los correos de Gmail, Outlook y similares se bloquea la dirección exacta, nunca el dominio completo.

**Turnstile paso a paso** (opcional):

1. Entra en dash.cloudflare.com → **Turnstile** → **Add widget**.
2. Escribe el dominio de tu sitio y elige el modo **Managed**.
3. Copia la **Site Key** en el panel y publica.
4. Pega la **Secret Key** y pulsa **Guardar clave**. La clave secreta se guarda solo en el servidor, nunca se muestra de nuevo y no sale en las exportaciones.

Si Cloudflare no responde, el envío no se castiga y las demás capas siguen protegiendo.

**Ajustes recomendados**: deja todo activado. Si recibes clientes que escriben en otro alfabeto, desactiva «Marcar textos escritos en otros alfabetos». Si un robot insiste, sube la dificultad a 16 o activa Turnstile.

## 5o. Mailing: campañas, contactos y plantillas de correo (menú «Mailing»)

**Campañas** (Mailing → Campañas → «Nueva campaña»):

1. Escribe el **asunto**, el **texto de vista previa** y, si quieres, el **nombre del remitente**. Puedes personalizarlos con `{nombre}`.
2. Arma el correo con el **editor visual de bloques**:
   - Bloques disponibles: cabecera, título, texto, imagen, imagen + texto, botón, separador, espacio, pie y HTML libre.
   - Para añadir un bloque, haz clic en él o arrástralo a «Estructura».
   - Haz clic en cualquier parte de la vista previa para editar ese bloque en el panel derecho: textos, colores, tamaños, alineación, enlaces e imágenes de la biblioteca.
   - El ojo oculta un bloque sin borrarlo.
   - Para reordenar, arrastra los bloques en «Estructura» o usa las flechas.
   - El botón del celular muestra cómo se ve en móvil.
3. Elige los **destinatarios**: todos los contactos activos, o solo los que vienen del cotizador, del formulario de contacto, de los comentarios, de los añadidos a mano o de los importados. También puedes filtrar por etiquetas.
4. Usa **«Enviar prueba»** para recibirla en tu correo y después **«Enviar campaña»**.
   - El envío se hace por lotes y sigue en segundo plano.
   - En Hostinger avanza mientras la pantalla de Mailing está abierta, con el cron o con las visitas al sitio.
   - La pantalla de la campaña muestra el avance, los enviados, las aperturas (aproximadas), los errores y la lista de destinatarios. Puedes pausar, reanudar o duplicar la campaña.

**Contactos** (Mailing → Contactos):

- Se reúnen solos desde el cotizador, el formulario de contacto y los comentarios. Los mensajes marcados como spam no entran.
- Puedes **añadir**, **editar** (nombre, etiquetas, baja), **importar un CSV** (correo, nombre, etiquetas) y **exportar**.
- **Consentimiento:** envía campañas solo a personas que aceptaron recibir tus correos.
  - Cada campaña incluye siempre el enlace **«Darme de baja»**. Si quitas el pie, el enlace se añade igual.
  - También lleva la cabecera de baja con un clic que usan Gmail y Outlook.
  - Quien se da de baja no vuelve a recibir campañas, aunque vuelva a escribir por el sitio. Sí sigue recibiendo las respuestas a sus cotizaciones o mensajes.
  - Los correos no se comparten con terceros: solo se usan para enviar.

**Plantillas del cotizador** (Mailing → Plantillas del cotizador):

- Hay tres plantillas, que se editan con el mismo editor de bloques: **Estimación al cliente**, **Propuesta final al cliente** y **Aviso al equipo**.
- El bloque **«Detalle de la cotización»** inserta el precio, las opciones elegidas, el IVA, el anticipo y la mensualidad. El bloque **«Nota del equipo»** inserta la nota que escribes al enviar la propuesta final.
- Variables disponibles: `{nombre}`, `{email}`, `{telefono}`, `{empresa}`, `{mensaje}`, `{numero}`, `{precio}`, `{dias}`, `{anticipo}`, `{sitio}`, `{correo_sitio}`, `{telefono_sitio}`, `{whatsapp}` y `{enlace_cms}`.
- «Ver con datos reales» usa la última cotización recibida. Si apagas «Usar esta plantilla», vuelve el diseño integrado de siempre.
- Las plantillas se guardan en la base de datos y se aplican de inmediato: no hace falta «Publicar».

**Envío:**

- En Cloudflare se necesita `RESEND_API_KEY`. Las campañas se mandan en lotes de 40 con la API de lotes de Resend.
- En Hostinger se usa Resend si está configurado. Si no, se usa `mail()` del hosting, de 15 en 15.
- Revisa los límites diarios de tu plan de Resend o de Hostinger antes de enviar a listas grandes.
- Imágenes: para la mejor compatibilidad con Outlook usa JPG o PNG de la biblioteca.

**Cotizador — ocultar opciones con el ojo:** en Cotizador → Precios, pasos y textos, cada paso, pregunta y opción tiene un ojo. Ciérralo para ocultar ese elemento del cotizador sin borrarlo. Tampoco cuenta en el precio. Ábrelo para volver a incluirlo. Se aplica al publicar.

## 5e. Cotizador de sitios web (botón «Cotizador» del menú)
Página `/cotizador.html` («Cotiza tu proyecto»). El primer paso muestra las 7 soluciones web (se pueden elegir varias) y
las preguntas siguientes se adaptan a lo elegido. Con *Mostrar el precio al terminar* y *estimación en vivo* desactivados
(configuración actual), **el cliente no ve precios en la página**: recibe la cotización detallada solo por correo. Antes: el cliente responde 5 pasos (proyecto, diseño, contenidos y funciones, SEO y
mantenimiento, objetivos y plazo) y en el 6.º deja sus datos. Ve una **estimación en vivo** mientras responde y, al
final, el **resultado con el detalle**, el IVA, el anticipo y la mensualidad, con botón **Descargar PDF**. La
estimación se le envía por correo y al equipo le llega un aviso.

**CMS → Cotizador → Precios, pasos y textos** (con vista previa en vivo; se aplica al pulsar **Publicar**):
- *Precios y cálculo*: moneda, IVA, mostrar rango o valor exacto (± %), redondeo, inversión mínima, anticipo,
  validez, mostrar u ocultar el precio de cada opción y activar o desactivar el cotizador.
- *Pasos, preguntas y precios*: añadir, ordenar o pausar pasos, preguntas y opciones. Cada opción tiene un **valor** y
  un **tipo**: suma fija, porcentaje (recargo o, en negativo, descuento), mensual o sin costo. Las preguntas pueden ser
  de una o varias respuestas, obligatorias u opcionales y **condicionales** («mostrar solo si *tipo* es *tienda*»;
  con `!landing` se muestra cuando NO es landing).
- *Correos*: asunto, introducción y pie del correo de estimación y de la propuesta final, botón y a quién avisar.
- *Textos de la página*: encabezado, botones, panel lateral, «Qué incluye», resultado y SEO.

Fórmula: (suma de valores fijos) × (1 + suma de porcentajes) → inversión mínima → redondeo. IVA y mensualidades aparte.
El precio oficial siempre lo calcula el servidor con los precios publicados (no se puede manipular desde el navegador).

**CMS → Cotizador → Cotizaciones recibidas**: todas las cotizaciones (número COT-año-0001), con búsqueda, estados
(nueva, contactado, propuesta enviada, aceptada, rechazada) y exportación a CSV. En cada una puedes **ajustar el
precio final**, escribir un mensaje para el cliente, ver la vista previa del correo y pulsar **Enviar al cliente por
correo**. Si el correo aún no está configurado, el botón **Abrir en mi correo** prepara el mensaje en tu Gmail.

**Para que los correos lleguen a los clientes** (una sola vez): crea una cuenta en resend.com, **verifica tu dominio**
y añade en Cloudflare el secreto `RESEND_API_KEY` y la variable `MAIL_FROM` (p. ej. `Elemente <hola@tudominio.com>`).
Sin dominio verificado, Resend solo entrega correos a la cuenta dueña de Resend. Sin la clave, las cotizaciones se
guardan igual y el cliente ve su resultado en pantalla.

## 6. Configuración técnica opcional (Cloudflare)
En *Cloudflare → Workers → elemente-website → Settings → Variables and Secrets*:

| Nombre | Tipo | Para qué |
| --- | --- | --- |
| `RESEND_API_KEY` | Secreto | **Correos del cotizador al cliente**, **resumen diario del radar a las 10:00**, enlaces de recuperación y avisos de mensajes/comentarios por correo (cuenta gratuita en resend.com). |
| `MAIL_FROM` | Variable | Remitente, p. ej. `Elemente <hola@tudominio.com>` (dominio verificado en Resend). Por defecto `onboarding@resend.dev`. |
| `ADMIN_RESET_KEY` | Secreto | Clave de emergencia (mín. 12 caracteres) que sirve como código de recuperación. |
| `SITE_URL` | Variable | Dominio definitivo (`https://…`) para canonical y Open Graph. |

## 7. Notas
- El contenido del CMS vive en Cloudflare (Durable Object con SQLite). Se creó solo en el primer despliegue; no hay bases de datos que mantener.
- Editar `src/content.json` en el repositorio **no** cambia el sitio publicado: el CMS es la fuente de verdad. Ese archivo es el «diseño original» que puedes recuperar en *Copias y revisiones*.
- Si el almacenamiento fallara, el Worker sirve automáticamente la versión estática de `public/`.
