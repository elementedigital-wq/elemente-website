param(
    [string]$Repositorio = 'https://github.com/elementedigital-wq/elemente-website.git',
    [string]$Rama = 'main'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw 'Instala Git for Windows e inicia sesion en GitHub antes de publicar.'
}
$origen = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Test-Path -LiteralPath (Join-Path $origen 'public/index.html'))) {
    throw 'No existe public/index.html: descomprime TODO el paquete antes de ejecutar.'
}
if (-not (Test-Path -LiteralPath (Join-Path $origen 'wrangler.jsonc'))) {
    throw 'Falta la configuracion wrangler.jsonc.'
}
$destino = Join-Path ([IO.Path]::GetTempPath()) ('elemente-publicacion-' + [guid]::NewGuid().ToString('N'))
Write-Host 'Clonando el repositorio privado...' -ForegroundColor Cyan
& git clone --branch $Rama --single-branch $Repositorio $destino
if ($LASTEXITCODE -ne 0) { throw 'No se pudo clonar: comprueba credenciales GitHub.' }
Push-Location $destino
try {
    # Elimina TODOS los archivos rastreados del sitio anterior del ARBOL, sin alterar el historial remoto.
    & git rm -r -q -- .
    if ($LASTEXITCODE -ne 0) { throw 'Error al retirar la version anterior.' }
    # Remueve restos locales no rastreados del clon, excepto la metadata .git.
    Get-ChildItem -Force -LiteralPath $destino | Where-Object { $_.Name -ne '.git' } | ForEach-Object {
        Remove-Item -Force -Recurse -LiteralPath $_.FullName
    }
    # Copia el nuevo proyecto de manera exacta, incluyendo dotfiles, pero no el script local.
    Get-ChildItem -Force -LiteralPath $origen | Where-Object { $_.Name -notin @('reemplazar-en-github.ps1','QA_REEMPLAZO.md') } | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $destino -Force -Recurse
    }
    if (-not (Test-Path -LiteralPath (Join-Path $destino 'public/index.html'))) {
        throw 'Verificacion fallida: no se copio index.html.'
    }
    & git add -A
    if ($LASTEXITCODE -ne 0) { throw 'git add fallo.' }
    & git diff --cached --quiet
    if ($LASTEXITCODE -eq 0) { Write-Host 'El repositorio ya coincide con el proyecto nuevo.'; exit 0 }
    Write-Host 'Creando commit de reemplazo completo...' -ForegroundColor Cyan
    & git commit -m 'Reemplazar sitio anterior por Elemente Website V2 actualizado'
    if ($LASTEXITCODE -ne 0) { throw 'git commit fallo: configura nombre y correo de Git.' }
    & git push origin $Rama
    if ($LASTEXITCODE -ne 0) { throw 'git push fallo: comprueba permisos y si alguien actualizo main.' }
    Write-Host 'GitHub actualizado. Verifica el despliegue de Cloudflare Workers.' -ForegroundColor Green
    & git rev-parse HEAD
}
finally {
    Pop-Location
    Write-Host "Copia Git de comprobacion: $destino"
}
