/* Elemente CMS — almacenamiento (Durable Object con SQLite).
   Un único objeto "main" guarda contenido, revisiones, usuarios, sesiones,
   medios, comentarios, mensajes, estadísticas y auditoría. No requiere crear
   bases de datos en Cloudflare: se aprovisiona solo al desplegar. */
import { DurableObject } from 'cloudflare:workers';
import DEFAULT_CONTENT from '../src/content.json';
import { upgradeContent } from '../src/site/upgrade.js';
import { ingest, checkLinks, sendDigest, tagsFor, trendsSig, DEFAULT_ORIGIN } from './news.js';
import { hashPassword, newSalt, randomId, randomToken, sha256, safeEqual, recoveryCode, PBKDF2_ITER } from './crypto.js';
import { issueGuard, verifyGuard, GUARD_TTL } from './guard.js';
import { MAIL_SOURCES, TEMPLATE_KEYS, BATCH, cleanDesign, campaignMail, sendBatch } from './mailing.js';

/* Super usuario inicial. La contraseña solo existe como hash PBKDF2. */
const SEED_ADMIN = {
  email: 'elemente.digital@gmail.com',
  name: 'Elemente',
  salt: '7h54qtqYi888/MEsz2wnYQ==',
  hash: '66fHKJhMfv+sl11KGlEIe91lEOMH8ZxcQ/AsuTpxxm0=',
};
/* Restablecimiento único de la contraseña del superadministrador, pedido por el propietario.
   Se aplica una sola vez (marca en kv): si después cambias la contraseña, no se vuelve a tocar. */
const ADMIN_RESET = { key: 'maint:admin-reset-2026-12', salt: SEED_ADMIN.salt, hash: SEED_ADMIN.hash };

export const PERMISSIONS = {
  content: 'Editar contenido (páginas, servicios, artículos, constructor)',
  design: 'Apariencia (colores, tipografía, botones, efectos, CSS)',
  settings: 'Ajustes del sitio (menús, contacto, SEO, pie de página)',
  media: 'Biblioteca de medios',
  publish: 'Publicar cambios en el sitio',
  comments: 'Moderar comentarios',
  messages: 'Ver mensajes del formulario',
  backups: 'Copias de seguridad y revisiones',
  news: 'Radar de noticias (fuentes, moderación y resumen diario)',
  quotes: 'Cotizador (precios, cotizaciones recibidas y envío al cliente)',
  mailing: 'Mailing (plantillas de correo, contactos y campañas)',
};
const DEFAULT_ROLES = {
  superadmin: { label: 'Super administrador', perms: Object.keys(PERMISSIONS), locked: true },
  admin: { label: 'Administrador', perms: Object.keys(PERMISSIONS) },
  editor: { label: 'Editor', perms: ['content', 'media', 'comments', 'news'] },
  ventas: { label: 'Ventas', perms: ['quotes', 'messages'] },
  moderador: { label: 'Moderador', perms: ['comments', 'messages'] },
};

const DAY = 86400000;
const MAX_CONTENT = 2_000_000;
const CHUNK = 1_000_000;
const now = () => Date.now();
const clean = (s, max = 500) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || ''));

export class CmsStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => this.migrate());
  }

  /* ---------- infraestructura ---------- */
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  one(query, ...b) { return this.sql.exec(query, ...b).toArray()[0] || null; }
  getKV(k) { const r = this.one('SELECT v FROM kv WHERE k=?', k); return r ? JSON.parse(r.v) : null; }
  delKV(k) { this.sql.exec('DELETE FROM kv WHERE k=?', k); }
  setKV(k, v) { this.sql.exec('INSERT INTO kv (k,v,updated) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated=excluded.updated', k, JSON.stringify(v), now()); }

  async migrate() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated INTEGER);
      CREATE TABLE IF NOT EXISTS revisions (id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER, author TEXT, note TEXT, version INTEGER, content TEXT);
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, role TEXT, hash TEXT, salt TEXT, iter INTEGER, created INTEGER, last_login INTEGER, must_change INTEGER DEFAULT 0, recovery TEXT, active INTEGER DEFAULT 1);
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created INTEGER, expires INTEGER, ip TEXT, ua TEXT, last_seen INTEGER);
      CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER, first INTEGER, locked_until INTEGER);
      CREATE TABLE IF NOT EXISTS resets (token_hash TEXT PRIMARY KEY, user_id TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, width INTEGER, height INTEGER, alt TEXT, created INTEGER, chunks INTEGER, author TEXT);
      CREATE TABLE IF NOT EXISTS media_chunks (id TEXT, idx INTEGER, data BLOB, PRIMARY KEY (id, idx));
      CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, slug TEXT, name TEXT, email TEXT, body TEXT, status TEXT, created INTEGER, ip TEXT, parent TEXT, admin INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS comments_slug ON comments(slug, status);
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, created INTEGER, name TEXT, email TEXT, company TEXT, phone TEXT, service TEXT, body TEXT, status TEXT, ip TEXT);
      CREATE TABLE IF NOT EXISTS views (day TEXT, path TEXT, count INTEGER, PRIMARY KEY (day, path));
      CREATE TABLE IF NOT EXISTS traffic (day TEXT, dim TEXT, k TEXT, count INTEGER, PRIMARY KEY (day, dim, k));
      CREATE TABLE IF NOT EXISTS spamlog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, form TEXT, action TEXT, reasons TEXT, ip TEXT, email TEXT, sample TEXT);
      CREATE TABLE IF NOT EXISTS spamstats (day TEXT, form TEXT, action TEXT, reason TEXT, count INTEGER, PRIMARY KEY (day, form, action, reason));
      CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, user TEXT, action TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS news (id TEXT PRIMARY KEY, url TEXT, title TEXT, summary TEXT, image TEXT, published INTEGER, fetched INTEGER, source TEXT, source_name TEXT, network TEXT, lang TEXT, categories TEXT, type TEXT, level TEXT, free INTEGER DEFAULT 0, score INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, status TEXT DEFAULT 'visible', checked INTEGER DEFAULT 0, http INTEGER DEFAULT 0, manual INTEGER DEFAULT 0, tnorm TEXT, search TEXT);
      CREATE INDEX IF NOT EXISTS news_pub ON news(status, published);
      CREATE TABLE IF NOT EXISTS news_sources (id TEXT PRIMARY KEY, ok INTEGER, fetched INTEGER, found INTEGER, added INTEGER, error TEXT, total INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, boost INTEGER DEFAULT 0, fails INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT, created INTEGER, name TEXT, email TEXT, phone TEXT, company TEXT, message TEXT, answers TEXT, result TEXT, status TEXT DEFAULT 'nueva', final_total REAL, admin_note TEXT, email_status TEXT, email_error TEXT, sent_at INTEGER, ip TEXT);
      CREATE INDEX IF NOT EXISTS quotes_created ON quotes(created);
      CREATE TABLE IF NOT EXISTS digests (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, recipients TEXT, status TEXT, error TEXT, count INTEGER, subject TEXT, html TEXT);
      CREATE TABLE IF NOT EXISTS mail_contacts (email TEXT PRIMARY KEY, name TEXT DEFAULT '', sources TEXT DEFAULT ',', tags TEXT DEFAULT ',', created INTEGER, updated INTEGER, unsub INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS mail_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, subject TEXT, preheader TEXT, design TEXT, html TEXT, segment TEXT, from_name TEXT DEFAULT '', status TEXT DEFAULT 'borrador', created INTEGER, updated INTEGER, started INTEGER, finished INTEGER, total INTEGER DEFAULT 0, sent INTEGER DEFAULT 0, failed INTEGER DEFAULT 0, opens INTEGER DEFAULT 0, author TEXT, origin TEXT DEFAULT '', last_error TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS mail_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign INTEGER, email TEXT, name TEXT, status TEXT DEFAULT 'pendiente', error TEXT DEFAULT '', ts INTEGER, opened INTEGER DEFAULT 0, UNIQUE (campaign, email));
      CREATE INDEX IF NOT EXISTS mail_queue_st ON mail_queue(campaign, status);
    `);
    /* columnas añadidas en versiones posteriores */
    const addCols = (table, cols) => {
      const have = new Set(this.q(`PRAGMA table_info(${table})`).map((c) => c.name));
      for (const [name, def] of cols) if (!have.has(name)) this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
    };
    addCols('news', [['embed', "TEXT DEFAULT ''"], ['discuss', "TEXT DEFAULT ''"], ['comments', 'INTEGER DEFAULT 0'], ['tags', "TEXT DEFAULT ''"]]);
    addCols('news_sources', [['orig', "TEXT DEFAULT ''"], ['resolved', "TEXT DEFAULT ''"]]);
    if (!this.one('SELECT id FROM users LIMIT 1')) {
      this.sql.exec('INSERT INTO users (id,email,name,role,hash,salt,iter,created,must_change,active) VALUES (?,?,?,?,?,?,?,?,1,1)',
        randomId(), SEED_ADMIN.email, SEED_ADMIN.name, 'superadmin', SEED_ADMIN.hash, SEED_ADMIN.salt, PBKDF2_ITER, now());
    }
    if (!this.getKV('content:published')) {
      this.setKV('content:published', { content: DEFAULT_CONTENT, version: 1, updated: now(), by: 'sistema' });
      this.setKV('content:draft', { content: DEFAULT_CONTENT, version: 1, updated: now(), by: 'sistema' });
    }
    if (!this.getKV('roles')) this.setKV('roles', DEFAULT_ROLES);
    /* El permiso «mailing» llega al rol administrador una sola vez */
    if (!this.getKV('maint:perm-mailing')) {
      const roles = this.getKV('roles') || {};
      if (roles.admin && !(roles.admin.perms || []).includes('mailing')) roles.admin.perms = [...(roles.admin.perms || []), 'mailing'];
      this.setKV('roles', roles);
      this.setKV('maint:perm-mailing', { ts: now() });
    }
    /* El permiso «quotes» llega a los roles ya guardados (administrador) una sola vez */
    if (!this.getKV('maint:perm-quotes')) {
      const roles = this.getKV('roles') || {};
      if (roles.admin && !(roles.admin.perms || []).includes('quotes')) roles.admin.perms = [...(roles.admin.perms || []), 'quotes'];
      this.setKV('roles', roles);
      this.setKV('maint:perm-quotes', { ts: now() });
    }
    if (!this.getKV(ADMIN_RESET.key)) {
      let u = this.one('SELECT id FROM users WHERE lower(email)=?', SEED_ADMIN.email);
      if (!u) {
        /* si se cambió el correo del superadministrador, se le devuelve el correo original */
        u = this.one("SELECT id FROM users WHERE role='superadmin' ORDER BY created LIMIT 1");
        if (u) this.sql.exec('UPDATE users SET email=? WHERE id=?', SEED_ADMIN.email, u.id);
      }
      if (u) this.sql.exec("UPDATE users SET hash=?, salt=?, iter=?, must_change=0, active=1, role='superadmin' WHERE id=?", ADMIN_RESET.hash, ADMIN_RESET.salt, PBKDF2_ITER, u.id);
      this.sql.exec("DELETE FROM attempts WHERE key LIKE 'login%'");
      this.setKV(ADMIN_RESET.key, { ts: now() });
      this.log('sistema', 'contraseña del superadministrador restablecida', SEED_ADMIN.email);
    }
    /* Radar de noticias: alarma que se reprograma sola (cada hora + correo de las 10:00 de Ecuador) */
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 60000);
    /* Aplica las novedades de cada versión al contenido ya guardado */
    for (const key of ['content:published', 'content:draft']) {
      const rec = this.getKV(key);
      if (rec && Number((rec.content.meta || {}).rev || 2) < Number(DEFAULT_CONTENT.meta.rev || 2)) {
        /* copia de seguridad del sitio publicado antes de cada actualización de contenido */
        if (key === 'content:published') this.sql.exec('INSERT INTO revisions (created,author,note,version,content) VALUES (?,?,?,?,?)', now(), 'sistema', `Copia automática antes de actualizar el contenido a la versión ${DEFAULT_CONTENT.meta.rev}`, rec.version || 0, JSON.stringify(rec.content));
        upgradeContent(rec.content, DEFAULT_CONTENT);
        this.setKV(key, rec);
      }
    }
  }

  /* Exportación completa para mudar el sitio a un hosting PHP (Hostinger): CMS → Servidor */
  exportAll() {
    const all = (sql) => this.sql.exec(sql).toArray();
    return {
      format: 'elemente-migration', version: 1, exported: now(),
      kv: all("SELECT * FROM kv WHERE k NOT LIKE 'rl:%' AND k NOT LIKE 'google:%' AND k NOT LIKE 'antispam:%' AND k NOT LIKE 'guard:%'"), /* las claves de Google y Turnstile no salen en la exportación */
      revisions: all('SELECT * FROM revisions ORDER BY id DESC LIMIT 15'),
      users: all('SELECT * FROM users'), media: all('SELECT * FROM media'), comments: all('SELECT * FROM comments'), messages: all('SELECT * FROM messages'),
      views: all('SELECT * FROM views'), traffic: all('SELECT * FROM traffic'), spamstats: all('SELECT * FROM spamstats'), audit: all('SELECT * FROM audit ORDER BY id DESC LIMIT 200'), news: all('SELECT * FROM news'), news_sources: all('SELECT * FROM news_sources'),
      quotes: all('SELECT * FROM quotes'), digests: all('SELECT * FROM digests ORDER BY id DESC LIMIT 30'),
    };
  }

  log(user, action, detail = '') {
    this.sql.exec('INSERT INTO audit (ts,user,action,detail) VALUES (?,?,?,?)', now(), user || 'sistema', action, clean(detail, 300));
    this.sql.exec('DELETE FROM audit WHERE id NOT IN (SELECT id FROM audit ORDER BY id DESC LIMIT 500)');
  }

  /* Límite de frecuencia: true si se permite la acción */
  hit(key, max, windowMs) {
    const t = now();
    const r = this.one('SELECT * FROM attempts WHERE key=?', key);
    if (!r || t - r.first > windowMs) { this.sql.exec('INSERT OR REPLACE INTO attempts (key,count,first,locked_until) VALUES (?,?,?,0)', key, 1, t); return true; }
    if (r.count >= max) return false;
    this.sql.exec('UPDATE attempts SET count=count+1 WHERE key=?', key);
    return true;
  }

  /* ---------- contenido ---------- */
  getPublished() { return this.getKV('content:published'); }
  getDraft() {
    const d = this.getKV('content:draft');
    const p = this.getKV('content:published');
    return { ...d, publishedVersion: p.version, publishedAt: p.updated, dirty: d.version !== p.version || JSON.stringify(d.content) !== JSON.stringify(p.content) };
  }
  saveDraft(content, baseVersion, user) {
    const json = JSON.stringify(content);
    if (json.length > MAX_CONTENT) return { error: 'El contenido supera el tamaño máximo permitido.' };
    if (!content || typeof content !== 'object' || !content.settings || !content.home) return { error: 'Contenido no válido.' };
    const d = this.getKV('content:draft');
    if (baseVersion && d.version !== baseVersion) return { conflict: true, draft: d };
    const next = { content, version: d.version + 1, updated: now(), by: user };
    this.setKV('content:draft', next);
    return { ok: true, version: next.version, updated: next.updated };
  }
  publish(user, note) {
    const d = this.getKV('content:draft');
    const p = this.getKV('content:published');
    const version = Math.max(d.version, p.version) + 1;
    const rec = { content: d.content, version, updated: now(), by: user };
    this.setKV('content:published', rec);
    this.setKV('content:draft', rec);
    this.sql.exec('INSERT INTO revisions (created,author,note,version,content) VALUES (?,?,?,?,?)', now(), user, clean(note || 'Publicación', 200), version, JSON.stringify(d.content));
    this.sql.exec('DELETE FROM revisions WHERE id NOT IN (SELECT id FROM revisions ORDER BY id DESC LIMIT 40)');
    this.log(user, 'publicar', note);
    return { ok: true, version, updated: rec.updated };
  }
  discardDraft(user) {
    const p = this.getKV('content:published');
    this.setKV('content:draft', { ...p });
    this.log(user, 'descartar borrador');
    return { ok: true, version: p.version };
  }
  replaceDraft(content, user, action) {
    if (!content || typeof content !== 'object' || !content.settings || !content.home) return { error: 'El archivo no es un contenido válido de Elemente.' };
    upgradeContent(content, DEFAULT_CONTENT);
    const d = this.getKV('content:draft');
    const next = { content, version: d.version + 1, updated: now(), by: user };
    this.setKV('content:draft', next);
    this.log(user, action);
    return { ok: true, version: next.version };
  }
  resetDraftToDefaults(user) { return this.replaceDraft(DEFAULT_CONTENT, user, 'restablecer contenido por defecto'); }
  listRevisions() { return this.q('SELECT id,created,author,note,version,length(content) AS size FROM revisions ORDER BY id DESC'); }
  getRevision(id) { const r = this.one('SELECT * FROM revisions WHERE id=?', Number(id)); return r ? { ...r, content: JSON.parse(r.content) } : null; }
  restoreRevision(id, user) {
    const r = this.getRevision(id);
    if (!r) return { error: 'Revisión no encontrada.' };
    return this.replaceDraft(r.content, user, `restaurar revisión v${r.version}`);
  }

  /* ---------- usuarios y sesiones ---------- */
  publicUser(u) { return u && { id: u.id, email: u.email, name: u.name, role: u.role, created: u.created, lastLogin: u.last_login, mustChange: !!u.must_change, active: !!u.active, hasRecovery: !!(u.recovery && JSON.parse(u.recovery).length) }; }
  getRoles() { return this.getKV('roles') || DEFAULT_ROLES; }
  permsFor(role) { const r = this.getRoles()[role]; return role === 'superadmin' ? [...Object.keys(PERMISSIONS), 'users'] : (r ? r.perms : []); }

  async login(email, password, remember, ip, ua) {
    email = clean(email, 160).toLowerCase();
    const lockKey = `login:${email}`;
    const ipKey = `loginip:${ip}`;
    const lock = this.one('SELECT * FROM attempts WHERE key=?', lockKey);
    if (lock && lock.locked_until > now()) return { error: `Demasiados intentos. Vuelve a intentarlo en ${Math.ceil((lock.locked_until - now()) / 60000)} min.`, locked: true };
    if (!this.hit(ipKey, 30, 15 * 60000)) return { error: 'Demasiados intentos desde esta conexión. Espera unos minutos.', locked: true };
    const u = this.one('SELECT * FROM users WHERE lower(email)=? AND active=1', email);
    const hash = u ? await hashPassword(password, u.salt, u.iter || PBKDF2_ITER) : await hashPassword(password, newSalt());
    if (!u || !safeEqual(hash, u.hash)) {
      const r = this.one('SELECT * FROM attempts WHERE key=?', lockKey);
      const t = now();
      if (!r || t - r.first > 15 * 60000) this.sql.exec('INSERT OR REPLACE INTO attempts (key,count,first,locked_until) VALUES (?,1,?,0)', lockKey, t);
      else this.sql.exec('UPDATE attempts SET count=count+1, locked_until=CASE WHEN count+1>=5 THEN ? ELSE 0 END WHERE key=?', t + 15 * 60000, lockKey);
      if (u) this.log(u.email, 'intento de acceso fallido', ip);
      return { error: 'Correo o contraseña incorrectos.' };
    }
    this.sql.exec('DELETE FROM attempts WHERE key=?', lockKey);
    const token = randomToken();
    const ttl = remember ? 30 * DAY : 12 * 3600000;
    this.sql.exec('INSERT INTO sessions (token_hash,user_id,created,expires,ip,ua,last_seen) VALUES (?,?,?,?,?,?,?)', await sha256(token), u.id, now(), now() + ttl, clean(ip, 64), clean(ua, 200), now());
    this.sql.exec('UPDATE users SET last_login=? WHERE id=?', now(), u.id);
    this.sql.exec('DELETE FROM sessions WHERE expires<?', now());
    this.log(u.email, 'inicio de sesión', ip);
    return { ok: true, token, maxAge: Math.floor(ttl / 1000), user: this.publicUser(u) };
  }
  async session(token) {
    if (!token) return null;
    const th = await sha256(token);
    const s = this.one('SELECT * FROM sessions WHERE token_hash=?', th);
    if (!s || s.expires < now()) return null;
    const u = this.one('SELECT * FROM users WHERE id=? AND active=1', s.user_id);
    if (!u) return null;
    if (now() - (s.last_seen || 0) > 60000) this.sql.exec('UPDATE sessions SET last_seen=? WHERE token_hash=?', now(), th);
    return { user: this.publicUser(u), perms: this.permsFor(u.role), tokenHash: th };
  }
  async logout(token) { if (token) this.sql.exec('DELETE FROM sessions WHERE token_hash=?', await sha256(token)); return { ok: true }; }
  listSessions(uid) { return this.q('SELECT token_hash AS id, created, expires, ip, ua, last_seen FROM sessions WHERE user_id=? AND expires>? ORDER BY last_seen DESC', uid, now()); }
  revokeOtherSessions(uid, keepHash, user) { this.sql.exec('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', uid, keepHash); this.log(user, 'cerrar otras sesiones'); return { ok: true }; }

  validPassword(pw) {
    pw = String(pw || '');
    if (pw.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
    if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) return 'Usa letras y números (y mejor si añades símbolos).';
    return null;
  }
  async setPassword(uid, pw) {
    const salt = newSalt();
    this.sql.exec('UPDATE users SET hash=?, salt=?, iter=?, must_change=0 WHERE id=?', await hashPassword(pw, salt), salt, PBKDF2_ITER, uid);
  }
  async changePassword(uid, current, next, keepHash) {
    const u = this.one('SELECT * FROM users WHERE id=?', uid);
    if (!u) return { error: 'Usuario no encontrado.' };
    if (!safeEqual(await hashPassword(current, u.salt, u.iter || PBKDF2_ITER), u.hash)) return { error: 'La contraseña actual no es correcta.' };
    const bad = this.validPassword(next);
    if (bad) return { error: bad };
    await this.setPassword(uid, next);
    this.sql.exec('DELETE FROM sessions WHERE user_id=? AND token_hash<>?', uid, keepHash || '');
    this.log(u.email, 'cambio de contraseña');
    return { ok: true };
  }
  async createRecoveryCodes(uid) {
    const u = this.one('SELECT * FROM users WHERE id=?', uid);
    const codes = Array.from({ length: 8 }, recoveryCode);
    const hashes = await Promise.all(codes.map((c) => sha256(c.replace(/-/g, ''))));
    this.sql.exec('UPDATE users SET recovery=? WHERE id=?', JSON.stringify(hashes), uid);
    this.log(u.email, 'nuevos códigos de recuperación');
    return { ok: true, codes };
  }
  /* Recuperación con código (o clave de emergencia ADMIN_RESET_KEY) */
  async recover(email, code, password, resetKey, ip) {
    if (!this.hit(`recover:${ip}`, 8, 30 * 60000)) return { error: 'Demasiados intentos. Espera 30 minutos.' };
    email = clean(email, 160).toLowerCase();
    const u = this.one('SELECT * FROM users WHERE lower(email)=? AND active=1', email);
    const norm = clean(code, 80).toUpperCase().replace(/[^A-Z0-9]/g, '');
    let ok = false;
    if (u && resetKey && resetKey.length >= 12 && safeEqual(clean(code, 200), resetKey)) ok = true;
    if (u && !ok && u.recovery) {
      const list = JSON.parse(u.recovery);
      const h = await sha256(norm);
      const idx = list.findIndex((x) => safeEqual(x, h));
      if (idx >= 0) { ok = true; list.splice(idx, 1); this.sql.exec('UPDATE users SET recovery=? WHERE id=?', JSON.stringify(list), u.id); }
    }
    if (!ok) return { error: 'El correo o el código de recuperación no son válidos.' };
    const bad = this.validPassword(password);
    if (bad) return { error: bad };
    await this.setPassword(u.id, password);
    this.sql.exec('DELETE FROM sessions WHERE user_id=?', u.id);
    this.log(u.email, 'contraseña restablecida con código', ip);
    return { ok: true };
  }
  /* Enlace por correo: devuelve el token (el Worker envía el email) */
  async createResetToken(email, ip) {
    if (!this.hit(`forgot:${ip}`, 5, 30 * 60000)) return { limited: true };
    const u = this.one('SELECT * FROM users WHERE lower(email)=? AND active=1', clean(email, 160).toLowerCase());
    if (!u) return { ok: true };
    const token = randomToken();
    this.sql.exec('DELETE FROM resets WHERE user_id=? OR expires<?', u.id, now());
    this.sql.exec('INSERT INTO resets (token_hash,user_id,expires) VALUES (?,?,?)', await sha256(token), u.id, now() + 30 * 60000);
    this.log(u.email, 'solicitud de restablecimiento', ip);
    return { ok: true, token, email: u.email, name: u.name };
  }
  async resetWithToken(token, password) {
    const th = await sha256(String(token || ''));
    const r = this.one('SELECT * FROM resets WHERE token_hash=? AND expires>?', th, now());
    if (!r) return { error: 'El enlace no es válido o ha caducado. Solicita uno nuevo.' };
    const bad = this.validPassword(password);
    if (bad) return { error: bad };
    await this.setPassword(r.user_id, password);
    this.sql.exec('DELETE FROM resets WHERE user_id=?', r.user_id);
    this.sql.exec('DELETE FROM sessions WHERE user_id=?', r.user_id);
    this.log(r.user_id, 'contraseña restablecida por correo');
    return { ok: true };
  }
  updateProfile(uid, { name, email }, user) {
    const u = this.one('SELECT * FROM users WHERE id=?', uid);
    email = clean(email || u.email, 160).toLowerCase();
    if (!isEmail(email)) return { error: 'Correo no válido.' };
    if (this.one('SELECT id FROM users WHERE lower(email)=? AND id<>?', email, uid)) return { error: 'Ese correo ya está en uso.' };
    this.sql.exec('UPDATE users SET name=?, email=? WHERE id=?', clean(name || u.name, 80), email, uid);
    this.log(user, 'perfil actualizado');
    return { ok: true, user: this.publicUser(this.one('SELECT * FROM users WHERE id=?', uid)) };
  }
  listUsers() { return this.q('SELECT * FROM users ORDER BY created').map((u) => this.publicUser(u)); }
  async createUser({ email, name, role, password }, user) {
    email = clean(email, 160).toLowerCase();
    if (!isEmail(email)) return { error: 'Correo no válido.' };
    if (!this.getRoles()[role]) return { error: 'Rol no válido.' };
    if (this.one('SELECT id FROM users WHERE lower(email)=?', email)) return { error: 'Ya existe un usuario con ese correo.' };
    const bad = this.validPassword(password);
    if (bad) return { error: bad };
    const salt = newSalt();
    this.sql.exec('INSERT INTO users (id,email,name,role,hash,salt,iter,created,must_change,active) VALUES (?,?,?,?,?,?,?,?,1,1)', randomId(), email, clean(name, 80), role, await hashPassword(password, salt), salt, PBKDF2_ITER, now());
    this.log(user, 'usuario creado', email);
    return { ok: true };
  }
  async updateUser(id, { role, active, name, password }, actorId, user) {
    const u = this.one('SELECT * FROM users WHERE id=?', id);
    if (!u) return { error: 'Usuario no encontrado.' };
    const supers = this.one("SELECT count(*) AS n FROM users WHERE role='superadmin' AND active=1").n;
    if (u.role === 'superadmin' && supers <= 1 && ((role && role !== 'superadmin') || active === false)) return { error: 'Debe existir al menos un super administrador activo.' };
    if (role && !this.getRoles()[role]) return { error: 'Rol no válido.' };
    if (role) this.sql.exec('UPDATE users SET role=? WHERE id=?', role, id);
    if (typeof active === 'boolean') { this.sql.exec('UPDATE users SET active=? WHERE id=?', active ? 1 : 0, id); if (!active) this.sql.exec('DELETE FROM sessions WHERE user_id=?', id); }
    if (name !== undefined) this.sql.exec('UPDATE users SET name=? WHERE id=?', clean(name, 80), id);
    if (password) {
      const bad = this.validPassword(password);
      if (bad) return { error: bad };
      await this.setPassword(id, password);
      this.sql.exec('UPDATE users SET must_change=1 WHERE id=?', id);
      this.sql.exec('DELETE FROM sessions WHERE user_id=?', id);
    }
    this.log(user, 'usuario actualizado', u.email);
    return { ok: true };
  }
  deleteUser(id, actorId, user) {
    if (id === actorId) return { error: 'No puedes eliminar tu propio usuario.' };
    const u = this.one('SELECT * FROM users WHERE id=?', id);
    if (!u) return { error: 'Usuario no encontrado.' };
    if (u.role === 'superadmin' && this.one("SELECT count(*) AS n FROM users WHERE role='superadmin'").n <= 1) return { error: 'No puedes eliminar el último super administrador.' };
    this.sql.exec('DELETE FROM users WHERE id=?', id);
    this.sql.exec('DELETE FROM sessions WHERE user_id=?', id);
    this.log(user, 'usuario eliminado', u.email);
    return { ok: true };
  }
  setRoles(roles, user) {
    const out = { superadmin: DEFAULT_ROLES.superadmin };
    for (const [key, r] of Object.entries(roles || {})) {
      if (key === 'superadmin') continue;
      const k = clean(key, 30).toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!k) continue;
      out[k] = { label: clean(r.label || k, 40), perms: (r.perms || []).filter((p) => PERMISSIONS[p]) };
    }
    const used = this.q('SELECT DISTINCT role FROM users').map((r) => r.role);
    const missing = used.filter((r) => !out[r]);
    if (missing.length) return { error: `No puedes eliminar roles asignados a usuarios: ${missing.join(', ')}` };
    this.setKV('roles', out);
    this.log(user, 'permisos actualizados');
    return { ok: true, roles: out };
  }

  /* ---------- medios ---------- */
  putMedia({ name, type, width, height, alt }, data, user) {
    const bytes = new Uint8Array(data);
    const id = `${randomId(8)}${{ 'image/webp': '.webp', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/avif': '.avif', 'application/pdf': '.pdf', 'video/mp4': '.mp4' }[type] || ''}`;
    const chunks = Math.ceil(bytes.length / CHUNK) || 1;
    for (let i = 0; i < chunks; i++) this.sql.exec('INSERT INTO media_chunks (id,idx,data) VALUES (?,?,?)', id, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK));
    this.sql.exec('INSERT INTO media (id,name,type,size,width,height,alt,created,chunks,author) VALUES (?,?,?,?,?,?,?,?,?,?)', id, clean(name, 120), type, bytes.length, Number(width) || 0, Number(height) || 0, clean(alt, 200), now(), chunks, user);
    this.log(user, 'medio subido', name);
    return { ok: true, item: this.one('SELECT id,name,type,size,width,height,alt,created FROM media WHERE id=?', id) };
  }
  getMedia(id) {
    const m = this.one('SELECT * FROM media WHERE id=?', id);
    if (!m) return null;
    const parts = this.q('SELECT data FROM media_chunks WHERE id=? ORDER BY idx', id).map((r) => new Uint8Array(r.data));
    const out = new Uint8Array(m.size);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return { type: m.type, size: m.size, name: m.name, data: out.buffer };
  }
  listMedia() { return this.q('SELECT id,name,type,size,width,height,alt,created FROM media ORDER BY created DESC'); }
  updateMedia(id, { alt, name }) { this.sql.exec('UPDATE media SET alt=COALESCE(?,alt), name=COALESCE(?,name) WHERE id=?', alt === undefined ? null : clean(alt, 200), name === undefined ? null : clean(name, 120), id); return { ok: true }; }
  deleteMedia(id, user) { this.sql.exec('DELETE FROM media WHERE id=?', id); this.sql.exec('DELETE FROM media_chunks WHERE id=?', id); this.log(user, 'medio eliminado', id); return { ok: true }; }

  /* ---------- comentarios ---------- */
  addComment({ slug, name, email, body }, ip, moderation, forced = '') {
    if (!this.hit(`comment:${ip}`, 5, 10 * 60000)) return { error: 'Has enviado varios comentarios seguidos. Espera unos minutos.' };
    slug = clean(slug, 120); name = clean(name, 80); body = clean(body, 2000); email = clean(email, 160);
    if (!slug || !name || body.length < 2) return { error: 'Escribe tu nombre y un comentario.' };
    if (email && !isEmail(email)) return { error: 'El correo no es válido.' };
    const links = (body.match(/https?:\/\//g) || []).length;
    const status = forced === 'spam' || links > 2 ? 'spam' : moderation ? 'pending' : 'approved';
    this.sql.exec('INSERT INTO comments (id,slug,name,email,body,status,created,ip,admin) VALUES (?,?,?,?,?,?,?,?,0)', randomId(), slug, name, email, body, status, now(), clean(ip, 64));
    return { ok: true, pending: status !== 'approved' };
  }
  approvedComments(slug) {
    return this.q("SELECT id,name,body,created,parent,admin FROM comments WHERE slug=? AND status='approved' ORDER BY created", slug);
  }
  listComments(status) {
    return status && status !== 'all'
      ? this.q('SELECT * FROM comments WHERE status=? ORDER BY created DESC LIMIT 500', status)
      : this.q('SELECT * FROM comments ORDER BY created DESC LIMIT 500');
  }
  setCommentStatus(id, status, user) { if (!['approved', 'pending', 'spam'].includes(status)) return { error: 'Estado no válido.' }; this.sql.exec('UPDATE comments SET status=? WHERE id=?', status, id); this.log(user, `comentario ${status}`, id); return { ok: true }; }
  deleteComment(id, user) { this.sql.exec('DELETE FROM comments WHERE id=? OR parent=?', id, id); this.log(user, 'comentario eliminado', id); return { ok: true }; }
  replyComment(id, body, author, user) {
    const c = this.one('SELECT * FROM comments WHERE id=?', id);
    if (!c) return { error: 'Comentario no encontrado.' };
    this.sql.exec("UPDATE comments SET status='approved' WHERE id=?", id);
    this.sql.exec("INSERT INTO comments (id,slug,name,email,body,status,created,ip,parent,admin) VALUES (?,?,?,?,?,'approved',?,?,?,1)", randomId(), c.slug, clean(author, 80), '', clean(body, 2000), now(), '', id);
    this.log(user, 'respuesta a comentario', id);
    return { ok: true };
  }

  /* ---------- mensajes del formulario ---------- */
  addMessage(m, ip, status = 'new') {
    if (!this.hit(`contact:${ip}`, 5, 10 * 60000)) return { error: 'Has enviado varios mensajes seguidos. Espera unos minutos o escríbenos por WhatsApp.' };
    const name = clean(m.name, 120), email = clean(m.email, 160), body = clean(m.message, 3000);
    if (!name || !isEmail(email) || body.length < 3) return { error: 'Completa nombre, correo válido y mensaje.' };
    const id = randomId();
    this.sql.exec('INSERT INTO messages (id,created,name,email,company,phone,service,body,status,ip) VALUES (?,?,?,?,?,?,?,?,?,?)', id, now(), name, email, clean(m.company, 120), clean(m.phone, 40), clean(m.service, 120), body, status === 'spam' ? 'spam' : 'new', clean(ip, 64));
    return { ok: true, id };
  }
  listMessages() { return this.q('SELECT * FROM messages ORDER BY created DESC LIMIT 1000'); }
  setMessageStatus(id, status) { if (!['new', 'read', 'replied', 'archived', 'spam'].includes(status)) return { error: 'Estado no válido.' }; this.sql.exec('UPDATE messages SET status=? WHERE id=?', status, id); return { ok: true }; }
  deleteMessage(id, user) { this.sql.exec('DELETE FROM messages WHERE id=?', id); this.log(user, 'mensaje eliminado', id); return { ok: true }; }

  /* ---------- estadísticas y panel ---------- */
  /* hit: solo al iniciar una sesión (canal, fuente, dispositivo… como en Google Analytics) */
  recordView(path, hit = null, ip = '') {
    if (ip && !this.hit(`t:${ip}`, 300, 3600000)) return; /* evita inflar las visitas desde una sola IP */
    const day = new Date().toISOString().slice(0, 10);
    this.sql.exec('INSERT INTO views (day,path,count) VALUES (?,?,1) ON CONFLICT(day,path) DO UPDATE SET count=count+1', day, clean(path, 200));
    if (!hit) return;
    const add = (dim, k) => { if (k) this.sql.exec('INSERT INTO traffic (day,dim,k,count) VALUES (?,?,?,1) ON CONFLICT(day,dim,k) DO UPDATE SET count=count+1', day, dim, clean(k, 120)); };
    add('sessions', 'all');
    if (hit.newUser) add('users', 'new');
    for (const d of ['channel', 'source', 'device', 'browser', 'os', 'country', 'entry']) add(d, hit[d]);
    add('chsrc', hit.channel === 'Búsqueda orgánica' || hit.channel === 'Asistentes de IA' ? hit.source : '');
  }
  stats(days = 30) {
    days = Math.min(365, Math.max(1, Number(days) || 30));
    const d = (n) => new Date(now() - n * DAY).toISOString().slice(0, 10);
    const since = d(days - 1);
    const prevFrom = d(days * 2 - 1);
    const sum = (sql, ...b) => (this.one(sql, ...b) || {}).n || 0;
    const tot = (from, to) => ({
      views: sum('SELECT sum(count) AS n FROM views WHERE day>=? AND day<?', from, to),
      sessions: sum("SELECT sum(count) AS n FROM traffic WHERE dim='sessions' AND day>=? AND day<?", from, to),
      newUsers: sum("SELECT sum(count) AS n FROM traffic WHERE dim='users' AND day>=? AND day<?", from, to),
    });
    const dim = (name, limit = 10) => this.q('SELECT k, sum(count) AS n FROM traffic WHERE dim=? AND day>=? GROUP BY k ORDER BY n DESC LIMIT ?', name, since, limit);
    return {
      days, since,
      byDay: this.q('SELECT day, sum(count) AS views FROM views WHERE day>=? GROUP BY day ORDER BY day', since),
      prevByDay: this.q('SELECT day, sum(count) AS views FROM views WHERE day>=? AND day<? GROUP BY day ORDER BY day', prevFrom, since),
      sessionsByDay: this.q("SELECT day, sum(count) AS n FROM traffic WHERE dim='sessions' AND day>=? GROUP BY day ORDER BY day", since),
      prevSessionsByDay: this.q("SELECT day, sum(count) AS n FROM traffic WHERE dim='sessions' AND day>=? AND day<? GROUP BY day ORDER BY day", prevFrom, since),
      topPages: this.q('SELECT path, sum(count) AS views FROM views WHERE day>=? GROUP BY path ORDER BY views DESC LIMIT 10', since),
      total: sum('SELECT sum(count) AS n FROM views WHERE day>=?', since),
      totals: tot(since, '9999'),
      prev: tot(prevFrom, since),
      channels: dim('channel'), sources: dim('source'), engines: dim('chsrc'), devices: dim('device', 5), browsers: dim('browser', 6), os: dim('os', 6), countries: dim('country'), entries: dim('entry'),
      firstDay: (this.one("SELECT min(day) AS d FROM traffic WHERE dim='sessions'") || {}).d || '',
    };
  }
  counts() {
    return {
      pendingComments: this.one("SELECT count(*) AS n FROM comments WHERE status='pending'").n,
      newMessages: this.one("SELECT count(*) AS n FROM messages WHERE status='new'").n,
      newQuotes: this.one("SELECT count(*) AS n FROM quotes WHERE status='nueva'").n,
      media: this.one('SELECT count(*) AS n FROM media').n,
      users: this.one('SELECT count(*) AS n FROM users').n,
      revisions: this.one('SELECT count(*) AS n FROM revisions').n,
    };
  }

  /* ---------- radar de noticias ---------- */
  origin() { return String(this.env.SITE_URL || this.env.PUBLIC_URL || DEFAULT_ORIGIN).replace(/\/$/, ''); }
  /* Próximo envío: 15:00 UTC = 10:00 en Ecuador (UTC-5, sin horario de verano) */
  nextDigestAt(from = Date.now()) {
    const d = new Date(from);
    let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 15, 0, 0);
    if (t <= from) t += DAY;
    return t;
  }
  /* Tareas pesadas (leer feeds, comprobar enlaces, correo) se ejecutan aquí: más CPU que un Worker gratuito */
  newsEnabled() { const c = (this.getPublished() || {}).content || {}; return !!(c.news && c.news.enabled !== false); }
  /* Interruptor inmediato (sin publicar): cambia Noticias en el sitio publicado y en el borrador */
  async setNewsEnabled(on, user) {
    for (const key of ['content:published', 'content:draft']) {
      const rec = this.getKV(key);
      if (!rec || !rec.content) continue;
      rec.content.news = rec.content.news || {};
      rec.content.news.enabled = !!on;
      rec.updated = now();
      this.setKV(key, rec);
    }
    if (on) {
      /* al reactivar: recolecta pronto y no envía de golpe correos atrasados */
      this.setKV('news:nextDigest', this.nextDigestAt(Date.now()));
      await this.ctx.storage.setAlarm(Date.now() + 15000);
    }
    this.log(user, on ? 'Noticias activado' : 'Noticias desactivado');
    return { ok: true, enabled: !!on, schedule: this.newsSchedule() };
  }
  async newsTask(kind, opts = {}) {
    const content = this.getPublished().content;
    if (!this.newsEnabled() && ['ingest', 'check', 'digest'].includes(kind)) return { ok: false, paused: true, processed: 0, report: [], error: 'Noticias está desactivado: no se buscan fuentes ni se envía el correo.' };
    if (kind === 'ingest') { this.retagNews(content.news || {}); return ingest(this.env, this, content, opts); }
    if (kind === 'check') return checkLinks(this, opts.limit || 15);
    if (kind === 'digest') return sendDigest(this.env, this, content, opts.origin || this.origin(), { force: !!opts.force });
    return { error: 'Tarea desconocida.' };
  }
  async alarm() {
    /* Campañas en curso: un lote cada pocos segundos; las noticias siguen su propio horario */
    if (this.mailSending()) {
      await this.mailTick().catch((e) => console.error('Mailing:', e));
      if (Date.now() < (this.getKV('alarm:newsAt') || 0)) { await this.ctx.storage.setAlarm(Date.now() + (this.mailSending() ? 4000 : Math.max(5000, this.getKV('alarm:newsAt') - Date.now()))); return; }
    }
    const now = Date.now();
    let next = this.getKV('news:nextDigest') || this.nextDigestAt(now);
    try {
      const content = this.getPublished().content;
      /* Noticias desactivado: no se buscan fuentes, no se comprueban enlaces ni se envía el correo */
      if (!(content.news && content.news.enabled !== false)) {
        this.setKV('news:lastRun', { ts: Date.now(), ok: true, paused: true });
        return;
      }
      if (now >= next - 60000) {
        if (now - this.lastDigestDay() > 20 * 3600000) await sendDigest(this.env, this, content, this.origin());
        next = this.nextDigestAt(now + 120000);
        this.setKV('news:nextDigest', next);
      }
      if (this.getKV('news:nextDigest') == null) this.setKV('news:nextDigest', next);
      this.retagNews(content.news || {});
      await ingest(this.env, this, content);
      await checkLinks(this, 10);
      this.setKV('news:lastRun', { ts: Date.now(), ok: true });
    } catch (e) {
      this.setKV('news:lastRun', { ts: Date.now(), ok: false, error: String((e && e.message) || e).slice(0, 200) });
    } finally {
      const N = (this.getPublished().content || {}).news || {};
      const every = N.enabled === false ? 6 * 3600000 : Math.min(120, Math.max(10, Number(N.intervalMin) || 20)) * 60000;
      const at = Math.min(Date.now() + every, next + 5000);
      this.setKV('alarm:newsAt', at);
      await this.ctx.storage.setAlarm(this.mailSending() ? Math.min(at, Date.now() + 4000) : at);
    }
  }
  newsSchedule() { return { enabled: this.newsEnabled(), nextDigest: this.getKV('news:nextDigest') || this.nextDigestAt(), lastRun: this.getKV('news:lastRun') }; }
  newsSourceStates() { return this.q('SELECT * FROM news_sources'); }
  setNewsSourceState(id, st) {
    const prev = this.one('SELECT * FROM news_sources WHERE id=?', id) || {};
    const fails = st.ok ? 0 : (prev.fails || 0) + 1;
    const total = (this.one('SELECT count(*) AS n FROM news WHERE source=?', id) || {}).n || 0;
    const orig = st.ok ? clean(st.orig, 1000) : prev.orig || '';
    const resolved = st.ok ? clean(st.resolved, 1000) : prev.resolved || '';
    this.sql.exec('INSERT INTO news_sources (id,ok,fetched,found,added,error,total,clicks,boost,fails,orig,resolved) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ok=excluded.ok, fetched=excluded.fetched, found=excluded.found, added=excluded.added, error=excluded.error, total=excluded.total, fails=excluded.fails, orig=excluded.orig, resolved=excluded.resolved',
      id, st.ok ? 1 : 0, st.fetched, st.found || 0, st.added || 0, clean(st.error, 200), total, prev.clicks || 0, prev.boost || 0, fails, orig, resolved);
  }
  normTitle(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120); }
  searchText(it) { return ` ${this.normTitle(`${it.title} ${it.summary} ${it.sourceName || it.source_name || ''} ${it.categories || ''} ${it.type || ''} ${it.tags || ''}`)} `; }
  upsertNews(items) {
    let added = 0;
    for (const it of items || []) {
      if (!it.id || !it.url || !it.title) continue;
      const tnorm = this.normTitle(it.title);
      if (this.one('SELECT id FROM news WHERE id=? OR (tnorm=? AND published>?)', it.id, tnorm, now() - 10 * DAY)) continue;
      this.sql.exec("INSERT INTO news (id,url,title,summary,image,published,fetched,source,source_name,network,lang,categories,type,level,free,score,clicks,status,checked,http,manual,tnorm,search,embed,discuss,comments,tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,'visible',0,0,?,?,?,?,?,?,?)",
        it.id, clean(it.url, 1000), clean(it.title, 200), clean(it.summary, 400), clean(it.image, 1000), Number(it.published) || now(), now(), clean(it.source, 60), clean(it.sourceName, 120), clean(it.network, 20), it.lang === 'en' ? 'en' : 'es', clean(it.categories, 200), clean(it.type, 20), clean(it.level, 20), it.free ? 1 : 0, Number(it.score) || 0, it.manual ? 1 : 0, tnorm, this.searchText(it), /^(yt|tt|ig|vm):[\w-]{3,40}$/.test(it.embed || '') ? it.embed : '', clean(it.discuss, 1000), Math.max(0, Number(it.comments) || 0), clean(it.tags, 300));
      added++;
    }
    return added;
  }
  pruneNews(days = 90) {
    this.sql.exec("DELETE FROM news WHERE status<>'pinned' AND manual=0 AND published<?", now() - days * DAY);
    this.sql.exec("DELETE FROM news WHERE id IN (SELECT id FROM news WHERE status<>'pinned' AND manual=0 ORDER BY published DESC LIMIT -1 OFFSET 3000)");
  }
  newsWhere({ q, cat, lang, type, level, free, status, source, net, tag } = {}, admin = false) {
    const w = [];
    const b = [];
    if (!admin) w.push("status IN ('visible','pinned')");
    else if (status && status !== 'all') { w.push('status=?'); b.push(status); }
    if (cat) { w.push("(' ' || categories || ' ') LIKE ?"); b.push(`% ${cat} %`); }
    if (lang === 'es' || lang === 'en') { w.push('lang=?'); b.push(lang); }
    if (type) { w.push('type=?'); b.push(type); }
    if (level) { w.push('level=?'); b.push(level); }
    if (free) w.push('free=1');
    if (source) { w.push('source=?'); b.push(source); }
    if (tag) { w.push("(' ' || tags || ' ') LIKE ?"); b.push(`% ${String(tag).slice(0, 40)} %`); }
    if (net === 'video') w.push("embed<>''");
    else if (net) { w.push('network=?'); b.push(net); }
    for (const term of this.normTitle(q).split(' ').filter((t) => t.length > 1).slice(0, 6)) { w.push('search LIKE ?'); b.push(`%${term}%`); }
    return { sql: w.length ? `WHERE ${w.join(' AND ')}` : '', b };
  }
  listNews(filters = {}, admin = false) {
    const size = Math.min(60, Math.max(1, Number(filters.size) || 24));
    const page = Math.max(1, Number(filters.page) || 1);
    const { sql, b } = this.newsWhere(filters, admin);
    const order = filters.sort === 'relevantes'
      ? `(status='pinned') DESC, (score + MIN(clicks,40)*2 - (?-published)/21600000) DESC`
      : `(status='pinned') DESC, published DESC`;
    const ob = filters.sort === 'relevantes' ? [now()] : [];
    const total = this.one(`SELECT count(*) AS n FROM news ${sql}`, ...b).n;
    const items = this.q(`SELECT id,url,title,summary,image,published,source,source_name AS sourceName,network,lang,categories,type,level,free,score,clicks,status,http,manual,embed,discuss,comments,tags FROM news ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`, ...b, ...ob, size, (page - 1) * size);
    return { items, total, page, size, pages: Math.ceil(total / size) };
  }
  topNews(since, n = 12) {
    return this.q("SELECT id,url,title,summary,image,published,source,source_name AS sourceName,network,lang,categories,type,level,free,score,clicks,status,embed,discuss,comments,tags FROM news WHERE status IN ('visible','pinned') AND published>? ORDER BY (status='pinned') DESC, (score + MIN(clicks,40)*2) DESC LIMIT ?", since, n);
  }
  /* Lo que se comenta: discusiones y opiniones recientes (sobre todo de herramientas IA) */
  talkNews(since, n = 8) {
    return this.q("SELECT id,url,title,summary,image,published,source,source_name AS sourceName,network,lang,categories,type,level,free,score,clicks,status,embed,discuss,comments,tags FROM news WHERE status IN ('visible','pinned') AND published>? AND ((' ' || categories || ' ') LIKE '% opiniones %' OR type='discussion' OR comments>0) ORDER BY ((' ' || categories || ' ') LIKE '% ia %') DESC, (score + MIN(comments,300)/10 + MIN(clicks,40)*2) DESC LIMIT ?", since, n);
  }
  videoNews(since, n = 10) {
    return this.q("SELECT id,url,title,summary,image,published,source,source_name AS sourceName,network,lang,categories,type,level,free,score,clicks,status,embed,discuss,comments,tags FROM news WHERE status IN ('visible','pinned') AND published>? AND embed<>'' ORDER BY (status='pinned') DESC, (score + MIN(clicks,40)*2 - (?-published)/21600000) DESC LIMIT ?", since, now(), n);
  }
  /* Tendencias: temas con más publicaciones en 72 h, ponderados por cuánto crecen frente a las 2 semanas anteriores */
  trendTags(cfg, n = 16) {
    const t = now();
    const rows = this.q("SELECT tags, published FROM news WHERE status IN ('visible','pinned') AND tags<>'' AND published>?", t - 17 * DAY);
    const recent = {}; const base = {};
    rows.forEach((r) => { const into = r.published > t - 3 * DAY ? recent : base; String(r.tags).split(' ').filter(Boolean).forEach((k) => { into[k] = (into[k] || 0) + 1; }); });
    const defs = Object.fromEntries(((cfg || {}).trends || []).map((x) => [x.key, x]));
    return Object.keys(recent).filter((k) => defs[k]).map((k) => {
      const expected = (base[k] || 0) * (3 / 14);
      const heat = (recent[k] + 1) / (expected + 2);
      return { key: k, label: defs[k].label, group: defs[k].group || '', count: recent[k], hot: heat > 1.6 && recent[k] >= 3, score: recent[k] * heat };
    }).sort((a, b) => b.score - a.score).slice(0, n);
  }
  tagCounts() {
    const out = {};
    this.q("SELECT tags FROM news WHERE status IN ('visible','pinned') AND tags<>''").forEach((r) => String(r.tags).split(' ').filter(Boolean).forEach((k) => { out[k] = (out[k] || 0) + 1; }));
    return out;
  }
  /* Si cambian los temas (o en publicaciones antiguas) se vuelven a etiquetar por lotes */
  retagNews(cfg, limit = 1500) {
    const sig = String(trendsSig(cfg || {}));
    let st = this.getKV('news:tagsSig') || {};
    if (st.sig !== sig) st = { sig, cursor: '' };
    if (st.done) return 0;
    const rows = this.q('SELECT id,title,summary,tags,source_name,categories,type FROM news WHERE id>? ORDER BY id LIMIT ?', st.cursor || '', limit);
    for (const r of rows) {
      const tags = tagsFor(r, cfg || {}).join(' ');
      if (tags !== (r.tags || '')) this.sql.exec('UPDATE news SET tags=?, search=? WHERE id=?', tags, this.searchText({ ...r, tags }), r.id);
    }
    st.cursor = rows.length ? rows[rows.length - 1].id : st.cursor;
    st.done = rows.length < limit;
    this.setKV('news:tagsSig', st);
    return rows.length;
  }
  newsCounts() {
    const rows = this.q("SELECT categories, lang, type, network, embed FROM news WHERE status IN ('visible','pinned')");
    const cats = {}; const langs = { es: 0, en: 0 }; const types = {}; const nets = {};
    rows.forEach((r) => { String(r.categories || '').split(' ').filter(Boolean).forEach((c) => { cats[c] = (cats[c] || 0) + 1; }); langs[r.lang] = (langs[r.lang] || 0) + 1; types[r.type] = (types[r.type] || 0) + 1; nets[r.network] = (nets[r.network] || 0) + 1; if (r.embed) nets.video = (nets.video || 0) + 1; });
    return { total: rows.length, cats, langs, types, nets, updated: (this.one('SELECT max(fetched) AS t FROM news_sources') || {}).t || 0 };
  }
  newsById(id) { return this.one('SELECT * FROM news WHERE id=?', id); }
  clickNews(id) {
    const it = this.one('SELECT id,url,source FROM news WHERE id=?', id);
    if (!it) return null;
    this.sql.exec('UPDATE news SET clicks=clicks+1 WHERE id=?', id);
    /* Aprendizaje: las fuentes cuyos enlaces se abren más ganan peso en futuras publicaciones */
    const st = this.one('SELECT count(*) AS n, sum(clicks) AS c FROM news WHERE source=?', it.source);
    const boost = Math.round(Math.min(15, ((st.c || 0) / Math.max(1, st.n || 1)) * 30));
    this.sql.exec('UPDATE news_sources SET clicks=?, boost=? WHERE id=?', st.c || 0, boost, it.source);
    return it.url;
  }
  newsForLinkCheck(n = 20) { return this.q("SELECT id,url FROM news WHERE status IN ('visible','pinned') AND manual=0 ORDER BY checked ASC LIMIT ?", n); }
  markNewsChecked(id, http, dead) {
    this.sql.exec(`UPDATE news SET checked=?, http=?${dead ? ", status=CASE WHEN status='pinned' THEN status ELSE 'broken' END" : ''} WHERE id=?`, now(), Number(http) || 0, id);
  }
  updateNews(id, patch, user) {
    const it = this.one('SELECT * FROM news WHERE id=?', id);
    if (!it) return { error: 'Publicación no encontrada.' };
    const next = { ...it, ...Object.fromEntries(Object.entries(patch || {}).filter(([k]) => ['title', 'summary', 'image', 'categories', 'status', 'lang', 'type', 'level', 'free', 'embed'].includes(k))) };
    if (next.embed && !/^(yt|tt|ig|vm):[\w-]{3,40}$/.test(next.embed)) next.embed = it.embed || '';
    if (!['visible', 'hidden', 'pinned', 'broken'].includes(next.status)) return { error: 'Estado no válido.' };
    this.sql.exec('UPDATE news SET title=?, summary=?, image=?, categories=?, status=?, lang=?, type=?, level=?, free=?, search=?, embed=? WHERE id=?', clean(next.title, 200), clean(next.summary, 400), clean(next.image, 1000), clean(next.categories, 200), next.status, next.lang === 'en' ? 'en' : 'es', clean(next.type, 20), clean(next.level, 20), next.free ? 1 : 0, this.searchText({ ...next, sourceName: it.source_name }), next.embed || '', id);
    this.log(user, 'noticia editada', it.title);
    return { ok: true };
  }
  deleteNews(id, user) { this.sql.exec('DELETE FROM news WHERE id=?', id); this.log(user, 'noticia eliminada', id); return { ok: true }; }
  saveDigest(d) {
    this.sql.exec('INSERT INTO digests (ts,recipients,status,error,count,subject,html) VALUES (?,?,?,?,?,?,?)', d.ts, clean(d.to, 500), d.status, clean(d.error, 300), d.count, clean(d.subject, 200), String(d.html || ''));
    this.sql.exec('DELETE FROM digests WHERE id NOT IN (SELECT id FROM digests ORDER BY id DESC LIMIT 30)');
  }
  listDigests() { return this.q('SELECT id,ts,recipients,status,error,count,subject FROM digests ORDER BY id DESC'); }
  getDigest(id) { return this.one('SELECT * FROM digests WHERE id=?', Number(id)); }
  lastDigestDay() { const r = this.one("SELECT ts FROM digests WHERE status IN ('enviado','sin-clave') ORDER BY id DESC LIMIT 1"); return r ? r.ts : 0; }

  /* ---------- cotizaciones ---------- */
  quoteRow(r) { if (!r) return null; return { ...r, answers: JSON.parse(r.answers || '{}'), result: JSON.parse(r.result || '{}') }; }
  addQuote(q) {
    const t = now();
    this.sql.exec('INSERT INTO quotes (created,name,email,phone,company,message,answers,result,status,ip) VALUES (?,?,?,?,?,?,?,?,?,?)', t, clean(q.name, 120), clean(q.email, 160).toLowerCase(), clean(q.phone, 40), clean(q.company, 120), clean(q.message, 2000), JSON.stringify(q.answers || {}), JSON.stringify(q.result || {}), q.status === 'spam' ? 'spam' : 'nueva', clean(q.ip, 64));
    const id = this.one('SELECT last_insert_rowid() AS id').id;
    const number = `COT-${new Date(t).getUTCFullYear()}-${String(id).padStart(4, '0')}`;
    this.sql.exec('UPDATE quotes SET number=? WHERE id=?', number, id);
    this.sql.exec('DELETE FROM quotes WHERE id NOT IN (SELECT id FROM quotes ORDER BY id DESC LIMIT 5000)');
    return this.getQuote(id);
  }
  getQuote(id) { return this.quoteRow(this.one('SELECT * FROM quotes WHERE id=?', Number(id))); }
  listQuotes({ status, q, page = 1, size = 30 } = {}) {
    const w = [];
    const b = [];
    if (status && status !== 'all') { w.push('status=?'); b.push(status); } else w.push("status<>'spam'"); /* el spam solo se ve en su carpeta */
    const term = clean(q, 80).toLowerCase();
    if (term) { w.push('(lower(name) LIKE ? OR lower(email) LIKE ? OR lower(company) LIKE ? OR number LIKE ?)'); b.push(`%${term}%`, `%${term}%`, `%${term}%`, `%${term.toUpperCase()}%`); }
    const sql = w.length ? `WHERE ${w.join(' AND ')}` : '';
    size = Math.min(100, Math.max(1, Number(size) || 30));
    page = Math.max(1, Number(page) || 1);
    const total = this.one(`SELECT count(*) AS n FROM quotes ${sql}`, ...b).n;
    const items = this.q(`SELECT * FROM quotes ${sql} ORDER BY id DESC LIMIT ? OFFSET ?`, ...b, size, (page - 1) * size).map((r) => this.quoteRow(r));
    const counts = Object.fromEntries(this.q('SELECT status, count(*) AS n FROM quotes GROUP BY status').map((r) => [r.status, r.n]));
    return { items, total, page, pages: Math.ceil(total / size), counts };
  }
  updateQuote(id, patch, user) {
    const it = this.one('SELECT * FROM quotes WHERE id=?', Number(id));
    if (!it) return { error: 'Cotización no encontrada.' };
    const status = patch.status !== undefined ? String(patch.status) : it.status;
    if (!['nueva', 'contactado', 'enviada', 'aceptada', 'rechazada', 'spam'].includes(status)) return { error: 'Estado no válido.' };
    let fin = it.final_total;
    if (patch.finalTotal !== undefined) {
      fin = patch.finalTotal === '' || patch.finalTotal === null ? null : Number(patch.finalTotal);
      if (fin !== null && (!Number.isFinite(fin) || fin < 0)) return { error: 'El precio final no es válido.' };
    }
    const note = patch.adminNote !== undefined ? clean(patch.adminNote, 3000) : it.admin_note;
    this.sql.exec('UPDATE quotes SET status=?, final_total=?, admin_note=? WHERE id=?', status, fin, note, it.id);
    this.log(user, 'cotización actualizada', `${it.number} · ${status}${fin !== null && fin !== undefined ? ` · ${fin}` : ''}`);
    return { ok: true, item: this.getQuote(it.id) };
  }
  setQuoteEmail(id, { status, error, sent, final } = {}) {
    const it = this.one('SELECT * FROM quotes WHERE id=?', Number(id));
    if (!it) return;
    this.sql.exec('UPDATE quotes SET email_status=?, email_error=?, sent_at=CASE WHEN ? THEN ? ELSE sent_at END, status=CASE WHEN ? AND status IN (\'nueva\',\'contactado\') THEN \'enviada\' ELSE status END WHERE id=?', clean(status, 20), clean(error, 300), sent ? 1 : 0, now(), final && sent ? 1 : 0, it.id);
  }
  deleteQuote(id, user) { const it = this.one('SELECT number FROM quotes WHERE id=?', Number(id)); this.sql.exec('DELETE FROM quotes WHERE id=?', Number(id)); this.log(user, 'cotización eliminada', it ? it.number : id); return { ok: true }; }
  quoteStats() {
    const t = now();
    const row = (since) => this.one("SELECT count(*) AS n, sum(CASE WHEN status='aceptada' THEN 1 ELSE 0 END) AS won FROM quotes WHERE created>? AND status<>'spam'", since) || {};
    return { last30: row(t - 30 * DAY), total: (this.one("SELECT count(*) AS n FROM quotes WHERE status<>'spam'") || {}).n || 0, pending: (this.one("SELECT count(*) AS n FROM quotes WHERE status='nueva'") || {}).n || 0 };
  }

  /* ---------- escudo anti-spam ---------- */
  guardKey() {
    let k = this.getKV('guard:secret');
    if (!k) { k = randomToken(32); this.setKV('guard:secret', k); }
    return k;
  }
  async guardIssue(form, difficulty, ip) {
    if (ip && !this.hit(`gi:${ip}`, 120, 3600000)) return { error: 'Demasiadas solicitudes. Espera unos minutos.' };
    if (Math.random() < 0.03) this.sql.exec("DELETE FROM attempts WHERE (key LIKE 'g:%' OR key LIKE 'gi:%' OR key LIKE 'dup:%' OR key LIKE 't:%') AND first<?", now() - DAY);
    return issueGuard(this.guardKey(), form, difficulty);
  }
  async guardVerify(form, token) {
    const r = await verifyGuard(this.guardKey(), form, token);
    if ((r.status === 'ok' || r.status === 'expired') && !this.hit(`g:${r.salt}`, 1, GUARD_TTL + DAY)) return { status: 'reused' };
    return { status: r.status, ageMs: r.ageMs || 0 };
  }
  isSeen(key) { return !!this.one('SELECT key FROM attempts WHERE key=? AND first>?', `dup:${key}`, now() - DAY); }
  markSeen(key) { this.sql.exec('INSERT OR REPLACE INTO attempts (key,count,first,locked_until) VALUES (?,?,?,0)', `dup:${key}`, 1, now()); }
  turnstileSecret() { return this.getKV('antispam:turnstile') || ''; }
  setTurnstileSecret(secret, user) {
    const v = clean(secret, 200);
    if (v && !/^[\w.-]{20,200}$/.test(v)) return { error: 'La clave secreta de Turnstile no tiene un formato válido.' };
    if (v) this.setKV('antispam:turnstile', v); else this.delKV('antispam:turnstile');
    this.log(user, v ? 'clave de Turnstile guardada' : 'clave de Turnstile eliminada');
    return { ok: true, turnstile: !!v };
  }
  recordSpam({ form, action, reasons = [], ip, email, sample }) {
    const day = new Date().toISOString().slice(0, 10);
    this.sql.exec('INSERT INTO spamstats (day,form,action,reason,count) VALUES (?,?,?,?,1) ON CONFLICT(day,form,action,reason) DO UPDATE SET count=count+1', day, clean(form, 20), clean(action, 10), clean(reasons[0] || '', 40));
    this.sql.exec('INSERT INTO spamlog (ts,form,action,reasons,ip,email,sample) VALUES (?,?,?,?,?,?,?)', now(), clean(form, 20), clean(action, 10), clean(reasons.join(','), 200), clean(ip, 64), clean(email, 160), clean(sample, 300));
    this.sql.exec('DELETE FROM spamlog WHERE id NOT IN (SELECT id FROM spamlog ORDER BY id DESC LIMIT 500)');
  }
  spamStats(days = 30) {
    days = Math.min(365, Math.max(1, Number(days) || 30));
    const since = new Date(now() - (days - 1) * DAY).toISOString().slice(0, 10);
    return {
      days,
      byDay: this.q('SELECT day, action, sum(count) AS n FROM spamstats WHERE day>=? GROUP BY day, action ORDER BY day', since),
      byForm: this.q('SELECT form, action, sum(count) AS n FROM spamstats WHERE day>=? GROUP BY form, action', since),
      byReason: this.q('SELECT reason, sum(count) AS n FROM spamstats WHERE day>=? GROUP BY reason ORDER BY n DESC', since),
      log: this.q('SELECT * FROM spamlog ORDER BY id DESC LIMIT 150'),
      turnstile: !!this.turnstileSecret(),
    };
  }
  clearSpamLog(user) { this.sql.exec('DELETE FROM spamlog'); this.log(user, 'registro anti-spam vaciado'); return { ok: true }; }

  listAudit() { return this.q('SELECT * FROM audit ORDER BY id DESC LIMIT 100'); }

  /* ---------- Mailing: plantillas, contactos, campañas y cola de envío ---------- */
  mailTemplates() { return this.getKV('mail:templates') || {}; }
  setMailTemplates(t, user) {
    const out = {};
    try { for (const k of TEMPLATE_KEYS) if (t && t[k] && Array.isArray(t[k].blocks) && t[k].blocks.length) out[k] = cleanDesign(t[k]); } catch (e) { return { error: e.message }; }
    this.setKV('mail:templates', out);
    this.log(user, 'plantillas de correo guardadas', Object.keys(out).join(', ') || 'diseño integrado');
    return { ok: true, templates: out };
  }
  mailSecret() { let k = this.getKV('mail:secret'); if (!k) { k = randomToken(32); this.setKV('mail:secret', k); } return k; }
  /* Reúne en la libreta los correos de cotizaciones, mensajes y comentarios (sin spam) */
  mailSync() {
    const up = (src, sql) => this.sql.exec(`INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) ${sql}
      ON CONFLICT(email) DO UPDATE SET name=CASE WHEN coalesce(mail_contacts.name,'')='' THEN excluded.name ELSE mail_contacts.name END,
      sources=CASE WHEN instr(mail_contacts.sources, ',${src},')>0 THEN mail_contacts.sources ELSE mail_contacts.sources || '${src},' END`);
    const now_ = now();
    up('cotizador', `SELECT lower(trim(email)), max(coalesce(name,'')), ',cotizador,', ',', min(created), ${now_}, 0 FROM quotes WHERE coalesce(status,'')<>'spam' AND email LIKE '%_@_%._%' GROUP BY lower(trim(email))`);
    up('contacto', `SELECT lower(trim(email)), max(coalesce(name,'')), ',contacto,', ',', min(created), ${now_}, 0 FROM messages WHERE coalesce(status,'')<>'spam' AND email LIKE '%_@_%._%' GROUP BY lower(trim(email))`);
    up('comentarios', `SELECT lower(trim(email)), max(coalesce(name,'')), ',comentarios,', ',', min(created), ${now_}, 0 FROM comments WHERE coalesce(status,'')<>'spam' AND coalesce(admin,0)=0 AND email LIKE '%_@_%._%' GROUP BY lower(trim(email))`);
  }
  mailWhere(f = {}) {
    const w = []; const b = [];
    if (f.q) { w.push('(email LIKE ? OR name LIKE ? OR tags LIKE ?)'); const l = `%${clean(f.q, 80)}%`; b.push(l, l, l); }
    if (f.status === 'activos') w.push('unsub=0'); else if (f.status === 'baja') w.push('unsub>0');
    const sources = [].concat(f.sources || (f.source ? [f.source] : [])).filter((x) => MAIL_SOURCES[x]);
    if (sources.length) { w.push(`(${sources.map(() => 'sources LIKE ?').join(' OR ')})`); b.push(...sources.map((x) => `%,${x},%`)); }
    const tags = [].concat(f.tags || (f.tag ? [f.tag] : [])).map((x) => clean(x, 40).toLowerCase()).filter(Boolean);
    if (tags.length) { w.push(`(${tags.map(() => 'tags LIKE ?').join(' OR ')})`); b.push(...tags.map((x) => `%,${x},%`)); }
    return { sql: w.length ? `WHERE ${w.join(' AND ')}` : '', b };
  }
  mailContacts(f = {}) {
    this.mailSync();
    const { sql, b } = this.mailWhere(f);
    const per = f.all ? 20000 : 50;
    const page = Math.max(1, Number(f.page) || 1);
    const total = this.one(`SELECT count(*) AS n FROM mail_contacts ${sql}`, ...b).n;
    const items = this.q(`SELECT * FROM mail_contacts ${sql} ORDER BY updated DESC, email LIMIT ? OFFSET ?`, ...b, per, (page - 1) * per);
    const counts = { all: this.one('SELECT count(*) AS n FROM mail_contacts').n, activos: this.one('SELECT count(*) AS n FROM mail_contacts WHERE unsub=0').n, baja: this.one('SELECT count(*) AS n FROM mail_contacts WHERE unsub>0').n, sources: {} };
    for (const k of Object.keys(MAIL_SOURCES)) counts.sources[k] = this.one('SELECT count(*) AS n FROM mail_contacts WHERE unsub=0 AND sources LIKE ?', `%,${k},%`).n;
    const tags = {};
    for (const r of this.q("SELECT tags FROM mail_contacts WHERE tags<>','")) for (const t of String(r.tags).split(',').filter(Boolean)) tags[t] = (tags[t] || 0) + 1;
    return { items, total, page, per, counts, tags };
  }
  normTags(t) { const a = (Array.isArray(t) ? t : String(t || '').split(/[,;]+/)).map((x) => clean(x, 40).toLowerCase().replace(/,/g, '')).filter(Boolean); return `,${[...new Set(a)].slice(0, 20).join(',')}${a.length ? ',' : ''}`; }
  mailContactSave(b, user, source = 'manual') {
    const email = clean(b.email, 200).toLowerCase();
    if (!isEmail(email)) return { error: 'Correo no válido.' };
    const prev = this.one('SELECT * FROM mail_contacts WHERE email=?', email);
    const tags = b.tags !== undefined ? this.normTags(b.tags) : prev ? prev.tags : ',';
    const name = b.name !== undefined ? clean(b.name, 120) : prev ? prev.name : '';
    const unsub = b.unsub === undefined ? (prev ? prev.unsub : 0) : b.unsub ? (prev && prev.unsub) || now() : 0;
    if (prev) this.sql.exec('UPDATE mail_contacts SET name=?, tags=?, unsub=?, updated=? WHERE email=?', name, tags, unsub, now(), email);
    else this.sql.exec('INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) VALUES (?,?,?,?,?,?,?)', email, name, `,${source},`, tags, now(), now(), unsub);
    if (user) this.log(user, prev ? 'contacto de mailing editado' : 'contacto de mailing añadido', email);
    return { ok: true, item: this.one('SELECT * FROM mail_contacts WHERE email=?', email) };
  }
  mailImport(rows, tags, user) {
    let added = 0; let updated = 0; let invalid = 0;
    for (const r of (Array.isArray(rows) ? rows : []).slice(0, 5000)) {
      const email = clean(r.email, 200).toLowerCase();
      if (!isEmail(email)) { invalid += 1; continue; }
      const prev = this.one('SELECT * FROM mail_contacts WHERE email=?', email);
      const t = this.normTags([...(prev ? prev.tags.split(',') : []), ...String(r.tags || '').split(/[,;|]+/), ...String(tags || '').split(/[,;]+/)]);
      if (prev) { this.sql.exec('UPDATE mail_contacts SET name=CASE WHEN coalesce(name,\'\')=\'\' THEN ? ELSE name END, tags=?, sources=CASE WHEN instr(sources, \',importado,\')>0 THEN sources ELSE sources || \'importado,\' END, updated=? WHERE email=?', clean(r.name, 120), t, now(), email); updated += 1; }
      else { this.sql.exec('INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) VALUES (?,?,?,?,?,?,0)', email, clean(r.name, 120), ',importado,', t, now(), now()); added += 1; }
    }
    this.log(user, 'contactos importados', `${added} nuevos, ${updated} actualizados`);
    return { ok: true, added, updated, invalid };
  }
  mailContactDelete(email, user) { this.sql.exec('DELETE FROM mail_contacts WHERE email=?', String(email).toLowerCase()); this.log(user, 'contacto de mailing eliminado', email); return { ok: true }; }
  mailUnsubscribe(email) {
    const e = clean(email, 200).toLowerCase();
    if (!isEmail(e)) return { ok: false };
    if (this.one('SELECT email FROM mail_contacts WHERE email=?', e)) this.sql.exec('UPDATE mail_contacts SET unsub=?, updated=? WHERE email=? AND unsub=0', now(), now(), e);
    else this.sql.exec('INSERT INTO mail_contacts (email,name,sources,tags,created,updated,unsub) VALUES (?,?,?,?,?,?,?)', e, '', ',', ',', now(), now(), now());
    this.sql.exec("UPDATE mail_queue SET status='omitido', error='Se dio de baja' WHERE email=? AND status='pendiente'", e);
    return { ok: true };
  }
  mailOpen(id) {
    const r = this.one('SELECT id,campaign,opened FROM mail_queue WHERE id=?', Number(id));
    if (!r || r.opened) return;
    this.sql.exec('UPDATE mail_queue SET opened=? WHERE id=?', now(), r.id);
    this.sql.exec('UPDATE mail_campaigns SET opens=opens+1 WHERE id=?', r.campaign);
  }
  mailCampaigns() { return this.q('SELECT id,name,subject,status,created,updated,started,finished,total,sent,failed,opens,author,last_error,segment FROM mail_campaigns ORDER BY id DESC LIMIT 200'); }
  mailCampaign(id) { return this.one('SELECT * FROM mail_campaigns WHERE id=?', Number(id)); }
  mailCampaignSave(id, b, user) {
    const prev = id ? this.mailCampaign(id) : null;
    if (id && !prev) return { error: 'Campaña no encontrada.' };
    if (prev && ['enviando', 'enviada'].includes(prev.status)) return { error: 'Esta campaña ya se envió o se está enviando. Duplícala para hacer cambios.' };
    let d;
    try { d = cleanDesign({ ...(b.design || {}), subject: b.subject, preheader: b.preheader }); } catch (e) { return { error: e.message }; }
    const name = clean(b.name, 120) || clean(b.subject, 120) || 'Campaña sin título';
    const segment = JSON.stringify(b.segment && typeof b.segment === 'object' ? b.segment : {});
    const fields = [name, d.subject, d.preheader, JSON.stringify({ style: d.style, blocks: d.blocks }), d.html, segment, clean(b.from_name, 60), now()];
    if (prev) this.sql.exec('UPDATE mail_campaigns SET name=?, subject=?, preheader=?, design=?, html=?, segment=?, from_name=?, updated=? WHERE id=?', ...fields, prev.id);
    else this.sql.exec("INSERT INTO mail_campaigns (name,subject,preheader,design,html,segment,from_name,updated,created,author,status) VALUES (?,?,?,?,?,?,?,?,?,?,'borrador')", ...fields, now(), clean(user, 120));
    const row = prev ? this.mailCampaign(prev.id) : this.one('SELECT * FROM mail_campaigns ORDER BY id DESC LIMIT 1');
    if (!prev) this.log(user, 'campaña creada', name);
    return { ok: true, item: row };
  }
  mailCampaignDuplicate(id, user) {
    const c = this.mailCampaign(id);
    if (!c) return { error: 'Campaña no encontrada.' };
    this.sql.exec("INSERT INTO mail_campaigns (name,subject,preheader,design,html,segment,from_name,updated,created,author,status) VALUES (?,?,?,?,?,?,?,?,?,?,'borrador')", `${c.name} (copia)`.slice(0, 120), c.subject, c.preheader, c.design, c.html, c.segment, c.from_name || '', now(), now(), clean(user, 120));
    return { ok: true, item: this.one('SELECT * FROM mail_campaigns ORDER BY id DESC LIMIT 1') };
  }
  mailCampaignDelete(id, user) {
    const c = this.mailCampaign(id);
    if (!c) return { ok: true };
    this.sql.exec('DELETE FROM mail_queue WHERE campaign=?', c.id);
    this.sql.exec('DELETE FROM mail_campaigns WHERE id=?', c.id);
    this.log(user, 'campaña eliminada', c.name);
    return { ok: true };
  }
  mailAudience(segment) {
    this.mailSync();
    const s = segment || {};
    const { sql, b } = this.mailWhere({ status: 'activos', sources: s.all ? [] : s.sources || [], tags: s.tags || [] });
    if (!s.all && !(s.sources || []).length && !(s.tags || []).length) return { count: 0 };
    return { count: this.one(`SELECT count(*) AS n FROM mail_contacts ${sql}`, ...b).n };
  }
  async mailCampaignStart(id, segment, origin, user) {
    const c = this.mailCampaign(id);
    if (!c) return { error: 'Campaña no encontrada.' };
    if (c.status !== 'borrador') return { error: 'La campaña ya se envió.' };
    if (!c.subject) return { error: 'Escribe el asunto antes de enviar.' };
    const s = segment || JSON.parse(c.segment || '{}');
    if (!s.all && !(s.sources || []).length && !(s.tags || []).length) return { error: 'Elige a quién enviar (origen o etiquetas).' };
    this.mailSync();
    const { sql, b } = this.mailWhere({ status: 'activos', sources: s.all ? [] : s.sources || [], tags: s.tags || [] });
    const list = this.q(`SELECT email,name FROM mail_contacts ${sql} LIMIT 20000`, ...b);
    if (!list.length) return { error: 'No hay destinatarios activos en ese segmento.' };
    for (const r of list) this.sql.exec("INSERT OR IGNORE INTO mail_queue (campaign,email,name,status,ts) VALUES (?,?,?,'pendiente',?)", c.id, r.email, r.name || '', now());
    this.sql.exec("UPDATE mail_campaigns SET status='enviando', segment=?, started=?, total=?, origin=?, last_error='' WHERE id=?", JSON.stringify(s), now(), list.length, String(origin || this.origin()), c.id);
    this.log(user, 'campaña enviada', `${c.name} → ${list.length}`);
    await this.mailWake();
    return { ok: true, total: list.length };
  }
  async mailCampaignPause(id, pause, user) {
    const c = this.mailCampaign(id);
    if (!c) return { error: 'Campaña no encontrada.' };
    if (pause && c.status === 'enviando') this.sql.exec("UPDATE mail_campaigns SET status='pausada' WHERE id=?", c.id);
    if (!pause && c.status === 'pausada') { this.sql.exec("UPDATE mail_campaigns SET status='enviando', last_error='' WHERE id=?", c.id); await this.mailWake(); }
    this.log(user, pause ? 'campaña pausada' : 'campaña reanudada', c.name);
    return { ok: true, item: this.mailCampaign(c.id) };
  }
  mailRecipients(id, status) {
    const w = status ? 'AND status=?' : '';
    return this.q(`SELECT id,email,name,status,error,ts,opened FROM mail_queue WHERE campaign=? ${w} ORDER BY id LIMIT 1000`, Number(id), ...(status ? [status] : []));
  }
  mailSending() { return !!this.one("SELECT id FROM mail_campaigns WHERE status='enviando' LIMIT 1"); }
  async mailWake() { const a = await this.ctx.storage.getAlarm(); if (!a || a > Date.now() + 3000) await this.ctx.storage.setAlarm(Date.now() + 1500); }
  /* Envía el siguiente lote de la campaña en curso (lo llama la alarma y la pantalla de Mailing) */
  async mailTick() {
    const t = now();
    this.sql.exec("UPDATE mail_queue SET status='pendiente' WHERE status='enviando' AND ts<?", t - 120000);
    const c = this.one("SELECT * FROM mail_campaigns WHERE status='enviando' ORDER BY started LIMIT 1");
    if (!c) return { ok: true, idle: true };
    const rows = this.q("SELECT id,email,name FROM mail_queue WHERE campaign=? AND status='pendiente' ORDER BY id LIMIT ?", c.id, BATCH);
    if (rows.length) {
      const ids = rows.map((r) => r.id);
      const ph = ids.map(() => '?').join(',');
      this.sql.exec(`UPDATE mail_queue SET status='enviando', ts=? WHERE id IN (${ph})`, t, ...ids);
      const off = new Set(this.q(`SELECT email FROM mail_contacts WHERE unsub>0 AND email IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.email)).map((r) => r.email));
      const C = (this.getPublished() || {}).content || {};
      const secret = this.mailSecret();
      const go = rows.filter((r) => !off.has(r.email));
      const mails = [];
      for (const r of go) mails.push(await campaignMail(C, c, r, c.origin || this.origin(), secret));
      const res = await sendBatch(this.env, mails, (C.settings || {}).email);
      for (const r of rows) {
        if (off.has(r.email)) this.sql.exec("UPDATE mail_queue SET status='omitido', error='Se dio de baja', ts=? WHERE id=?", now(), r.id);
        else if (res.ok) this.sql.exec("UPDATE mail_queue SET status='enviado', error='', ts=? WHERE id=?", now(), r.id);
        else if (res.status === 'sin-clave' || res.status === 'limite') this.sql.exec("UPDATE mail_queue SET status='pendiente', ts=? WHERE id=?", now(), r.id);
        else this.sql.exec("UPDATE mail_queue SET status='error', error=?, ts=? WHERE id=?", clean(res.error, 300), now(), r.id);
      }
      if (res.status === 'sin-clave') this.sql.exec("UPDATE mail_campaigns SET status='pausada', last_error=? WHERE id=?", res.error, c.id);
      else if (!res.ok) this.sql.exec('UPDATE mail_campaigns SET last_error=? WHERE id=?', clean(res.error, 300), c.id);
    }
    const n = (st) => this.one('SELECT count(*) AS n FROM mail_queue WHERE campaign=? AND status=?', c.id, st).n;
    const pending = n('pendiente') + n('enviando');
    this.sql.exec('UPDATE mail_campaigns SET sent=?, failed=?, updated=? WHERE id=?', n('enviado'), n('error'), now(), c.id);
    if (!pending) this.sql.exec("UPDATE mail_campaigns SET status='enviada', finished=? WHERE id=? AND status='enviando'", now(), c.id);
    return { ok: true, item: this.mailCampaign(c.id), pending };
  }
}
