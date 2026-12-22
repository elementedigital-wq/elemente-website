/* Elemente CMS — Editor visual de correos por bloques (estilo Brevo).
   Izquierda: bloques para añadir y estructura (arrastrar, ocultar, duplicar, borrar).
   Centro: vista previa real del correo (clic en un bloque para editarlo; escritorio o celular).
   Derecha: propiedades del bloque elegido o el estilo general del correo. */
import { h, put, icon, clear, toast, debounce } from './core.js';
import { renderFields } from './fields.js';
import { MAIL_BLOCKS, MAIL_VARS, MAIL_STYLE, compileMail, fillMail } from '../mailer.js';

const ALIGN = ['align', 'Alineación', [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']]];
const sel = (key, label, options, extra = {}) => ({ key, label, type: 'select', options, ...extra });
const txt = (key, label, extra = {}) => ({ key, label, type: 'text', ...extra });
const area = (key, label, extra = {}) => ({ key, label, type: 'textarea', rows: 5, ...extra });
const col = (key, label, def) => ({ key, label, type: 'color', default: def });
const rng = (key, label, min, max, def, unit = ' px') => ({ key, label, type: 'range', min, max, default: def, unit });
const PAD = [rng('padTop', 'Espacio arriba', 0, 80, 10), rng('padBottom', 'Espacio abajo', 0, 80, 10)];
const FORMAT = 'Formato: **negrita**, *cursiva*, [texto del enlace](https://…). Deja una línea en blanco para un nuevo párrafo.';
const FONTS = [['Arial,Helvetica,sans-serif', 'Arial / Helvetica'], ['Verdana,Geneva,sans-serif', 'Verdana'], ['Tahoma,Geneva,sans-serif', 'Tahoma'], ['\'Trebuchet MS\',Helvetica,sans-serif', 'Trebuchet'], ['Georgia,\'Times New Roman\',serif', 'Georgia (serif)'], ['\'Courier New\',Courier,monospace', 'Courier (mono)']];
const IMG_HELP = 'Imagen de la biblioteca o incluida en el sitio. Para la mejor compatibilidad (Outlook) usa JPG o PNG.';

export const BLOCK_FIELDS = {
  header: [txt('eyebrow', 'Antetítulo'), txt('title', 'Título'), rng('size', 'Tamaño del título', 14, 48, 26), sel(...ALIGN), col('bg', 'Fondo', '#050d18'), col('color', 'Color del título', '#ffffff'), col('accent', 'Color del antetítulo', '#00e5e3'), { key: 'logo', label: 'Logo (opcional)', type: 'image', help: IMG_HELP }, rng('logoWidth', 'Ancho del logo', 40, 400, 140), rng('padTop', 'Espacio arriba', 0, 80, 28), rng('padBottom', 'Espacio abajo', 0, 80, 28)],
  heading: [txt('text', 'Título'), rng('size', 'Tamaño', 12, 48, 22), sel(...ALIGN), col('color', 'Color', '#071c30'), col('bg', 'Fondo de la fila', '#ffffff'), ...PAD],
  text: [area('text', 'Texto', { help: FORMAT, rows: 7 }), rng('size', 'Tamaño de letra', 11, 24, 15), sel(...ALIGN), col('color', 'Color del texto', '#071c30'), col('link', 'Color de los enlaces', '#1d5fd1'), col('bg', 'Fondo de la fila', '#ffffff'), ...PAD],
  image: [{ key: 'src', label: 'Imagen', type: 'image', help: IMG_HELP }, txt('alt', 'Texto alternativo', { help: 'Se lee cuando el correo bloquea las imágenes.' }), { key: 'href', label: 'Enlace al hacer clic (opcional)', type: 'link' }, rng('width', 'Ancho', 10, 100, 100, ' %'), rng('radius', 'Bordes redondeados', 0, 40, 12), sel(...ALIGN), { key: 'full', label: 'De borde a borde (sin márgenes)', type: 'toggle', defaultOn: false }, col('bg', 'Fondo de la fila', '#ffffff'), ...PAD],
  imagetext: [{ key: 'src', label: 'Imagen', type: 'image', help: IMG_HELP }, txt('alt', 'Texto alternativo'), { key: 'href', label: 'Enlace de la imagen', type: 'link' }, sel('side', 'Imagen a la', [['left', 'Izquierda'], ['right', 'Derecha']]), txt('title', 'Título'), area('text', 'Texto', { help: FORMAT }), txt('btnLabel', 'Texto del enlace (opcional)'), { key: 'btnHref', label: 'Enlace', type: 'link' }, col('btnColor', 'Color del enlace', '#1d5fd1'), rng('radius', 'Bordes de la imagen', 0, 40, 12), col('bg', 'Fondo de la fila', '#ffffff'), ...PAD],
  button: [txt('label', 'Texto del botón'), { key: 'href', label: 'Enlace', type: 'link', help: 'Página del sitio (contacto.html), web externa, mailto: o una variable como {whatsapp}.' }, sel('style', 'Estilo', [['solid', 'Relleno'], ['outline', 'Contorno']]), col('bg', 'Color del botón', '#00e5e3'), col('color', 'Color del texto', '#050d18'), sel('radius', 'Forma', [[999, 'Píldora'], [10, 'Redondeado'], [0, 'Recto']]), sel(...ALIGN), { key: 'full', label: 'Ancho completo', type: 'toggle', defaultOn: false }, txt('label2', 'Segundo botón (opcional)'), { key: 'href2', label: 'Enlace del segundo botón', type: 'link' }, col('bg', 'Fondo de la fila', '#ffffff'), ...PAD],
  divider: [col('color', 'Color de la línea', '#e3e8ef'), ...PAD],
  spacer: [rng('height', 'Altura', 4, 200, 24)],
  quote: [{ type: 'html', html: 'Aquí se inserta automáticamente el detalle de cada cotización: precio o rango, opciones elegidas por paso, subtotal, IVA, total, anticipo y mensualidad. Muévelo arriba o abajo para cambiar su posición.' }],
  note: [{ type: 'html', html: 'Muestra la nota que escribes al enviar la propuesta final desde «Cotizaciones recibidas». Si no escribes nota, no aparece.' }],
  footer: [area('text', 'Texto del pie', { help: FORMAT }), { key: 'unsubscribe', label: 'Incluir enlace «Darme de baja»', type: 'toggle', defaultOn: true, help: 'En campañas el enlace de baja es obligatorio: si lo quitas, se añade igual al final del correo.' }, txt('unsubLabel', 'Texto del enlace de baja'), sel(...ALIGN), col('color', 'Color del texto', '#7a8b9b'), col('bg', 'Fondo', '#f4f6f9'), rng('padTop', 'Espacio arriba', 0, 80, 18), rng('padBottom', 'Espacio abajo', 0, 80, 18)],
  html: [{ key: 'code', label: 'HTML', type: 'code', help: 'Para usuarios avanzados: una fila de tabla de correo. Se quitan scripts y eventos.' }, ...PAD],
};
const STYLE_FIELDS = [col('bg', 'Fondo del correo', MAIL_STYLE.bg), col('card', 'Fondo del contenido', MAIL_STYLE.card), col('text', 'Color del texto', MAIL_STYLE.text), col('muted', 'Texto secundario', MAIL_STYLE.muted), col('accent', 'Color de acento (botones)', MAIL_STYLE.accent), col('dark', 'Color oscuro (cabecera)', MAIL_STYLE.dark), sel('font', 'Tipografía', FONTS), rng('width', 'Ancho del correo', 480, 760, 640), rng('radius', 'Bordes del contenido', 0, 40, 16)];

export const newBlock = (type) => ({
  header: { type, eyebrow: '{sitio}', title: 'Título del correo' },
  heading: { type, text: 'Un título claro' },
  text: { type, text: 'Escribe aquí tu mensaje. Puedes usar **negrita** y [enlaces](https://ejemplo.com).' },
  image: { type, src: '', alt: '', width: 100 },
  imagetext: { type, src: '', title: 'Título', text: 'Describe tu producto o servicio en dos líneas.', btnLabel: 'Ver más', btnHref: 'index.html', side: 'left' },
  button: { type, label: 'Hablemos ↗', href: 'contacto.html', align: 'center' },
  divider: { type },
  spacer: { type, height: 24 },
  quote: { type },
  note: { type },
  footer: { type, text: '{sitio} · {correo_sitio}', unsubscribe: true },
  html: { type, code: '<tr><td style="padding:12px 32px">HTML</td></tr>' },
}[type] || { type });

const summary = (b) => {
  const t = String(b.title || b.text || b.label || b.eyebrow || b.alt || b.code || '').replace(/[*_[\]()]/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 38 ? `${t.slice(0, 38)}…` : t;
};

/* design: { style, blocks } (se edita en el lugar). kind: 'quote' | 'campaign'. sampleVars: variables de ejemplo */
export function mailEditor({ design, kind = 'campaign', sampleVars = {}, onChange = () => {} }) {
  design.style = { ...MAIL_STYLE, ...(design.style || {}) };
  if (!Array.isArray(design.blocks)) design.blocks = [];
  let current = -1;
  let device = 'desktop';
  let dragFrom = null;
  const layers = h('ol.me-layers');
  const inspector = h('div.me-inspector');
  const frame = h('iframe.me-frame', { title: 'Vista previa del correo', sandbox: 'allow-same-origin' });
  const stage = h('div.me-stage', frame);
  const fire = () => { onChange(); refresh(); };
  const refresh = debounce(() => paintPreview(), 120);

  const palette = h('div.me-palette', Object.entries(MAIL_BLOCKS).filter(([, d]) => !d.only || d.only === kind).map(([type, d]) => h('button.me-add', {
    type: 'button', draggable: 'true', title: `Añadir ${d.label.toLowerCase()}`,
    ondragstart: (e) => { e.dataTransfer.setData('text/x-block', type); e.dataTransfer.effectAllowed = 'copy'; },
    onclick: () => add(type),
  }, icon(d.icon), h('span', d.label))));

  function add(type, at) {
    const pos = at ?? (current >= 0 ? current + 1 : design.blocks.length - (design.blocks.length && design.blocks[design.blocks.length - 1].type === 'footer' ? 1 : 0));
    design.blocks.splice(pos, 0, newBlock(type));
    current = pos;
    fire(); paintLayers(); paintInspector();
  }
  function move(from, to) {
    if (to < 0 || to >= design.blocks.length || from === to) return;
    const [b] = design.blocks.splice(from, 1);
    design.blocks.splice(to, 0, b);
    current = to;
    fire(); paintLayers(); paintInspector();
  }
  function select(i) { current = i; paintLayers(); paintInspector(); highlight(); }

  function paintLayers() {
    clear(layers);
    if (!design.blocks.length) layers.append(h('li.me-empty', 'Añade bloques desde arriba o arrástralos aquí.'));
    design.blocks.forEach((b, i) => {
      const d = MAIL_BLOCKS[b.type] || { label: b.type, icon: 'dot' };
      layers.append(h(`li.me-layer${i === current ? '.is-on' : ''}${b.hidden ? '.is-hidden' : ''}`, {
        draggable: 'true',
        ondragstart: (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-layer', String(i)); },
        ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('is-over'); },
        ondragleave: (e) => e.currentTarget.classList.remove('is-over'),
        ondrop: (e) => {
          e.preventDefault();
          const t = e.dataTransfer.getData('text/x-block');
          if (t) add(t, i); else if (dragFrom !== null) move(dragFrom, i);
          dragFrom = null;
        },
      },
      h('button.me-layer__main', { type: 'button', onclick: () => select(i) }, h('span.me-grip', icon('drag')), icon(d.icon), h('span.me-layer__txt', h('strong', d.label), h('small', summary(b)))),
      h('span.me-layer__acts',
        h('button.iconbtn', { type: 'button', title: b.hidden ? 'Oculto: clic para mostrar' : 'Ocultar en el correo', onclick: () => { b.hidden = !b.hidden; fire(); paintLayers(); } }, icon(b.hidden ? 'eyeoff' : 'eye')),
        h('button.iconbtn', { type: 'button', title: 'Subir', disabled: i === 0, onclick: () => move(i, i - 1) }, icon('up')),
        h('button.iconbtn', { type: 'button', title: 'Bajar', disabled: i === design.blocks.length - 1, onclick: () => move(i, i + 1) }, icon('down')),
        h('button.iconbtn', { type: 'button', title: 'Duplicar', onclick: () => { design.blocks.splice(i + 1, 0, JSON.parse(JSON.stringify(b))); current = i + 1; fire(); paintLayers(); paintInspector(); } }, icon('copy')),
        h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: () => { design.blocks.splice(i, 1); current = -1; fire(); paintLayers(); paintInspector(); } }, icon('trash')))));
    });
  }
  layers.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-block')) e.preventDefault(); });
  layers.addEventListener('drop', (e) => { const t = e.dataTransfer.getData('text/x-block'); if (t && e.target === layers) { e.preventDefault(); add(t, design.blocks.length); } });

  const varsBox = () => h('div.me-vars', h('p.field__label', 'Variables (clic para copiar)'),
    h('div.me-chips', (MAIL_VARS[kind] || []).map(([v, label]) => h('button.chip', { type: 'button', title: label, onclick: () => { (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast(`${v} copiado: pégalo en cualquier texto`), () => toast(v)); } }, v))));

  function paintInspector() {
    clear(inspector);
    const b = design.blocks[current];
    if (!b) {
      put(inspector, h('div.me-insp__head', h('h3', 'Estilo general'), h('p.muted.small', 'Haz clic en un bloque de la vista previa para editarlo.')),
        renderFields(STYLE_FIELDS, design.style, { noDraft: true, onChange: fire }), varsBox());
      return;
    }
    const d = MAIL_BLOCKS[b.type] || { label: b.type };
    put(inspector,
      h('div.me-insp__head', h('h3', d.label), h('div.me-insp__acts',
        h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => select(-1) }, icon('left'), 'Estilo general'))),
      renderFields(BLOCK_FIELDS[b.type] || [], b, { noDraft: true, onChange: (k) => { fire(); if (['text', 'title', 'label', 'eyebrow'].includes(k)) paintLayersSoon(); } }),
      varsBox());
  }
  const paintLayersSoon = debounce(paintLayers, 400);

  function paintPreview() {
    const html = fillMail(compileMail(design, { editor: true }), { ...sampleVars, asunto: '' }, { origen: location.origin, desuscribir: '#', preheader: '' })
      .replace('</head>', '<style>[data-b]{cursor:pointer;outline:2px solid transparent;outline-offset:-2px;transition:outline-color .15s}[data-b]:hover{outline-color:rgba(0,170,200,.45)}[data-b].is-sel{outline-color:#00b8d4}a{pointer-events:none}</style></head>');
    const doc = frame.contentDocument;
    const y = doc && doc.scrollingElement ? doc.scrollingElement.scrollTop : 0;
    frame.srcdoc = html;
    frame.onload = () => {
      const d2 = frame.contentDocument;
      if (!d2) return;
      d2.scrollingElement.scrollTop = y;
      d2.addEventListener('click', (e) => { const el = e.target.closest('[data-b]'); e.preventDefault(); select(el ? Number(el.dataset.b) : -1); });
      highlight();
      fit();
    };
  }
  function highlight() {
    const d2 = frame.contentDocument;
    if (!d2) return;
    d2.querySelectorAll('[data-b].is-sel').forEach((el) => el.classList.remove('is-sel'));
    const el = d2.querySelector(`[data-b="${current}"]`);
    if (el) { el.classList.add('is-sel'); const r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > d2.defaultView.innerHeight) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  function fit() { stage.classList.toggle('is-mobile', device === 'mobile'); }

  const deviceBar = h('div.me-devices', ['desktop', 'mobile'].map((d) => h(`button.iconbtn${d === device ? '.is-on' : ''}`, { type: 'button', title: d === 'desktop' ? 'Escritorio' : 'Celular', onclick: (e) => { device = d; e.currentTarget.parentNode.querySelectorAll('.iconbtn').forEach((x) => x.classList.toggle('is-on', x === e.currentTarget)); fit(); } }, icon(d))));

  const el = h('div.me',
    h('aside.me-left', h('p.me-title', 'Añadir bloque'), palette, h('p.me-title', 'Estructura'), layers),
    h('section.me-center', h('div.me-bar', h('span.muted.small', 'Vista previa con datos de ejemplo'), deviceBar), stage),
    h('aside.me-right', inspector));
  paintLayers(); paintInspector(); paintPreview();
  return { el, refresh: () => { paintLayers(); paintInspector(); paintPreview(); } };
}
