/* Elemente CMS — esquemas de edición.
   Cada campo: { key, label, type, help, ... }. Tipos: text, textarea, title,
   number, range, color, toggle, select, image, icon, link, strings, list,
   group, service, services, tags, font, code, slug, radio. */

const T = (key, label, help, extra = {}) => ({ key, label, type: 'text', help, ...extra });
const TA = (key, label, help, extra = {}) => ({ key, label, type: 'textarea', help, ...extra });
const TI = (key, label = 'Título', help = 'Escribe *entre asteriscos* la parte que se mostrará en cursiva y color de acento.') => ({ key, label, type: 'title', help });
const IMG = (key, label = 'Imagen', help) => ({ key, label, type: 'image', help });
const LINK = (key, label = 'Enlace', help) => ({ key, label, type: 'link', help });
const TOG = (key, label, help) => ({ key, label, type: 'toggle', help });
const NUM = (key, label, min, max, step = 1, help, unit = '') => ({ key, label, type: 'range', min, max, step, help, unit });
const SEL = (key, label, options, help) => ({ key, label, type: 'select', options, help });
const THEME = SEL('theme', 'Fondo de la sección', [['dark', 'Oscuro'], ['light', 'Claro']], 'Al desplazarse, toda la página cambia suavemente a este tono.');
const NUMBER = T('num', 'Número', 'Numeración editorial (01, 02…). Opcional.', { short: true });
const EYEBROW = T('eyebrow', 'Antetítulo', 'Texto pequeño en mayúsculas sobre el título.');
const ANCHOR = T('id', 'Ancla (ID)', 'Permite enlazar a esta sección con #ancla. Solo letras, números y guiones.', { short: true, slug: true });

/* Tipografía propia de una sección o página (vacío = la del tema, en Apariencia → Tipografía) */
const TYPO_FIELDS = [
  { key: 'headFont', label: 'Fuente de los títulos', type: 'font', allowEmpty: true, emptyLabel: 'Igual que el tema' },
  NUM('headSize', 'Tamaño de los títulos', 50, 200, 5, '100 % = tamaño normal del tema.', ' %'),
  { key: 'textFont', label: 'Fuente de los textos', type: 'font', allowEmpty: true, emptyLabel: 'Igual que el tema' },
  NUM('textSize', 'Tamaño de los textos', 60, 180, 5, 'Párrafos, botones, etiquetas y listas.', ' %'),
].map((f) => (f.type === 'range' ? { ...f, default: 100 } : f));
export const TYPO = { key: 'typo', type: 'group', label: 'Tipografía', fields: TYPO_FIELDS };
export const TYPO_GROUP = { title: 'Tipografía (fuente y tamaño)', fields: [{ type: 'html', html: 'Cambia la fuente y el tamaño solo aquí. Déjalo en «Igual que el tema» y 100 % para usar la tipografía global de Apariencia.' }, TYPO] };

/* ---------- secciones del constructor ---------- */
export const SECTION_DEFS = {
  skybox: {
    label: 'Sky Box 3D (universo)', icon: 'layers', desc: 'Diorama 3D con estrellas, ondas, cubos flotantes, el ojo de Elemente y tus soluciones. Se inclina con el mouse y se acerca con el scroll.',
    fields: [NUMBER, EYEBROW, TI('title'), TA('text', 'Texto'), T('buttonLabel', 'Texto del botón'), LINK('buttonHref', 'Enlace del botón'), T('frameLabel', 'Texto del marco'), T('hint', 'Indicación superior'), ANCHOR],
    defaults: () => ({ type: 'skybox', eyebrow: 'Universo Elemente', title: 'Tu negocio en *otra dimensión.*', buttonLabel: 'Cotiza tu proyecto', buttonHref: 'cotizador.html' }),
  },
  heatmap: {
    label: 'Mapa de calor interactivo', icon: 'activity', desc: 'Página de ejemplo con un mapa de calor que reacciona al cursor (colores de Elemente).',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), TA('text', 'Texto'), { key: 'points', label: 'Puntos', type: 'strings', addLabel: 'Añadir punto' }, T('buttonLabel', 'Texto del botón'), LINK('buttonHref', 'Enlace del botón'), T('liveLabel', 'Etiqueta «en vivo»'), T('lowLabel', 'Leyenda: poca atención'), T('highLabel', 'Leyenda: mucha atención'), ANCHOR],
    defaults: () => ({ type: 'heatmap', theme: 'dark', eyebrow: 'Diseño basado en datos', title: 'Diseñamos donde *miran tus clientes.*', buttonLabel: 'Cotiza tu proyecto', buttonHref: 'cotizador.html' }),
  },
  webhero: {
    label: 'Portada de ventas', icon: 'rocket', desc: 'Titular con palabra que rota (tus soluciones), dos botones, sellos de confianza e ilustración. Tres estilos visuales.',
    fields: [
      SEL('variant', 'Estilo visual', [['devices', 'Dispositivos: ilustración que cambia con cada solución'], ['mosaic', 'Mosaico: todas las soluciones a la vista'], ['type', 'Tipográfico: titular gigante y botones de soluciones']]),
      T('kicker', 'Etiqueta superior', 'Ej.: Respuesta en menos de 24 horas'),
      TI('title', 'Titular (antes de la palabra que rota)'),
      { key: 'words', label: 'Palabras que rotan', type: 'strings', addLabel: 'Añadir palabra', help: 'Vacío = los nombres cortos de tus servicios, en orden.' },
      NUM('interval', 'Segundos por palabra', 1.2, 8, 0.2, '', 's'),
      TA('text', 'Texto'),
      T('ctaLabel', 'Botón principal'), LINK('ctaHref', 'Enlace del botón principal'),
      T('ctaLabel2', 'Botón secundario'), T('ctaHref2', 'Enlace del botón secundario', 'Escribe «whatsapp» para abrir WhatsApp con el mensaje de abajo.'), TA('waMessage', 'Mensaje de WhatsApp'),
      { key: 'trust', label: 'Sellos de confianza', type: 'strings', addLabel: 'Añadir sello' },
      T('chipText', 'Aviso flotante (estilo Dispositivos)'),
      T('windowLabel', 'Rótulo de la ventana (estilo Creative Lab)', 'Ej.: https://elemente.lab/soluciones'),
      { key: 'notes', label: 'Notas técnicas sobre la ilustración (Creative Lab)', type: 'strings', addLabel: 'Añadir nota', help: 'Hasta 3 etiquetas con línea y nodo, estilo laboratorio.' },
      { type: 'html', html: '<strong>Fondo del banner</strong> · Sube una imagen o un video en bucle (MP4 sin audio, máx. 12 MB) para el fondo de la portada.' },
      SEL('bgType', 'Fondo', [['', 'Sin fondo (color del estilo)'], ['image', 'Imagen de fondo'], ['video', 'Video en bucle']]),
      { ...IMG('bgImage', 'Imagen de fondo', 'Recomendado: 1920 × 1080 px o más, en WebP o JPG.'), when: (s) => s.bgType === 'image' },
      { key: 'bgVideo', label: 'Video de fondo', type: 'video', help: 'MP4 (H.264), 1280–1920 px, sin audio, 6–15 s que empalmen bien. Se reproduce en silencio y en bucle.', when: (s) => s.bgType === 'video' },
      { ...IMG('bgPoster', 'Imagen mientras carga el video', 'Se muestra antes de que el video arranque, con «ahorro de datos» y a quien prefiere menos movimiento.'), when: (s) => s.bgType === 'video' },
      { ...NUM('bgOverlay', 'Oscurecer el fondo', 0, 95, 5, 'Sube el valor si el texto se lee con dificultad.', '%'), when: (s) => !!s.bgType },
      { ...SEL('bgPosition', 'Encuadre', [['center', 'Centro'], ['top', 'Arriba'], ['bottom', 'Abajo'], ['left', 'Izquierda'], ['right', 'Derecha']]), when: (s) => !!s.bgType },
      { ...NUM('bgSpeed', 'Velocidad del video', 0.25, 2, 0.05, '1 = velocidad normal.', '×'), when: (s) => s.bgType === 'video' },
      { ...TOG('bgMobile', 'Reproducir el video también en celulares', 'Si lo desactivas, en pantallas pequeñas solo se muestra la imagen de carga (ahorra datos).'), when: (s) => s.bgType === 'video' },
      ANCHOR],
    rerenderOn: ['bgType'],
    defaults: () => ({ type: 'webhero', bgType: '', bgOverlay: 55, bgPosition: 'center', bgSpeed: 1, bgMobile: true, variant: 'devices', kicker: 'Cotización gratis en 2 minutos', title: 'Creamos', words: [], text: 'Texto de apoyo.', ctaLabel: 'Cotiza tu proyecto', ctaHref: 'cotizador.html', ctaLabel2: 'Hablemos por WhatsApp', ctaHref2: 'whatsapp', trust: ['Diseño a medida', 'Respuesta en 24 h'] }),
  },
  solutions: {
    label: 'Soluciones (¿Qué necesitas?)', icon: 'grid', desc: 'Tarjetas de tus servicios con imagen, beneficios y botón «Cotizar». Los textos se editan en Contenido → Servicios; las imágenes, aquí mismo.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), { type: 'servicePhotos', label: 'Imágenes de las tarjetas', help: 'Haz clic en una imagen para cambiarla. Es la misma foto del encabezado de la página de cada servicio. Recomendado: 1600 × 1200 px o más.' }, TA('text', 'Texto lateral'), T('quoteLabel', 'Texto del botón Cotizar'), T('moreLabel', 'Texto del enlace a detalles'), T('helpLabel', 'Enlace «¿No sabes cuál?» (WhatsApp)'), TA('helpMessage', 'Mensaje de WhatsApp de ayuda'), ANCHOR],
    defaults: () => ({ type: 'solutions', theme: 'light', eyebrow: '¿Qué necesitas?', title: 'Soluciones que *venden por ti.*', quoteLabel: 'Cotizar', moreLabel: 'Ver detalles' }),
  },
  talk: {
    label: '¿Lo conversamos? (contacto)', icon: 'chat', desc: 'Invitación a conversar con WhatsApp, correo, teléfono y formulario de proyecto.',
    fields: [NUMBER, EYEBROW, TI('title'), TA('text', 'Texto'), { key: 'points', label: 'Beneficios', type: 'strings', addLabel: 'Añadir beneficio' }, T('waLabel', 'Botón de WhatsApp'), TA('waMessage', 'Mensaje de WhatsApp'), T('quoteLabel', 'Enlace al cotizador'), TOG('showForm', 'Mostrar formulario'), T('formTitle', 'Título del formulario'), T('formHint', 'Texto del formulario'), ANCHOR],
    defaults: () => ({ type: 'talk', eyebrow: 'Hablemos', title: '¿Lo conversamos *30 minutos?*', points: ['Diagnóstico gratuito'], showForm: true }),
  },
  hero: {
    label: 'Slider principal', icon: 'layers', desc: 'Diapositivas a pantalla completa con transición WebGL y textos animados.',
    fields: [
      NUM('autoplay', 'Duración de cada diapositiva', 3, 20, 1, 'Segundos antes de avanzar automáticamente.', 's'),
      NUM('transition', 'Velocidad de transición', 0.6, 3, 0.1, 'Duración del efecto líquido entre imágenes.', 's'),
      TOG('showCounter', 'Mostrar contador 01 / 06'),
      TOG('showBadge', 'Mostrar insignia giratoria'),
      T('badgeText', 'Texto de la insignia'),
      { key: 'slides', label: 'Diapositivas', type: 'list', addLabel: 'Añadir diapositiva', max: 12, itemLabel: (s, i) => `${String(i + 1).padStart(2, '0')} · ${s.label || 'Diapositiva'}`, itemThumb: 'image',
        fields: [IMG('image', 'Imagen de fondo'), T('label', 'Etiqueta', 'Aparece en la navegación del slider.'), TI('title', 'Titular'), TA('text', 'Texto'), T('ctaLabel', 'Botón principal'), LINK('ctaHref', 'Enlace del botón'), T('linkLabel', 'Enlace secundario'), LINK('linkHref', 'Destino del enlace secundario')],
        newItem: () => ({ image: 'vision', label: 'Nueva', title: 'Nuevo titular *destacado.*', text: '', ctaLabel: 'Conocer más', ctaHref: 'servicios.html', linkLabel: '', linkHref: '' }) },
    ],
    defaults: () => ({ type: 'hero', autoplay: 7, transition: 1.7, showCounter: true, showBadge: true, badgeText: 'Desliza para descubrir · Elemente ·', slides: [{ image: 'vision', label: 'Visión', title: 'Un titular *impactante.*', text: 'Texto de apoyo.', ctaLabel: 'Explorar', ctaHref: 'servicios.html' }] }),
  },
  marquee: {
    label: 'Cinta de texto', icon: 'menu', desc: 'Palabras gigantes en movimiento continuo que reaccionan al scroll.',
    fields: [{ key: 'words', label: 'Palabras', type: 'strings', addLabel: 'Añadir palabra' }, SEL('variant', 'Estilo', [['hero', 'Sólido sobre oscuro (con cursivas)'], ['outline', 'Contorno'], ['', 'Sólido']]), SEL('direction', 'Dirección', [[1, 'Hacia la izquierda'], [-1, 'Hacia la derecha']]), ANCHOR],
    defaults: () => ({ type: 'marquee', variant: 'outline', direction: 1, words: ['Estrategia', 'Diseño', 'Tecnología'] }),
  },
  manifesto: {
    label: 'Manifiesto', icon: 'pen', desc: 'Imagen en arco, titular, texto que se ilumina al hacer scroll y pilares.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), TA('text', 'Texto destacado', 'Se ilumina palabra por palabra al desplazarse.'), IMG('image'), T('imageAlt', 'Texto alternativo de la imagen'), T('caption', 'Pie de imagen'), NUM('pillarsCount', 'Pilares a mostrar', 0, 6, 1, 'Se toman de Contenido → Diferenciadores.'), T('buttonLabel', 'Texto del botón'), LINK('buttonHref', 'Enlace del botón'), ANCHOR],
    defaults: () => ({ type: 'manifesto', theme: 'light', title: 'Nuevo *manifiesto.*', text: 'Escribe aquí tu mensaje principal.', image: '/assets/images/brand-eye.webp', pillarsCount: 3 }),
  },
  divisions: {
    label: 'Divisiones de servicio', icon: 'briefcase', desc: 'Lista interactiva con imagen flotante. Las divisiones se editan en Contenido → Divisiones.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), TA('text', 'Texto lateral'), T('linkLabel', 'Texto del enlace'), LINK('linkHref', 'Destino del enlace'), ANCHOR],
    defaults: () => ({ type: 'divisions', theme: 'dark', title: 'Nuestros *servicios.*', linkLabel: 'Todos los servicios', linkHref: 'servicios.html' }),
  },
  explorations: {
    label: 'Galería horizontal', icon: 'grid', desc: 'Exploraciones del universo creativo con scroll horizontal fijado.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), TA('note', 'Nota'), NUM('count', 'Cantidad de tarjetas', 1, 12), T('endLabel', 'Texto del círculo final'), LINK('endHref', 'Destino del círculo final'), ANCHOR],
    defaults: () => ({ type: 'explorations', theme: 'dark', title: 'Universo *creativo.*', count: 5, endLabel: 'Ver todo', endHref: 'universo-creativo.html' }),
  },
  steps: {
    label: 'Proceso (pasos)', icon: 'activity', desc: 'Pasos con contador gigante sincronizado. Los pasos se editan en Contenido → Metodología.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), T('buttonLabel', 'Texto del botón'), LINK('buttonHref', 'Enlace del botón'), ANCHOR],
    defaults: () => ({ type: 'steps', theme: 'light', title: 'Cómo *trabajamos.*' }),
  },
  microsites: {
    label: 'Paneles de micrositios', icon: 'pages', desc: 'Paneles que se expanden al pasar el cursor.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), T('linkLabel', 'Texto del enlace'), ANCHOR],
    defaults: () => ({ type: 'microsites', theme: 'dark', title: 'Nuestros *universos.*', linkLabel: 'Entrar al universo' }),
  },
  lab: {
    label: 'Tarjetas 3D de servicios', icon: 'sparkles', desc: 'Tarjetas con inclinación 3D que enlazan a servicios.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), TA('text', 'Texto lateral'), { key: 'items', label: 'Tarjetas', type: 'list', addLabel: 'Añadir tarjeta', max: 6, itemLabel: (it, i, C) => ((C.services || []).find((s) => s.slug === it.service) || {}).short || `Tarjeta ${i + 1}`, itemThumb: 'image', fields: [{ key: 'service', label: 'Servicio', type: 'service' }, IMG('image', 'Imagen (opcional)')], newItem: () => ({ service: '', image: '' }) }, ANCHOR],
    defaults: () => ({ type: 'lab', theme: 'dark', title: 'Innovación *aplicada.*', items: [] }),
  },
  insights: {
    label: 'Últimos artículos', icon: 'pen', desc: 'Tarjetas con los artículos más recientes.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), NUM('count', 'Cantidad', 1, 12), T('linkLabel', 'Texto del enlace'), LINK('linkHref', 'Destino del enlace'), ANCHOR],
    defaults: () => ({ type: 'insights', theme: 'light', title: 'Ideas para *mirar más allá.*', count: 3, linkLabel: 'Ver todo', linkHref: 'insights.html' }),
  },
  cta: {
    label: 'Llamada a la acción', icon: 'rocket', desc: 'Titular grande con botón circular magnético.',
    fields: [TOG('useGlobal', 'Usar la llamada global', 'Desactiva para escribir un texto propio en esta sección. La global se edita en Ajustes → Llamada a la acción.'), THEME, T('kicker', 'Antetítulo'), TI('title'), TA('text', 'Texto'), T('buttonLabel', 'Texto del círculo'), LINK('href', 'Enlace'), ANCHOR],
    defaults: () => ({ type: 'cta', theme: 'light', useGlobal: true }),
  },
  banner: {
    label: 'Banner con imagen', icon: 'image', desc: 'Imagen a sangre con titular, texto y botones. Ideal para campañas.',
    fields: [IMG('image', 'Imagen de fondo'), T('imageAlt', 'Texto alternativo'), NUMBER, EYEBROW, TI('title'), TA('text', 'Texto'), T('buttonLabel', 'Botón'), LINK('buttonHref', 'Enlace del botón'), T('linkLabel', 'Enlace secundario'), LINK('linkHref', 'Destino secundario'),
      SEL('height', 'Altura', [['m', 'Media (60%)'], ['l', 'Grande (85%)'], ['full', 'Pantalla completa']]), SEL('align', 'Alineación', [['left', 'Izquierda'], ['center', 'Centrada']]), NUM('overlay', 'Oscurecer imagen', 0, 95, 5, 'Mejora la legibilidad del texto.', '%'), ANCHOR],
    defaults: () => ({ type: 'banner', image: 'stage', title: 'Un banner *memorable.*', text: 'Describe aquí tu campaña o novedad.', buttonLabel: 'Hablemos', buttonHref: 'contacto.html', height: 'l', align: 'left', overlay: 55 }),
  },
  text: {
    label: 'Texto', icon: 'type', desc: 'Titular y párrafos en dos columnas.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), { key: 'paragraphs', label: 'Párrafos', type: 'strings', multiline: true, addLabel: 'Añadir párrafo' }, T('buttonLabel', 'Botón (opcional)'), LINK('buttonHref', 'Enlace del botón'), ANCHOR],
    defaults: () => ({ type: 'text', theme: 'light', title: 'Un bloque de *texto.*', paragraphs: ['Escribe aquí tu contenido.'] }),
  },
  gallery: {
    label: 'Galería de imágenes', icon: 'image', desc: 'Cuadrícula de imágenes con pie opcional.',
    fields: [THEME, EYEBROW, TI('title'), NUM('columns', 'Columnas', 2, 4), { key: 'images', label: 'Imágenes', type: 'list', addLabel: 'Añadir imagen', itemLabel: (g, i) => g.caption || `Imagen ${i + 1}`, itemThumb: 'image', fields: [IMG('image'), T('caption', 'Pie de imagen'), T('alt', 'Texto alternativo')], newItem: () => ({ image: 'branding', caption: '' }) }, ANCHOR],
    defaults: () => ({ type: 'gallery', theme: 'dark', title: 'Galería', columns: 3, images: [{ image: 'branding' }, { image: 'packaging' }, { image: 'retail' }] }),
  },
  stats: {
    label: 'Cifras', icon: 'activity', desc: 'Números destacados. Usa solo datos reales y verificables.',
    fields: [THEME, EYEBROW, TI('title'), { key: 'items', label: 'Cifras', type: 'list', addLabel: 'Añadir cifra', max: 8, itemLabel: (it) => `${it.value || '—'} · ${it.label || ''}`, fields: [T('value', 'Valor', 'Ej.: 11, +40, 98%'), T('label', 'Descripción')], newItem: () => ({ value: '', label: '' }) }, ANCHOR],
    defaults: () => ({ type: 'stats', theme: 'dark', title: 'En *cifras.*', items: [{ value: '11', label: 'especialidades' }, { value: '6', label: 'divisiones' }] }),
  },
  quote: {
    label: 'Cita o testimonio', icon: 'chat', desc: 'Frase grande que se ilumina al hacer scroll.',
    fields: [THEME, EYEBROW, TA('text', 'Cita'), T('author', 'Autor'), T('role', 'Cargo o empresa'), ANCHOR],
    defaults: () => ({ type: 'quote', theme: 'dark', text: 'Una frase que inspire.', author: '' }),
  },
  faq: {
    label: 'Preguntas frecuentes', icon: 'chat', desc: 'Acordeón de preguntas y respuestas.',
    fields: [THEME, EYEBROW, TI('title'), { key: 'items', label: 'Preguntas', type: 'list', addLabel: 'Añadir pregunta', itemLabel: (q) => q.q || 'Pregunta', fields: [T('q', 'Pregunta'), TA('a', 'Respuesta')], newItem: () => ({ q: '', a: '' }) }, ANCHOR],
    defaults: () => ({ type: 'faq', theme: 'dark', title: 'Preguntas *frecuentes.*', items: [{ q: '¿Cómo empezamos?', a: 'Escríbenos y agendamos una conversación.' }] }),
  },
  projects: {
    label: 'Proyectos destacados', icon: 'briefcase', desc: 'Tarjetas de proyectos del portafolio (primero los destacados). Video al pasar el cursor.',
    fields: [THEME, NUMBER, EYEBROW, TI('title'), TA('text', 'Texto lateral'), NUM('count', 'Cantidad de proyectos', 1, 12), T('linkLabel', 'Texto del enlace'), LINK('linkHref', 'Destino del enlace'), ANCHOR],
    defaults: () => ({ type: 'projects', theme: 'dark', eyebrow: 'Proyectos destacados', title: 'Trabajo que *habla por sí solo.*', count: 3, linkLabel: 'Ver portafolio', linkHref: 'portafolio.html' }),
  },
  features: {
    label: 'Características con iconos', icon: 'star', desc: 'Tarjetas con icono, título y texto.',
    fields: [THEME, EYEBROW, TI('title'), TA('text', 'Texto lateral'), { key: 'items', label: 'Tarjetas', type: 'list', addLabel: 'Añadir tarjeta', itemLabel: (it) => it.title || 'Tarjeta', fields: [{ key: 'icon', label: 'Icono', type: 'icon' }, T('title', 'Título'), TA('text', 'Texto')], newItem: () => ({ icon: 'sparkles', title: '', text: '' }) }, ANCHOR],
    defaults: () => ({ type: 'features', theme: 'dark', title: 'Lo que *nos define.*', items: [{ icon: 'eye', title: 'Visión', text: 'Texto' }] }),
  },
};


const BLOCK_TYPES = [['image', 'Imagen'], ['gallery', 'Galería de imágenes'], ['video', 'Video'], ['mockup', 'Mockup con efecto (3D / giratorio)'], ['text', 'Texto'], ['quote', 'Cita'], ['stats', 'Cifras']];
const MOCKUPS = [['laptop', 'Laptop (pantalla)'], ['phone', 'Teléfono'], ['tablet', 'Tableta'], ['box', 'Caja / packaging 3D'], ['card360', 'Tarjeta que gira 360°'], ['layers', 'Capas con profundidad'], ['compare', 'Antes / después']];
const is = (...types) => (b) => types.includes(b.type);
const mk = (...styles) => (b) => b.type === 'mockup' && styles.includes(b.style || 'laptop');
const BLOCK_FIELDS = [
  { ...SEL('type', 'Tipo de bloque', BLOCK_TYPES) },
  { ...SEL('style', 'Tipo de mockup', MOCKUPS), when: is('mockup') },
  { ...SEL('effect', 'Efecto', [['', 'Sin efecto'], ['tilt', 'Inclinar con el cursor'], ['spin', 'Giro automático 360° (arrastrable)'], ['scroll', 'Animar al hacer scroll'], ['float', 'Flotar suavemente']], 'Caja y tarjeta siempre se pueden girar arrastrando. “Scroll” abre la laptop al desplazarse.'), when: (b) => b.type === 'mockup' && b.style !== 'compare' },
  { ...IMG('image', 'Imagen'), when: (b) => ['image', 'mockup'].includes(b.type), help: 'En mockups: pantalla, frente o “antes”.' },
  { ...IMG('image2', 'Segunda imagen'), when: mk('box', 'card360', 'layers', 'compare'), help: 'Reverso (caja/tarjeta), capa 2 o “después”.' },
  { ...IMG('image3', 'Tercera capa'), when: mk('layers') },
  { ...IMG('left', 'Lateral izquierdo'), when: mk('box') },
  { ...IMG('right', 'Lateral derecho'), when: mk('box') },
  { ...IMG('top', 'Tapa superior'), when: mk('box') },
  { key: 'video', label: 'Video en la pantalla (opcional)', type: 'video', when: mk('laptop', 'phone', 'tablet'), help: 'MP4 subido: se reproduce dentro del dispositivo.' },
  { key: 'src', label: 'Video', type: 'video', when: is('video') },
  { ...IMG('poster', 'Imagen de portada del video'), when: is('video') },
  { ...TOG('autoplay', 'Reproducción automática en silencio', 'Si lo desactivas se muestran los controles de reproducción.'), when: is('video') },
  { key: 'bg', label: 'Color de fondo del escenario', type: 'color', when: (b) => b.type === 'mockup' && b.style !== 'compare' },
  { ...SEL('size', 'Ancho', [['wide', 'Amplio'], ['full', 'A sangre (pantalla completa)'], ['contained', 'Contenido']]), when: is('image', 'video') },
  { ...NUM('columns', 'Columnas', 2, 4), when: is('gallery') },
  { key: 'images', label: 'Imágenes', type: 'list', addLabel: 'Añadir imagen', itemThumb: 'image', itemLabel: (g, i) => g.caption || `Imagen ${i + 1}`, fields: [IMG('image'), T('caption', 'Pie de imagen')], newItem: () => ({ image: 'branding', caption: '' }), when: is('gallery') },
  { ...TI('title', 'Título'), when: is('text') },
  { ...TA('text', 'Texto', 'Deja una línea en blanco para separar párrafos.', { rows: 5 }), when: is('text', 'quote') },
  { ...T('author', 'Autor'), when: is('quote') },
  { key: 'items', label: 'Cifras', type: 'list', addLabel: 'Añadir cifra', itemLabel: (it) => `${it.value || '—'} · ${it.label || ''}`, fields: [T('value', 'Valor'), T('label', 'Descripción')], newItem: () => ({ value: '', label: '' }), when: is('stats') },
  { ...T('caption', 'Pie / descripción'), when: is('image', 'video', 'mockup') },
];
const blockLabel = (b) => `${(BLOCK_TYPES.find(([k]) => k === b.type) || [, 'Bloque'])[1]}${b.type === 'mockup' ? ` · ${(MOCKUPS.find(([k]) => k === (b.style || 'laptop')) || [, ''])[1]}` : ''}${b.caption || b.title ? ` — ${String(b.caption || b.title).replace(/\*/g, '')}` : ''}`;

/* ---------- colecciones ---------- */
const FAQ = { key: 'faq', label: 'Preguntas frecuentes', type: 'list', addLabel: 'Añadir pregunta', itemLabel: (q) => q.q || 'Pregunta', fields: [T('q', 'Pregunta'), TA('a', 'Respuesta')], newItem: () => ({ q: '', a: '' }) };
/* Texto ampliado para buscadores: bloques con subtítulo (H2) y párrafos; admite enlaces [texto](ruta.html) */
const MORE_HELP = 'Deja una línea en blanco para separar párrafos. Enlaces: [texto](servicios/crm.html) para páginas del sitio o [texto](https://…) para otros sitios.';
const MORE = { key: 'more', label: 'Texto ampliado (SEO)', type: 'list', addLabel: 'Añadir bloque de texto', itemLabel: (b, i) => b.title || `Bloque ${i + 1}`, fields: [T('title', 'Subtítulo (H2)', 'Incluye la frase clave de la página en al menos un subtítulo.'), TA('text', 'Texto', MORE_HELP, { rows: 8 })], newItem: () => ({ title: '', text: '' }) };
const MORE_GROUP = { title: 'Texto ampliado (SEO)', fields: [MORE] };
const SEO = [T('seoTitle', 'Título SEO (opcional)', 'Si lo dejas vacío se usa el título.'), TA('seoDescription', 'Descripción SEO (opcional)', 'Aparece en Google. Ideal entre 120 y 160 caracteres.', { counter: 160 })];

export const COLLECTIONS = {
  projects: {
    label: 'Proyectos', singular: 'proyecto', icon: 'briefcase', route: (it) => `portafolio/${it.slug}.html`, titleKey: 'title', thumbKey: 'cover', subKey: 'subtitle', status: true,
    groups: [
      { title: 'Publicación', fields: [TOG('published', 'Publicado', 'Desactívalo para guardarlo como borrador: no aparecerá en el sitio.'), TOG('featured', 'Destacado', 'Aparece primero y en la portada (sección “Proyectos destacados”).')] },
      { title: 'Proyecto', fields: [T('title', 'Nombre del proyecto'), T('subtitle', 'Subtítulo'), { key: 'slug', label: 'URL', type: 'slug', prefix: 'portafolio/' }, T('client', 'Cliente'), T('year', 'Año', '', { short: true }), T('location', 'Ubicación', '', { short: true }), { key: 'categories', label: 'Categorías', type: 'tags', source: (C) => ((C.pages || {}).portafolio || {}).categories || [], help: 'Las categorías se editan en Páginas → Portafolio.' }, { key: 'services', label: 'Servicios aplicados', type: 'services' }, TA('summary', 'Resumen', 'Aparece en la tarjeta y se ilumina palabra por palabra en el caso.'), LINK('link', 'Enlace al proyecto en vivo (opcional)')] },
      { title: 'Portada', fields: [IMG('cover', 'Imagen de portada'), { key: 'coverVideo', label: 'Video de portada (opcional)', type: 'video', help: 'MP4: fondo del encabezado y se reproduce al pasar el cursor por la tarjeta.' }, { key: 'accent', label: 'Color de acento del caso', type: 'color', help: 'Tiñe botones y detalles de esta página.' }] },
      { title: 'Desafío y solución', fields: [TA('challenge', 'El desafío', '', { rows: 4 }), TA('solution', 'La solución', '', { rows: 4 })] },
      { title: 'Galería del caso (fotos, videos y mockups)', fields: [{ key: 'blocks', label: 'Bloques', type: 'list', addLabel: 'Añadir bloque', itemLabel: blockLabel, itemThumb: 'image', rerenderOn: ['type', 'style'], fields: BLOCK_FIELDS, newItem: () => ({ type: 'image', image: 'branding', size: 'wide', caption: '' }) }] },
      MORE_GROUP,
      { title: 'Resultados y créditos', fields: [{ key: 'results', label: 'Resultados', type: 'list', addLabel: 'Añadir resultado', itemLabel: (it) => `${it.value || '—'} · ${it.label || ''}`, fields: [T('value', 'Valor'), T('label', 'Descripción')], newItem: () => ({ value: '', label: '' }) }, { key: 'credits', label: 'Créditos', type: 'list', addLabel: 'Añadir crédito', itemLabel: (c) => `${c.role || 'Rol'} · ${c.name || ''}`, fields: [T('role', 'Rol'), T('name', 'Nombre')], newItem: () => ({ role: '', name: '' }) }] },
      { title: 'SEO', fields: SEO },
    ],
    newItem: () => ({ slug: `proyecto-${Date.now().toString(36)}`, title: 'Nuevo proyecto', subtitle: '', client: '', year: String(new Date().getFullYear()), location: '', categories: '', services: [], summary: '', cover: 'vision', coverVideo: '', accent: '', featured: false, published: false, link: '', challenge: '', solution: '', results: [], credits: [], blocks: [{ type: 'image', image: 'vision', size: 'full', caption: '' }] }),
  },
  services: {
    label: 'Servicios', singular: 'servicio', icon: 'briefcase', route: (it) => `servicios/${it.slug}.html`, titleKey: 'title', thumbKey: 'visual', subKey: 'short',
    groups: [
      { title: 'Identidad del servicio', fields: [T('title', 'Nombre completo'), T('short', 'Nombre corto', 'Se usa en menús y enlaces.'), { key: 'slug', label: 'URL', type: 'slug', prefix: 'servicios/' }, TA('desc', 'Resumen', 'Aparece en listados y tarjetas.'), TA('lead', 'Introducción del encabezado')] },
      { title: 'Venta y cotización', fields: [TA('outcome', 'Beneficio principal', 'Frase corta orientada al resultado (tarjetas de la portada).'), { key: 'points', label: 'Tres beneficios', type: 'strings', addLabel: 'Añadir beneficio' }, T('badge', 'Etiqueta (opcional)', 'Ej.: Más pedido'), T('quoteKey', 'Opción en el cotizador', 'Identificador de la opción del primer paso del cotizador (ej.: tienda). Con él, «Cotizar» abre el cotizador con este servicio marcado.', { short: true }), SEL('mock', 'Ilustración', [['', 'Automática'], ['web', 'Sitio web'], ['shop', 'Tienda en línea'], ['catalog', 'Catálogo en el celular'], ['landing', 'Landing page'], ['crm', 'CRM (embudo)'], ['erp', 'ERP (tablero)'], ['app', 'Web app']])] },
      { title: 'Imágenes', fields: [IMG('photo', 'Foto de la tarjeta', 'Fotografía de fondo de la tarjeta en la portada («¿Qué necesitas?») y del encabezado de la página del servicio. Encima flota la ilustración de la interfaz y un chip con el primer beneficio. Déjala vacía para mostrar solo la ilustración.'), T('photoAlt', 'Texto alternativo de la foto (opcional)'), TOG('photoPlain', 'Mostrar solo la imagen (sin la interfaz animada ni el chip encima)'), IMG('visual', 'Imagen principal'), IMG('heroImage', 'Imagen del encabezado (opcional)'), T('imageAlt', 'Texto alternativo del encabezado', 'Describe la imagen e incluye, si encaja, la frase clave de la página.'), IMG('valueImage', 'Imagen de “Valor para tu marca” (opcional)')] },
      { title: 'Contenido', fields: [TI('introTitle', 'Título del enfoque (opcional)'), { key: 'intro', label: 'Párrafos del enfoque', type: 'strings', multiline: true }, { key: 'caps', label: 'Capacidades', type: 'strings', addLabel: 'Añadir capacidad' }, { key: 'deliverables', label: 'Entregables', type: 'strings', addLabel: 'Añadir entregable' }, { key: 'steps', label: 'Pasos del proceso', type: 'strings', addLabel: 'Añadir paso' }, { key: 'value', label: 'Valor para tu marca', type: 'group', fields: [T('title', 'Título'), TA('text', 'Texto')] }, FAQ, { key: 'related', label: 'Servicios relacionados', type: 'services' }] },
      MORE_GROUP,
      { title: 'SEO', fields: SEO },
    ],
    newItem: (C) => ({ slug: `nuevo-servicio-${(C.services || []).length + 1}`, title: 'Nuevo servicio', short: 'Nuevo servicio', desc: '', lead: '', visual: 'vision', intro: [], caps: [], deliverables: [], steps: [], value: { title: '', text: '' }, faq: [], related: [] }),
  },
  explorations: {
    label: 'Exploraciones', singular: 'exploración', icon: 'grid', route: (it) => `exploraciones/${it.slug}.html`, titleKey: 'title', thumbKey: 'visual', subKey: 'tag',
    groups: [
      { title: 'Exploración', fields: [T('title', 'Título'), { key: 'slug', label: 'URL', type: 'slug', prefix: 'exploraciones/' }, T('tag', 'Categoría visible'), IMG('visual', 'Imagen'), TA('desc', 'Descripción'), TI('h2', 'Título del propósito'), { key: 'bullets', label: 'Puntos clave', type: 'strings' }] },
      { title: 'Relación y filtros', fields: [{ key: 'service', label: 'Servicio relacionado', type: 'service' }, { key: 'categories', label: 'Filtros del portafolio', type: 'tags' }] },
      MORE_GROUP,
    ],
    newItem: () => ({ slug: `exploracion-${Date.now().toString(36)}`, title: 'Nueva exploración', tag: 'BRANDING', visual: 'branding', desc: '', h2: 'Del concepto a las *posibilidades.*', bullets: [], service: '', categories: '' }),
  },
  microsites: {
    label: 'Micrositios', singular: 'micrositio', icon: 'pages', route: (it) => `micrositios/${it.slug}.html`, titleKey: 'title', thumbKey: 'visual', subKey: 'label',
    groups: [
      { title: 'Encabezado', fields: [T('label', 'Nombre corto', 'Se usa en menús y paneles.'), { key: 'slug', label: 'URL', type: 'slug', prefix: 'micrositios/' }, T('eyebrow', 'Antetítulo'), T('title', 'Titular'), TA('desc', 'Descripción'), IMG('visual', 'Imagen de portada')] },
      { title: 'Contenido', fields: [TI('h2', 'Título de introducción'), { key: 'intro', label: 'Párrafos', type: 'strings', multiline: true }, { key: 'steps', label: 'Pasos', type: 'list', addLabel: 'Añadir paso', itemLabel: (s) => s.title || 'Paso', itemThumb: 'image', fields: [T('title', 'Título'), TA('text', 'Texto'), IMG('image', 'Imagen (opcional)'), T('imageAlt', 'Texto alternativo (opcional)')], newItem: () => ({ title: '', text: '', image: '' }) }, IMG('space_visual', 'Imagen de aplicaciones'), T('apps_title', 'Título de aplicaciones'), { key: 'apps', label: 'Aplicaciones', type: 'strings' }, { key: 'service', label: 'Servicio relacionado', type: 'service' }] },
      MORE_GROUP,
    ],
    newItem: () => ({ slug: `universo-${Date.now().toString(36)}`, label: 'Nuevo', eyebrow: 'UNIVERSO ESPECIALIZADO', title: 'Nuevo universo', desc: '', visual: 'stage', h2: '', intro: [], steps: [], space_visual: 'events', apps_title: '', apps: [], service: '' }),
  },
  articles: {
    label: 'Artículos', singular: 'artículo', icon: 'pen', route: (it) => `insights/${it.slug}.html`, titleKey: 'title', thumbKey: 'visual', subKey: 'tag',
    groups: [
      { title: 'Artículo', fields: [T('title', 'Título'), { key: 'slug', label: 'URL', type: 'slug', prefix: 'insights/' }, T('tag', 'Categoría'), IMG('visual', 'Imagen destacada'), T('imageAlt', 'Texto alternativo de la imagen', 'Describe la imagen; si lo dejas vacío se usa el título del artículo.'), TA('intro', 'Entradilla')] },
      { title: 'Cuerpo', fields: [{ key: 'body', label: 'Bloques', type: 'list', addLabel: 'Añadir bloque', itemLabel: (b, i) => b.title || `Bloque ${i + 1}`, fields: [T('title', 'Subtítulo'), TA('text', 'Texto', MORE_HELP, { rows: 8 })], newItem: () => ({ title: '', text: '' }) }] },
      MORE_GROUP,
      { title: 'Opciones', fields: [{ key: 'service', label: 'Servicio relacionado', type: 'service' }, TOG('comments', 'Permitir comentarios'), ...SEO] },
    ],
    newItem: () => ({ slug: `articulo-${Date.now().toString(36)}`, title: 'Nuevo artículo', tag: 'IDEAS', visual: 'strategy', intro: '', body: [{ title: '', text: '' }], service: '', comments: true }),
  },
  divisions: {
    label: 'Divisiones', singular: 'división', icon: 'briefcase', titleKey: 'title', thumbKey: 'visual', subKey: 'desc', route: () => 'servicios.html',
    groups: [{ title: 'División', fields: [T('title', 'Nombre'), T('desc', 'Descripción'), IMG('visual', 'Imagen flotante'), { key: 'icon', label: 'Icono', type: 'icon' }, { key: 'links', label: 'Servicios incluidos', type: 'services' }] }],
    newItem: () => ({ title: 'Nueva división', desc: '', visual: 'vision', icon: 'sparkles', links: [] }),
  },
  methodology: {
    label: 'Metodología', singular: 'etapa', icon: 'activity', titleKey: 'title', subKey: 'text', route: () => 'metodologia.html',
    thumbKey: 'image',
    groups: [{ title: 'Etapa', fields: [T('title', 'Título'), TA('text', 'Descripción'), IMG('image', 'Imagen (opcional)', 'Se muestra en el proceso de la portada y en la página de metodología, con un chip del número de paso.'), T('imageAlt', 'Texto alternativo (opcional)')] }],
    newItem: () => ({ title: 'Nueva etapa', text: '', image: '' }),
  },
  differentiators: {
    label: 'Diferenciadores', singular: 'diferenciador', icon: 'star', titleKey: 'title', subKey: 'text', route: () => 'nosotros.html',
    groups: [{ title: 'Diferenciador', fields: [T('title', 'Título'), TA('text', 'Descripción'), { key: 'icon', label: 'Icono (opcional)', type: 'icon', allowEmpty: true }] }],
    newItem: () => ({ title: 'Nuevo', text: '' }),
  },
  customPages: {
    label: 'Páginas nuevas', singular: 'página', icon: 'page', route: (it) => `${it.slug}.html`, titleKey: 'title', thumbKey: 'image', subKey: 'slug', builder: true,
    groups: [
      { title: 'Página', fields: [T('title', 'Título'), { key: 'slug', label: 'URL', type: 'slug', prefix: '' }, TOG('published', 'Publicada', 'Si la desactivas, la página no será accesible.'), TOG('inFooter', 'Mostrar en el pie de página'), TOG('noindex', 'Ocultar a buscadores')] },
      { title: 'Encabezado', fields: [TOG('hideHero', 'Ocultar encabezado', 'Útil si empiezas con un slider o banner.'), T('kicker', 'Antetítulo'), TI('heroTitle', 'Titular (opcional)'), TA('lead', 'Introducción'), IMG('image', 'Imagen del encabezado (opcional)')] },
      { title: 'SEO', fields: SEO },
    ],
    newItem: (C) => ({ slug: `pagina-${(C.customPages || []).length + 1}`, title: 'Nueva página', published: true, kicker: 'Elemente', heroTitle: 'Nueva *página.*', lead: '', sections: [] }),
  },
};


/* ---------- radar de noticias (content.news) ---------- */
const NEWS_CATS = (C) => ((C.news || {}).categories || []).map((c) => ({ key: c.key, label: c.label }));
export const NEWS_GROUPS = [
  { title: 'Fuentes', fields: [{ key: 'sources', label: 'Fuentes del radar', type: 'list', addLabel: 'Añadir fuente', help: 'Cualquier feed RSS o Atom, o simplemente la dirección de un sitio o de un canal de YouTube (https://www.youtube.com/@canal): el radar encuentra el feed solo. Reddit: https://www.reddit.com/r/COMUNIDAD/top/.rss?t=day. Hacker News: https://hnrss.org/newest?q=PALABRA&points=50. Instagram y TikTok no publican RSS: añade sus videos en Noticias → Publicaciones → Añadir varios (se reproducen en la página) o usa un puente RSS (RSSHub, RSS.app). Los videos de YouTube, TikTok, Instagram y Vimeo que aparezcan dentro de cualquier fuente se reproducen en la página.', itemLabel: (src) => `${src.enabled === false ? '⏸ ' : ''}${src.name || 'Fuente'} · ${(src.lang || 'es').toUpperCase()}`,
    fields: [T('name', 'Nombre'), LINK('url', 'URL del feed (RSS/Atom)'), SEL('kind', 'Tipo', [['rss', 'Sitio web / blog (RSS o página: se detecta solo)'], ['html', 'Página sin RSS (lee la lista de artículos)'], ['youtube', 'Canal de YouTube'], ['social', 'Red social (vía puente RSS)']]), SEL('network', 'Red', [['web', 'Web'], ['youtube', 'YouTube'], ['reddit', 'Reddit (comunidad)'], ['hackernews', 'Hacker News (comunidad)'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook'], ['x', 'X / Twitter']]), SEL('lang', 'Idioma', [['es', 'Español'], ['en', 'Inglés']]), { key: 'categories', label: 'Categorías por defecto', type: 'tags', source: NEWS_CATS, help: 'Se asignan a todo lo que publique esta fuente (además de las detectadas por palabras clave).' }, NUM('weight', 'Peso / confianza', 1, 5, 1, 'Las fuentes con más peso aparecen primero. El sistema además aprende de los clics.'), TOG('filter', 'Filtrar por palabras clave', 'Actívalo en medios generales (tecnología): solo entran publicaciones que coinciden con alguna categoría.'), TOG('enabled', 'Activa'), T('id', 'Identificador', 'Único, sin espacios.', { slug: true, short: true })],
    newItem: () => ({ id: `fuente-${Date.now().toString(36)}`, name: 'Nueva fuente', url: 'https://', kind: 'rss', network: 'web', lang: 'es', categories: '', weight: 3, filter: true, enabled: true }) }] },
  { title: 'Categorías y palabras clave', fields: [{ key: 'categories', label: 'Categorías', type: 'list', addLabel: 'Añadir categoría', help: 'Las palabras clave (en español e inglés, sin tildes) clasifican cada publicación automáticamente.', itemLabel: (c) => `${c.label || 'Categoría'} · ${(c.keywords || []).length} palabras`, fields: [T('label', 'Nombre visible'), T('key', 'Clave', 'Sin espacios ni tildes.', { slug: true, short: true }), { key: 'color', label: 'Color', type: 'color' }, { key: 'keywords', label: 'Palabras clave', type: 'strings', addLabel: 'Añadir palabra' }], newItem: () => ({ key: 'nueva', label: 'Nueva categoría', color: '#00e5e3', keywords: [] }) },
    { key: 'exclude', label: 'Palabras excluidas', type: 'strings', addLabel: 'Añadir palabra', help: 'Las publicaciones que las contengan nunca entran al radar.' }] },
  { title: 'Temas de tendencia', fields: [{ key: 'trends', label: 'Temas', type: 'list', addLabel: 'Añadir tema', help: 'Etiquetas finas (After Effects, Figma, Sora, branding…) que se asignan por palabras clave. En la página aparecen como «Tendencias»: los temas con más publicaciones en las últimas 72 horas, con 🔥 los que más crecen. Al cambiarlos, el radar vuelve a etiquetar todo lo guardado en la siguiente ejecución.', itemLabel: (t) => `${t.group ? `${t.group} · ` : ''}${t.label || 'Tema'} · ${(t.keywords || []).length} palabras`, fields: [T('label', 'Nombre visible'), T('key', 'Clave', 'Sin espacios ni tildes.', { slug: true, short: true }), SEL('group', 'Grupo', [['Inteligencia artificial', 'Inteligencia artificial'], ['Diseño', 'Diseño'], ['UX / UI', 'UX / UI'], ['Motion', 'Motion'], ['Plataformas y apps', 'Plataformas y apps'], ['Creativos y comunidad', 'Creativos y comunidad'], ['Redes y video', 'Redes y video'], ['Otros', 'Otros']]), { key: 'keywords', label: 'Palabras clave', type: 'strings', addLabel: 'Añadir palabra' }], newItem: () => ({ key: `tema-${Date.now().toString(36)}`, label: 'Nuevo tema', group: 'Otros', keywords: [] }) }] },
  { title: 'Resumen diario por correo', fields: [{ key: 'digest', type: 'group', label: 'Correo de las 10:00 (hora de Ecuador)', fields: [TOG('enabled', 'Enviar resumen diario'), T('recipients', 'Destinatarios', 'Separados por comas.'), NUM('count', 'Publicaciones en el correo', 5, 30), T('subject', 'Asunto'), TA('intro', 'Introducción')] }] },
  { title: 'Funcionamiento', fields: [NUM('intervalMin', 'Minutos entre recolecciones', 10, 120, 5, 'Cada cuánto se ejecuta el radar.'), NUM('batchSize', 'Fuentes por ejecución', 1, 30, 1, 'En cada ejecución se leen este número de fuentes (las más antiguas primero), 5 a la vez. Con 15 fuentes cada 20 minutos se recorren unas 45 por hora.'), NUM('perSource', 'Publicaciones leídas por fuente', 5, 30), NUM('maxAgeDays', 'Conservar publicaciones (días)', 7, 365)] },
];

/* ---------- cotizador (content.quote) ---------- */
const AMT = (key, label, help, extra = {}) => ({ key, label, type: 'amount', help, ...extra });
const QMODES = [['add', 'Suma un valor fijo (pago único)'], ['percent', 'Porcentaje sobre el subtotal (+ recargo / − descuento)'], ['monthly', 'Valor mensual (recurrente)'], ['none', 'Sin costo (solo informativo)']];
const qHint = (o) => { const p = Number(o.price) || 0; const m = o.mode || 'add'; return m === 'none' || !p ? 'sin costo' : m === 'percent' ? `${p > 0 ? '+' : ''}${p} %` : m === 'monthly' ? `$${p}/mes` : `${p > 0 ? '+' : ''}$${p}`; };
export const QUOTE_GROUPS = [
  { title: 'Precios y cálculo', fields: [
    TOG('enabled', 'Cotizador activo', 'Apagado (y publicado), el botón «Cotizador» sale del menú y la página no se muestra.'),
    { type: 'html', html: 'Fórmula: suma de los valores fijos × (1 + suma de los porcentajes) → inversión mínima → redondeo. El IVA y las mensualidades se muestran aparte.' },
    T('currency', 'Moneda (código ISO)', 'USD, EUR, MXN, COP…', { short: true }),
    SEL('locale', 'Formato de números', [['es-EC', 'Ecuador ($1.250)'], ['es-MX', 'México ($1,250)'], ['es-CO', 'Colombia'], ['es-ES', 'España (1.250 €)'], ['en-US', 'Estados Unidos ($1,250)']]),
    T('taxLabel', 'Nombre del impuesto', 'Ej.: IVA', { short: true }),
    AMT('taxRate', 'Impuesto (%)', 'Pon 0 si no quieres mostrar impuestos.', { min: 0, max: 100, unit: '%' }),
    TOG('pricesIncludeTax', 'Los precios ya incluyen el impuesto'),
    SEL('display', 'Cómo se muestra el precio', [['range', 'Rango (desde – hasta)'], ['exact', 'Valor exacto']]),
    AMT('rangePct', 'Amplitud del rango (± %)', 'Con 10 %, un cálculo de $2.000 se muestra como $1.800 – $2.200.', { min: 0, max: 60, unit: '%' }),
    AMT('roundTo', 'Redondear a', 'Ej.: 10 redondea a la decena más cercana.', { min: 1, prefix: '$' }),
    AMT('minTotal', 'Inversión mínima', 'Ningún proyecto se cotiza por debajo de este valor.', { min: 0, prefix: '$' }),
    AMT('depositPct', 'Anticipo sugerido (%)', '', { min: 0, max: 100, unit: '%' }),
    AMT('validityDays', 'Validez de la cotización (días)', '', { min: 1, max: 365 }),
    TOG('showLive', 'Mostrar la estimación en vivo mientras se responde'),
    TOG('showResultPrice', 'Mostrar el precio al terminar', 'Desactivado: el cliente solo ve la confirmación y recibe los precios por correo (los precios tampoco viajan a la página).'),
    T('preselectQuestion', 'Pregunta que se marca desde los botones «Cotizar»', 'Identificador de la pregunta de soluciones (ej.: soluciones). Los botones de la portada abren el cotizador con la solución marcada.', { short: true }),
    TOG('showOptionPrices', 'Mostrar el precio junto a cada opción', 'Desactivado (recomendado), el cliente ve solo el total.'),
    T('includedLabel', 'Texto para opciones sin costo', 'Ej.: Incluido', { short: true }),
  ] },
  { title: 'Pasos, preguntas y precios', fields: [{ key: 'steps', label: 'Pasos del cotizador', type: 'list', eyeKey: 'enabled', addLabel: 'Añadir paso', help: 'Cada paso agrupa preguntas. El último paso (datos de contacto) se añade solo. Usa el ojo 👁 para incluir u ocultar pasos, preguntas u opciones sin borrarlos (se aplica al publicar).', itemLabel: (st) => `${st.title || 'Paso'} · ${(st.questions || []).length} preguntas`,
    fields: [T('title', 'Título del paso'), T('subtitle', 'Subtítulo'), TOG('enabled', 'Paso activo'), T('key', 'Identificador', 'Único, sin espacios.', { slug: true, short: true }),
      { key: 'questions', label: 'Preguntas', type: 'list', eyeKey: 'enabled', addLabel: 'Añadir pregunta', itemLabel: (q) => `${q.label || 'Pregunta'} · ${q.type === 'multi' ? 'varias respuestas' : 'una respuesta'}${q.showIfQuestion ? ' · condicional' : ''}`,
        fields: [T('label', 'Pregunta'), TA('help', 'Ayuda (opcional)'), SEL('type', 'Tipo de respuesta', [['single', 'Una sola opción'], ['multi', 'Varias opciones']]), TOG('required', 'Obligatoria'), TOG('enabled', 'Pregunta activa'),
          T('key', 'Identificador', 'Único en todo el cotizador, sin espacios (se usa en las condiciones).', { slug: true, short: true }),
          T('showIfQuestion', 'Mostrar solo si la pregunta…', 'Identificador de otra pregunta (ej.: tipo). Vacío = siempre visible.', { short: true }),
          T('showIfValues', '…tiene alguna de estas respuestas', 'Identificadores de opciones separados por espacios (ej.: tienda). Con «!» delante se muestra cuando NO es esa respuesta (ej.: !landing).'),
          { key: 'options', label: 'Opciones y precios', type: 'list', eyeKey: 'enabled', addLabel: 'Añadir opción', itemLabel: (o) => `${o.label || 'Opción'} · ${qHint(o)}`,
            fields: [T('label', 'Opción'), T('desc', 'Descripción corta (opcional)'), AMT('price', 'Valor', 'Según el tipo: monto en dinero, porcentaje (usa negativo para descuento) o monto mensual.', { step: 'any' }), SEL('mode', 'Tipo de valor', QMODES), TOG('enabled', 'Opción activa'), T('key', 'Identificador', 'Único dentro de la pregunta, sin espacios.', { slug: true, short: true })],
            newItem: () => ({ key: `op-${Date.now().toString(36)}`, label: 'Nueva opción', price: 0, mode: 'add' }) }],
        newItem: () => ({ key: `pregunta-${Date.now().toString(36)}`, label: 'Nueva pregunta', type: 'single', required: true, options: [] }) }],
    newItem: () => ({ key: `paso-${Date.now().toString(36)}`, title: 'Nuevo paso', subtitle: '', questions: [] }) }] },
  { title: 'Correos', fields: [{ key: 'email', type: 'group', label: 'Correo al cliente y aviso al equipo', fields: [
    { type: 'html', html: 'Variables: {nombre}, {numero}, {dias} (validez) y {anticipo}. Para diseñar estos correos con bloques (imágenes, botones, colores…) entra a <a href="#/mailing/plantillas">Mailing → Plantillas del cotizador</a>.' },
    T('subject', 'Asunto de la estimación automática'), TA('intro', 'Introducción de la estimación'),
    T('finalSubject', 'Asunto de la propuesta final (enviada desde Cotizaciones)'), TA('finalIntro', 'Introducción de la propuesta final'),
    TA('footer', 'Pie (condiciones)'), T('ctaLabel', 'Texto del botón'), LINK('ctaHref', 'Enlace del botón')] },
    TOG('autoEmail', 'Enviar la estimación al cliente automáticamente', 'Si lo desactivas, el cliente ve el resultado en pantalla y tú envías la propuesta final desde Cotizaciones.'),
    T('notify', 'Avisar al equipo en', 'Correos separados por comas: reciben cada cotización nueva.')] },
];

/* ---------- páginas fijas ---------- */
const HERO = [T('kicker', 'Antetítulo'), TI('title', 'Titular'), TA('lead', 'Introducción')];
export const PAGES = {
  servicios: { label: 'Servicios (índice)', route: 'servicios.html', groups: [{ title: 'Encabezado', fields: [...HERO, IMG('image', 'Imagen'), T('imageAlt', 'Texto alternativo'), T('primaryLabel', 'Botón principal'), T('secondaryLabel', 'Enlace secundario')] }, { title: 'Secciones', fields: [T('divisionsEyebrow', 'Antetítulo de divisiones'), TI('divisionsTitle', 'Título de divisiones'), T('specialtiesEyebrow', 'Antetítulo de especialidades'), TI('specialtiesTitle', 'Título de especialidades'), TA('specialtiesText', 'Texto de especialidades'), TA('statement', 'Frase destacada'), T('statementLink', 'Enlace bajo la frase')] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / nombre en migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  service: { label: 'Plantilla de servicio', route: (C) => `servicios/${(C.services[0] || {}).slug}.html`, help: 'Textos comunes a las 11 páginas de servicio. El contenido propio de cada servicio se edita en Contenido → Servicios.', groups: [{ title: 'Encabezado', fields: [T('kicker', 'Prefijo (Servicio 01 / 11)'), T('requestLabel', 'Botón principal'), T('capsLink', 'Enlace a capacidades')] }, { title: 'Secciones', fields: [T('introEyebrow', 'Antetítulo enfoque'), TI('introTitle', 'Título enfoque'), T('capsEyebrow', 'Antetítulo capacidades'), TI('capsTitle', 'Título capacidades'), T('capsText', 'Texto capacidades', 'Usa {n} para el número de capacidades.'), T('deliverEyebrow', 'Antetítulo entregables'), TI('deliverTitle', 'Título entregables'), TA('deliverNote', 'Nota de entregables'), T('processEyebrow', 'Antetítulo proceso'), TI('processTitle', 'Título proceso'), T('processLink', 'Enlace metodología'), T('valueEyebrow', 'Antetítulo valor'), TA('valueNote', 'Nota de valor'), T('valueLink', 'Enlace valor'), T('faqEyebrow', 'Antetítulo FAQ'), TI('faqTitle', 'Título FAQ'), T('relatedTitle', 'Título relacionados'), T('prevLabel', 'Texto “Anterior”'), T('nextLabel', 'Texto “Siguiente”')] }] },
  cotizador: { label: 'Cotizador', route: 'cotizador.html', groups: [
    { title: 'Encabezado', fields: [T('kicker', 'Antetítulo'), TI('title', 'Titular'), TA('lead', 'Introducción'), { key: 'badges', label: 'Etiquetas destacadas', type: 'strings', addLabel: 'Añadir etiqueta' }] },
    { title: 'Pasos y botones', fields: [T('stepLabel', 'Texto «Paso {n} de {total}»'), T('prevLabel', 'Botón «Paso anterior»'), T('nextLabel', 'Botón «Siguiente paso»'), T('requiredText', 'Aviso si falta responder')] },
    { title: 'Último paso: datos de contacto', fields: [T('contactTitle', 'Título'), T('contactSubtitle', 'Subtítulo'), TA('contactLead', 'Texto'), T('submitLabel', 'Botón de envío'), TA('consentText', 'Texto de aceptación de privacidad')] },
    { title: 'Panel lateral', fields: [T('howTitle', 'Título «Cómo funciona»'), { key: 'howSteps', label: 'Pasos de «Cómo funciona»', type: 'strings', addLabel: 'Añadir paso' }, T('sideTitle', 'Título de la estimación'), TA('sideEmpty', 'Texto antes de elegir'), TA('sideNote', 'Nota bajo el precio'), T('includesTitle', 'Título «Qué incluye»'), { key: 'includes', label: 'Qué incluye', type: 'strings', addLabel: 'Añadir punto' }, T('talkTitle', 'Título «¿Prefieres conversarlo?»'), TA('talkText', 'Texto'), T('talkLabel', 'Botón de WhatsApp')] },
    { title: 'Resultado', fields: [T('summaryTitle', 'Título del resumen'), T('nextTitle', 'Título de próximos pasos'), { key: 'nextSteps', label: 'Próximos pasos', type: 'strings', addLabel: 'Añadir paso' }, T('successTitle', 'Título ({nombre})'), TA('successSent', 'Texto si se envió el correo ({email})'), TA('successNoMail', 'Texto si no se envió el correo'), T('printLabel', 'Botón «Descargar PDF»'), T('restartLabel', 'Botón «Nueva cotización»'), TA('noscript', 'Aviso sin JavaScript')] },
    MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  noticias: { label: 'Noticias (radar)', route: 'noticias.html', groups: [{ title: 'Encabezado', fields: [T('kicker', 'Antetítulo'), TI('title', 'Titular'), TA('lead', 'Introducción'), T('searchPlaceholder', 'Texto del buscador')] }, { title: 'Listado', fields: [T('bestTitle', 'Título “Lo mejor de hoy”'), T('talkTitle', 'Título “Se comenta”'), TA('talkLead', 'Texto “Se comenta”'), T('videosTitle', 'Título de videos'), TA('videosLead', 'Texto de videos'), T('trendsLabel', 'Etiqueta «Tendencias»'), T('allLabel', 'Texto “Todo”'), T('moreLabel', 'Botón “Cargar más”'), TA('emptyText', 'Texto sin resultados'), TA('note', 'Nota al pie')] }, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  portafolio: { label: 'Portafolio (micrositio)', route: 'portafolio.html', groups: [{ title: 'Encabezado', fields: [...HERO, T('giant', 'Palabra gigante de fondo'), T('countLabel', 'Texto junto al contador')] }, { title: 'Listado', fields: [SEL('defaultView', 'Vista inicial', [['grid', 'Cuadrícula'], ['list', 'Lista']]), TOG('showFilters', 'Mostrar filtros por categoría'), T('allLabel', 'Texto “Todos”'), T('gridLabel', 'Texto “Cuadrícula”'), T('listLabel', 'Texto “Lista”'), TA('note', 'Nota al pie (opcional)'), TA('emptyText', 'Texto sin proyectos'), { key: 'marquee', label: 'Palabras de la cinta', type: 'strings' }] }, { title: 'Categorías de proyectos', fields: [{ key: 'categories', label: 'Categorías', type: 'list', addLabel: 'Añadir categoría', itemLabel: (c) => c.label || 'Categoría', fields: [T('label', 'Nombre visible'), T('key', 'Clave', 'Sin espacios ni tildes.', { slug: true })], newItem: () => ({ key: 'nueva', label: 'Nueva' }) }] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  project: { label: 'Plantilla de caso de estudio', route: (C) => `portafolio/${((C.projects || [])[0] || {}).slug}.html`, help: 'Textos comunes a todas las páginas de proyecto. El contenido de cada caso se edita en Portafolio → Proyectos.', groups: [{ title: 'Textos', fields: [T('clientLabel', 'Etiqueta “Cliente”'), T('yearLabel', 'Etiqueta “Año”'), T('servicesLabel', 'Etiqueta “Servicios”'), T('categoryLabel', 'Etiqueta “Categoría”'), T('liveLabel', 'Botón “Ver proyecto en vivo”'), TI('challengeTitle', 'Título del desafío'), TI('solutionTitle', 'Título de la solución'), T('resultsTitle', 'Título de resultados'), T('creditsTitle', 'Título de créditos'), TI('ctaTitle', 'Título de la llamada final'), T('nextLabel', 'Texto “Siguiente proyecto”'), T('backLabel', 'Texto “Todos los proyectos”')] }] },
  universo: { label: 'Universo creativo', route: 'universo-creativo.html', groups: [{ title: 'Encabezado', fields: HERO }, { title: 'Galería', fields: [TA('note', 'Nota aclaratoria'), TOG('showFilters', 'Mostrar filtros'), T('micrositesEyebrow', 'Antetítulo micrositios'), TI('micrositesTitle', 'Título micrositios')] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  exploration: { label: 'Plantilla de exploración', route: (C) => `exploraciones/${(C.explorations[0] || {}).slug}.html`, groups: [{ title: 'Textos', fields: [T('kicker', 'Antetítulo'), T('purposeEyebrow', 'Antetítulo del propósito'), TA('note', 'Nota aclaratoria'), T('serviceLabel', 'Botón del servicio'), T('prevLabel', 'Texto “Anterior”'), T('nextLabel', 'Texto “Siguiente”')] }] },
  microsite: { label: 'Plantilla de micrositio', route: (C) => `micrositios/${(C.microsites[0] || {}).slug}.html`, groups: [{ title: 'Textos', fields: [T('primaryLabel', 'Botón principal'), T('processLink', 'Enlace al proceso'), T('introEyebrow', 'Antetítulo intro'), T('processEyebrow', 'Antetítulo proceso'), TI('processTitle', 'Título proceso'), T('appsEyebrow', 'Antetítulo aplicaciones'), TI('appsTitle', 'Título aplicaciones'), T('appsCaption', 'Pie de imagen'), TA('appsNote', 'Nota'), T('serviceLabel', 'Botón del servicio'), TI('ctaTitle', 'Título de la llamada final')] }] },
  nosotros: { label: 'Estudio (nosotros)', route: 'nosotros.html', groups: [{ title: 'Encabezado', fields: [...HERO, IMG('image', 'Imagen'), T('imageAlt', 'Texto alternativo')] }, { title: 'Lo que nos mueve', fields: [T('introEyebrow', 'Antetítulo'), TI('introTitle', 'Título'), { key: 'introParagraphs', label: 'Párrafos', type: 'strings', multiline: true }] }, { title: 'Forma de pensar', fields: [T('valuesEyebrow', 'Antetítulo'), TI('valuesTitle', 'Título'), { key: 'marquee', label: 'Palabras de la cinta', type: 'strings' }] }, { title: 'Identidad', fields: [T('identityEyebrow', 'Antetítulo'), TI('identityTitle', 'Título'), IMG('identityImage', 'Imagen / logotipo'), { key: 'identityParagraphs', label: 'Párrafos', type: 'strings', multiline: true }] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  metodologia: { label: 'Metodología', route: 'metodologia.html', groups: [{ title: 'Encabezado', fields: [...HERO, IMG('image', 'Imagen'), T('imageAlt', 'Texto alternativo')] }, { title: 'Etapas', fields: [T('stepsEyebrow', 'Antetítulo'), TI('stepsTitle', 'Título'), T('stepLabel', 'Etiqueta de etapa')] }, { title: 'Validación', fields: [T('validateEyebrow', 'Antetítulo'), TI('validateTitle', 'Título'), { key: 'validateParagraphs', label: 'Párrafos', type: 'strings', multiline: true }] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  insights: { label: 'Insights (índice)', route: 'insights.html', groups: [{ title: 'Encabezado', fields: [...HERO, T('featuredLabel', 'Etiqueta “Destacado”'), T('readLabel', 'Texto “Leer artículo”')] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  article: { label: 'Plantilla de artículo', route: (C) => `insights/${(C.articles[0] || {}).slug}.html`, groups: [{ title: 'Textos', fields: [T('relatedLabel', 'Servicio relacionado'), T('backLabel', 'Texto “Volver”'), T('allLabel', 'Todos los artículos'), T('nextLabel', 'Siguiente artículo')] }] },
  contacto: { label: 'Contacto', route: 'contacto.html', groups: [{ title: 'Encabezado', fields: HERO }, { title: 'Información', fields: [T('infoEyebrow', 'Antetítulo'), TI('infoTitle', 'Título'), TA('infoText', 'Texto'), TA('note', 'Nota')] }, MORE_GROUP, { title: 'SEO', fields: [T('seoTitle', 'Título SEO / migas'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }], extra: 'El formulario se configura en Ajustes → Formulario de contacto.' },
  privacidad: { label: 'Privacidad', route: 'privacidad.html', groups: [{ title: 'Encabezado', fields: [T('kicker', 'Antetítulo'), TI('title', 'Titular'), TA('lead', 'Introducción'), TA('status', 'Aviso destacado')] }, { title: 'Contenido', fields: [{ key: 'blocks', label: 'Apartados', type: 'list', addLabel: 'Añadir apartado', itemLabel: (b) => b.title || 'Apartado', fields: [T('title', 'Título'), TA('text', 'Texto', '', { rows: 6 })], newItem: () => ({ title: '', text: '' }) }] }, { title: 'SEO', fields: [T('seoTitle', 'Título SEO'), TA('seoDescription', 'Descripción SEO', '', { counter: 160 })] }] },
  notFound: { label: 'Página 404', route: '404.html', groups: [{ title: 'Textos', fields: [T('code', 'Código'), TI('title', 'Titular'), TA('text', 'Texto'), T('primaryLabel', 'Botón principal'), T('secondaryLabel', 'Enlace secundario')] }] },
};

Object.values(PAGES).forEach((p) => { const i = p.groups.findIndex((g) => g.title === 'SEO'); p.groups.splice(i < 0 ? p.groups.length : i, 0, TYPO_GROUP); });
Object.values(SECTION_DEFS).forEach((d) => { if (Array.isArray(d.fields)) d.fields.push(TYPO); });
COLLECTIONS.customPages.groups.splice(2, 0, TYPO_GROUP);

/* ---------- ajustes globales (content.settings) ---------- */
export const SETTINGS = {
  sitio: { label: 'Identidad del sitio', icon: 'globe', route: 'index.html', groups: [{ title: 'Datos generales', fields: [T('siteName', 'Nombre del sitio'), T('slogan', 'Eslogan'), TA('description', 'Descripción de la empresa'), T('location', 'Ubicación'), SEL('timezone', 'Zona horaria del reloj', [['America/Guayaquil', 'Ecuador (Guayaquil)'], ['America/Bogota', 'Colombia'], ['America/Lima', 'Perú'], ['America/Mexico_City', 'México'], ['America/Santiago', 'Chile'], ['America/Argentina/Buenos_Aires', 'Argentina'], ['America/New_York', 'Nueva York'], ['Europe/Madrid', 'España']]), T('clockLabel', 'Etiqueta del reloj', 'Ej.: GYE')] }] },
  contacto: { label: 'Contacto y redes', icon: 'mail', route: 'contacto.html', groups: [{ title: 'Canales', fields: [T('email', 'Correo electrónico'), T('whatsapp', 'WhatsApp (solo números con código de país)', 'Ej.: 593984301392'), T('phoneDisplay', 'Teléfono visible'), TA('whatsappMessage', 'Mensaje predefinido de WhatsApp')] }, { title: 'Redes sociales', fields: [{ key: 'socials', label: 'Redes', type: 'list', addLabel: 'Añadir red', itemLabel: (s) => s.label || 'Red', fields: [T('label', 'Nombre'), LINK('url', 'URL')], newItem: () => ({ label: 'Instagram', url: 'https://instagram.com/' }) }] }] },
  navegacion: { label: 'Menú y cabecera', icon: 'menu', route: 'index.html', groups: [
    { title: 'Elementos del menú', fields: [{ key: 'nav', label: 'Enlaces', type: 'list', addLabel: 'Añadir enlace', itemLabel: (n) => `${n.label || 'Enlace'}${n.inHeader === false ? ' · solo menú' : ''}`, itemThumb: 'image', fields: [T('label', 'Texto'), LINK('href', 'Destino'), IMG('image', 'Imagen de vista previa en el menú'), TOG('inHeader', 'Mostrar también en la barra superior')], newItem: () => ({ label: 'Nuevo', href: 'index.html', image: 'vision', inHeader: true }) }] },
    { title: 'Cabecera', fields: [{ key: 'header', type: 'group', label: 'Botón y textos', fields: [TOG('showCta', 'Mostrar botón de la cabecera'), T('ctaLabel', 'Texto del botón'), LINK('ctaHref', 'Enlace del botón'), T('menuLabel', 'Texto “Menú”'), T('closeLabel', 'Texto “Cerrar”')] }] },
    { title: 'Menú desplegable', fields: [{ key: 'menu', type: 'group', label: 'Bloques laterales', fields: [TOG('showServices', 'Mostrar servicios'), T('servicesTitle', 'Título de servicios'), TOG('showMicrosites', 'Mostrar micrositios'), T('micrositesTitle', 'Título de micrositios')] }] },
  ] },
  pie: { label: 'Pie de página', icon: 'layers', route: 'index.html', groups: [{ title: 'Pie de página', fields: [{ key: 'footer', type: 'group', label: 'Textos', fields: [T('kicker', 'Antetítulo'), T('bigLine1', 'Frase grande · línea 1'), T('bigLine2', 'Frase grande · línea 2 (cursiva)'), LINK('bigHref', 'Enlace de la frase'), TA('description', 'Descripción'), T('col1', 'Título columna 1'), T('col2', 'Título columna 2'), T('col3', 'Título columna 3'), T('copyright', 'Texto de copyright'), TOG('showMarquee', 'Mostrar cinta inferior'), T('marquee', 'Texto de la cinta'), T('backToTop', 'Texto “Volver arriba”')] }] }] },
  cta: { label: 'Llamada a la acción global', icon: 'rocket', route: 'servicios.html', groups: [{ title: 'Bloque final de cada página', fields: [{ key: 'cta', type: 'group', label: 'Contenido', fields: [T('kicker', 'Antetítulo'), TI('title'), TA('text', 'Texto'), T('buttonLabel', 'Texto del círculo'), LINK('href', 'Enlace')] }] }] },
  seo: { label: 'SEO y buscadores', icon: 'search', route: 'index.html', help: 'Ajustes globales. La frase clave, el análisis y el autollenado con IA de cada página están en el menú SEO → Páginas y análisis.', groups: [
    { title: 'Títulos y buscadores', fields: [{ key: 'seo', type: 'group', label: 'General', fields: [TOG('indexing', 'Permitir que Google indexe el sitio'), T('titleSuffix', 'Sufijo del título', 'Se añade a cada página: “Servicios | Sufijo”. En el título de cada página puedes usar %%sufijo%%.'), SEL('separator', 'Separador del título', [['|', '|  (barra)'], ['–', '–  (guion)'], ['—', '—  (raya)'], ['·', '·  (punto medio)'], ['•', '•  (viñeta)'], ['/', '/  (diagonal)'], ['::', '::']]), TOG('sitemap', 'Publicar el mapa del sitio (sitemap.xml)', 'Incluye solo las páginas indexables. Envíalo en Google Search Console: tu-dominio/sitemap.xml'), TA('robotsExtra', 'Reglas extra para robots.txt', 'Una por línea, p. ej.: Disallow: /pagina-privada.html')] }] },
    { title: 'Redes sociales', fields: [{ key: 'seo', type: 'group', label: 'Redes', fields: [IMG('ogImage', 'Imagen por defecto para redes sociales', 'Recomendado 1200 × 630 px.'), T('twitter', 'Usuario de X (Twitter)', 'Sin @. Opcional.')] }] },
    { title: 'Datos estructurados (Schema.org)', fields: [{ key: 'seo', type: 'group', label: 'Organización', fields: [SEL('orgType', 'Tipo de organización', [['Organization', 'Organización'], ['ProfessionalService', 'Servicio profesional (recomendado para agencias)'], ['LocalBusiness', 'Negocio local'], ['Corporation', 'Empresa']]), IMG('logo', 'Logo para Google', 'Cuadrado, mínimo 112 × 112 px. Vacío = isotipo del sitio.'), T('city', 'Ciudad', 'Ej.: Quito'), T('country', 'País (código)', 'Ej.: EC'), T('priceRange', 'Rango de precios (negocio local)', 'Ej.: $$')] }] },
    { title: 'Verificación de propiedad', fields: [{ key: 'seo', type: 'group', label: 'Códigos', fields: [T('google', 'Código de Google Search Console', 'Solo el valor de content del meta google-site-verification.'), T('bing', 'Código de Bing Webmaster Tools', 'Solo el valor de content del meta msvalidate.01.')] }] },
  ], extraHome: true },
  analitica: { label: 'Google Analytics y Tag Manager', icon: 'activity', route: 'index.html', help: 'Etiquetas de Google del sitio: Google Analytics 4, Google Tag Manager y otras etiquetas de Google. Solo se cargan para los visitantes que aceptan «Estadísticas» en la barra de cookies (Ajustes → Barra de cookies debe estar activada).', groups: [
    { title: 'La forma más fácil', fields: [
      { type: 'html', html: 'Ve a <a href="#/analitica/conexion">Analítica → Conexión y ajustes</a> y pulsa «Iniciar sesión con Google»: eliges tu propiedad y el ID de medición (y el contenedor de Tag Manager, si tienes) se completan solos aquí. También puedes escribirlos a mano: el ID G- está en Analytics → Administrar → Flujos de datos → tu sitio web.' },
    ] },
    { title: 'Etiquetas', fields: [{ key: 'analytics', type: 'group', label: 'Google Analytics 4 y Google Tag', fields: [
      TOG('enabled', 'Activar las etiquetas de Google', 'Desactívalo para dejar de enviar datos a Google sin borrar los ID.'),
      T('gaId', 'ID de medición de Google Analytics', 'Formato G-XXXXXXXXXX. Si el formato no es válido, no se carga.'),
      T('gtmId', 'Contenedor de Google Tag Manager', 'Formato GTM-XXXXXXX (opcional). Si tu contenedor ya incluye la etiqueta de Google Analytics, deja vacío el ID G- de arriba para no contar las visitas dos veces.'),
      T('tagIds', 'Otras etiquetas de Google (opcional)', 'IDs separados por comas: AW- (Google Ads), GT- (etiqueta de Google), DC- (Floodlight) u otro G-. Se cargan con el mismo consentimiento; la publicidad personalizada siempre queda desactivada.'),
      T('lookerUrl', 'Informe de Looker Studio (opcional)', 'Enlace de un informe de Looker Studio con tus datos de Google Analytics. Se muestra dentro de Analítica → Panel, sin Google Cloud.'),
      TOG('events', 'Medir contactos como conversiones', 'Envía «generate_lead» al enviar el formulario de contacto, el cotizador o WhatsApp, y «contact» al pulsar WhatsApp, correo o teléfono (también al dataLayer de Tag Manager). En Analytics márcalos como «eventos clave».'),
    ] }] },
    { title: 'Aviso en la barra de cookies', fields: [{ key: 'cookies', type: 'group', label: 'Texto de «Estadísticas» con Google Analytics', fields: [
      TA('analyticsTextGa', 'Descripción de «Estadísticas»', 'Se muestra en lugar de la descripción normal mientras Google Analytics está conectado. Recuerda mencionarlo también en tu política de privacidad.'),
    ] }] },
  ] },
  comentarios: { label: 'Comentarios', icon: 'chat', route: (C) => `insights/${(C.articles[0] || {}).slug}.html`, groups: [{ title: 'Comentarios en artículos', fields: [{ key: 'comments', type: 'group', label: 'Opciones', fields: [TOG('enabled', 'Activar comentarios'), TOG('moderation', 'Revisar antes de publicar', 'Recomendado: los comentarios quedan pendientes hasta que los apruebes.'), T('title', 'Título'), TA('intro', 'Texto introductorio'), T('buttonLabel', 'Texto del botón'), T('emptyText', 'Texto sin comentarios')] }] }] },
  cookies: { label: 'Barra de cookies', icon: 'shield', route: 'index.html', groups: [{ title: 'Consentimiento', fields: [{ key: 'cookies', type: 'group', label: 'Barra de cookies', fields: [TOG('enabled', 'Mostrar barra de cookies'), SEL('style', 'Estilo', [['card', 'Tarjeta flotante (esquina)'], ['bar', 'Barra inferior completa']]), T('title', 'Título'), TA('text', 'Texto'), T('acceptLabel', 'Botón aceptar'), T('rejectLabel', 'Botón rechazar'), T('settingsLabel', 'Botón configurar'), T('saveLabel', 'Botón guardar'), T('policyLabel', 'Texto del enlace a la política'), LINK('policyHref', 'Enlace a la política'), T('reopenLabel', 'Enlace del pie para reabrir'), T('necessaryTitle', 'Necesarias · título'), TA('necessaryText', 'Necesarias · descripción'), T('analyticsTitle', 'Estadísticas · título'), TA('analyticsText', 'Estadísticas · descripción'), T('mediaTitle', 'Contenido externo · título'), TA('mediaText', 'Contenido externo · descripción')] }] }], help: 'La barra no aparece en la vista previa. Las estadísticas y los videos de YouTube/Vimeo solo se activan si el visitante los acepta.' },
  formulario: { label: 'Formulario de contacto', icon: 'mail', route: 'contacto.html', groups: [{ title: 'Formulario', fields: [{ key: 'contactForm', type: 'group', label: 'Textos', fields: [T('title', 'Título'), T('hint', 'Indicación'), T('sendLabel', 'Botón enviar'), T('waLabel', 'Botón WhatsApp'), T('orientationLabel', 'Opción “Necesito orientación”'), TA('success', 'Mensaje de éxito'), TA('privacyNote', 'Nota de privacidad')] }] }] },
};

/* ---------- apariencia (content.theme) ---------- */
export const COLOR_FIELDS = [
  ['bgDark', 'Fondo oscuro', 'Fondo principal del sitio.'], ['bgDark2', 'Fondo oscuro secundario', 'Tarjetas y medios.'], ['bgLight', 'Fondo claro', 'Secciones claras.'], ['surfaceLight', 'Superficie clara', 'Tarjetas sobre fondo claro.'],
  ['accent', 'Color de acento', 'Botones, cursivas y detalles (sobre oscuro).'], ['accentLight', 'Acento en secciones claras', 'Cursivas y botones sobre fondo claro.'], ['buttonText', 'Texto de botones de acento'],
  ['textOnDark', 'Texto sobre oscuro'], ['mutedOnDark', 'Texto secundario sobre oscuro'], ['textOnLight', 'Texto sobre claro'], ['mutedOnLight', 'Texto secundario sobre claro'],
];
export const PALETTES = [
  { name: 'Elemente original', colors: { bgDark: '#050d18', bgDark2: '#071c30', bgLight: '#eef2f6', surfaceLight: '#ffffff', accent: '#00e5e3', accentLight: '#004e8c', textOnDark: '#eaf3f8', mutedOnDark: '#94abbd', textOnLight: '#071c30', mutedOnLight: '#4b6377', buttonText: '#050d18' } },
  { name: 'Azul corporativo', colors: { bgDark: '#04122b', bgDark2: '#0a2150', bgLight: '#f2f5fb', surfaceLight: '#ffffff', accent: '#4d9fff', accentLight: '#003f83', textOnDark: '#eef4ff', mutedOnDark: '#9fb3d1', textOnLight: '#0a1a33', mutedOnLight: '#4b5d7a', buttonText: '#04122b' } },
  { name: 'Magenta nocturno', colors: { bgDark: '#0d0714', bgDark2: '#1c0f2b', bgLight: '#f6f1f7', surfaceLight: '#ffffff', accent: '#ff4fa3', accentLight: '#a3125f', textOnDark: '#f7eef6', mutedOnDark: '#b9a3b8', textOnLight: '#1e0f22', mutedOnLight: '#6b5370', buttonText: '#0d0714' } },
  { name: 'Lima eléctrico', colors: { bgDark: '#0a0b0a', bgDark2: '#161a15', bgLight: '#f1f3ee', surfaceLight: '#ffffff', accent: '#c6ff3d', accentLight: '#3f6b00', textOnDark: '#f1f5ea', mutedOnDark: '#a3ad99', textOnLight: '#11160c', mutedOnLight: '#555f4c', buttonText: '#0a0b0a' } },
  { name: 'Naranja editorial', colors: { bgDark: '#12100e', bgDark2: '#221d18', bgLight: '#f5f0ea', surfaceLight: '#fffdf9', accent: '#ff7a2f', accentLight: '#b34700', textOnDark: '#f6efe7', mutedOnDark: '#b8ab9c', textOnLight: '#1e1712', mutedOnLight: '#6e5f51', buttonText: '#12100e' } },
  { name: 'Esmeralda', colors: { bgDark: '#04130f', bgDark2: '#0a241d', bgLight: '#eff5f2', surfaceLight: '#ffffff', accent: '#2ee8a5', accentLight: '#0a6b4b', textOnDark: '#e9f6f0', mutedOnDark: '#93b3a6', textOnLight: '#0b2019', mutedOnLight: '#4a665b', buttonText: '#04130f' } },
];
export const EFFECTS = [
  ['preloader', 'Pantalla de carga', 'Ojo animado y contador en la primera visita.'],
  ['webgl', 'Transición WebGL del slider', 'Efecto líquido entre imágenes del slider principal.'],
  ['textReveal', 'Animaciones de entrada', 'Titulares por líneas, revelado de imágenes y apariciones al hacer scroll.'],
  ['smoothScroll', 'Scroll suave', 'Desplazamiento con inercia.'],
  ['pageTransitions', 'Transición entre páginas', 'Cortina con el isotipo al navegar.'],
  ['themeSwitch', 'Cambio de tema al hacer scroll', 'El fondo pasa de oscuro a claro según la sección.'],
  ['parallax', 'Parallax de imágenes', 'Las imágenes se desplazan con profundidad.'],
  ['cursor', 'Cursor personalizado', 'Cursor con etiquetas (“Ver”, “Explorar”…).'],
  ['eyeCursor', 'Cursor en forma de ojo', 'El iris mira hacia donde mueves el mouse y parpadea al hacer clic.'],
  ['particles', 'Partículas interactivas', 'Constelación de partículas que reacciona al cursor en la portada y en «¿Lo conversamos?».'],
  ['magnetic', 'Botones magnéticos', 'Los botones siguen ligeramente al cursor; tarjetas con inclinación 3D.'],
  ['lens', 'Lente en el slider', 'Retícula con coordenadas que sigue al cursor.'],
  ['marquees', 'Cintas de texto', 'Palabras gigantes en movimiento.'],
  ['grain', 'Grano fílmico', 'Textura sutil sobre todo el sitio.'],
  ['glitch', 'Efecto glitch (Creative Lab)', 'Desplazamiento RGB y cortes en titulares, palabra que rota e ilustraciones.'],
  ['hud', 'HUD del laboratorio (Creative Lab)', 'Esquinas, reglas numeradas, reloj, coordenadas y progreso de lectura fijos en pantalla.'],
  ['crt', 'Líneas de escaneo (Creative Lab)', 'Textura de monitor CRT muy sutil sobre todo el sitio.'],
  ['whatsappFloat', 'Botón flotante de WhatsApp', ''],
];
