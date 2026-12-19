<?php
/* Utilidades criptográficas: compatibles con worker/crypto.js (mismos hashes PBKDF2-SHA256 en base64),
   para que las contraseñas migradas desde Cloudflare sigan funcionando. */

const PBKDF2_ITER = 100000;

function el_b64url(string $bin): string { return rtrim(strtr(base64_encode($bin), '+/', '-_'), '='); }
function el_random_token(int $bytes = 32): string { return el_b64url(random_bytes($bytes)); }
function el_random_id(int $bytes = 9): string { return bin2hex(random_bytes($bytes)); }
function el_sha256(string $text): string { return base64_encode(hash('sha256', $text, true)); }
function el_hash_password(string $password, string $saltB64, int $iterations = PBKDF2_ITER): string {
  $salt = base64_decode($saltB64, true);
  if ($salt === false) $salt = '';
  return base64_encode(hash_pbkdf2('sha256', $password, $salt, max(1, $iterations), 32, true));
}
function el_new_salt(): string { return base64_encode(random_bytes(16)); }
function el_safe_equal($a, $b): bool { return hash_equals((string) $a, (string) $b); }
function el_recovery_code(): string {
  $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  $s = '';
  foreach (str_split(random_bytes(12)) as $c) $s .= $alphabet[ord($c) % strlen($alphabet)];
  return substr($s, 0, 4) . '-' . substr($s, 4, 4) . '-' . substr($s, 8, 4);
}
