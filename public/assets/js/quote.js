/* Elemente — Cotizador de sitios web.
   Cálculo único y sin dependencias que comparten el navegador (estimación en vivo),
   el Worker (precio oficial que se guarda y se envía por correo) y el CMS (vista previa).
   Toda la configuración vive en content.quote y se edita en el CMS → Cotizador. */

export const MODES = [
  ['add', 'Suma un valor fijo (pago único)'],
  ['percent', 'Porcentaje sobre el subtotal (+ recargo / − descuento)'],
  ['monthly', 'Valor mensual (recurrente)'],
  ['none', 'Sin costo (solo informativo)'],
];

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const keysOf = (s) => String(s || '').split(/[\s,]+/).map((k) => k.trim()).filter(Boolean);
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]).map(String);

export const steps = (cfg) => ((cfg || {}).steps || []).filter((s) => s && s.enabled !== false);
export const questionsOf = (step) => ((step || {}).questions || []).filter((q) => q && q.key && q.enabled !== false);
export const optionsOf = (q) => ((q || {}).options || []).filter((o) => o && o.key && o.enabled !== false);

/* Preguntas condicionales: «mostrar solo si la pregunta X tiene la respuesta A o B» (o «!A» = si NO es A) */
export function isVisible(q, answers) {
  const qk = String(q.showIfQuestion || '').trim();
  const vals = keysOf(q.showIfValues);
  if (!qk || !vals.length) return true;
  const ans = list(answers[qk]);
  const pos = vals.filter((v) => !v.startsWith('!'));
  const neg = vals.filter((v) => v.startsWith('!')).map((v) => v.slice(1));
  if (pos.length && !ans.some((a) => pos.includes(a))) return false;
  if (neg.length && ans.some((a) => neg.includes(a))) return false;
  return true;
}

/* Limpia las respuestas: solo preguntas visibles y opciones que existen (en orden, para que las condiciones encadenadas funcionen) */
export function normalizeAnswers(cfg, raw = {}) {
  const out = {};
  for (const st of steps(cfg)) {
    for (const q of questionsOf(st)) {
      if (!isVisible(q, out)) continue;
      const valid = new Set(optionsOf(q).map((o) => o.key));
      const picked = list(raw[q.key]).filter((k) => valid.has(k));
      if (!picked.length) continue;
      out[q.key] = q.type === 'multi' ? [...new Set(picked)] : picked[0];
    }
  }
  return out;
}

export const visibleQuestions = (cfg, step, answers) => questionsOf(step).filter((q) => isVisible(q, answers));

export function missingRequired(cfg, answers, stepIndex = null) {
  const a = normalizeAnswers(cfg, answers);
  const miss = [];
  steps(cfg).forEach((st, i) => {
    if (stepIndex !== null && i !== stepIndex) return;
    for (const q of visibleQuestions(cfg, st, a)) if (q.required !== false && !list(a[q.key]).length) miss.push(q.key);
  });
  return miss;
}

const roundTo = (n, step) => { const r = num(step) > 0 ? num(step) : 1; return Math.round(n / r) * r; };
const cents = (n) => Math.round(n * 100) / 100;

/* Calcula la cotización. Fórmula: (suma de valores fijos) × (1 + suma de porcentajes) → mínimo → redondeo; IVA aparte; mensualidades aparte. */
export function computeQuote(cfg = {}, rawAnswers = {}) {
  const answers = normalizeAnswers(cfg, rawAnswers);
  const lines = [];
  let base = 0;
  let pct = 0;
  let monthly = 0;
  for (const st of steps(cfg)) {
    for (const q of visibleQuestions(cfg, st, answers)) {
      const picked = list(answers[q.key]);
      for (const o of optionsOf(q).filter((x) => picked.includes(x.key))) {
        const mode = o.mode || 'add';
        const price = mode === 'none' ? 0 : num(o.price);
        lines.push({ step: st.title || '', question: q.label || q.key, questionKey: q.key, option: o.label || o.key, optionKey: o.key, mode, price });
        if (mode === 'add') base += price;
        else if (mode === 'percent') pct += price;
        else if (mode === 'monthly') monthly += price;
      }
    }
  }
  const pctAmount = base * (pct / 100);
  let oneTime = Math.max(0, base + pctAmount);
  const minTotal = num(cfg.minTotal);
  const minApplied = minTotal > 0 && oneTime < minTotal;
  if (minApplied) oneTime = minTotal;
  oneTime = roundTo(oneTime, cfg.roundTo);
  const r = Math.max(0, Math.min(60, num(cfg.rangePct)));
  const low = roundTo(oneTime * (1 - r / 100), cfg.roundTo);
  const high = roundTo(oneTime * (1 + r / 100), cfg.roundTo);
  const taxRate = Math.max(0, num(cfg.taxRate));
  const incl = !!cfg.pricesIncludeTax;
  const tax = incl ? cents(oneTime - oneTime / (1 + taxRate / 100)) : cents(oneTime * taxRate / 100);
  const total = incl ? oneTime : cents(oneTime + tax);
  const monthlyTax = incl ? 0 : cents(monthly * taxRate / 100);
  const deposit = cents(total * Math.max(0, Math.min(100, num(cfg.depositPct))) / 100);
  return {
    answers, lines, base: cents(base), pct, pctAmount: cents(pctAmount), minApplied, oneTime, low, high,
    taxRate, tax, total, pricesIncludeTax: incl, monthly: cents(monthly), monthlyTax, monthlyTotal: cents(monthly + monthlyTax), deposit,
    display: cfg.display === 'exact' ? 'exact' : 'range', currency: cfg.currency || 'USD',
  };
}

/* Valores en dinero según la moneda y el idioma configurados */
export function money(cfg = {}, n) {
  const v = num(n);
  const a = Math.abs(v);
  let out;
  try {
    out = new Intl.NumberFormat(cfg.locale || 'es-EC', { style: 'currency', currency: cfg.currency || 'USD', minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(a);
  } catch (e) { out = `${cfg.currency || 'USD'} ${a.toFixed(a % 1 ? 2 : 0)}`; }
  return v < 0 ? `−${out}` : out;
}

/* Texto del precio principal: rango o valor exacto (antes de impuestos salvo que los precios los incluyan) */
export function priceText(cfg, res, final) {
  if (final !== undefined && final !== null && final !== '') return money(cfg, final);
  if (res.display === 'exact' || res.low === res.high) return money(cfg, res.oneTime);
  return `${money(cfg, res.low)} – ${money(cfg, res.high)}`;
}

/* Etiqueta corta del precio de una opción (para mostrar junto a cada respuesta, si se activa) */
export function optionHint(cfg, o) {
  const mode = o.mode || 'add';
  const p = num(o.price);
  if (mode === 'none' || !p) return cfg.includedLabel || 'Incluido';
  if (mode === 'percent') return `${p > 0 ? '+' : '−'}${Math.abs(p)} %`;
  if (mode === 'monthly') return `${money(cfg, p)}/mes`;
  return `${p > 0 ? '+' : '−'}${money(cfg, Math.abs(p))}`;
}
