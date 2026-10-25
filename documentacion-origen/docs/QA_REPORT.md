# Elemente V2 — entrega y verificación

34 páginas HTML: se conservan las 27 rutas anteriores y se incorporan 4 páginas de servicios y 3 artículos.

## Cambios
- Eliminado el bloque de logo gigante del footer en todas las páginas. Se conserva el logo pequeño de navegación.
- 11 categorías con todos los servicios específicos del prompt V2, organizadas en 6 divisiones.
- Inicio, página general, megamenú, navegación móvil y contenido de contacto actualizados.
- Cada servicio incluye capacidades, entregables, metodología, preguntas frecuentes y servicios complementarios.
- Portafolio con 10 filtros temáticos más la opción Todo; todas las obras siguen identificadas como conceptos.
- Nuevos artículos sobre MVP, IA creativa y visualización 3D.
- Logos, tipografías e imágenes oficiales conservados.
- PHP actualizado para aceptar los nuevos valores de servicio.

## Pruebas realizadas
- 3.157 referencias locales: sin archivos, rutas o anclas faltantes.
- Las 27 rutas anteriores permanecen disponibles.
- Una etiqueta H1 por página y JSON-LD parseable.
- Contenido de las 11 categorías contrastado contra el prompt.
- Sintaxis Node de los tres scripts: correcta.
- Chrome: megamenú, cierre con Escape, navegación móvil hacia AI Creative Studio, filtros del portafolio y preselección en contacto comprobados.
- Composición visual revisada en escritorio y marcos de 390 y 768 px. No equivale a pruebas en dispositivos físicos.
- Los 11 filtros muestran resultados; Todo muestra 7 exploraciones.
- Contacto en hosting estático muestra un aviso real de indisponibilidad PHP; no simula un envío exitoso.

## Pendientes de publicación
- No se confirmó el dominio definitivo. Se incluye sitemap.template.xml, que NO debe enviarse a buscadores. Ejecutar scripts/configurar_dominio.py con el dominio real crea sitemap.xml, canonical, Open Graph y robots.txt definitivos.
- PHP no está instalado en este entorno: no se ejecutaron pruebas PHP ni envíos SMTP reales.
- No se publicaron cambios en un hosting externo.
- No se certifican WCAG, Core Web Vitals ni compatibilidad con todos los navegadores. Se requiere auditoría en producción.
- Los informes historico-v1-* pertenecen a la versión anterior y no describen la V2.
