/* Elemente CMS — arranque, acceso y estructura del panel. */
import { h, icon, clear, $, api, state, can, onState, emit, route, matchRoute, parseHash, go, toast, modal, confirmDialog, saveNow, undo, redo, resetHistory, replaceDraft, timeAgo } from './core.js';
import * as V from './views.js';
import { viewNews } from './views-news.js';
import { viewQuote } from './views-quote.js';
import { viewSeo } from './views-seo.js';
import { viewI18n } from './views-i18n.js';
import { isPhp, rebuildSite, upgradeStoredContent, buildOutdated } from './static-build.js';
import { viewServer } from './views-server.js';
import { viewAnalytics } from './views-analytics.js';
import { viewSpam } from './views-spam.js';
import { viewMailing } from './views-mailing.js';
import { SETTINGS } from './schema.js';

const app = $('#app');
let cleanup = null;

/* ---------- rutas ---------- */
route('/escritorio', V.viewDashboard);
route('/constructor', V.viewBuilder);
route('/paginas', V.viewPages);
route('/paginas/:key', V.viewPage);
route('/contenido/portafolio', V.viewPortfolio);
route('/contenido/:key', V.viewCollection);
route('/contenido/:key/:index', V.viewCollectionItem);
route('/apariencia/:key', V.viewAppearance);
route('/ajustes/:key', V.viewSettings);
route('/medios', V.viewMedia);
route('/comentarios', V.viewComments);
route('/mensajes', V.viewMessages);
route('/usuarios', V.viewUsers);
route('/copias', V.viewBackups);
route('/actividad', V.viewActivity);
route('/perfil', V.viewProfile);
route('/noticias', viewNews);
route('/noticias/:tab', viewNews);
route('/seo', viewSeo);
route('/seo/:tab', viewSeo);
route('/seo/:tab/:route', viewSeo);
route('/idiomas', viewI18n);
route('/servidor', viewServer);
route('/analitica', viewAnalytics);
route('/analitica/:tab', viewAnalytics);
route('/antispam', viewSpam);
route('/mailing', viewMailing);
route('/mailing/:tab', viewMailing);
route('/mailing/:tab/:id', viewMailing);
route('/cotizador', viewQuote);
route('/cotizador/:tab', viewQuote);
route('/cotizador/:tab/:id', viewQuote);

const NAV = () => [
  { label: 'Escritorio', icon: 'dashboard', href: '/escritorio' },
  { label: 'Analítica', icon: 'activity', href: '/analitica', perm: 'settings' },
  { label: 'Constructor de inicio', icon: 'builder', href: '/constructor', perm: 'content' },
  { label: 'Páginas', icon: 'pages', href: '/paginas', perm: 'content' },
  { label: 'Portafolio', icon: 'briefcase', perm: 'content', children: [['Proyectos', '/contenido/projects'], ['Añadir proyecto', '/contenido/projects/nuevo'], ['Textos y categorías', '/paginas/portafolio'], ['Plantilla del caso', '/paginas/project']] },
  { label: 'Contenido', icon: 'layers', perm: 'content', children: [['Servicios', '/contenido/services'], ['Divisiones', '/contenido/divisions'], ['Exploraciones', '/contenido/explorations'], ['Portafolio y filtros', '/contenido/portafolio'], ['Micrositios', '/contenido/microsites'], ['Artículos', '/contenido/articles'], ['Metodología', '/contenido/methodology'], ['Diferenciadores', '/contenido/differentiators'], ['Páginas nuevas', '/contenido/customPages']] },
  { label: 'Cotizador', icon: 'briefcase', perm: 'quotes', badge: () => state.counts.newQuotes, children: [['Cotizaciones recibidas', '/cotizador/cotizaciones'], ['Precios, pasos y textos', '/cotizador/configurar']] },
  { label: 'SEO', icon: 'search', perm: 'content', children: [['Páginas y análisis', '/seo/paginas'], ['Redirecciones', '/seo/redirecciones'], ['Ajustes globales', '/ajustes/seo']] },
  { label: 'Idiomas', icon: 'translate', href: '/idiomas', perm: 'content' },
  { label: 'Noticias', icon: 'globe', perm: 'news', children: [['Publicaciones', '/noticias/publicaciones'], ['Fuentes', '/noticias/fuentes'], ['Resumen diario', '/noticias/resumen'], ['Ajustes y categorías', '/noticias/ajustes']] },
  { label: 'Mailing', icon: 'mail', perm: 'mailing', children: [['Campañas', '/mailing/campanas'], ['Contactos', '/mailing/contactos'], ['Plantillas del cotizador', '/mailing/plantillas']] },
  { label: 'Comentarios', icon: 'chat', href: '/comentarios', perm: 'comments', badge: () => state.counts.pendingComments },
  { label: 'Mensajes', icon: 'mail', href: '/mensajes', perm: 'messages', badge: () => state.counts.newMessages },
  { label: 'Medios', icon: 'image', href: '/medios', perm: 'media' },
  { label: 'Protección anti-spam', icon: 'shield', href: '/antispam', perm: 'settings' },
  { label: 'Apariencia', icon: 'palette', perm: 'design', children: [['Estilo del sitio', '/apariencia/estilo'], ['Colores', '/apariencia/colores'], ['Tipografía', '/apariencia/tipografia'], ['Botones y formas', '/apariencia/botones'], ['Efectos y animaciones', '/apariencia/efectos'], ['Logo e identidad', '/apariencia/logo'], ['Iconos', '/apariencia/iconos'], ['CSS personalizado', '/apariencia/css']] },
  { label: 'Ajustes', icon: 'settings', perm: 'settings', children: Object.entries(SETTINGS).map(([k, s]) => [s.label, `/ajustes/${k}`]) },
  { label: 'Usuarios y permisos', icon: 'users', href: '/usuarios', perm: 'users' },
  { label: 'Copias y revisiones', icon: 'archive', href: '/copias', perm: 'backups' },
  { label: 'Actividad', icon: 'activity', href: '/actividad', perm: 'users' },
  { label: 'Servidor y hosting', icon: 'rocket', href: '/servidor', perm: 'users' },
];

/* ============================================================
   ACCESO
   ============================================================ */
function authShell(...content) {
  clear(app).append(h('div.auth',
    h('div.auth__art', { 'aria-hidden': 'true' }, h('img', { src: '/assets/images/vision-1280.webp', alt: '' }), h('div.auth__art-copy', h('img.auth__logo', { src: '/assets/branding/elemente-oscuro-480.webp', alt: '' }), h('p', 'Panel de control'), h('h2', 'Todo tu sitio, ', h('em', 'en un solo lugar.')))),
    h('main.auth__panel', h('div.auth__box', ...content))));
}
function passwordInput(id, autocomplete = 'current-password') {
  const inp = h('input.input', { id, type: 'password', required: true, autocomplete });
  const eye = h('button.iconbtn.pass__eye', { type: 'button', 'aria-label': 'Mostrar contraseña', onclick: () => { const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; clear(eye).append(icon(show ? 'eyeoff' : 'eye')); } }, icon('eye'));
  return { inp, el: h('div.pass', inp, eye) };
}
function showLogin(msg) {
  const email = h('input.input#email', { type: 'email', required: true, autocomplete: 'username', value: localStorage.getItem('cms-email') || '' });
  const pw = passwordInput('password');
  const remember = h('input', { type: 'checkbox', checked: true });
  const err = h('p.auth__error', { role: 'alert' }, msg || '');
  const btn = h('button.btn.btn--primary.btn--block', { type: 'submit' }, 'Entrar');
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Verificando…';
    try {
      await api('/api/auth/login', { method: 'POST', body: { email: email.value, password: pw.inp.value, remember: remember.checked } });
      try { localStorage.setItem('cms-email', email.value); } catch (x) { /* sin almacenamiento */ }
      await boot();
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'Entrar'; pw.inp.select(); }
  } },
  h('label.field', h('span.field__label', 'Correo electrónico'), email),
  h('label.field', h('span.field__label', 'Contraseña'), pw.el),
  h('div.auth__row', h('label.check', remember, h('span', 'Recordarme 30 días')), h('a', { href: '#/recuperar' }, '¿Olvidaste tu contraseña?')),
  err, btn);
  authShell(h('h1', 'Iniciar sesión'), h('p.muted', 'Accede al panel de administración de Elemente.'), form, h('p.auth__foot', h('a', { href: '/' }, '← Volver al sitio')));
  requestAnimationFrame(() => (email.value ? pw.inp : email).focus());
}
async function showRecover() {
  let cfg = { emailEnabled: false };
  try { cfg = await api('/api/auth/config'); } catch (e) { /* sin configuración */ }
  const tabs = h('div.tabs');
  const pane = h('div');
  const show = (k) => {
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.k === k));
    clear(pane);
    if (k === 'code') {
      const email = h('input.input', { type: 'email', required: true, value: localStorage.getItem('cms-email') || '' });
      const code = h('input.input', { required: true, placeholder: 'XXXX-XXXX-XXXX', autocomplete: 'one-time-code' });
      const p1 = passwordInput('np1', 'new-password'), p2 = passwordInput('np2', 'new-password');
      const err = h('p.auth__error', { role: 'alert' });
      pane.append(h('form', { onsubmit: async (e) => {
        e.preventDefault(); err.textContent = '';
        if (p1.inp.value !== p2.inp.value) { err.textContent = 'Las contraseñas no coinciden.'; return; }
        try { await api('/api/auth/recover', { method: 'POST', body: { email: email.value, code: code.value, password: p1.inp.value } }); toast('Contraseña restablecida. Ya puedes entrar.'); go('/login'); }
        catch (x) { err.textContent = x.message; }
      } }, h('p.muted', 'Usa uno de los códigos de recuperación que generaste en “Mi perfil”.'), h('label.field', h('span.field__label', 'Correo'), email), h('label.field', h('span.field__label', 'Código de recuperación'), code), h('label.field', h('span.field__label', 'Nueva contraseña'), p1.el), h('label.field', h('span.field__label', 'Repite la contraseña'), p2.el), h('p.field__help', 'Mínimo 10 caracteres con letras y números.'), err, h('button.btn.btn--primary.btn--block', { type: 'submit' }, 'Restablecer contraseña')));
    } else {
      const email = h('input.input', { type: 'email', required: true, value: localStorage.getItem('cms-email') || '' });
      const out = h('p.auth__ok', { role: 'status' });
      pane.append(cfg.emailEnabled
        ? h('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('/api/auth/forgot', { method: 'POST', body: { email: email.value } }); out.textContent = 'Si el correo está registrado, recibirás un enlace válido durante 30 minutos. Revisa también la carpeta de spam.'; } catch (x) { out.textContent = x.message; } } }, h('p.muted', 'Te enviaremos un enlace para crear una nueva contraseña.'), h('label.field', h('span.field__label', 'Correo'), email), out, h('button.btn.btn--primary.btn--block', { type: 'submit' }, 'Enviar enlace'))
        : h('div.alert', icon('mail'), h('div', h('strong', 'El envío de correos no está configurado.'), h('p', 'Usa un código de recuperación, o pide al responsable técnico que configure RESEND_API_KEY en Cloudflare. También puede definirse una clave de emergencia ADMIN_RESET_KEY, que funciona como código.'))));
    }
  };
  tabs.append(h('button.tab', { type: 'button', 'data-k': 'code', onclick: () => show('code') }, 'Código de recuperación'), h('button.tab', { type: 'button', 'data-k': 'email', onclick: () => show('email') }, 'Enlace por correo'));
  authShell(h('h1', 'Recuperar acceso'), tabs, pane, h('p.auth__foot', h('a', { href: '#/login' }, '← Volver a iniciar sesión')));
  show('code');
}
function showReset(token) {
  const p1 = passwordInput('rp1', 'new-password'), p2 = passwordInput('rp2', 'new-password');
  const err = h('p.auth__error', { role: 'alert' });
  authShell(h('h1', 'Nueva contraseña'), h('form', { onsubmit: async (e) => {
    e.preventDefault();
    if (p1.inp.value !== p2.inp.value) { err.textContent = 'Las contraseñas no coinciden.'; return; }
    try { await api('/api/auth/reset', { method: 'POST', body: { token, password: p1.inp.value } }); toast('Contraseña actualizada. Inicia sesión.'); go('/login'); } catch (x) { err.textContent = x.message; }
  } }, h('label.field', h('span.field__label', 'Nueva contraseña'), p1.el), h('label.field', h('span.field__label', 'Repite la contraseña'), p2.el), h('p.field__help', 'Mínimo 10 caracteres con letras y números.'), err, h('button.btn.btn--primary.btn--block', { type: 'submit' }, 'Guardar contraseña')), h('p.auth__foot', h('a', { href: '#/login' }, '← Iniciar sesión')));
}

/* ============================================================
   ESTRUCTURA DEL PANEL
   ============================================================ */
let shell = null;
function buildShell() {
  const side = h('nav.side', { 'aria-label': 'Menú del panel' });
  const main = h('main.main#main', { tabindex: '-1' });
  const status = h('span.save-status');
  const undoBtn = h('button.iconbtn', { type: 'button', title: 'Deshacer (Ctrl + Z)', onclick: undo }, icon('undo'));
  const redoBtn = h('button.iconbtn', { type: 'button', title: 'Rehacer (Ctrl + Shift + Z)', onclick: redo }, icon('redo'));
  const discard = h('button.btn.btn--ghost.btn--sm', { type: 'button', onclick: discardDraft }, 'Descartar cambios');
  const publish = h('button.btn.btn--primary.btn--sm.publish', { type: 'button', onclick: publishDraft }, icon('rocket'), 'Publicar');
  const userBtn = h('button.userbtn', { type: 'button', onclick: () => go('/perfil') });
  const top = h('header.top',
    h('button.iconbtn.top__burger', { type: 'button', 'aria-label': 'Abrir menú', onclick: () => document.body.classList.toggle('side-open') }, icon('menu')),
    h('div.top__history', undoBtn, redoBtn),
    status,
    h('div.top__actions', h('a.btn.btn--ghost.btn--sm', { href: '/', target: '_blank', rel: 'noopener' }, icon('external'), h('span.hide-sm', 'Ver sitio')), discard, publish, userBtn));
  clear(app).append(h('div.shell', side, h('div.shell__body', top, main)));
  shell = { side, main, status, undoBtn, redoBtn, publish, discard, userBtn };
  paintSide(); paintTop();
}
function paintSide() {
  const { path } = parseHash();
  clear(shell.side).append(
    h('a.side__brand', { href: '#/escritorio' }, h('img', { src: '/assets/branding/isotipo-192.webp', alt: '' }), h('span', h('strong', 'Elemente'), h('small', 'CMS'))),
    h('ul.side__nav', NAV().filter((n) => !n.perm || can(n.perm)).map((n) => {
      const active = n.href === path || (n.children || []).some(([, href]) => path === href || path.startsWith(`${href}/`)) || (n.href && path.startsWith(`${n.href}/`));
      const badge = n.badge && n.badge() ? h('span.side__badge', String(n.badge())) : null;
      if (n.children && n.children.length > 1) {
        return h(`li.side__group${active ? '.is-open' : ''}`,
          h('button.side__link', { type: 'button', onclick: (e) => e.currentTarget.parentElement.classList.toggle('is-open') }, icon(n.icon), h('span', n.label), badge, icon('down')),
          h('ul.side__sub', n.children.map(([l, href]) => h('li', h(`a${path === href || path.startsWith(`${href}/`) ? '.is-active' : ''}`, { href: `#${href}` }, l)))));
      }
      return h('li', h(`a.side__link${active ? '.is-active' : ''}`, { href: `#${n.href}` }, icon(n.icon), h('span', n.label), badge));
    })),
    h('div.side__foot', h('a.side__link', { href: '#/perfil' }, icon('user'), h('span', 'Mi perfil')), h('button.side__link', { type: 'button', onclick: logout }, icon('logout'), h('span', 'Cerrar sesión'))));
}
function paintTop() {
  if (!shell) return;
  const s = shell.status;
  s.className = 'save-status';
  if (state.saving) { s.classList.add('is-saving'); s.textContent = 'Guardando…'; }
  else if (state.saveError) { s.classList.add('is-error'); s.textContent = `No se pudo guardar · ${state.saveError}`; }
  else if (state.unsaved) { s.textContent = 'Cambios sin guardar'; }
  else if (state.dirty) { s.classList.add('is-draft'); s.textContent = `Borrador guardado ${state.lastSaved ? timeAgo(state.lastSaved) : ''} · sin publicar`; }
  else { s.classList.add('is-ok'); s.textContent = 'Todo publicado'; }
  shell.undoBtn.disabled = !state.history.length;
  shell.redoBtn.disabled = !state.future.length;
  shell.publish.disabled = !can('publish') || (!state.dirty && !state.unsaved);
  shell.publish.classList.toggle('has-changes', state.dirty || state.unsaved);
  shell.discard.hidden = !state.dirty;
  clear(shell.userBtn).append(h('span.avatar', (state.user.name || state.user.email).charAt(0).toUpperCase()), h('span.hide-sm', state.user.name || state.user.email));
}
async function publishDraft() {
  await saveNow();
  const note = h('input.input', { placeholder: 'Ej.: Nuevo banner de campaña', maxlength: 200 });
  modal({
    title: 'Publicar cambios',
    body: h('div', h('p.muted', 'Los cambios del borrador se mostrarán en el sitio en unos segundos. Se guardará una revisión que podrás restaurar.'), h('label.field', h('span.field__label', 'Nota de la versión (opcional)'), note)),
    actions: [{ label: 'Cancelar' }, { label: 'Publicar ahora', primary: true, onClick: async () => {
      try { const r = await api('/api/admin/publish', { method: 'POST', body: { note: note.value } }); state.version = r.version; state.publishedVersion = r.version; state.dirty = false; emit('save'); if (isPhp()) { toast('Publicado. Generando las páginas del sitio…'); rebuildSite().catch(() => {}); } else toast('¡Publicado! Tu sitio ya muestra los cambios.'); }
      catch (e) { toast(e.message, 'error'); return false; }
    } }],
  });
}
async function discardDraft() {
  if (!(await confirmDialog('Descartar cambios', 'El borrador volverá a la versión publicada. Esta acción no se puede deshacer.', { okLabel: 'Descartar', danger: true }))) return;
  await api('/api/admin/discard', { method: 'POST' });
  const d = await api('/api/admin/content/draft');
  replaceDraft(d.draft.content, d.draft.version);
  state.dirty = false; state.unsaved = false; emit('save');
  toast('Cambios descartados');
  render();
}
async function logout() {
  await saveNow();
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  state.user = null; shell = null;
  go('/login');
}

async function render() {
  const { path, query } = parseHash();
  if (!state.user) {
    if (path === '/recuperar') return showRecover();
    if (path === '/restablecer') return showReset(query.token);
    return showLogin();
  }
  if (['/login', '/recuperar', '/restablecer'].includes(path)) return go('/escritorio');
  if (!shell) buildShell();
  if (cleanup) { try { cleanup(); } catch (e) { /* vista anterior */ } cleanup = null; }
  const main = clear(shell.main);
  main.className = 'main';
  document.body.classList.remove('side-open');
  paintSide();
  const r = matchRoute(path);
  if (!r) return go('/escritorio');
  try { const out = await r.handler(main, r.params, query); if (typeof out === 'function') cleanup = out; }
  catch (e) { console.error(e); main.append(h('div.alert.alert--error', icon('x'), h('div', h('strong', 'No se pudo cargar esta sección'), h('p', e.message)))); }
  main.focus({ preventScroll: true });
}

async function boot() {
  try {
    const b = await api('/api/admin/bootstrap');
    Object.assign(state, { user: b.user, perms: b.perms, roles: b.roles, permissions: b.permissions, counts: b.counts, emailEnabled: b.emailEnabled, resetKeyEnabled: b.resetKeyEnabled });
    Object.assign(state, { platform: b.platform || 'cloudflare', siteUrl: b.siteUrl || location.origin, codeVersion: b.codeVersion || '', defaultRev: b.defaultRev || 0, publishedRev: b.publishedRev || 0, publishedVersion: b.publishedVersion || 0, publishedUpdated: b.publishedUpdated || 0, build: b.build || null });
    state.draft = b.draft.content; state.version = b.draft.version; state.dirty = b.draft.dirty; state.unsaved = false;
    /* Hosting PHP: el CMS aplica las novedades del contenido y regenera el sitio si cambió el código */
    if (isPhp()) { try { await upgradeStoredContent(); } catch (e) { toast(`No se pudo actualizar el contenido: ${e.message}`, 'warn'); } }
    resetHistory();
    buildShell();
    await render();
    if (buildOutdated()) rebuildSite().catch(() => {});
    if (state.user.mustChange && !sessionStorage.getItem('cms-welcome')) {
      sessionStorage.setItem('cms-welcome', '1');
      modal({
        title: 'Bienvenido a tu CMS',
        body: h('div', h('p', 'Desde aquí puedes editar todo el sitio: textos, imágenes, colores, tipografías, secciones, menús, comentarios y más. Los cambios se guardan como borrador y se muestran en el sitio al pulsar ', h('strong', 'Publicar'), '.'), h('div.alert.alert--warn', icon('shield'), h('div', h('strong', 'Protege tu cuenta'), h('p', 'Estás usando la contraseña inicial. Cámbiala y genera tus códigos de recuperación para poder restablecerla si la olvidas.')))),
        actions: [{ label: 'Más tarde' }, { label: 'Ir a Mi perfil', primary: true, onClick: () => go('/perfil') }],
      });
    }
  } catch (e) {
    state.user = null;
    if (e.status !== 401) toast(e.message, 'error');
    render();
  }
}

/* ---------- eventos globales ---------- */
window.addEventListener('hashchange', render);
window.addEventListener('cms:unauthorized', () => { if (state.user) { state.user = null; shell = null; showLogin('Tu sesión ha caducado. Vuelve a iniciar sesión.'); } });
onState((what) => { if (['save', 'history', 'content', 'content-silent', 'content-replaced', 'user'].includes(what)) paintTop(); if (what === 'counts' || what === 'user') shell && paintSide(); });
setInterval(() => shell && paintTop(), 30000);
document.addEventListener('keydown', (e) => {
  if (!state.user) return;
  const mod = e.ctrlKey || e.metaKey;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow().then(() => toast('Borrador guardado')); }
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
});
window.addEventListener('cms-rerender', render);
onState((what) => { if (what === 'content-replaced') render(); });

boot();
