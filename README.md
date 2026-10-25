# Elemente — Marketing Visual Inteligente

Repositorio: `elementedigital-wq/elemente-website`

## Estado actual (25 de octubre de 2026)
Este repositorio contiene una **portada provisional** en `public/index.html` y la configuración `wrangler.jsonc` para permitir que Cloudflare Workers encuentre el directorio de archivos estáticos. **La versión multipágina V2.0 aún no está cargada aquí.**

## Configuración Cloudflare Workers
- Rama: `main`
- Directorio raíz del repositorio: `/`
- Comando de despliegue: `npx wrangler deploy`
- Sin comando de compilación
- Carpeta de assets: `./public` (definida en `wrangler.jsonc`)

## Instalar la web completa
Descomprime el paquete `Elemente_Cloudflare_GitHub_Ready.zip` entregado en ChatGPT y sube su contenido a **la raíz de este repositorio**, conservando las carpetas `public/` y `functions/` y el archivo `wrangler.jsonc`. Para automatizarlo desde Windows, ejecuta el script `publicar-en-github.ps1` incluido en el ZIP (necesita Git for Windows autenticado contra GitHub).

**No subas el ZIP sin descomprimir ni reemplaces `public/` por `Elemente_Website_V2/`**: Wrangler buscará los archivos en la ruta exacta configurada.

## Nota sobre formularios
Workers no ejecuta PHP ni las Pages Functions directamente. El formulario requiere backend adaptado a Workers con secretos configurados, o migrar a Pages y configurar las Functions. Usa WhatsApp/email mientras tanto y verifica la recepción real antes de publicar el formulario como activo.
