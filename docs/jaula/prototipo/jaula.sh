#!/bin/bash
# Jaula con bubblewrap: corre un programa que escribe solo en su carpeta. Prototipo de #168, no para producción.
#   jaula.sh [-w carpeta]... [-r ruta]... [-c caché]... [-p carpeta]... [-e VAR[=valor]]... [-n] -- programa args...
# -w se puede escribir · -r se ve (dentro de la casa) · -c caché: se lee la compartida, lo nuevo queda en la sesión
# -p carpeta de la casa que la sesión tiene propia, vacía al empezar (~/.claude, ~/.cache)
# -e variable que pasa · -n sin red. La carpeta actual siempre se puede escribir.
# JAULA_CASA: la carpeta personal a proteger ($HOME si falta). JAULA_ESTADO: dónde guarda lo propio de la sesión.
set -eu
casa=$(realpath "${JAULA_CASA:-$HOME}"); aqui=$(realpath "$PWD")
estado=${JAULA_ESTADO:-$aqui/.jaula}; mkdir -p "$estado"; estado=$(realpath "$estado")
real=$(getent passwd "$(id -u)" | cut -d: -f6)
escribe=("$aqui"); ve=(); cache=(); propia=(); vars=(); red=()
while [ $# -gt 0 ]; do case $1 in
	-w) escribe+=("$(realpath "$2")"); shift 2 ;;
	-r) ve+=("$2"); shift 2 ;;
	-c) cache+=("$2"); shift 2 ;;
	-p) propia+=("$2"); shift 2 ;;
	-e) case $2 in *=*) vars+=(--setenv "${2%%=*}" "${2#*=}") ;; *) [ -z "${!2+x}" ] || vars+=(--setenv "$2" "${!2}") ;; esac; shift 2 ;;
	-n) red=(--unshare-net); shift ;;
	--) shift; break ;;
	*) echo "jaula: opción desconocida $1" >&2; exit 64 ;;
esac; done
[ $# -gt 0 ] || { echo "jaula: falta el programa" >&2; exit 64; }
# Abrir la casa entera, o algo que la contiene, sería no tener jaula.
for d in "${escribe[@]}"; do case "$casa/" in "$d"/*) echo "jaula: no abro $d: contiene la carpeta personal" >&2; exit 65 ;; esac; done

a=(--ro-bind / / --dev /dev --proc /proc)
# Los sockets de /run (bus del usuario, docker, systemd) son puertas para pedirle a otro que escriba: no se ven.
a+=(--tmpfs /run --ro-bind-try /run/systemd/resolve /run/systemd/resolve)
# Dentro, root se ve como «nobody», y ssh rechaza por eso los archivos que incluye /etc/ssh/ssh_config.
a+=(--tmpfs /etc/ssh/ssh_config.d)
a+=(--tmpfs /tmp --tmpfs /var/tmp --tmpfs /dev/shm)
a+=(--tmpfs "$real"); [ "$casa" = "$real" ] || a+=(--tmpfs "$casa")
i=0
for p in ${propia[@]+"${propia[@]}"}; do i=$((i + 1)); mkdir -p "$estado/propia/$i"; a+=(--bind "$estado/propia/$i" "$p"); done
for p in ${ve[@]+"${ve[@]}"}; do a+=(--ro-bind-try "$p" "$p"); done
i=0
for p in ${cache[@]+"${cache[@]}"}; do
	i=$((i + 1)); mkdir -p "$estado/cache/$i/nuevo" "$estado/cache/$i/trabajo"
	if [ -d "$p" ]; then a+=(--overlay-src "$p" --overlay "$estado/cache/$i/nuevo" "$estado/cache/$i/trabajo" "$p")
	else a+=(--bind "$estado/cache/$i/nuevo" "$p"); fi
done
for d in "${escribe[@]}"; do a+=(--bind "$d" "$d"); done
# La casa queda de solo lectura: escribir en ella da error en vez de perderse en silencio.
a+=(--remount-ro "$real"); [ "$casa" = "$real" ] || a+=(--remount-ro "$casa")
a+=(--unshare-user --unshare-pid --unshare-ipc --unshare-uts --unshare-cgroup-try --die-with-parent --new-session)
a+=(--clearenv --setenv HOME "$casa" --setenv PATH "$PATH" --setenv USER "$(id -un)" --setenv LOGNAME "$(id -un)"
	--setenv LANG "${LANG:-C.UTF-8}" --setenv TERM "${TERM:-dumb}" --setenv SHELL /bin/bash --setenv TMPDIR /tmp --setenv JAULA 1)
exec bwrap "${a[@]}" ${red[@]+"${red[@]}"} ${vars[@]+"${vars[@]}"} --chdir "$aqui" -- "$@"
