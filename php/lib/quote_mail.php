<?php
/* Elemente — Correo de cotizaciones (versión PHP de worker/quote-mail.js): estimación automática y propuesta
   final enviada desde el CMS. Produce exactamente el mismo asunto, HTML y texto que la versión JavaScript. */

require_once __DIR__ . '/quote.php';

function quote_mail_esc($s): string {
  return str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], $s === null ? '' : quote_js_string($s));
}

/* `${obj.key}` en una plantilla de JS (una clave que falta se escribe «undefined») */
function quote_mail_tpl($a, string $k): string {
  return is_array($a) && array_key_exists($k, $a) ? quote_js_string($a[$k]) : 'undefined';
}

/* encodeURIComponent */
function quote_mail_uri(string $s): string {
  return strtr(rawurlencode($s), ['%21' => '!', '%2A' => '*', '%27' => "'", '%28' => '(', '%29' => ')']);
}

function quote_mail_abs(string $origin, $href): string {
  if (preg_match('#^https?://#', quote_js_truthy($href) ? quote_js_string($href) : '')) return quote_js_string($href);
  return $origin . '/' . preg_replace('#^/+#', '', quote_js_truthy($href) ? quote_js_string($href) : 'contacto.html');
}

/* $C: contenido del sitio (usa C['quote'] y C['settings']). $q: cotización guardada (con result y final_total).
   $final: propuesta final (usa el precio final ajustado en el CMS, si lo hay).
   Devuelve ['subject', 'html', 'text', 'total', 'tax', 'deposit', 'main']. */
function quote_mail($C, $q, $origin, $final = false): array {
  $or = fn($v, $d) => quote_js_truthy($v) ? $v : $d;
  $cfg = $or(quote_get($C, 'quote'), []);
  $E = $or(quote_get($cfg, 'email'), []);
  $S = $or(quote_get($C, 'settings'), []);
  $r = quote_get($q, 'result');
  $origin = quote_js_string($origin);
  $final = quote_js_truthy($final);
  $ft = quote_get($q, 'final_total');
  $hasFinal = $final && $ft !== null && $ft !== '';
  $fill = function ($s) use ($q, $cfg, $or) {
    $s = quote_js_truthy($s) ? quote_js_string($s) : '';
    $s = quote_js_replace_all($s, '{nombre}', quote_js_string($or(quote_get($q, 'name'), '')));
    $s = quote_js_replace_all($s, '{numero}', quote_js_string($or(quote_get($q, 'number'), '')));
    $s = quote_js_replace_all($s, '{dias}', quote_js_string($or(quote_get($cfg, 'validityDays'), 30)));
    $s = quote_js_replace_all($s, '{anticipo}', quote_js_string($or(quote_get($cfg, 'depositPct'), 0)) . ' %');
    return $s;
  };
  $rnum = fn($k) => is_array($r) && array_key_exists($k, $r) ? quote_js_number($r[$k]) : NAN;
  /* con precio final: se recalcula IVA, total y anticipo sobre ese valor */
  $base = $hasFinal ? quote_js_number($ft) : $rnum('oneTime');
  $incl = quote_js_truthy(quote_get($cfg, 'pricesIncludeTax'));
  $rate = quote_js_number(quote_get($cfg, 'taxRate'));
  if (!quote_js_truthy($rate)) $rate = 0.0;
  $tax = quote_js_round(($incl ? $base - $base / (1 + $rate / 100) : $base * $rate / 100) * 100) / 100;
  $total = $incl ? $base : quote_js_round(($base + $tax) * 100) / 100;
  $dp = quote_js_number(quote_get($cfg, 'depositPct'));
  $deposit = quote_js_round($total * (quote_js_truthy($dp) ? $dp : 0.0)) / 100;
  $main = $hasFinal ? quote_money($cfg, $base) : quote_price_text($cfg, $r);
  $minus = "\u{2212}";
  $included = quote_js_truthy(quote_get($cfg, 'includedLabel')) ? $cfg['includedLabel'] : 'Incluido';
  $lineAmount = function ($l) use ($cfg, $included, $minus) {
    $mode = quote_get($l, 'mode');
    $price = quote_get($l, 'price');
    if ($mode === 'none' || !quote_js_truthy($price)) return $included;
    if ($mode === 'percent') return (quote_js_number($price) > 0 ? '+' : $minus) . quote_js_num_str(abs(quote_js_number($price))) . ' %';
    if ($mode === 'monthly') return quote_money($cfg, $price) . '/mes';
    return quote_money($cfg, $price);
  };
  $lines = array_values(quote_arr(quote_get($r, 'lines')));
  $groups = [];
  foreach ($lines as $l) {
    $step = is_array($l) && array_key_exists('step', $l) ? quote_js_string($l['step']) : 'undefined';
    $groups[$step][] = $l;
  }
  $groups = quote_js_key_order($groups);
  $rows = '';
  foreach ($groups as $step => $ls) {
    $rows .= '<tr><td colspan="2" style="padding:18px 0 6px;font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#1d5fd1">' . quote_mail_esc((string) $step) . '</td></tr>';
    foreach ($ls as $l) {
      $rows .= '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ef;font:14px/1.45 Arial,Helvetica,sans-serif;color:#071c30"><span style="color:#7a8b9b">' . quote_mail_esc(quote_get($l, 'question')) . '</span><br><strong>' . quote_mail_esc(quote_get($l, 'option')) . '</strong></td><td align="right" style="padding:8px 0;border-bottom:1px solid #e3e8ef;font:600 14px Arial,Helvetica,sans-serif;color:#071c30;white-space:nowrap">' . quote_mail_esc($lineAmount($l)) . '</td></tr>';
    }
  }
  $pct = quote_get($r, 'pct');
  $display = quote_get($r, 'display');
  $monthly = quote_get($r, 'monthly');
  $depositPct = quote_get($cfg, 'depositPct');
  $taxLabel = quote_js_truthy(quote_get($cfg, 'taxLabel')) ? $cfg['taxLabel'] : 'IVA';
  $rateStr = quote_js_num_str($rate);
  $sum = array_values(array_filter([
    $hasFinal ? null : ['Subtotal de componentes', quote_money($cfg, quote_get($r, 'base'))],
    !$hasFinal && quote_js_truthy($pct) ? ['Ajustes (' . (quote_js_number($pct) > 0 ? '+' : $minus) . quote_js_num_str(abs(quote_js_number($pct))) . ' %)', quote_money($cfg, quote_get($r, 'pctAmount'))] : null,
    [$hasFinal ? 'Precio final del proyecto' : 'Inversión estimada' . ($incl ? '' : ' (sin impuestos)'), $hasFinal ? quote_money($cfg, $base) : quote_price_text($cfg, $r)],
    quote_js_truthy($rate) ? [quote_js_string($taxLabel) . ' ' . $rateStr . ' %' . ($incl ? ' (incluido)' : ''), quote_money($cfg, $tax)] : null,
    $hasFinal || $display === 'exact' ? ['Total', quote_money($cfg, $total)] : null,
    quote_js_truthy($depositPct) && ($hasFinal || $display === 'exact') ? ['Anticipo (' . quote_js_string($depositPct) . ' %)', quote_money($cfg, $deposit)] : null,
    quote_js_truthy($monthly) ? ['Mensualidad (soporte y mejoras)', quote_money($cfg, quote_get($r, 'monthlyTotal')) . '/mes'] : null,
  ]));
  $cta = quote_mail_abs($origin, quote_get($E, 'ctaHref'));
  $wa = 'https://wa.me/' . preg_replace('/\D/', '', quote_js_truthy(quote_get($S, 'whatsapp')) ? quote_js_string($S['whatsapp']) : '')
    . '?text=' . quote_mail_uri('Hola, sobre la cotización ' . quote_mail_tpl($q, 'number') . '.');
  $subject = $fill($final ? $or(quote_get($E, 'finalSubject'), 'Propuesta para tu sitio web') : $or(quote_get($E, 'subject'), 'Tu cotización de sitio web'));
  $adminNote = quote_get($q, 'admin_note');
  $note = $final && quote_js_truthy($adminNote) ? '<tr><td style="padding:0 32px 8px"><div style="padding:16px 18px;border-radius:12px;background:#f4f6f9;font:14px/1.6 Arial,Helvetica,sans-serif;color:#071c30;white-space:pre-line">' . quote_mail_esc($adminNote) . '</div></td></tr>' : '';
  $intro = $fill($final ? $or(quote_get($E, 'finalIntro'), quote_get($E, 'intro')) : quote_get($E, 'intro'));
  $ctaLabel = quote_js_truthy(quote_get($E, 'ctaLabel')) ? $E['ctaLabel'] : 'Agendar una reunión';
  $message = quote_get($q, 'message');
  $taxNote = quote_js_truthy($rate) && !$incl;
  $sumHtml = '';
  foreach ($sum as [$k, $v]) $sumHtml .= '<tr><td style="padding:7px 0;border-bottom:1px dashed #d5dde6;font:14px Arial,Helvetica,sans-serif;color:#4b6377">' . quote_mail_esc($k) . '</td><td align="right" style="padding:7px 0;border-bottom:1px dashed #d5dde6;font:700 14px Arial,Helvetica,sans-serif;color:#071c30;white-space:nowrap">' . quote_mail_esc($v) . '</td></tr>';
  /* Bloque «Detalle de la cotización» y plantillas editables (CMS → Mailing) */
  $boxLabel = $hasFinal ? 'Precio final' : ($display === 'exact' ? 'Inversión estimada' : 'Rango de inversión estimado');
  $quoteRows = '<tr><td style="padding:8px 32px"><div style="padding:22px 24px;border-radius:14px;background:#050d18"><div style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#94abbd">' . $boxLabel . '</div>' . "\n"
    . '<div style="margin-top:6px;font:700 30px/1.15 Arial,Helvetica,sans-serif;color:#00e5e3">' . quote_mail_esc($main) . '</div>' . "\n"
    . '<div style="margin-top:6px;font:13px Arial,Helvetica,sans-serif;color:#c7d4df">' . ($taxNote ? '+ ' . quote_mail_esc($taxLabel) . ' ' . $rateStr . ' %' : '') . (quote_js_truthy($monthly) ? ($taxNote ? ' · ' : '') . '+ ' . quote_mail_esc(quote_money($cfg, $monthly)) . '/mes' : '') . '</div></div></td></tr>' . "\n"
    . '<tr><td style="padding:8px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' . $rows . '</table></td></tr>' . "\n"
    . '<tr><td style="padding:14px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' . $sumHtml . '</table></td></tr>' . "\n"
    . (quote_js_truthy($message) ? '<tr><td style="padding:6px 32px;font:13px/1.6 Arial,Helvetica,sans-serif;color:#4b6377"><strong>Comentario:</strong> ' . quote_mail_esc($message) . '</td></tr>' : '');
  $tpl = function_exists('mail_template') ? mail_template($C, $final ? 'quoteFinal' : 'quoteClient') : null;
  if ($tpl) {
    $vars = mail_quote_vars($C, $q, $origin, $main);
    $subj = mail_fill_text($tpl['subject'] ?? '', $vars) ?: $subject;
    $out = mail_fill((string) $tpl['html'], $vars + ['asunto' => $subj], ['cotizacion' => $quoteRows, 'nota' => $note, 'origen' => $origin, 'preheader' => mail_esc(mail_fill_text($tpl['preheader'] ?? '', $vars))]);
    return ['subject' => $subj, 'html' => $out, 'text' => mail_to_text($out), 'total' => quote_js_out($total), 'tax' => quote_js_out($tax), 'deposit' => quote_js_out($deposit), 'main' => $main, 'quoteRows' => $quoteRows];
  }
  $html = strtr(<<<'HTML'
<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>@@0@@</title></head>
<body style="margin:0;background:#eef2f6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#050d18;padding:28px 32px"><div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#00e5e3">@@1@@ · Cotización @@2@@</div>
<div style="margin-top:10px;font:600 26px/1.2 Arial,Helvetica,sans-serif;color:#ffffff">@@3@@</div></td></tr>
<tr><td style="padding:26px 32px 8px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#071c30">@@4@@</td></tr>
@@5@@
<tr><td style="padding:8px 32px"><div style="padding:22px 24px;border-radius:14px;background:#050d18"><div style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#94abbd">@@6@@</div>
<div style="margin-top:6px;font:700 30px/1.15 Arial,Helvetica,sans-serif;color:#00e5e3">@@7@@</div>
<div style="margin-top:6px;font:13px Arial,Helvetica,sans-serif;color:#c7d4df">@@8@@@@9@@</div></div></td></tr>
<tr><td style="padding:8px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">@@10@@</table></td></tr>
<tr><td style="padding:14px 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">@@11@@</table></td></tr>
@@12@@
<tr><td style="padding:22px 32px"><a href="@@13@@" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#00e5e3;color:#050d18;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">@@14@@ ↗</a>
@@15@@</td></tr>
<tr><td style="padding:18px 32px;background:#f4f6f9;font:12px/1.6 Arial,Helvetica,sans-serif;color:#7a8b9b">@@16@@<br>@@17@@ · @@18@@@@19@@</td></tr>
</table></td></tr></table></body></html>
HTML, [
    '@@0@@' => quote_mail_esc($subject),
    '@@1@@' => quote_mail_esc($or(quote_get($S, 'siteName'), 'Elemente')),
    '@@2@@' => quote_mail_esc(quote_get($q, 'number')),
    '@@3@@' => $final ? 'Propuesta para tu proyecto' : 'Estimación de tu sitio web',
    '@@4@@' => quote_mail_esc($intro),
    '@@5@@' => $note,
    '@@6@@' => $hasFinal ? 'Precio final' : ($display === 'exact' ? 'Inversión estimada' : 'Rango de inversión estimado'),
    '@@7@@' => quote_mail_esc($main),
    '@@8@@' => $taxNote ? '+ ' . quote_mail_esc($taxLabel) . ' ' . $rateStr . ' %' : '',
    '@@9@@' => quote_js_truthy($monthly) ? ($taxNote ? ' · ' : '') . '+ ' . quote_mail_esc(quote_money($cfg, $monthly)) . '/mes' : '',
    '@@10@@' => $rows,
    '@@11@@' => $sumHtml,
    '@@12@@' => quote_js_truthy($message) ? '<tr><td style="padding:6px 32px;font:13px/1.6 Arial,Helvetica,sans-serif;color:#4b6377"><strong>Tu comentario:</strong> ' . quote_mail_esc($message) . '</td></tr>' : '',
    '@@13@@' => quote_mail_esc($cta),
    '@@14@@' => quote_mail_esc($ctaLabel),
    '@@15@@' => quote_js_truthy(quote_get($S, 'whatsapp')) ? '&nbsp; <a href="' . quote_mail_esc($wa) . '" style="display:inline-block;padding:14px 22px;border-radius:999px;border:1px solid #c7d4df;color:#071c30;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">WhatsApp</a>' : '',
    '@@16@@' => quote_mail_esc($fill(quote_get($E, 'footer'))),
    '@@17@@' => quote_mail_esc($or(quote_get($S, 'siteName'), '')),
    '@@18@@' => quote_mail_esc($or(quote_get($S, 'email'), '')),
    '@@19@@' => quote_js_truthy(quote_get($S, 'phoneDisplay')) ? ' · ' . quote_mail_esc($S['phoneDisplay']) : '',
  ]);
  $text = $subject . "\n\n" . $intro . "\n\n"
    . ($final && quote_js_truthy($adminNote) ? quote_js_string($adminNote) . "\n\n" : '')
    . ($hasFinal ? 'Precio final' : 'Estimación') . ': ' . $main
    . ($taxNote ? ' + ' . quote_js_string($taxLabel) . ' ' . $rateStr . ' %' : '')
    . (quote_js_truthy($monthly) ? ' · ' . quote_money($cfg, $monthly) . '/mes' : '')
    . "\n\n" . implode("\n", array_map(fn($l) => '• ' . quote_mail_tpl($l, 'question') . ': ' . quote_mail_tpl($l, 'option') . ' — ' . quote_js_string($lineAmount($l)), $lines))
    . "\n\n" . implode("\n", array_map(fn($p) => $p[0] . ': ' . $p[1], $sum))
    . "\n\n" . $fill(quote_get($E, 'footer')) . "\n" . quote_js_string($ctaLabel) . ': ' . $cta;
  return ['subject' => $subject, 'html' => $html, 'text' => $text, 'total' => quote_js_out($total), 'tax' => quote_js_out($tax), 'deposit' => quote_js_out($deposit), 'main' => $main, 'quoteRows' => $quoteRows];
}

/* Aviso interno al equipo cuando llega una cotización: ['subject', 'text'] */
function quote_notice($C, $q, $origin): array {
  $cfg = quote_js_truthy(quote_get($C, 'quote')) ? $C['quote'] : [];
  $r = quote_get($q, 'result');
  $price = quote_price_text($cfg, $r);
  $monthly = quote_get($r, 'monthly');
  $phone = quote_get($q, 'phone');
  $company = quote_get($q, 'company');
  $message = quote_get($q, 'message');
  $subject = 'Nueva cotización ' . quote_mail_tpl($q, 'number') . ': ' . $price . ' · ' . quote_mail_tpl($q, 'name');
  $text = quote_mail_tpl($q, 'name') . ' (' . quote_mail_tpl($q, 'email')
    . (quote_js_truthy($phone) ? ' · ' . quote_js_string($phone) : '')
    . (quote_js_truthy($company) ? ' · ' . quote_js_string($company) : '') . ") pidió una cotización.\n\nEstimación: " . $price
    . (quote_js_truthy($monthly) ? ' + ' . quote_money($cfg, $monthly) . '/mes' : '')
    . "\n\n" . implode("\n", array_map(fn($l) => '• ' . quote_mail_tpl($l, 'question') . ': ' . quote_mail_tpl($l, 'option'), array_values(quote_arr(quote_get($r, 'lines')))))
    . (quote_js_truthy($message) ? "\n\nComentario: " . quote_js_string($message) : '')
    . "\n\nRevísala, ajusta el precio final y envíala desde el CMS: " . quote_js_string($origin) . '/admin/#/cotizador/cotizaciones/' . quote_mail_tpl($q, 'id');
  $tpl = function_exists('mail_template') ? mail_template($C, 'quoteTeam') : null;
  if ($tpl) {
    $m = quote_mail($C, $q, $origin);
    $vars = mail_quote_vars($C, $q, quote_js_string($origin), $m['main']);
    $subj = mail_fill_text($tpl['subject'] ?? '', $vars) ?: $subject;
    $html = mail_fill((string) $tpl['html'], $vars + ['asunto' => $subj], ['cotizacion' => $m['quoteRows'], 'nota' => '', 'origen' => quote_js_string($origin), 'preheader' => mail_esc(mail_fill_text($tpl['preheader'] ?? '', $vars))]);
    return ['subject' => $subj, 'text' => $text, 'html' => $html];
  }
  return ['subject' => $subject, 'text' => $text];
}
