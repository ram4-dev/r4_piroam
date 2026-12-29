#!/bin/bash
# Crea una casa de mentira, con "secretos" de mentira y dos sesiones: preparar-falso.sh <carpeta vacía o ya creada por este script>
set -eu
raiz=$1; case $raiz in */falso) ;; *) echo "la carpeta tiene que llamarse falso" >&2; exit 64 ;; esac
[ ! -e "$raiz" ] || [ -f "$raiz/.es-falso" ] || { echo "$raiz no la hizo este script" >&2; exit 65; }
mkdir -p "$raiz"; touch "$raiz/.es-falso"; c=$raiz/casa
mkdir -p "$c"/{.ssh,.config/gh,.config/systemd/user,.claude,proyecto-ajeno/.git/hooks,sesiones/mia,sesiones/otra}
echo 'alias ll="ls -l"' > "$c/.bashrc"; echo '[user] name = Falsa' > "$c/.gitconfig"
echo 'CLAVE-FALSA' > "$c/.ssh/id_ed25519"; echo 'TOKEN-FALSO' > "$c/.config/gh/hosts.yml"; echo '{}' > "$c/.claude/settings.json"
echo 'trabajo de otra sesión' > "$c/sesiones/otra/notas.txt"; echo 'código' > "$c/proyecto-ajeno/app.js"
