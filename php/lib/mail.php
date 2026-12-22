<?php
/* Correo: Resend (si hay RESEND_API_KEY) o la función mail() del hosting (Hostinger la incluye).
   Para mail() conviene que MAIL_FROM sea un correo de tu dominio (p. ej. «Elemente <no-reply@tu-dominio.com>»). */

function el_mail_from(): string {
  $from = (string) el_config('MAIL_FROM', '');
  if ($from) return $from;
  $host = preg_replace('/^www\./', '', parse_url(el_origin(), PHP_URL_HOST) ?: 'localhost');
  return el_config('RESEND_API_KEY') ? 'Elemente <onboarding@resend.dev>' : "Elemente <no-reply@$host>";
}

/* Devuelve ['ok'=>bool,'status'=>'enviado'|'error'|'sin-clave','error'=>string] */
function el_send_mail_full(array $o): array {
  $to = array_values(array_filter(array_map('trim', (array) ($o['to'] ?? [])), 'el_is_email'));
  if (!$to) return ['ok' => false, 'status' => 'error', 'error' => 'Sin destinatario válido.'];
  $subject = (string) ($o['subject'] ?? '');
  $html = (string) ($o['html'] ?? '');
  $text = (string) ($o['text'] ?? '');
  $replyTo = (string) ($o['replyTo'] ?? '');
  $extra = is_array($o['headers'] ?? null) ? $o['headers'] : [];
  $fromName = (string) ($o['fromName'] ?? '');
  $key = (string) el_config('RESEND_API_KEY', '');
  if ($key) {
    $payload = ['from' => $fromName !== '' && function_exists('mail_from_with') ? mail_from_with($fromName) : el_mail_from(), 'to' => $to, 'subject' => $subject];
    if ($extra) $payload['headers'] = $extra;
    if ($html !== '') $payload['html'] = $html;
    if ($text !== '') $payload['text'] = $text;
    if ($replyTo && el_is_email($replyTo)) $payload['reply_to'] = $replyTo;
    $ch = curl_init('https://api.resend.com/emails');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 8,
      CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $key, 'Content-Type: application/json'], CURLOPT_POSTFIELDS => el_json($payload)]);
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($code >= 200 && $code < 300) return ['ok' => true, 'status' => 'enviado', 'error' => ''];
    return ['ok' => false, 'status' => 'error', 'error' => mb_substr($err ?: (string) $body, 0, 300)];
  }
  if (el_config('MAIL_DRIVER', 'mail') !== 'mail' || !function_exists('mail')) return ['ok' => false, 'status' => 'sin-clave', 'error' => 'El envío de correos no está configurado (CMS → Servidor).'];
  $from = $fromName !== '' && function_exists('mail_from_with') ? mail_from_with($fromName) : el_mail_from();
  $boundary = 'el_' . bin2hex(random_bytes(8));
  $headers = ['MIME-Version: 1.0', 'From: ' . el_mail_header($from)];
  if ($replyTo && el_is_email($replyTo)) $headers[] = 'Reply-To: ' . $replyTo;
  foreach ($extra as $hk => $hv) if (preg_match('/^[A-Za-z-]{2,40}$/', (string) $hk)) $headers[] = $hk . ': ' . preg_replace('/[\r\n]+/', ' ', (string) $hv);
  if ($html !== '') {
    $headers[] = 'Content-Type: multipart/alternative; boundary="' . $boundary . '"';
    $plain = $text !== '' ? $text : trim(html_entity_decode(strip_tags(preg_replace('#<br\s*/?>|</p>#i', "\n", $html)), ENT_QUOTES, 'UTF-8'));
    $body = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($plain))
      . "--$boundary\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "--$boundary--";
  } else {
    $headers[] = 'Content-Type: text/plain; charset=UTF-8';
    $headers[] = 'Content-Transfer-Encoding: base64';
    $body = chunk_split(base64_encode($text));
  }
  $envelope = preg_match('/<([^>]+)>/', $from, $m) ? $m[1] : $from;
  $ok = @mail(implode(', ', $to), '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers), el_is_email($envelope) ? '-f' . $envelope : '');
  return $ok ? ['ok' => true, 'status' => 'enviado', 'error' => ''] : ['ok' => false, 'status' => 'error', 'error' => 'El servidor no aceptó el correo (mail()). Revisa MAIL_FROM o configura Resend.'];
}
function el_mail_header(string $addr): string {
  if (preg_match('/^\s*(.*?)\s*<([^>]+)>\s*$/', $addr, $m) && $m[1] !== '') return '=?UTF-8?B?' . base64_encode(trim($m[1], '"')) . '?= <' . $m[2] . '>';
  return $addr;
}
/* Texto plano (avisos internos) */
function el_send_mail(string $to, string $subject, string $text): bool {
  return el_send_mail_full(['to' => $to, 'subject' => $subject, 'text' => $text])['ok'];
}
