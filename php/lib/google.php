<?php
/* Conexión con Google (Analytics 4, Search Console y Tag Manager) para el panel «Analítica».
   Equivalente PHP de worker/google.js:
   · «Iniciar sesión con Google» (OAuth, como Site Kit): se guarda solo el token de actualización.
   · Cuenta de servicio (alternativa): JWT RS256 firmado en el servidor.
   Claves y tokens viven solo en la base de datos del servidor y nunca se devuelven al navegador. */

const EL_GOOGLE_KEY = 'google:conn';
const EL_GOOGLE_TOKEN = 'google:token';
const EL_GOOGLE_APP = 'google:app';
const EL_GOOGLE_STATE = 'google:state';
const EL_GOOGLE_API_SCOPES = 'https://www.googleapis.com/auth/analytics.edit https://www.googleapis.com/auth/webmasters https://www.googleapis.com/auth/tagmanager.readonly';
const EL_GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const EL_GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const EL_GOOGLE_CALLBACK = '/api/google/callback';
const EL_GA_DATA = 'https://analyticsdata.googleapis.com/v1beta';
const EL_GA_ADMIN = 'https://analyticsadmin.googleapis.com/v1beta';
const EL_WM = 'https://www.googleapis.com/webmasters/v3';
const EL_GTM = 'https://tagmanager.googleapis.com/tagmanager/v2';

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
function el_google_mode($c): string { return is_array($c) && !empty($c['oauth']['refresh_token']) ? 'oauth' : (is_array($c) && !empty($c['sa']) ? 'sa' : ''); }
function el_google_public($c): array {
  $mode = el_google_mode($c);
  if (!$mode) return ['connected' => false];
  return ['connected' => true, 'mode' => $mode, 'email' => $mode === 'oauth' ? ($c['oauth']['email'] ?? '') : $c['sa']['client_email'], 'project' => $mode === 'sa' ? ($c['sa']['project_id'] ?? '') : '',
    'scopes' => $mode === 'oauth' ? (string) ($c['oauth']['scope'] ?? '') : EL_GOOGLE_API_SCOPES,
    'propertyId' => $c['propertyId'] ?? '', 'propertyName' => $c['propertyName'] ?? '', 'account' => $c['account'] ?? '', 'scSite' => $c['scSite'] ?? '', 'connectedAt' => $c['connectedAt'] ?? 0, 'by' => $c['by'] ?? ''];
}
function el_google_public_app($a): array { return is_array($a) && !empty($a['clientId']) ? ['configured' => true, 'clientId' => $a['clientId'], 'updated' => $a['at'] ?? 0] : ['configured' => false]; }

/* ---------- tokens ---------- */
function el_google_jwt(array $sa, ?int $iat = null): ?string {
  $iat = $iat ?? time();
  $head = ['alg' => 'RS256', 'typ' => 'JWT'];
  if (!empty($sa['private_key_id'])) $head['kid'] = $sa['private_key_id'];
  $claims = ['iss' => $sa['client_email'], 'scope' => EL_GOOGLE_API_SCOPES, 'aud' => EL_GOOGLE_TOKEN_URL, 'iat' => $iat, 'exp' => $iat + 3600];
  $input = el_b64url(json_encode($head, JSON_UNESCAPED_SLASHES)) . '.' . el_b64url(json_encode($claims, JSON_UNESCAPED_SLASHES));
  $key = @openssl_pkey_get_private($sa['private_key']);
  if (!$key) return null;
  $sig = '';
  if (!openssl_sign($input, $sig, $key, OPENSSL_ALGO_SHA256)) return null;
  return $input . '.' . el_b64url($sig);
}
function el_google_post_token(array $params): array {
  [$code, $raw, $err] = el_google_http('POST', EL_GOOGLE_TOKEN_URL, ['Content-Type: application/x-www-form-urlencoded'], http_build_query($params, '', '&', PHP_QUERY_RFC3986));
  if ($code === 0) return ['ok' => false, 'data' => ['error' => 'network', 'error_description' => 'Sin conexión con Google: ' . $err]];
  $d = json_decode($raw, true) ?: [];
  return ['ok' => $code < 400 && !empty($d['access_token']), 'data' => $d];
}
function el_google_fetch_sa_token(array $sa): array {
  if (!function_exists('openssl_sign')) return ['error' => 'Este hosting no tiene la extensión OpenSSL de PHP.'];
  $jwt = el_google_jwt($sa);
  if (!$jwt) return ['error' => 'No se pudo leer la clave privada de la cuenta de servicio.'];
  $r = el_google_post_token(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt]);
  if (!$r['ok']) return ['error' => 'Google rechazó la clave: ' . ($r['data']['error_description'] ?? $r['data']['error'] ?? 'error') . '. Revisa que la cuenta de servicio exista y la clave no esté revocada.'];
  return ['token' => $r['data']['access_token'], 'exp' => el_now() + ((int) ($r['data']['expires_in'] ?? 3600)) * 1000];
}
function el_google_fetch_oauth_token(Store $s, array $conn): array {
  $app = $s->getKV(EL_GOOGLE_APP);
  if (!is_array($app) || empty($app['clientId'])) return ['error' => 'Faltan las credenciales de la app de Google. Configúralas en Analítica → Conexión.', 'reason' => 'no-app'];
  $r = el_google_post_token(['grant_type' => 'refresh_token', 'refresh_token' => $conn['oauth']['refresh_token'], 'client_id' => $app['clientId'], 'client_secret' => $app['clientSecret']]);
  if (!$r['ok']) {
    $e = (string) ($r['data']['error'] ?? '');
    if ($e === 'invalid_grant') return ['error' => 'El acceso a Google caducó o fue revocado. Pulsa «Iniciar sesión con Google» otra vez.', 'reason' => 'reauth'];
    if ($e === 'invalid_client' || $e === 'unauthorized_client') return ['error' => 'Google rechazó las credenciales de la app (ID de cliente o secreto). Revísalas en Analítica → Conexión.', 'reason' => 'no-app'];
    return ['error' => 'Google no renovó el acceso: ' . ($r['data']['error_description'] ?? ($e ?: 'error')) . '.', 'reason' => 'token'];
  }
  return ['token' => $r['data']['access_token'], 'exp' => el_now() + ((int) ($r['data']['expires_in'] ?? 3600)) * 1000];
}
function el_google_token(Store $s, array $conn, bool $force = false): array {
  $who = el_google_mode($conn) === 'oauth' ? 'oauth:' . ($conn['oauth']['email'] ?? '') . ':' . ($conn['connectedAt'] ?? 0) : $conn['sa']['client_email'];
  $c = $force ? null : $s->getKV(EL_GOOGLE_TOKEN);
  if (is_array($c) && !empty($c['token']) && ($c['exp'] ?? 0) > el_now() + 120000 && ($c['email'] ?? '') === $who) return ['token' => $c['token']];
  $t = el_google_mode($conn) === 'oauth' ? el_google_fetch_oauth_token($s, $conn) : el_google_fetch_sa_token($conn['sa']);
  if (!empty($t['error'])) return $t;
  $s->setKV(EL_GOOGLE_TOKEN, ['token' => $t['token'], 'exp' => $t['exp'], 'email' => $who]);
  return ['token' => $t['token']];
}

/* ---------- «Iniciar sesión con Google» (OAuth) ---------- */
function el_google_set_app(Store $s, array $b, string $who): array {
  if (!empty($b['clear'])) { $s->delKV(EL_GOOGLE_APP); return ['ok' => true, 'app' => ['configured' => false]]; }
  $prev = $s->getKV(EL_GOOGLE_APP) ?: [];
  $clientId = trim((string) ($b['clientId'] ?? ''));
  $secret = trim((string) ($b['clientSecret'] ?? ''));
  if ($secret === '' && ($prev['clientId'] ?? '') === $clientId) $secret = (string) ($prev['clientSecret'] ?? '');
  if (!preg_match('/^[\w-]{6,120}\.apps\.googleusercontent\.com$/', $clientId)) return ['error' => 'El ID de cliente debe terminar en .apps.googleusercontent.com.'];
  if (!preg_match('/^[\w-]{10,100}$/', $secret)) return ['error' => 'Pega el secreto del cliente (empieza normalmente por GOCSPX-).'];
  $app = ['clientId' => $clientId, 'clientSecret' => $secret, 'at' => el_now(), 'by' => $who];
  $s->setKV(EL_GOOGLE_APP, $app);
  return ['ok' => true, 'app' => el_google_public_app($app)];
}
function el_google_oauth_start(Store $s, string $redirectUri, string $who): array {
  $app = $s->getKV(EL_GOOGLE_APP);
  if (!is_array($app) || empty($app['clientId'])) return ['error' => 'Primero guarda el ID de cliente y el secreto de la app de Google.'];
  $state = el_random_token(24);
  $s->setKV(EL_GOOGLE_STATE, ['state' => $state, 'exp' => el_now() + 15 * 60000, 'who' => $who, 'redirectUri' => $redirectUri]);
  $q = http_build_query(['client_id' => $app['clientId'], 'redirect_uri' => $redirectUri, 'response_type' => 'code', 'scope' => 'openid email ' . EL_GOOGLE_API_SCOPES, 'access_type' => 'offline', 'prompt' => 'consent select_account', 'include_granted_scopes' => 'true', 'state' => $state], '', '&', PHP_QUERY_RFC3986);
  return ['ok' => true, 'url' => EL_GOOGLE_AUTH_URL . '?' . $q];
}
function el_google_oauth_callback(Store $s, array $p): array {
  $st = $s->getKV(EL_GOOGLE_STATE);
  $state = (string) ($p['state'] ?? '');
  if (!empty($p['error'])) { if (is_array($st) && hash_equals((string) ($st['state'] ?? ''), $state)) $s->delKV(EL_GOOGLE_STATE); return ['error' => $p['error'] === 'access_denied' ? 'Cancelaste el acceso en Google.' : 'Google devolvió: ' . mb_substr((string) $p['error'], 0, 80)]; }
  if (!is_array($st) || $state === '' || !hash_equals((string) ($st['state'] ?? ''), $state) || ($st['exp'] ?? 0) < el_now()) return ['error' => 'La solicitud caducó o no es válida. Vuelve a pulsar «Iniciar sesión con Google».'];
  $s->delKV(EL_GOOGLE_STATE);
  $app = $s->getKV(EL_GOOGLE_APP);
  if (!is_array($app) || empty($app['clientId'])) return ['error' => 'Faltan las credenciales de la app de Google.'];
  $r = el_google_post_token(['grant_type' => 'authorization_code', 'code' => (string) ($p['code'] ?? ''), 'client_id' => $app['clientId'], 'client_secret' => $app['clientSecret'], 'redirect_uri' => $st['redirectUri']]);
  if (!$r['ok']) return ['error' => 'Google no aceptó el inicio de sesión: ' . ($r['data']['error_description'] ?? $r['data']['error'] ?? 'error') . '.'];
  if (empty($r['data']['refresh_token'])) return ['error' => 'Google no entregó acceso permanente. Quita el acceso de la app en myaccount.google.com/permissions y vuelve a intentarlo.'];
  $scope = (string) ($r['data']['scope'] ?? '');
  $email = '';
  $parts = explode('.', (string) ($r['data']['id_token'] ?? ''));
  if (count($parts) >= 2) { $pl = json_decode(base64_decode(strtr($parts[1], '-_', '+/')), true); $email = mb_substr((string) ($pl['email'] ?? ''), 0, 160); }
  $prev = $s->getKV(EL_GOOGLE_KEY) ?: [];
  $conn = ['oauth' => ['refresh_token' => $r['data']['refresh_token'], 'email' => $email, 'scope' => $scope], 'propertyId' => $prev['propertyId'] ?? '', 'propertyName' => $prev['propertyName'] ?? '', 'account' => $prev['account'] ?? '', 'scSite' => $prev['scSite'] ?? '', 'connectedAt' => el_now(), 'by' => $st['who'] ?? ''];
  $s->setKV(EL_GOOGLE_KEY, $conn);
  $s->setKV(EL_GOOGLE_TOKEN, ['token' => $r['data']['access_token'], 'exp' => el_now() + ((int) ($r['data']['expires_in'] ?? 3600)) * 1000, 'email' => 'oauth:' . $email . ':' . $conn['connectedAt']]);
  $missing = [];
  foreach (['analytics' => 'Google Analytics', 'webmasters' => 'Search Console', 'tagmanager' => 'Tag Manager'] as $k => $l) if (!str_contains($scope, $k)) $missing[] = $l;
  return ['ok' => true, 'email' => $email, 'who' => $st['who'] ?? '', 'missing' => $missing];
}
function el_google_callback_page(array $r): string {
  $q = !empty($r['ok']) ? 'google=ok' . (!empty($r['missing']) ? '&faltan=' . rawurlencode(implode(', ', $r['missing'])) : '') : 'google=error&msg=' . rawurlencode($r['error'] ?? 'Error');
  $to = '/admin/#/analitica/conexion?' . $q;
  return '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Conectando con Google…</title><p style="font:15px system-ui;padding:24px">Volviendo al panel… <a href="' . el_esc($to) . '">Continuar</a></p><script>location.replace(' . json_encode($to, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) . ')</script>';
}

function el_google_error(int $status, $data, string $api): array {
  $e = is_array($data) && is_array($data['error'] ?? null) ? $data['error'] : [];
  $msg = mb_substr((string) ($e['message'] ?? (is_array($data) && is_string($data['error'] ?? null) ? $data['error'] : "Error $status")), 0, 400);
  $st = (string) ($e['status'] ?? '');
  $kind = explode('.', $api)[0];
  if (preg_match('/has not been used|is disabled|SERVICE_DISABLED/i', $msg . $st)) {
    $which = $kind === 'sc' ? 'Google Search Console API' : ($kind === 'gtm' ? 'Tag Manager API' : (in_array($api, ['ga.batch', 'ga.realtime'], true) ? 'Google Analytics Data API' : 'Google Analytics Admin API'));
    return ['error' => "Activa la «{$which}» en tu proyecto de Google Cloud (APIs y servicios → Biblioteca) y vuelve a intentarlo en unos minutos.", 'reason' => 'api-disabled', 'detail' => $msg];
  }
  if (preg_match('/insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i', $msg . $st . json_encode($e['details'] ?? ''))) return ['error' => 'No concediste ese permiso en la pantalla de Google. Pulsa «Iniciar sesión con Google» y marca todas las casillas.', 'reason' => 'scope', 'detail' => $msg];
  if ($status === 403 || $st === 'PERMISSION_DENIED') {
    $t = $kind === 'sc' ? 'Tu cuenta no tiene acceso a este sitio de Search Console (se necesita permiso «Completo» o «Propietario» para enviar sitemaps).' : ($kind === 'gtm' ? 'Tu cuenta no tiene acceso a esa cuenta de Tag Manager.' : 'Tu cuenta no tiene acceso a esta propiedad de Analytics (se necesita rol «Editor» para marcar eventos clave).');
    return ['error' => $t, 'reason' => 'permission', 'detail' => $msg];
  }
  if ($status === 429 || $st === 'RESOURCE_EXHAUSTED') return ['error' => 'Google limitó temporalmente las consultas (cuota). Espera unos minutos.', 'reason' => 'quota', 'detail' => $msg];
  if ($status === 409 || $st === 'ALREADY_EXISTS') return ['error' => 'Ya existe.', 'reason' => 'exists', 'detail' => $msg];
  return ['error' => 'Google respondió: ' . $msg, 'reason' => 'google', 'detail' => $msg];
}

/* Lista blanca: [método, necesita propiedad, necesita sitio] y URL/cuerpo según la consulta */
function el_google_query(Store $s, string $api, $body): array {
  $defs = ['ga.accounts' => ['GET', false, false], 'ga.streams' => ['GET', true, false], 'ga.keyEvents' => ['GET', true, false], 'ga.keyEvent.create' => ['POST', true, false], 'ga.batch' => ['POST', true, false], 'ga.realtime' => ['POST', true, false], 'sc.sites' => ['GET', false, false], 'sc.query' => ['POST', false, true], 'sc.sitemaps' => ['GET', false, true], 'sc.sitemap.submit' => ['PUT', false, true], 'sc.inspect' => ['POST', false, true], 'gtm.accounts' => ['GET', false, false], 'gtm.containers' => ['GET', false, false]];
  if (!isset($defs[$api])) return ['error' => 'Consulta no permitida.', 'status' => 400];
  [$method, $needProp, $needSite] = $defs[$api];
  $conn = $s->getKV(EL_GOOGLE_KEY);
  $mode = el_google_mode($conn);
  if (!$mode) return ['error' => 'Google no está conectado. Conéctalo en Analítica → Conexión.', 'status' => 409, 'reason' => 'not-connected'];
  $pid = (string) ($conn['propertyId'] ?? '');
  $site = (string) ($conn['scSite'] ?? '');
  if ($needProp && !el_google_valid_property($pid)) return ['error' => 'Elige una propiedad de Google Analytics en Analítica → Conexión.', 'status' => 409, 'reason' => 'no-property'];
  if ($needSite && !el_google_valid_site($site)) return ['error' => 'Elige un sitio de Search Console en Analítica → Conexión.', 'status' => 409, 'reason' => 'no-site'];
  $scopeOf = ['ga' => 'analytics', 'sc' => 'webmasters', 'gtm' => 'tagmanager'];
  if ($mode === 'oauth' && !empty($conn['oauth']['scope']) && !str_contains($conn['oauth']['scope'], $scopeOf[explode('.', $api)[0]])) return ['error' => 'No concediste ese permiso en la pantalla de Google. Pulsa «Iniciar sesión con Google» y marca todas las casillas.', 'status' => 409, 'reason' => 'scope'];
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
    case 'gtm.accounts': $url = EL_GTM . '/accounts'; break;
    case 'gtm.containers':
      if (!preg_match('/^\d{1,20}$/', (string) ($b['accountId'] ?? ''))) return ['error' => 'Cuenta de Tag Manager no válida.', 'status' => 400];
      $url = EL_GTM . '/accounts/' . $b['accountId'] . '/containers'; break;
  }
  $call = function (bool $force) use ($s, $conn, $method, $url, $payload) {
    $t = el_google_token($s, $conn, $force);
    if (!empty($t['error'])) return ['tokenError' => $t];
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
  if (!empty($r['tokenError'])) return ['error' => $r['tokenError']['error'], 'status' => 424, 'reason' => $r['tokenError']['reason'] ?? 'token'];
  if ($r['code'] === 401) { $r = $call(true); if (!empty($r['tokenError'])) return ['error' => $r['tokenError']['error'], 'status' => 424, 'reason' => $r['tokenError']['reason'] ?? 'token']; }
  if ($r['code'] === 0) return ['error' => 'Sin conexión con Google: ' . $r['err'], 'status' => 424, 'reason' => 'network'];
  if ($r['code'] >= 400) return el_google_error($r['code'], $r['data'], $api) + ['status' => $r['code'] === 429 ? 429 : 424];
  return ['ok' => true, 'data' => $r['data'] ?: new stdClass()];
}

/* Conectar con cuenta de servicio y/o guardar la propiedad y el sitio elegidos */
function el_google_connect(Store $s, array $b, string $who): array {
  $prev = $s->getKV(EL_GOOGLE_KEY);
  $next = is_array($prev) ? $prev : null;
  if (!empty($b['key'])) {
    $p = el_google_parse_key($b['key']);
    if (!empty($p['error'])) return $p;
    $t = el_google_fetch_sa_token($p['sa']);
    if (!empty($t['error'])) return $t;
    $next = ['sa' => $p['sa'], 'propertyId' => $prev['propertyId'] ?? '', 'propertyName' => $prev['propertyName'] ?? '', 'account' => $prev['account'] ?? '', 'scSite' => $prev['scSite'] ?? '', 'connectedAt' => el_now(), 'by' => $who];
    $s->setKV(EL_GOOGLE_TOKEN, ['token' => $t['token'], 'exp' => $t['exp'], 'email' => $p['sa']['client_email']]);
  }
  if (!el_google_mode($next)) return ['error' => 'Primero inicia sesión con Google (o sube la clave de una cuenta de servicio).'];
  if (array_key_exists('propertyId', $b)) {
    $pid = trim(preg_replace('#^properties/#', '', (string) ($b['propertyId'] ?? '')));
    if ($pid !== '' && !el_google_valid_property($pid)) return ['error' => 'El número de propiedad debe tener solo dígitos (por ejemplo 412345678).'];
    $next['propertyId'] = $pid;
    $next['propertyName'] = mb_substr((string) ($b['propertyName'] ?? ''), 0, 120);
    $next['account'] = mb_substr((string) ($b['account'] ?? ''), 0, 120);
  }
  if (array_key_exists('scSite', $b)) {
    if ($b['scSite'] && !el_google_valid_site($b['scSite'])) return ['error' => 'El sitio de Search Console debe ser una URL con / final (https://tudominio.com/) o sc-domain:tudominio.com.'];
    $next['scSite'] = (string) ($b['scSite'] ?? '');
  }
  $next['by'] = $who;
  $s->setKV(EL_GOOGLE_KEY, $next);
  return ['ok' => true, 'connection' => el_google_public($next)];
}
function el_google_disconnect(Store $s): array {
  $c = $s->getKV(EL_GOOGLE_KEY);
  if (el_google_mode($c) === 'oauth') el_google_http('POST', 'https://oauth2.googleapis.com/revoke?token=' . rawurlencode($c['oauth']['refresh_token']), ['Content-Type: application/x-www-form-urlencoded'], '');
  $s->delKV(EL_GOOGLE_KEY); $s->delKV(EL_GOOGLE_TOKEN);
  return ['ok' => true, 'connection' => ['connected' => false]];
}
