<?php
/* Medición propia del sitio: clasifica cada sesión como Google Analytics
   (canal, fuente, dispositivo, navegador, sistema y país). Igual que worker/traffic.js. */
declare(strict_types=1);

const EL_SEARCH = [['google', 'Google'], ['bing', 'Bing'], ['yahoo', 'Yahoo'], ['duckduckgo', 'DuckDuckGo'], ['ecosia', 'Ecosia'], ['yandex', 'Yandex'], ['baidu', 'Baidu'], ['brave', 'Brave'], ['qwant', 'Qwant'], ['startpage', 'Startpage'], ['perplexity', 'Perplexity'], ['chatgpt', 'ChatGPT'], ['openai', 'ChatGPT'], ['claude', 'Claude'], ['gemini', 'Gemini'], ['copilot', 'Copilot']];
const EL_SOCIAL = [['facebook', 'Facebook'], ['fb.', 'Facebook'], ['instagram', 'Instagram'], ['t.co', 'X (Twitter)'], ['twitter', 'X (Twitter)'], ['x.com', 'X (Twitter)'], ['linkedin', 'LinkedIn'], ['lnkd.in', 'LinkedIn'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['youtu.be', 'YouTube'], ['pinterest', 'Pinterest'], ['reddit', 'Reddit'], ['whatsapp', 'WhatsApp'], ['wa.me', 'WhatsApp'], ['threads', 'Threads'], ['telegram', 'Telegram'], ['behance', 'Behance']];
const EL_AI = ['Perplexity', 'ChatGPT', 'Claude', 'Gemini', 'Copilot'];

function el_ref_host(string $u): string {
  $h = strtolower((string) (parse_url($u, PHP_URL_HOST) ?: ''));
  return (string) preg_replace('/^(www|m|l|lm)\./', '', $h);
}
function el_traffic_match(array $list, string $host): string {
  foreach ($list as [$k, $n]) {
    if ($host === $k || str_starts_with($host, $k) || str_contains($host, str_ends_with($k, '.') ? $k : "$k.")) return $n;
  }
  return '';
}
function el_classify_hit(string $ref, string $us, string $um, string $ua, string $country): array {
  $host = el_ref_host($ref);
  $us = strtolower(mb_substr($us, 0, 60));
  $um = strtolower(mb_substr($um, 0, 60));
  $channel = 'Directo'; $source = '(directo)';
  if ($um !== '' || $us !== '') {
    $source = $us ?: ($host ?: '(campaña)');
    if (preg_match('/cpc|ppc|paid|ads?$/', $um)) $channel = preg_match('/social|fb|ig|meta|tiktok/', "$um $us") ? 'Redes de pago' : 'Búsqueda de pago';
    elseif (str_contains($um, 'mail')) $channel = 'Correo';
    elseif (preg_match('/social|sm|rss/', $um) || el_traffic_match(EL_SOCIAL, $us)) $channel = 'Redes sociales';
    elseif (preg_match('/display|banner/', $um)) $channel = 'Display';
    else $channel = 'Campañas';
  } elseif ($host !== '') {
    $se = el_traffic_match(EL_SEARCH, $host);
    $so = el_traffic_match(EL_SOCIAL, $host);
    if ($se) { $channel = in_array($se, EL_AI, true) ? 'Asistentes de IA' : 'Búsqueda orgánica'; $source = $se; }
    elseif ($so) { $channel = 'Redes sociales'; $source = $so; }
    elseif (preg_match('/mail\.|outlook|gmail/', $host)) { $channel = 'Correo'; $source = $host; }
    else { $channel = 'Referencias'; $source = $host; }
  }
  $device = preg_match('/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i', $ua) ? 'Tablet' : (preg_match('/Mobi|iPhone|iPod|Android|Opera Mini|IEMobile/i', $ua) ? 'Móvil' : 'Ordenador');
  $browser = preg_match('/Edg\//', $ua) ? 'Edge' : (preg_match('/OPR\/|Opera/', $ua) ? 'Opera' : (preg_match('/SamsungBrowser/', $ua) ? 'Samsung Internet' : (preg_match('/Firefox|FxiOS/', $ua) ? 'Firefox' : (preg_match('/Chrome|CriOS/', $ua) ? 'Chrome' : (preg_match('/Safari/', $ua) ? 'Safari' : 'Otro')))));
  $os = preg_match('/Windows/', $ua) ? 'Windows' : (preg_match('/iPhone|iPad|iPod/', $ua) ? 'iOS' : (preg_match('/Mac OS X/', $ua) ? 'macOS' : (preg_match('/Android/', $ua) ? 'Android' : (preg_match('/Linux/', $ua) ? 'Linux' : 'Otro'))));
  $cc = strtoupper($country);
  if (!preg_match('/^[A-Z]{2}$/', $cc) || in_array($cc, ['XX', 'T1'], true)) $cc = '';
  return ['channel' => $channel, 'source' => mb_substr($source, 0, 80), 'device' => $device, 'browser' => $browser, 'os' => $os, 'country' => $cc];
}
