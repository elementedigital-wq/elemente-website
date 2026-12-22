/* Elemente — Cotizador: asistente por pasos con estimación en vivo.
   El cálculo usa el mismo motor que el servidor (quote.js); el precio oficial lo devuelve /api/quote. */
import { computeQuote, normalizeAnswers, isVisible, missingRequired, priceText, money, steps as cfgSteps, questionsOf } from './quote.js';

const root = document.querySelector('[data-quote]');
if (root) {
  const $ = (s, el = root) => el.querySelector(s);
  const $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const { cfg, texts: T } = JSON.parse($('[data-quote-config]').textContent);
  /* En /en/ la página trae la traducción de estos textos fijos (CMS → Idiomas) */
  const L = (s) => (((window.__EL || {}).i18n) || {})[s] || s;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const form = $('[data-quote-form]');
  const fieldsets = $$('.qz-step', form);
  const stepper = $$('[data-quote-steps] li');
  const last = fieldsets.length - 1;
  const btnPrev = $('[data-quote-prev]');
  const btnNext = $('[data-quote-next]');
  const btnSubmit = $('[data-quote-submit]');
  const err = $('[data-quote-error]');
  const result = $('[data-quote-result]');
  const live = root.dataset.api === '1';
  let current = 0;
  let reached = 0;

  /* respuestas marcadas en el formulario */
  const readAnswers = () => {
    const out = {};
    $$('.qz-q', form).forEach((q) => {
      const vals = $$('input:checked', q).map((i) => i.value);
      if (vals.length) out[q.dataset.q] = q.dataset.type === 'multi' ? vals : vals[0];
    });
    return normalizeAnswers(cfg, out);
  };

  /* preguntas condicionales: se muestran u ocultan según las respuestas (y se limpian al ocultarse) */
  const defs = Object.fromEntries(cfgSteps(cfg).flatMap((s) => questionsOf(s)).map((q) => [q.key, q]));
  const applyVisibility = () => {
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 6) {
      changed = false;
      const raw = {};
      $$('.qz-q', form).forEach((q) => { const v = $$('input:checked', q).map((i) => i.value); if (v.length) raw[q.dataset.q] = q.dataset.type === 'multi' ? v : v[0]; });
      $$('.qz-q[data-showif-q]', form).forEach((q) => {
        const show = isVisible(defs[q.dataset.q] || {}, raw);
        if (q.hidden === show) { q.hidden = !show; changed = true; if (!show) $$('input', q).forEach((i) => { i.checked = false; }); }
      });
    }
  };

  /* estimación en vivo (panel lateral y barra inferior en móvil) */
  const priceEl = $('[data-quote-price]');
  const subEl = $('[data-quote-sub]');
  const linesEl = $('[data-quote-lines]');
  const barEl = $('[data-quote-bar-price]');
  const lineAmount = (l) => (l.mode === 'percent' ? `${l.price > 0 ? '+' : '−'}${Math.abs(l.price)} %` : l.mode === 'monthly' ? `${money(cfg, l.price)}${L('/mes')}` : money(cfg, l.price));
  const subText = (r) => [r.taxRate && !r.pricesIncludeTax ? `+ ${cfg.taxLabel || L('IVA')} ${r.taxRate} %` : '', r.monthly ? `+ ${money(cfg, r.monthly)}${L('/mes')}` : ''].filter(Boolean).join(' · ');
  const update = () => {
    applyVisibility();
    const a = readAnswers();
    const r = computeQuote(cfg, a);
    const any = r.lines.some((l) => l.mode === 'add' && l.price);
    const text = any ? priceText(cfg, r) : (T.sideEmpty || '—');
    if (priceEl && priceEl.textContent !== text) {
      priceEl.textContent = text;
      priceEl.classList.toggle('is-empty', !any);
      if (!reduce && any) { priceEl.classList.remove('is-bump'); void priceEl.offsetWidth; priceEl.classList.add('is-bump'); }
    }
    if (subEl) subEl.textContent = any ? subText(r) : '';
    if (barEl) barEl.textContent = any ? priceText(cfg, r) : '—';
    if (linesEl) linesEl.innerHTML = r.lines.filter((l) => l.price && l.mode !== 'none').slice(-8).map((l) => `<li><span>${esc(l.option)}</span><b>${esc(lineAmount(l))}</b></li>`).join('');
    return r;
  };

  /* navegación entre pasos */
  const go = (i, focus = true) => {
    current = Math.max(0, Math.min(last, i));
    reached = Math.max(reached, current);
    fieldsets.forEach((f, k) => { f.hidden = k !== current; });
    stepper.forEach((li, k) => {
      li.classList.toggle('is-current', k === current);
      li.classList.toggle('is-done', k < current || (k <= reached && k !== current));
      if (k === current) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      const b = $('button', li);
      b.disabled = k > reached;
    });
    btnPrev.hidden = current === 0;
    btnNext.hidden = current === last;
    btnSubmit.hidden = current !== last;
    err.textContent = '';
    if (focus) {
      const top = root.getBoundingClientRect().top + scrollY - 110;
      if (Math.abs(scrollY - top) > 80) window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
      const legend = $('.qz-step__title', fieldsets[current]);
      legend.setAttribute('tabindex', '-1');
      legend.focus({ preventScroll: true });
    }
  };
  const validateStep = (i) => {
    $$('.qz-q.is-missing', fieldsets[i]).forEach((q) => q.classList.remove('is-missing'));
    if (i >= last) return true;
    const miss = missingRequired(cfg, readAnswers(), i);
    if (!miss.length) return true;
    miss.forEach((k) => { const q = $(`.qz-q[data-q="${CSS.escape(k)}"]`, form); if (q) q.classList.add('is-missing'); });
    err.textContent = T.requiredText || L('Completa las preguntas marcadas.');
    const first = $('.qz-q.is-missing input', fieldsets[i]);
    if (first) first.focus();
    return false;
  };
  btnNext.addEventListener('click', () => { if (validateStep(current)) go(current + 1); });
  btnPrev.addEventListener('click', () => go(current - 1));
  stepper.forEach((li, k) => $('button', li).addEventListener('click', () => {
    if (k > current) { for (let s = current; s < k; s++) if (!validateStep(s)) { go(s); validateStep(s); return; } }
    go(k);
  }));
  form.addEventListener('change', (e) => {
    if (e.target.closest('.qz-q')) { e.target.closest('.qz-q').classList.remove('is-missing'); err.textContent = ''; }
    update();
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && current < last) { e.preventDefault(); btnNext.click(); }
  });

  /* resultado final (precio oficial devuelto por el servidor) */
  const fill = (s, data) => String(s || '').replace(/\{nombre\}/g, data.name).replace(/\{email\}/g, data.email);
  const renderResult = (r, data, info) => {
    const groups = {};
    r.lines.forEach((l) => { (groups[l.step] = groups[l.step] || []).push(l); });
    const rows = Object.entries(groups).map(([step, ls]) => `<tr class="qz-res__group"><th colspan="3">${esc(step)}</th></tr>${ls.map((l) => `<tr><td>${esc(l.question)}</td><td>${esc(l.option)}</td><td>${l.mode === 'none' || !l.price ? esc(cfg.includedLabel || 'Incluido') : esc(lineAmount(l))}</td></tr>`).join('')}`).join('');
    const sum = [
      [L('Subtotal de componentes'), money(cfg, r.base)],
      r.pct ? [`${L('Ajustes por diseño, complejidad y plazo')} (${r.pct > 0 ? '+' : '−'}${Math.abs(r.pct)} %)`, money(cfg, r.pctAmount)] : null,
      r.minApplied ? [L('Se aplica la inversión mínima'), money(cfg, cfg.minTotal)] : null,
      [`${L('Inversión')}${r.pricesIncludeTax ? '' : ` (${L('sin impuestos')})`}`, money(cfg, r.oneTime)],
      r.taxRate ? [`${cfg.taxLabel || L('IVA')} ${r.taxRate} %${r.pricesIncludeTax ? ` (${L('incluido')})` : ''}`, money(cfg, r.tax)] : null,
      [L('Total'), money(cfg, r.total)],
      cfg.depositPct ? [`Anticipo sugerido (${cfg.depositPct} %)`, money(cfg, r.deposit)] : null,
      r.monthly ? [L('Mensualidad'), `${money(cfg, r.monthlyTotal)}${L('/mes')}${r.monthlyTax ? ` (${L('incluye')} ${cfg.taxLabel || L('IVA')})` : ''}`] : null,
    ].filter(Boolean);
    const waNum = root.dataset.wa;
    const waText = `${L('Hola, hice la cotización')} ${info.number || ''} ${L('en su sitio')} (${priceText(cfg, r)}). ${L('Me gustaría conversar sobre mi proyecto.')}`;
    result.innerHTML = `<div class="qz-res">
      <div class="qz-res__brand">${root.dataset.logo ? `<img src="${esc(root.dataset.logo)}" alt="" height="40">` : ''}<strong>${esc(root.dataset.brand || '')}</strong><span>${esc(root.dataset.contact || '')}</span></div>
      ${info.number ? `<p class="qz-res__num">${L('Cotización')} ${esc(info.number)} · ${new Date().toLocaleDateString(cfg.locale || 'es-EC', { day: 'numeric', month: 'long', year: 'numeric' })}</p>` : ''}
      <h2 class="qz-res__title">${esc(fill(T.successTitle || L('¡Listo!'), data))}</h2>
      <p class="qz-res__lead">${esc(fill(info.emailed ? T.successSent : T.successNoMail, data))}</p>
      <div class="qz-res__total">
        <span>${r.display === 'exact' ? L('Inversión estimada') : L('Rango de inversión estimado')}</span>
        <strong>${esc(priceText(cfg, r))}</strong>
        <small>${esc(subText(r) || '')}${cfg.validityDays ? ` · ${L('válida')} ${esc(cfg.validityDays)} ${L('días')}` : ''}</small>
      </div>
      <table class="qz-res__table"><thead><tr><th>${L('Concepto')}</th><th>${L('Tu elección')}</th><th>${L('Valor')}</th></tr></thead><tbody>${rows}</tbody></table>
      <dl class="qz-res__sum">${sum.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <div class="qz-res__actions">
        <button type="button" class="btn btn--dark" data-quote-print><span class="btn__label"><span data-text="${esc(T.printLabel || L('Descargar PDF'))}">${esc(T.printLabel || L('Descargar PDF'))}</span></span></button>
        ${waNum ? `<a class="btn" href="https://wa.me/${esc(waNum)}?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer"><span class="btn__label"><span data-text="${esc(T.talkLabel || 'WhatsApp')}">${esc(T.talkLabel || 'WhatsApp')}</span></span></a>` : ''}
        <button type="button" class="btn btn--ghost" data-quote-restart><span class="btn__label"><span data-text="${esc(T.restartLabel || L('Nueva cotización'))}">${esc(T.restartLabel || L('Nueva cotización'))}</span></span></button>
      </div>
    </div>`;
    showResult();
    $('[data-quote-print]', result).addEventListener('click', () => window.print());
  };
  const showResult = () => {
    form.hidden = true;
    $('[data-quote-steps]').hidden = true;
    result.hidden = false;
    root.classList.add('is-done');
    result.focus({ preventScroll: true });
    window.scrollTo({ top: root.getBoundingClientRect().top + scrollY - 110, behavior: reduce ? 'auto' : 'smooth' });
    $('[data-quote-restart]', result).addEventListener('click', () => {
      form.reset(); result.hidden = true; result.innerHTML = ''; form.hidden = false; $('[data-quote-steps]').hidden = false;
      root.classList.remove('is-done'); reached = 0; preselect(); update(); go(0);
    });
  };

  /* Resultado sin precios: confirmación, resumen de lo elegido y próximos pasos (el precio llega por correo) */
  const renderSummary = (summary, data, info) => {
    const groups = new Map();
    (summary || []).forEach((l) => { if (!groups.has(l.question)) groups.set(l.question, []); groups.get(l.question).push(l.option); });
    const waNum = root.dataset.wa;
    const waText = `${L('Hola, envié la solicitud de cotización')} ${info.number || ''} ${L('en su sitio')}. ${L('Me gustaría conversar sobre mi proyecto.')}`;
    result.innerHTML = `<div class="qz-res qz-res--sent">
      <span class="qz-res__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>
      ${info.number ? `<p class="qz-res__num">Solicitud ${esc(info.number)}</p>` : ''}
      <h2 class="qz-res__title">${esc(fill(T.successTitle || L('¡Gracias!'), data))}</h2>
      <p class="qz-res__lead">${esc(fill(info.emailed ? T.successSent : T.successNoMail, data))}</p>
      <div class="qz-res__cols">
        <div><h3 class="qz-res__h">${esc(T.summaryTitle || L('Lo que nos pediste'))}</h3><dl class="qz-res__picked">${[...groups].map(([q, ops]) => `<div><dt>${esc(q)}</dt><dd>${esc(ops.join(' · '))}</dd></div>`).join('')}</dl></div>
        ${(T.nextSteps || []).length ? `<div><h3 class="qz-res__h">${esc(T.nextTitle || L('Próximos pasos'))}</h3><ol class="qz-res__next">${T.nextSteps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>` : ''}
      </div>
      <div class="qz-res__actions">
        ${waNum ? `<a class="btn" href="https://wa.me/${esc(waNum)}?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer"><span class="btn__label"><span data-text="${esc(T.talkLabel || 'WhatsApp')}">${esc(T.talkLabel || 'WhatsApp')}</span></span></a>` : ''}
        <button type="button" class="btn btn--ghost" data-quote-restart><span class="btn__label"><span data-text="${esc(T.restartLabel || L('Nueva cotización'))}">${esc(T.restartLabel || L('Nueva cotización'))}</span></span></button>
      </div>
    </div>`;
    showResult();
  };

  /* «Cotizar» desde una solución: llega con ?servicio=clave y queda marcada */
  const preselect = () => {
    const qk = cfg.preselectQuestion;
    const pre = new URLSearchParams(location.search).get('servicio');
    if (!qk || !pre) return;
    pre.split(',').forEach((v) => { const i = $(`.qz-q[data-q="${CSS.escape(qk)}"] input[value="${CSS.escape(v.trim())}"]`, form); if (i) i.checked = true; });
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    for (let s = 0; s < last; s++) if (!validateStep(s)) { go(s); validateStep(s); return; }
    const fd = new FormData(form);
    const data = { name: String(fd.get('name') || '').trim(), email: String(fd.get('email') || '').trim(), phone: String(fd.get('phone') || '').trim(), company: String(fd.get('company') || '').trim(), message: String(fd.get('message') || '').trim(), consent: !!fd.get('consent'), website: String(fd.get('website') || '') };
    const bad = !data.name ? 'qz-name' : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email) ? 'qz-email' : !data.consent ? null : '';
    $$('.field.is-invalid', form).forEach((f) => f.classList.remove('is-invalid'));
    if (bad !== '') {
      err.textContent = bad === 'qz-name' ? L('Escribe tu nombre.') : bad === 'qz-email' ? L('Escribe un correo válido.') : L('Debes aceptar la política de privacidad.');
      if (bad) { $(`#${bad}`).closest('.field').classList.add('is-invalid'); $(`#${bad}`).focus(); } else $('input[name=consent]', form).focus();
      return;
    }
    const answers = readAnswers();
    if (!live) {
      const r = computeQuote(cfg, answers);
      if (cfg.showResultPrice === false) renderSummary(r.lines, data, { number: 'VISTA PREVIA', emailed: false });
      else renderResult(r, data, { number: 'VISTA PREVIA', emailed: false });
      return;
    }
    btnSubmit.disabled = true;
    btnSubmit.classList.add('is-loading');
    err.textContent = '';
    try {
      const g = window.ElementeGuard ? await window.ElementeGuard.token('quote') : '';
      const ts = String(fd.get('cf-turnstile-response') || '');
      const res = await fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...data, answers, _g: g, 'cf-turnstile-response': ts }) });
      if (window.turnstile) try { window.turnstile.reset(form.querySelector('.cf-turnstile')); } catch (x) { /* sin widget */ }
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(L(out.error || 'No se pudo enviar. Inténtalo de nuevo.'));
      document.dispatchEvent(new CustomEvent('el:lead', { detail: { form: 'cotizador' } }));
      if (out.result) renderResult(out.result, data, out);
      else renderSummary(out.summary, data, out);
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.classList.remove('is-loading');
    }
  });

  preselect();
  update();
  go(0, false);
}
