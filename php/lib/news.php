<?php
/* Elemente — Radar de noticias (versión PHP de worker/news.js).
   Recolecta feeds RSS/Atom (sitios, blogs y canales de YouTube; redes sociales
   mediante puentes RSS), normaliza, deduplica, categoriza en español e inglés,
   puntúa y aprende de los clics. Detecta videos de YouTube, TikTok, Instagram y
   Vimeo (en el enlace o incrustados en el artículo) para reproducirlos en la
   página sin API externas, y guarda el enlace a la discusión (Reddit, Hacker
   News, comentarios del blog). Pensado para hosting compartido: se ejecuta por
   lotes desde el cron con un presupuesto de tiempo para no superar
   max_execution_time. Sin dependencias (solo curl; intl opcional).

   Equivalencia con JavaScript: las cadenas se miden y recortan en unidades
   UTF-16 (como String.length/slice), las expresiones regulares usan las mismas
   clases de espacios que \s de JS, las URL siguen el estándar WHATWG (new URL)
   y Date.parse imita al analizador de V8. Los ids (hashId) son idénticos. */

const NEWS_UA = 'Mozilla/5.0 (compatible; ElementeRadar/1.0; +https://elemente-website.elemente-digital.workers.dev/noticias.html)';
const NEWS_MAX_FEED_BYTES = 400000;
const NEWS_DEFAULT_ORIGIN = 'https://elemente-website.elemente-digital.workers.dev';
/* Clase de espacios equivalente a \s de JavaScript (para usar dentro de [...] con /u) */
const NEWS_WS = '\t\n\x{0B}\f\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}';
/* Presupuesto por ejecución (segundos): no se empiezan nuevas lecturas pasado este tiempo */
const NEWS_TIME_BUDGET = 25;

if ((int) ini_get('pcre.backtrack_limit') < 5000000) @ini_set('pcre.backtrack_limit', '5000000');

/* =====================================================================
   Utilidades que imitan la semántica de JavaScript
   ===================================================================== */

/* Date.now() (ms). Se puede fijar en pruebas con $GLOBALS['news_now_override'] (int o callable). */
function news_now(): int {
  $o = $GLOBALS['news_now_override'] ?? null;
  if ($o !== null) return (int) (is_callable($o) ? $o() : $o);
  return (int) floor(microtime(true) * 1000);
}

/* Veracidad de JS: null, false, 0, NaN y '' son falsos ('0' y [] son verdaderos) */
function news_truthy($v): bool {
  if ($v === null || $v === false || $v === '' || $v === 0) return false;
  if (is_float($v)) return !($v == 0.0 || is_nan($v));
  return true;
}

/* Number → string como JS */
function news_num_str($n): string {
  if (is_int($n)) return (string) $n;
  if (!is_float($n)) return (string) $n;
  if (is_nan($n)) return 'NaN';
  if (is_infinite($n)) return $n > 0 ? 'Infinity' : '-Infinity';
  if ($n == 0.0) return '0';
  if (floor($n) == $n && abs($n) < 1e21) return sprintf('%.0f', $n);
  $s = json_encode($n, JSON_PRESERVE_ZERO_FRACTION);
  if (abs($n) >= 1e21 || abs($n) < 1e-6) {
    $s = preg_replace('/\.0(?=e)/i', '', strtolower($s));
    $s = preg_replace('/e(?=[0-9])/', 'e+', $s);
  }
  return $s;
}

/* ToString de JS (para plantillas `${x}`); $exists=false representa undefined */
function news_js_str($v, bool $exists = true): string {
  if (!$exists) return 'undefined';
  if ($v === null) return 'null';
  if ($v === true) return 'true';
  if ($v === false) return 'false';
  if (is_int($v) || is_float($v)) return news_num_str($v);
  if (is_array($v)) return array_is_list($v) ? implode(',', array_map(fn($x) => ($x === null ? '' : news_js_str($x)), $v)) : '[object Object]';
  return news_utf8((string) $v);
}

/* `${obj.key}` con semántica de undefined */
function news_tpl($arr, string $key): string {
  return is_array($arr) && array_key_exists($key, $arr) ? news_js_str($arr[$key]) : 'undefined';
}

/* String(s || '') */
function news_s($v): string { return news_truthy($v) ? news_js_str($v) : ''; }

/* Garantiza UTF-8 válido (como TextDecoder: secuencias inválidas → U+FFFD) */
function news_utf8(string $s): string {
  if ($s === '' || mb_check_encoding($s, 'UTF-8')) return $s;
  $prev = mb_substitute_character();
  mb_substitute_character(0xFFFD);
  $out = mb_convert_encoding($s, 'UTF-8', 'UTF-8');
  mb_substitute_character($prev);
  return $out;
}

/* ---- longitud y cortes en unidades UTF-16 (String.length / slice / lastIndexOf de JS) ---- */
function news_u16(string $s): string { return $s === '' ? '' : mb_convert_encoding($s, 'UTF-16BE', 'UTF-8'); }
function news_from_u16(string $u): string {
  if ($u === '') return '';
  /* las mitades de pares sueltas (corte dentro de un emoji) quedan como U+FFFD al codificarse en UTF-8 */
  $n = strlen($u);
  $out = '';
  $chunk = '';
  for ($i = 0; $i < $n; $i += 2) {
    $c = (ord($u[$i]) << 8) | ord($u[$i + 1]);
    if ($c >= 0xD800 && $c <= 0xDBFF) {
      $d = $i + 3 < $n ? ((ord($u[$i + 2]) << 8) | ord($u[$i + 3])) : 0;
      if ($d >= 0xDC00 && $d <= 0xDFFF) { $chunk .= substr($u, $i, 4); $i += 2; continue; }
      $chunk .= "\xFF\xFD";
    } elseif ($c >= 0xDC00 && $c <= 0xDFFF) {
      $chunk .= "\xFF\xFD";
    } else {
      $chunk .= $u[$i] . $u[$i + 1];
    }
    if (strlen($chunk) > 65536) { $out .= mb_convert_encoding($chunk, 'UTF-8', 'UTF-16BE'); $chunk = ''; }
  }
  return $out . ($chunk === '' ? '' : mb_convert_encoding($chunk, 'UTF-8', 'UTF-16BE'));
}
function news_len(string $s): int {
  if ($s === '') return 0;
  if (!preg_match('/[\x80-\xFF]/', $s)) return strlen($s);
  return intdiv(strlen(news_u16($s)), 2);
}
function news_slice(string $s, int $start, ?int $end = null): string {
  $ascii = !preg_match('/[\x80-\xFF]/', $s);
  $u = $ascii ? $s : news_u16($s);
  $len = $ascii ? strlen($u) : intdiv(strlen($u), 2);
  $a = $start < 0 ? max($len + $start, 0) : min($start, $len);
  $b = $end === null ? $len : ($end < 0 ? max($len + $end, 0) : min($end, $len));
  if ($b <= $a) return '';
  if ($a === 0 && $b === $len) return $s;
  return $ascii ? substr($u, $a, $b - $a) : news_from_u16(substr($u, 2 * $a, 2 * ($b - $a)));
}

/* String.prototype.trim de JS */
function news_trim(string $s): string {
  return preg_replace('/^[' . NEWS_WS . ']+|[' . NEWS_WS . ']+$/uD', '', $s) ?? trim($s);
}

/* Number(x) de JS → int|float (NAN si no es numérico) */
function news_js_number($v) {
  if ($v === null || $v === false) return 0;
  if ($v === true) return 1;
  if (is_int($v) || is_float($v)) return $v;
  if (is_array($v)) return NAN;
  $s = news_trim((string) $v);
  if ($s === '') return 0;
  if (preg_match('/^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:e[+-]?[0-9]+)?$/iD', $s)) {
    $f = (float) $s;
    return (floor($f) == $f && abs($f) <= PHP_INT_MAX / 2) ? (int) $f : $f;
  }
  if (preg_match('/^0x([0-9a-f]+)$/iD', $s, $m)) return hexdec($m[1]);
  if (preg_match('/^0o([0-7]+)$/iD', $s, $m)) return octdec($m[1]);
  if (preg_match('/^0b([01]+)$/iD', $s, $m)) return bindec($m[1]);
  if (preg_match('/^([+-])?Infinity$/D', $s, $m)) return ($m[1] ?? '') === '-' ? -INF : INF;
  return NAN;
}

/* Math.round de JS (las mitades redondean hacia +∞) */
function news_round($x) {
  if (!is_finite((float) $x)) return $x;
  $r = floor($x);
  if ($x - $r >= 0.5) $r += 1;
  return (abs($r) < PHP_INT_MAX / 2) ? (int) $r : $r;
}

/* encodeURIComponent */
function news_encode_uri_component($s): string {
  return strtr(rawurlencode(news_js_str($s)), ['%21' => '!', '%2A' => '*', '%27' => "'", '%28' => '(', '%29' => ')']);
}

/* preg_replace que nunca devuelve null (si PCRE falla, deja el texto igual) */
function news_re_replace(string $re, $rep, string $s, int $limit = -1): string {
  $r = is_callable($rep) && !is_string($rep) ? preg_replace_callback($re, $rep, $s, $limit) : preg_replace($re, $rep, $s, $limit);
  return $r ?? $s;
}

/* ms → toISOString() */
function news_iso($ms): string {
  $ms = (int) $ms;
  $sec = intdiv($ms, 1000);
  $rem = $ms % 1000;
  if ($rem < 0) { $rem += 1000; $sec -= 1; }
  $y = (int) gmdate('Y', $sec);
  $ys = $y < 0 ? '-' . sprintf('%06d', -$y) : ($y > 9999 ? '+' . sprintf('%06d', $y) : sprintf('%04d', $y));
  return $ys . gmdate('-m-d\TH:i:s', $sec) . sprintf('.%03dZ', $rem);
}

/* Días desde 1970-01-01 para una fecha (proleptic gregoriano), con meses fuera de rango normalizados */
function news_days_from_civil(int $y, int $m, int $d): int {
  $y += intdiv($m - 1 - (($m - 1) % 12 + 12) % 12, 12);
  $m = (($m - 1) % 12 + 12) % 12 + 1;
  $y -= $m <= 2 ? 1 : 0;
  $era = intdiv($y >= 0 ? $y : $y - 399, 400);
  $yoe = $y - $era * 400;
  $doy = intdiv(153 * ($m + ($m > 2 ? -3 : 9)) + 2, 5) + $d - 1;
  $doe = $yoe * 365 + intdiv($yoe, 4) - intdiv($yoe, 100) + $doy;
  return $era * 146097 + $doe - 719468;
}

/* =====================================================================
   Date.parse (analizador de V8: ISO 8601/ES5 + formato heredado RFC 2822 y variantes).
   La zona local es UTC (como en Cloudflare Workers). Devuelve ms o null (NaN).
   ===================================================================== */
function news_date_tokens(string $s): array {
  $t = [];
  $n = strlen($s);
  $i = 0;
  while ($i < $n) {
    $c = $s[$i];
    if (ctype_digit($c)) {
      /* como V8: se ignoran los ceros iniciales y se leen hasta 9 cifras significativas */
      $j = $i; $v = 0; $sig = 0;
      while ($j < $n && $s[$j] === '0') $j++;
      while ($j < $n && ctype_digit($s[$j])) { if ($sig < 9) $v = $v * 10 + (ord($s[$j]) - 48); $sig++; $j++; }
      $t[] = ['num', $v, $j - $i];
      $i = $j;
      continue;
    }
    /* espacios (incluye los Unicode de JS) */
    if (preg_match('/\G[' . NEWS_WS . ']+/u', $s, $m, 0, $i)) { $t[] = ['ws']; $i += strlen($m[0]); continue; }
    if ($c === '(') {
      $depth = 0;
      while ($i < $n) { if ($s[$i] === '(') $depth++; elseif ($s[$i] === ')') { $depth--; if ($depth === 0) { $i++; break; } } $i++; }
      $t[] = ['ws'];
      continue;
    }
    if (ord($c) >= 65) {
      /* palabra: caracteres >= 'A' que no sean espacios */
      $j = $i; $w = '';
      while ($j < $n) {
        if (ord($s[$j]) < 65) break;
        if (preg_match('/\G[' . NEWS_WS . ']/u', $s, $mm, 0, $j)) break;
        $j++;
      }
      $word = substr($s, $i, $j - $i);
      $chars = preg_split('//u', $word, -1, PREG_SPLIT_NO_EMPTY) ?: str_split($word);
      $len = count($chars);
      $pre = '';
      for ($k = 0; $k < 3 && $k < $len; $k++) { $cp = mb_ord($chars[$k]) ?: 0; $pre .= $cp < 128 ? chr($cp | 0x20) : "\x01"; }
      $t[] = ['word', $pre, $len];
      $i = $j;
      continue;
    }
    $t[] = ['sym', $c];
    $i++;
  }
  $t[] = ['end'];
  return $t;
}
function news_date_keyword(array $tok): ?array {
  static $table = [
    'jan' => ['month', 1], 'feb' => ['month', 2], 'mar' => ['month', 3], 'apr' => ['month', 4], 'may' => ['month', 5], 'jun' => ['month', 6],
    'jul' => ['month', 7], 'aug' => ['month', 8], 'sep' => ['month', 9], 'oct' => ['month', 10], 'nov' => ['month', 11], 'dec' => ['month', 12],
    'am' => ['ampm', 0], 'pm' => ['ampm', 12], 'ut' => ['tz', 0], 'utc' => ['tz', 0], 'z' => ['tz', 0], 'gmt' => ['tz', 0],
    'cdt' => ['tz', -5], 'cst' => ['tz', -6], 'edt' => ['tz', -4], 'est' => ['tz', -5], 'mdt' => ['tz', -6], 'mst' => ['tz', -7],
    'pdt' => ['tz', -7], 'pst' => ['tz', -8], 't' => ['tsep', 0],
  ];
  if ($tok[0] !== 'word') return null;
  [$_, $pre, $len] = $tok;
  if (!isset($table[$pre])) return null;
  $e = $table[$pre];
  if (strlen($pre) === 3 && $len > 3 && $e[0] !== 'month') return null;
  if (strlen($pre) < 3 && $len !== strlen($pre)) return null;
  return $e;
}
function news_date_parse($str): ?int {
  $s = news_js_str($str);
  $T = news_date_tokens($s);
  $p = 0;
  $peek = function () use (&$T, &$p) { return $T[$p]; };
  $next = function () use (&$T, &$p) { return $T[$p < count($T) - 1 ? $p++ : $p]; };
  $isFixed = fn($t, $n) => $t[0] === 'num' && $t[2] === $n;
  $skipSym = function ($c) use (&$T, &$p) { if ($T[$p][0] === 'sym' && $T[$p][1] === $c) { $p++; return true; } return false; };
  $isSym = fn($t, $c) => $t[0] === 'sym' && $t[1] === $c;
  $sign = fn($t) => ($t[0] === 'sym' && $t[1] === '+') ? 1 : (($t[0] === 'sym' && $t[1] === '-') ? -1 : 0);
  $kw = fn($t) => news_date_keyword($t);
  $isZ = fn($t) => $t[0] === 'word' && $t[1] === 'z' && $t[2] === 1;

  $day = []; $named = null; $iso = false;
  $time = []; $hourOffset = null;
  $tzSign = null; $tzH = null; $tzM = null;
  $dayAdd = function ($n) use (&$day) { if (count($day) < 3) { $day[] = $n; return true; } return false; };
  $timeAdd = function ($n) use (&$time) { if (count($time) < 4) { $time[] = $n; return true; } return false; };
  $timeAddFinal = function ($n) use (&$time, $timeAdd) { if (!$timeAdd($n)) return false; while (count($time) < 4) $time[] = 0; return true; };
  $timeExpecting = function ($n) use (&$time) { $i = count($time); return ($i === 1 && $n >= 0 && $n <= 59) || ($i === 2 && $n >= 0 && $n <= 59) || ($i === 3 && $n >= 0 && $n <= 999); };
  $tzSet = function ($h) use (&$tzSign, &$tzH, &$tzM) { $tzSign = $h < 0 ? -1 : 1; $tzH = abs($h); $tzM = 0; };
  $readMs = function ($tok) { $num = $tok[1]; $len = $tok[2]; if ($len === 1) $num *= 100; elseif ($len === 2) $num *= 10; elseif ($len > 3) { if ($len > 9) $len = 9; $f = 1; do { $f *= 10; $len--; } while ($len > 3); $num = intdiv($num, $f); } return $num; };

  /* --- ES5 / ISO --- */
  $unhandled = null;
  $es5 = (function () use (&$T, &$p, $peek, $next, $isFixed, $skipSym, $isSym, $sign, $kw, $isZ, $dayAdd, $timeAdd, $tzSet, $readMs, &$tzSign, &$tzH, &$tzM, &$time, &$iso, &$unhandled) {
    $t = $peek();
    if ($sign($t)) {
      $signTok = $next();
      if (!$isFixed($peek(), 6)) { $unhandled = $signTok; return true; }
      $y = $next()[1];
      if ($sign($signTok) < 0 && $y === 0) { $unhandled = $signTok; return true; }
      $dayAdd($sign($signTok) * $y);
    } elseif ($isFixed($t, 4)) {
      $dayAdd($next()[1]);
    } else { $unhandled = $next(); return true; }
    if ($skipSym('-')) {
      $t = $peek();
      if (!$isFixed($t, 2) || $t[1] < 1 || $t[1] > 12) { $unhandled = $next(); return true; }
      $dayAdd($next()[1]);
      if ($skipSym('-')) {
        $t = $peek();
        if (!$isFixed($t, 2) || $t[1] < 1 || $t[1] > 31) { $unhandled = $next(); return true; }
        $dayAdd($next()[1]);
      }
    }
    $k = $kw($peek());
    if (!$k || $k[0] !== 'tsep') {
      if ($peek()[0] !== 'end') { $unhandled = $next(); return true; }
    } else {
      $next();
      $t = $peek();
      if (!$isFixed($t, 2) || $t[1] > 24) return false;
      $h24 = $t[1] === 24;
      $timeAdd($next()[1]);
      if (!$skipSym(':')) return false;
      $t = $peek();
      if (!$isFixed($t, 2) || $t[1] > 59 || ($h24 && $t[1] > 0)) return false;
      $timeAdd($next()[1]);
      if ($skipSym(':')) {
        $t = $peek();
        if (!$isFixed($t, 2) || $t[1] > 59 || ($h24 && $t[1] > 0)) return false;
        $timeAdd($next()[1]);
        if ($skipSym('.')) {
          $t = $peek();
          if ($t[0] !== 'num' || ($h24 && $t[1] > 0)) return false;
          $timeAdd($readMs($next()));
        }
      }
      if ($isZ($peek())) { $next(); $tzSet(0); }
      elseif ($sign($peek())) {
        $tzSign = $sign($next());
        if ($isFixed($peek(), 4)) {
          $hm = $next()[1]; $h = intdiv($hm, 100); $mi = $hm % 100;
          if ($h > 23 || $mi > 59) return false;
          $tzH = $h; $tzM = $mi;
        } else {
          $t = $peek();
          if (!$isFixed($t, 2) || $t[1] > 23) return false;
          $tzH = $next()[1];
          if (!$skipSym(':')) return false;
          $t = $peek();
          if (!$isFixed($t, 2) || $t[1] > 59) return false;
          $tzM = $next()[1];
        }
      }
      if ($peek()[0] !== 'end') return false;
    }
    if ($tzSign === null && !$time) $tzSet(0);
    $iso = true;
    $unhandled = ['end'];
    return true;
  })();
  if (!$es5) return null;

  /* --- formato heredado --- */
  $hasNum = (bool) $day;
  for ($tok = $unhandled; $tok[0] !== 'end'; $tok = $next()) {
    if ($tok[0] === 'num') {
      $hasNum = true;
      $n = $tok[1];
      if ($skipSym(':')) {
        if ($skipSym(':')) {
          if ($time) return null;
          $timeAdd($n); $timeAdd(0);
        } else {
          if (!$timeAdd($n)) return null;
          if ($isSym($peek(), '.')) $next();
        }
      } elseif ($skipSym('.') && $timeExpecting($n)) {
        $timeAdd($n);
        if ($peek()[0] !== 'num') return null;
        $ms = $readMs($next());
        if ($ms < 0) return null;
        if (!$timeAddFinal($ms)) return null;
      } elseif ($tzH !== null && $tzM === null && $n >= 0 && $n <= 59) {
        $tzM = $n;
      } elseif ($timeExpecting($n)) {
        $timeAddFinal($n);
        $pk = $peek();
        if (!($pk[0] === 'end' || $pk[0] === 'ws' || $isZ($pk) || $sign($pk))) return null;
      } else {
        if (!$dayAdd($n)) return null;
        $skipSym('-');
      }
    } elseif ($tok[0] === 'word' && ($k = $kw($tok))) {
      if ($k[0] === 'ampm' && $time) $hourOffset = $k[1];
      elseif ($k[0] === 'month') { $named = $k[1]; $skipSym('-'); }
      elseif ($k[0] === 'tz' && $hasNum) $tzSet($k[1]);
      else {
        if ($hasNum) return null;
        if ($peek()[0] === 'num') return null;
      }
    } elseif ($tok[0] === 'word') {
      if ($hasNum) return null;
      if ($peek()[0] === 'num') return null;
    } elseif ($sign($tok) && (($tzH === 0 && $tzM === 0) || $time)) {
      $tzSign = $sign($tok);
      $n = 0; $len = 0;
      if ($peek()[0] === 'num') { $nt = $next(); $len = $nt[2]; $n = $nt[1]; }
      $hasNum = true;
      if ($isSym($peek(), ':')) { $tzH = $n; $tzM = null; }
      elseif ($len === 1 || $len === 2) { $tzH = $n; $tzM = 0; }
      elseif ($len === 3 || $len === 4) { $tzH = intdiv($n, 100); $tzM = $n % 100; }
      else return null;
    } elseif (($sign($tok) || ($tok[0] === 'sym' && $tok[1] === ')')) && $hasNum) {
      return null;
    }
  }

  /* día */
  if (!$day) return null;
  while (count($day) < 3) $day[] = 1;
  $isDay = fn($x) => $x >= 1 && $x <= 31;
  $year = 0;
  if ($named === null) {
    if ($iso || !$isDay($day[0])) { [$year, $month, $d] = $day; }
    else { $month = $day[0]; $d = $day[1]; $year = $day[2]; }
  } else {
    $month = $named;
    if (!$isDay($day[0])) { $year = $day[0]; $d = $day[1]; }
    else { $d = $day[0]; $year = $day[1]; }
  }
  if (!$iso) { if ($year >= 0 && $year <= 49) $year += 2000; elseif ($year >= 50 && $year <= 99) $year += 1900; }
  if ($month < 1 || $month > 12 || !$isDay($d)) return null;
  /* hora */
  while (count($time) < 4) $time[] = 0;
  [$hh, $mi, $ss, $ms] = $time;
  if ($hourOffset !== null) { if ($hh < 0 || $hh > 12) return null; $hh = $hh % 12 + $hourOffset; }
  if (!($hh >= 0 && $hh <= 23 && $mi >= 0 && $mi <= 59 && $ss >= 0 && $ss <= 59 && $ms >= 0 && $ms <= 999)) {
    if ($hh !== 24 || $mi !== 0 || $ss !== 0 || $ms !== 0) return null;
  }
  /* zona */
  $offset = 0;
  if ($tzSign !== null) { $offset = (($tzH ?? 0) * 3600 + ($tzM ?? 0) * 60) * $tzSign; }
  $days = news_days_from_civil($year, $month, $d);
  $t = $days * 86400000 + (($hh * 60 + $mi) * 60 + $ss) * 1000 + $ms - $offset * 1000;
  if (abs($t) > 8.64e15) return null;
  return (int) $t;
}

/* =====================================================================
   URL (WHATWG, como new URL() del navegador/Workers)
   ===================================================================== */
const NEWS_SPECIAL = ['http' => 80, 'https' => 443, 'ws' => 80, 'wss' => 443, 'ftp' => 21, 'file' => null];

function news_pct_encode(string $s, string $extra): string {
  /* codifica controles C0, todo > 0x7E y los caracteres de $extra */
  $out = '';
  $n = strlen($s);
  for ($i = 0; $i < $n; $i++) {
    $c = $s[$i];
    $o = ord($c);
    if ($o < 0x20 || $o > 0x7E || strpos($extra, $c) !== false) $out .= sprintf('%%%02X', $o);
    else $out .= $c;
  }
  return $out;
}
const NEWS_PCT_PATH = ' "#<>?`{}';
const NEWS_PCT_QUERY = ' "#<>';
const NEWS_PCT_SQUERY = ' "#<>\'';
const NEWS_PCT_FRAG = ' "<>`';
const NEWS_PCT_USER = ' "#<>?`{}/:;=@[\\]^|';

function news_pct_decode(string $s): string {
  return preg_replace_callback('/%([0-9A-Fa-f]{2})/', fn($m) => chr(hexdec($m[1])), $s);
}

function news_ipv4_number(string $p): ?int {
  if ($p === '') return null;
  $r = 10;
  if (strlen($p) >= 2 && ($p[0] === '0') && ($p[1] === 'x' || $p[1] === 'X')) { $p = substr($p, 2); $r = 16; }
  elseif (strlen($p) >= 2 && $p[0] === '0') { $p = substr($p, 1); $r = 8; }
  if ($p === '') return 0;
  $ok = $r === 10 ? ctype_digit($p) : ($r === 16 ? ctype_xdigit($p) : (bool) preg_match('/^[0-7]+$/D', $p));
  if (!$ok) return null;
  if (strlen($p) > 15) return PHP_INT_MAX;
  return (int) intval($p, $r);
}
function news_ends_in_number(string $h): bool {
  $parts = explode('.', $h);
  if (end($parts) === '') { if (count($parts) === 1) return false; array_pop($parts); }
  $last = end($parts);
  if ($last !== '' && ctype_digit($last)) return true;
  return $last !== '' && preg_match('/^0[xX][0-9A-Fa-f]*$/D', $last) === 1;
}
function news_ipv4_parse(string $h): ?string {
  $parts = explode('.', $h);
  if (end($parts) === '' && count($parts) > 1) array_pop($parts);
  if (count($parts) > 4) return null;
  $nums = [];
  foreach ($parts as $p) { $n = news_ipv4_number($p); if ($n === null) return null; $nums[] = $n; }
  $last = array_pop($nums);
  foreach ($nums as $n) if ($n > 255) return null;
  if ($last >= 256 ** (5 - count($parts))) return null;
  $ip = $last;
  foreach ($nums as $i => $n) $ip += $n * 256 ** (3 - $i);
  return implode('.', [($ip >> 24) & 255, ($ip >> 16) & 255, ($ip >> 8) & 255, $ip & 255]);
}
function news_ipv6_parse(string $in): ?string {
  $a = array_fill(0, 8, 0);
  $piece = 0; $compress = null; $p = 0; $n = strlen($in);
  $c = fn($i) => $i < $n ? $in[$i] : '';
  if ($c($p) === ':') { if ($c($p + 1) !== ':') return null; $p += 2; $piece++; $compress = $piece; }
  while ($c($p) !== '') {
    if ($piece === 8) return null;
    if ($c($p) === ':') { if ($compress !== null) return null; $p++; $piece++; $compress = $piece; continue; }
    $val = 0; $len = 0;
    while ($len < 4 && $c($p) !== '' && ctype_xdigit($c($p))) { $val = $val * 16 + hexdec($c($p)); $p++; $len++; }
    if ($c($p) === '.') {
      if ($len === 0) return null;
      $p -= $len;
      if ($piece > 6) return null;
      $seen = 0;
      while ($c($p) !== '') {
        $v4 = null;
        if ($seen > 0) { if ($c($p) === '.' && $seen < 4) $p++; else return null; }
        if ($c($p) === '' || !ctype_digit($c($p))) return null;
        while ($c($p) !== '' && ctype_digit($c($p))) {
          $num = (int) $c($p);
          if ($v4 === null) $v4 = $num; elseif ($v4 === 0) return null; else $v4 = $v4 * 10 + $num;
          if ($v4 > 255) return null;
          $p++;
        }
        $a[$piece] = $a[$piece] * 256 + $v4;
        $seen++;
        if ($seen === 2 || $seen === 4) $piece++;
      }
      if ($seen !== 4) return null;
      break;
    } elseif ($c($p) === ':') { $p++; if ($c($p) === '') return null; }
    elseif ($c($p) !== '') return null;
    $a[$piece] = $val;
    $piece++;
  }
  if ($compress !== null) {
    $swaps = $piece - $compress; $piece = 7;
    while ($piece !== 0 && $swaps > 0) { $t = $a[$piece]; $a[$piece] = $a[$compress + $swaps - 1]; $a[$compress + $swaps - 1] = $t; $piece--; $swaps--; }
  } elseif ($piece !== 8) return null;
  /* serialización con la secuencia de ceros más larga comprimida */
  $best = null; $bestLen = 1;
  for ($i = 0; $i < 8;) {
    if ($a[$i] !== 0) { $i++; continue; }
    $j = $i; while ($j < 8 && $a[$j] === 0) $j++;
    if ($j - $i > $bestLen) { $best = $i; $bestLen = $j - $i; }
    $i = $j;
  }
  $out = ''; $ignore0 = false;
  for ($i = 0; $i < 8; $i++) {
    if ($ignore0 && $a[$i] === 0) continue;
    $ignore0 = false;
    if ($best === $i) { $out .= $i === 0 ? '::' : ':'; $ignore0 = true; continue; }
    $out .= dechex($a[$i]);
    if ($i !== 7) $out .= ':';
  }
  return '[' . $out . ']';
}
function news_host_parse(string $in, bool $special): ?string {
  if ($in !== '' && $in[0] === '[') {
    if (substr($in, -1) !== ']') return null;
    return news_ipv6_parse(substr($in, 1, -1));
  }
  if (!$special) {
    if (preg_match('/[\x00\t\n\r #\/:<>?@\[\\\\\]^|]/', $in)) return null;
    return news_pct_encode($in, '');
  }
  $domain = news_utf8(news_pct_decode($in));
  if (strncmp($domain, "\xEF\xBB\xBF", 3) === 0) $domain = substr($domain, 3);
  $ascii = null;
  if (!preg_match('/[^\x00-\x7F]/', $domain) && stripos($domain, 'xn--') === false) {
    $ascii = strtolower($domain);
  } elseif (function_exists('idn_to_ascii')) {
    $info = [];
    $flags = IDNA_NONTRANSITIONAL_TO_ASCII | IDNA_CHECK_BIDI | IDNA_CHECK_CONTEXTJ;
    $r = idn_to_ascii($domain, $flags, INTL_IDNA_VARIANT_UTS46, $info);
    if ($r === false) {
      $ignore = (defined('IDNA_ERROR_HYPHEN_3_4') ? IDNA_ERROR_HYPHEN_3_4 | IDNA_ERROR_LEADING_HYPHEN | IDNA_ERROR_TRAILING_HYPHEN | IDNA_ERROR_EMPTY_LABEL | IDNA_ERROR_LABEL_TOO_LONG | IDNA_ERROR_DOMAIN_NAME_TOO_LONG : 0);
      if (isset($info['errors'], $info['result']) && ($info['errors'] & ~$ignore) === 0) $r = $info['result'];
    }
    if ($r === false || $r === null) return null;
    $ascii = $r;
  } else return null;
  if ($ascii === '' || preg_match('/[\x00-\x20#%\/:<>?@\[\\\\\]^|\x7F]/', $ascii)) return null;
  if (news_ends_in_number($ascii)) return news_ipv4_parse($ascii);
  return $ascii;
}

/* Recorre el path (desde después de la barra inicial) y devuelve [segmentos, resto (?query#frag)] */
function news_path_parse(string $s, array $path, bool $special, string $scheme): array {
  $n = strlen($s);
  $buf = '';
  $i = 0;
  while (true) {
    $c = $i < $n ? $s[$i] : '';
    $end = $c === '' || $c === '/' || ($special && $c === '\\') || $c === '?' || $c === '#';
    if ($end) {
      $lb = strtolower($buf);
      $slash = $c === '/' || ($special && $c === '\\');
      if (in_array($lb, ['..', '.%2e', '%2e.', '%2e%2e'], true)) {
        if ($path && !($scheme === 'file' && count($path) === 1 && preg_match('/^[A-Za-z]:$/D', $path[0]))) array_pop($path);
        if (!$slash) $path[] = '';
      } elseif (($lb === '.' || $lb === '%2e') && !$slash) {
        $path[] = '';
      } elseif (!($lb === '.' || $lb === '%2e')) {
        $path[] = $buf;
      }
      $buf = '';
      if ($c === '' || $c === '?' || $c === '#') return [$path, substr($s, $i)];
      $i++;
      continue;
    }
    $buf .= news_pct_encode($c, NEWS_PCT_PATH);
    $i++;
  }
}
function news_query_frag(string $rest, array &$u, bool $special): void {
  $u['query'] = null; $u['fragment'] = null;
  if ($rest === '') return;
  $h = strpos($rest, '#');
  if ($rest[0] === '?') {
    $q = $h === false ? substr($rest, 1) : substr($rest, 1, $h - 1);
    $u['query'] = news_pct_encode($q, $special ? NEWS_PCT_SQUERY : NEWS_PCT_QUERY);
  }
  if ($h !== false) $u['fragment'] = news_pct_encode(substr($rest, $h + 1), NEWS_PCT_FRAG);
}

/* new URL(input, base) → arreglo con las partes, o null si lanza */
function news_url_parse($input, $base = null): ?array {
  if (is_string($base)) { $base = news_url_parse($base); if ($base === null) return null; }
  $s = news_js_str($input);
  $s = preg_replace('/^[\x00-\x20]+|[\x00-\x20]+$/D', '', $s);
  $s = str_replace(["\t", "\n", "\r"], '', $s);
  $u = ['scheme' => '', 'username' => '', 'password' => '', 'host' => null, 'port' => null, 'path' => [], 'opaque' => null, 'query' => null, 'fragment' => null];
  $authority = function (string $rest, array $u) {
    $special = array_key_exists($u['scheme'], NEWS_SPECIAL);
    $len = strcspn($rest, $special ? "/\\?#" : '/?#');
    $auth = substr($rest, 0, $len);
    $rest = substr($rest, $len);
    $at = strrpos($auth, '@');
    if ($at !== false) {
      $cred = substr($auth, 0, $at);
      $auth = substr($auth, $at + 1);
      $ci = strpos($cred, ':');
      $u['username'] = news_pct_encode($ci === false ? $cred : substr($cred, 0, $ci), NEWS_PCT_USER);
      $u['password'] = $ci === false ? '' : news_pct_encode(substr($cred, $ci + 1), NEWS_PCT_USER);
    }
    /* host:puerto (los dos puntos dentro de [] no cuentan) */
    $hostStr = $auth; $portStr = null;
    $inBr = false;
    for ($i = 0, $n = strlen($auth); $i < $n; $i++) {
      if ($auth[$i] === '[') $inBr = true; elseif ($auth[$i] === ']') $inBr = false;
      elseif ($auth[$i] === ':' && !$inBr) { $hostStr = substr($auth, 0, $i); $portStr = substr($auth, $i + 1); break; }
    }
    if ($hostStr === '') {
      if ($special || $at !== false || $portStr !== null) return null;
      $u['host'] = '';
    } else {
      $h = news_host_parse($hostStr, $special && $u['scheme'] !== 'file');
      if ($h === null) return null;
      $u['host'] = $h;
    }
    if ($portStr !== null && $portStr !== '') {
      if (!ctype_digit($portStr)) return null;
      $pn = (int) ltrim($portStr, '0');
      if (strlen(ltrim($portStr, '0')) > 5 || $pn > 65535) return null;
      $u['port'] = (NEWS_SPECIAL[$u['scheme']] ?? -1) === $pn ? null : $pn;
    }
    /* path */
    $first = $rest !== '' ? $rest[0] : '';
    if ($special) {
      $start = ($first === '/' || $first === '\\') ? substr($rest, 1) : $rest;
      [$u['path'], $tail] = news_path_parse($start, [], true, $u['scheme']);
    } elseif ($first === '/') {
      [$u['path'], $tail] = news_path_parse(substr($rest, 1), [], false, $u['scheme']);
    } else { $u['path'] = []; $tail = $rest; }
    news_query_frag($tail, $u, $special);
    return $u;
  };

  if (preg_match('/^([A-Za-z][A-Za-z0-9+.\-]*):/', $s, $m)) {
    $scheme = strtolower($m[1]);
    $rest = substr($s, strlen($m[0]));
    $u['scheme'] = $scheme;
    $special = array_key_exists($scheme, NEWS_SPECIAL);
    if ($scheme === 'file') {
      $rest = ltrim($rest, '/\\');
      $u['host'] = '';
      $len = strcspn($rest, "/\\?#");
      $hostStr = substr($rest, 0, $len);
      if ($hostStr !== '' && !preg_match('/^[A-Za-z][:|]$/D', $hostStr)) {
        $h = news_host_parse($hostStr, true);
        if ($h === null) return null;
        $u['host'] = $h === 'localhost' ? '' : $h;
        $rest = substr($rest, $len);
        $rest = ($rest !== '' && ($rest[0] === '/' || $rest[0] === '\\')) ? substr($rest, 1) : $rest;
      }
      [$u['path'], $tail] = news_path_parse($rest, [], true, 'file');
      news_query_frag($tail, $u, true);
      return $u;
    }
    if ($special) {
      if ($base && $base['scheme'] === $scheme) return news_url_relative($rest, $base);
      return $authority(ltrim($rest, '/\\'), $u);
    }
    if (strncmp($rest, '//', 2) === 0) return $authority(substr($rest, 2), $u);
    if ($rest !== '' && $rest[0] === '/') {
      [$u['path'], $tail] = news_path_parse(substr($rest, 1), [], false, $scheme);
      news_query_frag($tail, $u, false);
      return $u;
    }
    /* ruta opaca (mailto:, javascript:, data:…) */
    $len = strcspn($rest, '?#');
    $u['opaque'] = news_pct_encode(substr($rest, 0, $len), '');
    news_query_frag(substr($rest, $len), $u, false);
    return $u;
  }
  if (!$base) return null;
  if ($base['opaque'] !== null) {
    if ($s === '' || $s[0] !== '#') return null;
    $u = $base; news_query_frag($s, $u, false); $u['query'] = $base['query'];
    return $u;
  }
  return news_url_relative($s, $base);
}
function news_url_relative(string $s, array $base): ?array {
  $scheme = $base['scheme'];
  $special = array_key_exists($scheme, NEWS_SPECIAL);
  $u = $base;
  $u['fragment'] = null;
  if ($s === '') return $u;
  $c = $s[0];
  $isSlash = fn($ch) => $ch === '/' || ($special && $ch === '\\');
  if ($isSlash($c)) {
    $c2 = strlen($s) > 1 ? $s[1] : '';
    if ($special && $isSlash($c2) && $scheme !== 'file') {
      return news_url_parse($scheme . '://' . ltrim($s, '/\\'));
    }
    if (!$special && $c2 === '/') return news_url_parse($scheme . ':' . $s);
    [$u['path'], $tail] = news_path_parse(substr($s, 1), [], $special, $scheme);
    news_query_frag($tail, $u, $special);
    return $u;
  }
  if ($c === '?') { news_query_frag($s, $u, $special); return $u; }
  if ($c === '#') { $q = $u['query']; news_query_frag($s, $u, $special); $u['query'] = $q; return $u; }
  $path = $base['path'];
  if ($path) array_pop($path);
  [$u['path'], $tail] = news_path_parse($s, $path, $special, $scheme);
  news_query_frag($tail, $u, $special);
  return $u;
}
function news_url_pathname(array $u): string { return $u['opaque'] !== null ? $u['opaque'] : ($u['path'] ? '/' . implode('/', $u['path']) : ''); }
function news_url_host(array $u): string { return $u['host'] === null ? '' : $u['host'] . ($u['port'] !== null ? ':' . $u['port'] : ''); }
function news_url_origin(array $u): string {
  return in_array($u['scheme'], ['http', 'https', 'ws', 'wss', 'ftp'], true) ? $u['scheme'] . '://' . news_url_host($u) : 'null';
}
function news_url_href(array $u): string {
  $out = $u['scheme'] . ':';
  if ($u['host'] !== null) {
    $out .= '//';
    if ($u['username'] !== '' || $u['password'] !== '') $out .= $u['username'] . ($u['password'] !== '' ? ':' . $u['password'] : '') . '@';
    $out .= news_url_host($u);
  } elseif ($u['opaque'] === null && count($u['path']) > 1 && $u['path'][0] === '') $out .= '/.';
  $out .= news_url_pathname($u);
  if ($u['query'] !== null) $out .= '?' . $u['query'];
  if ($u['fragment'] !== null) $out .= '#' . $u['fragment'];
  return $out;
}
/* URLSearchParams: lectura y serialización application/x-www-form-urlencoded */
function news_form_parse(string $q): array {
  $out = [];
  foreach (explode('&', $q) as $seq) {
    if ($seq === '') continue;
    $i = strpos($seq, '=');
    $name = $i === false ? $seq : substr($seq, 0, $i);
    $val = $i === false ? '' : substr($seq, $i + 1);
    $out[] = [news_utf8(news_pct_decode(str_replace('+', ' ', $name))), news_utf8(news_pct_decode(str_replace('+', ' ', $val)))];
  }
  return $out;
}
function news_form_serialize(array $list): string {
  $enc = fn($s) => preg_replace_callback('/[^*\-._0-9A-Za-z ]/', fn($m) => sprintf('%%%02X', ord($m[0])), $s);
  return implode('&', array_map(fn($p) => str_replace(' ', '+', $enc($p[0])) . '=' . str_replace(' ', '+', $enc($p[1])), $list));
}

/* =====================================================================
   Texto
   ===================================================================== */
const NEWS_ENT = ['amp' => '&', 'lt' => '<', 'gt' => '>', 'quot' => '"', 'apos' => "'", 'nbsp' => ' ', 'hellip' => '…', 'mdash' => '—', 'ndash' => '–', 'rsquo' => '’', 'lsquo' => '‘', 'rdquo' => '”', 'ldquo' => '“', 'laquo' => '«', 'raquo' => '»', 'iexcl' => '¡', 'iquest' => '¿', 'aacute' => 'á', 'eacute' => 'é', 'iacute' => 'í', 'oacute' => 'ó', 'uacute' => 'ú', 'ntilde' => 'ñ', 'Aacute' => 'Á', 'Eacute' => 'É', 'Iacute' => 'Í', 'Oacute' => 'Ó', 'Uacute' => 'Ú', 'Ntilde' => 'Ñ', 'uuml' => 'ü', 'copy' => '©', 'reg' => '®', 'trade' => '™'];

/* String.fromCodePoint con las mitades de pares marcadas (se unen o pasan a U+FFFD después) */
function news_safe_char($n): string {
  if (!($n > 0 && $n < 0x110000)) return '';
  $n = (int) $n;
  if ($n >= 0xD800 && $n <= 0xDFFF) return "\u{FDD0}" . dechex($n) . "\u{FDD1}";
  return mb_chr($n, 'UTF-8');
}
function news_decode($s): string {
  $s = news_utf8(news_s($s));
  if ($s === '') return '';
  $s = news_re_replace('/<!\[CDATA\[([\s\S]*?)\]\]>/', '$1', $s);
  if (strpos($s, '&') === false) return $s;
  $s = news_re_replace('/&#x([0-9a-f]+);/i', fn($m) => news_safe_char(strlen(ltrim($m[1], '0')) > 8 ? INF : hexdec($m[1])), $s);
  $s = news_re_replace('/&#([0-9]+);/', fn($m) => news_safe_char(strlen(ltrim($m[1], '0')) > 10 ? INF : (float) $m[1]), $s);
  if (strpos($s, "\u{FDD0}") !== false) {
    $s = news_re_replace('/\x{FDD0}(d[89ab][0-9a-f]{2})\x{FDD1}\x{FDD0}(d[c-f][0-9a-f]{2})\x{FDD1}/u', fn($m) => mb_chr(0x10000 + ((hexdec($m[1]) - 0xD800) << 10) + (hexdec($m[2]) - 0xDC00), 'UTF-8'), $s);
    $s = news_re_replace('/\x{FDD0}d[0-9a-f]{3}\x{FDD1}/u', "\u{FFFD}", $s);
  }
  return news_re_replace('/&([a-z]+);/i', fn($m) => NEWS_ENT[$m[1]] ?? $m[0], $s);
}
function news_strip_tags($s): string {
  $s = news_decode(news_re_replace('/<!\[CDATA\[([\s\S]*?)\]\]>/', '$1', news_utf8(news_s($s))));
  $s = news_re_replace('/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/i', ' ', $s);
  $s = news_re_replace('/<[^>]+>/', ' ', $s);
  $s = news_re_replace('/[' . NEWS_WS . ']+/u', ' ', $s);
  return news_trim($s);
}
function news_clip($s, int $n): string {
  $s = news_trim(news_utf8(news_s($s)));
  if (news_len($s) <= $n) return $s;
  $cut = news_slice($s, 0, $n);
  $u = news_u16($cut);
  $last = -1;
  for ($i = strlen($u) - 2; $i >= 0; $i -= 2) { if ($u[$i] === "\0" && $u[$i + 1] === ' ') { $last = $i / 2; break; } }
  $head = news_slice($cut, 0, max($last, $n - 20));
  return news_re_replace('/[' . NEWS_WS . ',.;:–—\-]+$/uD', '', $head) . '…';
}
/* minúsculas, sin acentos ni signos, con espacios a los lados: " texto normalizado " */
function news_norm($s): string {
  $s = mb_strtolower(news_utf8(news_s($s)), 'UTF-8');
  if (class_exists('Normalizer')) {
    $d = Normalizer::normalize($s, Normalizer::FORM_D);
    if ($d !== false && $d !== null) $s = $d;
    $s = news_re_replace('/[\x{0300}-\x{036F}]/u', '', $s);
  } else {
    static $map = null;
    if ($map === null) {
      $map = [];
      $groups = ['a' => 'àáâãäåāăą', 'c' => 'çćĉċč', 'd' => 'ď', 'e' => 'èéêëēĕėęě', 'g' => 'ĝğġģ', 'h' => 'ĥ', 'i' => 'ìíîïĩīĭįi̇', 'j' => 'ĵ', 'k' => 'ķ', 'l' => 'ĺļľ', 'n' => 'ñńņňǹ', 'o' => 'òóôõöōŏő', 'r' => 'ŕŗř', 's' => 'śŝşšș', 't' => 'ţťț', 'u' => 'ùúûüũūŭůűų', 'w' => 'ŵ', 'y' => 'ýÿŷ', 'z' => 'źżž'];
      foreach ($groups as $base => $chars) foreach (preg_split('//u', $chars, -1, PREG_SPLIT_NO_EMPTY) as $ch) $map[$ch] = $base;
    }
    $s = strtr($s, $map);
    $s = news_re_replace('/[\x{0300}-\x{036F}]/u', '', $s);
  }
  $s = news_re_replace('/[^a-z0-9ñ]+/u', ' ', $s);
  return ' ' . trim($s, ' ') . ' ';
}

/* =====================================================================
   URLs
   ===================================================================== */
function news_clean_url($u, $base = null): string {
  $url = news_url_parse(news_decode(news_trim(news_s($u))), $base);
  if ($url === null) return '';
  if ($url['scheme'] !== 'http' && $url['scheme'] !== 'https') return '';
  if ($url['scheme'] === 'http') { $url['scheme'] = 'https'; if ($url['port'] === 443) $url['port'] = null; }
  $url['fragment'] = null;
  if ($url['query'] !== null) {
    $list = news_form_parse($url['query']);
    $changed = false;
    foreach (array_column($list, 0) as $k) {
      if (preg_match('/^(utm_|fbclid|gclid|mc_|ref$|source$|cmpid|ncid|ito$)/iD', $k)) {
        $list = array_values(array_filter($list, fn($p) => $p[0] !== $k));
        $changed = true;
      }
    }
    if ($changed) { $q = news_form_serialize($list); $url['query'] = $q === '' ? null : $q; }
  }
  return news_url_href($url);
}
/* Video reproducible sin API: "yt:ID", "tt:ID", "ig:CODIGO" o "vm:ID" */
function news_video_ref($u): string {
  $s = news_s($u);
  if (preg_match('/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/', $s, $m)) return 'yt:' . $m[1];
  if (preg_match('/tiktok\.com\/(?:@[A-Za-z0-9_.-]+\/video|embed(?:\/v2)?|player\/v1|v)\/([0-9]{8,22})/', $s, $m)) return 'tt:' . $m[1];
  if (preg_match('/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})/', $s, $m)) return 'ig:' . $m[1];
  if (preg_match('/vimeo\.com\/(?:video\/)?([0-9]{5,12})/', $s, $m)) return 'vm:' . $m[1];
  return '';
}
/* Busca un video incrustado dentro del HTML del artículo */
function news_find_embed($html): string {
  $h = news_decode(news_s($html));
  if (!preg_match_all('/(?:cite|data-instgrm-permalink|src|href|data-video-id)=["\']([^"\']+)["\']/i', $h, $mm)) return '';
  foreach (array_slice($mm[1], 0, 60) as $c) { $v = news_video_ref($c); if ($v !== '') return $v; }
  return '';
}
/* Primeros 9 bytes del SHA-1 en hexadecimal (idéntico al hashId de JS) */
function news_hash_id($text): string { return substr(sha1(news_utf8(news_js_str($text))), 0, 18); }

/* =====================================================================
   Lectura de feeds (RSS 2.0, Atom, YouTube)
   ===================================================================== */
function news_tag(string $block, string $name): string {
  $q = preg_quote($name, '/');
  return preg_match('/<' . $q . '(?:[' . NEWS_WS . '][^>]*)?>([\s\S]*?)<\/' . $q . '>/iu', $block, $m) ? $m[1] : '';
}
function news_attr(string $block, string $name, string $attrName): string {
  return preg_match('/<' . preg_quote($name, '/') . '(?![A-Za-z0-9_])[^>]*(?<![A-Za-z0-9_])' . preg_quote($attrName, '/') . '=["\']([^"\']+)["\']/iu', $block, $m) ? $m[1] : '';
}
function news_blocks(string $xml, string $name, int $max): array {
  $out = [];
  $re = '/<' . preg_quote($name, '/') . '[' . NEWS_WS . '>]/iu';
  $close = '</' . $name . '>';
  $off = 0;
  while (count($out) < $max && preg_match($re, $xml, $m, PREG_OFFSET_CAPTURE, $off)) {
    $idx = $m[0][1];
    $end = strpos($xml, $close, $idx);
    if ($end === false) break;
    $out[] = substr($xml, $idx, $end - $idx);
    $off = $end + strlen($close);
  }
  return $out;
}
function news_parse_feed($xml, array $opts = []): array {
  $max = $opts['max'] ?? 12;
  $baseUrl = $opts['baseUrl'] ?? null;
  $xml = news_slice(news_utf8(news_s($xml)), 0, NEWS_MAX_FEED_BYTES);
  $isAtom = preg_match('/<feed[' . NEWS_WS . '>]/iu', $xml) && !preg_match('/<rss[' . NEWS_WS . '>]/iu', $xml);
  $items = [];
  $WS = NEWS_WS;
  foreach (news_blocks($xml, $isAtom ? 'entry' : 'item', (int) $max) as $b) {
    $link = '';
    if ($isAtom) {
      $link = news_attr(news_re_replace('/<link[^>]*rel=["\'](?!alternate)[^"\']*["\'][^>]*>/i', '', $b), 'link', 'href');
      if ($link === '') $link = news_attr($b, 'link', 'href');
    } else {
      $link = news_strip_tags(news_tag($b, 'link'));
      if ($link === '') $link = news_strip_tags(news_tag($b, 'guid'));
    }
    $title = news_strip_tags(news_tag($b, 'title'));
    $rawDesc = news_tag($b, 'media:description');
    foreach (['description', 'summary', 'content:encoded', 'content'] as $tn) { if ($rawDesc !== '') break; $rawDesc = news_tag($b, $tn); }
    $head = news_tag($b, 'content:encoded');
    if ($head === '') $head = news_tag($b, 'content');
    if ($head === '') $head = $rawDesc;
    $head = news_slice($head, 0, 6000);
    $vid = news_strip_tags(news_tag($b, 'yt:videoId'));
    if ($vid !== '') $image = "https://i.ytimg.com/vi/{$vid}/hqdefault.jpg";
    else {
      $image = news_attr($b, 'media:thumbnail', 'url');
      if ($image === '') $image = news_attr(news_re_replace('/<media:content\b[^>]*medium=["\'](?:video|audio)["\'][^>]*>/i', '', $b), 'media:content', 'url');
    }
    if ($image === '' && preg_match('/<enclosure\b[^>]*type=["\']image[^"\']*["\'][^>]*>/i', $b, $enc)) $image = news_attr($enc[0], 'enclosure', 'url');
    if ($image === '' && preg_match('/<img(?![A-Za-z0-9_])[^>]*(?<![A-Za-z0-9_])src=["\']([^"\']+)["\']/iu', news_decode($head), $im)) $image = $im[1];
    /* discusión y número de comentarios (RSS <comments>, slash:comments, Hacker News, Reddit) */
    $discuss = news_strip_tags(news_tag($b, 'comments'));
    $plain = news_strip_tags($rawDesc);
    $cm = news_tag($b, 'slash:comments');
    if ($cm === '') $cm = news_tag($b, 'thr:total');
    if ($cm === '') $cm = preg_match("/#[{$WS}]*Comments:[{$WS}]*([0-9]+)/iu", $plain, $mm) ? $mm[1] : '';
    $external = '';
    if (preg_match('/reddit\.com\/r\//', $link)) {
      if (preg_match('/<a href="([^"]+)">\[link\]<\/a>/i', news_decode($rawDesc), $ext) && !preg_match('/reddit\.com|redd\.it/', $ext[1])) $external = $ext[1];
      $discuss = $link;
      if ($external !== '') $link = $external;
    }
    $points = preg_match("/Points:[{$WS}]*([0-9]+)/iu", $plain, $pm) ? $pm[1] : null;
    $embed = $vid !== '' ? "yt:{$vid}" : '';
    if ($embed === '') $embed = news_video_ref($link);
    if ($embed === '') $embed = news_video_ref($external);
    if ($embed === '') $embed = news_find_embed($head);
    $dateRaw = '';
    foreach (['pubDate', 'published', 'updated', 'dc:date'] as $tn) { $dateRaw = news_tag($b, $tn); if ($dateRaw !== '') break; }
    $date = news_strip_tags($dateRaw);
    $authorRaw = news_tag($b, 'dc:creator');
    if ($authorRaw === '') $authorRaw = news_tag(news_tag($b, 'author'), 'name');
    if ($authorRaw === '') $authorRaw = news_tag($b, 'author');
    $author = news_strip_tags($authorRaw);
    $url = news_clean_url($link, $baseUrl);
    if ($url === '' || $title === '') continue;
    $ts = news_date_parse($date);
    $hn = preg_match('/news\.ycombinator\.com/', $discuss) && $points !== null && $points !== '';
    $cmNum = news_js_number($cm);
    $cmOr0 = news_truthy($cmNum) ? $cmNum : 0;
    if ($hn) $summary = "{$points} puntos y " . news_num_str($cmOr0) . ' comentarios en Hacker News.';
    elseif (preg_match('/reddit\.com\/r\//', $discuss)) $summary = news_trim(news_re_replace('/\[(link|comments)\]/i', '', news_re_replace("/submitted by[{$WS}]+\/u\/[^{$WS}]+.*$/iuD", '', $plain, 1)));
    else $summary = $plain;
    if ($image === '' && strncmp($embed, 'yt:', 3) === 0) $image = 'https://i.ytimg.com/vi/' . substr($embed, 3) . '/hqdefault.jpg';
    $disc = news_clean_url($discuss, $url);
    $sum = news_re_replace("/^(Article URL|URL):[{$WS}]*[^{$WS}]+[{$WS}]*/iu", '', $summary, 1);
    $sum = news_re_replace("/Comments URL:[{$WS}]*[^{$WS}]+[{$WS}]*Points:[{$WS}]*[0-9]+[{$WS}]*#[{$WS}]*Comments:[{$WS}]*[0-9]+/iu", '', $sum, 1);
    $items[] = [
      'url' => $url,
      'title' => news_clip($title, 180),
      'summary' => news_clip(news_trim($sum), 300),
      'image' => $image !== '' ? news_clean_url($image, $url) : '',
      'published' => $ts !== null ? $ts : news_now(),
      'author' => news_clip($author, 80),
      'video' => $vid,
      'embed' => $embed,
      'discuss' => ($disc !== '' && $disc !== $url) ? $disc : (preg_match('/reddit\.com\/r\//', $url) ? $url : ($cmNum > 0 ? "{$url}#comments" : '')),
      'comments' => $cmOr0,
    ];
  }
  return $items;
}

/* =====================================================================
   Clasificación
   ===================================================================== */
const NEWS_LEVELS = [['beginner', [' principiante', ' principiantes', ' beginner', ' beginners', ' basico ', ' basic ', ' desde cero', ' from scratch', ' introduccion', ' introduction', ' intro ', ' 101 ']], ['advanced', [' avanzado', ' avanzados', ' advanced', ' experto ', ' pro tips', ' masterclass']], ['intermediate', [' intermedio', ' intermediate']]];
const NEWS_FREE = [' gratis ', ' gratuito ', ' gratuitos ', ' gratuita ', ' gratuitas ', ' free ', ' sin costo ', ' open source ', ' codigo abierto '];
const NEWS_BOOST = [' lanza', ' launch', ' release', ' nuevo ', ' nueva ', ' new ', ' gratis ', ' free ', ' tutorial', ' curso', ' course', ' guia', ' guide', ' ya disponible', ' now available', ' introducing'];

function news_classify(array $item, array $source, array $cfg): array {
  $text = news_norm(news_tpl($item, 'title') . ' ' . news_tpl($item, 'summary'));
  $cats = [];
  $topic = false;
  $categories = is_array($cfg['categories'] ?? null) ? $cfg['categories'] : [];
  foreach ($categories as $c) {
    $hits = 0;
    foreach ((is_array($c['keywords'] ?? null) ? $c['keywords'] : []) as $k) if (str_contains($text, news_norm($k))) $hits++;
    if ($hits) { $cats[news_js_str($c['key'] ?? null, array_key_exists('key', $c))] = true; if (($c['topic'] ?? null) !== false) $topic = $topic || ($c['topic'] ?? null) === true; }
  }
  $fromSource = array_values(array_filter(preg_split('/[' . NEWS_WS . ']+/u', news_s($source['categories'] ?? null)), fn($x) => $x !== ''));
  $isFree = false;
  foreach (NEWS_FREE as $w) if (str_contains($text, $w)) { $isFree = true; break; }
  if (isset($cats['cursos']) && !$isFree && !in_array('cursos', $fromSource, true)) unset($cats['cursos']);
  /* En medios generales solo entra lo que toca un tema central (IA, diseño, multimedia, UX/UI, motion) */
  $hasTopicFlags = false;
  foreach ($categories as $c) if (($c['topic'] ?? null) === true) { $hasTopicFlags = true; break; }
  $matched = $hasTopicFlags ? $topic : count($cats) > 0;
  if (!news_truthy($source['filter'] ?? null)) foreach ($fromSource as $k) $cats[$k] = true;
  $url = news_tpl($item, 'url');
  $type = 'article';
  if (($source['kind'] ?? null) === 'youtube' || news_truthy($item['video'] ?? null) || news_truthy($item['embed'] ?? null) || preg_match('/youtube\.com|youtu\.be|vimeo\.com/', $url)) $type = 'video';
  elseif (($source['network'] ?? null) === 'reddit' || ($source['network'] ?? null) === 'hackernews' || preg_match('/reddit\.com\/r\/|news\.ycombinator\.com/', $url)) $type = 'discussion';
  elseif (($source['kind'] ?? null) === 'social' || preg_match('/instagram\.com|tiktok\.com|facebook\.com|x\.com\/|twitter\.com/', $url)) $type = 'social';
  elseif (isset($cats['cursos'])) $type = 'course';
  elseif (isset($cats['tutoriales'])) $type = 'tutorial';
  elseif (isset($cats['herramientas'])) $type = 'launch';
  $level = '';
  foreach (NEWS_LEVELS as [$lv, $words]) {
    foreach ($words as $w) if (str_contains($text, $w)) { $level = $lv; break 2; }
  }
  $excluded = false;
  foreach ((is_array($cfg['exclude'] ?? null) ? $cfg['exclude'] : []) as $w) if (str_contains($text, news_norm($w))) { $excluded = true; break; }
  $keys = array_map('strval', array_keys($cats));
  return ['categories' => $keys, 'type' => $type, 'level' => $level, 'free' => $isFree, 'relevant' => !$excluded && count($cats) > 0 && (!news_truthy($source['filter'] ?? null) || $matched), 'matched' => $matched];
}

/* Temas de tendencia (After Effects, Figma, Sora, branding…): etiquetas finas por palabras clave */
function news_tags_for(array $item, array $cfg): array {
  $text = news_norm(news_tpl($item, 'title') . ' ' . news_s($item['summary'] ?? null));
  $out = [];
  foreach ((is_array($cfg['trends'] ?? null) ? $cfg['trends'] : []) as $t) {
    foreach ((is_array($t['keywords'] ?? null) ? $t['keywords'] : []) as $k) {
      if (news_truthy($k) && str_contains($text, news_norm($k))) { $out[] = $t['key'] ?? null; break; }
    }
  }
  return array_slice($out, 0, 8);
}
/* Firma de los temas (igual que trendsSig en JS, con el desbordamiento de 32 bits de `| 0`) */
function news_trends_sig(array $cfg): string {
  $trends = is_array($cfg['trends'] ?? null) ? $cfg['trends'] : [];
  $pairs = array_map(fn($t) => [array_key_exists('key', $t) ? $t['key'] : null, array_key_exists('keywords', $t) ? $t['keywords'] : null], $trends);
  $json = json_encode($pairs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_LINE_TERMINATORS | JSON_INVALID_UTF8_SUBSTITUTE);
  $str = implode('|', array_map(fn($t) => news_tpl($t, 'key') . news_js_str(news_truthy($t['keywords'] ?? null) ? $t['keywords'] : [], true), $trends));
  $h = 7;
  $u = news_u16($str);
  for ($i = 0, $n = strlen($u); $i < $n; $i += 2) {
    $h = $h * 31 + ((ord($u[$i]) << 8) | ord($u[$i + 1]));
    $h &= 0xFFFFFFFF;
    if ($h >= 0x80000000) $h -= 0x100000000;
  }
  return news_len((string) $json) . ':' . $h;
}

/* Puntuación base: peso de la fuente, coincidencias, imagen, frescura y novedad */
function news_base_score(array $item, array $source, array $cls) {
  $text = news_norm(news_tpl($item, 'title') . ' ' . news_tpl($item, 'summary'));
  $w = $source['weight'] ?? null;
  $s = news_js_number(news_truthy($w) ? $w : 3) * 10;
  $s += min(count($cls['categories']), 3) * 4;
  $b = 0;
  foreach (NEWS_BOOST as $x) if (str_contains($text, $x)) $b++;
  $s += $b * 3;
  if (news_truthy($item['image'] ?? null)) $s += 6;
  if (news_truthy($cls['free'] ?? null)) $s += 5;
  if (news_truthy($item['embed'] ?? null)) $s += 4;
  if (news_truthy($item['firstSeen'] ?? null)) $s -= 4;
  if (news_truthy($item['comments'] ?? null)) $s += min(12, news_round(log(1 + news_js_number($item['comments']), 2) * 2));
  if (news_truthy($item['summary'] ?? null) && news_len(news_js_str($item['summary'])) > 80) $s += 3;
  return news_round($s);
}

/* =====================================================================
   HTTP (curl). Reemplazable en pruebas con $GLOBALS['news_http_override'] = fn($url, $opts) => [...]
   Devuelve ['ok','status','url','headers'=>['content-type'=>…],'body','error']
   ===================================================================== */
function news_http_defaults(array $opts): array {
  $o = $opts + ['method' => 'GET', 'headers' => [], 'timeout' => 10, 'connect_timeout' => 5, 'max_bytes' => NEWS_MAX_FEED_BYTES * 3, 'max_redirects' => 5];
  /* nunca más allá del plazo de la ejecución en curso (cron) */
  if (!empty($GLOBALS['news_deadline'])) {
    $left = $GLOBALS['news_deadline'] - microtime(true);
    $o['timeout'] = max(2, min($o['timeout'], (int) ceil($left)));
    $o['connect_timeout'] = min($o['connect_timeout'], $o['timeout']);
  }
  return $o;
}
function news_http_result(array $r): array {
  $r += ['ok' => false, 'status' => 0, 'url' => '', 'headers' => [], 'body' => '', 'error' => ''];
  $r['ok'] = $r['status'] >= 200 && $r['status'] <= 299;
  $body = (string) $r['body'];
  if (strncmp($body, "\xEF\xBB\xBF", 3) === 0) $body = substr($body, 3);
  $r['body'] = news_utf8($body);
  return $r;
}
function news_curl_handle(string $url, array $o, array &$state) {
  $state = ['headers' => [], 'body' => '', 'truncated' => false];
  $ch = curl_init();
  $hdr = ['User-Agent: ' . NEWS_UA];
  foreach ($o['headers'] as $k => $v) if (strcasecmp($k, 'User-Agent') !== 0) $hdr[] = "{$k}: {$v}";
  curl_setopt_array($ch, [
    CURLOPT_URL => $url,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_RETURNTRANSFER => false,
    CURLOPT_HTTPHEADER => $hdr,
    CURLOPT_USERAGENT => NEWS_UA,
    CURLOPT_CONNECTTIMEOUT => $o['connect_timeout'],
    CURLOPT_TIMEOUT => $o['timeout'],
    CURLOPT_ENCODING => '',
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_NOSIGNAL => true,
  ]);
  if ($o['method'] === 'HEAD') curl_setopt($ch, CURLOPT_NOBODY, true);
  elseif ($o['method'] !== 'GET') curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $o['method']);
  curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($ch, $line) use (&$state) {
    if (preg_match('/^HTTP\/[0-9.]+\s+[0-9]{3}/', $line)) $state['headers'] = [];
    $p = strpos($line, ':');
    if ($p !== false) $state['headers'][strtolower(trim(substr($line, 0, $p)))] = trim(substr($line, $p + 1));
    return strlen($line);
  });
  $max = (int) $o['max_bytes'];
  curl_setopt($ch, CURLOPT_WRITEFUNCTION, function ($ch, $data) use (&$state, $max) {
    $room = $max - strlen($state['body']);
    if ($room <= 0) { $state['truncated'] = true; return -1; }
    $state['body'] .= strlen($data) > $room ? substr($data, 0, $room) : $data;
    if (strlen($data) > $room) { $state['truncated'] = true; return -1; }
    return strlen($data);
  });
  return $ch;
}
function news_curl_finish($ch, array $state, string $url): array {
  $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  $err = curl_errno($ch);
  $ok = $err === 0 || ($state['truncated'] && $status > 0);
  $r = ['status' => $ok ? $status : 0, 'url' => $url, 'headers' => $state['headers'], 'body' => $ok ? $state['body'] : '', 'error' => $ok ? '' : (curl_error($ch) ?: 'Error de red')];
  curl_close($ch);
  return $r;
}
/* Una petición (sigue hasta max_redirects redirecciones) */
function news_http(string $url, array $opts = []): array {
  $ov = $GLOBALS['news_http_override'] ?? null;
  if ($ov && is_callable($ov)) {
    $r = $ov($url, $opts);
    return news_http_result(($r ?: ['status' => 0, 'error' => 'Error de red']) + ['url' => $url]);
  }
  $o = news_http_defaults($opts);
  $method = $o['method'];
  for ($hop = 0; $hop <= $o['max_redirects']; $hop++) {
    $u = news_url_parse($url);
    if (!$u || !in_array($u['scheme'], ['http', 'https'], true)) return news_http_result(['url' => $url, 'error' => 'URL no válida']);
    if (function_exists('curl_init')) {
      $state = [];
      $ch = news_curl_handle($url, ['method' => $method] + $o, $state);
      curl_exec($ch);
      $r = news_curl_finish($ch, $state, $url);
    } else {
      $r = news_http_stream($url, ['method' => $method] + $o);
    }
    $loc = $r['headers']['location'] ?? '';
    if (in_array($r['status'], [301, 302, 303, 307, 308], true) && $loc !== '' && empty($o['manual'])) {
      $next = news_url_parse($loc, $u);
      if (!$next) return news_http_result($r);
      $url = news_url_href(array_merge($next, ['fragment' => null]));
      if ($r['status'] === 303 && $method !== 'HEAD') $method = 'GET';
      continue;
    }
    return news_http_result($r);
  }
  return news_http_result(['url' => $url, 'error' => 'Demasiadas redirecciones']);
}
/* Alternativa sin curl (allow_url_fopen) */
function news_http_stream(string $url, array $o): array {
  $hdr = 'User-Agent: ' . NEWS_UA . "\r\n";
  foreach ($o['headers'] as $k => $v) if (strcasecmp($k, 'User-Agent') !== 0) $hdr .= "{$k}: {$v}\r\n";
  $ctx = stream_context_create(['http' => ['method' => $o['method'], 'header' => $hdr, 'timeout' => $o['timeout'], 'follow_location' => 0, 'ignore_errors' => true]]);
  $fp = @fopen($url, 'rb', false, $ctx);
  if (!$fp) return ['status' => 0, 'url' => $url, 'error' => 'Error de red'];
  $meta = stream_get_meta_data($fp);
  $body = $o['method'] === 'HEAD' ? '' : (string) stream_get_contents($fp, (int) $o['max_bytes']);
  fclose($fp);
  $status = 0; $headers = [];
  foreach ($meta['wrapper_data'] ?? [] as $line) {
    if (preg_match('/^HTTP\/[0-9.]+\s+([0-9]{3})/', $line, $m)) { $status = (int) $m[1]; $headers = []; continue; }
    $p = strpos($line, ':');
    if ($p !== false) $headers[strtolower(trim(substr($line, 0, $p)))] = trim(substr($line, $p + 1));
  }
  if (($headers['content-encoding'] ?? '') === 'gzip' && function_exists('gzdecode')) $body = (string) @gzdecode($body);
  return ['status' => $status, 'url' => $url, 'headers' => $headers, 'body' => $body];
}
/* Varias peticiones GET en paralelo (curl_multi); devuelve resultados con las mismas claves */
function news_http_multi(array $urls, array $opts = []): array {
  $out = [];
  $ov = $GLOBALS['news_http_override'] ?? null;
  if (($ov && is_callable($ov)) || !function_exists('curl_multi_init') || count($urls) < 2) {
    foreach ($urls as $k => $u) $out[$k] = news_http($u, $opts);
    return $out;
  }
  $o = news_http_defaults($opts);
  $mh = curl_multi_init();
  $hs = []; $st = [];
  foreach ($urls as $k => $u) {
    $p = news_url_parse($u);
    if (!$p || !in_array($p['scheme'], ['http', 'https'], true)) { $out[$k] = news_http_result(['url' => $u, 'error' => 'URL no válida']); continue; }
    $st[$k] = [];
    $hs[$k] = news_curl_handle($u, $o, $st[$k]);
    curl_multi_add_handle($mh, $hs[$k]);
  }
  do {
    $s = curl_multi_exec($mh, $running);
    if ($running) curl_multi_select($mh, 1.0);
  } while ($running && $s === CURLM_OK);
  foreach ($hs as $k => $ch) {
    curl_multi_remove_handle($mh, $ch);
    $r = news_curl_finish($ch, $st[$k], $urls[$k]);
    /* las redirecciones se completan una a una */
    $out[$k] = in_array($r['status'], [301, 302, 303, 307, 308], true) && !empty($r['headers']['location']) ? news_http($urls[$k], $opts) : news_http_result($r);
  }
  curl_multi_close($mh);
  ksort($out);
  return $out;
}

/* =====================================================================
   Recolección por lotes
   ===================================================================== */
const NEWS_FEED_ACCEPT = 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5';
function news_is_feed(string $t): bool { return (bool) preg_match('/<(rss|feed|rdf:RDF)[' . NEWS_WS . '>]/iu', news_slice($t, 0, 4000)); }
function news_text_of(array $r): string {
  if ($r['status'] === 0) throw new RuntimeException($r['error'] ?: 'Error de red');
  if (!$r['ok']) throw new RuntimeException("HTTP {$r['status']}");
  return news_slice($r['body'], 0, NEWS_MAX_FEED_BYTES);
}
function news_get_text(string $url, ?array $pre = null): string {
  return news_text_of($pre ?? news_http($url, ['headers' => ['Accept' => NEWS_FEED_ACCEPT], 'timeout' => 10]));
}
/* Busca el feed anunciado en una página (sitio web o canal de YouTube): <link rel="alternate" type="application/rss+xml"> */
function news_discover_feed($html, $base): string {
  if (!preg_match_all('/<link\b[^>]*>/i', news_utf8(news_s($html)), $mm)) return '';
  foreach ($mm[0] as $l) {
    if (!preg_match('/rel=["\']?alternate/i', $l) || !preg_match('/type=["\']?application\/(rss|atom)\+xml/i', $l)) continue;
    if (preg_match('/href=["\']([^"\']+)["\']/i', $l, $h) && !preg_match('/comments\/feed/i', $h[1])) {
      $u = news_url_parse(news_decode($h[1]), $base);
      if ($u) return news_url_href($u);
    }
  }
  return '';
}
/* Rutas habituales de feeds para sitios que no anuncian el suyo */
const NEWS_PROBES = ['feed', 'rss.xml', 'feed.xml', 'rss', 'atom.xml', 'index.xml'];
function news_probe_urls(string $pageUrl): array {
  $u = news_url_parse($pageUrl);
  if (!$u) throw new RuntimeException('Invalid URL');
  $path = preg_replace('/\/+$/D', '', news_url_pathname($u));
  $origin = news_url_origin($u);
  $out = [];
  if ($path !== '') foreach (array_slice(NEWS_PROBES, 0, 3) as $p) $out[] = "{$origin}{$path}/{$p}";
  foreach (NEWS_PROBES as $p) $out[] = "{$origin}/{$p}";
  return array_values(array_unique($out));
}

/* Páginas sin RSS: lee la lista de artículos del HTML (enlaces bajo la misma sección, con título) */
const NEWS_SKIP_PATH = '/\/(tag|tags|category|categories|categoria|categorias|author|autor|page|pagina|search|buscar|login|signup|register|cart|privacy|privacidad|terms|cookies|about|contact|contacto|careers|jobs)(\/|$)|\.(jpg|png|gif|webp|svg|pdf|zip|xml)$/iD';
function news_parse_html_list($html, $pageUrl, array $opts = []): array {
  $max = (int) ($opts['max'] ?? 12);
  $html = news_slice(news_utf8(news_s($html)), 0, NEWS_MAX_FEED_BYTES);
  $html = news_re_replace('/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/i', ' ', $html);
  $page = is_array($pageUrl) ? $pageUrl : news_url_parse($pageUrl);
  if (!$page) throw new RuntimeException('Invalid URL');
  $pagePath = news_url_pathname($page);
  $segsP = array_values(array_filter(explode('/', preg_replace('/\/+$/D', '', $pagePath)), fn($x) => $x !== ''));
  $section = $segsP[0] ?? '';
  $pageHost = news_url_host($page);
  $seen = [];
  $n = 0;
  $off = 0;
  while (preg_match('/<a\b([^>]*)>([\s\S]*?)<\/a>/i', $html, $m, PREG_OFFSET_CAPTURE, $off) && $n++ < 3000 && count($seen) < $max * 3) {
    $off = $m[0][1] + max(1, strlen($m[0][0]));
    $attrs = $m[1][0];
    $inner = $m[2][0];
    if (!preg_match('/href=["\']([^"\'#]+)["\']/i', $attrs, $hm)) continue;
    $u = news_url_parse(news_decode($hm[1]), $page);
    if (!$u) continue;
    $uPath = news_url_pathname($u);
    if (news_url_host($u) !== $pageHost || preg_match(NEWS_SKIP_PATH, $uPath)) continue;
    $trim = preg_replace('/\/+$/D', '', $uPath);
    $segs = array_values(array_filter(explode('/', $trim), fn($x) => $x !== ''));
    if ($section !== '' && ($segs[0] ?? null) !== $section) continue;
    if (count($segs) < ($section !== '' ? 2 : 1) || $trim === preg_replace('/\/+$/D', '', $pagePath)) continue;
    if (!preg_match('/[a-z0-9]-[a-z0-9]|[0-9]{3,}/i', $segs[count($segs) - 1])) continue;
    $heading = preg_match('/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i', $inner, $hh) ? $hh[1] : '';
    $title = news_clip(news_re_replace('/^(read more|leer más|ver más)$/iuD', '', news_strip_tags($heading !== '' ? $heading : $inner)), 180);
    $key = news_clean_url(news_url_href($u));
    $img = preg_match('/<img(?![A-Za-z0-9_])[^>]*(?<![A-Za-z0-9_])(?:src|data-src)=["\']([^"\']+)["\']/iu', $inner, $im) ? $im[1] : '';
    $prev = $seen[$key] ?? null;
    if (news_len($title) >= 20 && count(explode(' ', $title)) >= 4) {
      if (!$prev || news_len($prev['title']) < news_len($title)) {
        $seen[$key] = ['url' => $key, 'title' => $title, 'summary' => '', 'image' => ($img !== '' && !preg_match('/^data:/', $img)) ? news_clean_url($img, $page) : (($prev['image'] ?? '') ?: ''), 'published' => news_now(), 'author' => '', 'video' => '', 'embed' => news_video_ref($key), 'discuss' => '', 'comments' => 0, 'firstSeen' => true];
      }
    } elseif ($prev && !$prev['image'] && $img !== '') $seen[$key]['image'] = news_clean_url($img, $page);
  }
  return array_slice(array_values($seen), 0, $max);
}

function news_past_deadline(): bool { return !empty($GLOBALS['news_deadline']) && microtime(true) >= $GLOBALS['news_deadline']; }

/* Lee la fuente: feed directo, feed anunciado, rutas habituales o, si no hay RSS, la lista de la página. Recuerda lo encontrado.
   $pre: respuesta ya descargada (en paralelo) de la primera URL. */
function news_fetch_feed(array $src, string $known, array &$budget, ?array $pre = null): array {
  if ($known !== '' && strncmp($known, 'html:', 5) === 0) return ['html' => news_get_text(substr($known, 5), $pre), 'url' => $known];
  $srcUrl = news_js_str($src['url'] ?? '');
  $first = $known !== '' ? $known : $srcUrl;
  try { $text = news_get_text($first, $pre); }
  catch (Throwable $e) { if ($known === '') throw $e; $text = news_get_text($srcUrl); }
  if (news_is_feed($text)) return ['text' => $text, 'url' => $first];
  if (($src['kind'] ?? null) === 'html') return ['html' => $text, 'url' => "html:{$srcUrl}"];
  $page = $text;
  $found = news_discover_feed($page, $srcUrl);
  if ($found !== '') {
    try { $t = news_get_text($found); } catch (Throwable $e) { $t = ''; }
    if (news_is_feed($t)) return ['text' => $t, 'url' => $found];
  }
  foreach (news_probe_urls($srcUrl) as $cand) {
    if ($budget['probes']-- <= 0) break;
    if (news_past_deadline()) break;
    try { $t = news_get_text($cand); } catch (Throwable $e) { $t = ''; }
    if (news_is_feed($t)) return ['text' => $t, 'url' => $cand];
  }
  if (count(news_parse_html_list($page, $srcUrl)) >= 3) return ['html' => $page, 'url' => "html:{$srcUrl}"];
  throw new RuntimeException('No se encontró RSS ni una lista de artículos en la página');
}
/* Fuentes con errores repetidos esperan cada vez más antes de reintentar (máx. 24 h) */
function news_backoff_ms($fails): int { return $fails >= 3 ? (int) (min(24, 2 ** ($fails - 2)) * 3600000) : 0; }

/* Procesa las fuentes con más tiempo sin actualizar. Devuelve un resumen.
   $opts: limit, onlyId, timeBudget (segundos; por defecto NEWS_TIME_BUDGET). */
function news_ingest($store, array $content, array $opts = []): array {
  $cfg = is_array($content['news'] ?? null) ? $content['news'] : [];
  if (($cfg['enabled'] ?? null) === false) return ['skipped' => true];
  $onlyId = $opts['onlyId'] ?? null;
  $limit = $opts['limit'] ?? null;
  $sources = array_values(array_filter(is_array($cfg['sources'] ?? null) ? $cfg['sources'] : [], fn($s) => ($s['enabled'] ?? null) !== false && news_truthy($s['url'] ?? null) && (!news_truthy($onlyId) || ($s['id'] ?? null) === $onlyId)));
  $states = [];
  foreach ($store->newsSourceStates() as $r) $states[$r['id']] = $r;
  $t = news_now();
  $due = array_values(array_filter($sources, function ($s) use ($onlyId, $states, $t) {
    $st = $states[$s['id'] ?? ''] ?? null;
    return news_truthy($onlyId) || !$st || $t - ((int) ($st['fetched'] ?? 0)) >= news_backoff_ms((int) ($st['fails'] ?? 0));
  }));
  $fetched = fn($s) => (int) (($states[$s['id'] ?? ''] ?? [])['fetched'] ?? 0);
  usort($due, fn($a, $b) => $fetched($a) <=> $fetched($b));
  $n = news_truthy($onlyId) ? 1 : min(40, (int) (news_truthy($limit) ? $limit : (news_truthy($cfg['batchSize'] ?? null) ? $cfg['batchSize'] : 15)));
  $queue = array_slice($due, 0, max(0, $n));
  $report = [];
  $budget = ['probes' => 8];
  $perSource = news_truthy($cfg['perSource'] ?? null) ? (int) $cfg['perSource'] : 12;
  $maxAge = news_truthy($cfg['maxAgeDays'] ?? null) ? $cfg['maxAgeDays'] : 90;
  $start = microtime(true);
  $timeBudget = (float) ($opts['timeBudget'] ?? NEWS_TIME_BUDGET);
  $prevDeadline = $GLOBALS['news_deadline'] ?? null;
  $GLOBALS['news_deadline'] = $start + $timeBudget + 5;
  $knownOf = function ($src) use ($states) {
    $st = $states[$src['id'] ?? ''] ?? [];
    return (news_truthy($st['resolved'] ?? null) && ($st['orig'] ?? null) === ($src['url'] ?? null)) ? (string) $st['resolved'] : '';
  };
  $one = function (array $src, ?array $pre) use ($store, $cfg, $states, &$budget, &$report, $perSource, $maxAge, $knownOf) {
    $id = $src['id'] ?? null;
    try {
      $known = $knownOf($src);
      $res = news_fetch_feed($src, $known, $budget, $pre);
      $feedUrl = $res['url'];
      $parsed = isset($res['html']) && $res['html'] !== '' ? news_parse_html_list($res['html'], substr($feedUrl, 5), ['max' => $perSource]) : news_parse_feed($res['text'] ?? '', ['max' => $perSource, 'baseUrl' => $src['url'] ?? null]);
      $items = [];
      $boost = ($states[$id] ?? [])['boost'] ?? null;
      $learned = news_js_number(news_truthy($boost) ? $boost : 0);
      foreach ($parsed as $it) {
        if (news_now() - $it['published'] > $maxAge * 86400000) continue;
        $cls = news_classify($it, $src, $cfg);
        if (!$cls['relevant']) continue;
        $net = $src['network'] ?? null;
        $lang = $src['lang'] ?? null;
        $items[] = [
          'id' => news_hash_id($it['url']), 'url' => $it['url'], 'title' => $it['title'], 'summary' => $it['summary'], 'image' => $it['image'], 'published' => min($it['published'], news_now()),
          'source' => $id, 'sourceName' => $src['name'] ?? null, 'network' => news_truthy($net) ? $net : (($src['kind'] ?? null) === 'youtube' ? 'youtube' : 'web'), 'lang' => news_truthy($lang) ? $lang : 'es',
          'categories' => implode(' ', $cls['categories']), 'type' => $cls['type'], 'level' => $cls['level'], 'free' => $cls['free'] ? 1 : 0, 'score' => news_base_score($it, $src, $cls) + $learned,
          'embed' => news_truthy($it['embed'] ?? null) ? $it['embed'] : '', 'discuss' => news_truthy($it['discuss'] ?? null) ? $it['discuss'] : '', 'comments' => news_truthy($it['comments'] ?? null) ? $it['comments'] : 0, 'tags' => implode(' ', news_tags_for($it, $cfg)),
        ];
      }
      $added = $store->upsertNews($items);
      $store->setNewsSourceState($id, ['ok' => true, 'fetched' => news_now(), 'found' => count($parsed), 'added' => $added, 'error' => '', 'orig' => $src['url'] ?? null, 'resolved' => $feedUrl !== ($src['url'] ?? null) ? $feedUrl : '']);
      $report[] = ['id' => $id, 'name' => $src['name'] ?? null, 'found' => count($parsed), 'kept' => count($items), 'added' => $added];
    } catch (Throwable $e) {
      $msg = $e->getMessage() !== '' ? $e->getMessage() : get_class($e);
      $store->setNewsSourceState($id, ['ok' => false, 'fetched' => news_now(), 'found' => 0, 'added' => 0, 'error' => news_slice($msg, 0, 160)]);
      $report[] = ['id' => $id, 'name' => $src['name'] ?? null, 'error' => $msg];
    }
  };
  try {
    /* de 5 en 5: la primera lectura de cada fuente va en paralelo; el resto (descubrir el feed, rutas habituales) en serie */
    for ($i = 0; $i < count($queue); $i += 5) {
      if (microtime(true) - $start >= $timeBudget) break;
      $group = array_slice($queue, $i, 5);
      $urls = [];
      foreach ($group as $k => $src) {
        $known = $knownOf($src);
        $urls[$k] = $known !== '' ? (strncmp($known, 'html:', 5) === 0 ? substr($known, 5) : $known) : news_js_str($src['url']);
      }
      $pre = news_http_multi($urls, ['headers' => ['Accept' => NEWS_FEED_ACCEPT], 'timeout' => 10]);
      foreach ($group as $k => $src) $one($src, $pre[$k] ?? null);
    }
    $store->pruneNews($maxAge);
  } finally {
    $GLOBALS['news_deadline'] = $prevDeadline;
  }
  return ['processed' => count($report), 'report' => $report, 'remaining' => max(0, count($sources) - count($report))];
}

/* =====================================================================
   Verificación de enlaces
   ===================================================================== */
function news_check_links($store, int $limit = 20, float $timeBudget = 20): array {
  $items = $store->newsForLinkCheck($limit);
  $broken = 0;
  $checked = 0;
  $start = microtime(true);
  $prevDeadline = $GLOBALS['news_deadline'] ?? null;
  $GLOBALS['news_deadline'] = $start + $timeBudget + 5;
  try {
    /* HEAD en paralelo; si el servidor no acepta HEAD (405/403/400), GET con Range */
    $heads = [];
    $ov = $GLOBALS['news_http_override'] ?? null;
    if (($ov && is_callable($ov)) || !function_exists('curl_multi_init')) {
      foreach ($items as $k => $it) {
        if (microtime(true) - $start >= $timeBudget) break;
        $heads[$k] = news_http((string) $it['url'], ['method' => 'HEAD', 'timeout' => 8]);
      }
    } else {
      foreach (array_chunk($items, 10, true) as $chunk) {
        if (microtime(true) - $start >= $timeBudget) break;
        $mh = curl_multi_init(); $hs = []; $st = [];
        foreach ($chunk as $k => $it) {
          $p = news_url_parse((string) $it['url']);
          if (!$p || !in_array($p['scheme'], ['http', 'https'], true)) { $heads[$k] = news_http_result(['error' => 'URL no válida']); continue; }
          $st[$k] = [];
          $hs[$k] = news_curl_handle((string) $it['url'], news_http_defaults(['method' => 'HEAD', 'timeout' => 8, 'max_bytes' => 1]), $st[$k]);
          curl_multi_add_handle($mh, $hs[$k]);
        }
        do { $s = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $s === CURLM_OK);
        foreach ($hs as $k => $ch) {
          curl_multi_remove_handle($mh, $ch);
          $r = news_curl_finish($ch, $st[$k], (string) $chunk[$k]['url']);
          $heads[$k] = in_array($r['status'], [301, 302, 303, 307, 308], true) ? news_http((string) $chunk[$k]['url'], ['method' => 'HEAD', 'timeout' => 8]) : news_http_result($r);
        }
        curl_multi_close($mh);
      }
    }
    foreach ($items as $k => $it) {
      if (!isset($heads[$k])) break;
      $status = $heads[$k]['status'];
      if (in_array($status, [405, 403, 400], true)) {
        if (news_past_deadline()) break;
        $status = news_http((string) $it['url'], ['method' => 'GET', 'headers' => ['Range' => 'bytes=0-2048'], 'timeout' => 8, 'max_bytes' => 4096])['status'];
      }
      $dead = $status === 404 || $status === 410;
      if ($dead) $broken++;
      $store->markNewsChecked($it['id'], $status, $dead);
      $checked++;
    }
  } finally {
    $GLOBALS['news_deadline'] = $prevDeadline;
  }
  return ['checked' => $checked, 'broken' => $broken];
}

/* =====================================================================
   Enlaces manuales (publicación de Instagram, TikTok, Facebook, curso…)
   ===================================================================== */
/* Enlaces cortos (vm.tiktok.com, youtu.be, instagr.am…): sigue la redirección para obtener el enlace final */
function news_resolve_url(string $url): string {
  if (!preg_match('/(?:vm|vt)\.tiktok\.com|tiktok\.com\/t\/|instagr\.am|fb\.watch|bit\.ly|t\.co\//', $url)) return $url;
  $r = news_http($url, ['method' => 'GET', 'timeout' => 10, 'max_bytes' => 65536]);
  if ($r['status'] === 0) return $url;
  $c = news_clean_url($r['url'] !== '' ? $r['url'] : $url);
  return $c !== '' ? $c : $url;
}
function news_oembed(string $endpoint): ?array {
  $r = news_http($endpoint, ['headers' => ['Accept' => 'application/json'], 'timeout' => 10, 'max_bytes' => 1000000]);
  if ($r['status'] === 0) throw new RuntimeException($r['error']);
  if (!$r['ok']) return null;
  $j = json_decode($r['body'], true);
  if (json_last_error() !== JSON_ERROR_NONE) throw new RuntimeException('JSON no válido');
  return is_array($j) ? $j : null;
}
function news_fetch_meta(string $url): array {
  $out = ['title' => '', 'summary' => '', 'image' => ''];
  $jv = fn($j, $k) => (is_array($j) && news_truthy($j[$k] ?? null)) ? $j[$k] : null;
  try {
    $ref = news_video_ref($url);
    /* oEmbed públicos (sin clave): YouTube, TikTok y Vimeo */
    if (strncmp($ref, 'yt:', 3) === 0) {
      try { $j = news_oembed('https://www.youtube.com/oembed?format=json&url=' . news_encode_uri_component('https://www.youtube.com/watch?v=' . substr($ref, 3))); } catch (Throwable $e) { $j = null; }
      return ['title' => news_clip($jv($j, 'title') ?? '', 180), 'summary' => $jv($j, 'author_name') !== null ? 'Video de ' . news_js_str($j['author_name']) . ' en YouTube' : '', 'image' => 'https://i.ytimg.com/vi/' . substr($ref, 3) . '/hqdefault.jpg', 'author' => $jv($j, 'author_name') ?? ''];
    }
    if (preg_match('/tiktok\.com/', $url)) {
      try { $j = news_oembed('https://www.tiktok.com/oembed?url=' . news_encode_uri_component($url)); } catch (Throwable $e) { $j = null; }
      if ($j) {
        $handle = $jv($j, 'author_unique_id') ?? $jv($j, 'author_name');
        return ['title' => news_clip($jv($j, 'title') ?? ('Video de @' . news_js_str($handle ?? '') . ' en TikTok'), 180), 'summary' => $jv($j, 'author_name') !== null ? '@' . news_js_str($handle) . ' en TikTok' : '', 'image' => $jv($j, 'thumbnail_url') ?? '', 'author' => $jv($j, 'author_name') ?? ''];
      }
    }
    if (strncmp($ref, 'vm:', 3) === 0) {
      try { $j = news_oembed('https://vimeo.com/api/oembed.json?url=' . news_encode_uri_component($url)); } catch (Throwable $e) { $j = null; }
      if ($j) return ['title' => news_clip($jv($j, 'title') ?? '', 180), 'summary' => news_clip($jv($j, 'description') ?? ($jv($j, 'author_name') !== null ? 'Video de ' . news_js_str($j['author_name']) . ' en Vimeo' : ''), 300), 'image' => $jv($j, 'thumbnail_url') ?? '', 'author' => $jv($j, 'author_name') ?? ''];
    }
    $res = news_http($url, ['headers' => ['Accept' => 'text/html'], 'timeout' => 10, 'max_bytes' => 800000]);
    if ($res['status'] === 0) throw new RuntimeException($res['error']);
    if (!$res['ok']) return $out;
    $html = news_slice($res['body'], 0, 200000);
    $meta = function (string $p) use ($html) {
      $q = preg_quote($p, '/');
      if (preg_match('/<meta[^>]+(?:property|name)=["\']' . $q . '["\'][^>]*content=["\']([^"\']*)["\']/i', $html, $m) || preg_match('/<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' . $q . '["\']/i', $html, $m)) return news_decode($m[1]);
      return '';
    };
    $t = $meta('og:title');
    $out['title'] = news_clip($t !== '' ? $t : news_strip_tags(news_tag($html, 'title')), 180);
    $d = $meta('og:description');
    $out['summary'] = news_clip($d !== '' ? $d : $meta('description'), 300);
    $out['image'] = news_clean_url($meta('og:image'), $url);
  } catch (Throwable $e) { /* sin metadatos */ }
  return $out;
}

/* =====================================================================
   Resumen diario por correo
   ===================================================================== */
function news_esc_h($s): string {
  return str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], $s === null ? '' : news_js_str($s));
}
const NEWS_ES_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NEWS_ES_MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const NEWS_ES_DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/* toLocaleDateString('es-EC', …) con la zona de Ecuador (UTC-5, sin horario de verano) o UTC */
function news_es_date(int $ms, bool $long, int $offsetHours = -5): string {
  $sec = intdiv($ms, 1000) - ($ms % 1000 < 0 ? 1 : 0) + $offsetHours * 3600;
  $d = (int) gmdate('j', $sec); $m = (int) gmdate('n', $sec) - 1;
  if (!$long) return $d . ' ' . NEWS_ES_MONTHS_SHORT[$m];
  return NEWS_ES_DAYS[(int) gmdate('w', $sec)] . ', ' . $d . ' de ' . NEWS_ES_MONTHS[$m] . ' de ' . gmdate('Y', $sec);
}
function news_digest_html(array $content, array $items, string $origin, array $trends = []): array {
  $N = is_array($content['news'] ?? null) ? $content['news'] : [];
  $cfg = is_array($N['digest'] ?? null) ? $N['digest'] : [];
  $cats = is_array($N['categories'] ?? null) ? $N['categories'] : [];
  $find = function ($k) use ($cats) { foreach ($cats as $c) if (($c['key'] ?? null) === $k) return $c; return []; };
  $label = function ($k) use ($find) { $c = $find($k); return news_truthy($c['label'] ?? null) ? $c['label'] : $k; };
  $color = function ($k) use ($find) { $c = $find($k); return news_truthy($c['color'] ?? null) ? $c['color'] : '#00e5e3'; };
  $now = news_now();
  $date = news_es_date($now, true);
  $subj = news_truthy($cfg['subject'] ?? null) ? news_js_str($cfg['subject']) : 'Radar Elemente';
  $intro = news_truthy($cfg['intro'] ?? null) ? $cfg['intro'] : '';
  $groups = [];
  foreach ($items as $it) {
    $parts = explode(' ', news_s($it['categories'] ?? null));
    $k = $parts[0] !== '' ? $parts[0] : 'otros';
    $groups[$k][] = $it;
  }
  /* orden de Object.entries: claves numéricas primero (ascendente) */
  $num = []; $str = [];
  foreach ($groups as $k => $v) { if (is_int($k) && $k >= 0) $num[$k] = $v; else $str[$k] = $v; }
  ksort($num);
  $ordered = [];
  foreach ($num as $k => $v) $ordered[] = [(string) $k, $v];
  foreach ($str as $k => $v) $ordered[] = [(string) $k, $v];
  $link = fn($it) => "{$origin}/noticias/ir/" . news_js_str($it['id'] ?? null, array_key_exists('id', $it)) . '?d=1';
  $typeLabel = ['video' => 'Video', 'course' => 'Curso', 'tutorial' => 'Tutorial', 'launch' => 'Lanzamiento', 'social' => 'Redes', 'article' => 'Artículo'];
  $card = function ($it) use ($link, $typeLabel) {
    $src = news_truthy($it['sourceName'] ?? null) ? $it['sourceName'] : ($it['source'] ?? null);
    return '<tr><td style="padding:14px 0;border-bottom:1px solid #e3e8ef">
    <a href="' . news_esc_h($link($it)) . '" style="color:#071c30;text-decoration:none;font:600 17px/1.35 Arial,Helvetica,sans-serif">' . news_esc_h($it['title'] ?? null) . '</a>
    <div style="margin:6px 0 0;font:13px/1.5 Arial,Helvetica,sans-serif;color:#4b6377">' . news_esc_h(news_truthy($it['summary'] ?? null) ? $it['summary'] : '') . '</div>
    <div style="margin:8px 0 0;font:12px Arial,Helvetica,sans-serif;color:#7a8b9b">' . news_esc_h($src) . ' · ' . (($it['lang'] ?? null) === 'en' ? 'EN' : 'ES') . ' · ' . news_esc_h($typeLabel[$it['type'] ?? ''] ?? 'Artículo') . (news_truthy($it['free'] ?? null) ? ' · Gratis' : '') . '</div>
  </td></tr>';
  };
  $sections = implode('', array_map(fn($g) => '<tr><td style="padding:26px 0 4px"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:' . news_esc_h($color($g[0])) . ';color:#050d18;font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.08em;text-transform:uppercase">' . news_esc_h($label($g[0])) . '</span></td></tr>' . implode('', array_map($card, $g[1])), $ordered));
  $trendHtml = $trends ? '<tr><td style="padding:6px 32px 0"><div style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7a8b9b;margin-bottom:8px">Tendencias de hoy</div>' . implode('', array_map(fn($t) => '<a href="' . news_esc_h($origin) . '/noticias.html?tag=' . news_encode_uri_component(news_tpl($t, 'key')) . '" style="display:inline-block;margin:0 6px 6px 0;padding:6px 12px;border-radius:999px;background:#eef2f6;color:#071c30;font:600 12px Arial,Helvetica,sans-serif;text-decoration:none">' . (news_truthy($t['hot'] ?? null) ? '🔥 ' : '#') . news_esc_h($t['label'] ?? null) . ' · ' . news_tpl($t, 'count') . '</a>', $trends)) . '</td></tr>' : '';
  $html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' . news_esc_h($subj) . '</title></head>
<body style="margin:0;background:#eef2f6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#050d18;padding:28px 32px"><div style="font:700 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#00e5e3">Radar Elemente</div>
<div style="margin-top:10px;font:600 26px/1.2 Arial,Helvetica,sans-serif;color:#ffffff">Lo mejor de IA, diseño, multimedia, UX/UI y motion</div>
<div style="margin-top:8px;font:13px Arial,Helvetica,sans-serif;color:#94abbd;text-transform:capitalize">' . news_esc_h($date) . '</div></td></tr>
<tr><td style="padding:24px 32px 8px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#071c30">' . news_esc_h($intro) . '</td></tr>
' . $trendHtml . '
<tr><td style="padding:0 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' . ($sections !== '' ? $sections : '<tr><td style="padding:20px 0;font:14px Arial;color:#4b6377">Hoy no hubo novedades relevantes en las fuentes.</td></tr>') . '</table></td></tr>
<tr><td style="padding:28px 32px"><a href="' . news_esc_h($origin) . '/noticias.html" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#00e5e3;color:#050d18;font:700 14px Arial,Helvetica,sans-serif;text-decoration:none">Ver todo el radar ↗</a></td></tr>
<tr><td style="padding:18px 32px;background:#f4f6f9;font:12px/1.5 Arial,Helvetica,sans-serif;color:#7a8b9b">Resumen automático del radar de noticias de Elemente. Los enlaces llevan a las fuentes originales. Puedes cambiar los destinatarios o desactivar este correo en el CMS → Noticias → Resumen diario.</td></tr>
</table></td></tr></table></body></html>';
  $trendText = $trends ? 'Tendencias: ' . implode(', ', array_map(fn($t) => news_tpl($t, 'label') . ' (' . news_tpl($t, 'count') . ')', $trends)) . "\n\n" : '';
  $groupText = implode("\n\n", array_map(fn($g) => mb_strtoupper(news_js_str($label($g[0])), 'UTF-8') . "\n" . implode("\n", array_map(fn($it) => '• ' . news_tpl($it, 'title') . "\n  " . news_tpl($it, 'sourceName') . ' · ' . $link($it), $g[1])), $ordered));
  $text = $subj . ' — ' . $date . "\n\n" . news_js_str($intro) . "\n\n" . $trendText . $groupText . "\n\nVer todo: {$origin}/noticias.html";
  return ['html' => $html, 'text' => $text, 'subject' => $subj . ' · ' . news_es_date($now, false)];
}

/* $opts: force. El correo sale por el servicio configurado en el servidor (Resend o mail() de PHP). */
function news_send_digest($store, array $content, string $origin, array $opts = []): array {
  $N = is_array($content['news'] ?? null) ? $content['news'] : [];
  $cfg = is_array($N['digest'] ?? null) ? $N['digest'] : [];
  if (($N['enabled'] ?? null) === false) return ['ok' => false, 'status' => 'pausado', 'error' => 'Noticias está desactivado: no se envía el correo.'];
  if (empty($opts['force']) && ($cfg['enabled'] ?? null) === false) return ['ok' => false, 'error' => 'El resumen diario está desactivado.'];
  $count = news_truthy($cfg['count'] ?? null) ? (int) $cfg['count'] : 12;
  $items = $store->topNews(news_now() - 26 * 3600000, $count);
  if (count($items) < 5) $items = $store->topNews(news_now() - 72 * 3600000, $count);
  $mail = news_digest_html($content, $items, $origin, $store->trendTags($N, 8));
  $rec = news_truthy($cfg['recipients'] ?? null) ? news_js_str($cfg['recipients']) : 'elemente.digital@gmail.com';
  $to = array_slice(array_values(array_filter(preg_split('/[,;' . NEWS_WS . ']+/u', $rec), fn($e) => str_contains($e, '@'))), 0, 10);
  $status = 'sin-clave';
  $error = '';
  if (el_mail_enabled()) {
    $res = el_send_mail_full(['to' => $to, 'subject' => $mail['subject'], 'html' => $mail['html'], 'text' => $mail['text']]);
    $status = !empty($res['ok']) ? 'enviado' : (($res['status'] ?? '') === 'sin-clave' ? 'sin-clave' : 'error');
    if (empty($res['ok'])) $error = news_slice((string) ($res['error'] ?? ''), 0, 300);
  } else $error = 'Falta configurar el correo (RESEND_API_KEY o el correo del servidor): el resumen se generó pero no se envió.';
  $store->saveDigest(['ts' => news_now(), 'to' => implode(', ', $to), 'status' => $status, 'error' => $error, 'count' => count($items), 'subject' => $mail['subject'], 'html' => $mail['html']]);
  return ['ok' => $status === 'enviado', 'status' => $status, 'error' => $error, 'count' => count($items), 'to' => $to];
}
