<?php
/* Elemente — configuración del servidor PHP (Hostinger u otro hosting con PHP 8.1+).
   · Los datos (base SQLite, medios, páginas publicadas y config.php) viven FUERA de la carpeta pública:
     por defecto en «elemente-data», junto a public_html (/home/uXXXX/domains/tu-dominio/elemente-data).
     Así un nuevo despliegue desde GitHub nunca los borra.
   · Las claves opcionales (correo con Resend, IA de Cloudflare) se guardan en elemente-data/config.php
     o desde el CMS → Servidor. Nunca en el repositorio. */

const EL_ROOT = __DIR__ . '/../..';

function el_data_dir(): string {
  static $dir = null;
  if ($dir !== null) return $dir;
  $candidates = [];
  $env = getenv('ELEMENTE_DATA');
  if ($env) $candidates[] = $env;
  $root = realpath(EL_ROOT) ?: EL_ROOT;
  $candidates[] = dirname($root) . '/elemente-data';
  $candidates[] = $root . '/storage';
  foreach ($candidates as $c) {
    if (is_dir($c) && is_writable($c)) { $dir = rtrim($c, '/'); return $dir; }
    $parent = dirname($c);
    if (!is_dir($c) && is_dir($parent) && is_writable($parent) && @mkdir($c, 0750, true)) {
      @file_put_contents($c . '/.htaccess', "Require all denied\nDeny from all\n");
      $dir = rtrim($c, '/');
      return $dir;
    }
  }
  throw new RuntimeException('No hay una carpeta con permisos de escritura para los datos del sitio (elemente-data).');
}

function el_path(string $rel): string {
  $p = el_data_dir() . '/' . ltrim($rel, '/');
  $d = dirname($p);
  if (!is_dir($d)) @mkdir($d, 0750, true);
  return $p;
}

/* Valores: elemente-data/config.php (return [...]) + elemente-data/settings.json (CMS → Servidor) + variables de entorno */
function el_config(string $key, $default = null) {
  static $cfg = null;
  if ($cfg === null) {
    $cfg = [];
    try {
      $f = el_data_dir() . '/config.php';
      if (is_file($f)) { $x = include $f; if (is_array($x)) $cfg = $x; }
      $j = el_data_dir() . '/settings.json';
      if (is_file($j)) { $x = json_decode((string) file_get_contents($j), true); if (is_array($x)) $cfg = array_merge($x, $cfg); }
    } catch (Throwable $e) { /* sin configuración */ }
  }
  if (array_key_exists($key, $cfg) && $cfg[$key] !== '' && $cfg[$key] !== null) return $cfg[$key];
  $env = getenv($key);
  return ($env !== false && $env !== '') ? $env : $default;
}

/* Guarda ajustes editables desde el CMS (no sobrescribe lo definido en config.php) */
function el_settings_save(array $patch): void {
  $j = el_path('settings.json');
  $cur = is_file($j) ? (json_decode((string) file_get_contents($j), true) ?: []) : [];
  foreach ($patch as $k => $v) { if ($v === null) unset($cur[$k]); else $cur[$k] = $v; }
  file_put_contents($j, json_encode($cur, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
  @chmod($j, 0640);
}
function el_config_locked(string $key): bool {
  $f = el_data_dir() . '/config.php';
  if (!is_file($f)) return false;
  $x = include $f;
  return is_array($x) && isset($x[$key]) && $x[$key] !== '';
}

function el_now(): int { return (int) floor(microtime(true) * 1000); }

/* Origen público del sitio: SITE_URL o el dominio de la petición */
function el_origin(): string {
  $u = (string) el_config('SITE_URL', '');
  if ($u) return rtrim($u, '/');
  return el_request_origin();
}
function el_request_origin(): string {
  $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') || (($_SERVER['SERVER_PORT'] ?? '') == 443);
  $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
  if (!preg_match('/^[A-Za-z0-9.\-]+(:\d+)?$/', $host)) $host = 'localhost';
  return ($https ? 'https' : 'http') . '://' . $host;
}

function el_mail_enabled(): bool {
  if (el_config('RESEND_API_KEY')) return true;
  return el_config('MAIL_DRIVER', 'mail') === 'mail' && function_exists('mail');
}

/* Ejecuta una tarea después de enviar la respuesta (LiteSpeed / PHP-FPM); si no se puede, al final */
function el_after_response(callable $fn): void {
  static $queue = null;
  if ($queue === null) {
    $queue = [];
    register_shutdown_function(function () use (&$queue) {
      if (!$queue) return;
      if (function_exists('litespeed_finish_request')) @litespeed_finish_request();
      elseif (function_exists('fastcgi_finish_request')) @fastcgi_finish_request();
      @ignore_user_abort(true);
      @set_time_limit(120);
      foreach ($queue as $f) { try { $f(); } catch (Throwable $e) { error_log('Elemente tarea: ' . $e->getMessage()); } }
    });
  }
  $queue[] = $fn;
}

/* Versión del contenido por defecto (src/content.json) y del renderer (public/admin/render.js) */
function el_default_rev(): int {
  static $rev = null;
  if ($rev !== null) return $rev;
  $f = EL_ROOT . '/src/content.json';
  $rev = 0;
  if (is_file($f)) { $j = json_decode((string) file_get_contents($f), true); $rev = (int) ($j['meta']['rev'] ?? 0); }
  return $rev;
}
function el_code_version(): string {
  static $v = null;
  if ($v !== null) return $v;
  $v = '';
  $f = EL_ROOT . '/public/admin/render.js';
  if (is_file($f) && preg_match("/export const VERSION = '([^']+)'/", (string) file_get_contents($f), $m)) $v = $m[1];
  return $v . '+' . el_default_rev();
}
