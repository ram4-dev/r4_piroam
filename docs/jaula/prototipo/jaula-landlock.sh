#!/bin/bash
# La misma jaula sobre Landlock, con landrun (LANDRUN=ruta del binario). Mismas opciones que jaula.sh, menos -n.
# Landlock solo suma permisos: no puede tapar algo dentro de lo permitido, ni darle a cada sesión su propio /tmp.
set -eu
casa=$(realpath "${JAULA_CASA:-$HOME}"); aqui=$(realpath "$PWD")
estado=${JAULA_ESTADO:-$aqui/.jaula}; mkdir -p "$estado/tmp"; estado=$(realpath "$estado")
a=(--rox /usr --rox /etc --rox /opt --ro /var --ro /proc --ro /sys --ro /run/systemd/resolve --rw /dev --rwx "$aqui" --rwx "$estado")
vars=()
while [ $# -gt 0 ]; do case $1 in
	-w | -c | -p) a+=(--rwx "$(realpath "$2")"); shift 2 ;; # la caché y las carpetas propias son las de verdad: Landlock no puede dar otra cosa en su lugar
	-r) [ ! -e "$2" ] || a+=(--rox "$(realpath "$2")"); shift 2 ;;
	-e) vars+=(--env "$2"); shift 2 ;;
	--) shift; break ;;
	*) echo "jaula: opción desconocida $1" >&2; exit 64 ;;
esac; done
exec "${LANDRUN:-landrun}" --log-level error "${a[@]}" --unrestricted-network \
	--env HOME="$casa" --env PATH="$PATH" --env USER="$(id -un)" --env LANG="${LANG:-C.UTF-8}" --env TERM="${TERM:-dumb}" \
	--env TMPDIR="$estado/tmp" --env JAULA=1 ${vars[@]+"${vars[@]}"} -- "$@"
