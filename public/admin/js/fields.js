/* Elemente CMS — generador de formularios, selector de medios e iconos. */
import { h, icon, clear, state, changed, modal, toast, api, slugify, fmtSize, confirmDialog, $ } from './core.js';
import { BUILTIN_IMAGES, ICONS as SITE_ICONS, FONT_LIBRARY, rich, listRoutes, sanitizeSvg } from '../render.js';

const uid = (() => { let n = 0; return (p = 'f') => `${p}${++n}`; })();

/* ---------- imágenes ---------- */
export const BRAND_IMAGES = ['/assets/video/nucleo-loop-poster.webp', '/assets/images/brand-eye.webp', '/assets/branding/elemente-oscuro-480.webp', '/assets/branding/elemente-oscuro-960.webp', '/assets/branding/elemente-claro-480.webp', '/assets/branding/elemente-logo-original.jpg', '/assets/branding/isotipo-192.webp', '/assets/branding/isotipo-192.png', '/assets/branding/isotipo-32.png'];
export const thumbUrl = (v) => (!v ? '' : BUILTIN_IMAGES.includes(v) ? `/assets/images/${v}-640.webp` : v);
const isRaster = (t) => /^image\/(png|jpeg|webp|avif)$/.test(t);

async function loadMedia(force) {
  if (!state.media || force) state.media = (await api('/api/admin/media')).items;
  return state.media;
}

function readImage(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ img: null, url, w: 0, h: 0 });
    img.src = url;
  });
}
/* Optimiza imágenes grandes: máximo 2400 px y WebP de alta calidad */
export async function uploadFiles(files, { optimize = true, onProgress } = {}) {
  const out = [];
  let i = 0;
  for (const original of files) {
    i++;
    onProgress && onProgress(i, files.length, original.name);
    let file = original;
    let w = 0, hgt = 0;
    if (original.type.startsWith('image/') && original.type !== 'image/svg+xml') {
      const { img, url, w: W, h: H } = await readImage(original);
      w = W; hgt = H;
      if (img && optimize && isRaster(original.type) && (W > 2400 || H > 2400 || original.size > 1.5 * 1024 * 1024 || original.type !== 'image/webp')) {
        const k = Math.min(1, 2400 / Math.max(W, H));
        const c = document.createElement('canvas');
        c.width = Math.round(W * k); c.height = Math.round(H * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.86));
        if (blob && blob.size < original.size) { file = new File([blob], original.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }); w = c.width; hgt = c.height; }
      }
      URL.revokeObjectURL(url);
    }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('width', w); fd.append('height', hgt);
    fd.append('alt', original.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' '));
    try { const r = await api('/api/admin/media', { method: 'POST', form: fd }); out.push(r.item); }
    catch (e) { toast(`${original.name}: ${e.message}`, 'error', 6000); }
  }
  if (state.media) state.media = [...out, ...state.media];
  return out;
}

export function dropzone(onFiles, { accept = 'image/*,video/mp4,application/pdf', label = 'Arrastra archivos aquí o haz clic para subir' } = {}) {
  const input = h('input', { type: 'file', multiple: true, accept, hidden: true, onchange: () => { onFiles([...input.files]); input.value = ''; } });
  const zone = h('label.dropzone', { tabindex: '0', onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } } }, input, icon('upload'), h('strong', label), h('small', 'WebP, PNG, JPG, GIF, SVG, AVIF, PDF o MP4 · máx. 12 MB'));
  ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('is-over'); }));
  zone.addEventListener('drop', (e) => onFiles([...e.dataTransfer.files]));
  return zone;
}

export const SITE_VIDEOS = ['/assets/video/nucleo-loop.mp4', '/assets/video/elemente-reel.mp4'];
const isVideoUrl = (v) => /youtu\.?be|vimeo\.com|\.(mp4|webm|mov)(\?|$)/i.test(String(v || ''));
export function mediaPicker({ current, title, kind = 'image' } = {}) {
  title = title || (kind === 'video' ? 'Elegir video' : 'Elegir imagen');
  return new Promise((resolve) => {
    let picked = null;
    const tabs = [['lib', 'Biblioteca'], ['site', kind === 'video' ? 'Videos del sitio' : 'Imágenes del sitio'], ['up', 'Subir'], ['url', kind === 'video' ? 'YouTube / Vimeo / URL' : 'URL externa']];
    const body = h('div.picker');
    const nav = h('div.tabs', tabs.map(([k, l]) => h('button.tab', { type: 'button', 'data-k': k, onclick: () => show(k) }, l)));
    const pane = h('div.picker__pane');
    body.append(nav, pane);
    const choose = (v) => { picked = v; m.close(); };
    const tile = (v, label, meta) => h(`button.tile${v === current ? '.is-current' : ''}`, { type: 'button', onclick: () => choose(v), title: label }, kind === 'video' ? h('video', { src: v, muted: true, preload: 'metadata', playsinline: true }) : h('img', { src: thumbUrl(v), alt: '', loading: 'lazy' }), h('span.tile__label', label), meta ? h('span.tile__meta', meta) : null);
    async function show(k) {
      nav.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.k === k));
      clear(pane);
      if (k === 'lib') {
        pane.append(h('p.muted', 'Cargando…'));
        const items = (await loadMedia()).filter((it) => it.type.startsWith(kind === 'video' ? 'video/' : 'image/'));
        clear(pane);
        if (!items.length) pane.append(h('div.empty', icon('image'), h('p', kind === 'video' ? 'Aún no hay videos subidos.' : 'Aún no hay imágenes subidas.'), h('button.btn.btn--primary', { type: 'button', onclick: () => show('up') }, 'Subir la primera')));
        else pane.append(h('div.tiles', items.map((it) => tile(`/media/${it.id}`, it.alt || it.name, kind === 'video' ? fmtSize(it.size) : `${it.width || '?'}×${it.height || '?'} · ${fmtSize(it.size)}`))));
      }
      if (k === 'site') pane.append(h('div.tiles', kind === 'video' ? SITE_VIDEOS.map((v) => tile(v, v.split('/').pop(), 'Video de muestra')) : [...BUILTIN_IMAGES.map((v) => tile(v, v, 'Responsiva 640–1920')), ...BRAND_IMAGES.map((v) => tile(v, v.split('/').pop(), 'Identidad'))]));
      if (k === 'up') {
        const opt = h('input', { type: 'checkbox', checked: true });
        const status = h('p.muted');
        pane.append(dropzone(async (files) => {
          const items = await uploadFiles(files, { optimize: opt.checked, onProgress: (i, n, name) => (status.textContent = `Subiendo ${i}/${n}: ${name}…`) });
          status.textContent = '';
          if (items.length === 1 && items[0].type.startsWith(kind === 'video' ? 'video/' : 'image/')) choose(`/media/${items[0].id}`);
          else if (items.length) { toast(`${items.length} archivos subidos`); show('lib'); }
        }, { accept: kind === 'video' ? 'video/mp4' : 'image/*', label: kind === 'video' ? 'Arrastra un video MP4 (máx. 12 MB) o haz clic para subir' : undefined }), kind === 'video' ? h('p.field__help', 'Consejo: exporta en MP4 (H.264), 1280–1920 px de ancho y sin audio para que se reproduzca automáticamente. Para videos largos usa YouTube o Vimeo.') : h('label.check', opt, h('span', 'Optimizar automáticamente (WebP, máx. 2400 px)')), status);
      }
      if (k === 'url') {
        const inp = h('input.input', { placeholder: kind === 'video' ? 'https://www.youtube.com/watch?v=… o https://vimeo.com/…' : 'https://…/imagen.webp', value: /^https?:/.test(current || '') ? current : '' });
        pane.append(h('label.field', h('span.field__label', kind === 'video' ? 'Enlace del video' : 'Dirección de la imagen'), inp), kind === 'video' ? h('p.field__help', 'Los videos de YouTube y Vimeo se cargan solo cuando el visitante acepta contenido externo en la barra de cookies.') : null, h('button.btn.btn--primary', { type: 'button', onclick: () => { const v = inp.value.trim(); if (/^https?:\/\//.test(v) && (kind !== 'video' || isVideoUrl(v))) choose(v); else toast(kind === 'video' ? 'Pega un enlace de YouTube, Vimeo o un archivo .mp4' : 'Escribe una URL que empiece por https://', 'warn'); } }, kind === 'video' ? 'Usar este video' : 'Usar esta imagen'));
      }
    }
    const m = modal({ title, body, wide: true, onClose: () => resolve(picked) });
    show(kind === 'video' ? (/^https?:/.test(current || '') ? 'url' : SITE_VIDEOS.includes(current) ? 'site' : 'lib') : String(current || '').startsWith('/media/') || !current ? 'lib' : BUILTIN_IMAGES.includes(current) || BRAND_IMAGES.includes(current) ? 'site' : 'lib');
  });
}

export function iconPicker(current, allowEmpty) {
  return new Promise((resolve) => {
    let picked;
    const all = [...Object.entries(SITE_ICONS).map(([id, svg]) => ({ id, svg })), ...(state.draft.icons || [])];
    const body = h('div',
      h('p.muted', 'Iconos de trazo coherentes con el sitio. Puedes añadir los tuyos en Apariencia → Iconos.'),
      h('div.icon-grid', [
        allowEmpty ? h('button.icon-tile', { type: 'button', onclick: () => { picked = ''; m.close(); } }, h('span.icon-tile__svg', '—'), h('small', 'Sin icono')) : null,
        ...all.map((it) => h(`button.icon-tile${it.id === current ? '.is-current' : ''}`, { type: 'button', onclick: () => { picked = it.id; m.close(); } }, h('span.icon-tile__svg', { html: `<svg viewBox="0 0 24 24">${sanitizeSvg(it.svg)}</svg>` }), h('small', it.label || it.id))),
      ]));
    const m = modal({ title: 'Elegir icono', body, wide: true, onClose: () => resolve(picked) });
  });
}

/* Lista de destinos internos para los campos de enlace */
export function linkDatalist() {
  let dl = $('#cms-links');
  if (!dl) { dl = h('datalist#cms-links'); document.body.append(dl); }
  clear(dl);
  const routes = listRoutes(state.draft).filter((r) => r !== '404.html');
  [...routes, '#contenido', 'contacto.html?servicio=', `mailto:${state.draft.settings.email}`].forEach((r) => dl.append(h('option', { value: r })));
  return dl;
}

/* ---------- generador de campos ---------- */
function wrap(f, control, extra) {
  const id = control.id || (control.id = uid());
  return h(`div.field.field--${f.type}${f.short ? '.field--short' : ''}`,
    f.label ? h('label.field__label', { for: id }, f.label) : null,
    control,
    f.help ? h('p.field__help', f.help) : null,
    extra || null);
}

export function renderFields(fields, obj, opts = {}) {
  const frag = h('div.fields');
  for (const f of fields) {
    if (f.when && !f.when(obj)) continue;
    const el = renderField(f, obj, opts);
    if (el) frag.append(el);
  }
  return frag;
}

function renderField(f, obj, opts) {
  const C = state.draft;
  const set = (v, silent) => { obj[f.key] = v; if (!opts.noDraft) changed({ silent }); opts.onChange && opts.onChange(f.key, v); };
  const val = obj[f.key];
  switch (f.type) {
    case 'html': return h('p.note.small', { html: f.html || '' });
    case 'text': case 'slug': {
      const inp = h('input.input', { type: 'text', value: val ?? '', placeholder: f.placeholder || '', oninput: () => { set(f.slug ? inp.value : inp.value); cnt && (cnt.textContent = `${inp.value.length}`); } });
      if (f.type === 'slug' || f.slug) inp.addEventListener('change', () => { inp.value = slugify(inp.value) || (val ?? ''); set(inp.value); });
      const cnt = f.counter ? h('span.counter', `${String(val || '').length}`) : null;
      if (f.type === 'slug') {
        return wrap(f, h('div.input-group', h('span.input-group__pre', `/${f.prefix || ''}`), inp, h('span.input-group__post', '.html')));
      }
      return wrap(f, inp, cnt);
    }
    case 'textarea': case 'code': {
      const ta = h(`textarea.input${f.type === 'code' ? '.input--code' : ''}`, { rows: f.rows || (f.type === 'code' ? 14 : 3), placeholder: f.placeholder || null, spellcheck: f.type !== 'code', oninput: () => { set(ta.value); auto(); if (cnt) { cnt.textContent = `${ta.value.length}/${f.counter}`; cnt.classList.toggle('is-over', ta.value.length > f.counter); } } }, val ?? '');
      const auto = () => { if (f.type === 'code') return; ta.style.height = 'auto'; ta.style.height = `${Math.min(520, ta.scrollHeight + 2)}px`; };
      requestAnimationFrame(auto);
      const cnt = f.counter ? h('span.counter', `${String(val || '').length}/${f.counter}`) : null;
      return wrap(f, ta, cnt);
    }
    case 'title': {
      const prev = h('div.title-preview', { html: rich(val || '') || '&nbsp;' });
      const inp = h('input.input', { type: 'text', value: val ?? '', oninput: () => { set(inp.value); prev.innerHTML = rich(inp.value) || '&nbsp;'; } });
      const italic = h('button.mini', { type: 'button', title: 'Marcar selección en cursiva', onclick: () => {
        const { selectionStart: a, selectionEnd: b, value } = inp;
        if (a === b) { toast('Selecciona primero el texto que quieres destacar.', 'warn'); return; }
        const clean = value.replace(/\*/g, '');
        const sa = value.slice(0, a).replace(/\*/g, '').length, sb = value.slice(0, b).replace(/\*/g, '').length;
        inp.value = `${clean.slice(0, sa)}*${clean.slice(sa, sb)}*${clean.slice(sb)}`;
        inp.dispatchEvent(new Event('input'));
      } }, h('em', 'I'), ' Destacar');
      return wrap(f, h('div.title-field', h('div.input-group', inp, italic), prev));
    }
    case 'amount': {
      /* número exacto (precios, porcentajes): admite decimales y negativos si se permite */
      const inp = h('input.input.input--amount', { type: 'number', step: f.step || 'any', value: val ?? '', min: f.min, max: f.max, inputmode: 'decimal', oninput: () => { const v = inp.value === '' ? 0 : Number(inp.value); if (Number.isFinite(v)) set(v); } });
      return wrap(f, h('div.amount', f.prefix ? h('span.amount__fix', f.prefix) : null, inp, f.unit ? h('span.amount__fix', f.unit) : null));
    }
    case 'range': case 'number': {
      const out = h('output.range__out', `${val ?? f.default ?? ''}${f.unit || ''}`);
      const inp = h('input.range', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: val ?? f.default ?? f.min, oninput: () => { out.textContent = `${inp.value}${f.unit || ''}`; set(Number(inp.value)); } });
      const reset = f.default != null ? h('button.btn.btn--sm.btn--ghost', { type: 'button', title: 'Volver al valor normal', onclick: () => { inp.value = f.default; out.textContent = `${f.default}${f.unit || ''}`; set(f.default); } }, 'Normal') : null;
      return wrap(f, h('div.range-wrap', inp, out, reset));
    }
    case 'color': {
      const txt = h('input.input.input--hex', { value: val || f.default || '#000000', maxlength: 9, onchange: () => { if (/^#[0-9a-f]{3,8}$/i.test(txt.value)) { pick.value = txt.value.slice(0, 7); set(txt.value); } else txt.value = val; } });
      const pick = h('input.color', { type: 'color', value: String(val || f.default || '#000000').slice(0, 7), oninput: () => { txt.value = pick.value; set(pick.value); } });
      return wrap(f, h('div.color-wrap', pick, txt));
    }
    case 'toggle': {
      const id = uid();
      const inp = h('input', { type: 'checkbox', id, checked: val !== false && val !== undefined ? !!val : f.defaultOn === true, onchange: () => set(inp.checked) });
      if (val === undefined && f.key) inp.checked = f.key === 'published' || f.key === 'comments' || f.key === 'useGlobal' || f.key === 'enabled' || f.key === 'inHeader' || f.key === 'autoplay' || f.key.startsWith('show');
      return h('div.field.field--toggle', h('label.switch', { for: id }, inp, h('span.switch__ui'), h('span.switch__text', f.label)), f.help ? h('p.field__help', f.help) : null);
    }
    case 'select': {
      const sel = h('select.input', { onchange: () => { const o = f.options.find(([v]) => String(v) === sel.value); set(o ? o[0] : sel.value); } }, f.options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(val ?? f.options[0][0]) }, l)));
      return wrap(f, sel);
    }
    case 'font': {
      const sample = h('div.font-sample', 'Aa — Estrategia visual inteligente');
      const apply = () => { const lib = FONT_LIBRARY[sel.value]; sample.style.fontFamily = lib ? lib.stack : ''; if (lib && lib.google && !document.querySelector(`link[data-font="${sel.value}"]`)) document.head.append(h('link', { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${lib.google}&display=swap`, 'data-font': sel.value })); };
      const sel = h('select.input', { onchange: () => { set(sel.value); apply(); } }, [...(f.allowEmpty ? [h('option', { value: '', selected: !val }, f.emptyLabel || 'Igual que el tema')] : []), ...Object.entries(FONT_LIBRARY).map(([name, lib]) => h('option', { value: name, selected: name === val }, `${name}${lib.local ? ' · incluida' : ' · Google Fonts'}`))]);
      requestAnimationFrame(apply);
      return wrap(f, h('div', sel, sample));
    }
    case 'servicePhotos': {
      const list = ((C && C.services) || []).filter((s) => s && s.slug);
      return h('fieldset.group.svc-photos', h('legend', f.label), f.help ? h('p.field__help', f.help) : null,
        list.length ? list.map((s) => renderField({ key: 'photo', type: 'image', label: s.short || s.title || s.slug }, s, opts)) : h('p.muted.small', 'Aún no hay servicios.'));
    }
    case 'image': {
      const thumb = h('div.img-field__thumb');
      const path = h('code.img-field__path');
      const paint = () => { clear(thumb); const v = obj[f.key]; if (v) thumb.append(h('img', { src: thumbUrl(v), alt: '' })); else thumb.append(icon('image')); path.textContent = v || 'Sin imagen'; rm.hidden = !v; };
      const pick = h('button.btn.btn--sm', { type: 'button', onclick: async () => { const v = await mediaPicker({ current: obj[f.key] }); if (v != null) { set(v); paint(); } } }, icon('image'), 'Elegir');
      const rm = h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => { set(''); paint(); } }, 'Quitar');
      paint();
      return wrap(f, h('div.img-field', h('button.img-field__btn', { type: 'button', onclick: () => pick.click(), 'aria-label': 'Cambiar imagen' }, thumb), h('div.img-field__side', path, h('div.row', pick, rm))));
    }
    case 'video': {
      const thumb = h('div.img-field__thumb');
      const path = h('code.img-field__path');
      const paint = () => {
        clear(thumb);
        const v = obj[f.key];
        if (v && /\.(mp4|webm|mov)(\?|$)|^\/media\//i.test(v)) thumb.append(h('video', { src: v, muted: true, preload: 'metadata' }));
        else thumb.append(icon(v ? 'external' : 'image'));
        path.textContent = v || 'Sin video';
        rm.hidden = !v;
      };
      const pick = h('button.btn.btn--sm', { type: 'button', onclick: async () => { const v = await mediaPicker({ current: obj[f.key], kind: 'video' }); if (v != null) { set(v); paint(); } } }, icon('image'), 'Elegir video');
      const rm = h('button.btn.btn--sm.btn--ghost', { type: 'button', onclick: () => { set(''); paint(); } }, 'Quitar');
      paint();
      return wrap(f, h('div.img-field', h('button.img-field__btn', { type: 'button', onclick: () => pick.click(), 'aria-label': 'Cambiar video' }, thumb), h('div.img-field__side', path, h('div.row', pick, rm))));
    }
    case 'icon': {
      const prev = h('span.icon-prev');
      const paint = () => { const id = obj[f.key]; const custom = (C.icons || []).find((i) => i.id === id); prev.innerHTML = id ? `<svg viewBox="0 0 24 24">${sanitizeSvg(custom ? custom.svg : SITE_ICONS[id] || '')}</svg>` : '—'; lab.textContent = id || 'Sin icono'; };
      const lab = h('span');
      const b = h('button.btn.btn--sm', { type: 'button', onclick: async () => { const v = await iconPicker(obj[f.key], f.allowEmpty); if (v !== undefined) { set(v); paint(); } } }, prev, lab);
      paint();
      return wrap(f, b);
    }
    case 'link': {
      linkDatalist();
      const inp = h('input.input', { type: 'text', value: val ?? '', list: 'cms-links', placeholder: 'contacto.html, #ancla o https://…', oninput: () => set(inp.value.trim()) });
      return wrap(f, h('div.input-group', h('span.input-group__pre', icon('link')), inp));
    }
    case 'service': {
      const sel = h('select.input', { onchange: () => set(sel.value) }, h('option', { value: '' }, '— Ninguno —'), (C.services || []).map((s) => h('option', { value: s.slug, selected: s.slug === val }, s.title)));
      return wrap(f, sel);
    }
    case 'services': {
      const cur = new Set(val || []);
      const box = h('div.chips', (C.services || []).map((s) => {
        const c = h('input', { type: 'checkbox', checked: cur.has(s.slug), onchange: () => { c.checked ? cur.add(s.slug) : cur.delete(s.slug); set((C.services || []).map((x) => x.slug).filter((x) => cur.has(x))); } });
        return h('label.chip', c, h('span', s.short || s.title));
      }));
      return wrap(f, box);
    }
    case 'tags': {
      const cur = new Set(String(val || '').split(/\s+/).filter(Boolean));
      const box = h('div.chips', (f.source ? f.source(C) : ((C.portfolio || {}).filters || [])).map((t) => {
        const c = h('input', { type: 'checkbox', checked: cur.has(t.key), onchange: () => { c.checked ? cur.add(t.key) : cur.delete(t.key); set([...cur].join(' ')); } });
        return h('label.chip', c, h('span', t.label));
      }));
      return wrap({ ...f, help: f.help || 'Los filtros se definen en Contenido → Portafolio y filtros.' }, box);
    }
    case 'strings': return wrap(f, stringList(f, obj, set));
    case 'list': return listField(f, obj, opts);
    case 'group': {
      if (!obj[f.key] || typeof obj[f.key] !== 'object') obj[f.key] = {};
      return h('fieldset.group', f.label ? h('legend', f.label) : null, renderFields(f.fields, obj[f.key], opts));
    }
    default: return null;
  }
}

function stringList(f, obj, set) {
  if (!Array.isArray(obj[f.key])) obj[f.key] = [];
  const list = obj[f.key];
  const box = h('div.strings');
  const paint = (focusIdx) => {
    clear(box);
    list.forEach((s, i) => {
      const inp = f.multiline
        ? h('textarea.input', { rows: 2, oninput: () => { list[i] = inp.value; set(list); inp.style.height = 'auto'; inp.style.height = `${inp.scrollHeight + 2}px`; } }, s)
        : h('input.input', { value: s, oninput: () => { list[i] = inp.value; set(list); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); list.splice(i + 1, 0, ''); set(list); paint(i + 1); } } });
      box.append(h('div.strings__row',
        h('span.strings__num', String(i + 1).padStart(2, '0')), inp,
        h('div.strings__actions',
          h('button.iconbtn', { type: 'button', title: 'Subir', disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; set(list); paint(); } }, icon('up')),
          h('button.iconbtn', { type: 'button', title: 'Bajar', disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; set(list); paint(); } }, icon('down')),
          h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: () => { list.splice(i, 1); set(list); paint(); } }, icon('trash')))));
      if (focusIdx === i) requestAnimationFrame(() => inp.focus());
      if (f.multiline) requestAnimationFrame(() => { inp.style.height = 'auto'; inp.style.height = `${inp.scrollHeight + 2}px`; });
    });
    box.append(h('button.btn.btn--sm.btn--ghost.add', { type: 'button', onclick: () => { list.push(''); set(list); paint(list.length - 1); } }, icon('plus'), f.addLabel || 'Añadir'));
  };
  paint();
  return box;
}

function listField(f, obj, opts) {
  if (!Array.isArray(obj[f.key])) obj[f.key] = [];
  const list = obj[f.key];
  const open = new Set();
  const box = h('div.list');
  const C = state.draft;
  const paint = () => {
    clear(box);
    list.forEach((item, i) => {
      const label = f.itemLabel ? f.itemLabel(item, i, C) : item.title || item.label || `Elemento ${i + 1}`;
      const thumb = f.itemThumb && item[f.itemThumb] ? h('img.list__thumb', { src: thumbUrl(item[f.itemThumb]), alt: '' }) : null;
      const isOpen = open.has(i);
      const body = isOpen ? h('div.list__body', renderFields(f.fields, item, { ...opts, onChange: (k) => { if (f.rerenderOn && f.rerenderOn.includes(k)) { paint(); return; } head.querySelector('.list__label').textContent = f.itemLabel ? f.itemLabel(item, i, C) : item.title || item.label || `Elemento ${i + 1}`; } })) : null;
      const head = h('div.list__head',
        h('button.list__toggle', { type: 'button', 'aria-expanded': String(isOpen), onclick: () => { isOpen ? open.delete(i) : open.add(i); paint(); } }, icon(isOpen ? 'down' : 'right'), thumb, h('span.list__label', label)),
        h('div.list__actions',
          f.eyeKey ? h(`button.iconbtn.list__eye${item[f.eyeKey] === false ? '.is-off' : ''}`, { type: 'button', title: item[f.eyeKey] === false ? 'Oculto: clic para incluirlo' : 'Visible: clic para ocultarlo', 'aria-pressed': String(item[f.eyeKey] !== false), onclick: () => { item[f.eyeKey] = item[f.eyeKey] === false; changed(); paint(); } }, icon(item[f.eyeKey] === false ? 'eyeoff' : 'eye')) : null,
          h('button.iconbtn', { type: 'button', title: 'Subir', disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; changed(); paint(); } }, icon('up')),
          h('button.iconbtn', { type: 'button', title: 'Bajar', disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; changed(); paint(); } }, icon('down')),
          h('button.iconbtn', { type: 'button', title: 'Duplicar', disabled: f.max && list.length >= f.max, onclick: () => { list.splice(i + 1, 0, JSON.parse(JSON.stringify(item))); changed(); paint(); } }, icon('copy')),
          h('button.iconbtn.iconbtn--danger', { type: 'button', title: 'Eliminar', onclick: async () => { if (await confirmDialog('Eliminar elemento', `¿Eliminar “${label}”?`, { okLabel: 'Eliminar', danger: true })) { list.splice(i, 1); open.clear(); changed(); paint(); } } }, icon('trash'))));
      box.append(h(`div.list__item${isOpen ? '.is-open' : ''}${f.eyeKey && item[f.eyeKey] === false ? '.is-hidden' : ''}`, head, body));
    });
    const full = f.max && list.length >= f.max;
    box.append(h('button.btn.btn--sm.btn--ghost.add', { type: 'button', disabled: full, onclick: () => { list.push(f.newItem ? f.newItem(C) : {}); open.add(list.length - 1); changed(); paint(); } }, icon('plus'), full ? `Máximo ${f.max}` : f.addLabel || 'Añadir'));
  };
  paint();
  return h('div.field.field--list', f.label ? h('div.field__label', f.label, h('span.badge', String(list.length))) : null, f.help ? h('p.field__help', f.help) : null, box);
}

/* Grupos plegables con título (acordeón de ajustes) */
export function renderGroups(groups, obj, opts = {}) {
  return h('div.groups', groups.map((g, i) => {
    const target = g.path ? g.path(obj) : obj;
    const det = h('details.panel-group', { open: i === 0 || groups.length < 3 }, h('summary', h('span', g.title), icon('down')), h('div.panel-group__body', renderFields(g.fields, target, opts)));
    return det;
  }));
}
