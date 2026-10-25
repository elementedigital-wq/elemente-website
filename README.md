# Elemente — Marketing Visual Inteligente

Sitio corporativo multipágina — reemplazo completo desde el ZIP `Elemente_Website_V2_Actualizado(1).zip` proporcionado por el titular.

## Arquitectura de Cloudflare Workers
- `public/`: **sitio completo**, servido con `wrangler deploy` (HTML, CSS, JS, tipografías, recursos gráficos).
- `wrangler.jsonc`: configura `assets.directory` a `./public`.
- `backend-php-reference/`: archivos PHP originales fuera de la raíz publicada (NO se ejecutan en Workers).
- `documentacion-origen/`: instrucciones, scripts y registros del ZIP de origen, no expuestos como archivos públicos.

## Publicación en GitHub (REEMPLAZA y ELIMINA archivos de la versión anterior)
1. Descargar y **descomprimir** este paquete.
2. Abrir PowerShell en la carpeta extraída.
3. Ejecutar en Windows: `powershell -ExecutionPolicy Bypass -File .\reemplazar-en-github.ps1` (en macOS/Linux/Git Bash: `bash reemplazar-en-github.sh`).
4. Autenticarse en GitHub si lo solicita. El script clona `elementedigital-wq/elemente-website`, elimina del árbol versionado los archivos anteriores, copia este proyecto, hace `git commit` y `git push origin main`.
5. Comprobar en GitHub los nuevos archivos y en Cloudflare Workers el nuevo deployment.

No ejecutar scripts que no hayas revisado. El script mantiene la historia Git anterior (no hace force push): elimina la versión antigua **del árbol actual** y publica la nueva en un commit normal.

## Cloudflare
Proyecto: `elemente-website` · rama: `main` · raíz del proyecto: `/` · Build command: vacío · Deploy command: `npx wrangler deploy`.

## Limitaciones / pendientes
- Workers no ejecuta PHP. El formulario del proyecto original depende de `/api/token.php` y `/api/contact.php`; en Cloudflare Workers no enviará correo hasta reemplazarlo por un endpoint compatible y configurar secretos. WhatsApp y enlace de email funcionan de forma independiente.
- Aprobar los datos legales de privacidad, confirmar dominio e implementar canonical y sitemap antes de indexación.
- Probar render responsive y despliegue efectivo en Cloudflare; este paquete no certifica una publicación remota.

Fuente exacta: `Elemente_Website_V2_Actualizado(1).zip`. Los recursos visuales originales se incluyen sin rediseñarlos.
