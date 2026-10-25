#!/usr/bin/env bash
set -euo pipefail
REPO="https://github.com/elementedigital-wq/elemente-website.git"
BRANCH="main"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$ROOT/public/index.html" ]] || { echo "No se encuentra public/index.html; descomprime el paquete." >&2; exit 1; }
command -v git >/dev/null || { echo "Debes instalar git." >&2; exit 1; }
TEMP="$(mktemp -d -t elemente-replace-XXXXXX)"
echo "Clonando repositorio..."
git clone --branch "$BRANCH" --single-branch "$REPO" "$TEMP/repo"
cd "$TEMP/repo"
# Retira todos los archivos rastreados anteriores, sin reescribir historial.
git rm -r -q -- .
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf -- {} +
# Copia exclusivamente la version nueva y configuracion de Workers.
cp -a "$ROOT/public" "$ROOT/backend-php-reference" "$ROOT/documentacion-origen" "$ROOT/wrangler.jsonc" "$ROOT/README.md" "$ROOT/.gitignore" .
git add -A
if git diff --cached --quiet; then echo "Sin cambios: el proyecto ya coincide."; exit 0; fi
git commit -m "Reemplazar sitio anterior por Elemente Website V2 actualizado"
git push origin "$BRANCH"
echo "GitHub actualizado: $(git rev-parse --short HEAD)"
