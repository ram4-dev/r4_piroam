#!/bin/sh
# En qué espera Pi mientras se abre una sesión. Solo lee /proc: no toca Pi ni sus datos.
#   sh mirar-apertura.sh [segundos, 600] > apertura.txt
# Cada segundo, una línea del servidor y de cada proceso de sesión nacido hace menos de 15 minutos. Estado: R usa CPU,
# D espera al disco, S espera otra cosa. La cpu, los fallos (páginas traídas del disco) y los KB leídos y escritos son
# desde que nació. Cada 10 segundos, cuánto esperó el equipo entero por CPU, disco y memoria.
left=${1:-600} hz=$(getconf CLK_TCK) n=0
of() { grep -laE "pi-roam/dist/$1" /proc/[0-9]*/cmdline 2>/dev/null; }
# $1 qué es, $2 su carpeta en /proc, $3 la edad máxima en segundos.
line() {
	{ read -r stat <"$2/stat"; } 2>/dev/null || return 0
	# Lo que solo nombra a Pi en sus argumentos no es Pi.
	case "$stat" in *"(node"* | *"(MainThread)"* | *"(pi"*) ;; *) return 0 ;; esac
	kind=$1 dir=$2 most=$3
	# Desde el estado: $1 estado, $10 fallos, $12 y $13 cpu, $20 cuándo nació.
	set -- ${stat##*) }
	age=$((up - ${20} / hz))
	[ "$age" -le "$most" ] || return 0
	echo "$now $kind ${dir#/proc/} edad=${age}s $1 cpu=$(((${12} + ${13}) * 1000 / hz))ms fallos=${10}" \
		"$(awk '/^read_bytes|^write_bytes/ { printf "%s%dKB ", $1, $2 / 1024 } /^VmSwap/ { printf "swap:%dMB", $2 / 1024 }' "$dir/io" "$dir/status" 2>/dev/null)" \
		"en=$(cat "$dir/wchan" 2>/dev/null)"
}
while [ "$n" -lt "$left" ]; do
	now=$(date -u +%T) up=$(cut -d. -f1 /proc/uptime)
	for file in $(of 'pi-roam\.js'); do line servidor "${file%/cmdline}" 999999999; done
	for file in $(of 'worker\.js'); do line sesion "${file%/cmdline}" 900; done
	if [ $((n % 10)) -eq 0 ]; then
		for what in cpu io memory; do echo "$now equipo $what $(head -1 "/proc/pressure/$what" 2>/dev/null)"; done
		echo "$now equipo $(grep -E '^(MemAvailable|SwapFree|Dirty|Writeback):' /proc/meminfo | tr -s ' \n' ' ')"
	fi
	n=$((n + 1))
	sleep 1
done
