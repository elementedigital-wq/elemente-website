<?php
/* Escudo anti-spam (versión PHP de src/site/spam.js y worker/guard.js; mismas reglas).
   Capas: trampa oculta, verificación invisible (token firmado de un solo uso con prueba de
   trabajo), tiempo mínimo, duplicados, listas de bloqueo, contenido sospechoso y Cloudflare
   Turnstile opcional. Resultado: ok, spam (cuarentena sin correos) o block (descartado en silencio). */
declare(strict_types=1);

const EL_SPAM_DEFAULTS = ['enabled' => true, 'pow' => true, 'difficulty' => 14, 'minSeconds' => 3, 'maxLinks' => 1, 'noJs' => 'spam', 'builtinWords' => true, 'latinOnly' => true, 'disposable' => true, 'blockWords' => '', 'blockEmails' => '', 'blockIps' => '', 'turnstileSiteKey' => ''];
const EL_SPAM_FORMS = ['contact', 'comments', 'quote'];
const EL_GUARD_TTL = 6 * 3600000;
const EL_STRONG_WORDS = ['viagra', 'cialis', 'levitra', 'casino', 'porn', 'porno', 'xxx', 'escort', 'onlyfans', 'nude', 'sexcam', 'hentai', 'replica watches', 'payday loan', 'binary option', 'opciones binarias', 'crypto signals', 'forex signals', 'kamagra', 'tramadol', 'xanax'];
const EL_WEAK_WORDS = ['bitcoin', 'crypto', 'criptomoneda', 'forex', 'backlink', 'guest post', 'seo services', 'seo expert', 'first page of google', 'rank your website', 'increase your traffic', 'web traffic', 'buy followers', 'comprar seguidores', 'make money', 'ganar dinero', 'work from home', 'trabaja desde casa', 'loan', 'préstamo rápido', 'click here', 'haz clic aquí', 'limited time', '100% free', 'dating', 'betting', 'apuestas', 'unsubscribe', 'lead generation', 'outsourcing', 'app development company', 'dear sir', 'dear website owner', 'i noticed your website', 'we are a team of', 'whatsapp me', 'telegram'];
const EL_DISPOSABLE = ['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', '10minutemail.net', 'temp-mail.org', 'tempmail.com', 'tempmail.net', 'tempmailo.com', 'tempr.email', 'yopmail.com', 'yopmail.net', 'trashmail.com', 'trashmail.de', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc', 'mohmal.com', 'emailondeck.com', 'fakeinbox.com', 'throwawaymail.com', 'mintemail.com', 'mytemp.email', 'spamgourmet.com', 'mailnesia.com', 'mailcatch.com', 'moakt.com', 'tmail.ws', 'tmpmail.org', 'tmpmail.net', 'burnermail.io', 'inboxkitten.com', 'mail.tm', 'emailfake.com', 'luxusmail.org', 'harakirimail.com', 'mailpoof.com', 'spambox.us', 'grr.la', 'mailsac.com', 'discard.email', 'linshiyouxiang.net', 'byom.de', 'cock.li'];

function el_spam_config(array $C): array { return array_merge(EL_SPAM_DEFAULTS, (array) ($C['settings']['antispam'] ?? [])); }
function el_spam_list($v): array { return array_values(array_filter(array_map(fn($x) => mb_strtolower(trim($x)), preg_split('/[\n,;]+/', (string) $v)), fn($x) => $x !== '')); }

function el_spam_ip_blocked(string $ip, array $cfg): bool {
  $v = strtolower($ip);
  if ($v === '') return false;
  foreach (el_spam_list($cfg['blockIps'] ?? '') as $r) {
    if (str_ends_with($r, '*') ? str_starts_with($v, substr($r, 0, -1)) : ((str_ends_with($r, '.') || str_ends_with($r, ':')) ? str_starts_with($v, $r) : $v === $r)) return true;
  }
  return false;
}
function el_spam_email_blocked(string $email, array $cfg): bool {
  $e = mb_strtolower(trim($email));
  if ($e === '') return false;
  $dom = explode('@', $e)[1] ?? '';
  foreach (el_spam_list($cfg['blockEmails'] ?? '') as $r) {
    if (str_contains($r, '@') && !str_starts_with($r, '@')) { if ($e === $r) return true; continue; }
    $d = ltrim($r, '@');
    if ($dom === $d || str_ends_with($dom, ".$d")) return true;
  }
  return false;
}
function el_spam_disposable(string $email): bool {
  $dom = mb_strtolower(explode('@', $email)[1] ?? '');
  if ($dom === '') return false;
  foreach (EL_DISPOSABLE as $d) if ($dom === $d || str_ends_with($dom, ".$d")) return true;
  return false;
}
function el_spam_has_word(string $text, string $w): bool {
  if (preg_match('/^[\p{L}\d ]+$/u', $w)) return (bool) preg_match('/(^|[^\p{L}\d])' . preg_quote($w, '/') . '($|[^\p{L}\d])/iu', $text);
  return str_contains($text, $w);
}
function el_spam_gibberish(string $text): bool {
  preg_match_all('/\p{L}{9,}/u', $text, $m);
  foreach ($m[0] as $w) {
    if (!preg_match('/[aeiouáéíóúüyàèìòù]/iu', $w)) return true;
    if (preg_match('/[a-z]/', $w) && preg_match_all('/[A-Z]/', mb_substr($w, 1)) >= 3 && !preg_match('/^[A-Z]+$/', $w)) return true;
  }
  return false;
}
function el_spam_links(string $text): int { return preg_match_all('#(https?://|www\.)[^\s<>"\']+#i', $text); }

/* $in: form, cfg, honeypot, guard [status, ageMs], turnstile (null|bool), ip, email, name, text, duplicate */
function el_spam_check(array $in): array {
  $cfg = array_merge(EL_SPAM_DEFAULTS, (array) ($in['cfg'] ?? []));
  $block = fn($r) => ['action' => 'block', 'reasons' => [$r]];
  if (!empty($in['honeypot'])) return $block('trampa');
  if (($cfg['enabled'] ?? true) === false) return ['action' => 'ok', 'reasons' => []];
  if (el_spam_ip_blocked((string) ($in['ip'] ?? ''), $cfg)) return $block('ip-bloqueada');
  if (el_spam_email_blocked((string) ($in['email'] ?? ''), $cfg)) return $block('correo-bloqueado');
  if (($in['turnstile'] ?? null) === false) return $block('captcha');
  $reasons = [];
  $g = $in['guard'] ?? [];
  if (($cfg['pow'] ?? true) !== false) {
    $st = $g['status'] ?? 'missing';
    if ($st === 'invalid' || $st === 'wrongform') return $block('token-invalido');
    if ($st === 'reused') return $block('token-usado');
    if ($st === 'missing') { if (($cfg['noJs'] ?? 'spam') === 'block') return $block('sin-verificacion'); $reasons[] = 'sin-verificacion'; }
    if ($st === 'expired') $reasons[] = 'token-caducado';
    if ($st === 'ok' && ($g['ageMs'] ?? 0) < max(0, (float) ($cfg['minSeconds'] ?? 0)) * 1000) $reasons[] = 'rapido';
  }
  $name = (string) ($in['name'] ?? '');
  $text = (string) ($in['text'] ?? '');
  $all = mb_strtolower("$name\n$text");
  $weak = 0;
  if (el_spam_links($text) > max(0, (int) ($cfg['maxLinks'] ?? 1))) $reasons[] = 'enlaces';
  if (preg_match('#https?://|www\.|\.(com|net|ru|xyz|top|info)\b|@#i', $name)) $reasons[] = 'nombre-enlace';
  if (preg_match('#<\s*a\s|</?(div|span|script|iframe|img|p|b|strong)\b[^>]*>|\[(url|link|img)[=\]]#i', $all)) $reasons[] = 'html';
  foreach (el_spam_list($cfg['blockWords'] ?? '') as $w) if (el_spam_has_word($all, $w)) { $reasons[] = 'palabra-bloqueada'; break; }
  if (($cfg['builtinWords'] ?? true) !== false) {
    $strong = false;
    foreach (EL_STRONG_WORDS as $w) if (el_spam_has_word($all, $w)) { $strong = true; break; }
    if ($strong) $reasons[] = 'vocabulario';
    else foreach (EL_WEAK_WORDS as $w) if (el_spam_has_word($all, $w)) $weak++;
  }
  if (($cfg['latinOnly'] ?? true) !== false) {
    $letters = preg_match_all('/\p{L}/u', $all);
    $latin = preg_match_all('/\p{Latin}/u', $all);
    if ($letters >= 12 && $latin / $letters < 0.7) $reasons[] = 'alfabeto';
  }
  if (el_spam_gibberish("$name $text")) $weak++;
  if (($cfg['disposable'] ?? true) !== false && el_spam_disposable((string) ($in['email'] ?? ''))) $reasons[] = 'desechable';
  if (!empty($in['duplicate'])) $reasons[] = 'duplicado';
  if ($weak >= 2) $reasons[] = 'sospechoso';
  return ['action' => $reasons ? 'spam' : 'ok', 'reasons' => $reasons];
}

/* Huella del contenido (misma fórmula que contentKey en spam.js: FNV-1a 32 bits) */
function el_spam_content_key(string $form, string $email, string $text): string {
  $norm = mb_substr(trim((string) preg_replace('/\s+/u', ' ', mb_strtolower($text))), 0, 400);
  $s = $form . '|' . mb_strtolower(trim($email)) . '|' . $norm;
  $h = 2166136261;
  $units = mb_convert_encoding($s, 'UTF-16LE', 'UTF-8');
  $n = intdiv(strlen($units), 2);
  for ($i = 0; $i < $n; $i++) {
    $c = ord($units[2 * $i]) | (ord($units[2 * $i + 1]) << 8);
    $h ^= $c;
    $h = ($h * 16777619) & 0xFFFFFFFF;
  }
  return base_convert((string) $h, 10, 36) . base_convert((string) $n, 10, 36);
}

/* ---------- verificación invisible ---------- */
function el_guard_issue(string $secret, string $form, $difficulty): array {
  $d = min(20, max(8, (int) $difficulty ?: 14));
  $salt = bin2hex(random_bytes(12));
  $p = el_b64url(json_encode(['f' => $form, 't' => el_now(), 's' => $salt, 'd' => $d]));
  return ['c' => $p . '.' . el_b64url(hash_hmac('sha256', $p, $secret, true)), 's' => $salt, 'd' => $d];
}
function el_zero_bits(string $bin): int {
  $n = 0;
  for ($i = 0, $l = strlen($bin); $i < $l; $i++) {
    $b = ord($bin[$i]);
    if ($b === 0) { $n += 8; continue; }
    for ($k = 7; $k >= 0 && !($b & (1 << $k)); $k--) $n++;
    break;
  }
  return $n;
}
function el_guard_verify(string $secret, string $form, string $token): array {
  if ($token === '') return ['status' => 'missing'];
  $parts = explode('.', $token);
  if (count($parts) !== 3 || strlen($parts[0]) > 400) return ['status' => 'invalid'];
  [$p, $sig, $n] = $parts;
  if (!hash_equals(el_b64url(hash_hmac('sha256', $p, $secret, true)), $sig)) return ['status' => 'invalid'];
  $o = json_decode((string) base64_decode(strtr($p, '-_', '+/')), true);
  if (!is_array($o) || ($o['f'] ?? '') !== $form) return ['status' => 'wrongform'];
  if (!preg_match('/^\d{1,10}$/', $n)) return ['status' => 'invalid'];
  if (el_zero_bits(hash('sha256', ($o['s'] ?? '') . $n, true)) < (int) ($o['d'] ?? 99)) return ['status' => 'invalid'];
  $age = el_now() - (int) ($o['t'] ?? 0);
  if ($age < 0) return ['status' => 'invalid'];
  return ['status' => $age > EL_GUARD_TTL ? 'expired' : 'ok', 'salt' => (string) $o['s'], 'ageMs' => $age];
}

function el_turnstile_ok(string $secret, string $response, string $ip): ?bool {
  if ($response === '') return false;
  $ch = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query(['secret' => $secret, 'response' => mb_substr($response, 0, 2048), 'remoteip' => $ip]), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8]);
  $out = curl_exec($ch);
  $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  if ($out === false || $code >= 500) return null; /* Cloudflare caído: no se castiga a la persona */
  $j = json_decode((string) $out, true);
  return !empty($j['success']);
}

/* Aplica todas las capas a un envío */
function el_shield(Store $s, array $C, string $form, array $b, array $fields): array {
  $cfg = el_spam_config($C);
  $ip = el_ip();
  $on = ($cfg['enabled'] ?? true) !== false;
  $guard = $on && ($cfg['pow'] ?? true) !== false ? $s->guardVerify($form, (string) ($b['_g'] ?? '')) : ['status' => 'ok', 'ageMs' => 1e9];
  $turnstile = null;
  if ($on && !empty($cfg['turnstileSiteKey'])) { $sec = $s->turnstileSecret(); if ($sec) $turnstile = el_turnstile_ok($sec, (string) ($b['cf-turnstile-response'] ?? ''), $ip); }
  $key = el_spam_content_key($form, (string) ($fields['email'] ?? ''), (string) ($fields['text'] ?? ''));
  $dup = $on ? $s->isSeen($key) : false;
  $r = el_spam_check(['form' => $form, 'cfg' => $cfg, 'honeypot' => $b['website'] ?? '', 'guard' => $guard, 'turnstile' => $turnstile, 'ip' => $ip, 'duplicate' => $dup] + $fields);
  if ($r['action'] !== 'ok') $s->recordSpam(['form' => $form, 'action' => $r['action'], 'reasons' => $r['reasons'], 'ip' => $ip, 'email' => $fields['email'] ?? '', 'sample' => mb_substr(($fields['name'] ?? '') . ': ' . ($fields['text'] ?? ''), 0, 300)]);
  return $r + ['key' => $key];
}
