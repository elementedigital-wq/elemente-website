<?php
/* Conexión con Google (Analytics 4 y Search Console) para el panel «Analítica».
   Equivalente PHP de worker/google.js: cuenta de servicio, JWT RS256 firmado en el servidor,
   token cacheado y una lista blanca de consultas sobre la propiedad y el sitio elegidos.
   La clave privada solo vive en la base de datos del servidor y nunca se devuelve al navegador. */

const EL_GOOGLE_KEY = 'google:conn';
const EL_GOOGLE_TOKEN = 'google:token';
const EL_GOOGLE_SCOPES = 'https://www.googleapis.com/auth/analytics.edit https://www.googleapis.com/auth/webmasters';
const EL_GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const EL_GA_DATA = 'https://analyticsdata.googleapis.com/v1beta';
const EL_GA_ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const EL_WM = 'https://www.googleapis.com/webmasters/v3';

/* Petición HTTP (reemplazable en pruebas con $GLOBALS['el_google_http']) */
function el_google_http(string $method, string $url, array $headers, ?string $body): array {
  if (isset($GLOBALS['el_google_http']) && is_callable($GLOBALS['el_google_http'])) return ($GLOBALS['el_google_http'])($method, $url, $headers, $body);
  if (!function_exists('curl_init')) return [0, '', 'Este hosting no tiene la extensión cURL de PHP.'];
  $ch = curl_init($url);
  $opts = [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_HTTPHEADER => $headers];
  if ($body !== null) $opts[CURLOPT_POSTFIELDS] = $body;
  curl_setopt_array($ch, $opts);
  $raw = curl_exec($ch);
  $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  $err = curl_error($ch);
  curl_close($ch);
  return [$raw === false ? 0 : $code, $raw === false ? '' : (string) $raw, $err];
}

function el_google_parse_key($raw): array {
  $k = is_string($raw) ? json_decode($raw, true) : $raw;
  if (is_string($raw) && !is_array($k)) return ['error' => 'El archivo no es un JSON válido. Sube el archivo .json que descargaste de Google Cloud.'];
  if (!is_array($k)) return ['error' => 'Falta la clave de la cuenta de servicio.'];
  if (($k['type'] ?? '') !== 'service_account') return ['error' => 'Ese JSON no es una clave de cuenta de servicio (type debe ser "service_account").'];
  $email = trim((string) ($k['client_email'] ?? ''));
  $pem = (string) ($k['private_key'] ?? '');
  if (!preg_match('/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/', $email)) return ['error' => 'La clave no tiene un client_email válido de cuenta de servicio.'];
  if (!preg_match('/-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----/', $pem)) return ['error' => 'La clave no contiene private_key en formato PEM.'];
  return ['sa' => ['client_email' => $email, 'private_key' => $pem, 'private_key_id' => mb_substr((string) ($k['private_key_id'] ?? ''), 0, 80), 'project_id' => mb_substr((string) ($k['project_id'] ?? ''), 0, 120)]];
}
function el_google_valid_property($p): bool { return (bool) preg_match('/^\d{5,15}$/', (string) $p); }
function el_google_valid_site($s): bool { return (bool) preg_match('#^(https?://[^\s/]+/([^\s]*/)?|sc-domain:[a-z0-9.-]+\.[a-z]{2,})$#i', (string) $s); }
function el_google_url_in_site($u, string $site): bool {
  $u = (string) $u;
  $parts = parse_url($u);
  if (!$parts || !in_array($parts['scheme'] ?? '', ['http', 'https'], true) || empty($parts['host'])) return false;
  if (str_starts_with($site, 'sc-domain:')) { $d = strtolower(substr($site, 10)); $h = strtolower($parts['host']); return $h === $d || str_ends_with($h, '.' . $d); }
  return str_starts_with($u, $site);
}
function el_google_public($c): array {
  if (!is_array($c) || empty($c['sa'])) return ['connected' => false];
  return ['connected' => true, 'email' => $c['sa']['client_email'], 'project' => $c['sa']['project_id'] ?? '', 'propertyId' => $c['propertyId'] ?? '', 'propertyName' => $c['propertyName'] ?? '', 'account' => $c['account'] ?? '', 'scSite' => $c['scSite'] ?? '', 'connectedAt' => $c['connectedAt'] ?? 0, 'by' => $c['by'] ?? ''];
}

function el_google_jwt(array $sa, ?int $iat = null): ?string {
  $iat = $iat ?? time();
  $head = ['alg' => 'RS256', 'typ' => 'JWT'];
  if (!empty($sa['private_key_id'])) $head['kid'] = $sa['private_key_id'];
  $claims = ['iss' => $sa['client_email'], 'scope' => EL_GOOGLE_SCOPES, 'aud' => EL_GOOGLE_TOKEN_URL, 'iat' => $iat, 'exp' => $iat + 3600];
  $input = el_b64url(json_encode($head, JSON_UNESCAPED_SLASHES)) . '.' . el_b64url(json_encode($claims, JSON_UNESCAPED_SLASHES));
  $key = @openssl_pkey_get_private($sa['private_key']);
  if (!$key) return null;
  $sig = '';
  if (!openssl_sign($input, $sig, $key, OPENSSL_ALGO_SHA256)) return null;
  return $input . '.' . el_b64url($sig);
}
function el_google_fetch_token(array $sa): array {
  if (!function_exists('openssl_sign')) return ['error' => 'Este hosting no tiene la extensión OpenSSL de PHP.'];
  $jwt = el_google_jwt($sa);
  if (!$jwt) return ['error' => 'No se pudo leer la clave privada de la cuenta de servicio.'];
  [$code, $raw, $err] = el_google_http('POST', EL_GOOGLE_TOKEN_URL, ['Content-Type: application/x-www-form-urlencoded'], 'grant_type=' . rawurlencode('urn:ietf:params:oauth:grant-type:jwt-bearer') . '&assertion=' . $jwt);
  if ($code === 0) return ['error' => 'Sin conexión con Google: ' . $err];
  $d = json_decode($raw, true) ?: [];
  if ($code >= 400 || empty($d['access_token'])) return ['error' => 'Google rechazó la clave: ' . ($d['error_description'] ?? $d['error'] ?? $code) . '. Revisa que la cuenta de servicio exista y la clave no esté revocada.'];
  return ['token' => $d['access_token'], 'exp' => el_now() + ((int) ($d['expires_in'] ?? 3600)) * 1000];
}
function el_google_token(Store $s, array $conn, bool $force = false): array {
  $c = $force ? null : $s->getKV(EL_GOOGLE_TOKEN);
  if (is_array($c) && !empty($c['token']) && ($c['exp'] ?? 0) > el_now() + 120000 && ($c['email'] ?? '') === $conn['sa']['client_email']) return ['token' => $c['token']];
  $t = el_google_fetch_token($conn['sa']);
  if (!empty($t['error'])) return $t;
  $s->setKV(EL_GOOGLE_TOKEN, ['token' => $t['token'], 'exp' => $t['exp'], 'email' => $conn['sa']['client_email']]);
  return ['token' => $t['token']];
}

function el_google_error(int $status, $data, string $api): array {
  $e = is_array($data) && is_array($data['error'] ?? null) ? $data['error'] : [];
  $msg = mb_substr((string) ($e['message'] ?? (is_array($data) && is_string($data['error'] ?? null) ? $data['error'] : "Error $status")), 0, 400);
  $st = (string) ($e['status'] ?? '');
  $sc = str_starts_with($api, 'sc.');
  if (preg_match('/has not been used|is disabled|SERVICE_DISABLED/i', $msg . $st)) {
    $which = $sc ? 'Google Search Console API' : (in_array($api, ['ga.batch', 'ga.realtime'], true) ? 'Google Analytics Data API' : 'Google Analytics Admin API');
    return ['error' => "Activa la «{$which}» en tu proyecto de Google Cloud (APIs y servicios → Biblioteca) y vuelve a intentarlo en unos minutos.", 'reason' => 'api-disabled', 'detail' => $msg];
  }
  if ($status === 403 || $st === 'PERMISSION_DENIED') return ['error' => $sc ? 'La cuenta de servicio no tiene acceso a este sitio. Agrégala como usuario en Search Console (Configuración → Usuarios y permisos) con permiso «Completo».' : 'La cuenta de servicio no tiene acceso a esta propiedad. Agrégala en Google Analytics (Administrar → Gestión de acceso a la propiedad) como «Lector», o «Editor» para marcar eventos clave.', 'reason' => 'permission', 'detail' => $msg];
  if ($status === 429 || $st === 'RESOURCE_EXHAUSTED') return ['error' => 'Google limitó temporalmente las consultas (cuota). Espera unos minutos.', 'reason' => 'quota', 'detail' => $msg];
  if ($status === 409 || $st === 'ALREADY_EXISTS') return ['error' => 'Ya existe.', 'reason' => 'exists', 'detail' => $msg];
  return ['error' => 'Google respondió: ' . $msg, 'reason' => 'google', 'detail' => $msg];
}

/* Lista blanca: [método, necesita propiedad, necesita sitio] y URL/cuerpo según la consulta */
function el_google_query(Store $s, string $api, $body): array {
  $defs = ['ga.accounts' => ['GET', false, false], 'ga.streams' => ['GET', true, false], 'ga.keyEvents' => ['GET', true, false], 'ga.keyEvent.create' => ['POST', true, false], 'ga.batch' => ['POST', true, false], 'ga.realtime' => ['POST', true, false], 'sc.sites' => ['GET', false, false], 'sc.query' => ['POST', false, true], 'sc.sitemaps' => ['GET', false, true], 'sc.sitemap.submit' => ['PUT', false, true], 'sc.inspect' => ['POST', false, true]];
  if (!isset($defs[$api])) return ['error' => 'Consulta no permitida.', 'status' => 400];
  [$method, $needProp, $needSite] = $defs[$api];
  $conn = $s->getKV(EL_GOOGLE_KEY);
  if (!is_array($conn) || empty($conn['sa'])) return ['error' => 'Google no está conectado. Conéctalo en Analítica → Conexión.', 'status' => 409, 'reason' => 'not-connected'];
  $pid = (string) ($conn['propertyId'] ?? '');
  $site = (string) ($conn['scSite'] ?? '');
  if ($needProp && !el_google_valid_property($pid)) return ['error' => 'Elige una propiedad de Google Analytics en Analítica → Conexión.', 'status' => 409, 'reason' => 'no-property'];
  if ($needSite && !el_google_valid_site($site)) return ['error' => 'Elige un sitio de Search Console en Analítica → Conexión.', 'status' => 409, 'reason' => 'no-site'];
  $b = is_array($body) ? $body : [];
  if (strlen(el_json($b)) > 20000) return ['error' => 'Consulta demasiado grande.', 'status' => 400];
  $es = rawurlencode($site);
  $payload = null;
  switch ($api) {
    case 'ga.accounts': $url = EL_GA_ADMIN . '/accountSummaries?pageSize=200'; break;
    case 'ga.streams': $url = EL_GA_ADMIN . "/properties/$pid/dataStreams?pageSize=50"; break;
    case 'ga.keyEvents': $url = EL_GA_ADMIN . "/properties/$pid/keyEvents?pageSize=200"; break;
    case 'ga.keyEvent.create':
      if (!preg_match('/^[a-z][a-z0-9_]{0,39}$/i', (string) ($b['eventName'] ?? ''))) return ['error' => 'Nombre de evento no válido.', 'status' => 400];
      $url = EL_GA_ADMIN . "/properties/$pid/keyEvents"; $payload = ['eventName' => $b['eventName'], 'countingMethod' => 'ONCE_PER_EVENT']; break;
    case 'ga.batch':
      if (!is_array($b['requests'] ?? null) || !count($b['requests']) || count($b['requests']) > 5) return ['error' => 'Consulta no válida.', 'status' => 400];
      $url = EL_GA_DATA . "/properties/$pid:batchRunReports"; $payload = ['requests' => array_values($b['requests'])]; break;
    case 'ga.realtime': $url = EL_GA_DATA . "/properties/$pid:runRealtimeReport"; $payload = $b ?: new stdClass(); break;
    case 'sc.sites': $url = EL_WM . '/sites'; break;
    case 'sc.query': $url = EL_WM . "/sites/$es/searchAnalytics/query"; $payload = $b ?: new stdClass(); break;
    case 'sc.sitemaps': $url = EL_WM . "/sites/$es/sitemaps"; break;
    case 'sc.sitemap.submit':
      $feed = (string) ($b['feed'] ?? '');
      if (!el_google_url_in_site($feed, $site) || !preg_match('/\.xml(\?.*)?$/i', $feed)) return ['error' => 'El sitemap debe ser un .xml dentro del sitio de Search Console.', 'status' => 400];
      $url = EL_WM . "/sites/$es/sitemaps/" . rawurlencode($feed); $payload = ''; break;
    case 'sc.inspect':
      if (!el_google_url_in_site($b['url'] ?? '', $site)) return ['error' => 'La URL debe pertenecer al sitio de Search Console.', 'status' => 400];
      $url = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect'; $payload = ['inspectionUrl' => (string) $b['url'], 'siteUrl' => $site, 'languageCode' => 'es']; break;
  }
  $call = function (bool $force) use ($s, $conn, $method, $url, $payload) {
    $t = el_google_token($s, $conn, $force);
    if (!empty($t['error'])) return ['tokenError' => $t['error']];
    $headers = ['Authorization: Bearer ' . $t['token']];
    $raw = null;
    if ($payload === '') $raw = '';
    elseif ($payload !== null) { $headers[] = 'Content-Type: application/json'; $raw = el_json($payload); }
    [$code, $text, $err] = el_google_http($method, $url, $headers, $raw);
    $data = $text !== '' ? json_decode($text, true) : [];
    if (!is_array($data)) $data = ['error' => ['message' => mb_substr($text, 0, 200)]];
    return ['code' => $code, 'data' => $data, 'err' => $err];
  };
  $r = $call(false);
  if (!empty($r['tokenError'])) return ['error' => $r['tokenError'], 'status' => 424, 'reason' => 'token'];
  if ($r['code'] === 401) { $r = $call(true); if (!empty($r['tokenError'])) return ['error' => $r['tokenError'], 'status' => 424, 'reason' => 'token']; }
  if ($r['code'] === 0) return ['error' => 'Sin conexión con Google: ' . $r['err'], 'status' => 424, 'reason' => 'network'];
  if ($r['code'] >= 400) return el_google_error($r['code'], $r['data'], $api) + ['status' => $r['code'] === 429 ? 429 : 424];
  return ['ok' => true, 'data' => $r['data'] ?: new stdClass()];
}

function el_google_connect(Store $s, array $b, string $who): array {
  $prev = $s->getKV(EL_GOOGLE_KEY);
  $prev = is_array($prev) ? $prev : null;
  $sa = $prev['sa'] ?? null;
  if (!empty($b['key'])) {
    $p = el_google_parse_key($b['key']);
    if (!empty($p['error'])) return $p;
    $t = el_google_fetch_token($p['sa']);
    if (!empty($t['error'])) return $t;
    $sa = $p['sa'];
    $s->setKV(EL_GOOGLE_TOKEN, ['token' => $t['token'], 'exp' => $t['exp'], 'email' => $sa['client_email']]);
  }
  if (!$sa) return ['error' => 'Sube la clave JSON de la cuenta de servicio.'];
  $next = ['sa' => $sa, 'propertyId' => $prev['propertyId'] ?? '', 'propertyName' => $prev['propertyName'] ?? '', 'account' => $prev['account'] ?? '', 'scSite' => $prev['scSite'] ?? '', 'connectedAt' => ($prev && empty($b['key'])) ? ($prev['connectedAt'] ?? el_now()) : el_now(), 'by' => $who];
  if (array_key_exists('propertyId', $b)) {
    if ($b['propertyId'] && !el_google_valid_property($b['propertyId'])) return ['error' => 'El ID de propiedad debe ser numérico (por ejemplo 412345678).'];
    $next['propertyId'] = (string) ($b['propertyId'] ?? '');
    $next['propertyName'] = mb_substr((string) ($b['propertyName'] ?? ''), 0, 120);
    $next['account'] = mb_substr((string) ($b['account'] ?? ''), 0, 120);
  }
  if (array_key_exists('scSite', $b)) {
    if ($b['scSite'] && !el_google_valid_site($b['scSite'])) return ['error' => 'El sitio de Search Console debe ser una URL con / final (https://tudominio.com/) o sc-domain:tudominio.com.'];
    $next['scSite'] = (string) ($b['scSite'] ?? '');
  }
  $s->setKV(EL_GOOGLE_KEY, $next);
  return ['ok' => true, 'connection' => el_google_public($next)];
}
function el_google_disconnect(Store $s): array { $s->delKV(EL_GOOGLE_KEY); $s->delKV(EL_GOOGLE_TOKEN); return ['ok' => true, 'connection' => ['connected' => false]]; }
