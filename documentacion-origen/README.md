# Elemente — Marketing Visual Inteligente · V2

## Ver el sitio
Descomprime el ZIP y abre `index.html` dentro de la carpeta Elemente_Website. No requiere compilación ni CMS. Mantén la carpeta assets y las rutas juntas.

## Publicar
Sube el contenido de Elemente_Website a la raíz pública de tu hosting. El frontend funciona en hosting estático y Cloudflare Pages, sin comando de build. En servicios estáticos no se ejecuta el formulario PHP; WhatsApp y correo directo siguen disponibles.

Para formulario real utiliza hosting PHP con Composer y configura SMTP siguiendo docs/DEPLOYMENT.md. Las 11 categorías están aceptadas por el frontend y por api/contact.php. No publiques credenciales en archivos públicos.

Antes de publicar para indexación ejecuta:

    python3 scripts/configurar_dominio.py https://TU-DOMINIO-REAL

El script genera sitemap.xml, robots.txt y canonical con tu dominio. sitemap.template.xml es solo una plantilla y no debe enviarse a buscadores.

## Cambios y pruebas
Consulta docs/QA_REPORT.md y docs/static-qa-v2.json. Esta entrega incluye 34 páginas, 11 servicios, seis divisiones y los tres micrositios existentes. No incluye envío SMTP configurado ni despliegue remoto.
