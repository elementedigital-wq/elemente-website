<?php
/* Elemente — funciones del panel exclusivas del servidor PHP:
   · /api/admin/build/*      publicación estática (el CMS envía las páginas generadas)
   · /api/admin/migration/*  importación de datos desde Cloudflare
   · /api/admin/server       estado del servidor y claves opcionales (correo, IA) */

/* ---------- publicación estática ---------- */
function el_build_dir(string $id): string { return el_data_dir() . '/site/builds/' . $id; }
function el_rrmdir(string $dir): void {
  if (!is_dir($dir)) return;
  $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
  foreach ($it as $f) $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
  @rmdir($dir);
}
function el_build_api(Store $s, string $p, string $m, callable $can, string $who): void {
  if (!$can('publish')) el_fail('No tienes permiso para publicar.', 403);
  @set_time_limit(120);
  if ($p === '/build/status' && $m === 'GET') el_send_json(['ok' => true, 'build' => el_build_current(), 'codeVersion' => el_code_version()]);
  if ($p === '/build/start' && $m === 'POST') {
    $id = gmdate('YmdHis') . '-' . bin2hex(random_bytes(4));
    $dir = el_build_dir($id . '.tmp');
    if (!@mkdir($dir, 0750, true)) el_fail('No se pudo crear la carpeta de publicación en el servidor.', 500);
    /* limpia compilaciones a medias de más de una hora */
    foreach (glob(el_data_dir() . '/site/builds/*.tmp') ?: [] as $old) if (filemtime($old) < time() - 3600 && $old !== $dir) el_rrmdir($old);
    el_send_json(['ok' => true, 'id' => $id]);
  }
  $b = el_body();
  $id = (string) ($b['id'] ?? '');
  if (!preg_match('/^\d{14}-[a-f0-9]{8}$/', $id)) el_fail('Publicación no válida.');
  $tmp = el_build_dir($id . '.tmp');
  if ($p === '/build/pages' && $m === 'POST') {
    if (!is_dir($tmp)) el_fail('La publicación caducó. Vuelve a intentarlo.', 409);
    $n = 0;
    foreach ((array) ($b['pages'] ?? []) as $pg) {
      $path = (string) ($pg['path'] ?? '');
      $html = (string) ($pg['html'] ?? '');
      if (!el_safe_page($path) || strlen($html) > 4 * 1024 * 1024) el_fail("Página no válida: $path");
      $f = $tmp . '/' . $path;
      if (!is_dir(dirname($f))) @mkdir(dirname($f), 0750, true);
      if (file_put_contents($f, $html) === false) el_fail('No se pudo guardar la página en el servidor (¿disco lleno?).', 500);
      $n++;
    }
    el_send_json(['ok' => true, 'saved' => $n]);
  }
  if ($p === '/build/commit' && $m === 'POST') {
    if (!is_dir($tmp)) el_fail('La publicación caducó. Vuelve a intentarlo.', 409);
    $count = 0;
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($tmp, FilesystemIterator::SKIP_DOTS)) as $f) if ($f->isFile()) $count++;
    if ($count < (int) ($b['count'] ?? 1)) el_fail("Faltan páginas por subir ($count de " . (int) $b['count'] . '). Vuelve a intentarlo.', 409);
    if (!is_file($tmp . '/index.html') || !is_file($tmp . '/404.html')) el_fail('La publicación está incompleta (falta la portada o la página 404).', 409);
    $dir = el_build_dir($id);
    if (!@rename($tmp, $dir)) el_fail('No se pudo activar la publicación.', 500);
    $prev = el_build_current();
    $info = ['id' => $id, 'at' => el_now(), 'by' => $who, 'count' => $count, 'version' => (int) ($b['version'] ?? 0), 'codeVersion' => el_code_version(), 'siteUrl' => (string) ($b['siteUrl'] ?? el_origin())];
    $cur = el_data_dir() . '/site/current.json';
    file_put_contents($cur . '.new', el_json($info), LOCK_EX);
    rename($cur . '.new', $cur);
    /* se conservan la publicación actual y la anterior */
    foreach (glob(el_data_dir() . '/site/builds/*') ?: [] as $d) {
      $name = basename($d);
      if (str_ends_with($name, '.tmp') || $name === $id || ($prev && $name === $prev['id'])) continue;
      el_rrmdir($d);
    }
    $s->log($who, 'sitio generado', "$count archivos");
    el_send_json(['ok' => true, 'build' => $info]);
  }
  el_fail('Ruta no encontrada.', 404);
}

/* ---------- migración desde Cloudflare ---------- */
function el_migration_api(Store $s, string $p, string $m, string $who, array $session): void {
  @set_time_limit(300);
  if ($p === '/migration/status' && $m === 'GET') {
    $missing = 0;
    foreach ($s->q('SELECT id FROM media') as $r) if (!is_file(Store::mediaFile($r['id']))) $missing++;
    el_send_json(['ok' => true, 'imported' => $s->getKV('migration:imported'), 'mediaMissing' => $missing]);
  }
  /* El archivo llega por partes de 2 MB (evita el límite post_max_size del hosting) */
  if ($p === '/migration/chunk' && $m === 'POST') {
    $id = (string) el_qs('id'); $i = (int) el_qs('i');
    if (!preg_match('/^[a-z0-9]{8,40}$/', $id)) el_fail('Subida no válida.');
    $f = el_path("tmp/import-$id.json");
    if ($i === 0) { foreach (glob(el_data_dir() . '/tmp/import-*.json') ?: [] as $old) if (filemtime($old) < time() - 3600) @unlink($old); @unlink($f); }
    if (file_put_contents($f, el_raw_body(), FILE_APPEND | LOCK_EX) === false) el_fail('No se pudo guardar el archivo en el servidor (¿disco lleno?).', 500);
    if (filesize($f) > 300 * 1024 * 1024) { @unlink($f); el_fail('El archivo es demasiado grande.'); }
    el_send_json(['ok' => true, 'size' => filesize($f)]);
  }
  if ($p === '/migration/import' && $m === 'POST') {
    $up = (string) el_qs('upload');
    if ($up !== '') {
      if (!preg_match('/^[a-z0-9]{8,40}$/', $up) || !is_file(el_path("tmp/import-$up.json"))) el_fail('No se encontró el archivo subido. Vuelve a intentarlo.');
      $raw = (string) file_get_contents(el_path("tmp/import-$up.json"));
      @unlink(el_path("tmp/import-$up.json"));
    } else $raw = el_raw_body();
    @ini_set('memory_limit', '512M');
    $x = json_decode($raw);
    unset($raw);
    if (!is_object($x) || ($x->format ?? '') !== 'elemente-migration') el_fail('El archivo no es una exportación de Elemente (elemente-migracion.json).');
    $origin = rtrim((string) ($x->origin ?? ''), '/');
    $kv = []; foreach ((array) ($x->kv ?? []) as $r) $kv[$r->k] = $r;
    $pub = isset($kv['content:published']) ? json_decode($kv['content:published']->v) : null;
    $dra = isset($kv['content:draft']) ? json_decode($kv['content:draft']->v) : null;
    if (!is_object($pub) || !isset($pub->content->settings)) el_fail('La exportación no contiene el contenido del sitio.');
    $rows = fn($name) => array_map(fn($o) => (array) $o, (array) ($x->$name ?? []));
    $db = $s->db;
    $db->beginTransaction();
    try {
      foreach (['revisions', 'users', 'sessions', 'attempts', 'resets', 'media', 'comments', 'messages', 'views', 'traffic', 'spamstats', 'audit', 'news', 'news_sources', 'quotes', 'digests', 'kv', 'content'] as $t) $db->exec("DELETE FROM $t");
      $ins = function (string $table, array $list, array $cols) use ($s) {
        foreach ($list as $r) {
          $use = array_values(array_filter($cols, fn($c) => array_key_exists($c, $r) && $r[$c] !== null));
          if (!$use) continue;
          $vals = array_map(fn($c) => is_bool($r[$c]) ? (int) $r[$c] : (is_array($r[$c]) || is_object($r[$c]) ? el_json($r[$c]) : $r[$c]), $use);
          $s->exec("INSERT OR REPLACE INTO $table (" . implode(',', $use) . ') VALUES (' . implode(',', array_fill(0, count($use), '?')) . ')', ...$vals);
        }
        return count($list);
      };
      $put = function (string $k, object $rec) use ($s) { $s->exec('INSERT INTO content (k,content,version,updated,author) VALUES (?,?,?,?,?)', $k, el_json($rec->content), (int) ($rec->version ?? 1), el_now(), (string) ($rec->by ?? 'migración')); }; /* «ahora»: obliga a regenerar el sitio */
      $put('published', $pub);
      $put('draft', is_object($dra) && isset($dra->content->settings) ? $dra : $pub);
      foreach ($kv as $k => $r) if (!str_starts_with($k, 'content:')) $s->exec('INSERT INTO kv (k,v,updated) VALUES (?,?,?)', $k, (string) $r->v, (int) ($r->updated ?? el_now()));
      $n = [];
      $n['revisions'] = $ins('revisions', $rows('revisions'), ['id', 'created', 'author', 'note', 'version', 'content']);
      $n['users'] = $ins('users', $rows('users'), ['id', 'email', 'name', 'role', 'hash', 'salt', 'iter', 'created', 'last_login', 'must_change', 'recovery', 'active']);
      $n['media'] = $ins('media', $rows('media'), ['id', 'name', 'type', 'size', 'width', 'height', 'alt', 'created', 'chunks', 'author']);
      $n['comments'] = $ins('comments', $rows('comments'), ['id', 'slug', 'name', 'email', 'body', 'status', 'created', 'ip', 'parent', 'admin']);
      $n['messages'] = $ins('messages', $rows('messages'), ['id', 'created', 'name', 'email', 'company', 'phone', 'service', 'body', 'status', 'ip']);
      $n['views'] = $ins('views', $rows('views'), ['day', 'path', 'count']);
      $n['traffic'] = $ins('traffic', $rows('traffic'), ['day', 'dim', 'k', 'count']);
      $n['spamstats'] = $ins('spamstats', $rows('spamstats'), ['day', 'form', 'action', 'reason', 'count']);
      $n['audit'] = $ins('audit', $rows('audit'), ['id', 'ts', 'user', 'action', 'detail']);
      $n['news'] = $ins('news', $rows('news'), ['id', 'url', 'title', 'summary', 'image', 'published', 'fetched', 'source', 'source_name', 'network', 'lang', 'categories', 'type', 'level', 'free', 'score', 'clicks', 'status', 'checked', 'http', 'manual', 'tnorm', 'search', 'embed', 'discuss', 'comments', 'tags']);
      $n['news_sources'] = $ins('news_sources', $rows('news_sources'), ['id', 'ok', 'fetched', 'found', 'added', 'error', 'total', 'clicks', 'boost', 'fails', 'orig', 'resolved']);
      $n['quotes'] = $ins('quotes', $rows('quotes'), ['id', 'number', 'created', 'name', 'email', 'phone', 'company', 'message', 'answers', 'result', 'status', 'final_total', 'admin_note', 'email_status', 'email_error', 'sent_at', 'ip']);
      $n['digests'] = $ins('digests', $rows('digests'), ['id', 'ts', 'recipients', 'status', 'error', 'count', 'subject', 'html']);
      if (!$s->one('SELECT id FROM users LIMIT 1')) throw new RuntimeException('La exportación no contiene usuarios.');
      if (!$s->getKV('roles')) $s->setKV('roles', el_default_roles());
      $s->setKV('migration:imported', ['ts' => el_now(), 'by' => $who, 'origin' => $origin, 'counts' => $n, 'exported' => $x->exported ?? null]);
      $s->setKV('migration:origin', $origin);
      $db->commit();
    } catch (Throwable $e) {
      $db->rollBack();
      el_fail('No se pudo importar: ' . $e->getMessage(), 500);
    }
    $s->log($who, 'migración importada', $origin);
    /* las sesiones se reinician: se vuelve a entrar con el correo y la contraseña de Cloudflare */
    /* la sesión actual se conserva si el mismo correo existe en los datos importados (para descargar los medios a continuación) */
    $relogin = true;
    $token = el_cookie(EL_COOKIE);
    $u = $token ? $s->one('SELECT id FROM users WHERE email=? AND active=1', (string) ($session['user']['email'] ?? '')) : null;
    if ($u) {
      $s->exec('INSERT OR REPLACE INTO sessions (token_hash,user_id,created,expires,ip,ua,last_seen) VALUES (?,?,?,?,?,?,?)', el_sha256($token), $u['id'], el_now(), el_now() + 12 * 3600000, el_ip(), mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200), el_now());
      $relogin = false;
    } else el_set_session_cookie('', 0);
    el_send_json(['ok' => true, 'counts' => $n, 'origin' => $origin, 'relogin' => $relogin]);
  }
  /* Descarga por lotes los archivos de la biblioteca de medios desde el sitio anterior */
  if ($p === '/migration/media' && $m === 'POST') {
    $origin = rtrim((string) ($s->getKV('migration:origin') ?: ''), '/');
    if (!preg_match('#^https?://[^/]+$#', $origin)) el_fail('No hay un sitio de origen para descargar los medios.');
    $deadline = microtime(true) + 20;
    $done = 0; $failed = [];
    foreach ($s->q('SELECT id,size FROM media ORDER BY created') as $r) {
      $f = Store::mediaFile($r['id']);
      if (is_file($f) && filesize($f) === (int) $r['size']) continue;
      if (microtime(true) > $deadline) break;
      $ch = curl_init($origin . '/media/' . rawurlencode($r['id']));
      $fp = fopen($f . '.part', 'wb');
      curl_setopt_array($ch, [CURLOPT_FILE => $fp, CURLOPT_FOLLOWLOCATION => true, CURLOPT_TIMEOUT => 60, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; ElementeMigracion/1.0)']);
      curl_exec($ch);
      $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
      curl_close($ch); fclose($fp);
      if ($code === 200 && filesize($f . '.part') > 0) { rename($f . '.part', $f); $done++; }
      else { @unlink($f . '.part'); $failed[] = $r['id'] . " (HTTP $code)"; }
    }
    $missing = 0;
    foreach ($s->q('SELECT id FROM media') as $r) if (!is_file(Store::mediaFile($r['id']))) $missing++;
    el_send_json(['ok' => true, 'downloaded' => $done, 'failed' => $failed, 'remaining' => $missing - count($failed), 'missing' => $missing]);
  }
  el_fail('Ruta no encontrada.', 404);
}

/* ---------- servidor: estado y claves ---------- */
const EL_SERVER_KEYS = ['SITE_URL' => false, 'MAIL_FROM' => false, 'MAIL_DRIVER' => false, 'RESEND_API_KEY' => true, 'CF_ACCOUNT_ID' => false, 'CF_API_TOKEN' => true, 'ADMIN_RESET_KEY' => true];
function el_server_api(Store $s, string $p, string $m, string $who): void {
  if ($p === '/server' && $m === 'GET') {
    $vals = [];
    foreach (EL_SERVER_KEYS as $k => $secret) $vals[$k] = ['set' => (bool) el_config($k), 'value' => $secret ? '' : (string) el_config($k, ''), 'locked' => el_config_locked($k), 'secret' => $secret];
    $ini = fn($k) => (string) ini_get($k);
    $sqlite = $s->one('SELECT sqlite_version() AS v')['v'] ?? '';
    $dir = el_data_dir();
    $bytes = 0;
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS)) as $f) if ($f->isFile()) $bytes += $f->getSize();
    el_send_json(['ok' => true, 'values' => $vals, 'status' => [
      'php' => PHP_VERSION, 'sqlite' => $sqlite, 'dataDir' => $dir, 'dataOutsideWeb' => !str_starts_with(realpath($dir) ?: $dir, realpath(EL_ROOT) ?: EL_ROOT), 'dataBytes' => $bytes,
      'diskFree' => @disk_free_space($dir) ?: null, 'curl' => function_exists('curl_init'), 'intl' => class_exists('Normalizer'), 'mail' => function_exists('mail'),
      'mailMethod' => el_config('RESEND_API_KEY') ? 'resend' : (el_mail_enabled() ? 'mail' : 'off'), 'mailFrom' => el_mail_from(),
      'upload' => $ini('upload_max_filesize'), 'post' => $ini('post_max_size'), 'memory' => $ini('memory_limit'), 'maxTime' => $ini('max_execution_time'),
      'origin' => el_origin(), 'requestOrigin' => el_request_origin(), 'https' => str_starts_with(el_request_origin(), 'https://'),
      'cron' => $s->getKV('cron:lastRun'), 'cronCommand' => 'php ' . (realpath(EL_ROOT) ?: EL_ROOT) . '/php/cron.php', 'build' => el_build_current(), 'codeVersion' => el_code_version(),
      'ai' => (bool) (el_config('CF_ACCOUNT_ID') && el_config('CF_API_TOKEN')), 'migration' => $s->getKV('migration:imported'),
    ]]);
  }
  if ($p === '/server' && $m === 'PUT') {
    $b = el_body();
    $patch = [];
    foreach (EL_SERVER_KEYS as $k => $secret) {
      if (!array_key_exists($k, $b)) continue;
      $v = $b[$k];
      if ($v === null || $v === '') { if (!$secret || !empty($b['clear'][$k] ?? false) || $v === null) $patch[$k] = null; continue; }
      $v = trim((string) $v);
      if ($k === 'SITE_URL' && !preg_match('#^https?://[^/\s]+$#', rtrim($v, '/'))) el_fail('La URL del sitio debe ser como https://tu-dominio.com');
      if ($k === 'SITE_URL') $v = rtrim($v, '/');
      if ($k === 'MAIL_DRIVER' && !in_array($v, ['mail', 'off'], true)) el_fail('Método de correo no válido.');
      if ($k === 'ADMIN_RESET_KEY' && strlen($v) < 12) el_fail('La clave de emergencia debe tener al menos 12 caracteres.');
      $patch[$k] = mb_substr($v, 0, 400);
    }
    el_settings_save($patch);
    $s->log($who, 'ajustes del servidor', implode(', ', array_keys($patch)));
    el_send_json(['ok' => true]);
  }
  if ($p === '/server/test-mail' && $m === 'POST') {
    $to = (string) (el_body()['to'] ?? '');
    if (!el_is_email($to)) el_fail('Escribe un correo válido.');
    $r = el_send_mail_full(['to' => $to, 'subject' => 'Prueba de correo · Elemente CMS', 'text' => "Si lees esto, el envío de correos del sitio funciona.\n\n" . el_origin()]);
    el_send_json(['ok' => true, 'sent' => $r['ok'], 'status' => $r['status'], 'error' => $r['error']]);
  }
  if ($p === '/server/cron' && $m === 'POST') { el_run_cron($s, true); el_send_json(['ok' => true, 'cron' => $s->getKV('cron:lastRun')]); }
  el_fail('Ruta no encontrada.', 404);
}

/* ---------- tareas programadas ---------- */
/* Mailing: envía lotes pendientes (cron de Hostinger cada minuto o visitas, como máximo uno por minuto) */
function el_mail_cron(Store $s, int $seconds = 50): void {
  $lock = el_path('mail.lock');
  $fp = fopen($lock, 'c');
  if (!$fp || !flock($fp, LOCK_EX | LOCK_NB)) return;
  try {
    @set_time_limit($seconds + 30);
    $C = $s->publishedArray();
    $end = microtime(true) + $seconds;
    while ($s->mailSending() && microtime(true) < $end) {
      $r = $s->mailTick($C, el_origin());
      if (!empty($r['idle']) || (($r['item']['status'] ?? '') !== 'enviando')) break;
      usleep(600000);
    }
  } finally { flock($fp, LOCK_UN); fclose($fp); }
}
function el_run_cron(Store $s, bool $force = false): void {
  try { if ($s->mailSending()) el_mail_cron($s, PHP_SAPI === 'cli' ? 50 : 20); } catch (Throwable $e) { }
  $lock = el_path('cron.lock');
  $fp = fopen($lock, 'c');
  if (!$fp || !flock($fp, LOCK_EX | LOCK_NB)) return;
  try {
    $next = (int) ($s->getKV('cron:next') ?: 0);
    if (!$force && $next > el_now()) return;
    $s->setKV('cron:next', el_now() + 20 * 60000);
    @set_time_limit(110);
    $s->alarm();
    $s->exec('DELETE FROM sessions WHERE expires<?', el_now());
    $s->exec('DELETE FROM attempts WHERE first<?', el_now() - 2 * DAY_MS);
    $s->setKV('cron:lastRun', ['ts' => el_now(), 'via' => PHP_SAPI === 'cli' ? 'cron' : 'visita']);
  } finally { flock($fp, LOCK_UN); fclose($fp); }
}
