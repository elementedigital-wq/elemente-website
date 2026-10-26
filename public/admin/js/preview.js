/* Elemente CMS — vista previa en vivo (renderiza el borrador en el navegador). */
import { h, icon, state, onState, debounce, saveNow, toast } from './core.js';
import { renderRoute } from '../render.js';

const DEVICES = { desktop: [1440, 'Escritorio'], tablet: [834, 'Tableta'], mobile: [390, 'Móvil'] };
let prefs = { device: 'desktop', anim: false };
try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem('cms-preview') || '{}') }; } catch (e) { /* sin almacenamiento */ }
const savePrefs = () => { try { localStorage.setItem('cms-preview', JSON.stringify(prefs)); } catch (e) { /* sin almacenamiento */ } };

export function createPreview({ route, onSelect } = {}) {
  let current = typeof route === 'function' ? route() : route;
  let selected = null;
  const frame = h('iframe.preview__frame', { title: 'Vista previa', sandbox: 'allow-scripts allow-same-origin' });
  const stage = h('div.preview__stage', frame);
  const label = h('span.preview__route');
  const devBtns = Object.entries(DEVICES).map(([k, [, l]]) => h('button.iconbtn', { type: 'button', title: l, 'aria-pressed': String(prefs.device === k), onclick: () => { prefs.device = k; savePrefs(); devBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(DEVICES)[i] === k))); fit(); } }, icon(k)));
  const anim = h('input', { type: 'checkbox', checked: prefs.anim, onchange: () => { prefs.anim = anim.checked; savePrefs(); render(); } });
  const bar = h('div.preview__bar',
    h('div.preview__devices', devBtns),
    label,
    h('label.check.check--sm', { title: 'Reproducir animaciones y efectos en la vista previa' }, anim, h('span', 'Animaciones')),
    h('button.iconbtn', { type: 'button', title: 'Recargar vista previa', onclick: () => render() }, icon('refresh')),
    h('button.iconbtn', { type: 'button', title: 'Abrir borrador en una pestaña nueva', onclick: async () => { await saveNow(); window.open(`/${current === 'index.html' ? '' : current}?preview=draft`, '_blank', 'noopener'); } }, icon('external')));
  const el = h('section.preview', bar, stage);

  function content() {
    const C = JSON.parse(JSON.stringify(state.draft));
    const fx = (C.theme = C.theme || {}).effects = { ...(C.theme.effects || {}) };
    fx.preloader = false; fx.pageTransitions = false; fx.smoothScroll = false;
    if (!prefs.anim) { fx.textReveal = false; fx.cursor = false; fx.grain = false; }
    return C;
  }
  function fit() {
    const [w] = DEVICES[prefs.device];
    const sw = stage.clientWidth - 24, sh = stage.clientHeight - 24;
    const k = Math.min(1, sw / w);
    frame.style.width = `${w}px`;
    frame.style.height = `${Math.max(400, sh / k)}px`;
    frame.style.transform = `scale(${k})`;
    stage.classList.toggle('is-scaled', k < 1);
    stage.dataset.device = prefs.device;
  }
  function render() {
    let html;
    try {
      const dir = current.includes('/') ? current.slice(0, current.lastIndexOf('/') + 1) : '';
      html = renderRoute(current, content(), { preview: true, api: false, base: `${location.origin}/${dir}` });
    } catch (e) { console.error(e); toast(`Vista previa: ${e.message}`, 'error'); return; }
    if (!html) html = '<p style="font:16px sans-serif;padding:40px">Esta página aún no existe o no está publicada.</p>';
    let y = 0;
    try { y = frame.contentWindow ? frame.contentWindow.scrollY : 0; } catch (e) { y = 0; }
    frame.onload = () => {
      try {
        const w = frame.contentWindow;
        setTimeout(() => { w.scrollTo(0, y); if (selected != null) w.postMessage({ type: 'cms-highlight', section: selected }, '*'); }, 60);
      } catch (e) { /* vista previa sin acceso */ }
    };
    frame.srcdoc = html;
    label.textContent = `/${current === 'index.html' ? '' : current}`;
  }
  const refresh = debounce(render, 380);
  const off = onState((what) => { if (what === 'content' || what === 'content-replaced') refresh(); });
  const onMsg = (e) => { if (e.source === frame.contentWindow && e.data && e.data.type === 'cms-select' && onSelect) onSelect(e.data.section); };
  window.addEventListener('message', onMsg);
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  requestAnimationFrame(() => { fit(); render(); });

  return {
    el,
    setRoute(r) { current = r; render(); },
    refresh: render,
    highlight(i, scroll = true) {
      selected = i;
      try { frame.contentWindow.postMessage({ type: 'cms-highlight', section: i, scroll }, '*'); } catch (e) { /* sin acceso */ }
    },
    destroy() { off(); window.removeEventListener('message', onMsg); ro.disconnect(); },
  };
}
