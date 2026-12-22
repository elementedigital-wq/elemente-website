/* Elemente CMS — «Protección anti-spam».
   Muestra lo que el escudo detuvo (por día, formulario y motivo), el registro de intentos y los
   ajustes: verificación invisible, reglas de contenido, listas de bloqueo y Cloudflare Turnstile
   opcional. La clave secreta de Turnstile se guarda solo en el servidor y nunca vuelve al navegador. */
import { h, put, icon, clear, state, can, api, toast, confirmDialog, changed, fmtDate } from './core.js';
import { renderGroups } from './fields.js';
import { SPAM_REASONS, SPAM_DEFAULTS } from '../spam.js';
import { lineChart, bars } from './views-analytics.js';

const FORMS = { contact: 'Contacto', comments: 'Comentarios', quote: 'Cotizador' };
const ACTIONS = { block: ['Bloqueado', 'spam'], spam: ['En cuarentena', 'pending'] };
const nf = new Intl.NumberFormat('es-EC');
const num = (v) => nf.format(Math.round(Number(v) || 0));
const A = () => {
  const S = state.draft.settings;
  if (!S.antispam || typeof S.antispam !== 'object') S.antispam = {};
  for (const [k, v] of Object.entries(SPAM_DEFAULTS)) if (!(k in S.antispam)) S.antispam[k] = v;
  return S.antispam;
};
const addLine = (key, value) => {
  const cfg = A();
  const lines = String(cfg[key] || '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (lines.includes(value)) return false;
  cfg[key] = [...lines, value].join('\n');
  changed();
  return true;
};

const GROUPS = [
  { title: 'Protección general', fields: [
    { key: 'enabled', label: 'Escudo anti-spam activado', type: 'toggle', help: 'Revisa cada envío de contacto, comentarios y cotizador. La trampa oculta para robots sigue activa aunque lo apagues.' },
    { key: 'pow', label: 'Verificación invisible', type: 'toggle', help: 'El navegador resuelve un pequeño cálculo en segundo plano mientras la persona escribe. Sin casillas, sin cookies y sin datos personales. Cada envío lleva un código firmado que solo sirve una vez.' },
    { key: 'difficulty', label: 'Dificultad del cálculo', type: 'range', min: 10, max: 18, default: 14, help: 'Más alto = más costoso para un robot que envía miles de mensajes. 14 tarda menos de un segundo en un celular normal.' },
    { key: 'minSeconds', label: 'Tiempo mínimo para llenar el formulario', type: 'range', min: 0, max: 15, default: 3, unit: ' s', help: 'Una persona tarda varios segundos; un robot, milésimas. Si se envía antes, va a cuarentena.' },
    { key: 'noJs', label: 'Si llega un envío sin verificación', type: 'select', options: [['spam', 'Guardarlo en cuarentena (recomendado)'], ['block', 'Descartarlo']], help: 'Pasa con navegadores sin JavaScript o con robots que envían directo al servidor.' },
  ] },
  { title: 'Reglas de contenido', fields: [
    { key: 'maxLinks', label: 'Enlaces permitidos por mensaje', type: 'range', min: 0, max: 5, default: 1 },
    { key: 'builtinWords', label: 'Detectar vocabulario típico de spam', type: 'toggle', help: 'Casino, fármacos, contenido adulto, «servicios SEO» masivos, criptomonedas y similares.' },
    { key: 'latinOnly', label: 'Marcar textos escritos en otros alfabetos', type: 'toggle', help: 'Mensajes mayormente en cirílico, chino, árabe, etc. Desactívalo si recibes clientes que escriben así.' },
    { key: 'disposable', label: 'Marcar correos temporales o desechables', type: 'toggle', help: 'Yopmail, Mailinator, 10minutemail y otros servicios de correo de un solo uso.' },
  ] },
  { title: 'Listas de bloqueo', fields: [
    { type: 'html', html: 'Una entrada por línea. Lo que coincida se descarta en silencio: quien lo envía ve un mensaje de éxito, pero no se guarda nada ni te llega correo.' },
    { key: 'blockWords', label: 'Palabras o frases', type: 'textarea', rows: 4, placeholder: 'ejemplo: compra seguidores' },
    { key: 'blockEmails', label: 'Correos o dominios', type: 'textarea', rows: 4, placeholder: 'spam@ejemplo.com\n@dominio-spam.com' },
    { key: 'blockIps', label: 'Direcciones IP', type: 'textarea', rows: 4, placeholder: '203.0.113.7\n198.51.100.*' },
  ] },
];

export async function viewSpam(main) {
  if (!can('settings')) { put(main, h('div.empty.empty--big', icon('shield'), h('h2', 'Sin permiso'), h('p', 'Tu rol no incluye el permiso de ajustes.'))); return; }
  let days = '30';
  const stats = h('div.ga-sec');
  const settings = h('div.card');
  const ts = h('div.card');
  const logBox = h('div.card');
  put(main,
    h('header.vhead', h('div', h('h1', 'Protección anti-spam'), h('p.muted', 'Comentarios, contacto y cotizador protegidos por capas: trampa oculta, verificación invisible, límites por IP, duplicados, reglas de contenido y listas de bloqueo.')),
      h('div.vhead__actions', h('select.input', { 'aria-label': 'Periodo', onchange: (e) => { days = e.target.value; load(); } }, [['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['365', '12 meses']].map(([v, l]) => h('option', { value: v, selected: v === days }, l))))),
    h('div.ga', stats,
      h('div.ga-grid2', settings, h('div.ga-sec', ts, howCard())),
      logBox));
  paintSettings();

  function paintSettings() {
    clear(settings).append(h('div.ga-card__head', h('div', h('h2', 'Ajustes'), h('p.muted.small', 'Los cambios se aplican al publicar.'))), renderGroups(GROUPS, A()));
  }

  async function load() {
    clear(stats).append(h('div.ga-loading', h('span.ga-spin'), 'Cargando…'));
    let R;
    try { R = await api(`/api/admin/antispam/stats?days=${days}`); } catch (e) { clear(stats).append(h('p.error', e.message)); return; }
    paintStats(R); paintTs(R); paintLog(R);
  }

  function paintStats(R) {
    const tot = { block: 0, spam: 0 };
    for (const r of R.byForm) tot[r.action] = (tot[r.action] || 0) + Number(r.n);
    const perDay = new Map();
    for (const r of R.byDay) perDay.set(r.day, (perDay.get(r.day) || 0) + Number(r.n));
    const series = [];
    const n = Number(R.days) || 30;
    for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); series.push({ label: `${d.slice(8, 10)}/${d.slice(5, 7)}`, v: perDay.get(d) || 0 }); }
    const byForm = Object.keys(FORMS).map((f) => ({ f, n: R.byForm.filter((r) => r.form === f).reduce((a, r) => a + Number(r.n), 0) }));
    const cfg = A();
    const status = cfg.enabled === false
      ? h('p.ga-warn', icon('shield'), ' El escudo está apagado: solo actúan la trampa oculta y los límites por IP.')
      : h('p.note.small', icon('shield'), ` Escudo activo · verificación invisible ${cfg.pow === false ? 'apagada' : 'encendida'} · Turnstile ${R.turnstile && cfg.turnstileSiteKey ? 'encendido' : 'apagado'}.`);
    clear(stats).append(h('div.card',
      h('div.ga-card__head', h('div', h('h2', 'Intentos detenidos'), h('p.muted.small', `Últimos ${n} días. Los bloqueados se descartan; los de cuarentena se guardan en la carpeta «Spam» de cada bandeja, sin enviar correos.`))),
      status,
      h('div.ga-kpis',
        kpi('Total detenidos', tot.block + tot.spam),
        kpi('Bloqueados', tot.block, 'descartados en silencio'),
        kpi('En cuarentena', tot.spam, 'guardados como spam'),
        kpi('Hoy', perDay.get(new Date().toISOString().slice(0, 10)) || 0)),
      series.some((p) => p.v) ? lineChart(series, [], 'intentos', num) : h('p.muted', 'Aún no se ha detenido ningún intento en este periodo.'),
      h('div.ga-grid2.spam-split',
        h('div', h('h3', 'Por formulario'), bars(byForm, { label: (r) => FORMS[r.f], value: (r) => r.n })),
        h('div', h('h3', 'Por motivo'), R.byReason.length ? bars(R.byReason.slice(0, 8), { label: (r) => SPAM_REASONS[r.reason] || r.reason || 'Otro', value: (r) => Number(r.n) }) : h('p.muted.small', 'Sin datos.')))));
  }
  const kpi = (l, v, sub) => h('div.ga-kpi', h('span.ga-kpi__label', l), h('strong.ga-kpi__value', num(v)), sub ? h('span.ga-kpi__sub.muted', sub) : null);

  function paintTs(R) {
    const cfg = A();
    const site = h('input.input', { value: cfg.turnstileSiteKey || '', placeholder: '0x4AAAAAAA…', autocomplete: 'off', onchange: () => { cfg.turnstileSiteKey = site.value.trim(); changed(); } });
    const secret = h('input.input', { type: 'password', placeholder: R.turnstile ? '•••••••• (guardada)' : '0x4AAAAAAA…', autocomplete: 'new-password' });
    const save = async (v) => {
      try { const r = await api('/api/admin/antispam/turnstile', { method: 'POST', body: { secret: v } }); secret.value = ''; toast(r.turnstile ? 'Clave secreta guardada en el servidor' : 'Clave secreta eliminada'); load(); } catch (e) { toast(e.message, 'error'); }
    };
    clear(ts).append(
      h('div.ga-card__head', h('div', h('h2', 'Cloudflare Turnstile (opcional)'), h('p.muted.small', 'Una capa extra, gratuita y respetuosa con la privacidad. Normalmente no muestra nada; solo pide un clic si algo parece raro.')), h(`span.tag.tag--${R.turnstile && cfg.turnstileSiteKey ? 'approved' : 'archived'}`, R.turnstile && cfg.turnstileSiteKey ? 'Activo' : 'Inactivo')),
      h('ol.ga-howto', h('li', 'En dash.cloudflare.com → Turnstile → «Add widget», escribe el dominio de tu sitio y elige el modo «Managed».'), h('li', 'Copia la «Site Key» aquí abajo y publica.'), h('li', 'Pega la «Secret Key» y pulsa «Guardar clave». Se guarda solo en el servidor.')),
      h('div.field', h('label', 'Clave del sitio (Site Key)'), site),
      h('div.field', h('label', 'Clave secreta (Secret Key)'), h('div.row', secret, h('button.btn.btn--primary', { type: 'button', onclick: () => { if (secret.value.trim()) save(secret.value.trim()); } }, 'Guardar clave'), R.turnstile ? h('button.btn.btn--danger.btn--sm', { type: 'button', onclick: async () => { if (await confirmDialog('Quitar clave secreta', 'Turnstile dejará de verificarse.', { okLabel: 'Quitar', danger: true })) save(''); } }, 'Quitar') : null)),
      h('p.muted.small', 'Si Cloudflare no responde, el envío no se castiga y las demás capas siguen protegiendo. Si solo pones una de las dos claves, Turnstile queda apagado.'));
  }

  function paintLog(R) {
    const tbody = h('tbody');
    for (const e of R.log) {
      const [al, ac] = ACTIONS[e.action] || [e.action, 'archived'];
      const reasons = String(e.reasons || '').split(',').filter(Boolean).map((r) => SPAM_REASONS[r] || r).join(' · ');
      const dom = String(e.email || '').includes('@') ? `@${e.email.split('@')[1]}` : '';
      tbody.append(h('tr',
        h('td', h('time.muted.small', fmtDate(e.ts))),
        h('td', FORMS[e.form] || e.form),
        h('td', h(`span.tag.tag--${ac}`, al)),
        h('td', reasons),
        h('td', h('div.small', e.email || '—'), h('div.muted.small', e.ip || ''), h('div.muted.small.spam-sample', { title: e.sample || '' }, e.sample || '')),
        h('td', h('div.row',
          e.ip ? h('button.btn.btn--sm', { type: 'button', title: `Bloquear ${e.ip}`, onclick: () => { toast(addLine('blockIps', e.ip) ? `IP ${e.ip} añadida a la lista. Publica para aplicarlo.` : 'Esa IP ya estaba en la lista'); paintSettings(); } }, 'Bloquear IP') : null,
          dom ? h('button.btn.btn--sm', { type: 'button', title: `Bloquear ${dom}`, onclick: () => { toast(addLine('blockEmails', /^(@gmail|@hotmail|@outlook|@yahoo|@icloud|@live)\./i.test(dom) ? e.email : dom) ? 'Correo añadido a la lista. Publica para aplicarlo.' : 'Ya estaba en la lista'); paintSettings(); } }, 'Bloquear correo') : null))));
    }
    clear(logBox).append(
      h('div.ga-card__head', h('div', h('h2', 'Registro de intentos'), h('p.muted.small', 'Los 150 más recientes (se guardan hasta 500). Para correos de Gmail, Outlook y similares se bloquea la dirección exacta, no el dominio.')),
        R.log.length ? h('button.btn.btn--sm.btn--danger', { type: 'button', onclick: async () => { if (await confirmDialog('Vaciar registro', 'Se borra la lista de intentos. Las estadísticas se mantienen.', { okLabel: 'Vaciar', danger: true })) { await api('/api/admin/antispam/log', { method: 'DELETE' }); toast('Registro vaciado'); load(); } } }, 'Vaciar') : null),
      R.log.length ? h('div.ga-tablewrap', h('table.ga-table.spam-log', h('thead', h('tr', ['Fecha', 'Formulario', 'Resultado', 'Motivo', 'Remitente', ''].map((t) => h('th', t)))), tbody)) : h('p.muted', 'Sin intentos registrados.'));
  }

  load();
}

function howCard() {
  return h('div.card',
    h('h2', 'Cómo funciona'),
    h('ul.spam-how',
      h('li', h('strong', 'Bloqueado: '), 'trampa oculta, código inválido o reutilizado, IP/correo/palabra de tus listas o Turnstile fallido. Se responde «enviado» para no dar pistas, pero no se guarda nada.'),
      h('li', h('strong', 'En cuarentena: '), 'señales sospechosas (muy rápido, demasiados enlaces, vocabulario de spam, correo desechable, mensaje repetido…). Se guarda en la carpeta «Spam» de Mensajes, Comentarios o Cotizaciones, sin enviar correos. Revísala de vez en cuando por si algo legítimo cayó ahí.'),
      h('li', h('strong', 'Límites por IP: '), '5 comentarios y 5 mensajes cada 10 minutos, 8 cotizaciones por hora y 300 visitas contadas por hora.'),
      h('li', h('strong', 'Privacidad: '), 'no usa cookies ni servicios externos (salvo Turnstile si lo activas). El registro guarda IP y correo solo de los intentos detenidos.')));
}
