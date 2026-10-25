# QA — Brand Deck Edition · 2026-10-16

## Ejecutado

- 27 rutas HTML conservadas respecto al ZIP original.
- 1.628 referencias locales, srcset, fragmentos y símbolos SVG comprobados: sin recursos o destinos faltantes.
- 167 instancias de imagen con alt y dimensiones; archivos WebP decodificables.
- Un H1 por página, idioma es-EC, descripciones y JSON-LD válido.
- Enlaces originales y formularios conservados en todas las rutas.
- Dos PNG originales idénticos byte a byte a los adjuntos.
- contact.php, token.php y composer.json idénticos byte a byte a la base.
- Configuración SEO probada en copia aislada con dominio de prueba: 26 URLs de sitemap, canonical e imagen Open Graph. El dominio de prueba no se incluye en la entrega.
- Sintaxis de ambos archivos JavaScript validada con Node; script de dominio compilable con Python.
- Pruebas jsdom: apertura/cierre del menú, Escape, retorno de foco, fondo inerte y ciclo de Tab.
- Pruebas jsdom: seis filtros, cantidad de resultados y aria-pressed.
- Pruebas jsdom con transporte simulado: selección por query string, adquisición de CSRF, fallo del servidor, recuperación del botón y fallback offline. Estas pruebas no envían correo ni certifican el servidor.

Resultados detallados: static-qa.json, dom-qa.json, route-inventory.json.

## Correcciones durante QA

Tres archivos de imagen quedaron vacíos en la primera exportación: regenerados y comprobados. Corregido el retorno del foco del menú al cerrar, evitando intentar enfocar elementos todavía inertes. Corregida la exportación de fuentes WOFF2 y verificada su presencia local.

## Pendiente en entorno real

No había navegador de pruebas habilitado ni ejecutable PHP. Por ello NO se ejecutaron capturas de navegador, inspección visual responsive, Lighthouse, pruebas PHP, SMTP, recepción de correo, navegación Safari/Firefox ni mediciones de Core Web Vitals. jsdom valida lógica DOM; no calcula layout ni acredita accesibilidad completa.

Revisar 320/390/768/1024/1440/1920 px, navegación por teclado y lector de pantalla, zoom 200 %, preferencias de movimiento reducido y ausencia de desbordamiento. Ejecutar envío con SMTP real y pruebas CSRF/validación/límites en un hosting PHP.

Dominio, SMTP y política legal final dependen del propietario. El backend mantiene su respuesta 503 cuando falta correo configurado. No se publicó el sitio ni se alteró un hosting externo. Las rutas HTML son una entrega ejecutable para hosting compatible con PHP, no una certificación de producción.
