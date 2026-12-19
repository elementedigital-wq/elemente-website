<?php
/* Elemente — tarjetas del radar de noticias (versión PHP de newsCard/newsCards de src/site/render.js).
   El HTML generado es idéntico al del renderer de JavaScript. Requiere news.php. */

require_once __DIR__ . '/news.php';

const NEWS_TYPES = [['', 'Todos los formatos'], ['article', 'Artículos'], ['video', 'Videos'], ['discussion', 'Comunidad'], ['course', 'Cursos'], ['tutorial', 'Tutoriales'], ['launch', 'Lanzamientos'], ['social', 'Redes sociales']];
const NEWS_NETS = [['', 'Todas las fuentes'], ['video', 'Solo videos'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['reddit', 'Reddit'], ['hackernews', 'Hacker News'], ['web', 'Sitios web y blogs']];
const NEWS_NET_LABEL = ['yt' => 'YouTube', 'tt' => 'TikTok', 'ig' => 'Instagram', 'vm' => 'Vimeo'];
const NEWS_LEVEL_OPTIONS = [['', 'Cualquier nivel'], ['beginner', 'Principiante'], ['intermediate', 'Intermedio'], ['advanced', 'Avanzado']];
const NEWS_TYPE_ICON = ['video' => '▶', 'course' => '🎓', 'tutorial' => '✎', 'launch' => '✦', 'social' => '◎', 'discussion' => '💬', 'article' => ''];
const NEWS_TYPE_ONE = ['article' => 'Artículo', 'video' => 'Video', 'discussion' => 'Comunidad', 'course' => 'Curso', 'tutorial' => 'Tutorial', 'launch' => 'Lanzamiento', 'social' => 'Redes'];
const NEWS_PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5-12-7.5Z"/></svg>';
const NEWS_ARROW_D = '<svg class="i-arrow" viewBox="0 0 24 24"><path d="M12 4v16m-6-6 6 6 6-6"/></svg>';

/* esc() de render.js */
function news_esc($s = ''): string {
  return str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], $s === null ? '' : news_js_str($s));
}
/* cssColor() de render.js */
function news_css_color($v, $d) {
  $s = news_s($v);
  return (preg_match('/^#[0-9a-f]{3,8}$/iD', $s) || preg_match('/^rgba?\([0-9' . NEWS_WS . '.,%]+\)$/iuD', $s)) ? $v : $d;
}
function news_chev(string $d): string {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' . ($d === 'prev' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6') . '"/></svg>';
}
/* Carril horizontal con flechas (categorías, tendencias, franjas destacadas). $opts: label, cls, track */
function news_rail(string $inner, array $opts = []): string {
  $label = news_js_str($opts['label'] ?? '');
  $cls = news_js_str($opts['cls'] ?? '');
  $track = news_js_str($opts['track'] ?? '');
  $lab = $label !== '' ? ': ' . news_esc($label) : '';
  return '<div class="nw-rail ' . $cls . '" data-rail>
  <button type="button" class="nw-rail__btn nw-rail__btn--prev" data-rail-prev aria-label="Ver anteriores' . $lab . '" disabled>' . news_chev('prev') . '</button>
  <div class="nw-rail__track ' . $track . '" data-rail-track' . ($label !== '' ? ' role="group" aria-label="' . news_esc($label) . '"' : '') . '>' . $inner . '</div>
  <button type="button" class="nw-rail__btn nw-rail__btn--next" data-rail-next aria-label="Ver más' . $lab . '">' . news_chev('next') . '</button>
</div>';
}
/* Tiempo relativo ("hace 5 min"); $now (ms) opcional para pruebas, por defecto news_now() */
function news_ago($ts, ?int $now = null): string {
  $now = $now ?? news_now();
  $t = news_js_number($ts);
  if (is_float($t) && is_nan($t)) return 'Invalid Date';
  $s = max(0, ($now - $t) / 1000);
  if ($s < 3600) return 'hace ' . news_num_str(max(1, news_round($s / 60))) . ' min';
  if ($s < 86400) return 'hace ' . news_num_str(news_round($s / 3600)) . ' h';
  if ($s < 86400 * 30) return 'hace ' . news_num_str(news_round($s / 86400)) . ' d';
  return news_es_date((int) $t, false, 0);
}
function news_card(array $C, array $it, bool $big = false): string {
  $N = is_array($C['news'] ?? null) ? $C['news'] : [];
  $cats = is_array($N['categories'] ?? null) ? $N['categories'] : [];
  $keys = array_values(array_filter(explode(' ', news_s($it['categories'] ?? null)), fn($x) => $x !== ''));
  $first = [];
  foreach ($cats as $c) {
    if ($keys ? (($c['key'] ?? null) === $keys[0]) : !array_key_exists('key', $c)) { $first = $c; break; }
  }
  $type = $it['type'] ?? null;
  $typeLabel = is_string($type) && news_truthy(NEWS_TYPE_ONE[$type] ?? null) ? NEWS_TYPE_ONE[$type] : '';
  $levelLabel = '';
  if (news_truthy($it['level'] ?? null)) foreach (NEWS_LEVEL_OPTIONS as [$k, $l]) if ($k === $it['level']) { $levelLabel = $l; break; }
  $em = news_s($it['embed'] ?? null);
  $embed = preg_match('/^(yt|tt|ig|vm):[A-Za-z0-9_-]{3,40}$/D', $em) ? $em : '';
  $pv = substr($embed, 0, 2);
  $vertical = $pv === 'tt' || $pv === 'ig';
  $srcName = news_truthy($it['sourceName'] ?? null) ? $it['sourceName'] : '?';
  /* charAt(0): primera unidad UTF-16 (como en JS) */
  $initial = news_esc(mb_strtoupper(news_slice(news_trim(news_js_str($srcName)), 0, 1), 'UTF-8'));
  $id = news_esc($it['id'] ?? null);
  $hasImg = news_truthy($it['image'] ?? null);
  $netLabel = $embed !== '' ? NEWS_NET_LABEL[$pv] : null;
  $pic = ($hasImg ? '<img src="/noticias/img/' . $id . '" alt="" loading="lazy" decoding="async" onerror="this.parentNode.classList.add(\'is-empty\');this.remove()">' : '') . '<span class="nw__ph" aria-hidden="true"><b>' . ($embed !== '' ? news_esc($netLabel) : $initial) . '</b><small>' . news_esc(news_truthy($first['label'] ?? null) ? $first['label'] : '') . '</small></span>';
  $badge = (news_truthy($type) && $type !== 'article') ? '<span class="nw__type">' . (is_string($type) && news_truthy(NEWS_TYPE_ICON[$type] ?? null) ? NEWS_TYPE_ICON[$type] : '') . ' ' . news_esc($embed !== '' ? $netLabel : $typeLabel) . '</span>' : '';
  /* Los videos se reproducen aquí mismo (YouTube, TikTok, Instagram o Vimeo); el resto abre la fuente */
  $title = news_esc($it['title'] ?? null);
  $mediaBlock = $embed !== ''
    ? '<button type="button" class="nw__media nw__media--play' . ($hasImg ? '' : ' is-empty') . ($vertical ? ' is-vertical' : '') . '" data-news-play="' . news_esc($embed) . '" data-id="' . $id . '" data-title="' . $title . '" data-href="/noticias/ir/' . $id . '" aria-label="Reproducir: ' . $title . '">' . $pic . $badge . '<span class="nw__playbtn" aria-hidden="true">' . NEWS_PLAY_SVG . '</span></button>'
    : '';
  $tagDefs = is_array($N['trends'] ?? null) ? $N['trends'] : [];
  $tagList = [];
  foreach (array_slice(array_values(array_filter(explode(' ', news_s($it['tags'] ?? null)), fn($x) => $x !== '')), 0, 3) as $k) {
    foreach ($tagDefs as $t) if (($t['key'] ?? null) === $k) { $tagList[] = $t; break; }
  }
  $talk = '';
  if (news_truthy($it['discuss'] ?? null)) {
    $nc = news_js_number($it['comments'] ?? null);
    $talk = '<a class="nw__talk" href="' . news_esc($it['discuss']) . '" target="_blank" rel="noopener nofollow">💬 ' . (news_truthy($it['comments'] ?? null) ? news_num_str($nc) . ' comentario' . ($nc == 1 && !is_nan((float) $nc) ? '' : 's') . ' · ' : '') . 'Ver la discusión ↗</a>';
  }
  $catsHtml = '';
  foreach (array_slice($keys, 0, 3) as $k) {
    foreach ($cats as $c) if (($c['key'] ?? null) === $k) { $catsHtml .= '<span style="--c:' . news_js_str(news_css_color($c['color'] ?? null, '#00e5e3')) . '">' . news_esc($c['label'] ?? null) . '</span>'; break; }
  }
  $published = news_js_number($it['published'] ?? null);
  $srcEsc = news_esc(news_truthy($it['sourceName'] ?? null) ? $it['sourceName'] : '');
  return '<article class="nw' . ($big ? ' nw--big' : '') . (($it['status'] ?? null) === 'pinned' ? ' nw--pinned' : '') . ($embed !== '' ? ' nw--video' : '') . '" style="--c:' . news_js_str(news_css_color($first['color'] ?? null, '#00e5e3')) . '">
  ' . $mediaBlock . '<a class="nw__link" href="/noticias/ir/' . $id . '" target="_blank" rel="noopener" data-cursor="Abrir">
    ' . ($embed !== '' ? '' : '<div class="nw__media' . ($hasImg ? '' : ' is-empty') . '">' . $pic . '
      ' . $badge . '
      <span class="nw__go">Abrir en ' . news_esc(news_truthy($it['sourceName'] ?? null) ? $it['sourceName'] : 'la fuente') . ' ↗</span>
    </div>') . '
    <div class="nw__body">
      <div class="nw__cats">' . $catsHtml . (news_truthy($it['free'] ?? null) ? '<span class="nw__free">Gratis</span>' : '') . '</div>
      <h3 class="nw__title">' . $title . '</h3>
      ' . (news_truthy($it['summary'] ?? null) ? '<p class="nw__sum">' . news_esc($it['summary']) . '</p>' : '') . '
      ' . ($tagList ? '<p class="nw__tags">' . implode('', array_map(fn($t) => '<span>#' . news_esc($t['label'] ?? null) . '</span>', $tagList)) . '</p>' : '') . '
      <p class="nw__meta"><span class="nw__src"><i aria-hidden="true">' . $initial . '</i>' . $srcEsc . '</span><span>' . (($it['lang'] ?? null) === 'en' ? 'EN' : 'ES') . '</span>' . ($levelLabel !== '' ? '<span>' . news_esc($levelLabel) . '</span>' : '') . '<time datetime="' . news_iso(is_float($published) && is_nan($published) ? 0 : $published) . '">' . news_ago($published) . '</time></p>
    </div>
  </a>' . $talk . '
</article>';
}
function news_cards(array $C, array $items = []): string {
  return implode("\n", array_map(fn($it) => news_card($C, $it), $items));
}
/* Franja destacada (closure `strip` de pageNoticias) */
function news_strip(array $C, string $title, string $lead, array $list, string $cls): string {
  if (!$list) return '';
  return '<div class="nw-best ' . $cls . '"><h2 class="nw-h">' . news_esc($title) . '</h2>' . ($lead !== '' ? '<p class="nw-lead">' . news_esc($lead) . '</p>' : '') . news_rail(implode('', array_map(fn($it) => news_card($C, $it, true), $list)), ['label' => $title, 'cls' => 'nw-rail--cards', 'track' => 'nw-best__row']) . '</div>';
}
