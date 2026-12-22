<?php
/* Elemente — punto de entrada PHP (Hostinger u otro hosting Apache/LiteSpeed con PHP 8.1+).
   Equivale al Worker de Cloudflare (worker/index.js): API del CMS, medios, radar, sitemap y páginas. */

if (PHP_VERSION_ID < 80100) {
  http_response_code(500);
  header('Content-Type: text/plain; charset=utf-8');
  exit('Este sitio necesita PHP 8.1 o superior. En Hostinger: hPanel → Avanzado → Configuración de PHP → elige PHP 8.2 o 8.3.');
}
if (!extension_loaded('pdo_sqlite')) {
  http_response_code(500);
  header('Content-Type: text/plain; charset=utf-8');
  exit('Falta la extensión pdo_sqlite de PHP. En Hostinger: hPanel → Avanzado → Configuración de PHP → Extensiones → activa pdo_sqlite.');
}

require __DIR__ . '/lib/config.php';
require __DIR__ . '/lib/crypto.php';
require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/mail.php';
require __DIR__ . '/lib/quote.php';
require __DIR__ . '/lib/quote_mail.php';
require __DIR__ . '/lib/mailing.php';
require __DIR__ . '/lib/news.php';
require __DIR__ . '/lib/news_view.php';
require __DIR__ . '/lib/ai.php';
require __DIR__ . '/lib/traffic.php';
require __DIR__ . '/lib/spam.php';
require __DIR__ . '/lib/google.php';
require __DIR__ . '/lib/store.php';
require __DIR__ . '/api.php';
require __DIR__ . '/pages.php';
require __DIR__ . '/admin.php';

function el_handle(): void {
  $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
  $p = rawurldecode((string) parse_url($uri, PHP_URL_PATH));
  if ($p === '' || $p[0] !== '/') $p = '/' . $p;
  $s = null;
  try {
    $s = new Store();
    if (str_starts_with($p, '/api/')) el_api($s, $p);
    if (str_starts_with($p, '/media/')) el_serve_media($s, substr($p, 7));
    if (preg_match('#^/noticias/ir/([a-f0-9]+)$#', $p, $nw)) {
      if (el_method() === 'POST') { $id = $nw[1]; el_after_response(fn() => $s->clickNews($id)); el_no_content(); }
      $target = $s->clickNews($nw[1]);
      if ($target) el_redirect($target, 302, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer-when-downgrade']);
      el_redirect('/noticias.html', 302);
    }
    if (preg_match('#^/noticias/img/([a-f0-9]+)$#', $p, $nw)) el_news_image($s, $nw[1]);
    if ($p === '/sitemap.xml') el_sitemap($s);
    if ($p === '/robots.txt') el_robots($s);
    if ($p === '/admin') el_redirect('/admin/', 301);
    if (preg_match('#^/(assets|admin)/#', $p)) el_send_text('No encontrado', 'text/plain; charset=utf-8', 404);
    el_serve_page($s, $p);
  } catch (HttpDone $done) {
    /* respuesta enviada */
  } catch (Throwable $e) {
    error_log('Elemente: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (headers_sent()) return;
    if (str_starts_with($p, '/api/')) {
      try { el_fail('Error interno. Inténtalo de nuevo.', 500); } catch (HttpDone $d) { }
      return;
    }
    /* Respaldo: la versión estática incluida en el repositorio */
    $page = function_exists('el_normalize_path') ? el_normalize_path($p) : 'index.html';
    $f = EL_ROOT . '/public/' . $page;
    http_response_code(is_file($f) ? 200 : 503);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    readfile(is_file($f) ? $f : EL_ROOT . '/public/404.html');
  }
  /* Pseudo-cron: si el cron de Hostinger no está configurado, las visitas ejecutan las tareas pendientes */
  if ($s && !str_starts_with($p, '/api/admin/')) {
    try {
      $next = (int) ($s->getKV('cron:next') ?: 0);
      if ($next && $next <= el_now()) el_after_response(fn() => el_run_cron($s));
      elseif ((int) ($s->getKV('mail:nextTick') ?: 0) <= el_now() && $s->mailSending()) {
        $s->setKV('mail:nextTick', el_now() + 60000);
        el_after_response(fn() => el_mail_cron($s, 20));
      }
    } catch (Throwable $e) { }
  }
}
