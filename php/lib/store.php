<?php
/* Elemente CMS — almacenamiento en SQLite (equivalente PHP de worker/store.js).
   Un archivo elemente-data/elemente.sqlite guarda contenido, revisiones, usuarios, sesiones, medios (metadatos;
   los archivos van a elemente-data/media), comentarios, mensajes, estadísticas, cotizaciones, noticias y auditoría.
   El contenido se guarda como JSON tal cual lo envía el CMS (sin decodificar ni recodificar) para no alterar
   objetos vacíos ni el orden de las claves. */

const SEED_ADMIN = ['email' => 'elemente.digital@gmail.com', 'name' => 'Elemente', 'salt' => '7h54qtqYi888/MEsz2wnYQ==', 'hash' => '66fHKJhMfv+sl11KGlEIe91lEOMH8ZxcQ/AsuTpxxm0='];
const PERMISSIONS = [
  'content' => 'Editar contenido (páginas, servicios, artículos, constructor)',
  'design' => 'Apariencia (colores, tipografía, botones, efectos, CSS)',
  'settings' => 'Ajustes del sitio (menús, contacto, SEO, pie de página)',
  'media' => 'Biblioteca de medios',
  'publish' => 'Publicar cambios en el sitio',
  'comments' => 'Moderar comentarios',
  'messages' => 'Ver mensajes del formulario',
  'backups' => 'Copias de seguridad y revisiones',
  'news' => 'Radar de noticias (fuentes, moderación y resumen diario)',
  'quotes' => 'Cotizador (precios, cotizaciones recibidas y envío al cliente)',
  'mailing' => 'Mailing (plantillas de correo, contactos y campañas)',
];
const DAY_MS = 86400000;
const MAX_CONTENT = 2000000;

function el_default_roles(): array {
  return [
    'superadmin' => ['label' => 'Super administrador', 'perms' => array_keys(PERMISSIONS), 'locked' => true],
    'admin' => ['label' => 'Administrador', 'perms' => array_keys(PERMISSIONS)],
    'editor' => ['label' => 'Editor', 'perms' => ['content', 'media', 'comments', 'news']],
    'ventas' => ['label' => 'Ventas', 'perms' => ['quotes', 'messages']],
    'moderador' => ['label' => 'Moderador', 'perms' => ['comments', 'messages']],
  ];
}
/* Recorte como en JS: sin caracteres de control, sin espacios a los lados, máx. N caracteres */
function el_clean($s, int $max = 500): string {
  if ($s === null || is_array($s) || is_object($s)) $s = is_bool($s) ? '' : (is_scalar($s) ? $s : '');
  if (is_bool($s)) $s = $s ? 'true' : 'false';
  $s = preg_replace('/[\x{0000}-\x{0008}\x{000B}\x{000C}\x{000E}-\x{001F}]/u', '', (string) $s) ?? '';
  return mb_substr(trim($s), 0, $max);
}
function el_is_email($s): bool { return (bool) preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u', (string) $s); }
function el_json($v): string { return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE); }

class Store {
  public PDO $db;

  public function __construct(?string $file = null) {
    $file = $file ?: el_path('elemente.sqlite');
    $this->db = new PDO('sqlite:' . $file, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $this->db->exec('PRAGMA busy_timeout=8000');
    try { $this->db->exec('PRAGMA journal_mode=WAL'); } catch (Throwable $e) { /* algunos hostings no admiten WAL */ }
    $this->db->exec('PRAGMA synchronous=NORMAL');
    @chmod($file, 0640);
    $this->migrate();
  }

  /* ---------- infraestructura ---------- */
  private function bind(PDOStatement $st, array $b): void {
    foreach (array_values($b) as $i => $v) {
      $t = is_int($v) ? PDO::PARAM_INT : (is_bool($v) ? PDO::PARAM_INT : ($v === null ? PDO::PARAM_NULL : PDO::PARAM_STR));
      if (is_bool($v)) $v = $v ? 1 : 0;
      if (is_float($v)) $v = (string) $v;
      $st->bindValue($i + 1, $v, $t);
    }
  }
  public function exec(string $sql, ...$b): int { $st = $this->db->prepare($sql); $this->bind($st, $b); $st->execute(); return $st->rowCount(); }
  public function q(string $sql, ...$b): array {
    $st = $this->db->prepare($sql); $this->bind($st, $b); $st->execute();
    return array_map([$this, 'typed'], $st->fetchAll());
  }
  public function one(string $sql, ...$b): ?array { $r = $this->q($sql, ...$b); return $r[0] ?? null; }
  /* SQLite devuelve números como texto en algunas versiones de PDO: se convierten como en JS */
  private function typed(array $row): array {
    foreach ($row as $k => $v) {
      if (is_string($v) && $v !== '' && preg_match('/^-?\d{1,18}$/', $v) && in_array($k, self::INT_COLS, true)) $row[$k] = (int) $v;
      elseif (is_string($v) && in_array($k, self::NUM_COLS, true) && is_numeric($v)) $row[$k] = $v + 0;
    }
    return $row;
  }
  const INT_COLS = ['id', 'created', 'updated', 'version', 'size', 'width', 'height', 'chunks', 'count', 'n', 'c', 't', 'won', 'ts', 'views', 'total', 'expires', 'last_login', 'last_seen', 'must_change', 'active', 'iter', 'admin', 'published', 'fetched', 'free', 'score', 'clicks', 'checked', 'http', 'manual', 'comments', 'ok', 'found', 'added', 'boost', 'fails', 'sent_at', 'first', 'locked_until', 'idx', 'pending', 'last30', 'unsub', 'started', 'finished', 'sent', 'failed', 'opens', 'opened', 'campaign'];
  const NUM_COLS = ['final_total'];

  public function getKV(string $k) { $r = $this->one('SELECT v FROM kv WHERE k=?', $k); return $r ? json_decode($r['v'], true) : null; }
  public function setKV(string $k, $v): void { $this->exec('INSERT INTO kv (k,v,updated) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated=excluded.updated', $k, el_json($v), el_now()); }
  public function delKV(string $k): void { $this->exec('DELETE FROM kv WHERE k=?', $k); }

  public function migrate(): void {
    $this->db->exec(<<<SQL
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated INTEGER);
      CREATE TABLE IF NOT EXISTS content (k TEXT PRIMARY KEY, content TEXT NOT NULL, version INTEGER, updated INTEGER, author TEXT);
      CREATE TABLE IF NOT EXISTS revisions (id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER, author TEXT, note TEXT, version INTEGER, content TEXT);
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, role TEXT, hash TEXT, salt TEXT, iter INTEGER, created INTEGER, last_login INTEGER, must_change INTEGER DEFAULT 0, recovery TEXT, active INTEGER DEFAULT 1);
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created INTEGER, expires INTEGER, ip TEXT, ua TEXT, last_seen INTEGER);
      CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER, first INTEGER, locked_until INTEGER);
      CREATE TABLE IF NOT EXISTS resets (token_hash TEXT PRIMARY KEY, user_id TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, width INTEGER, height INTEGER, alt TEXT, created INTEGER, chunks INTEGER, author TEXT);
      CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, slug TEXT, name TEXT, email TEXT, body TEXT, status TEXT, created INTEGER, ip TEXT, parent TEXT, admin INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS comments_slug ON comments(slug, status);
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, created INTEGER, name TEXT, email TEXT, company TEXT, phone TEXT, service TEXT, body TEXT, status TEXT, ip TEXT);
      CREATE TABLE IF NOT EXISTS views (day TEXT, path TEXT, count INTEGER, PRIMARY KEY (day, path));
      CREATE TABLE IF NOT EXISTS traffic (day TEXT, dim TEXT, k TEXT, count INTEGER, PRIMARY KEY (day, dim, k));
      CREATE TABLE IF NOT EXISTS spamlog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, form TEXT, action TEXT, reasons TEXT, ip TEXT, email TEXT, sample TEXT);
      CREATE TABLE IF NOT EXISTS spamstats (day TEXT, form TEXT, action TEXT, reason TEXT, count INTEGER, PRIMARY KEY (day, form, action, reason));
      CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, user TEXT, action TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS news (id TEXT PRIMARY KEY, url TEXT, title TEXT, summary TEXT, image TEXT, published INTEGER, fetched INTEGER, source TEXT, source_name TEXT, network TEXT, lang TEXT, categories TEXT, type TEXT, level TEXT, free INTEGER DEFAULT 0, score INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, status TEXT DEFAULT 'visible', checked INTEGER DEFAULT 0, http INTEGER DEFAULT 0, manual INTEGER DEFAULT 0, tnorm TEXT, search TEXT, embed TEXT DEFAULT '', discuss TEXT DEFAULT '', comments INTEGER DEFAULT 0, tags TEXT DEFAULT '');
      CREATE INDEX IF NOT EXISTS news_pub ON news(status, published);
      CREATE TABLE IF NOT EXISTS news_sources (id TEXT PRIMARY KEY, ok INTEGER, fetched INTEGER, found INTEGER, added INTEGER, error TEXT, total INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, boost INTEGER DEFAULT 0, fails INTEGER DEFAULT 0, orig TEXT DEFAULT '', resolved TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT, created INTEGER, name TEXT, email TEXT, phone TEXT, company TEXT, message TEXT, answers TEXT, result TEXT, status TEXT DEFAULT 'nueva', final_total REAL, admin_note TEXT, email_status TEXT, email_error TEXT, sent_at INTEGER, ip TEXT);
      CREATE INDEX IF NOT EXISTS quotes_created ON quotes(created);
      CREATE TABLE IF NOT EXISTS digests (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, recipients TEXT, status TEXT, error TEXT, count INTEGER, subject TEXT, html TEXT);
      CREATE TABLE IF NOT EXISTS mail_contacts (email TEXT PRIMARY KEY, name TEXT DEFAULT '', sources TEXT DEFAULT ',', tags TEXT DEFAULT ',', created INTEGER, updated INTEGER, unsub INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS mail_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, subject TEXT, preheader TEXT, design TEXT, html TEXT, segment TEXT, from_name TEXT DEFAULT '', status TEXT DEFAULT 'borrador', created INTEGER, updated INTEGER, started INTEGER, finished INTEGER, total INTEGER DEFAULT 0, sent INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, opens INTEGER DEFAULT 0, author TEXT, origin TEXT DEFAULT '', last_error TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS mail_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign INTEGER, email TEXT, name TEXT, status TEXT DEFAULT 'pendiente', error TEXT DEFAULT '', ts INTEGER, opened INTEGER DEFAULT 0, UNIQUE (campaign, email));
      CREATE INDEX IF NOT EXISTS mail_queue_st ON mail_queue(campaign, status);
    SQL);
    if (!$this->one('SELECT id FROM users LIMIT 1')) {
      $this->exec('INSERT INTO users (id,email,name,role,hash,salt,iter,created,must_change,active) VALUES (?,?,?,?,?,?,?,?,1,1)', el_random_id(), SEED_ADMIN['email'], SEED_ADMIN['name'], 'superadmin', SEED_ADMIN['hash'], SEED_ADMIN['salt'], PBKDF2_ITER, el_now());
    }
    if (!$this->one("SELECT k FROM content WHERE k='published'")) {
      $def = (string) @file_get_contents(EL_ROOT . '/src/content.json');
      if ($def === '' || json_decode($def) === null) throw new RuntimeException('Falta src/content.json en el servidor.');
      $def = el_json(json_decode($def));
      $this->exec('INSERT INTO content (k,content,version,updated,author) VALUES (?,?,1,?,?)', 'published', $def, el_now(), 'sistema');
      $this->exec('INSERT OR REPLACE INTO content (k,content,version,updated,author) VALUES (?,?,1,?,?)', 'draft', $def, el_now(), 'sistema');
    }
    if (!$this->getKV('roles')) $this->setKV('roles', el_default_roles());
    /* El permiso «mailing» llega al rol administrador una sola vez */
    if (!$this->getKV('maint:perm-mailing')) {
      $roles = $this->getKV('roles') ?: [];
      if (isset($roles['admin']) && !in_array('mailing', $roles['admin']['perms'] ?? [], true)) $roles['admin']['perms'][] = 'mailing';
      $this->setKV('roles', $roles);
      $this->setKV('maint:perm-mailing', ['ts' => el_now()]);
    }
  }

  public function log(?string $user, string $action, $detail = ''): void {
    $this->exec('INSERT INTO audit (ts,user,action,detail) VALUES (?,?,?,?)', el_now(), $user ?: 'sistema', $action, el_clean($detail, 300));
    $this->exec('DELETE FROM audit WHERE id NOT IN (SELECT id FROM audit ORDER BY id DESC LIMIT 500)');
  }

  /* Límite de frecuencia: true si se permite la acción */
  public function hit(string $key, int $max, int $windowMs): bool {
    $t = el_now();
    $r = $this->one('SELECT * FROM attempts WHERE key=?', $key);
    if (!$r || $t - (int) $r['first'] > $windowMs) { $this->exec('INSERT OR REPLACE INTO attempts (key,count,first,locked_until) VALUES (?,?,?,0)', $key, 1, $t); return true; }
    if ((int) $r['count'] >= $max) return false;
    $this->exec('UPDATE attempts SET count=count+1 WHERE key=?', $key);
    return true;
  }

  /* ---------- contenido ---------- */
  /* Registro: ['content' => JSON en texto, 'version', 'updated', 'by'] */
  public function contentRec(string $k): array {
    $r = $this->one('SELECT * FROM content WHERE k=?', $k);
    if (!$r) throw new RuntimeException('Contenido no disponible.');
    return ['content' => $r['content'], 'version' => (int) $r['version'], 'updated' => (int) $r['updated'], 'by' => $r['author']];
  }
  private function putContent(string $k, string $json, int $version, string $by): int {
    $t = el_now();
    $this->exec('INSERT INTO content (k,content,version,updated,author) VALUES (?,?,?,?,?) ON CONFLICT(k) DO UPDATE SET content=excluded.content, version=excluded.version, updated=excluded.updated, author=excluded.author', $k, $json, $version, $t, $by);
    return $t;
  }
  /* Contenido decodificado (solo lectura): arrays asociativos */
  public function publishedArray(): array { static $c = null; static $at = null; $rec = $this->contentRec('published'); if ($at !== $rec['updated'] . ':' . $rec['version']) { $c = json_decode($rec['content'], true) ?: []; $at = $rec['updated'] . ':' . $rec['version']; } return $c; }
  public function getPublished(): array { $p = $this->contentRec('published'); return $p; }
  public function getDraft(): array {
    $d = $this->contentRec('draft');
    $p = $this->contentRec('published');
    return $d + ['publishedVersion' => $p['version'], 'publishedAt' => $p['updated'], 'dirty' => $d['version'] !== $p['version'] || $d['content'] !== $p['content']];
  }
  private function validContent(string $json, ?string &$err): ?object {
    if (strlen($json) > MAX_CONTENT) { $err = 'El contenido supera el tamaño máximo permitido.'; return null; }
    $o = json_decode($json);
    if (!is_object($o) || !isset($o->settings) || !isset($o->home)) { $err = 'Contenido no válido.'; return null; }
    return $o;
  }
  public function saveDraft(string $json, $baseVersion, string $user): array {
    $err = null;
    if (!$this->validContent($json, $err)) return ['error' => $err];
    $d = $this->contentRec('draft');
    if ($baseVersion && (int) $baseVersion !== $d['version']) return ['conflict' => true, 'draft' => $d];
    $v = $d['version'] + 1;
    $t = $this->putContent('draft', $json, $v, $user);
    return ['ok' => true, 'version' => $v, 'updated' => $t];
  }
  public function publish(string $user, $note): array {
    $d = $this->contentRec('draft');
    $p = $this->contentRec('published');
    $version = max($d['version'], $p['version']) + 1;
    $this->db->beginTransaction();
    $t = $this->putContent('published', $d['content'], $version, $user);
    $this->putContent('draft', $d['content'], $version, $user);
    $this->exec('INSERT INTO revisions (created,author,note,version,content) VALUES (?,?,?,?,?)', el_now(), $user, el_clean($note ?: 'Publicación', 200), $version, $d['content']);
    $this->exec('DELETE FROM revisions WHERE id NOT IN (SELECT id FROM revisions ORDER BY id DESC LIMIT 40)');
    $this->db->commit();
    $this->log($user, 'publicar', $note);
    return ['ok' => true, 'version' => $version, 'updated' => $t];
  }
  /* Actualiza el contenido publicado sin crear una versión nueva (migraciones de contenido hechas por el CMS) */
  public function replacePublished(string $json, string $user, string $note): array {
    $err = null;
    if (!$this->validContent($json, $err)) return ['error' => $err];
    $p = $this->contentRec('published');
    $this->exec('INSERT INTO revisions (created,author,note,version,content) VALUES (?,?,?,?,?)', el_now(), 'sistema', el_clean($note, 200), $p['version'], $p['content']);
    $this->putContent('published', $json, $p['version'], $user);
    $d = $this->contentRec('draft');
    if ($d['version'] === $p['version'] && $d['content'] === $p['content']) $this->putContent('draft', $json, $p['version'], $user);
    return ['ok' => true];
  }
  /* Igual para el borrador (misma versión: solo se aplican las novedades del contenido por defecto) */
  public function upgradeDraft(string $json): array {
    $err = null;
    if (!$this->validContent($json, $err)) return ['error' => $err];
    $d = $this->contentRec('draft');
    $this->putContent('draft', $json, $d['version'], $d['by'] ?: 'sistema');
    return ['ok' => true, 'version' => $d['version']];
  }
  public function discardDraft(string $user): array {
    $p = $this->contentRec('published');
    $this->putContent('draft', $p['content'], $p['version'], $user);
    $this->log($user, 'descartar borrador');
    return ['ok' => true, 'version' => $p['version']];
  }
  public function replaceDraft(string $json, string $user, string $action): array {
    $err = null;
    if (!$this->validContent($json, $err)) return ['error' => 'El archivo no es un contenido válido de Elemente.'];
    $d = $this->contentRec('draft');
    $v = $d['version'] + 1;
    $this->putContent('draft', $json, $v, $user);
    $this->log($user, $action);
    return ['ok' => true, 'version' => $v];
  }
  public function resetDraftToDefaults(string $user): array {
    return $this->replaceDraft(el_json(json_decode((string) file_get_contents(EL_ROOT . '/src/content.json'))), $user, 'restablecer contenido por defecto');
  }
  public function listRevisions(): array { return $this->q('SELECT id,created,author,note,version,length(content) AS size FROM revisions ORDER BY id DESC'); }
  public function getRevision($id): ?array { return $this->one('SELECT * FROM revisions WHERE id=?', (int) $id); }
  public function restoreRevision($id, string $user): array {
    $r = $this->getRevision($id);
    if (!$r) return ['error' => 'Revisión no encontrada.'];
    return $this->replaceDraft($r['content'], $user, 'restaurar revisión v' . $r['version']);
  }

  /* ---------- usuarios y sesiones ---------- */
  public function publicUser(?array $u): ?array {
    if (!$u) return null;
    $rec = $u['recovery'] ? json_decode($u['recovery'], true) : [];
    return ['id' => $u['id'], 'email' => $u['email'], 'name' => $u['name'], 'role' => $u['role'], 'created' => (int) $u['created'], 'lastLogin' => $u['last_login'] !== null ? (int) $u['last_login'] : null, 'mustChange' => (bool) $u['must_change'], 'active' => (bool) $u['active'], 'hasRecovery' => !empty($rec)];
  }
  public function getRoles(): array { return $this->getKV('roles') ?: el_default_roles(); }
  public function permsFor(string $role): array {
    if ($role === 'superadmin') return array_merge(array_keys(PERMISSIONS), ['users']);
    $r = $this->getRoles()[$role] ?? null;
    return $r ? array_values($r['perms'] ?? []) : [];
  }

  public function login($email, $password, bool $remember, string $ip, string $ua): array {
    $email = mb_strtolower(el_clean($email, 160));
    $lockKey = "login:$email";
    $lock = $this->one('SELECT * FROM attempts WHERE key=?', $lockKey);
    if ($lock && (int) $lock['locked_until'] > el_now()) return ['error' => 'Demasiados intentos. Vuelve a intentarlo en ' . (int) ceil(((int) $lock['locked_until'] - el_now()) / 60000) . ' min.', 'locked' => true];
    if (!$this->hit("loginip:$ip", 30, 15 * 60000)) return ['error' => 'Demasiados intentos desde esta conexión. Espera unos minutos.', 'locked' => true];
    $u = $this->one('SELECT * FROM users WHERE lower(email)=? AND active=1', $email);
    $hash = $u ? el_hash_password((string) $password, $u['salt'], (int) ($u['iter'] ?: PBKDF2_ITER)) : el_hash_password((string) $password, el_new_salt());
    if (!$u || !el_safe_equal($hash, $u['hash'])) {
      $r = $this->one('SELECT * FROM attempts WHERE key=?', $lockKey);
      $t = el_now();
      if (!$r || $t - (int) $r['first'] > 15 * 60000) $this->exec('INSERT OR REPLACE INTO attempts (key,count,first,locked_until) VALUES (?,1,?,0)', $lockKey, $t);
      else $this->exec('UPDATE attempts SET count=count+1, locked_until=CASE WHEN count+1>=5 THEN ? ELSE 0 END WHERE key=?', $t + 15 * 60000, $lockKey);
      if ($u) $this->log($u['email'], 'intento de acceso fallido', $ip);
      return ['error' => 'Correo o contraseña incorrectos.'];
    }
    $this->exec('DELETE FROM attempts WHERE key=?', $lockKey);
    $token = el_random_token();
    $ttl = $remember ? 30 * DAY_MS : 12 * 3600000;
    $this->exec('INSERT INTO sessions (token_hash,user_id,created,expires,ip,ua,last_seen) VALUES (?,?,?,?,?,?,?)', el_sha256($token), $u['id'], el_now(), el_now() + $ttl, el_clean($ip, 64), el_clean($ua, 200), el_now());
    $this->exec('UPDATE users SET last_login=? WHERE id=?', el_now(), $u['id']);
    $this->exec('DELETE FROM sessions WHERE expires<?', el_now());
    $this->log($u['email'], 'inicio de sesión', $ip);
    return ['ok' => true, 'token' => $token, 'maxAge' => intdiv($ttl, 1000), 'user' => $this->publicUser($u)];
  }
  public function session(?string $token): ?array {
    if (!$token) return null;
    $th = el_sha256($token);
    $s = $this->one('SELECT * FROM sessions WHERE token_hash=?', $th);
    if (!$s || (int) $s['expires'] < el_now()) return null;
    $u = $this->one('SELECT * FROM users WHERE id=? AND active=1', $s['user_id']);
    if (!$u) return null;
    if (el_now() - (int) $s['last_seen'] > 60000) $this->exec('UPDATE sessions SET last_seen=? WHERE token_hash=?', el_now(), $th);
    return ['user' => $this->publicUser($u), 'perms' => $this->permsFor($u['role']), 'tokenHash' => $th];
  }
  public function logout(?string $token): array { if ($token) $this->exec('DELETE FROM sessions WHERE token_hash=?', el_sha256($token)); return ['ok' => true]; }
  public function listSessions(string $uid): array { return $this->q('SELECT token_hash AS id, created, expires, ip, ua, last_seen FROM sessions WHERE user_id=? AND expires>? ORDER BY last_seen DESC', $uid, el_now()); }
  public function revokeOtherSessions(string $uid, string $keep, string $user): array { $this->exec('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', $uid, $keep); $this->log($user, 'cerrar otras sesiones'); return ['ok' => true]; }

  public function validPassword($pw): ?string {
    $pw = (string) $pw;
    if (mb_strlen($pw) < 10) return 'La contraseña debe tener al menos 10 caracteres.';
    if (!preg_match('/[a-zA-Z]/', $pw) || !preg_match('/[0-9]/', $pw)) return 'Usa letras y números (y mejor si añades símbolos).';
    return null;
  }
  private function setPassword(string $uid, string $pw): void {
    $salt = el_new_salt();
    $this->exec('UPDATE users SET hash=?, salt=?, iter=?, must_change=0 WHERE id=?', el_hash_password($pw, $salt), $salt, PBKDF2_ITER, $uid);
  }
  public function changePassword(string $uid, $current, $next, ?string $keep): array {
    $u = $this->one('SELECT * FROM users WHERE id=?', $uid);
    if (!$u) return ['error' => 'Usuario no encontrado.'];
    if (!el_safe_equal(el_hash_password((string) $current, $u['salt'], (int) ($u['iter'] ?: PBKDF2_ITER)), $u['hash'])) return ['error' => 'La contraseña actual no es correcta.'];
    if ($bad = $this->validPassword($next)) return ['error' => $bad];
    $this->setPassword($uid, (string) $next);
    $this->exec('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', $uid, $keep ?: '');
    $this->log($u['email'], 'cambio de contraseña');
    return ['ok' => true];
  }
  public function createRecoveryCodes(string $uid): array {
    $u = $this->one('SELECT * FROM users WHERE id=?', $uid);
    $codes = []; for ($i = 0; $i < 8; $i++) $codes[] = el_recovery_code();
    $hashes = array_map(fn($c) => el_sha256(str_replace('-', '', $c)), $codes);
    $this->exec('UPDATE users SET recovery=? WHERE id=?', el_json($hashes), $uid);
    $this->log($u['email'] ?? '', 'nuevos códigos de recuperación');
    return ['ok' => true, 'codes' => $codes];
  }
  public function recover($email, $code, $password, string $resetKey, string $ip): array {
    if (!$this->hit("recover:$ip", 8, 30 * 60000)) return ['error' => 'Demasiados intentos. Espera 30 minutos.'];
    $email = mb_strtolower(el_clean($email, 160));
    $u = $this->one('SELECT * FROM users WHERE lower(email)=? AND active=1', $email);
    $norm = preg_replace('/[^A-Z0-9]/', '', strtoupper(el_clean($code, 80)));
    $ok = false;
    if ($u && $resetKey && strlen($resetKey) >= 12 && el_safe_equal(el_clean($code, 200), $resetKey)) $ok = true;
    if ($u && !$ok && $u['recovery']) {
      $list = json_decode($u['recovery'], true) ?: [];
      $h = el_sha256($norm);
      foreach ($list as $i => $x) if (el_safe_equal($x, $h)) { $ok = true; array_splice($list, $i, 1); $this->exec('UPDATE users SET recovery=? WHERE id=?', el_json(array_values($list)), $u['id']); break; }
    }
    if (!$ok) return ['error' => 'El correo o el código de recuperación no son válidos.'];
    if ($bad = $this->validPassword($password)) return ['error' => $bad];
    $this->setPassword($u['id'], (string) $password);
    $this->exec('DELETE FROM sessions WHERE user_id=?', $u['id']);
    $this->log($u['email'], 'contraseña restablecida con código', $ip);
    return ['ok' => true];
  }
  public function createResetToken($email, string $ip): array {
    if (!$this->hit("forgot:$ip", 5, 30 * 60000)) return ['limited' => true];
    $u = $this->one('SELECT * FROM users WHERE lower(email)=? AND active=1', mb_strtolower(el_clean($email, 160)));
    if (!$u) return ['ok' => true];
    $token = el_random_token();
    $this->exec('DELETE FROM resets WHERE user_id=? OR expires<?', $u['id'], el_now());
    $this->exec('INSERT INTO resets (token_hash,user_id,expires) VALUES (?,?,?)', el_sha256($token), $u['id'], el_now() + 30 * 60000);
    $this->log($u['email'], 'solicitud de restablecimiento', $ip);
    return ['ok' => true, 'token' => $token, 'email' => $u['email'], 'name' => $u['name']];
  }
  public function resetWithToken($token, $password): array {
    $th = el_sha256((string) $token);
    $r = $this->one('SELECT * FROM resets WHERE token_hash=? AND expires>?', $th, el_now());
    if (!$r) return ['error' => 'El enlace no es válido o ha caducado. Solicita uno nuevo.'];
    if ($bad = $this->validPassword($password)) return ['error' => $bad];
    $this->setPassword($r['user_id'], (string) $password);
    $this->exec('DELETE FROM resets WHERE user_id=?', $r['user_id']);
    $this->exec('DELETE FROM sessions WHERE user_id=?', $r['user_id']);
    $this->log($r['user_id'], 'contraseña restablecida por correo');
    return ['ok' => true];
  }
  public function updateProfile(string $uid, array $b, string $user): array {
    $u = $this->one('SELECT * FROM users WHERE id=?', $uid);
    $email = mb_strtolower(el_clean(($b['email'] ?? '') ?: $u['email'], 160));
    if (!el_is_email($email)) return ['error' => 'Correo no válido.'];
    if ($this->one('SELECT id FROM users WHERE lower(email)=? AND id<>?', $email, $uid)) return ['error' => 'Ese correo ya está en uso.'];
    $this->exec('UPDATE users SET name=?, email=? WHERE id=?', el_clean(($b['name'] ?? '') ?: $u['name'], 80), $email, $uid);
    $this->log($user, 'perfil actualizado');
    return ['ok' => true, 'user' => $this->publicUser($this->one('SELECT * FROM users WHERE id=?', $uid))];
  }
  public function listUsers(): array { return array_map([$this, 'publicUser'], $this->q('SELECT * FROM users ORDER BY created')); }
  public function createUser(array $b, string $user): array {
    $email = mb_strtolower(el_clean($b['email'] ?? '', 160));
    $role = (string) ($b['role'] ?? '');
    if (!el_is_email($email)) return ['error' => 'Correo no válido.'];
    if (!isset($this->getRoles()[$role])) return ['error' => 'Rol no válido.'];
    if ($this->one('SELECT id FROM users WHERE lower(email)=?', $email)) return ['error' => 'Ya existe un usuario con ese correo.'];
    if ($bad = $this->validPassword($b['password'] ?? '')) return ['error' => $bad];
    $salt = el_new_salt();
    $this->exec('INSERT INTO users (id,email,name,role,hash,salt,iter,created,must_change,active) VALUES (?,?,?,?,?,?,?,?,1,1)', el_random_id(), $email, el_clean($b['name'] ?? '', 80), $role, el_hash_password((string) $b['password'], $salt), $salt, PBKDF2_ITER, el_now());
    $this->log($user, 'usuario creado', $email);
    return ['ok' => true];
  }
  public function updateUser(string $id, array $b, string $actorId, string $user): array {
    $u = $this->one('SELECT * FROM users WHERE id=?', $id);
    if (!$u) return ['error' => 'Usuario no encontrado.'];
    $role = $b['role'] ?? null; $active = $b['active'] ?? null;
    $supers = (int) $this->one("SELECT count(*) AS n FROM users WHERE role='superadmin' AND active=1")['n'];
    if ($u['role'] === 'superadmin' && $supers <= 1 && (($role && $role !== 'superadmin') || $active === false)) return ['error' => 'Debe existir al menos un super administrador activo.'];
    if ($role && !isset($this->getRoles()[$role])) return ['error' => 'Rol no válido.'];
    if ($role) $this->exec('UPDATE users SET role=? WHERE id=?', $role, $id);
    if (is_bool($active)) { $this->exec('UPDATE users SET active=? WHERE id=?', $active ? 1 : 0, $id); if (!$active) $this->exec('DELETE FROM sessions WHERE user_id=?', $id); }
    if (array_key_exists('name', $b) && $b['name'] !== null) $this->exec('UPDATE users SET name=? WHERE id=?', el_clean($b['name'], 80), $id);
    if (!empty($b['password'])) {
      if ($bad = $this->validPassword($b['password'])) return ['error' => $bad];
      $this->setPassword($id, (string) $b['password']);
      $this->exec('UPDATE users SET must_change=1 WHERE id=?', $id);
      $this->exec('DELETE FROM sessions WHERE user_id=?', $id);
    }
    $this->log($user, 'usuario actualizado', $u['email']);
    return ['ok' => true];
  }
  public function deleteUser(string $id, string $actorId, string $user): array {
    if ($id === $actorId) return ['error' => 'No puedes eliminar tu propio usuario.'];
    $u = $this->one('SELECT * FROM users WHERE id=?', $id);
    if (!$u) return ['error' => 'Usuario no encontrado.'];
    if ($u['role'] === 'superadmin' && (int) $this->one("SELECT count(*) AS n FROM users WHERE role='superadmin'")['n'] <= 1) return ['error' => 'No puedes eliminar el último super administrador.'];
    $this->exec('DELETE FROM users WHERE id=?', $id);
    $this->exec('DELETE FROM sessions WHERE user_id=?', $id);
    $this->log($user, 'usuario eliminado', $u['email']);
    return ['ok' => true];
  }
  public function setRoles($roles, string $user): array {
    $def = el_default_roles();
    $out = ['superadmin' => $def['superadmin']];
    foreach ((is_array($roles) ? $roles : []) as $key => $r) {
      if ($key === 'superadmin') continue;
      $k = preg_replace('/[^a-z0-9_-]/', '', mb_strtolower(el_clean($key, 30)));
      if (!$k) continue;
      $out[$k] = ['label' => el_clean(($r['label'] ?? '') ?: $k, 40), 'perms' => array_values(array_filter((array) ($r['perms'] ?? []), fn($p) => isset(PERMISSIONS[$p])))];
    }
    $used = array_column($this->q('SELECT DISTINCT role FROM users'), 'role');
    $missing = array_values(array_filter($used, fn($r) => !isset($out[$r])));
    if ($missing) return ['error' => 'No puedes eliminar roles asignados a usuarios: ' . implode(', ', $missing)];
    $this->setKV('roles', $out);
    $this->log($user, 'permisos actualizados');
    return ['ok' => true, 'roles' => $out];
  }

  /* ---------- medios (archivos en elemente-data/media) ---------- */
  public static function mediaExt(string $type): string {
    return ['image/webp' => '.webp', 'image/png' => '.png', 'image/jpeg' => '.jpg', 'image/gif' => '.gif', 'image/svg+xml' => '.svg', 'image/avif' => '.avif', 'application/pdf' => '.pdf', 'video/mp4' => '.mp4'][$type] ?? '';
  }
  public static function mediaFile(string $id): string { return el_path('media/' . basename($id)); }
  public function putMedia(array $m, string $data, string $user, ?string $id = null): array {
    $id = $id ?: el_random_id(8) . self::mediaExt($m['type']);
    if (file_put_contents(self::mediaFile($id), $data, LOCK_EX) === false) return ['error' => 'No se pudo guardar el archivo en el servidor.'];
    $this->exec('INSERT OR REPLACE INTO media (id,name,type,size,width,height,alt,created,chunks,author) VALUES (?,?,?,?,?,?,?,?,?,?)', $id, el_clean($m['name'] ?? '', 120), $m['type'], strlen($data), (int) ($m['width'] ?? 0), (int) ($m['height'] ?? 0), el_clean($m['alt'] ?? '', 200), (int) ($m['created'] ?? el_now()), 1, $user);
    $this->log($user, 'medio subido', $m['name'] ?? $id);
    return ['ok' => true, 'item' => $this->one('SELECT id,name,type,size,width,height,alt,created FROM media WHERE id=?', $id)];
  }
  public function getMedia(string $id): ?array { $m = $this->one('SELECT * FROM media WHERE id=?', $id); if (!$m) return null; $m['file'] = self::mediaFile($id); return is_file($m['file']) ? $m : null; }
  public function listMedia(): array { return $this->q('SELECT id,name,type,size,width,height,alt,created FROM media ORDER BY created DESC'); }
  public function updateMedia(string $id, array $b): array {
    $this->exec('UPDATE media SET alt=COALESCE(?,alt), name=COALESCE(?,name) WHERE id=?', array_key_exists('alt', $b) ? el_clean($b['alt'], 200) : null, array_key_exists('name', $b) ? el_clean($b['name'], 120) : null, $id);
    return ['ok' => true];
  }
  public function deleteMedia(string $id, string $user): array { $this->exec('DELETE FROM media WHERE id=?', $id); @unlink(self::mediaFile($id)); $this->log($user, 'medio eliminado', $id); return ['ok' => true]; }

  /* ---------- comentarios ---------- */
  public function addComment(array $b, string $ip, bool $moderation, string $forced = ''): array {
    if (!$this->hit("comment:$ip", 5, 10 * 60000)) return ['error' => 'Has enviado varios comentarios seguidos. Espera unos minutos.'];
    $slug = el_clean($b['slug'] ?? '', 120); $name = el_clean($b['name'] ?? '', 80); $body = el_clean($b['body'] ?? '', 2000); $email = el_clean($b['email'] ?? '', 160);
    if (!$slug || !$name || mb_strlen($body) < 2) return ['error' => 'Escribe tu nombre y un comentario.'];
    if ($email && !el_is_email($email)) return ['error' => 'El correo no es válido.'];
    $links = preg_match_all('#https?://#', $body);
    $status = $forced === 'spam' || $links > 2 ? 'spam' : ($moderation ? 'pending' : 'approved');
    $this->exec('INSERT INTO comments (id,slug,name,email,body,status,created,ip,admin) VALUES (?,?,?,?,?,?,?,?,0)', el_random_id(), $slug, $name, $email, $body, $status, el_now(), el_clean($ip, 64));
    return ['ok' => true, 'pending' => $status !== 'approved'];
  }
  public function approvedComments(string $slug): array { return $this->q("SELECT id,name,body,created,parent,admin FROM comments WHERE slug=? AND status='approved' ORDER BY created", $slug); }
  public function listComments(?string $status): array {
    return $status && $status !== 'all' ? $this->q('SELECT * FROM comments WHERE status=? ORDER BY created DESC LIMIT 500', $status) : $this->q('SELECT * FROM comments ORDER BY created DESC LIMIT 500');
  }
  public function setCommentStatus(string $id, $status, string $user): array {
    if (!in_array($status, ['approved', 'pending', 'spam'], true)) return ['error' => 'Estado no válido.'];
    $this->exec('UPDATE comments SET status=? WHERE id=?', $status, $id); $this->log($user, "comentario $status", $id); return ['ok' => true];
  }
  public function deleteComment(string $id, string $user): array { $this->exec('DELETE FROM comments WHERE id=? OR parent=?', $id, $id); $this->log($user, 'comentario eliminado', $id); return ['ok' => true]; }
  public function replyComment(string $id, $body, $author, string $user): array {
    $c = $this->one('SELECT * FROM comments WHERE id=?', $id);
    if (!$c) return ['error' => 'Comentario no encontrado.'];
    $this->exec("UPDATE comments SET status='approved' WHERE id=?", $id);
    $this->exec("INSERT INTO comments (id,slug,name,email,body,status,created,ip,parent,admin) VALUES (?,?,?,?,?,'approved',?,?,?,1)", el_random_id(), $c['slug'], el_clean($author, 80), '', el_clean($body, 2000), el_now(), '', $id);
    $this->log($user, 'respuesta a comentario', $id);
    return ['ok' => true];
  }

  /* ---------- mensajes ---------- */
  public function addMessage(array $m, string $ip, string $status = 'new'): array {
    if (!$this->hit("contact:$ip", 5, 10 * 60000)) return ['error' => 'Has enviado varios mensajes seguidos. Espera unos minutos o escríbenos por WhatsApp.'];
    $name = el_clean($m['name'] ?? '', 120); $email = el_clean($m['email'] ?? '', 160); $body = el_clean($m['message'] ?? '', 3000);
    if (!$name || !el_is_email($email) || mb_strlen($body) < 3) return ['error' => 'Completa nombre, correo válido y mensaje.'];
    $id = el_random_id();
    $this->exec("INSERT INTO messages (id,created,name,email,company,phone,service,body,status,ip) VALUES (?,?,?,?,?,?,?,?,?,?)", $id, el_now(), $name, $email, el_clean($m['company'] ?? '', 120), el_clean($m['phone'] ?? '', 40), el_clean($m['service'] ?? '', 120), $body, $status === 'spam' ? 'spam' : 'new', el_clean($ip, 64));
    return ['ok' => true, 'id' => $id];
  }
  public function listMessages(): array { return $this->q('SELECT * FROM messages ORDER BY created DESC LIMIT 1000'); }
  public function setMessageStatus(string $id, $status): array { if (!in_array($status, ['new', 'read', 'replied', 'archived', 'spam'], true)) return ['error' => 'Estado no válido.']; $this->exec('UPDATE messages SET status=? WHERE id=?', $status, $id); return ['ok' => true]; }
  public function deleteMessage(string $id, string $user): array { $this->exec('DELETE FROM messages WHERE id=?', $id); $this->log($user, 'mensaje eliminado', $id); return ['ok' => true]; }

  /* ---------- estadísticas ---------- */
  /* $hit: solo al iniciar una sesión (canal, fuente, dispositivo… como en Google Analytics) */
  public function recordView(string $path, ?array $hit = null, string $ip = ''): void {
    if ($ip !== '' && !$this->hit("t:$ip", 300, 3600000)) return; /* evita inflar las visitas desde una sola IP */
    $day = gmdate('Y-m-d');
    $this->exec('INSERT INTO views (day,path,count) VALUES (?,?,1) ON CONFLICT(day,path) DO UPDATE SET count=count+1', $day, el_clean($path, 200));
    if (!$hit) return;
    $add = function (string $dim, $k) use ($day) { if ($k) $this->exec('INSERT INTO traffic (day,dim,k,count) VALUES (?,?,?,1) ON CONFLICT(day,dim,k) DO UPDATE SET count=count+1', $day, $dim, el_clean((string) $k, 120)); };
    $add('sessions', 'all');
    if (!empty($hit['newUser'])) $add('users', 'new');
    foreach (['channel', 'source', 'device', 'browser', 'os', 'country', 'entry'] as $d) $add($d, $hit[$d] ?? '');
    $add('chsrc', in_array($hit['channel'] ?? '', ['Búsqueda orgánica', 'Asistentes de IA'], true) ? ($hit['source'] ?? '') : '');
  }
  public function stats($days = 30): array {
    $days = min(365, max(1, (int) $days ?: 30));
    $d = fn(int $n) => gmdate('Y-m-d', intdiv(el_now() - $n * DAY_MS, 1000));
    $since = $d($days - 1);
    $prevFrom = $d($days * 2 - 1);
    $sum = fn(string $sql, ...$b) => (int) (($this->one($sql, ...$b) ?? [])['n'] ?? 0);
    $tot = fn(string $from, string $to) => [
      'views' => $sum('SELECT sum(count) AS n FROM views WHERE day>=? AND day<?', $from, $to),
      'sessions' => $sum("SELECT sum(count) AS n FROM traffic WHERE dim='sessions' AND day>=? AND day<?", $from, $to),
      'newUsers' => $sum("SELECT sum(count) AS n FROM traffic WHERE dim='users' AND day>=? AND day<?", $from, $to),
    ];
    $dim = fn(string $name, int $limit = 10) => $this->q('SELECT k, sum(count) AS n FROM traffic WHERE dim=? AND day>=? GROUP BY k ORDER BY n DESC LIMIT ?', $name, $since, $limit);
    return [
      'days' => $days, 'since' => $since,
      'byDay' => $this->q('SELECT day, sum(count) AS views FROM views WHERE day>=? GROUP BY day ORDER BY day', $since),
      'prevByDay' => $this->q('SELECT day, sum(count) AS views FROM views WHERE day>=? AND day<? GROUP BY day ORDER BY day', $prevFrom, $since),
      'sessionsByDay' => $this->q("SELECT day, sum(count) AS n FROM traffic WHERE dim='sessions' AND day>=? GROUP BY day ORDER BY day", $since),
      'prevSessionsByDay' => $this->q("SELECT day, sum(count) AS n FROM traffic WHERE dim='sessions' AND day>=? AND day<? GROUP BY day ORDER BY day", $prevFrom, $since),
      'topPages' => $this->q('SELECT path, sum(count) AS views FROM views WHERE day>=? GROUP BY path ORDER BY views DESC LIMIT 10', $since),
      'total' => $sum('SELECT sum(count) AS n FROM views WHERE day>=?', $since),
      'totals' => $tot($since, '9999'),
      'prev' => $tot($prevFrom, $since),
      'channels' => $dim('channel'), 'sources' => $dim('source'), 'engines' => $dim('chsrc'), 'devices' => $dim('device', 5), 'browsers' => $dim('browser', 6), 'os' => $dim('os', 6), 'countries' => $dim('country'), 'entries' => $dim('entry'),
      'firstDay' => (string) (($this->one("SELECT min(day) AS d FROM traffic WHERE dim='sessions'") ?? [])['d'] ?? ''),
    ];
  }
  public function counts(): array {
    $n = fn($sql) => (int) $this->one($sql)['n'];
    return [
      'pendingComments' => $n("SELECT count(*) AS n FROM comments WHERE status='pending'"),
      'newMessages' => $n("SELECT count(*) AS n FROM messages WHERE status='new'"),
      'newQuotes' => $n("SELECT count(*) AS n FROM quotes WHERE status='nueva'"),
      'media' => $n('SELECT count(*) AS n FROM media'),
      'users' => $n('SELECT count(*) AS n FROM users'),
      'revisions' => $n('SELECT count(*) AS n FROM revisions'),
    ];
  }

  /* ---------- radar de noticias ---------- */
  public function origin(): string { return el_origin(); }
  public function nextDigestAt(?int $from = null): int {
    $from = $from ?? el_now();
    $s = intdiv($from, 1000);
    $t = gmmktime(15, 0, 0, (int) gmdate('n', $s), (int) gmdate('j', $s), (int) gmdate('Y', $s)) * 1000;
    if ($t <= $from) $t += DAY_MS;
    return $t;
  }
  public function newsEnabled(): bool { $c = $this->publishedArray(); return isset($c['news']) && is_array($c['news']) && ($c['news']['enabled'] ?? true) !== false; }
  public function setNewsEnabled(bool $on, string $user): array {
    foreach (['published', 'draft'] as $k) {
      $rec = $this->contentRec($k);
      $o = json_decode($rec['content']);
      if (!is_object($o)) continue;
      if (!isset($o->news) || !is_object($o->news)) $o->news = new stdClass();
      $o->news->enabled = $on;
      $this->putContent($k, el_json($o), $rec['version'], $rec['by'] ?: $user);
    }
    if ($on) { $this->setKV('news:nextDigest', $this->nextDigestAt(el_now())); $this->setKV('cron:next', el_now() + 15000); }
    $this->log($user, $on ? 'Noticias activado' : 'Noticias desactivado');
    return ['ok' => true, 'enabled' => $on, 'schedule' => $this->newsSchedule()];
  }
  public function newsTask(string $kind, array $opts = []): array {
    $content = $this->publishedArray();
    if (!$this->newsEnabled() && in_array($kind, ['ingest', 'check', 'digest'], true)) return ['ok' => false, 'paused' => true, 'processed' => 0, 'report' => [], 'error' => 'Noticias está desactivado: no se buscan fuentes ni se envía el correo.'];
    if ($kind === 'ingest') { $this->retagNews($content['news'] ?? []); return news_ingest($this, $content, $opts); }
    if ($kind === 'check') return news_check_links($this, (int) ($opts['limit'] ?? 15));
    if ($kind === 'digest') return news_send_digest($this, $content, $opts['origin'] ?? $this->origin(), ['force' => !empty($opts['force'])]);
    return ['error' => 'Tarea desconocida.'];
  }
  /* Tarea programada (cron de Hostinger o pseudo-cron en las visitas): equivale a la alarma del Durable Object */
  public function alarm(): void {
    $now = el_now();
    $next = $this->getKV('news:nextDigest') ?: $this->nextDigestAt($now);
    try {
      $content = $this->publishedArray();
      if (!(isset($content['news']) && ($content['news']['enabled'] ?? true) !== false)) { $this->setKV('news:lastRun', ['ts' => el_now(), 'ok' => true, 'paused' => true]); return; }
      if ($now >= $next - 60000) {
        if ($now - $this->lastDigestDay() > 20 * 3600000) news_send_digest($this, $content, $this->origin());
        $next = $this->nextDigestAt($now + 120000);
        $this->setKV('news:nextDigest', $next);
      }
      if ($this->getKV('news:nextDigest') === null) $this->setKV('news:nextDigest', $next);
      $this->retagNews($content['news'] ?? []);
      news_ingest($this, $content, []);
      news_check_links($this, 10);
      $this->setKV('news:lastRun', ['ts' => el_now(), 'ok' => true]);
    } catch (Throwable $e) {
      $this->setKV('news:lastRun', ['ts' => el_now(), 'ok' => false, 'error' => mb_substr($e->getMessage(), 0, 200)]);
    } finally {
      $N = $this->publishedArray()['news'] ?? [];
      $every = (($N['enabled'] ?? true) === false) ? 6 * 3600000 : min(120, max(10, (int) ($N['intervalMin'] ?? 20) ?: 20)) * 60000;
      $this->setKV('cron:next', min(el_now() + $every, $next + 5000));
    }
  }
  public function newsSchedule(): array { return ['enabled' => $this->newsEnabled(), 'nextDigest' => $this->getKV('news:nextDigest') ?: $this->nextDigestAt(), 'lastRun' => $this->getKV('news:lastRun'), 'cron' => $this->getKV('cron:lastRun')]; }
  public function newsSourceStates(): array { return $this->q('SELECT * FROM news_sources'); }
  public function setNewsSourceState(string $id, array $st): void {
    $prev = $this->one('SELECT * FROM news_sources WHERE id=?', $id) ?? [];
    $ok = !empty($st['ok']);
    $fails = $ok ? 0 : ((int) ($prev['fails'] ?? 0)) + 1;
    $total = (int) (($this->one('SELECT count(*) AS n FROM news WHERE source=?', $id) ?? [])['n'] ?? 0);
    $orig = $ok ? el_clean($st['orig'] ?? '', 1000) : ($prev['orig'] ?? '');
    $resolved = $ok ? el_clean($st['resolved'] ?? '', 1000) : ($prev['resolved'] ?? '');
    $this->exec('INSERT INTO news_sources (id,ok,fetched,found,added,error,total,clicks,boost,fails,orig,resolved) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ok=excluded.ok, fetched=excluded.fetched, found=excluded.found, added=excluded.added, error=excluded.error, total=excluded.total, fails=excluded.fails, orig=excluded.orig, resolved=excluded.resolved',
      $id, $ok ? 1 : 0, (int) ($st['fetched'] ?? el_now()), (int) ($st['found'] ?? 0), (int) ($st['added'] ?? 0), el_clean($st['error'] ?? '', 200), $total, (int) ($prev['clicks'] ?? 0), (int) ($prev['boost'] ?? 0), $fails, $orig, $resolved);
  }
  public function normTitle($t): string {
    $s = mb_strtolower((string) $t);
    if (class_exists('Normalizer')) $s = preg_replace('/\p{Mn}+/u', '', Normalizer::normalize($s, Normalizer::FORM_D)) ?? $s;
    else $s = strtr($s, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n', 'à' => 'a', 'è' => 'e', 'ì' => 'i', 'ò' => 'o', 'ù' => 'u', 'â' => 'a', 'ê' => 'e', 'î' => 'i', 'ô' => 'o', 'û' => 'u', 'ç' => 'c', 'ã' => 'a', 'õ' => 'o']);
    $s = trim(preg_replace('/[^a-z0-9]+/', ' ', $s) ?? '');
    return mb_substr($s, 0, 120);
  }
  public function searchText(array $it): string {
    return ' ' . $this->normTitle(($it['title'] ?? '') . ' ' . ($it['summary'] ?? '') . ' ' . (($it['sourceName'] ?? '') ?: ($it['source_name'] ?? '')) . ' ' . ($it['categories'] ?? '') . ' ' . ($it['type'] ?? '') . ' ' . ($it['tags'] ?? '')) . ' ';
  }
  public function upsertNews(array $items): int {
    $added = 0;
    foreach ($items as $it) {
      if (empty($it['id']) || empty($it['url']) || empty($it['title'])) continue;
      $tnorm = $this->normTitle($it['title']);
      if ($this->one('SELECT id FROM news WHERE id=? OR (tnorm=? AND published>?)', $it['id'], $tnorm, el_now() - 10 * DAY_MS)) continue;
      $embed = preg_match('/^(yt|tt|ig|vm):[\w-]{3,40}$/', (string) ($it['embed'] ?? '')) ? $it['embed'] : '';
      $this->exec("INSERT INTO news (id,url,title,summary,image,published,fetched,source,source_name,network,lang,categories,type,level,free,score,clicks,status,checked,http,manual,tnorm,search,embed,discuss,comments,tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,'visible',0,0,?,?,?,?,?,?,?)",
        $it['id'], el_clean($it['url'], 1000), el_clean($it['title'], 200), el_clean($it['summary'] ?? '', 400), el_clean($it['image'] ?? '', 1000), (int) ($it['published'] ?? 0) ?: el_now(), el_now(), el_clean($it['source'] ?? '', 60), el_clean($it['sourceName'] ?? '', 120), el_clean($it['network'] ?? '', 20), ($it['lang'] ?? '') === 'en' ? 'en' : 'es', el_clean($it['categories'] ?? '', 200), el_clean($it['type'] ?? '', 20), el_clean($it['level'] ?? '', 20), !empty($it['free']) ? 1 : 0, (int) ($it['score'] ?? 0), !empty($it['manual']) ? 1 : 0, $tnorm, $this->searchText($it), $embed, el_clean($it['discuss'] ?? '', 1000), max(0, (int) ($it['comments'] ?? 0)), el_clean($it['tags'] ?? '', 300));
      $added++;
    }
    return $added;
  }
  public function pruneNews(int $days = 90): void {
    $this->exec("DELETE FROM news WHERE status<>'pinned' AND manual=0 AND published<?", el_now() - $days * DAY_MS);
    $this->exec("DELETE FROM news WHERE id IN (SELECT id FROM news WHERE status<>'pinned' AND manual=0 ORDER BY published DESC LIMIT -1 OFFSET 3000)");
  }
  private function newsWhere(array $f = [], bool $admin = false): array {
    $w = []; $b = [];
    if (!$admin) $w[] = "status IN ('visible','pinned')";
    elseif (!empty($f['status']) && $f['status'] !== 'all') { $w[] = 'status=?'; $b[] = $f['status']; }
    if (!empty($f['cat'])) { $w[] = "(' ' || categories || ' ') LIKE ?"; $b[] = '% ' . $f['cat'] . ' %'; }
    if (($f['lang'] ?? '') === 'es' || ($f['lang'] ?? '') === 'en') { $w[] = 'lang=?'; $b[] = $f['lang']; }
    if (!empty($f['type'])) { $w[] = 'type=?'; $b[] = $f['type']; }
    if (!empty($f['level'])) { $w[] = 'level=?'; $b[] = $f['level']; }
    if (!empty($f['free'])) $w[] = 'free=1';
    if (!empty($f['source'])) { $w[] = 'source=?'; $b[] = $f['source']; }
    if (!empty($f['tag'])) { $w[] = "(' ' || tags || ' ') LIKE ?"; $b[] = '% ' . mb_substr((string) $f['tag'], 0, 40) . ' %'; }
    if (($f['net'] ?? '') === 'video') $w[] = "embed<>''";
    elseif (!empty($f['net'])) { $w[] = 'network=?'; $b[] = $f['net']; }
    $terms = array_slice(array_values(array_filter(explode(' ', $this->normTitle($f['q'] ?? '')), fn($t) => strlen($t) > 1)), 0, 6);
    foreach ($terms as $term) { $w[] = 'search LIKE ?'; $b[] = "%$term%"; }
    return [$w ? 'WHERE ' . implode(' AND ', $w) : '', $b];
  }
  const NEWS_COLS = 'id,url,title,summary,image,published,source,source_name AS sourceName,network,lang,categories,type,level,free,score,clicks,status,embed,discuss,comments,tags';
  public function listNews(array $f = [], bool $admin = false): array {
    $size = min(60, max(1, (int) ($f['size'] ?? 24) ?: 24));
    $page = max(1, (int) ($f['page'] ?? 1) ?: 1);
    [$sql, $b] = $this->newsWhere($f, $admin);
    $rel = ($f['sort'] ?? '') === 'relevantes';
    $order = $rel ? "(status='pinned') DESC, (score + MIN(clicks,40)*2 - (?-published)/21600000) DESC" : "(status='pinned') DESC, published DESC";
    $ob = $rel ? [el_now()] : [];
    $total = (int) $this->one("SELECT count(*) AS n FROM news $sql", ...$b)['n'];
    $items = $this->q("SELECT id,url,title,summary,image,published,source,source_name AS sourceName,network,lang,categories,type,level,free,score,clicks,status,http,manual,embed,discuss,comments,tags FROM news $sql ORDER BY $order LIMIT ? OFFSET ?", ...array_merge($b, $ob, [$size, ($page - 1) * $size]));
    return ['items' => $items, 'total' => $total, 'page' => $page, 'size' => $size, 'pages' => (int) ceil($total / $size)];
  }
  public function topNews(int $since, int $n = 12): array {
    return $this->q('SELECT ' . self::NEWS_COLS . " FROM news WHERE status IN ('visible','pinned') AND published>? ORDER BY (status='pinned') DESC, (score + MIN(clicks,40)*2) DESC LIMIT ?", $since, $n);
  }
  public function talkNews(int $since, int $n = 8): array {
    return $this->q('SELECT ' . self::NEWS_COLS . " FROM news WHERE status IN ('visible','pinned') AND published>? AND ((' ' || categories || ' ') LIKE '% opiniones %' OR type='discussion' OR comments>0) ORDER BY ((' ' || categories || ' ') LIKE '% ia %') DESC, (score + MIN(comments,300)/10 + MIN(clicks,40)*2) DESC LIMIT ?", $since, $n);
  }
  public function videoNews(int $since, int $n = 10): array {
    return $this->q('SELECT ' . self::NEWS_COLS . " FROM news WHERE status IN ('visible','pinned') AND published>? AND embed<>'' ORDER BY (status='pinned') DESC, (score + MIN(clicks,40)*2 - (?-published)/21600000) DESC LIMIT ?", $since, el_now(), $n);
  }
  public function trendTags($cfg, int $n = 16): array {
    $t = el_now();
    $rows = $this->q("SELECT tags, published FROM news WHERE status IN ('visible','pinned') AND tags<>'' AND published>?", $t - 17 * DAY_MS);
    $recent = []; $base = [];
    foreach ($rows as $r) {
      $into = (int) $r['published'] > $t - 3 * DAY_MS;
      foreach (array_filter(explode(' ', (string) $r['tags'])) as $k) { if ($into) $recent[$k] = ($recent[$k] ?? 0) + 1; else $base[$k] = ($base[$k] ?? 0) + 1; }
    }
    $defs = [];
    foreach ((array) (($cfg ?: [])['trends'] ?? []) as $x) if (isset($x['key'])) $defs[$x['key']] = $x;
    $out = [];
    foreach ($recent as $k => $cnt) {
      if (!isset($defs[$k])) continue;
      $expected = ($base[$k] ?? 0) * (3 / 14);
      $heat = ($cnt + 1) / ($expected + 2);
      $out[] = ['key' => (string) $k, 'label' => $defs[$k]['label'] ?? $k, 'group' => $defs[$k]['group'] ?? '', 'count' => $cnt, 'hot' => $heat > 1.6 && $cnt >= 3, 'score' => $cnt * $heat];
    }
    usort($out, fn($a, $b) => $b['score'] <=> $a['score']);
    return array_slice($out, 0, $n);
  }
  public function tagCounts(): array {
    $out = [];
    foreach ($this->q("SELECT tags FROM news WHERE status IN ('visible','pinned') AND tags<>''") as $r) foreach (array_filter(explode(' ', (string) $r['tags'])) as $k) $out[$k] = ($out[$k] ?? 0) + 1;
    return $out;
  }
  public function retagNews($cfg, int $limit = 1500): int {
    $sig = (string) news_trends_sig($cfg ?: []);
    $st = $this->getKV('news:tagsSig') ?: [];
    if (($st['sig'] ?? null) !== $sig) $st = ['sig' => $sig, 'cursor' => ''];
    if (!empty($st['done'])) return 0;
    $rows = $this->q('SELECT id,title,summary,tags,source_name,categories,type FROM news WHERE id>? ORDER BY id LIMIT ?', $st['cursor'] ?? '', $limit);
    foreach ($rows as $r) {
      $tags = implode(' ', news_tags_for($r, $cfg ?: []));
      if ($tags !== (string) ($r['tags'] ?? '')) $this->exec('UPDATE news SET tags=?, search=? WHERE id=?', $tags, $this->searchText(array_merge($r, ['tags' => $tags])), $r['id']);
    }
    $st['cursor'] = $rows ? end($rows)['id'] : ($st['cursor'] ?? '');
    $st['done'] = count($rows) < $limit;
    $this->setKV('news:tagsSig', $st);
    return count($rows);
  }
  public function newsCounts(): array {
    $rows = $this->q("SELECT categories, lang, type, network, embed FROM news WHERE status IN ('visible','pinned')");
    $cats = []; $langs = ['es' => 0, 'en' => 0]; $types = []; $nets = [];
    foreach ($rows as $r) {
      foreach (array_filter(explode(' ', (string) $r['categories'])) as $c) $cats[$c] = ($cats[$c] ?? 0) + 1;
      $langs[$r['lang']] = ($langs[$r['lang']] ?? 0) + 1;
      $types[$r['type']] = ($types[$r['type']] ?? 0) + 1;
      $nets[$r['network']] = ($nets[$r['network']] ?? 0) + 1;
      if ($r['embed']) $nets['video'] = ($nets['video'] ?? 0) + 1;
    }
    return ['total' => count($rows), 'cats' => (object) $cats, 'langs' => $langs, 'types' => (object) $types, 'nets' => (object) $nets, 'updated' => (int) (($this->one('SELECT max(fetched) AS t FROM news_sources') ?? [])['t'] ?? 0)];
  }
  public function newsById(string $id): ?array { return $this->one('SELECT * FROM news WHERE id=?', $id); }
  public function clickNews(string $id): ?string {
    $it = $this->one('SELECT id,url,source FROM news WHERE id=?', $id);
    if (!$it) return null;
    $this->exec('UPDATE news SET clicks=clicks+1 WHERE id=?', $id);
    $st = $this->one('SELECT count(*) AS n, sum(clicks) AS c FROM news WHERE source=?', $it['source']);
    $boost = (int) round(min(15, (((int) ($st['c'] ?? 0)) / max(1, (int) ($st['n'] ?? 1))) * 30));
    $this->exec('UPDATE news_sources SET clicks=?, boost=? WHERE id=?', (int) ($st['c'] ?? 0), $boost, $it['source']);
    return $it['url'];
  }
  public function newsForLinkCheck(int $n = 20): array { return $this->q("SELECT id,url FROM news WHERE status IN ('visible','pinned') AND manual=0 ORDER BY checked ASC LIMIT ?", $n); }
  public function markNewsChecked(string $id, $http, $dead): void {
    $this->exec('UPDATE news SET checked=?, http=?' . ($dead ? ", status=CASE WHEN status='pinned' THEN status ELSE 'broken' END" : '') . ' WHERE id=?', el_now(), (int) $http, $id);
  }
  public function updateNews(string $id, $patch, string $user): array {
    $it = $this->one('SELECT * FROM news WHERE id=?', $id);
    if (!$it) return ['error' => 'Publicación no encontrada.'];
    $next = $it;
    foreach ((array) $patch as $k => $v) if (in_array($k, ['title', 'summary', 'image', 'categories', 'status', 'lang', 'type', 'level', 'free', 'embed'], true)) $next[$k] = $v;
    if (!empty($next['embed']) && !preg_match('/^(yt|tt|ig|vm):[\w-]{3,40}$/', (string) $next['embed'])) $next['embed'] = $it['embed'] ?: '';
    if (!in_array($next['status'], ['visible', 'hidden', 'pinned', 'broken'], true)) return ['error' => 'Estado no válido.'];
    $this->exec('UPDATE news SET title=?, summary=?, image=?, categories=?, status=?, lang=?, type=?, level=?, free=?, search=?, embed=? WHERE id=?', el_clean($next['title'], 200), el_clean($next['summary'], 400), el_clean($next['image'], 1000), el_clean($next['categories'], 200), $next['status'], ($next['lang'] ?? '') === 'en' ? 'en' : 'es', el_clean($next['type'], 20), el_clean($next['level'], 20), !empty($next['free']) ? 1 : 0, $this->searchText(array_merge($next, ['sourceName' => $it['source_name']])), $next['embed'] ?: '', $id);
    $this->log($user, 'noticia editada', $it['title']);
    return ['ok' => true];
  }
  public function deleteNews(string $id, string $user): array { $this->exec('DELETE FROM news WHERE id=?', $id); $this->log($user, 'noticia eliminada', $id); return ['ok' => true]; }
  public function saveDigest(array $d): void {
    $this->exec('INSERT INTO digests (ts,recipients,status,error,count,subject,html) VALUES (?,?,?,?,?,?,?)', (int) $d['ts'], el_clean(is_array($d['to'] ?? '') ? implode(', ', $d['to']) : ($d['to'] ?? ''), 500), $d['status'], el_clean($d['error'] ?? '', 300), (int) ($d['count'] ?? 0), el_clean($d['subject'] ?? '', 200), (string) ($d['html'] ?? ''));
    $this->exec('DELETE FROM digests WHERE id NOT IN (SELECT id FROM digests ORDER BY id DESC LIMIT 30)');
  }
  public function listDigests(): array { return $this->q('SELECT id,ts,recipients,status,error,count,subject FROM digests ORDER BY id DESC'); }
  public function getDigest($id): ?array { return $this->one('SELECT * FROM digests WHERE id=?', (int) $id); }
  public function lastDigestDay(): int { $r = $this->one("SELECT ts FROM digests WHERE status IN ('enviado','sin-clave') ORDER BY id DESC LIMIT 1"); return $r ? (int) $r['ts'] : 0; }

  /* ---------- cotizaciones ---------- */
  public function quoteRow(?array $r): ?array {
    if (!$r) return null;
    $r['answers'] = json_decode($r['answers'] ?: '{}', true) ?: new stdClass();
    $r['result'] = json_decode($r['result'] ?: '{}', true) ?: new stdClass();
    if ($r['final_total'] !== null) $r['final_total'] = $r['final_total'] + 0;
    return $r;
  }
  public function addQuote(array $q): array {
    $t = el_now();
    $this->exec('INSERT INTO quotes (created,name,email,phone,company,message,answers,result,status,ip) VALUES (?,?,?,?,?,?,?,?,?,?)', $t, el_clean($q['name'] ?? '', 120), mb_strtolower(el_clean($q['email'] ?? '', 160)), el_clean($q['phone'] ?? '', 40), el_clean($q['company'] ?? '', 120), el_clean($q['message'] ?? '', 2000), el_json($q['answers'] ?: new stdClass()), el_json($q['result'] ?: new stdClass()), ($q['status'] ?? '') === 'spam' ? 'spam' : 'nueva', el_clean($q['ip'] ?? '', 64));
    $id = (int) $this->db->lastInsertId();
    $number = 'COT-' . gmdate('Y', intdiv($t, 1000)) . '-' . str_pad((string) $id, 4, '0', STR_PAD_LEFT);
    $this->exec('UPDATE quotes SET number=? WHERE id=?', $number, $id);
    $this->exec('DELETE FROM quotes WHERE id NOT IN (SELECT id FROM quotes ORDER BY id DESC LIMIT 5000)');
    return $this->getQuote($id);
  }
  public function getQuote($id): ?array { return $this->quoteRow($this->one('SELECT * FROM quotes WHERE id=?', (int) $id)); }
  public function listQuotes(array $o = []): array {
    $w = []; $b = [];
    $status = $o['status'] ?? '';
    if ($status && $status !== 'all') { $w[] = 'status=?'; $b[] = $status; } else $w[] = "status<>'spam'"; /* el spam solo se ve en su carpeta */
    $term = mb_strtolower(el_clean($o['q'] ?? '', 80));
    if ($term !== '') { $w[] = '(lower(name) LIKE ? OR lower(email) LIKE ? OR lower(company) LIKE ? OR number LIKE ?)'; array_push($b, "%$term%", "%$term%", "%$term%", '%' . mb_strtoupper($term) . '%'); }
    $sql = $w ? 'WHERE ' . implode(' AND ', $w) : '';
    $size = min(100, max(1, (int) ($o['size'] ?? 30) ?: 30));
    $page = max(1, (int) ($o['page'] ?? 1) ?: 1);
    $total = (int) $this->one("SELECT count(*) AS n FROM quotes $sql", ...$b)['n'];
    $items = array_map([$this, 'quoteRow'], $this->q("SELECT * FROM quotes $sql ORDER BY id DESC LIMIT ? OFFSET ?", ...array_merge($b, [$size, ($page - 1) * $size])));
    $counts = [];
    foreach ($this->q('SELECT status, count(*) AS n FROM quotes GROUP BY status') as $r) $counts[$r['status']] = (int) $r['n'];
    return ['items' => $items, 'total' => $total, 'page' => $page, 'pages' => (int) ceil($total / $size), 'counts' => (object) $counts];
  }
  public function updateQuote($id, array $patch, string $user): array {
    $it = $this->one('SELECT * FROM quotes WHERE id=?', (int) $id);
    if (!$it) return ['error' => 'Cotización no encontrada.'];
    $status = array_key_exists('status', $patch) && $patch['status'] !== null ? (string) $patch['status'] : $it['status'];
    if (!in_array($status, ['nueva', 'contactado', 'enviada', 'aceptada', 'rechazada', 'spam'], true)) return ['error' => 'Estado no válido.'];
    $fin = $it['final_total'] !== null ? $it['final_total'] + 0 : null;
    if (array_key_exists('finalTotal', $patch)) {
      $v = $patch['finalTotal'];
      if ($v === '' || $v === null) $fin = null;
      else { if (!is_numeric($v) || $v < 0) return ['error' => 'El precio final no es válido.']; $fin = $v + 0; }
    }
    $note = array_key_exists('adminNote', $patch) ? el_clean($patch['adminNote'], 3000) : $it['admin_note'];
    $this->exec('UPDATE quotes SET status=?, final_total=?, admin_note=? WHERE id=?', $status, $fin === null ? null : (float) $fin, $note, (int) $it['id']);
    $this->log($user, 'cotización actualizada', $it['number'] . ' · ' . $status . ($fin !== null ? ' · ' . $fin : ''));
    return ['ok' => true, 'item' => $this->getQuote($it['id'])];
  }
  public function setQuoteEmail($id, array $o = []): void {
    $it = $this->one('SELECT * FROM quotes WHERE id=?', (int) $id);
    if (!$it) return;
    $sent = !empty($o['sent']); $final = !empty($o['final']);
    $this->exec("UPDATE quotes SET email_status=?, email_error=?, sent_at=CASE WHEN ? THEN ? ELSE sent_at END, status=CASE WHEN ? AND status IN ('nueva','contactado') THEN 'enviada' ELSE status END WHERE id=?", el_clean($o['status'] ?? '', 20), el_clean($o['error'] ?? '', 300), $sent ? 1 : 0, el_now(), ($final && $sent) ? 1 : 0, (int) $it['id']);
  }
  public function deleteQuote($id, string $user): array { $it = $this->one('SELECT number FROM quotes WHERE id=?', (int) $id); $this->exec('DELETE FROM quotes WHERE id=?', (int) $id); $this->log($user, 'cotización eliminada', $it['number'] ?? (string) $id); return ['ok' => true]; }
  public function quoteStats(): array {
    $t = el_now();
    $row = $this->one("SELECT count(*) AS n, sum(CASE WHEN status='aceptada' THEN 1 ELSE 0 END) AS won FROM quotes WHERE created>? AND status<>'spam'", $t - 30 * DAY_MS) ?? [];
    return ['last30' => ['n' => (int) ($row['n'] ?? 0), 'won' => $row['won'] !== null ? (int) $row['won'] : null], 'total' => (int) $this->one("SELECT count(*) AS n FROM quotes WHERE status<>'spam'")['n'], 'pending' => (int) $this->one("SELECT count(*) AS n FROM quotes WHERE status='nueva'")['n']];
  }

  /* ---------- escudo anti-spam ---------- */
  private function guardKey(): string {
    $k = $this->getKV('guard:secret');
    if (!$k) { $k = el_random_token(32); $this->setKV('guard:secret', $k); }
    return (string) $k;
  }
  public function guardIssue(string $form, $difficulty, string $ip): array {
    if ($ip !== '' && !$this->hit("gi:$ip", 120, 3600000)) return ['error' => 'Demasiadas solicitudes. Espera unos minutos.'];
    if (random_int(1, 100) <= 3) $this->exec("DELETE FROM attempts WHERE (key LIKE 'g:%' OR key LIKE 'gi:%' OR key LIKE 'dup:%' OR key LIKE 't:%') AND first<?", el_now() - DAY_MS);
    return el_guard_issue($this->guardKey(), $form, $difficulty);
  }
  public function guardVerify(string $form, string $token): array {
    $r = el_guard_verify($this->guardKey(), $form, $token);
    if (in_array($r['status'], ['ok', 'expired'], true) && !$this->hit('g:' . $r['salt'], 1, EL_GUARD_TTL + DAY_MS)) return ['status' => 'reused'];
    return ['status' => $r['status'], 'ageMs' => $r['ageMs'] ?? 0];
  }
  public function isSeen(string $key): bool { return (bool) $this->one('SELECT key FROM attempts WHERE key=? AND first>?', "dup:$key", el_now() - DAY_MS); }
  public function markSeen(string $key): void { $this->exec('INSERT OR REPLACE INTO attempts (key,count,first,locked_until) VALUES (?,?,?,0)', "dup:$key", 1, el_now()); }
  public function turnstileSecret(): string { return (string) ($this->getKV('antispam:turnstile') ?? ''); }
  public function setTurnstileSecret(string $secret, string $user): array {
    $v = el_clean($secret, 200);
    if ($v !== '' && !preg_match('/^[\w.-]{20,200}$/', $v)) return ['error' => 'La clave secreta de Turnstile no tiene un formato válido.'];
    if ($v !== '') $this->setKV('antispam:turnstile', $v); else $this->delKV('antispam:turnstile');
    $this->log($user, $v !== '' ? 'clave de Turnstile guardada' : 'clave de Turnstile eliminada');
    return ['ok' => true, 'turnstile' => $v !== ''];
  }
  public function recordSpam(array $e): void {
    $reasons = (array) ($e['reasons'] ?? []);
    $this->exec('INSERT INTO spamstats (day,form,action,reason,count) VALUES (?,?,?,?,1) ON CONFLICT(day,form,action,reason) DO UPDATE SET count=count+1', gmdate('Y-m-d'), el_clean($e['form'] ?? '', 20), el_clean($e['action'] ?? '', 10), el_clean($reasons[0] ?? '', 40));
    $this->exec('INSERT INTO spamlog (ts,form,action,reasons,ip,email,sample) VALUES (?,?,?,?,?,?,?)', el_now(), el_clean($e['form'] ?? '', 20), el_clean($e['action'] ?? '', 10), el_clean(implode(',', $reasons), 200), el_clean($e['ip'] ?? '', 64), el_clean($e['email'] ?? '', 160), el_clean($e['sample'] ?? '', 300));
    $this->exec('DELETE FROM spamlog WHERE id NOT IN (SELECT id FROM spamlog ORDER BY id DESC LIMIT 500)');
  }
  public function spamStats($days = 30): array {
    $days = min(365, max(1, (int) $days ?: 30));
    $since = gmdate('Y-m-d', intdiv(el_now() - ($days - 1) * DAY_MS, 1000));
    return [
      'days' => $days,
      'byDay' => $this->q('SELECT day, action, sum(count) AS n FROM spamstats WHERE day>=? GROUP BY day, action ORDER BY day', $since),
      'byForm' => $this->q('SELECT form, action, sum(count) AS n FROM spamstats WHERE day>=? GROUP BY form, action', $since),
      'byReason' => $this->q('SELECT reason, sum(count) AS n FROM spamstats WHERE day>=? GROUP BY reason ORDER BY n DESC', $since),
      'log' => $this->q('SELECT * FROM spamlog ORDER BY id DESC LIMIT 150'),
      'turnstile' => $this->turnstileSecret() !== '',
    ];
  }
  public function clearSpamLog(string $user): array { $this->exec('DELETE FROM spamlog'); $this->log($user, 'registro anti-spam vaciado'); return ['ok' => true]; }

  public function listAudit(): array { return $this->q('SELECT * FROM audit ORDER BY id DESC LIMIT 100'); }

  /* ---------- Mailing: plantillas, contactos, campañas y cola de envío ---------- */
  public function mailTemplates(): array { $t = $this->getKV('mail:templates'); return is_array($t) ? $t : []; }
  public function setMailTemplates($t, string $user): array {
    $out = [];
    try { foreach (MAIL_TEMPLATE_KEYS as $k) if (is_array($t[$k] ?? null) && !empty($t[$k]['blocks'])) $out[$k] = mail_clean_design($t[$k]); } catch (Throwable $e) { return ['error' => $e->getMessage()]; }
    $this->setKV('mail:templates', (object) $out);
    $this->log($user, 'plantillas de correo guardadas', implode(', ', array_keys($out)) ?: 'diseño integrado');
    return ['ok' => true, 'templates' => (object) $out];
  }
  public function mailSecret(): string { $k = $this->getKV('mail:secret'); if (!$k) { $k = bin2hex(random_bytes(24)); $this->setKV('mail:secret', $k); } return (string) $k; }
  public function mailSync(): void {
    $now = el_now();
    $up = function (string $src, string $sql) {
      $this->db->exec("INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) $sql
        ON CONFLICT(email) DO UPDATE SET name=CASE WHEN coalesce(mail_contacts.name,'')='' THEN excluded.name ELSE mail_contacts.name END,
        sources=CASE WHEN instr(mail_contacts.sources, ',$src,')>0 THEN mail_contacts.sources ELSE mail_contacts.sources || '$src,' END");
    };
    $up('cotizador', "SELECT lower(trim(email)), max(coalesce(name,'')), ',cotizador,', ',', min(created), $now, 0 FROM quotes WHERE coalesce(status,'')<>'spam' AND email LIKE '%_@_%._%' GROUP BY lower(trim(email))");
    $up('contacto', "SELECT lower(trim(email)), max(coalesce(name,'')), ',contacto,', ',', min(created), $now, 0 FROM messages WHERE coalesce(status,'')<>'spam' AND email LIKE '%_@_%._%' GROUP BY lower(trim(email))");
    $up('comentarios', "SELECT lower(trim(email)), max(coalesce(name,'')), ',comentarios,', ',', min(created), $now, 0 FROM comments WHERE coalesce(status,'')<>'spam' AND coalesce(admin,0)=0 AND email LIKE '%_@_%._%' GROUP BY lower(trim(email))");
  }
  private function mailWhere(array $f): array {
    $w = []; $b = [];
    if (!empty($f['q'])) { $w[] = '(email LIKE ? OR name LIKE ? OR tags LIKE ?)'; $l = '%' . el_clean($f['q'], 80) . '%'; array_push($b, $l, $l, $l); }
    if (($f['status'] ?? '') === 'activos') $w[] = 'unsub=0'; elseif (($f['status'] ?? '') === 'baja') $w[] = 'unsub>0';
    $sources = array_values(array_filter((array) ($f['sources'] ?? (!empty($f['source']) ? [$f['source']] : [])), fn($x) => isset(MAIL_SOURCES[$x])));
    if ($sources) { $w[] = '(' . implode(' OR ', array_fill(0, count($sources), 'sources LIKE ?')) . ')'; foreach ($sources as $x) $b[] = "%,$x,%"; }
    $tags = array_values(array_filter(array_map(fn($x) => mb_strtolower(el_clean($x, 40)), (array) ($f['tags'] ?? (!empty($f['tag']) ? [$f['tag']] : [])))));
    if ($tags) { $w[] = '(' . implode(' OR ', array_fill(0, count($tags), 'tags LIKE ?')) . ')'; foreach ($tags as $x) $b[] = "%,$x,%"; }
    return [$w ? 'WHERE ' . implode(' AND ', $w) : '', $b];
  }
  public function mailContacts(array $f): array {
    $this->mailSync();
    [$sql, $b] = $this->mailWhere($f);
    $per = !empty($f['all']) ? 20000 : 50;
    $page = max(1, (int) ($f['page'] ?? 1));
    $total = (int) $this->one("SELECT count(*) AS n FROM mail_contacts $sql", ...$b)['n'];
    $items = $this->q("SELECT * FROM mail_contacts $sql ORDER BY updated DESC, email LIMIT ? OFFSET ?", ...array_merge($b, [$per, ($page - 1) * $per]));
    $counts = ['all' => (int) $this->one('SELECT count(*) AS n FROM mail_contacts')['n'], 'activos' => (int) $this->one('SELECT count(*) AS n FROM mail_contacts WHERE unsub=0')['n'], 'baja' => (int) $this->one('SELECT count(*) AS n FROM mail_contacts WHERE unsub>0')['n'], 'sources' => []];
    foreach (array_keys(MAIL_SOURCES) as $k) $counts['sources'][$k] = (int) $this->one('SELECT count(*) AS n FROM mail_contacts WHERE unsub=0 AND sources LIKE ?', "%,$k,%")['n'];
    $tags = [];
    foreach ($this->q("SELECT tags FROM mail_contacts WHERE tags<>','") as $r) foreach (array_filter(explode(',', (string) $r['tags'])) as $t) $tags[$t] = ($tags[$t] ?? 0) + 1;
    return ['items' => $items, 'total' => $total, 'page' => $page, 'per' => $per, 'counts' => $counts, 'tags' => (object) $tags];
  }
  private function normTags($t): string {
    $a = array_values(array_filter(array_map(fn($x) => str_replace(',', '', mb_strtolower(el_clean($x, 40))), is_array($t) ? $t : preg_split('/[,;]+/', (string) $t))));
    $a = array_slice(array_values(array_unique($a)), 0, 20);
    return ',' . implode(',', $a) . ($a ? ',' : '');
  }
  public function mailContactSave(array $b, string $user, string $source = 'manual'): array {
    $email = mb_strtolower(el_clean($b['email'] ?? '', 200));
    if (!el_is_email($email)) return ['error' => 'Correo no válido.'];
    $prev = $this->one('SELECT * FROM mail_contacts WHERE email=?', $email);
    $tags = array_key_exists('tags', $b) ? $this->normTags($b['tags']) : ($prev ? $prev['tags'] : ',');
    $name = array_key_exists('name', $b) ? el_clean($b['name'], 120) : ($prev ? $prev['name'] : '');
    $unsub = !array_key_exists('unsub', $b) ? ($prev ? (int) $prev['unsub'] : 0) : (!empty($b['unsub']) ? (($prev && $prev['unsub']) ? (int) $prev['unsub'] : el_now()) : 0);
    if ($prev) $this->exec('UPDATE mail_contacts SET name=?, tags=?, unsub=?, updated=? WHERE email=?', $name, $tags, $unsub, el_now(), $email);
    else $this->exec('INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) VALUES (?,?,?,?,?,?,?)', $email, $name, ",$source,", $tags, el_now(), el_now(), $unsub);
    if ($user) $this->log($user, $prev ? 'contacto de mailing editado' : 'contacto de mailing añadido', $email);
    return ['ok' => true, 'item' => $this->one('SELECT * FROM mail_contacts WHERE email=?', $email)];
  }
  public function mailImport($rows, $tags, string $user): array {
    $added = 0; $updated = 0; $invalid = 0;
    $this->db->beginTransaction();
    foreach (array_slice(is_array($rows) ? $rows : [], 0, 5000) as $r) {
      $email = mb_strtolower(el_clean($r['email'] ?? '', 200));
      if (!el_is_email($email)) { $invalid++; continue; }
      $prev = $this->one('SELECT * FROM mail_contacts WHERE email=?', $email);
      $t = $this->normTags(array_merge($prev ? explode(',', (string) $prev['tags']) : [], preg_split('/[,;|]+/', (string) ($r['tags'] ?? '')), preg_split('/[,;]+/', (string) $tags)));
      if ($prev) { $this->exec("UPDATE mail_contacts SET name=CASE WHEN coalesce(name,'')='' THEN ? ELSE name END, tags=?, sources=CASE WHEN instr(sources, ',importado,')>0 THEN sources ELSE sources || 'importado,' END, updated=? WHERE email=?", el_clean($r['name'] ?? '', 120), $t, el_now(), $email); $updated++; }
      else { $this->exec('INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) VALUES (?,?,?,?,?,?,0)', $email, el_clean($r['name'] ?? '', 120), ',importado,', $t, el_now(), el_now()); $added++; }
    }
    $this->db->commit();
    $this->log($user, 'contactos importados', "$added nuevos, $updated actualizados");
    return ['ok' => true, 'added' => $added, 'updated' => $updated, 'invalid' => $invalid];
  }
  public function mailContactDelete(string $email, string $user): array { $this->exec('DELETE FROM mail_contacts WHERE email=?', mb_strtolower($email)); $this->log($user, 'contacto de mailing eliminado', $email); return ['ok' => true]; }
  public function mailUnsubscribe(string $email): array {
    $e = mb_strtolower(el_clean($email, 200));
    if (!el_is_email($e)) return ['ok' => false];
    if ($this->one('SELECT email FROM mail_contacts WHERE email=?', $e)) $this->exec('UPDATE mail_contacts SET unsub=?, updated=? WHERE email=? AND unsub=0', el_now(), el_now(), $e);
    else $this->exec('INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) VALUES (?,?,?,?,?,?,?)', $e, '', ',', ',', el_now(), el_now(), el_now());
    $this->exec("UPDATE mail_queue SET status='omitido', error='Se dio de baja' WHERE email=? AND status='pendiente'", $e);
    return ['ok' => true];
  }
  public function mailOpen(int $id): void {
    $r = $this->one('SELECT id,campaign,opened FROM mail_queue WHERE id=?', $id);
    if (!$r || $r['opened']) return;
    $this->exec('UPDATE mail_queue SET opened=? WHERE id=?', el_now(), $r['id']);
    $this->exec('UPDATE mail_campaigns SET opens=opens+1 WHERE id=?', $r['campaign']);
  }
  public function mailCampaigns(): array { return $this->q('SELECT id,name,subject,status,created,updated,started,finished,total,sent,failed,opens,author,last_error,segment FROM mail_campaigns ORDER BY id DESC LIMIT 200'); }
  public function mailCampaign($id): ?array { return $this->one('SELECT * FROM mail_campaigns WHERE id=?', (int) $id); }
  public function mailCampaignSave($id, array $b, string $user): array {
    $prev = $id ? $this->mailCampaign($id) : null;
    if ($id && !$prev) return ['error' => 'Campaña no encontrada.'];
    if ($prev && in_array($prev['status'], ['enviando', 'enviada'], true)) return ['error' => 'Esta campaña ya se envió o se está enviando. Duplícala para hacer cambios.'];
    try { $d = mail_clean_design(array_merge(is_array($b['design'] ?? null) ? $b['design'] : [], ['subject' => $b['subject'] ?? '', 'preheader' => $b['preheader'] ?? ''])); } catch (Throwable $e) { return ['error' => $e->getMessage()]; }
    $name = el_clean($b['name'] ?? '', 120) ?: (el_clean($b['subject'] ?? '', 120) ?: 'Campaña sin título');
    $segment = el_json(is_array($b['segment'] ?? null) ? $b['segment'] : (object) []);
    $fields = [$name, $d['subject'], $d['preheader'], el_json(['style' => $d['style'], 'blocks' => $d['blocks']]), $d['html'], $segment, el_clean($b['from_name'] ?? '', 60), el_now()];
    if ($prev) $this->exec('UPDATE mail_campaigns SET name=?, subject=?, preheader=?, design=?, html=?, segment=?, from_name=?, updated=? WHERE id=?', ...array_merge($fields, [$prev['id']]));
    else $this->exec("INSERT INTO mail_campaigns (name,subject,preheader,design,html,segment,from_name,updated,created,author,status) VALUES (?,?,?,?,?,?,?,?,?,?,'borrador')", ...array_merge($fields, [el_now(), el_clean($user, 120)]));
    $row = $prev ? $this->mailCampaign($prev['id']) : $this->one('SELECT * FROM mail_campaigns ORDER BY id DESC LIMIT 1');
    if (!$prev) $this->log($user, 'campaña creada', $name);
    return ['ok' => true, 'item' => $row];
  }
  public function mailCampaignDuplicate($id, string $user): array {
    $c = $this->mailCampaign($id);
    if (!$c) return ['error' => 'Campaña no encontrada.'];
    $this->exec("INSERT INTO mail_campaigns (name,subject,preheader,design,html,segment,from_name,updated,created,author,status) VALUES (?,?,?,?,?,?,?,?,?,?,'borrador')", mb_substr($c['name'] . ' (copia)', 0, 120), $c['subject'], $c['preheader'], $c['design'], $c['html'], $c['segment'], $c['from_name'] ?? '', el_now(), el_now(), el_clean($user, 120));
    return ['ok' => true, 'item' => $this->one('SELECT * FROM mail_campaigns ORDER BY id DESC LIMIT 1')];
  }
  public function mailCampaignDelete($id, string $user): array {
    $c = $this->mailCampaign($id);
    if (!$c) return ['ok' => true];
    $this->exec('DELETE FROM mail_queue WHERE campaign=?', $c['id']);
    $this->exec('DELETE FROM mail_campaigns WHERE id=?', $c['id']);
    $this->log($user, 'campaña eliminada', $c['name']);
    return ['ok' => true];
  }
  private function segmentFilter($s): ?array {
    $s = is_array($s) ? $s : [];
    if (empty($s['all']) && empty($s['sources']) && empty($s['tags'])) return null;
    return ['status' => 'activos', 'sources' => !empty($s['all']) ? [] : (array) ($s['sources'] ?? []), 'tags' => (array) ($s['tags'] ?? [])];
  }
  public function mailAudience($segment): array {
    $this->mailSync();
    $f = $this->segmentFilter($segment);
    if (!$f) return ['count' => 0];
    [$sql, $b] = $this->mailWhere($f);
    return ['count' => (int) $this->one("SELECT count(*) AS n FROM mail_contacts $sql", ...$b)['n']];
  }
  public function mailCampaignStart($id, $segment, string $origin, string $user): array {
    $c = $this->mailCampaign($id);
    if (!$c) return ['error' => 'Campaña no encontrada.'];
    if ($c['status'] !== 'borrador') return ['error' => 'La campaña ya se envió.'];
    if (!$c['subject']) return ['error' => 'Escribe el asunto antes de enviar.'];
    $s = is_array($segment) ? $segment : (json_decode((string) $c['segment'], true) ?: []);
    $f = $this->segmentFilter($s);
    if (!$f) return ['error' => 'Elige a quién enviar (origen o etiquetas).'];
    $this->mailSync();
    [$sql, $b] = $this->mailWhere($f);
    $list = $this->q("SELECT email,name FROM mail_contacts $sql LIMIT 20000", ...$b);
    if (!$list) return ['error' => 'No hay destinatarios activos en ese segmento.'];
    $this->db->beginTransaction();
    foreach ($list as $r) $this->exec("INSERT OR IGNORE INTO mail_queue (campaign,email,name,status,ts) VALUES (?,?,?,'pendiente',?)", $c['id'], $r['email'], $r['name'] ?? '', el_now());
    $this->exec("UPDATE mail_campaigns SET status='enviando', segment=?, started=?, total=?, origin=?, last_error='' WHERE id=?", el_json($s), el_now(), count($list), $origin, $c['id']);
    $this->db->commit();
    $this->log($user, 'campaña enviada', $c['name'] . ' → ' . count($list));
    return ['ok' => true, 'total' => count($list)];
  }
  public function mailCampaignPause($id, bool $pause, string $user): array {
    $c = $this->mailCampaign($id);
    if (!$c) return ['error' => 'Campaña no encontrada.'];
    if ($pause && $c['status'] === 'enviando') $this->exec("UPDATE mail_campaigns SET status='pausada' WHERE id=?", $c['id']);
    if (!$pause && $c['status'] === 'pausada') $this->exec("UPDATE mail_campaigns SET status='enviando', last_error='' WHERE id=?", $c['id']);
    $this->log($user, $pause ? 'campaña pausada' : 'campaña reanudada', $c['name']);
    return ['ok' => true, 'item' => $this->mailCampaign($c['id'])];
  }
  public function mailRecipients($id, string $status = ''): array {
    return $status ? $this->q('SELECT id,email,name,status,error,ts,opened FROM mail_queue WHERE campaign=? AND status=? ORDER BY id LIMIT 1000', (int) $id, $status)
      : $this->q('SELECT id,email,name,status,error,ts,opened FROM mail_queue WHERE campaign=? ORDER BY id LIMIT 1000', (int) $id);
  }
  public function mailSending(): bool { return (bool) $this->one("SELECT id FROM mail_campaigns WHERE status='enviando' LIMIT 1"); }
  /* Envía el siguiente lote (lo llaman la pantalla de Mailing, el cron y las visitas) */
  public function mailTick($C, string $fallbackOrigin): array {
    $t = el_now();
    $this->exec("UPDATE mail_queue SET status='pendiente' WHERE status='enviando' AND ts<?", $t - 120000);
    $c = $this->one("SELECT * FROM mail_campaigns WHERE status='enviando' ORDER BY started LIMIT 1");
    if (!$c) return ['ok' => true, 'idle' => true];
    $max = el_config('RESEND_API_KEY') ? MAIL_BATCH : 15;
    $rows = $this->q("SELECT id,email,name FROM mail_queue WHERE campaign=? AND status='pendiente' ORDER BY id LIMIT ?", $c['id'], $max);
    if ($rows) {
      $ids = array_column($rows, 'id');
      $this->exec('UPDATE mail_queue SET status=\'enviando\', ts=? WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $t, ...$ids);
      $off = array_flip(array_column($this->q('SELECT email FROM mail_contacts WHERE unsub>0 AND email IN (' . implode(',', array_fill(0, count($rows), '?')) . ')', ...array_column($rows, 'email')), 'email'));
      $secret = $this->mailSecret();
      $go = array_values(array_filter($rows, fn($r) => !isset($off[$r['email']])));
      $mails = array_map(fn($r) => mail_campaign_mail($C, $c, $r, ($c['origin'] ?? '') ?: $fallbackOrigin, $secret), $go);
      $res = mail_send_batch($mails, (string) ($C['settings']['email'] ?? ''));
      $i = 0;
      foreach ($rows as $r) {
        if (isset($off[$r['email']])) { $this->exec("UPDATE mail_queue SET status='omitido', error='Se dio de baja', ts=? WHERE id=?", el_now(), $r['id']); continue; }
        $one = $res['ok'] ? ($res['results'][$i] ?? ['ok' => true]) : $res;
        $i++;
        if (!empty($one['ok'])) $this->exec("UPDATE mail_queue SET status='enviado', error='', ts=? WHERE id=?", el_now(), $r['id']);
        elseif (in_array($one['status'] ?? '', ['sin-clave', 'limite'], true)) $this->exec("UPDATE mail_queue SET status='pendiente', ts=? WHERE id=?", el_now(), $r['id']);
        else $this->exec("UPDATE mail_queue SET status='error', error=?, ts=? WHERE id=?", el_clean($one['error'] ?? '', 300), el_now(), $r['id']);
      }
      if (($res['status'] ?? '') === 'sin-clave') $this->exec("UPDATE mail_campaigns SET status='pausada', last_error=? WHERE id=?", $res['error'], $c['id']);
      elseif (!$res['ok']) $this->exec('UPDATE mail_campaigns SET last_error=? WHERE id=?', el_clean($res['error'] ?? '', 300), $c['id']);
    }
    $n = fn($st) => (int) $this->one('SELECT count(*) AS n FROM mail_queue WHERE campaign=? AND status=?', $c['id'], $st)['n'];
    $pending = $n('pendiente') + $n('enviando');
    $this->exec('UPDATE mail_campaigns SET sent=?, failed=?, updated=? WHERE id=?', $n('enviado'), $n('error'), el_now(), $c['id']);
    if (!$pending) $this->exec("UPDATE mail_campaigns SET status='enviada', finished=? WHERE id=? AND status='enviando'", el_now(), $c['id']);
    return ['ok' => true, 'item' => $this->mailCampaign($c['id']), 'pending' => $pending];
  }
}
