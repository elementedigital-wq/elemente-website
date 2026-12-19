<?php
/* Respuestas HTTP, cuerpo de la petición y cookies. */

const EL_COOKIE = '__Host-el_session';
const EL_SECURITY = [
  'X-Content-Type-Options' => 'nosniff',
  'Referrer-Policy' => 'strict-origin-when-cross-origin',
  'X-Frame-Options' => 'SAMEORIGIN',
  'Permissions-Policy' => 'camera=(), microphone=(), geolocation=()',
];

/* JSON ya serializado que se inserta tal cual en la respuesta (el contenido del CMS) */
final class RawJson { public function __construct(public string $json) {} }

class HttpDone extends Exception {}

function el_headers(array $h): void { foreach ($h as $k => $v) header("$k: $v"); }

function el_encode_with_raw($data): string {
  $raws = [];
  $walk = function ($v) use (&$walk, &$raws) {
    if ($v instanceof RawJson) { $k = "\u{E000}RAW" . count($raws) . "\u{E000}"; $raws[$k] = $v->json; return $k; }
    if (is_array($v)) { foreach ($v as $i => $x) $v[$i] = $walk($x); return $v; }
    return $v;
  };
  $out = el_json($walk($data));
  foreach ($raws as $k => $json) $out = str_replace(el_json($k), $json, $out);
  return $out;
}

function el_send_json($data, int $status = 200, array $headers = []): void {
  http_response_code($status);
  el_headers(['Content-Type' => 'application/json; charset=utf-8', 'Cache-Control' => 'no-store'] + EL_SECURITY + $headers);
  echo el_encode_with_raw($data);
  throw new HttpDone();
}
function el_fail(string $error, int $status = 400): void { el_send_json(['ok' => false, 'error' => $error], $status); }
function el_send_html(string $body, int $status = 200, array $headers = []): void {
  http_response_code($status);
  el_headers(['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'public, max-age=0, must-revalidate'] + EL_SECURITY + $headers);
  echo $body;
  throw new HttpDone();
}
function el_send_text(string $body, string $type, int $status = 200, array $headers = []): void {
  http_response_code($status);
  el_headers(['Content-Type' => $type] + EL_SECURITY + $headers);
  echo $body;
  throw new HttpDone();
}
function el_redirect(string $to, int $status = 302, array $headers = []): void {
  http_response_code($status);
  el_headers(['Location' => $to] + $headers);
  throw new HttpDone();
}
function el_no_content(): void { http_response_code(204); throw new HttpDone(); }

function el_raw_body(): string { static $raw = null; if ($raw === null) $raw = (string) file_get_contents('php://input'); return $raw; }
/* Cuerpo como array (JSON o formulario) */
function el_body(): array {
  $type = $_SERVER['CONTENT_TYPE'] ?? '';
  if (stripos($type, 'application/json') !== false) { $j = json_decode(el_raw_body(), true); return is_array($j) ? $j : []; }
  if (stripos($type, 'form') !== false) return $_POST;
  /* sendBeacon con Blob JSON a veces llega sin cabecera */
  $j = json_decode(el_raw_body(), true);
  return is_array($j) ? $j : [];
}
/* Cuerpo como objetos (conserva {} y el orden de claves del contenido) */
function el_body_obj(): ?object { $j = json_decode(el_raw_body()); return is_object($j) ? $j : null; }

function el_cookie(string $name): ?string { return isset($_COOKIE[$name]) && is_string($_COOKIE[$name]) ? $_COOKIE[$name] : null; }
function el_set_session_cookie(string $value, int $maxAge): void {
  header('Set-Cookie: ' . EL_COOKIE . '=' . $value . '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' . $maxAge, false);
}
function el_ip(): string {
  $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'; /* las cabeceras de proxy se pueden falsificar */
  return mb_substr((string) $ip, 0, 64);
}
function el_wants_json(): bool { return stripos($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json') !== false; }
function el_method(): string { return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'); }
function el_query(): array { return $_GET; }
function el_qs(string $k, string $def = ''): string { $v = $_GET[$k] ?? $def; return is_string($v) ? $v : $def; }
function el_esc($s): string { return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
