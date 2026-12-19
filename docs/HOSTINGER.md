# Publicar el sitio en Hostinger (Git + PHP)

El mismo repositorio funciona en **Cloudflare Workers** y en **Hostinger**. Hostinger usa la versión PHP del
servidor (`index.php`, `.htaccess` y la carpeta `php/`): no necesita Node, Composer ni MySQL.

| Pieza | Cloudflare | Hostinger |
|---|---|---|
| Servidor | `worker/index.js` | `index.php` + `php/` |
| Base de datos | Durable Object (SQLite) | SQLite en `elemente-data/elemente.sqlite` |
| Páginas | se generan al vuelo | el CMS las genera al **Publicar** y el servidor las guarda |
| Medios | dentro de la base | archivos en `elemente-data/media/` |
| Correo | Resend | correo del hosting (`mail()`) o Resend |
| IA (traducción / SEO) | Workers AI incluido | opcional: Workers AI por API (gratis) |
| Tareas (radar, resumen) | alarma del Durable Object | cron de Hostinger (o las visitas) |

## Requisitos

- Plan **Premium, Business o Cloud** (PHP + Git + SSL + cron). Funciona con el plan *Single*.
- **PHP 8.1 o superior** (recomendado 8.2/8.3) con `pdo_sqlite`, `curl`, `mbstring` y `openssl` (vienen activas en Hostinger; `openssl` firma la conexión con Google del panel Analítica).
- Dominio conectado al hosting y **SSL activo** (el acceso al CMS usa cookies seguras).

## 1. Conectar GitHub

1. hPanel → **Sitios web → Administrar → Avanzado → Git**.
2. *Repositorio*: `https://github.com/elementedigital-wq/elemente-website.git` (o la versión SSH).
   - Si el repositorio es **privado**: en la misma pantalla copia la **clave SSH** y añádela en
     GitHub → repositorio → *Settings → Deploy keys → Add deploy key* (solo lectura). Usa entonces la URL SSH
     `git@github.com:elementedigital-wq/elemente-website.git`.
3. *Rama*: `main`. *Directorio*: déjalo **vacío** (se instala en `public_html`).
   - `public_html` debe estar vacío: borra el `default.php` u otros archivos de ejemplo con el Administrador de archivos.
4. Pulsa **Crear** y luego **Desplegar**.
5. **Despliegue automático**: en la lista de repositorios pulsa *Auto deployment*, copia la URL del webhook y
   añádela en GitHub → *Settings → Webhooks → Add webhook* (Content type `application/json`, evento *push*).
   Desde entonces cada cambio en `main` se publica solo en Hostinger.

## 2. Ajustes de PHP y SSL

- hPanel → **Avanzado → Configuración de PHP**: versión **8.2 o 8.3**.
  En *Opciones de PHP* conviene: `upload_max_filesize` = 64M, `post_max_size` = 64M, `memory_limit` = 256M,
  `max_execution_time` = 120 (para subir videos y para la importación).
- hPanel → **Seguridad → SSL**: instala el certificado gratuito. El `.htaccess` ya redirige todo a `https://`.

## 3. Primer acceso

1. Abre `https://tu-dominio/admin/`.
2. Usuario inicial: `elemente.digital@gmail.com` con la contraseña inicial del repositorio (te pedirá cambiarla).
   *Si vas a migrar desde Cloudflare (paso 5), no hace falta cambiarla: la importación trae tus usuarios.*
3. Al entrar, el CMS genera todas las páginas del sitio (barra «Generando páginas…» abajo a la derecha).
   Hasta ese momento se muestra la versión base del repositorio.

## 4. Servidor y hosting (CMS)

En **CMS → Servidor y hosting** verás el estado (PHP, SQLite, HTTPS, espacio, correo, cron, última publicación) y podrás:

- **Dirección del sitio**: tu dominio definitivo (`https://tu-dominio.com`). Se usa en canonical, sitemap, hreflang y correos.
- **Remitente de los correos**: crea un buzón en hPanel → **Correos** (p. ej. `hola@tu-dominio.com`) y escríbelo aquí
  como `Elemente <hola@tu-dominio.com>`. El correo del hosting funciona sin claves; usa *Enviar prueba* para verificarlo.
- **IA opcional** (traducción automática al inglés y autocompletar SEO con IA): crea una cuenta gratuita de
  Cloudflare → *Workers AI* → *Use REST API*, copia el **Account ID** y crea un **API token** con permiso
  *Workers AI: Read*. Sin estas claves todo funciona igual: el SEO usa sugerencias automáticas y las traducciones se escriben a mano.
- **Clave de emergencia**: permite recuperar el acceso si nadie puede entrar.

Las claves se guardan en `elemente-data/settings.json`, **fuera** de `public_html` y fuera de GitHub.
Si prefieres fijarlas a mano, copia `php/config.example.php` como `elemente-data/config.php`.

## 5. Mudar los datos desde Cloudflare

1. En el CMS **de Cloudflare** (`https://elemente-website.elemente-digital.workers.dev/admin/`):
   **Servidor y hosting → Descargar exportación** (`elemente-migracion-AAAA-MM-DD.json`).
   Contiene contenido, revisiones, usuarios (contraseñas cifradas), comentarios, mensajes, cotizaciones,
   estadísticas y noticias. **No lo subas a GitHub ni lo compartas.**
2. En el CMS **de Hostinger**: **Servidor y hosting → Importar desde Cloudflare → Elegir archivo e importar**.
3. El CMS copia automáticamente los archivos de la biblioteca de medios desde Cloudflare, recarga el panel y
   regenera el sitio con tu contenido.
4. Desde ese momento entra con tu correo y contraseña de siempre.

Mantén el sitio de Cloudflare activo hasta comprobar que todo está bien en Hostinger (sirve de respaldo y de
origen para los medios). Si algún medio no se copió, usa **Copiar medios pendientes**.

## 6. Tareas programadas (cron)

hPanel → **Avanzado → Cron Jobs → Personalizado**, cada 15 minutos (`*/15 * * * *`), con el comando que muestra
**CMS → Servidor y hosting** (algo como):

```
/usr/bin/php /home/u123456789/domains/tu-dominio.com/public_html/php/cron.php
```

Ejecuta el radar de noticias, el resumen diario por correo y la limpieza de sesiones. Sin cron, las visitas al
sitio ejecutan las tareas pendientes (funciona, pero con menos puntualidad).

## 7. Dominio

Si el dominio está en otro proveedor, apunta sus DNS a Hostinger (hPanel → Dominios → DNS / Nameservers).
Después escribe la dirección definitiva en **Servidor y hosting → Dirección del sitio** y guarda: el sitio se
regenera con la nueva URL (canonical, sitemap y enlaces de correo). Envía `https://tu-dominio/sitemap.xml` a
Google Search Console.

## Cómo funciona (para desarrolladores)

- `.htaccess` envía todo a `index.php`, salvo `/assets/*` y `/admin/*`, que se sirven desde `public/`.
  El código (`php/`, `src/`, `worker/`, `.git`…) nunca se sirve.
- Los datos viven en `../elemente-data/` (junto a `public_html`), así un nuevo despliegue de Git no los toca.
  Variable `ELEMENTE_DATA` para cambiar la ruta; si no hay permisos se usa `storage/` (protegida).
- Al publicar, el CMS ejecuta `src/site/render.js` en el navegador para todas las rutas (`listAllRoutes`) y sube
  el HTML a `/api/admin/build/start|pages|commit`. Se conservan la publicación actual y la anterior en
  `elemente-data/site/builds/`. Comentarios aprobados y noticias se insertan al servir (no requieren publicar).
- Al cambiar el código (nueva versión de `render.js` o de `src/content.json` → `meta.rev`), el primer usuario con
  permiso de publicar que entra al CMS aplica las novedades del contenido (`upgrade.js`) y regenera el sitio.
- La vista previa `?preview=draft` se genera en el navegador con el mismo renderer.
- Prueba local: `php -S localhost:8080 router.php` con un router que imite el `.htaccess`, o Apache/LiteSpeed.
