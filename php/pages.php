<?php
/* Elemente — páginas públicas en PHP.
   Las páginas se generan en el navegador del CMS con el mismo renderer (src/site/render.js) al publicar y se
   guardan como HTML en elemente-data/site/builds/<id>/. Aquí solo se sirven, añadiendo lo que cambia sin
   publicar: comentarios aprobados y el radar de noticias. Si aún no se publicó nada, se sirve public/. */

function el_normalize_path(string $pathname): string {
  $p = ltrim(rawurldecode($pathname), '/');
  if ($p === '' || str_ends_with($p, '/')) $p = $p !== '' ? rtrim($p, '/') . '.html' : 'index.html';
  if (!preg_match('/\.[a-z0-9]+$/i', $p)) $p .= '.html';
  return $p;
}
function el_split_lang(string $page): array {
  if ($page === 'en.html' || $page === 'en') return ['en', 'index.html'];
  if (str_starts_with($page, 'en/')) return ['en', substr($page, 3) ?: 'index.html'];
  return ['es', $page];
}
function el_i18n_on(array $C): bool { return isset($C['i18n']) && is_array($C['i18n']) && ($C['i18n']['enabled'] ?? true) !== false; }
function el_safe_page(string $page): bool { return (bool) preg_match('#^[a-z0-9][a-z0-9_\-/]*\.(html|xml)$#i', $page) && !str_contains($page, '..') && !str_contains($page, '//'); }

/* ---------- compilación actual ---------- */
function el_build_current(): ?array {
  $f = el_data_dir() . '/site/current.json';
  if (!is_file($f)) return null;
  $j = json_decode((string) file_get_contents($f), true);
  return is_array($j) && !empty($j['id']) && is_dir(el_data_dir() . '/site/builds/' . $j['id']) ? $j : null;
}
function el_page_file(string $page): ?string {
  if (!el_safe_page($page)) return null;
  $b = el_build_current();
  if ($b) { $f = el_data_dir() . '/site/builds/' . $b['id'] . '/' . $page; return is_file($f) ? $f : null; }
  $f = EL_ROOT . '/public/' . $page;
  return is_file($f) ? $f : null;
}

/* ---------- redirecciones (SEO → Redirecciones) ---------- */
function el_norm_redirect($p): string {
  $p = preg_replace('#^https?://[^/]+#i', '', trim((string) $p));
  if (!str_starts_with($p, '/')) $p = '/' . $p;
  $p = mb_strtolower(rtrim(rawurldecode($p), '/'));
  return $p !== '' ? $p : '/';
}
function el_find_redirect(array $C, string $path, string $fullUrl): void {
  $list = $C['seo']['redirects'] ?? [];
  if (!$list || !is_array($list)) return;
  $cur = el_norm_redirect($path);
  foreach ($list as $r) {
    if (!is_array($r) || empty($r['from']) || ($r['enabled'] ?? true) === false) continue;
    $from = el_norm_redirect($r['from']);
    $wild = str_ends_with($from, '*');
    $match = $wild ? str_starts_with($cur, substr($from, 0, -1)) : ($cur === $from || $cur === preg_replace('/\.html$/', '', $from));
    if (!$match) continue;
    $type = (int) ($r['type'] ?? 301) ?: 301;
    if ($type === 410) el_send_text('Esta página ya no existe.', 'text/plain; charset=utf-8', 410, ['X-Robots-Tag' => 'noindex']);
    $to = trim((string) ($r['to'] ?? '/')) ?: '/';
    if ($wild && str_ends_with($to, '*')) $to = substr($to, 0, -1) . ltrim(substr($cur, strlen($from) - 1), '/');
    $target = preg_match('#^https?://#i', $to) ? $to : el_request_origin() . '/' . ltrim($to, '/');
    if ($target === $fullUrl) return;
    el_redirect($target, in_array($type, [301, 302, 307, 308], true) ? $type : 301, ['Cache-Control' => in_array($type, [301, 308], true) ? 'public, max-age=3600' : 'no-store']);
  }
}

/* ---------- comentarios aprobados dentro del artículo ---------- */
const EL_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function el_comment_date(int $ms): string {
  $t = intdiv($ms, 1000) - 5 * 3600; /* Ecuador (UTC-5) */
  return (int) gmdate('j', $t) . ' de ' . EL_MONTHS[(int) gmdate('n', $t) - 1] . ' de ' . gmdate('Y', $t);
}
function el_inject_comments(string $html, array $list, array $C, string $lang): string {
  $siteName = $C['settings']['siteName'] ?? 'Elemente';
  if ($list) {
    $items = '';
    foreach ($list as $c) {
      $name = (string) ($c['name'] ?? '?');
      $items .= '<li class="comment' . (!empty($c['admin']) ? ' comment--admin' : '') . (!empty($c['parent']) ? ' comment--reply' : '') . '"><div class="comment__head"><span class="comment__avatar" aria-hidden="true">' . el_esc(mb_strtoupper(mb_substr(trim($name), 0, 1))) . '</span><strong>' . el_esc($name) . '</strong>' . (!empty($c['admin']) ? '<span class="comment__badge">' . el_esc($siteName) . '</span>' : '') . '<time datetime="' . gmdate('Y-m-d\TH:i:s', intdiv((int) $c['created'], 1000)) . sprintf('.%03dZ', (int) $c['created'] % 1000) . '">' . el_comment_date((int) $c['created']) . '</time></div><p>' . str_replace("\n", '<br>', el_esc($c['body'] ?? '')) . '</p></li>';
    }
    $html = preg_replace('#<ol class="comments__list">.*?</ol>#s', '<ol class="comments__list">' . str_replace('\\', '\\\\', str_replace('$', '\$', $items)) . '</ol>', $html, 1) ?? $html;
    $html = preg_replace('#<span class="comments__count">\d+</span>#', '<span class="comments__count">' . count($list) . '</span>', $html, 1) ?? $html;
  }
  if (($_GET['comentario'] ?? '') === 'enviado') {
    $msg = $lang === 'en' ? 'Thank you. Your comment will be published after review.' : 'Gracias. Tu comentario se publicará después de la revisión.';
    $html = preg_replace('#(<form class="form comments__form"[\s\S]*?)<p class="form__feedback" role="status" aria-live="polite"></p>#', '$1<p class="form__feedback is-success" role="status" aria-live="polite">' . $msg . '</p>', $html, 1) ?? $html;
  }
  return $html;
}

/* ---------- radar de noticias: franjas destacadas y primera página ---------- */
function el_inject_news(Store $s, string $html, array $C): string {
  $f = el_news_filters($_GET);
  $filtered = $f['q'] || $f['cat'] || $f['lang'] || $f['type'] || $f['level'] || $f['net'] || $f['tag'];
  if ($filtered || (int) $f['page'] > 1) return $html;
  $P = $C['pages']['noticias'] ?? [];
  $week = el_now() - 7 * DAY_MS;
  $list = $s->listNews(array_merge($f, ['size' => 24]));
  $counts = $s->newsCounts();
  $strips = news_strip($C, ($P['bestTitle'] ?? '') ?: 'Lo mejor de hoy', '', $s->topNews(el_now() - 48 * 3600000, 6), 'nw-best--top')
    . news_strip($C, ($P['talkTitle'] ?? '') ?: 'Se comenta: nuevas herramientas IA', $P['talkLead'] ?? '', $s->talkNews($week, 8), 'nw-best--talk')
    . news_strip($C, ($P['videosTitle'] ?? '') ?: 'Videos para ver aquí', $P['videosLead'] ?? '', $s->videoNews($week, 10), 'nw-best--videos');
  $grid = '<div class="nw-grid" data-news-grid>' . ($list['items'] ? news_cards($C, $list['items']) : '') . '</div>';
  $rep = fn($s) => str_replace(['\\', '$'], ['\\\\', '\$'], $s);
  $html = preg_replace('#<div class="nw-grid" data-news-grid></div>#', $rep($strips . $grid), $html, 1) ?? $html;
  if ($list['items']) $html = preg_replace('#<p class="nw-empty" data-news-empty>#', '<p class="nw-empty" data-news-empty hidden>', $html, 1) ?? $html;
  else $html = preg_replace('#(<p class="nw-empty" data-news-empty>)[^<]*#', '$1' . $rep(el_esc($P['emptyText'] ?? '')), $html, 1) ?? $html;
  $html = preg_replace('#(<span class="nw-count"[^>]*data-news-count>)</span>#', '${1}' . $list['total'] . ' resultados</span>', $html, 1) ?? $html;
  if ($list['pages'] > 1) $html = preg_replace('#(data-news-more data-page="1") hidden>#', '$1>', $html, 1) ?? $html;
  $html = preg_replace('#<span><strong>0</strong> publicaciones</span>#', '<span><strong>' . (int) $counts['total'] . '</strong> publicaciones</span>', $html, 1) ?? $html;
  if (!empty($counts['updated'])) $html = preg_replace('#(<span><strong>\d+</strong> fuentes</span>)#', '$1<span>actualizado ' . $rep(el_esc(news_ago($counts['updated']))) . '</span>', $html, 1) ?? $html;
  /* temas de tendencia */
  $hot = $s->trendTags($C['news'] ?? [], 18);
  if ($hot && !str_contains($html, 'nw-trends')) {
    $chips = '';
    foreach ($hot as $t) $chips .= '<a class="nw-chip nw-chip--trend' . ($t['hot'] ? ' is-hot' : '') . '" href="noticias.html?tag=' . rawurlencode($t['key']) . '" data-news-tag="' . el_esc($t['key']) . '">' . ($t['hot'] ? '<span aria-hidden="true">🔥</span>' : '<span aria-hidden="true">#</span>') . el_esc($t['label']) . '<small>' . $t['count'] . '</small></a>';
    $label = ($P['trendsLabel'] ?? '') ?: 'Tendencias';
    $trends = '<div class="nw-trends"><span class="nw-trends__label">' . el_esc($label) . '</span>' . news_rail($chips, ['label' => $label, 'cls' => 'nw-rail--trends', 'track' => 'nw-chips']) . '</div>';
    $html = preg_replace('#(\s*)<div class="nw-filters">#', '$1' . $rep($trends) . '$1<div class="nw-filters">', $html, 1) ?? $html;
  }
  return $html;
}

/* ---------- vista previa del borrador (se genera en el navegador con el renderer del CMS) ---------- */
function el_preview_shell(Store $s, string $page): void {
  $d = $s->getDraft();
  $comments = [];
  [, $inner] = el_split_lang($page);
  if (preg_match('#^insights/([\w-]+)\.html$#', $inner, $am)) $comments[$am[1]] = $s->approvedComments($am[1]);
  $safe = fn($json) => str_replace(['</', '<!--'], ['<\/', '<\!--'], $json);
  $query = $_GET; unset($query['preview']);
  $cfg = ['page' => $page, 'siteUrl' => el_origin(), 'query' => (object) $query, 'comments' => (object) $comments];
  $html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vista previa del borrador</title></head><body style="background:#050d18;color:#eaf3f8;font:15px system-ui,sans-serif"><p style="padding:24px" id="el-wait">Generando la vista previa…</p>'
    . '<script type="application/json" id="el-draft">' . $safe($d['content']) . '</script>'
    . '<script type="application/json" id="el-cfg">' . $safe(el_json($cfg)) . '</script>'
    . <<<'JS'
<script type="module">
import { renderRoute } from '/admin/render.js';
const C = JSON.parse(document.getElementById('el-draft').textContent);
const cfg = JSON.parse(document.getElementById('el-cfg').textContent);
const opts = { siteUrl: cfg.siteUrl, query: cfg.query, comments: cfg.comments, preview: true };
let html = renderRoute(cfg.page, C, opts);
if (!html) html = renderRoute(cfg.page.startsWith('en/') ? 'en/404.html' : '404.html', C, opts) || '<p>Página no encontrada</p>';
html = html.replace('<body', '<body data-cms-draft').replace('</body>', '<div style="position:fixed;left:16px;bottom:16px;z-index:999;background:#00e5e3;color:#050d18;font:600 13px Inter,sans-serif;padding:10px 16px;border-radius:999px">Vista previa del borrador</div></body>');
document.open(); document.write(html); document.close();
</script></body></html>
JS;
  el_send_html($html, 200, ['Cache-Control' => 'no-store', 'X-Robots-Tag' => 'noindex']);
}

/* ---------- servir una página ---------- */
function el_serve_page(Store $s, string $path): void {
  $m = el_method();
  if ($m !== 'GET' && $m !== 'HEAD') el_send_text('Método no permitido', 'text/plain; charset=utf-8', 405);
  $C = $s->publishedArray();
  el_find_redirect($C, $path, el_request_origin() . ($_SERVER['REQUEST_URI'] ?? '/'));
  $page = el_normalize_path($path);
  if (($_GET['preview'] ?? '') === 'draft' && $s->session(el_cookie(EL_COOKIE))) el_preview_shell($s, $page);
  [$lang, $inner] = el_split_lang($page);
  $page = $lang === 'en' ? 'en/' . $inner : $inner; /* «/en/» → en/index.html */
  $status = 200;
  $file = null;
  $blocked = ($lang === 'en' && !el_i18n_on($C)) || ($inner === 'noticias.html' && !el_news_on($C)) || ($inner === 'cotizador.html' && !el_quote_on($C)) || $inner === '404.html';
  if (!$blocked && $inner === 'contacto.html' && ($_GET['enviado'] ?? '') === '1') $file = el_page_file('x-sent/' . $page);
  if (!$blocked && !$file) $file = el_page_file($page);
  if (!$file) {
    $status = 404;
    $file = el_page_file($lang === 'en' && el_i18n_on($C) ? 'en/404.html' : '404.html');
    if (!$file) el_send_text('Página no encontrada', 'text/plain; charset=utf-8', 404);
  }
  $html = (string) file_get_contents($file);
  if ($status === 200 && preg_match('#^insights/([\w-]+)\.html$#', $inner, $am)) $html = el_inject_comments($html, $s->approvedComments($am[1]), $C, $lang);
  if ($status === 200 && $inner === 'noticias.html' && $lang === 'es') $html = el_inject_news($s, $html, $C);
  if ($m === 'HEAD') { http_response_code($status); el_headers(['Content-Type' => 'text/html; charset=utf-8'] + EL_SECURITY); throw new HttpDone(); }
  el_send_html($html, $status);
}

/* ---------- sitemap y robots ---------- */
function el_sitemap(Store $s): void {
  $b = el_build_current();
  $f = $b ? el_data_dir() . '/site/builds/' . $b['id'] . '/sitemap.xml' : null;
  if ($f && is_file($f)) {
    $xml = (string) file_get_contents($f);
    /* la URL del sitio puede cambiar (dominio propio): se ajusta al servir */
    if (!empty($b['siteUrl']) && $b['siteUrl'] !== el_origin()) $xml = str_replace($b['siteUrl'], el_origin(), $xml);
    el_send_text($xml, 'application/xml; charset=utf-8', 200, ['Cache-Control' => 'public, max-age=3600']);
  }
  el_send_text("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n  <url><loc>" . el_esc(el_origin()) . "/</loc></url>\n</urlset>\n", 'application/xml; charset=utf-8', 200, ['Cache-Control' => 'public, max-age=600']);
}
function el_robots(Store $s): void {
  $C = $s->publishedArray();
  $seo = $C['settings']['seo'] ?? [];
  $extra = array_values(array_filter(array_map('trim', explode("\n", (string) ($seo['robotsExtra'] ?? ''))), fn($l) => preg_match('#^(dis)?allow:\s*/\S*$#i', $l)));
  $body = (($seo['indexing'] ?? true) === false) ? "User-agent: *\nDisallow: /\n" : "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n" . implode("\n", $extra) . ($extra ? "\n" : '') . "\nSitemap: " . el_origin() . "/sitemap.xml\n";
  el_send_text($body, 'text/plain; charset=utf-8', 200, ['Cache-Control' => 'public, max-age=3600']);
}

/* ---------- medios ---------- */
function el_serve_media(Store $s, string $id): void {
  if (!preg_match('/^[\w.-]+$/', $id)) el_send_text('No encontrado', 'text/plain', 404);
  $m = $s->getMedia($id);
  if (!$m) el_send_text('No encontrado', 'text/plain', 404);
  el_send_file($m['file'], $m['type'], ['Cache-Control' => 'public, max-age=31536000, immutable', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox", 'Content-Disposition' => 'inline; filename="' . preg_replace('/[^\w.-]/', '_', (string) $m['name']) . '"']);
}
/* Archivo con soporte de Range (video en Safari/iOS) y caché del navegador */
function el_send_file(string $file, string $type, array $headers): void {
  $size = filesize($file);
  $etag = '"' . dechex($size) . '-' . dechex((int) filemtime($file)) . '"';
  if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) { http_response_code(304); header('ETag: ' . $etag); throw new HttpDone(); }
  $start = 0; $end = $size - 1; $status = 200;
  if (!empty($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $r)) {
    if ($r[1] === '' && $r[2] !== '') { $start = max(0, $size - (int) $r[2]); }
    else { $start = (int) $r[1]; if ($r[2] !== '') $end = (int) $r[2]; }
    if ($start >= $size || $start > $end) { http_response_code(416); header("Content-Range: bytes */$size"); throw new HttpDone(); }
    $end = min($end, $size - 1);
    $status = 206;
  }
  http_response_code($status);
  el_headers(['Content-Type' => $type, 'Accept-Ranges' => 'bytes', 'Content-Length' => (string) ($end - $start + 1), 'ETag' => $etag] + $headers);
  if ($status === 206) header("Content-Range: bytes $start-$end/$size");
  if (el_method() === 'HEAD') throw new HttpDone();
  while (ob_get_level()) ob_end_clean();
  $fp = fopen($file, 'rb');
  fseek($fp, $start);
  $left = $end - $start + 1;
  while ($left > 0 && !feof($fp)) { $chunk = fread($fp, (int) min(262144, $left)); if ($chunk === false) break; echo $chunk; $left -= strlen($chunk); flush(); }
  fclose($fp);
  throw new HttpDone();
}

/* Imágenes del radar servidas desde el propio dominio (caché local de 7 días) */
function el_news_image(Store $s, string $id): void {
  $cache = el_path('cache/newsimg/' . $id);
  if (is_file($cache . '.type') && is_file($cache) && time() - filemtime($cache) < 7 * 86400) el_send_file($cache, trim((string) file_get_contents($cache . '.type')), ['Cache-Control' => 'public, max-age=604800', 'X-Content-Type-Options' => 'nosniff']);
  $it = $s->newsById($id);
  if (!$it || !preg_match('#^https://#', (string) $it['image'])) el_send_text('', 'text/plain', 404);
  $ch = curl_init($it['image']);
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 4, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_HTTPHEADER => ['User-Agent: Mozilla/5.0 (compatible; ElementeRadar/1.0)', 'Accept: image/avif,image/webp,image/*'], CURLOPT_MAXFILESIZE => 5 * 1024 * 1024]);
  $body = curl_exec($ch);
  $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  $type = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
  curl_close($ch);
  if (!$body || $code < 200 || $code >= 300 || !preg_match('#^image/#', $type) || str_contains($type, 'svg') || strlen($body) > 5 * 1024 * 1024) el_send_text('', 'text/plain', 404, ['Cache-Control' => 'public, max-age=3600']);
  $type = trim(explode(';', $type)[0]);
  file_put_contents($cache, $body);
  file_put_contents($cache . '.type', $type);
  el_send_file($cache, $type, ['Cache-Control' => 'public, max-age=604800', 'X-Content-Type-Options' => 'nosniff']);
}
