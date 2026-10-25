# Instalación y publicación — Elemente

## 1. Requisitos

- Hosting con HTTPS y PHP 8.1 o superior, extensión OpenSSL, acceso SMTP y sesiones PHP.
- Composer para instalar PHPMailer (`cd api && composer install --no-dev --optimize-autoloader`). Si el hosting no dispone de Composer, instalar de manera segura localmente y subir las dependencias, protegiendo `api/vendor/` de acceso HTTP.
- Servidor Apache configurado para permitir `.htaccess` (o políticas equivalentes en Nginx).
- Credenciales SMTP suministradas por el responsable, nunca integradas en HTML, JS ni en este paquete.
- Dominio y datos legales oficiales confirmados.

## 2. Preparar documentación legal

El fichero `privacidad.html` es un **borrador**. Debe completarse con razón social, RUC, domicilio, base de legitimación, periodos de conservación, proveedores, transferencias internacionales y procedimiento de derechos según normativa ecuatoriana aplicable. No habilitar un formulario de captación sin la aprobación legal.

## 3. Configuración del correo

Configura estas variables en el servidor por medios seguros (panel hosting, pool PHP-FPM, variables de sistema o configuración fuera de `public_html`):

```text
SMTP_HOST=smtp.proveedor-real.com
SMTP_PORT=587
SMTP_USER=usuario-autorizado
SMTP_PASS=CLAVE-FUERA-DEL-REPOSITORIO
SMTP_FROM=notificaciones@dominio-confirmado.com
SMTP_ENCRYPTION=tls
```

El remitente debe ser una cuenta/dominio autorizado por el proveedor SMTP. El formulario usa Reply-To del visitante y entrega mensajes a `elemente.digital@gmail.com`.

No crear `.env` dentro de una carpeta servida por la web. PHP necesita acceso a variables `getenv()`; algunas configuraciones FPM deshabilitan esa lectura, por lo que deberá ajustarse el servidor o usar un archivo de configuración privado administrado por el hosting.

### Protección backend

El endpoint implementa CSRF por token de sesión, campo trampa antispam, límites de tamaño y longitud, validación de correo y catálogo de categorías, limite básico de intentos por sesión y comprobación de duplicados. Son protecciones de base; en producción añade rate limiting por IP en web server/WAF, registros sin datos sensibles, HTTPS obligatorio, cabeceras de seguridad y supervisión de abuso.

En Nginx bloquea expresamente descargas de `/api/vendor/`, `/api/composer.json`, `/docs/`, scripts internos y archivos ocultos. En Apache, revisa el funcionamiento de `.htaccess` antes de publicar.

## 4. Dominio y SEO

Cuando esté confirmado el dominio definitivo:

```bash
python scripts/configurar_dominio.py https://www.dominio-confirmado.com
```

Añade canonical y `og:url` a las 26 páginas indexables, crea `sitemap.xml` y actualiza `robots.txt`. No incluyas `404.html` en el sitemap. Revisa que el canonical respete la forma real de la URL pública en tu hosting. Envía el sitemap a Search Console cuando el sitio ya esté accesible.

## 5. Subir a hosting

Publicar los archivos HTML y carpetas `assets`, `api`, `servicios`, `micrositios`, `exploraciones`, `insights`, más `robots.txt`, `sitemap.xml` ya generado y `.htaccess`. Se recomienda mantener `docs` y `scripts` fuera de `public_html` si no son requeridos en el servidor. No publiques credenciales ni un archivo `.env`.

Si se instala el sitio en un subdirectorio diferente de `/`, adaptar previamente las rutas de menú y política de protección.

## 6. Pruebas antes del lanzamiento

- Visitar las 27 páginas en Chrome, Edge, Firefox y Safari.
- Revisar 320, 360, 390, 430, 768, 1024, 1440 y 1920 px, sin scroll horizontal ni elementos recortados.
- Abrir y cerrar menú con teclado, `Esc`, navegación Tab y dispositivos táctiles.
- Verificar contraste, labels, focos, información sin animación y modo `prefers-reduced-motion`.
- Probar enlaces de CTA, secciones y WhatsApp en móvil.
- Enviar un formulario con datos válidos con SMTP configurado y **confirmar recepción real** en el buzón indicado.
- Probar CSRF inválido, campos vacíos, longitud, categoría alterada, rate limiting y fallo SMTP.
- Ejecutar Lighthouse y guardar evidencias de LCP, INP, CLS, Accesibilidad, SEO y Best Practices.
- Validar JSON-LD, sitemap, canonical y metadatos reales.
- Configurar copias de seguridad, políticas de retención y monitoreo.

## 7. Variables que NO están configuradas todavía

Dominio, remitente SMTP autorizado, credenciales, datos legales completos, política aprobada, fotografías de trabajos reales y permisos, analítica, Search Console y hosting de producción.
