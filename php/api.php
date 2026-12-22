<?php
/* Elemente — API (equivalente PHP de publicApi/authApi/adminApi de worker/index.js).
   Además: publicación estática (/api/admin/build/*), migración desde Cloudflare y ajustes del servidor. */

const MEDIA_TYPES = ['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/avif', 'application/pdf', 'video/mp4'];
const MAX_UPLOAD = 12 * 1024 * 1024;
const PERM_BY_KEY = ['theme' => 'design', 'settings' => 'settings', 'icons' => 'design', 'news' => 'news', 'quote' => 'quotes'];

function el_news_filters(array $sp): array {
  $g = fn($k) => is_string($sp[$k] ?? null) ? $sp[$k] : '';
  return ['q' => $g('q'), 'cat' => $g('cat'), 'lang' => $g('lang'), 'type' => $g('type'), 'level' => $g('level'), 'free' => $g('free') === '1', 'sort' => $g('sort'), 'page' => $g('page') ?: 1, 'size' => $g('size') ?: 24, 'status' => $g('status'), 'source' => $g('source'), 'net' => $g('net'), 'tag' => mb_substr(preg_replace('/[^\w-]/', '', $g('tag')), 0, 40)];
}
function el_news_on(array $C): bool { return isset($C['news']) && is_array($C['news']) && ($C['news']['enabled'] ?? true) !== false; }
function el_quote_on(array $C): bool { return isset($C['quote']) && is_array($C['quote']) && ($C['quote']['enabled'] ?? true) !== false && !empty($C['quote']['steps']); }

function el_api(Store $s, string $p): void {
  $m = el_method();
  if ($m !== 'GET' && $m !== 'HEAD') {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin && $origin !== el_request_origin()) el_fail('Origen no permitido.', 403);
  }
  el_public_api($s, $p, $m);
  el_auth_api($s, $p, $m);
  if (str_starts_with($p, '/api/admin/')) {
    if ($m !== 'GET' && ($_SERVER['HTTP_X_CMS'] ?? '') !== '1') el_fail('Solicitud no válida.', 403);
    $session = $s->session(el_cookie(EL_COOKIE));
    if (!$session) el_fail('Tu sesión ha caducado. Inicia sesión de nuevo.', 401);
    if ($p === '/api/admin/me') el_send_json(['ok' => true, 'user' => $session['user'], 'perms' => $session['perms']]);
    el_admin_api($s, substr($p, strlen('/api/admin')), $m, $session);
  }
  el_fail('Ruta no encontrada.', 404);
}

/* ---------- API pública ---------- */
function el_public_api(Store $s, string $p, string $m): void {
  $wantsJson = el_wants_json();
  if ($p === '/api/comments' && $m === 'POST') {
    $b = el_body();
    $back = '/insights/' . rawurlencode((string) ($b['slug'] ?? '')) . '.html?comentario=enviado#comentarios';
    if (!empty($b['website'])) { $s->recordSpam(['form' => 'comments', 'action' => 'block', 'reasons' => ['trampa'], 'ip' => el_ip(), 'email' => (string) ($b['email'] ?? ''), 'sample' => mb_substr(($b['name'] ?? '') . ': ' . ($b['body'] ?? ''), 0, 300)]); if ($wantsJson) el_send_json(['ok' => true, 'pending' => true]); el_redirect($back, 303); }
    $C = $s->publishedArray();
    $CS = $C['settings']['comments'] ?? [];
    $article = null;
    foreach ($C['articles'] ?? [] as $a) if (($a['slug'] ?? null) === ($b['slug'] ?? '')) { $article = $a; break; }
    if (empty($CS['enabled']) || !$article || ($article['comments'] ?? true) === false) el_fail('Los comentarios no están disponibles en este artículo.', 403);
    $sh = el_shield($s, $C, 'comments', $b, ['name' => (string) ($b['name'] ?? ''), 'email' => (string) ($b['email'] ?? ''), 'text' => (string) ($b['body'] ?? '')]);
    if ($sh['action'] === 'block') { if ($wantsJson) el_send_json(['ok' => true, 'pending' => true]); el_redirect($back, 303); }
    $r = $s->addComment($b, el_ip(), ($CS['moderation'] ?? true) !== false, $sh['action']);
    if (!empty($r['error'])) { if ($wantsJson) el_fail($r['error'], 429); el_send_html('<p>' . el_esc($r['error']) . '</p>', 429); }
    $s->markSeen($sh['key']);
    if ($sh['action'] === 'spam') { if ($wantsJson) el_send_json(['ok' => true, 'pending' => true]); el_redirect($back, 303); }
    if (!empty($r['pending'])) {
      $to = (string) ($C['settings']['email'] ?? ''); $origin = el_origin();
      $title = $article['title'] ?? ''; $name = $b['name'] ?? ''; $body = $b['body'] ?? '';
      el_after_response(fn() => el_send_mail($to, "Nuevo comentario en “{$title}”", "$name escribió:\n\n$body\n\nModéralo en $origin/admin/#/comentarios"));
    }
    if ($wantsJson) el_send_json(['ok' => true, 'pending' => !empty($r['pending'])]);
    el_redirect($back, 303);
  }
  /* Vuelta de «Iniciar sesión con Google»: el estado de un solo uso identifica a quien empezó */
  if ($p === EL_GOOGLE_CALLBACK && $m === 'GET') {
    $r = el_google_oauth_callback($s, ['code' => el_qs('code'), 'state' => el_qs('state'), 'error' => el_qs('error')]);
    if (!empty($r['ok'])) $s->log($r['who'] ?: 'google', 'Google conectado (inicio de sesión)', $r['email'] ?? '');
    el_send_html(el_google_callback_page($r), 200, ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
  }
  if ($p === '/api/quote' && $m === 'POST') {
    $C = $s->publishedArray();
    if (!el_quote_on($C)) el_fail('El cotizador no está disponible en este momento.', 404);
    $b = el_body();
    $answers = is_array($b['answers'] ?? null) ? $b['answers'] : [];
    if (!empty($b['website'])) { $s->recordSpam(['form' => 'quote', 'action' => 'block', 'reasons' => ['trampa'], 'ip' => el_ip(), 'email' => (string) ($b['email'] ?? ''), 'sample' => mb_substr(($b['name'] ?? '') . ': ' . ($b['message'] ?? ''), 0, 300)]); el_send_json(['ok' => true, 'number' => '', 'emailed' => false, 'summary' => []]); }
    $name = mb_substr(trim((string) ($b['name'] ?? '')), 0, 120);
    $email = mb_substr(trim((string) ($b['email'] ?? '')), 0, 160);
    if ($name === '') el_fail('Escribe tu nombre.');
    if (!el_is_email($email)) el_fail('Escribe un correo válido.');
    if (empty($b['consent'])) el_fail('Debes aceptar la política de privacidad.');
    if (count(quote_missing_required($C['quote'], $answers))) el_fail('Faltan respuestas en el cotizador. Revisa los pasos marcados.');
    if (!$s->hit('quote:' . el_ip(), 8, 3600000)) el_fail('Has enviado varias cotizaciones seguidas. Espera un momento o escríbenos por WhatsApp.', 429);
    $sh = el_shield($s, $C, 'quote', $b, ['name' => $name, 'email' => $email, 'text' => trim(($b['company'] ?? '') . "\n" . ($b['message'] ?? ''))]);
    if ($sh['action'] === 'block') el_send_json(['ok' => true, 'number' => '', 'emailed' => false, 'summary' => []]);
    $result = quote_compute($C['quote'], $answers);
    $q = $s->addQuote(['name' => $name, 'email' => $email, 'phone' => $b['phone'] ?? '', 'company' => $b['company'] ?? '', 'message' => $b['message'] ?? '', 'answers' => $result['answers'] ?? [], 'result' => $result, 'ip' => el_ip(), 'status' => $sh['action'] === 'spam' ? 'spam' : '']);
    $s->markSeen($sh['key']);
    /* En cuarentena: no se envía ningún correo (evita usar el cotizador para enviar correos a terceros) */
    if ($sh['action'] === 'spam') el_send_json(['ok' => true, 'number' => $q['number'], 'emailed' => false, 'summary' => array_map(fn($l) => ['step' => $l['step'] ?? null, 'question' => $l['question'] ?? null, 'option' => $l['option'] ?? null], $result['lines'] ?? [])]);
    $origin = el_origin();
    $emailed = false;
    $C = mail_with_templates($C, $s->mailTemplates());
    if (($C['quote']['autoEmail'] ?? true) !== false) {
      $mail = quote_mail($C, $q, $origin);
      $r2 = el_send_mail_full(['to' => $email, 'subject' => $mail['subject'], 'html' => $mail['html'], 'text' => $mail['text'], 'replyTo' => $C['settings']['email'] ?? '']);
      $emailed = $r2['ok'];
      $s->setQuoteEmail($q['id'], ['status' => $r2['status'], 'error' => $r2['error'], 'sent' => $r2['ok']]);
    }
    $n = quote_notice($C, $q, $origin);
    $team = array_slice(array_values(array_filter(preg_split('/[,;\s]+/', (string) (($C['quote']['notify'] ?? '') ?: ($C['settings']['email'] ?? ''))), fn($e) => str_contains($e, '@'))), 0, 5);
    if ($team) el_after_response(fn() => el_send_mail_full(['to' => $team, 'subject' => $n['subject'], 'text' => $n['text'], 'html' => $n['html'] ?? '', 'replyTo' => $email]));
    if (($C['quote']['showResultPrice'] ?? true) === false) {
      el_send_json(['ok' => true, 'number' => $q['number'], 'emailed' => $emailed, 'summary' => array_map(fn($l) => ['step' => $l['step'] ?? null, 'question' => $l['question'] ?? null, 'option' => $l['option'] ?? null], $result['lines'] ?? [])]);
    }
    el_send_json(['ok' => true, 'number' => $q['number'], 'result' => $result, 'emailed' => $emailed]);
  }
  if ($p === '/api/news' && $m === 'GET') {
    $C = $s->publishedArray();
    if (!el_news_on($C)) el_fail('Noticias está desactivado.', 404);
    $res = $s->listNews(el_news_filters($_GET));
    el_send_json(['ok' => true, 'total' => $res['total'], 'page' => $res['page'], 'pages' => $res['pages'], 'html' => news_cards($C, $res['items'])], 200, ['Cache-Control' => 'public, max-age=60']);
  }
  /* Reto de la verificación invisible (un solo uso, firmado) */
  /* Mailing: baja de campañas (confirmación + «un clic» por POST) y aperturas */
  if ($p === '/api/mail/baja') {
    $C = $s->publishedArray();
    $e = mb_strtolower(mb_substr(el_qs('e'), 0, 200));
    $noindex = ['X-Robots-Tag' => 'noindex', 'Cache-Control' => 'no-store'];
    if ($e === '' || !hash_equals(mail_sign($s->mailSecret(), $e), el_qs('t'))) el_send_html(mail_unsub_page($C, 'bad'), 400, $noindex);
    if ($m === 'POST') { $s->mailUnsubscribe($e); el_send_html(mail_unsub_page($C, 'done', $e), 200, $noindex); }
    el_send_html(mail_unsub_page($C, 'ask', $e, '/api/mail/baja?' . http_build_query(['e' => $e, 't' => el_qs('t')], '', '&', PHP_QUERY_RFC3986)), 200, $noindex);
  }
  if (preg_match('#^/api/mail/o/(\d+)/([a-f0-9]{16})\.gif$#', $p, $om)) {
    if (hash_equals(mail_sign($s->mailSecret(), 'o' . $om[1], 16), $om[2])) $s->mailOpen((int) $om[1]);
    el_send_text(base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), 'image/gif', 200, ['Cache-Control' => 'no-store, private']);
  }
  if ($p === '/api/guard' && $m === 'GET') {
    $f = el_qs('f');
    if (!in_array($f, EL_SPAM_FORMS, true)) el_fail('Formulario no válido.', 400);
    $r = $s->guardIssue($f, el_spam_config($s->publishedArray())['difficulty'] ?? 14, el_ip());
    if (!empty($r['error'])) el_fail($r['error'], 429);
    el_send_json(['ok' => true] + $r, 200, ['Cache-Control' => 'no-store']);
  }
  if ($p === '/api/track' && $m === 'POST') {
    $b = el_body();
    $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
    $path = mb_substr((string) ($b['p'] ?? '/'), 0, 200);
    if (!preg_match('/bot|crawl|spider|slurp|preview|lighthouse/i', $ua) && preg_match('#^/[\w\-./]*$#', $path) && !str_starts_with($path, '/admin') && !str_starts_with($path, '/api')) {
      $clean = preg_replace('#/index\.html$#', '/', $path);
      $hit = !empty($b['s']) ? el_classify_hit((string) ($b['r'] ?? ''), (string) ($b['us'] ?? ''), (string) ($b['um'] ?? ''), $ua, (string) ($_SERVER['HTTP_CF_IPCOUNTRY'] ?? '')) + ['entry' => $clean, 'newUser' => !empty($b['u'])] : null;
      $ipv = el_ip();
      el_after_response(fn() => $s->recordView($clean, $hit, $ipv));
    }
    el_no_content();
  }
  if ($p === '/api/contact' && $m === 'POST') {
    $b = el_body();
    if (!empty($b['website'])) { $s->recordSpam(['form' => 'contact', 'action' => 'block', 'reasons' => ['trampa'], 'ip' => el_ip(), 'email' => (string) ($b['email'] ?? ''), 'sample' => mb_substr(($b['name'] ?? '') . ': ' . ($b['message'] ?? ''), 0, 300)]); if ($wantsJson) el_send_json(['ok' => true]); el_redirect('/contacto.html?enviado=1', 303); }
    $C = $s->publishedArray();
    $sh = el_shield($s, $C, 'contact', $b, ['name' => (string) ($b['name'] ?? ''), 'email' => (string) ($b['email'] ?? ''), 'text' => trim(($b['company'] ?? '') . "\n" . ($b['message'] ?? ''))]);
    if ($sh['action'] === 'block') { if ($wantsJson) el_send_json(['ok' => true]); el_redirect('/contacto.html?enviado=1', 303); }
    $r = $s->addMessage($b, el_ip(), $sh['action'] === 'spam' ? 'spam' : 'new');
    if (!empty($r['error'])) { if ($wantsJson) el_fail($r['error'], 429); el_send_html('<p>' . el_esc($r['error']) . '</p>', 429); }
    $s->markSeen($sh['key']);
    if ($sh['action'] === 'spam') { if ($wantsJson) el_send_json(['ok' => true]); el_redirect('/contacto.html?enviado=1', 303); }
    $to = (string) ($C['settings']['email'] ?? ''); $origin = el_origin();
    $text = 'Nombre: ' . ($b['name'] ?? '') . "\nEmpresa: " . (($b['company'] ?? '') ?: '-') . "\nCorreo: " . ($b['email'] ?? '') . "\nTeléfono: " . (($b['phone'] ?? '') ?: '-') . "\nServicio: " . (($b['service'] ?? '') ?: '-') . "\n\n" . ($b['message'] ?? '') . "\n\nVer en $origin/admin/#/mensajes";
    $subject = 'Nuevo mensaje de ' . ($b['name'] ?? '');
    el_after_response(fn() => el_send_mail($to, $subject, $text));
    if ($wantsJson) el_send_json(['ok' => true]);
    el_redirect('/contacto.html?enviado=1', 303);
  }
}

/* ---------- autenticación ---------- */
function el_auth_api(Store $s, string $p, string $m): void {
  if ($p === '/api/auth/login' && $m === 'POST') {
    $b = el_body();
    $r = $s->login($b['email'] ?? '', $b['password'] ?? '', !empty($b['remember']), el_ip(), (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));
    if (!empty($r['error'])) el_fail($r['error'], !empty($r['locked']) ? 429 : 401);
    el_set_session_cookie($r['token'], $r['maxAge']);
    el_send_json(['ok' => true, 'user' => $r['user']]);
  }
  if ($p === '/api/auth/logout' && $m === 'POST') {
    $s->logout(el_cookie(EL_COOKIE));
    el_set_session_cookie('', 0);
    el_send_json(['ok' => true]);
  }
  if ($p === '/api/auth/forgot' && $m === 'POST') {
    $b = el_body();
    $r = $s->createResetToken($b['email'] ?? '', el_ip());
    $mailed = null;
    if (!empty($r['token'])) $mailed = el_send_mail($r['email'], 'Restablece tu contraseña · Elemente CMS', 'Hola ' . ($r['name'] ?? '') . ":\n\nPara crear una nueva contraseña abre este enlace (válido 30 minutos):\n" . el_origin() . '/admin/#/restablecer?token=' . $r['token'] . "\n\nSi no lo solicitaste, ignora este correo.");
    $out = ['ok' => true, 'emailEnabled' => el_mail_enabled()];
    if ($mailed !== null) $out['mailed'] = $mailed;
    el_send_json($out);
  }
  if ($p === '/api/auth/reset' && $m === 'POST') {
    $b = el_body();
    $r = $s->resetWithToken($b['token'] ?? '', $b['password'] ?? '');
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }
  if ($p === '/api/auth/recover' && $m === 'POST') {
    $b = el_body();
    $r = $s->recover($b['email'] ?? '', $b['code'] ?? '', $b['password'] ?? '', (string) el_config('ADMIN_RESET_KEY', ''), el_ip());
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }
  if ($p === '/api/auth/config' && $m === 'GET') el_send_json(['emailEnabled' => el_mail_enabled()]);
}

/* ---------- panel ---------- */
function el_admin_api(Store $s, string $p, string $m, array $session): void {
  $user = $session['user'];
  $perms = $session['perms'];
  $who = $user['email'];
  $can = fn($perm) => in_array($perm, $perms, true);
  $need = function ($perm) use ($can) { if (!$can($perm)) el_fail('No tienes permiso para esta acción.', 403); };
  $mm = null;

  if ($p === '/bootstrap' && $m === 'GET') {
    $d = $s->getDraft();
    $pub = $s->publishedArray();
    el_send_json(['ok' => true, 'user' => $user, 'perms' => $perms, 'roles' => $s->getRoles(), 'permissions' => PERMISSIONS, 'draft' => el_draft_json($d), 'counts' => $s->counts(), 'emailEnabled' => el_mail_enabled(), 'resetKeyEnabled' => (bool) el_config('ADMIN_RESET_KEY'),
      'platform' => 'php', 'siteUrl' => el_origin(), 'codeVersion' => el_code_version(), 'defaultRev' => el_default_rev(), 'publishedRev' => (int) ($pub['meta']['rev'] ?? 2), 'publishedVersion' => $d['publishedVersion'], 'publishedUpdated' => $d['publishedAt'], 'build' => el_build_current()]);
  }
  if ($p === '/content/draft' && $m === 'GET') el_send_json(['ok' => true, 'draft' => el_draft_json($s->getDraft())]);
  if ($p === '/content/published' && $m === 'GET') { $r = $s->getPublished(); el_send_json(['ok' => true, 'published' => ['content' => new RawJson($r['content']), 'version' => $r['version'], 'updated' => $r['updated'], 'by' => $r['by']]]); }
  if ($p === '/content/draft' && $m === 'PUT') {
    $b = el_body_obj();
    if (!$b || !isset($b->content) || !is_object($b->content)) el_fail('Contenido no válido.');
    $current = json_decode($s->contentRec('draft')['content']);
    $keys = array_unique(array_merge(array_keys(get_object_vars($current)), array_keys(get_object_vars($b->content))));
    foreach ($keys as $key) {
      if (el_json($current->$key ?? null) !== el_json($b->content->$key ?? null)) {
        $perm = PERM_BY_KEY[$key] ?? 'content';
        if (!$can($perm)) el_fail("No tienes permiso para modificar “{$key}”.", 403);
      }
    }
    $r = $s->saveDraft(el_json($b->content), $b->baseVersion ?? null, $who);
    if (!empty($r['conflict'])) el_send_json(['ok' => false, 'conflict' => true, 'draft' => el_draft_json($r['draft']), 'error' => 'Otro usuario guardó cambios. Se cargó la versión más reciente.'], 409);
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }
  if ($p === '/content/draft-upgrade' && $m === 'POST') {
    $need('publish');
    $b = el_body_obj();
    if (!$b || !isset($b->content) || !is_object($b->content)) el_fail('Contenido no válido.');
    $rev = (int) ($b->content->meta->rev ?? 0);
    $cur = json_decode($s->contentRec('draft')['content']);
    if ($rev > el_default_rev() || $rev <= (int) ($cur->meta->rev ?? 2)) el_send_json(['ok' => true, 'skipped' => true, 'version' => $s->contentRec('draft')['version']]);
    $r = $s->upgradeDraft(el_json($b->content));
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }
  if ($p === '/publish' && $m === 'POST') { $need('publish'); $b = el_body(); el_send_json($s->publish($who, $b['note'] ?? '')); }
  /* Migración de contenido hecha por el CMS (upgradeContent) sobre el sitio publicado */
  if ($p === '/content/published-upgrade' && $m === 'POST') {
    $need('publish');
    $b = el_body_obj();
    if (!$b || !isset($b->content) || !is_object($b->content)) el_fail('Contenido no válido.');
    $rev = (int) ($b->content->meta->rev ?? 0);
    $cur = $s->publishedArray();
    if ($rev > el_default_rev() || $rev <= (int) ($cur['meta']['rev'] ?? 2)) el_send_json(['ok' => true, 'skipped' => true]);
    $r = $s->replacePublished(el_json($b->content), $who, 'Copia automática antes de actualizar el contenido a la versión ' . $rev);
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }
  if ($p === '/discard' && $m === 'POST') { $need('content'); el_send_json($s->discardDraft($who)); }
  if ($p === '/revisions' && $m === 'GET') { $need('backups'); el_send_json(['ok' => true, 'items' => $s->listRevisions()]); }
  if (preg_match('#^/revisions/(\d+)$#', $p, $mm) && $m === 'GET') {
    $need('backups');
    $r = $s->getRevision($mm[1]);
    el_send_json(['ok' => true, 'item' => $r ? ['id' => $r['id'], 'created' => $r['created'], 'author' => $r['author'], 'note' => $r['note'], 'version' => $r['version'], 'content' => new RawJson($r['content'])] : null]);
  }
  if (preg_match('#^/revisions/(\d+)/restore$#', $p, $mm) && $m === 'POST') { $need('backups'); $r = $s->restoreRevision($mm[1], $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
  if ($p === '/import' && $m === 'POST') {
    $need('backups');
    $b = el_body_obj();
    if (!$b || !isset($b->content) || !is_object($b->content)) el_fail('El archivo no es un contenido válido de Elemente.');
    $r = $s->replaceDraft(el_json($b->content), $who, 'importar copia');
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }
  if ($p === '/reset-defaults' && $m === 'POST') { $need('backups'); el_send_json($s->resetDraftToDefaults($who)); }

  /* IA (opcional: Workers AI por API REST de Cloudflare) */
  if ($p === '/i18n/translate' && $m === 'POST') { $need('content'); el_send_json(el_ai_translate(el_body())); }
  if ($p === '/seo/suggest' && $m === 'POST') { $need('content'); el_send_json(el_ai_seo_suggest(el_body())); }

  /* medios */
  if ($p === '/media' && $m === 'GET') el_send_json(['ok' => true, 'items' => $s->listMedia()]);
  if ($p === '/media' && $m === 'POST') {
    $need('media');
    $f = $_FILES['file'] ?? null;
    if (!$f || !is_array($f) || ($f['error'] ?? 1) === UPLOAD_ERR_NO_FILE) el_fail('No se recibió ningún archivo.');
    if (in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) el_fail('El archivo supera el límite de subida del servidor (upload_max_filesize). Optimízalo o súbelo en hPanel → PHP.');
    if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) el_fail('No se pudo recibir el archivo.');
    $type = (string) $f['type'];
    if (!in_array($type, MEDIA_TYPES, true)) el_fail('Formato no admitido. Usa WebP, PNG, JPG, GIF, SVG, AVIF, PDF o MP4.');
    if ($f['size'] > MAX_UPLOAD) el_fail('El archivo supera 12 MB. Optimízalo antes de subirlo.');
    $data = (string) file_get_contents($f['tmp_name']);
    if ($type === 'image/svg+xml') {
      $vb = preg_match('/viewBox\s*=\s*["\']([\d\s.,-]+)["\']/i', $data, $vm) ? $vm[1] : '0 0 24 24';
      $data = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' . $vb . '">' . el_sanitize_svg($data) . '</svg>';
    }
    $r = $s->putMedia(['name' => $f['name'], 'type' => $type, 'width' => $_POST['width'] ?? 0, 'height' => $_POST['height'] ?? 0, 'alt' => $_POST['alt'] ?? ''], $data, $who);
    if (!empty($r['error'])) el_fail($r['error'], 500);
    el_send_json($r);
  }
  if (preg_match('#^/media/([\w.-]+)$#', $p, $mm)) {
    $need('media');
    if ($m === 'PATCH') el_send_json($s->updateMedia($mm[1], el_body()));
    if ($m === 'DELETE') el_send_json($s->deleteMedia($mm[1], $who));
  }

  /* comentarios */
  if ($p === '/comments' && $m === 'GET') { $need('comments'); el_send_json(['ok' => true, 'items' => $s->listComments(el_qs('status') ?: null)]); }
  if (preg_match('#^/comments/(\w+)$#', $p, $mm)) {
    $need('comments');
    if ($m === 'PATCH') { $r = $s->setCommentStatus($mm[1], el_body()['status'] ?? '', $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($m === 'DELETE') el_send_json($s->deleteComment($mm[1], $who));
  }
  if (preg_match('#^/comments/(\w+)/reply$#', $p, $mm) && $m === 'POST') {
    $need('comments');
    $b = el_body();
    $C = $s->publishedArray();
    $r = $s->replyComment($mm[1], $b['body'] ?? '', ($b['author'] ?? '') ?: ($C['settings']['siteName'] ?? 'Elemente'), $who);
    if (!empty($r['error'])) el_fail($r['error']);
    el_send_json($r);
  }

  /* mensajes */
  if ($p === '/messages' && $m === 'GET') { $need('messages'); el_send_json(['ok' => true, 'items' => $s->listMessages()]); }
  if (preg_match('#^/messages/(\w+)$#', $p, $mm)) {
    $need('messages');
    if ($m === 'PATCH') { $r = $s->setMessageStatus($mm[1], el_body()['status'] ?? ''); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($m === 'DELETE') el_send_json($s->deleteMessage($mm[1], $who));
  }

  /* cotizaciones */
  if (str_starts_with($p, '/quotes')) {
    $need('quotes');
    $C = mail_with_templates($s->publishedArray(), $s->mailTemplates());
    $origin = el_origin();
    if ($p === '/quotes' && $m === 'GET') {
      el_send_json(['ok' => true] + $s->listQuotes(['status' => el_qs('status'), 'q' => el_qs('q'), 'page' => el_qs('page', '1'), 'size' => el_qs('size', '30')]) + ['stats' => $s->quoteStats(), 'emailEnabled' => el_mail_enabled(), 'customFrom' => (bool) el_config('MAIL_FROM')]);
    }
    if ($p === '/quotes/export.csv' && $m === 'GET') {
      $all = $s->listQuotes(['size' => 100, 'page' => 1, 'status' => el_qs('status')]);
      $cell = fn($v) => '"' . str_replace('"', '""', (string) ($v ?? '')) . '"';
      $rows = [implode(',', array_map($cell, ['Número', 'Fecha', 'Nombre', 'Correo', 'Teléfono', 'Empresa', 'Estado', 'Estimación', 'Precio final', 'Mensual', 'Mensaje']))];
      foreach ($all['items'] as $q) $rows[] = implode(',', array_map($cell, [$q['number'], gmdate('Y-m-d', intdiv((int) $q['created'], 1000)), $q['name'], $q['email'], $q['phone'], $q['company'], $q['status'], quote_price_text($C['quote'] ?? [], $q['result']), $q['final_total'] ?? '', ($q['result']['monthly'] ?? '') ?: '', $q['message']]));
      el_send_text("\u{FEFF}" . implode("\n", $rows), 'text/csv; charset=utf-8', 200, ['Content-Disposition' => 'attachment; filename="cotizaciones.csv"', 'Cache-Control' => 'no-store']);
    }
    if (preg_match('#^/quotes/(\d+)/email$#', $p, $mm) && $m === 'GET') {
      $q = $s->getQuote($mm[1]);
      if (!$q) el_fail('No encontrada', 404);
      el_send_html(quote_mail($C, $q, $origin, el_qs('final') === '1')['html'], 200, ['Cache-Control' => 'no-store']);
    }
    if (preg_match('#^/quotes/(\d+)/send$#', $p, $mm) && $m === 'POST') {
      $b = el_body();
      if (array_key_exists('finalTotal', $b) || array_key_exists('adminNote', $b)) {
        $patch = [];
        if (array_key_exists('finalTotal', $b)) $patch['finalTotal'] = $b['finalTotal'];
        if (array_key_exists('adminNote', $b)) $patch['adminNote'] = $b['adminNote'];
        $u = $s->updateQuote($mm[1], $patch, $who);
        if (!empty($u['error'])) el_fail($u['error']);
      }
      $q = $s->getQuote($mm[1]);
      if (!$q) el_fail('No encontrada', 404);
      $mail = quote_mail($C, $q, $origin, true);
      $r2 = el_send_mail_full(['to' => $q['email'], 'subject' => $mail['subject'], 'html' => $mail['html'], 'text' => $mail['text'], 'replyTo' => $C['settings']['email'] ?? '']);
      $s->setQuoteEmail($q['id'], ['status' => $r2['status'], 'error' => $r2['error'], 'sent' => $r2['ok'], 'final' => true]);
      el_send_json(['ok' => true, 'sent' => $r2['ok'], 'status' => $r2['status'], 'error' => $r2['error'], 'item' => $s->getQuote($q['id']), 'mailto' => 'mailto:' . rawurlencode($q['email']) . '?subject=' . rawurlencode($mail['subject']) . '&body=' . rawurlencode(mb_substr($mail['text'], 0, 1800))]);
    }
    if (preg_match('#^/quotes/(\d+)$#', $p, $mm)) {
      if ($m === 'GET') { $q = $s->getQuote($mm[1]); if (!$q) el_fail('No encontrada', 404); el_send_json(['ok' => true, 'item' => $q]); }
      if ($m === 'PATCH') { $r = $s->updateQuote($mm[1], el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
      if ($m === 'DELETE') el_send_json($s->deleteQuote($mm[1], $who));
    }
    el_fail('Ruta no encontrada.', 404);
  }

  /* radar de noticias */
  if (str_starts_with($p, '/news')) {
    $need('news');
    $C = $s->publishedArray();
    if ($p === '/news' && $m === 'GET') el_send_json(['ok' => true] + $s->listNews(el_news_filters($_GET), true) + ['counts' => $s->newsCounts()]);
    if ($p === '/news' && $m === 'POST') { $r = el_add_manual($s, $C, el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($p === '/news/bulk' && $m === 'POST') {
      $b = el_body();
      $lines = array_slice(array_values(array_filter(array_map('trim', preg_split('/\r?\n/', (string) ($b['lines'] ?? ''))), fn($l) => preg_match('#^https?://#i', $l))), 0, 25);
      if (!$lines) el_fail('Pega al menos un enlace (uno por línea).');
      $results = [];
      foreach ($lines as $line) {
        $parts = explode('|', $line);
        $u = trim(array_shift($parts));
        try { $res = el_add_manual($s, $C, array_merge($b, ['url' => $u, 'title' => trim(implode('|', $parts))]), $who); } catch (Throwable $e) { $res = ['error' => $e->getMessage()]; }
        $results[] = ['url' => $u, 'ok' => !empty($res['ok']), 'error' => $res['error'] ?? '', 'title' => isset($res['item']) ? $res['item']['title'] : ''];
      }
      el_send_json(['ok' => true, 'results' => $results, 'added' => count(array_filter($results, fn($x) => $x['ok']))]);
    }
    if ($p === '/news/active' && $m === 'POST') el_send_json($s->setNewsEnabled(!empty(el_body()['enabled']), $who));
    if (in_array($p, ['/news/refresh', '/news/check', '/news/digest/send'], true) && $m === 'POST' && !$s->newsEnabled()) el_fail('Noticias está desactivado. Actívalo con el interruptor para leer fuentes o enviar el correo.', 409);
    @set_time_limit(120);
    if ($p === '/news/refresh' && $m === 'POST') { $b = el_body(); el_send_json(['ok' => true] + $s->newsTask('ingest', ['limit' => 10, 'onlyId' => $b['source'] ?? null])); }
    if ($p === '/news/check' && $m === 'POST') el_send_json(['ok' => true] + $s->newsTask('check', ['limit' => 15]));
    if ($p === '/news/sources' && $m === 'GET') el_send_json(['ok' => true, 'items' => $s->newsSourceStates(), 'schedule' => $s->newsSchedule()]);
    if ($p === '/news/digest/preview' && $m === 'GET') {
      $items = $s->topNews(el_now() - 26 * 3600000, (int) (($C['news']['digest']['count'] ?? 12) ?: 12));
      $d = news_digest_html($C, count($items) >= 5 ? $items : $s->topNews(el_now() - 72 * 3600000, 12), el_origin(), $s->trendTags($C['news'] ?? [], 8));
      el_send_html($d['html'], 200, ['Cache-Control' => 'no-store']);
    }
    if ($p === '/news/digest/send' && $m === 'POST') el_send_json(['ok' => true] + $s->newsTask('digest', ['force' => true, 'origin' => el_origin()]) + ['emailEnabled' => el_mail_enabled()]);
    if ($p === '/news/digests' && $m === 'GET') el_send_json(['ok' => true, 'items' => $s->listDigests(), 'emailEnabled' => el_mail_enabled()]);
    if (preg_match('#^/news/digests/(\d+)$#', $p, $mm) && $m === 'GET') { $d = $s->getDigest($mm[1]); if (!$d) el_fail('No encontrado', 404); el_send_html($d['html']); }
    if (preg_match('#^/news/([a-f0-9]+)$#', $p, $mm)) {
      if ($m === 'PATCH') { $r = $s->updateNews($mm[1], el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
      if ($m === 'DELETE') el_send_json($s->deleteNews($mm[1], $who));
    }
    el_fail('Ruta no encontrada.', 404);
  }
  /* Mailing: plantillas de correo, contactos y campañas */
  if (str_starts_with($p, '/mailing')) {
    $need('mailing');
    $C = $s->publishedArray();
    $origin = el_origin();
    $isMail = fn($v) => el_is_email((string) $v);
    if ($p === '/mailing/templates' && $m === 'GET') el_send_json(['ok' => true, 'templates' => (object) $s->mailTemplates(), 'emailEnabled' => el_mail_enabled()]);
    if ($p === '/mailing/templates' && $m === 'PUT') { $r = $s->setMailTemplates(el_body()['templates'] ?? [], $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($p === '/mailing/templates/render' && $m === 'POST') {
      $b = el_body();
      if (!in_array($b['key'] ?? '', MAIL_TEMPLATE_KEYS, true)) el_fail('Plantilla no válida.');
      try { $d = mail_clean_design($b['design'] ?? []); } catch (Throwable $e) { el_fail($e->getMessage()); }
      $CM = mail_with_templates($C, [$b['key'] => $d]);
      $last = $s->listQuotes(['size' => 1, 'page' => 1, 'status' => ''])['items'][0] ?? null;
      $q = $last ? $s->getQuote($last['id']) : mail_sample_quote($C);
      if ($b['key'] === 'quoteFinal' && (($q['final_total'] ?? null) === null || $q['final_total'] === '')) $q['final_total'] = $q['result']['oneTime'] ?? 0;
      $mail = $b['key'] === 'quoteTeam' ? quote_notice($CM, $q, $origin) : quote_mail($CM, $q, $origin, $b['key'] === 'quoteFinal');
      if (empty($b['to'])) el_send_json(['ok' => true, 'subject' => $mail['subject'], 'html' => $mail['html'] ?? '', 'sample' => !$last]);
      if (!$isMail($b['to'])) el_fail('Correo de prueba no válido.');
      if (!$s->hit('mailtest:' . $who, 30, 3600000)) el_fail('Demasiadas pruebas. Espera un momento.', 429);
      $r2 = el_send_mail_full(['to' => (string) $b['to'], 'subject' => '[Prueba] ' . $mail['subject'], 'html' => $mail['html'] ?? '', 'text' => $mail['text'] ?? mail_to_text($mail['html'] ?? '')]);
      $r2['ok'] ? el_send_json(['ok' => true, 'sent' => true]) : el_fail($r2['error'] ?: 'No se pudo enviar.');
    }
    if ($p === '/mailing/contacts' && $m === 'GET') el_send_json(['ok' => true] + $s->mailContacts(['q' => el_qs('q'), 'status' => el_qs('status'), 'source' => el_qs('source'), 'tag' => el_qs('tag'), 'page' => el_qs('page', '1'), 'all' => el_qs('all') === '1']));
    if ($p === '/mailing/contacts' && $m === 'POST') { $r = $s->mailContactSave(el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($p === '/mailing/contacts/import' && $m === 'POST') { $b = el_body(); el_send_json($s->mailImport($b['rows'] ?? [], $b['tags'] ?? '', $who)); }
    if ($p === '/mailing/contacts/delete' && $m === 'POST') el_send_json($s->mailContactDelete((string) (el_body()['email'] ?? ''), $who));
    if ($p === '/mailing/audience' && $m === 'POST') el_send_json(['ok' => true] + $s->mailAudience(el_body()['segment'] ?? []));
    if ($p === '/mailing/campaigns' && $m === 'GET') el_send_json(['ok' => true, 'items' => $s->mailCampaigns(), 'emailEnabled' => el_mail_enabled()]);
    if ($p === '/mailing/campaigns' && $m === 'POST') { $r = $s->mailCampaignSave(null, el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($p === '/mailing/tick' && $m === 'POST') el_send_json($s->mailTick($C, $origin));
    if (preg_match('#^/mailing/campaigns/(\d+)(/\w+)?$#', $p, $cm)) {
      $id = (int) $cm[1];
      $act = $cm[2] ?? '';
      $done = function ($r) { if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); };
      if ($act === '' && $m === 'GET') { $c = $s->mailCampaign($id); $c ? el_send_json(['ok' => true, 'item' => $c]) : el_fail('No encontrada', 404); }
      if ($act === '' && $m === 'PUT') $done($s->mailCampaignSave($id, el_body(), $who));
      if ($act === '' && $m === 'DELETE') el_send_json($s->mailCampaignDelete($id, $who));
      if ($act === '/duplicate' && $m === 'POST') $done($s->mailCampaignDuplicate($id, $who));
      if ($act === '/send' && $m === 'POST') {
        if (!el_mail_enabled()) el_fail('El envío de correos no está configurado (CMS → Servidor).');
        $done($s->mailCampaignStart($id, el_body()['segment'] ?? null, $origin, $who));
      }
      if ($act === '/pause' && $m === 'POST') $done($s->mailCampaignPause($id, true, $who));
      if ($act === '/resume' && $m === 'POST') $done($s->mailCampaignPause($id, false, $who));
      if ($act === '/recipients' && $m === 'GET') el_send_json(['ok' => true, 'items' => $s->mailRecipients($id, el_qs('status'))]);
      if ($act === '/test' && $m === 'POST') {
        $b = el_body();
        $c = $s->mailCampaign($id);
        if (!$c) el_fail('No encontrada', 404);
        if (!$isMail($b['to'] ?? '')) el_fail('Correo de prueba no válido.');
        if (!$s->hit('mailtest:' . $who, 30, 3600000)) el_fail('Demasiadas pruebas. Espera un momento.', 429);
        $mail = mail_campaign_mail($C, $c, ['email' => (string) $b['to'], 'name' => (string) ($b['name'] ?? 'Nombre')], $origin, $s->mailSecret());
        $r2 = el_send_mail_full(['to' => $mail['to'], 'subject' => '[Prueba] ' . $mail['subject'], 'html' => $mail['html'], 'text' => $mail['text'], 'replyTo' => (string) ($C['settings']['email'] ?? '')]);
        $r2['ok'] ? el_send_json(['ok' => true, 'sent' => true]) : el_fail($r2['error'] ?: 'No se pudo enviar.');
      }
    }
    el_fail('Ruta no encontrada.', 404);
  }
  /* Analítica: conexión con Google (Analytics 4, Search Console y Tag Manager) */
  if (str_starts_with($p, '/antispam')) {
    $need('settings');
    if ($p === '/antispam/stats' && $m === 'GET') el_send_json(['ok' => true] + $s->spamStats(el_qs('days', '30')));
    if ($p === '/antispam/turnstile' && $m === 'POST') { $r = $s->setTurnstileSecret((string) (el_body()['secret'] ?? ''), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($p === '/antispam/log' && $m === 'DELETE') el_send_json($s->clearSpamLog($who));
    el_fail('No encontrado.', 404);
  }
  if (str_starts_with($p, '/google')) {
    $need('settings');
    $origin = el_request_origin();
    if ($p === '/google' && $m === 'GET') el_send_json(['ok' => true, 'connection' => el_google_public($s->getKV(EL_GOOGLE_KEY)), 'app' => el_google_public_app($s->getKV(EL_GOOGLE_APP)), 'siteUrl' => el_origin(), 'redirectUri' => $origin . EL_GOOGLE_CALLBACK, 'origin' => $origin]);
    if ($p === '/google/app' && $m === 'POST') {
      $b = el_body();
      $r = el_google_set_app($s, $b, $who);
      if (!empty($r['error'])) el_fail($r['error']);
      $s->log($who, !empty($b['clear']) ? 'Google: credenciales de la app borradas' : 'Google: credenciales de la app guardadas', $r['app']['clientId'] ?? '');
      el_send_json($r);
    }
    if ($p === '/google/oauth/start' && $m === 'POST') { $r = el_google_oauth_start($s, $origin . EL_GOOGLE_CALLBACK, $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($p === '/google/connect' && $m === 'POST') {
      $b = el_body();
      $r = el_google_connect($s, $b, $who);
      if (!empty($r['error'])) el_fail($r['error']);
      $c = $r['connection'];
      $s->log($who, !empty($b['key']) ? 'Google conectado (cuenta de servicio)' : 'Google: propiedad o sitio actualizados', $c['email'] . ' · GA ' . ($c['propertyId'] ?: '—') . ' · SC ' . ($c['scSite'] ?: '—'));
      el_send_json($r);
    }
    if ($p === '/google/disconnect' && $m === 'POST') { $r = el_google_disconnect($s); $s->log($who, 'Google desconectado'); el_send_json($r); }
    if ($p === '/google/query' && $m === 'POST') {
      $b = el_body();
      $api = (string) ($b['api'] ?? '');
      $r = el_google_query($s, $api, $b['body'] ?? []);
      if (!empty($r['error'])) el_send_json(['ok' => false, 'error' => $r['error'], 'reason' => $r['reason'] ?? '', 'detail' => $r['detail'] ?? ''], $r['status'] ?? 400);
      if (preg_match('/\.(create|submit)$/', $api)) $s->log($who, "Google: $api", mb_substr(el_json($b['body'] ?? []), 0, 200));
      el_send_json($r);
    }
    el_fail('Ruta no encontrada.', 404);
  }
  if ($p === '/stats' && $m === 'GET') el_send_json(['ok' => true] + $s->stats(el_qs('days', '30')) + ['counts' => $s->counts()]);
  if ($p === '/audit' && $m === 'GET') { $need('users'); el_send_json(['ok' => true, 'items' => $s->listAudit()]); }

  /* usuarios */
  if ($p === '/users' && $m === 'GET') { $need('users'); el_send_json(['ok' => true, 'items' => $s->listUsers(), 'roles' => $s->getRoles(), 'permissions' => PERMISSIONS]); }
  if ($p === '/users' && $m === 'POST') { $need('users'); $r = $s->createUser(el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
  if (preg_match('#^/users/(\w+)$#', $p, $mm)) {
    $need('users');
    if ($m === 'PATCH') { $r = $s->updateUser($mm[1], el_body(), $user['id'], $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
    if ($m === 'DELETE') { $r = $s->deleteUser($mm[1], $user['id'], $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
  }
  if ($p === '/roles' && $m === 'PUT') { $need('users'); $r = $s->setRoles(el_body()['roles'] ?? [], $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }

  /* perfil */
  if ($p === '/profile' && $m === 'PATCH') { $r = $s->updateProfile($user['id'], el_body(), $who); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
  if ($p === '/password' && $m === 'POST') { $b = el_body(); $r = $s->changePassword($user['id'], $b['current'] ?? '', $b['password'] ?? '', $session['tokenHash']); if (!empty($r['error'])) el_fail($r['error']); el_send_json($r); }
  if ($p === '/recovery-codes' && $m === 'POST') el_send_json($s->createRecoveryCodes($user['id']));
  if ($p === '/sessions' && $m === 'GET') {
    $items = array_map(fn($x) => array_merge(array_diff_key($x, ['id' => 1]), ['current' => $x['id'] === $session['tokenHash']]), $s->listSessions($user['id']));
    el_send_json(['ok' => true, 'items' => $items]);
  }
  if ($p === '/sessions/revoke-others' && $m === 'POST') el_send_json($s->revokeOtherSessions($user['id'], $session['tokenHash'], $who));

  /* publicación estática, migración y servidor */
  if (str_starts_with($p, '/build/')) el_build_api($s, $p, $m, $can, $who);
  if (str_starts_with($p, '/migration/')) { $need('users'); el_migration_api($s, $p, $m, $who, $session); }
  if (str_starts_with($p, '/server')) { $need('users'); el_server_api($s, $p, $m, $who); }

  el_fail('Ruta no encontrada.', 404);
}

function el_draft_json(array $d): array {
  return ['content' => new RawJson($d['content']), 'version' => $d['version'], 'updated' => $d['updated'], 'by' => $d['by'], 'publishedVersion' => $d['publishedVersion'] ?? null, 'publishedAt' => $d['publishedAt'] ?? null, 'dirty' => $d['dirty'] ?? false];
}

/* Añade un enlace manual al radar (artículo, curso o video) */
function el_add_manual(Store $s, array $C, array $b, string $who): array {
  $link = news_clean_url($b['url'] ?? '');
  if (!$link) return ['error' => 'Escribe un enlace válido (https://…).'];
  $link = news_resolve_url($link);
  $embed = news_video_ref($link);
  $meta = (!empty($b['title']) && !empty($b['image'])) ? [] : news_fetch_meta($link);
  $network = preg_match('/instagram\.com/', $link) ? 'instagram' : (preg_match('/tiktok\.com/', $link) ? 'tiktok' : (preg_match('/facebook\.com|fb\.watch/', $link) ? 'facebook' : (preg_match('/youtube\.com|youtu\.be/', $link) ? 'youtube' : (preg_match('/vimeo\.com/', $link) ? 'vimeo' : (preg_match('/reddit\.com/', $link) ? 'reddit' : 'web')))));
  $netName = ['instagram' => 'Instagram', 'tiktok' => 'TikTok', 'facebook' => 'Facebook', 'youtube' => 'YouTube', 'vimeo' => 'Vimeo', 'reddit' => 'Reddit'];
  $fallback = ['instagram' => 'Publicación de Instagram', 'tiktok' => 'Video de TikTok', 'facebook' => 'Publicación de Facebook', 'youtube' => 'Video de YouTube', 'vimeo' => 'Video de Vimeo'];
  $item = ['url' => $link, 'title' => news_clip(($b['title'] ?? '') ?: (($meta['title'] ?? '') ?: ($fallback[$network] ?? $link)), 180), 'summary' => news_clip(($b['summary'] ?? '') ?: ($meta['summary'] ?? ''), 300), 'image' => ($b['image'] ?? '') ?: ($meta['image'] ?? ''), 'embed' => $embed];
  $cls = news_classify($item, ['categories' => $b['categories'] ?? '', 'kind' => $network === 'web' ? 'rss' : ($network === 'youtube' ? 'youtube' : 'social'), 'network' => $network], $C['news'] ?? []);
  $id = news_hash_id($link);
  $host = preg_replace('/^www\./', '', (string) parse_url($link, PHP_URL_HOST));
  $sourceName = ($b['sourceName'] ?? '') ?: (!empty($meta['author']) ? preg_replace('/ · $/', '', $meta['author'] . ' · ' . ($netName[$network] ?? '')) : ($netName[$network] ?? $host));
  $added = $s->upsertNews([array_merge($item, ['id' => $id, 'source' => 'manual', 'sourceName' => $sourceName, 'network' => $network, 'lang' => ($b['lang'] ?? '') === 'en' ? 'en' : 'es', 'categories' => trim(($b['categories'] ?? '') ?: implode(' ', $cls['categories'] ?? [])), 'type' => ($b['type'] ?? '') ?: ($embed ? 'video' : ($cls['type'] ?? 'article')), 'level' => $cls['level'] ?? '', 'free' => $cls['free'] ?? false, 'score' => 60, 'published' => el_now(), 'manual' => true, 'tags' => implode(' ', news_tags_for($item, $C['news'] ?? []))])]);
  if (!$added) return ['error' => 'Ese enlace ya está en el radar.', 'id' => $id];
  if (!empty($b['pin'])) $s->updateNews($id, ['status' => 'pinned'], $who);
  return ['ok' => true, 'id' => $id, 'item' => $item];
}

/* SVG subido: lista blanca de formas y atributos (igual que sanitizeSvg de src/site/render.js) */
function el_sanitize_svg(string $markup): string {
  $tags = ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g'];
  $attrsOk = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'points', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule'];
  $out = [];
  preg_match_all('/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/', $markup, $all, PREG_SET_ORDER);
  foreach ($all as [$_, $close, $tag, $attrs, $self]) {
    $tag = strtolower($tag);
    if (!in_array($tag, $tags, true)) continue;
    if ($close) { if ($tag === 'g') $out[] = '</g>'; continue; }
    $kept = [];
    preg_match_all('/([a-zA-Z][\w:-]*)\s*=\s*("([^"]*)"|\'([^\']*)\')/', $attrs, $am, PREG_SET_ORDER);
    foreach ($am as $a) {
      $name = strtolower($a[1]);
      $v = str_replace(['<', '>', '"'], '', ($a[3] ?? '') !== '' ? $a[3] : ($a[4] ?? ''));
      if (in_array($name, $attrsOk, true) && !preg_match('/url\s*\(|javascript:|expression/i', $v)) $kept[] = $name . '="' . $v . '"';
    }
    $out[] = '<' . $tag . ($kept ? ' ' . implode(' ', $kept) : '') . (($self || $tag !== 'g') ? '/' : '') . '>';
  }
  return implode('', $out);
}
