/* Elemente CMS — Servidor y hosting.
   · En Cloudflare: exportar todo (contenido, usuarios, medios, mensajes…) para mudar el sitio a Hostinger.
   · En Hostinger (PHP): estado del servidor, claves opcionales (correo, IA), cron, regenerar el sitio
     e importar la exportación de Cloudflare. */
import { h, put, icon, clear, state, can, api, toast, confirmDialog, fmtDate, fmtSize, timeAgo } from './core.js';
import { isPhp, rebuildSite } from './static-build.js';

const row = (label, value, ok) => h('tr', h('th', label), h('td', ok === undefined ? null : h(`span.srv-dot.srv-dot--${ok ? 'ok' : 'warn'}`, { 'aria-hidden': 'true' }), value));

export function viewServer(main) {
  if (!can('users')) { put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Solo un super administrador puede ver la configuración del servidor.'))); return undefined; }
  put(main, h('header.vhead', h('div', h('h1', 'Servidor y hosting'), h('p.muted', isPhp() ? 'Tu sitio funciona en un hosting PHP (Hostinger). Aquí ves su estado y configuras el correo y la IA.' : 'Tu sitio funciona en Cloudflare. Desde aquí puedes preparar la mudanza a Hostinger.'))));
  if (!isPhp()) return cloudflareView(main);
  return phpView(main);
}

/* ---------- Cloudflare: exportar ---------- */
function cloudflareView(main) {
  put(main, h('div.card.srv-card',
    h('h2', icon('download'), 'Mudar el sitio a Hostinger'),
    h('p', 'Descarga un archivo con todo lo que guarda el CMS: contenido publicado y borrador, revisiones, usuarios (con sus contraseñas cifradas), comentarios, mensajes, cotizaciones, estadísticas, noticias y la lista de la biblioteca de medios.'),
    h('ol.srv-steps',
      h('li', 'Conecta el repositorio de GitHub en Hostinger (hPanel → Avanzado → Git) y abre ', h('code', 'https://tu-dominio/admin/'), '.'),
      h('li', 'Entra con el usuario inicial y ve a ', h('strong', 'Servidor y hosting → Importar desde Cloudflare'), '.'),
      h('li', 'Sube el archivo que descargas aquí. Los archivos de la biblioteca de medios se copian solos desde este sitio.'),
      h('li', 'Después podrás entrar con tu correo y contraseña de siempre.')),
    h('div.alert.alert--warn', icon('shield'), h('div', h('strong', 'Guarda el archivo en un lugar seguro'), h('p', 'Contiene datos personales de clientes y las contraseñas cifradas de los usuarios. No lo compartas ni lo subas a GitHub.'))),
    h('a.btn.btn--primary', { href: '/api/admin/migration/export', download: '' }, icon('download'), 'Descargar exportación (elemente-migracion.json)')));
  return undefined;
}

/* ---------- PHP / Hostinger ---------- */
function phpView(main) {
  const statusBox = h('div.card.srv-card', h('p.muted', 'Cargando el estado del servidor…'));
  const keysBox = h('div.card.srv-card');
  const importBox = h('div.card.srv-card');
  put(main, h('div.srv-grid', statusBox, keysBox), importBox);
  let alive = true;

  async function load() {
    let d;
    try { d = await api('/api/admin/server'); } catch (e) { clear(statusBox).append(h('div.alert.alert--error', icon('x'), h('p', e.message))); return; }
    if (!alive) return;
    paintStatus(d.status);
    paintKeys(d.values, d.status);
    paintImport(d.status);
  }

  function paintStatus(st) {
    const b = st.build;
    const cronAge = st.cron ? Date.now() - st.cron.ts : Infinity;
    const cmd = h('code.srv-code', st.cronCommand);
    clear(statusBox).append(
      h('h2', icon('activity'), 'Estado del servidor'),
      h('table.srv-table', h('tbody',
        row('PHP', st.php, Number(st.php.split('.')[0]) >= 8),
        row('Base de datos', `SQLite ${st.sqlite}`, true),
        row('Conexión segura', st.https ? 'HTTPS activo' : 'Sin HTTPS: activa el SSL gratuito en hPanel → Seguridad → SSL', st.https),
        row('Datos del sitio', h('span', h('code', st.dataDir), ` · ${fmtSize(st.dataBytes || 0)}`, st.diskFree ? ` · ${fmtSize(st.diskFree)} libres` : ''), st.dataOutsideWeb),
        row('Dirección pública', st.origin, st.origin === st.requestOrigin),
        row('Subida de archivos', `máx. ${st.upload} por archivo · ${st.post} por envío · memoria ${st.memory}`),
        row('Correo', st.mailMethod === 'resend' ? `Resend · remitente ${st.mailFrom}` : st.mailMethod === 'mail' ? `Correo del hosting (mail) · remitente ${st.mailFrom}` : 'Desactivado', st.mailMethod !== 'off'),
        row('Tareas programadas', st.cron ? `Última ejecución ${timeAgo(st.cron.ts)} (${st.cron.via === 'cron' ? 'cron de Hostinger' : 'por una visita'})` : 'Aún no se han ejecutado', cronAge < 3 * 3600000),
        row('IA (traducción y SEO)', st.ai ? 'Activa (Cloudflare Workers AI)' : 'Sin activar: se usan sugerencias automáticas', st.ai),
        row('Sitio publicado', b ? `${b.count} archivos · ${fmtDate(b.at)} · por ${b.by || '—'}` : 'Aún no se ha generado: se muestra la versión base del repositorio', !!b && b.codeVersion === st.codeVersion))),
      st.origin !== st.requestOrigin ? h('div.alert.alert--warn', icon('globe'), h('div', h('strong', 'La dirección configurada no coincide'), h('p', `Estás entrando por ${st.requestOrigin}, pero la dirección del sitio es ${st.origin}. Ajusta «Dirección del sitio» abajo si ya conectaste tu dominio, y regenera el sitio.`))) : null,
      h('div.srv-cron', h('p.field__help', 'Cron recomendado (hPanel → Avanzado → Cron Jobs → cada 15 minutos):'), h('div.input-group', cmd, h('button.mini', { type: 'button', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(st.cronCommand); toast('Comando copiado'); } }, icon('copy'), 'Copiar'))),
      h('div.srv-actions',
        h('button.btn.btn--primary', { type: 'button', onclick: async (e) => { e.currentTarget.disabled = true; try { await rebuildSite(); await load(); } catch (err) { /* aviso en la barra */ } } }, icon('refresh'), 'Regenerar el sitio ahora'),
        h('button.btn', { type: 'button', onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; try { await api('/api/admin/server/cron', { method: 'POST' }); toast('Tareas programadas ejecutadas'); await load(); } catch (err) { toast(err.message, 'error'); } btn.disabled = false; } }, icon('activity'), 'Ejecutar tareas ahora')));
  }

  function paintKeys(values, st) {
    const inputs = {};
    const field = (key, label, help, { type = 'text', placeholder = '', options } = {}) => {
      const v = values[key] || {};
      let input;
      if (options) input = h('select.input', options.map(([val, l]) => h('option', { value: val, selected: (v.value || options[0][0]) === val }, l)));
      else input = h('input.input', { type, value: v.secret ? '' : v.value || '', placeholder: v.secret && v.set ? '•••••••• (guardada; escribe para reemplazarla)' : placeholder, autocomplete: 'off', spellcheck: false });
      if (v.locked) input.disabled = true;
      inputs[key] = input;
      const clearBtn = v.secret && v.set && !v.locked ? h('button.mini', { type: 'button', onclick: async () => { if (!(await confirmDialog('Quitar clave', `Se borrará ${label} del servidor.`, { okLabel: 'Quitar', danger: true }))) return; await api('/api/admin/server', { method: 'PUT', body: { [key]: null } }); toast('Clave eliminada'); load(); } }, icon('trash'), 'Quitar') : null;
      return h('label.field', h('span.field__label', label, v.set ? h('span.badge.srv-badge', 'configurada') : null), clearBtn ? h('div.input-group', input, clearBtn) : input, h('p.field__help', v.locked ? 'Fijada en elemente-data/config.php (no se puede cambiar desde aquí).' : help));
    };
    const testTo = h('input.input', { type: 'email', value: state.user.email || '' });
    clear(keysBox).append(
      h('h2', icon('key'), 'Dominio, correo e IA'),
      h('p.muted.small', 'Se guardan en el servidor, fuera de la carpeta pública y fuera de GitHub. Las claves nunca se muestran de nuevo.'),
      field('SITE_URL', 'Dirección del sitio', 'Tu dominio definitivo, p. ej. https://elemente.digital. Se usa en enlaces canónicos, sitemap y correos. Vacío = la dirección por la que se entra.', { placeholder: st.requestOrigin }),
      field('MAIL_FROM', 'Remitente de los correos', `P. ej. «Elemente <hola@tu-dominio.com>». Crea ese buzón en hPanel → Correos para mejorar la entrega. Por defecto: ${st.mailFrom}`),
      field('MAIL_DRIVER', 'Envío de correo', 'El correo del hosting funciona sin configurar nada. Si añades una clave de Resend se usa Resend.', { options: [['mail', 'Correo del hosting (recomendado)'], ['off', 'Desactivado']] }),
      field('RESEND_API_KEY', 'Clave de Resend (opcional)', 'Solo si prefieres enviar con resend.com.', { type: 'password' }),
      field('CF_ACCOUNT_ID', 'Cloudflare · Account ID (IA opcional)', 'Para traducir con IA y autocompletar el SEO. Cloudflare → Workers AI → «Use REST API».'),
      field('CF_API_TOKEN', 'Cloudflare · API token (IA opcional)', 'Token con permiso «Workers AI: Read». El plan gratuito incluye un uso diario generoso.', { type: 'password' }),
      field('ADMIN_RESET_KEY', 'Clave de emergencia del CMS (opcional)', 'Permite recuperar el acceso con «¿Olvidaste tu contraseña?» si nadie puede entrar. Mínimo 12 caracteres.', { type: 'password' }),
      h('div.srv-actions',
        h('button.btn.btn--primary', { type: 'button', onclick: async (e) => {
          const body = {};
          for (const [k, input] of Object.entries(inputs)) {
            if (input.disabled) continue;
            const v = input.value.trim();
            if (values[k].secret) { if (v) body[k] = v; } else if (v !== (values[k].value || '') && !(k === 'MAIL_DRIVER' && v === 'mail' && !values[k].value)) body[k] = v;
          }
          if (!Object.keys(body).length) return toast('No hay cambios que guardar.');
          const btn = e.currentTarget; btn.disabled = true;
          try {
            await api('/api/admin/server', { method: 'PUT', body });
            toast('Ajustes del servidor guardados');
            const b = await api('/api/admin/bootstrap');
            Object.assign(state, { siteUrl: b.siteUrl, emailEnabled: b.emailEnabled, resetKeyEnabled: b.resetKeyEnabled });
            if ('SITE_URL' in body) { toast('Regenerando el sitio con la nueva dirección…'); rebuildSite().catch(() => {}); }
            load();
          } catch (err) { toast(err.message, 'error'); }
          btn.disabled = false;
        } }, icon('check'), 'Guardar ajustes')),
      h('hr.srv-hr'),
      h('label.field', h('span.field__label', 'Probar el envío de correo'), h('div.input-group', testTo, h('button.btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        try { const r = await api('/api/admin/server/test-mail', { method: 'POST', body: { to: testTo.value } }); r.sent ? toast(`Correo enviado a ${testTo.value}. Revisa también la carpeta de spam.`) : toast(`No se pudo enviar: ${r.error || r.status}`, 'error', 8000); } catch (err) { toast(err.message, 'error'); }
        btn.disabled = false;
      } }, icon('mail'), 'Enviar prueba'))));
  }

  function paintImport(st) {
    const mig = st.migration;
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    const log = h('div.srv-log');
    const say = (t, kind = '') => log.append(h(`p${kind ? `.srv-log--${kind}` : ''}`, t));
    async function pullMedia() {
      let rounds = 0; let last = -1;
      for (;;) {
        const r = await api('/api/admin/migration/media', { method: 'POST' });
        if (r.downloaded) say(`Medios copiados: ${r.downloaded} (faltan ${r.remaining}).`);
        r.failed.forEach((f) => say(`No se pudo copiar ${f}`, 'warn'));
        if (r.remaining <= 0 || (r.downloaded === 0 && r.remaining === last) || ++rounds > 200) return r;
        last = r.remaining;
      }
    }
    file.addEventListener('change', async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      if (!(await confirmDialog('Importar desde Cloudflare', `Se reemplazará TODO lo que hay en este servidor (contenido, usuarios, mensajes, cotizaciones, noticias…) por el contenido de «${f.name}» (${fmtSize(f.size)}). Esta acción no se puede deshacer.`, { okLabel: 'Importar y reemplazar', danger: true }))) return;
      clear(log);
      say('Subiendo e importando los datos…');
      try {
        /* subida por partes de 2 MB: no depende del límite de subida del hosting */
        const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => (x % 36).toString(36)).join('');
        const CH = 2 * 1024 * 1024;
        const parts = Math.max(1, Math.ceil(f.size / CH));
        const send = async (url, body) => {
          const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/json', 'X-CMS': '1' }, body });
          const r = await res.json().catch(() => ({ ok: false, error: `Error ${res.status}` }));
          if (!res.ok || r.ok === false) throw new Error(r.error || `Error ${res.status}`);
          return r;
        };
        for (let i = 0; i < parts; i++) {
          await send(`/api/admin/migration/chunk?id=${id}&i=${i}`, f.slice(i * CH, (i + 1) * CH));
          if (parts > 1) clear(log.lastChild).append(`Subiendo los datos… ${Math.round(((i + 1) / parts) * 100)} %`);
        }
        say('Importando…');
        const r = await send(`/api/admin/migration/import?upload=${id}`, '');
        say(`Datos importados: ${Object.entries(r.counts).map(([k, n]) => `${n} ${k}`).join(' · ')}.`, 'ok');
        if (r.relogin) { say('Tu usuario no estaba en los datos importados: vuelve a entrar con tu correo y contraseña de Cloudflare.', 'warn'); setTimeout(() => location.reload(), 4000); return; }
        say(`Copiando la biblioteca de medios desde ${r.origin}…`);
        const m = await pullMedia();
        say(m.missing ? `Quedaron ${m.missing} medios sin copiar: pulsa «Copiar medios pendientes» más tarde.` : 'Biblioteca de medios completa.', m.missing ? 'warn' : 'ok');
        say('Listo. Recargando el panel para regenerar el sitio con el contenido importado…', 'ok');
        setTimeout(() => location.reload(), 2500);
      } catch (e) { say(e.message, 'error'); }
    });
    clear(importBox).append(
      h('h2', icon('upload'), 'Importar desde Cloudflare'),
      h('p', 'Sube el archivo «elemente-migracion.json» que descargaste en el CMS de Cloudflare (Servidor y hosting → Descargar exportación). Se copian el contenido, los usuarios, los mensajes, las cotizaciones, las noticias y los archivos de medios.'),
      mig ? h('div.alert', icon('check'), h('div', h('strong', `Importado ${fmtDate(mig.ts)} desde ${mig.origin}`))) : null,
      h('div.srv-actions',
        h('button.btn.btn--primary', { type: 'button', onclick: () => file.click() }, icon('upload'), 'Elegir archivo e importar'),
        mig ? h('button.btn', { type: 'button', onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; clear(log); say('Copiando medios pendientes…'); try { const m = await pullMedia(); say(m.missing ? `Faltan ${m.missing} medios.` : 'Biblioteca de medios completa.', m.missing ? 'warn' : 'ok'); } catch (err) { say(err.message, 'error'); } btn.disabled = false; } }, icon('image'), 'Copiar medios pendientes') : null),
      file, log);
  }

  load();
  return () => { alive = false; };
}
