<?php
/* IA opcional en Hostinger: usa la API REST de Workers AI de Cloudflare (cuenta gratuita).
   Se activa escribiendo CF_ACCOUNT_ID y CF_API_TOKEN en CMS → Servidor. Sin claves:
   la traducción pide escribir a mano y las sugerencias SEO usan el cálculo automático. */

function el_ai_enabled(): bool { return (bool) (el_config('CF_ACCOUNT_ID') && el_config('CF_API_TOKEN')); }

function el_ai_run(string $model, array $input, int $timeout = 45) {
  $acct = preg_replace('/[^a-f0-9]/i', '', (string) el_config('CF_ACCOUNT_ID'));
  $ch = curl_init("https://api.cloudflare.com/client/v4/accounts/$acct/ai/run/$model");
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 8,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . el_config('CF_API_TOKEN'), 'Content-Type: application/json'], CURLOPT_POSTFIELDS => el_json($input)]);
  $raw = curl_exec($ch);
  $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  $err = curl_error($ch);
  curl_close($ch);
  if ($raw === false) throw new RuntimeException('Sin conexión con la IA: ' . $err);
  $j = json_decode($raw, true);
  if ($code >= 400 || !is_array($j) || empty($j['success'])) {
    $msg = is_array($j) && !empty($j['errors'][0]['message']) ? $j['errors'][0]['message'] : "HTTP $code";
    throw new RuntimeException($msg);
  }
  return $j['result'] ?? null;
}

function el_ai_parse_json($t) {
  if (is_array($t)) return $t;
  if (!preg_match('/\{.*\}/s', (string) $t, $m)) return null;
  $j = json_decode($m[0], true);
  return is_array($j) ? $j : null;
}
function el_ai_clip($s, int $n): string {
  $s = trim(preg_replace('/\s+/u', ' ', (string) $s));
  if (mb_strlen($s) <= $n) return $s;
  return preg_replace('/\s+\S*$/u', '', mb_substr($s, 0, $n - 1)) . '…';
}

function el_ai_translate(array $b): array {
  $texts = array_slice(array_values(array_filter(array_map(fn($t) => (string) ($t ?? ''), is_array($b['texts'] ?? null) ? $b['texts'] : []), fn($t) => trim($t) !== '')), 0, 25);
  if (($b['lang'] ?? '') !== 'en') return ['ok' => false, 'error' => 'Idioma no admitido.'];
  if (!$texts) return ['ok' => true, 'translations' => new stdClass()];
  foreach ($texts as $t) if (mb_strlen($t) > 6000) return ['ok' => false, 'error' => 'Hay un texto demasiado largo para traducirlo de una vez.'];
  if (!el_ai_enabled()) return ['ok' => false, 'error' => 'La traducción automática necesita la IA de Cloudflare: actívala en CMS → Servidor (CF_ACCOUNT_ID y CF_API_TOKEN, gratis). Mientras tanto, escribe la traducción a mano.'];
  @set_time_limit(150);
  $system = 'You are a senior native English copywriter and translator for Elemente, a digital agency in Ecuador that builds websites, online stores, digital catalogs, landing pages, CRM, ERP and web apps. Translate Spanish website copy into natural, persuasive US English (not word-for-word). Keep a similar length. Preserve exactly: *asterisks* around emphasized words (move them to the matching English words), the | character, line breaks, {placeholders}, HTML tags, emails, URLs, numbers, brand names (Elemente, WhatsApp…) and acronyms (CRM, ERP, UX/UI, SEO). Keep ALL CAPS if the source is in caps. "IA" means AI. Answer ONLY with valid JSON, no markdown.';
  $user = 'Translate each string of this JSON array. Return {"t": [...]} with the translations in the same order and the same number of items (' . count($texts) . ").\n" . el_json($texts);
  $out = [];
  foreach (['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'] as $model) {
    try {
      $r = el_ai_run($model, ['messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $user]], 'max_tokens' => 3800, 'temperature' => 0.2]);
      $j = el_ai_parse_json(is_array($r) ? ($r['response'] ?? $r['result'] ?? $r) : $r);
      $list = is_array($j) && isset($j['t']) && is_array($j['t']) ? $j['t'] : (is_array($j) && array_is_list($j) ? $j : null);
      if ($list && count($list) === count($texts)) {
        foreach ($texts as $i => $t) { $v = is_string($list[$i]) ? trim($list[$i]) : ''; if ($v !== '') $out[$t] = $v; }
        break;
      }
    } catch (Throwable $e) { /* se intenta con el siguiente modelo */ }
  }
  foreach ($texts as $t) {
    if (isset($out[$t])) continue;
    try { $r = el_ai_run('@cf/meta/m2m100-1.2b', ['text' => $t, 'source_lang' => 'spanish', 'target_lang' => 'english'], 20); if (!empty($r['translated_text'])) $out[$t] = trim((string) $r['translated_text']); } catch (Throwable $e) { /* sin traducción */ }
  }
  $missing = count(array_filter($texts, fn($t) => !isset($out[$t])));
  return ['ok' => true, 'source' => 'ai', 'translations' => $out ?: new stdClass(), 'missing' => $missing];
}

/* El CMS (en el navegador) genera la página, extrae sus textos y calcula la sugerencia automática;
   aquí solo se le pide a la IA una propuesta mejor. */
function el_ai_seo_suggest(array $b): array {
  $auto = is_array($b['auto'] ?? null) ? $b['auto'] : null;
  $data = is_array($b['data'] ?? null) ? $b['data'] : null;
  if (!$auto || !$data) return ['ok' => false, 'error' => 'Actualiza el panel (Ctrl+F5) para usar las sugerencias SEO.'];
  if (!el_ai_enabled()) return ['ok' => true, 'source' => 'auto', 'note' => 'La IA no está activada en este servidor (CMS → Servidor): se usaron sugerencias automáticas.', 'suggestion' => $auto];
  $S = is_array($b['site'] ?? null) ? $b['site'] : [];
  $sep = (string) ($b['sep'] ?? '|');
  $siteName = (string) ($S['siteName'] ?? 'Elemente');
  $focus = trim((string) ($b['focus'] ?? ''));
  $page = (string) ($b['page'] ?? 'index.html');
  $str = fn($v) => is_string($v) ? $v : '';
  $heads = array_slice(array_map(fn($x) => $str($x['text'] ?? ''), array_filter((array) ($data['headings'] ?? []), fn($x) => (int) ($x['level'] ?? 1) > 1)), 0, 14);
  $ctx = implode("\n", array_filter([
    "Sitio: $siteName — " . $str($S['slogan'] ?? '') . '. ' . $str($S['description'] ?? ''),
    'Ubicación del negocio: ' . ($str($S['location'] ?? '') ?: 'Ecuador'),
    'URL de la página: /' . ($page === 'index.html' ? '' : $page),
    'Título actual: ' . $str($data['title'] ?? ''),
    'Meta descripción actual: ' . $str($data['desc'] ?? ''),
    'H1: ' . implode(' / ', array_map($str, (array) ($data['h1'] ?? []))),
    'Subtítulos: ' . implode(' / ', $heads),
    $focus !== '' ? "Frase clave elegida por el usuario: $focus" : '',
    'Texto (extracto): ' . el_ai_clip($data['text'] ?? '', 2600),
  ]));
  $system = 'Eres un consultor SEO senior experto en Google, en español de Latinoamérica (Ecuador). Respondes SOLO con un objeto JSON válido, sin texto adicional, sin markdown.';
  $user = "$ctx\n\nDevuelve un JSON con estas claves:\n\"focus\": la frase clave principal (2 a 4 palabras, la búsqueda real con más intención comercial para esta página" . ($focus !== '' ? '; usa la frase elegida por el usuario' : '') . "),\n\"related\": 3 a 5 frases clave relacionadas o sinónimos (array),\n\"title\": título SEO de 45 a 60 caracteres que empiece con la frase clave y termine con \" $sep $siteName\",\n\"desc\": meta descripción de 130 a 155 caracteres, persuasiva, con la frase clave y una llamada a la acción,\n\"ogTitle\": título para redes sociales (máx. 70 caracteres, atractivo, sin el nombre del sitio),\n\"ogDesc\": descripción para redes sociales (máx. 180 caracteres),\n\"tips\": 3 a 5 mejoras concretas y breves para que el contenido de esta página posicione mejor con la frase clave (array de textos).\nNo inventes datos, precios ni testimonios.";
  $out = null; $lastErr = '';
  foreach (['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'] as $model) {
    try {
      $r = el_ai_run($model, ['messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $user]], 'max_tokens' => 900, 'temperature' => 0.4]);
      $out = el_ai_parse_json(is_array($r) ? ($r['response'] ?? $r['result'] ?? $r) : $r);
      if ($out && !empty($out['title'])) break;
    } catch (Throwable $e) { $lastErr = mb_substr($e->getMessage(), 0, 160); }
  }
  if (!$out || empty($out['title'])) return ['ok' => true, 'source' => 'auto', 'note' => 'La IA no respondió' . ($lastErr ? " ($lastErr)" : '') . ': se usaron sugerencias automáticas.', 'suggestion' => $auto];
  $s = fn($v) => trim(preg_replace('/\s+/u', ' ', is_string($v) ? $v : ''));
  $arr = fn($v) => is_array($v) ? array_values(array_filter(array_map($s, $v), fn($x) => $x !== '')) : [];
  $f = mb_strtolower(el_ai_clip($s($out['focus'] ?? '') ?: ($auto['focus'] ?? ''), 60));
  return ['ok' => true, 'source' => 'ai', 'suggestion' => [
    'focus' => $f,
    'related' => array_slice(array_values(array_filter(array_map('mb_strtolower', $arr($out['related'] ?? [])), fn($x) => $x !== $f)), 0, 5),
    'title' => el_ai_clip($s($out['title'] ?? '') ?: ($auto['title'] ?? ''), 70),
    'desc' => el_ai_clip($s($out['desc'] ?? '') ?: ($auto['desc'] ?? ''), 160),
    'ogTitle' => el_ai_clip($s($out['ogTitle'] ?? ''), 80),
    'ogDesc' => el_ai_clip($s($out['ogDesc'] ?? ''), 200),
    'tips' => array_slice($arr($out['tips'] ?? []), 0, 6),
  ], 'autoDesc' => $auto['desc'] ?? ''];
}
