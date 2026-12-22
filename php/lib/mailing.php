<?php
/* Elemente — Mailing (versión PHP de worker/mailing.js y de las funciones de relleno de src/site/mailer.js).
   El CMS compila cada diseño de bloques a HTML (src/site/mailer.js); aquí solo se rellenan las variables. */

const MAIL_SOURCES = ['cotizador' => 'Cotizador', 'contacto' => 'Formulario de contacto', 'comentarios' => 'Comentarios', 'manual' => 'Añadidos a mano', 'importado' => 'Importados (CSV)'];
const MAIL_TEMPLATE_KEYS = ['quoteClient', 'quoteFinal', 'quoteTeam'];
const MAIL_BATCH = 40;

function mail_esc($s): string { return str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], (string) $s); }

/* {{clave}} → HTML ya preparado; {clave} → texto escapado */
function mail_fill(string $html, array $vars = [], array $raw = []): string {
  foreach ($raw as $k => $v) $html = str_replace('{{' . $k . '}}', (string) $v, $html);
  $html = preg_replace('/\{\{(cotizacion|nota|desuscribir|preheader)\}\}/', '', $html);
  return preg_replace_callback('/\{([a-z_]+)\}/', fn($m) => array_key_exists($m[1], $vars) ? mail_esc($vars[$m[1]]) : $m[0], $html);
}
function mail_fill_text($s, array $vars = []): string {
  return preg_replace_callback('/\{([a-z_]+)\}/', fn($m) => array_key_exists($m[1], $vars) ? (string) $vars[$m[1]] : $m[0], (string) $s);
}
function mail_to_text(string $html): string {
  $t = preg_replace('#<title>[\s\S]*?</title>#i', '', $html, 1);
  $t = preg_replace('#<div style="display:none[\s\S]*?</div>#i', '', $t, 1);
  $t = preg_replace_callback('#<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)</a>#i', fn($m) => preg_replace('/<[^>]+>/', '', $m[2]) . ' (' . $m[1] . ')', $t);
  $t = preg_replace('#<br\s*/?>#i', "\n", $t);
  $t = preg_replace('#</(p|div|tr|h\d)>#i', "\n", $t);
  $t = preg_replace('/<[^>]+>/', '', $t);
  $t = str_replace(['&nbsp;', '&lt;', '&gt;', '&quot;', '&#39;'], [' ', '<', '>', '"', "'"], $t);
  $t = str_replace('&amp;', '&', $t);
  $t = preg_replace("/[ \t]+\n/", "\n", $t);
  return trim(preg_replace("/\n{3,}/", "\n\n", $t));
}
function mail_sign(string $secret, string $msg, int $len = 24): string { return substr(hash_hmac('sha256', $msg, $secret), 0, $len); }

/* Diseño guardado desde el CMS (el HTML lo compila el CMS con el mismo motor que Cloudflare) */
function mail_clean_design($d): array {
  $x = is_array($d) ? $d : [];
  $blocks = array_values(array_filter(array_slice(is_array($x['blocks'] ?? null) ? $x['blocks'] : [], 0, 80), fn($b) => is_array($b) && is_string($b['type'] ?? null)));
  $html = (string) ($x['html'] ?? '');
  if ($blocks && $html === '') throw new RuntimeException('Falta el HTML del diseño. Recarga el CMS e inténtalo de nuevo.');
  $html = preg_replace('#<script[\s\S]*?</script>#i', '', $html);
  $html = preg_replace('/\son\w+\s*=\s*("[^"]*"|\'[^\']*\')/i', '', $html);
  $out = ['enabled' => ($x['enabled'] ?? true) !== false, 'name' => mb_substr((string) ($x['name'] ?? ''), 0, 120), 'subject' => mb_substr((string) ($x['subject'] ?? ''), 0, 250), 'preheader' => mb_substr((string) ($x['preheader'] ?? ''), 0, 250), 'style' => is_array($x['style'] ?? null) ? $x['style'] : (object) [], 'blocks' => $blocks, 'html' => $html];
  if (strlen(el_json($out)) > 600000) throw new RuntimeException('El diseño es demasiado grande.');
  return $out;
}

function mail_site_vars($C): array {
  $S = is_array($C['settings'] ?? null) ? $C['settings'] : [];
  return ['sitio' => ($S['siteName'] ?? '') ?: 'Elemente', 'correo_sitio' => (string) ($S['email'] ?? ''), 'telefono_sitio' => (string) ($S['phoneDisplay'] ?? ''), 'whatsapp' => !empty($S['whatsapp']) ? 'https://wa.me/' . preg_replace('/\D/', '', (string) $S['whatsapp']) : ''];
}

/* Plantilla editable activa para los correos del cotizador */
function mail_template($C, string $key): ?array {
  $t = $C['mailing']['templates'][$key] ?? null;
  if (!is_array($t) || ($t['enabled'] ?? true) === false || empty($t['blocks']) || empty($t['html'])) return null;
  return $t;
}
function mail_with_templates($C, $templates): array { $C = is_array($C) ? $C : []; $C['mailing'] = ['templates' => is_array($templates) ? $templates : []]; return $C; }
function mail_quote_vars($C, $q, string $origin, string $price): array {
  $cfg = is_array($C['quote'] ?? null) ? $C['quote'] : [];
  $S = is_array($C['settings'] ?? null) ? $C['settings'] : [];
  $num = (string) ($q['number'] ?? '');
  return [
    'nombre' => (string) ($q['name'] ?? ''), 'email' => (string) ($q['email'] ?? ''), 'telefono' => ($q['phone'] ?? '') ?: '—', 'empresa' => ($q['company'] ?? '') ?: '—', 'mensaje' => ($q['message'] ?? '') ?: '—', 'numero' => $num,
    'precio' => $price, 'dias' => (string) (($cfg['validityDays'] ?? 0) ?: 30), 'anticipo' => (($cfg['depositPct'] ?? 0) ?: 0) . ' %',
    'sitio' => ($S['siteName'] ?? '') ?: 'Elemente', 'correo_sitio' => (string) ($S['email'] ?? ''), 'telefono_sitio' => (string) ($S['phoneDisplay'] ?? ''),
    'whatsapp' => 'https://wa.me/' . preg_replace('/\D/', '', (string) ($S['whatsapp'] ?? '')) . '?text=' . quote_mail_uri('Hola, sobre la cotización ' . $num . '.'),
    'enlace_cms' => $origin . '/admin/#/cotizador/cotizaciones/' . ($q['id'] ?? ''),
  ];
}

/* Correo de campaña para un destinatario (baja obligatoria + píxel de apertura) */
function mail_campaign_mail($C, array $camp, array $r, string $origin, string $secret): array {
  $vars = mail_site_vars($C) + ['nombre' => (string) ($r['name'] ?? ''), 'email' => (string) $r['email']];
  $unsub = $origin . '/api/mail/baja?e=' . rawurlencode((string) $r['email']) . '&t=' . mail_sign($secret, (string) $r['email']);
  $subject = mb_substr(mail_fill_text($camp['subject'] ?? '', $vars), 0, 250) ?: 'Novedades';
  $html = mail_fill((string) ($camp['html'] ?? ''), $vars + ['asunto' => $subject], ['desuscribir' => mail_esc($unsub), 'origen' => $origin, 'preheader' => mail_esc(mail_fill_text($camp['preheader'] ?? '', $vars)), 'cotizacion' => '', 'nota' => '']);
  if (!str_contains($html, mail_esc($unsub))) $html = str_replace('</body>', '<div style="padding:8px 12px 24px;text-align:center;font:12px Arial,Helvetica,sans-serif;color:#7a8b9b"><a href="' . mail_esc($unsub) . '" style="color:#7a8b9b">Darme de baja</a></div></body>', $html);
  if (!empty($r['id'])) $html = str_replace('</body>', '<img src="' . $origin . '/api/mail/o/' . (int) $r['id'] . '/' . mail_sign($secret, 'o' . (int) $r['id'], 16) . '.gif" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px"></body>', $html);
  return ['to' => (string) $r['email'], 'subject' => $subject, 'html' => $html, 'text' => mail_to_text($html), 'headers' => ['List-Unsubscribe' => '<' . $unsub . '>', 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click'], 'fromName' => (string) ($camp['from_name'] ?? '')];
}

/* Envío de un lote: Resend (una sola llamada) o mail() del hosting, uno a uno */
function mail_send_batch(array $mails, string $replyTo = ''): array {
  if (!$mails) return ['ok' => true, 'results' => []];
  $key = (string) el_config('RESEND_API_KEY', '');
  if ($key) {
    $body = array_map(function ($m) use ($replyTo) {
      $p = ['from' => mail_from_with((string) ($m['fromName'] ?? '')), 'to' => [$m['to']], 'subject' => $m['subject'], 'html' => $m['html'], 'text' => $m['text'], 'headers' => $m['headers']];
      if ($replyTo && el_is_email($replyTo)) $p['reply_to'] = $replyTo;
      return $p;
    }, $mails);
    $ch = curl_init('https://api.resend.com/emails/batch');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30, CURLOPT_CONNECTTIMEOUT => 8,
      CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $key, 'Content-Type: application/json'], CURLOPT_POSTFIELDS => el_json($body)]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($code >= 200 && $code < 300) return ['ok' => true, 'results' => array_fill(0, count($mails), ['ok' => true])];
    return ['ok' => false, 'status' => $code === 429 ? 'limite' : 'error', 'error' => mb_substr($err ?: (string) $res, 0, 300)];
  }
  if (!el_mail_enabled()) return ['ok' => false, 'status' => 'sin-clave', 'error' => 'El envío de correos no está configurado (CMS → Servidor).'];
  $results = [];
  foreach ($mails as $m) $results[] = el_send_mail_full(['to' => $m['to'], 'subject' => $m['subject'], 'html' => $m['html'], 'text' => $m['text'], 'replyTo' => $replyTo, 'headers' => $m['headers'], 'fromName' => $m['fromName'] ?? '']);
  return ['ok' => true, 'results' => $results];
}
function mail_from_with(string $name): string {
  $base = el_mail_from();
  if ($name === '') return $base;
  $addr = preg_match('/<([^>]+)>/', $base, $m) ? $m[1] : $base;
  return mb_substr(preg_replace('/[<>"\r\n]/', '', $name), 0, 60) . ' <' . $addr . '>';
}

/* Cotización de ejemplo (primera opción de cada pregunta) para previsualizar plantillas */
function mail_sample_quote($C): array {
  $cfg = is_array($C['quote'] ?? null) ? $C['quote'] : [];
  $answers = [];
  foreach (quote_steps($cfg) as $st) foreach (quote_questions_of($st) as $q) { $o = quote_options_of($q)[0] ?? null; if ($o) $answers[$q['key']] = ($q['type'] ?? '') === 'multi' ? [$o['key']] : $o['key']; }
  $result = quote_compute($cfg, $answers);
  return ['id' => 0, 'number' => 'COT-0000', 'name' => 'Cliente de ejemplo', 'email' => 'cliente@ejemplo.com', 'phone' => '+593 99 000 0000', 'company' => 'Empresa de ejemplo', 'message' => 'Este es un comentario de ejemplo.', 'result' => $result, 'final_total' => $result['oneTime'] ?? 0, 'admin_note' => 'Nota del equipo: aquí va el mensaje que escribes al enviar la propuesta final.'];
}

function mail_unsub_page($C, string $state, string $email = '', string $action = ''): string {
  $site = mail_esc(($C['settings']['siteName'] ?? '') ?: 'Elemente');
  $title = $state === 'done' ? 'Listo, te diste de baja' : ($state === 'bad' ? 'Enlace no válido' : '¿Quieres dejar de recibir nuestros correos?');
  $body = $state === 'done' ? 'No volverás a recibir campañas de ' . (($C['settings']['siteName'] ?? '') ? $site : 'nuestro equipo') . ' en <strong>' . mail_esc($email) . '</strong>. Seguirás recibiendo las respuestas a cotizaciones o mensajes que nos envíes.'
    : ($state === 'bad' ? 'El enlace está incompleto o caducó. Responde a cualquiera de nuestros correos y te daremos de baja a mano.'
      : 'Confirma para dejar de recibir campañas en <strong>' . mail_esc($email) . '</strong>.<form method="post" action="' . mail_esc($action) . '" style="margin-top:22px"><button type="submit" style="padding:14px 24px;border:0;border-radius:999px;background:#00e5e3;color:#050d18;font:700 15px Arial,Helvetica,sans-serif;cursor:pointer">Darme de baja</button></form>');
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' . mail_esc($title) . '</title></head><body style="margin:0;background:#050d18;font:16px/1.6 Arial,Helvetica,sans-serif;color:#dfe8ef"><main style="max-width:520px;margin:12vh auto;padding:32px 28px;border:1px solid #1d2c3c;border-radius:18px;background:#0a1626"><div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#00e5e3">' . $site . '</div><h1 style="font-size:24px;line-height:1.25;color:#fff;margin:10px 0 12px">' . mail_esc($title) . '</h1><p style="margin:0">' . $body . '</p></main></body></html>';
}
