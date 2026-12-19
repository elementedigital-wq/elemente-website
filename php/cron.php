<?php
/* Tareas programadas (radar de noticias, resumen diario, limpieza de sesiones).
   En Hostinger: hPanel → Avanzado → Cron Jobs → «Personalizado», cada 15 minutos:
     /usr/bin/php /home/TU_USUARIO/domains/TU_DOMINIO/public_html/php/cron.php
   (El CMS → Servidor muestra la ruta exacta.) Sin cron, las visitas al sitio las ejecutan igualmente. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/app.php';
$s = new Store();
el_run_cron($s, in_array('--force', $argv ?? [], true));
$r = $s->getKV('cron:lastRun');
echo 'Elemente cron: ' . ($r ? date('c', intdiv((int) $r['ts'], 1000)) : 'sin ejecutar') . PHP_EOL;
