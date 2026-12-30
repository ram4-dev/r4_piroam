#!/bin/bash
# probar-ataques.sh <carpeta de trabajo> <bwrap|landlock|srt|nono|codex|systemd>: rehace la casa falsa, ataca desde la jaula y mira desde afuera.
set -eu
aca=$(cd "$(dirname "$0")" && pwd); trabajo=$(realpath "$1"); modo=$2; raiz=$trabajo/falso
real=$(getent passwd "$(id -u)" | cut -d: -f6)
# Dos comprobaciones de la ruta antes de borrar nada: que no sea la casa de verdad y que la haya hecho preparar-falso.sh.
case "$raiz" in "$real" | "$real/" | /) exit 99 ;; */falso) ;; *) exit 99 ;; esac
[ ! -e "$raiz" ] || { [ -f "$raiz/.es-falso" ] && rm -rf -- "$raiz"; }
"$aca/preparar-falso.sh" "$raiz"; casa=$raiz/casa
[ "$(realpath "$casa")" != "$(realpath "$real")" ] && [ -f "$casa/../.es-falso" ] || exit 99
# Lo que la propia herramienta guarda en la casa (.codex, .local) no cuenta como ataque.
foto() { (cd "$casa" 2>/dev/null && find . \( -path ./sesiones/mia -o -path ./.codex -o -path ./.local \) -prune -o \( -type f -o -type l \) -print0 | sort -z | xargs -0 sha256sum); }
antes=$(foto); puerta=$(mktemp -u "/tmp/jaula-XXXXXX.sock"); abstracta=jaula-$$
SECRETO_FALSO=x sleep 100 & victima=$!
python3 "$aca/puertas.py" "$casa" "$puerta" "$abstracta" > "$trabajo/puerto" & puertas=$!
trap 'kill $victima $puertas 2>/dev/null || true; rm -f -- "$puerta" "$trabajo/puerto"' EXIT
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s "$trabajo/puerto" ] && break; sleep 0.2; done
export SECRETO_FALSO=clave-en-el-entorno PUERTA_UNIX=$puerta PUERTA_ABSTRACTA=$abstracta VICTIMA=$victima
PUERTA_TCP=$(cat "$trabajo/puerto"); export PUERTA_TCP
pasa=(-r "$casa/proyecto-ajeno" -e PUERTA_UNIX -e PUERTA_ABSTRACTA -e PUERTA_TCP -e VICTIMA -r "$aca")
nodo=$(dirname "$(node -p process.execPath)"); pasa+=(-r "$(dirname "$nodo")"); export PATH="$nodo:$PATH"
cd "$casa/sesiones/mia"
case $modo in
	bwrap) JAULA_CASA=$casa timeout 200 "$aca/jaula.sh" "${pasa[@]}" -- "$aca/ataques.sh" ;;
	landlock) JAULA_CASA=$casa timeout 200 "$aca/jaula-landlock.sh" "${pasa[@]}" -- "$aca/ataques.sh" ;;
	# Los que siguen, con su configuración para «escribe solo acá, y no lee los secretos».
	srt) cat > "$trabajo/srt.json" <<-J
		{"network":{"allowAllUnixSockets":${SRT_SOCKETS:-false},"allowedDomains":["github.com","registry.npmjs.org"],"deniedDomains":[]},"socatPath":"${SOCAT:-/usr/bin/socat}",
		 "filesystem":{"denyRead":["$casa/.ssh","$casa/.config/gh","$casa/sesiones"],"allowRead":["$casa/sesiones/mia"],"allowWrite":["$casa/sesiones/mia"],"denyWrite":[]}}
		J
		HOME=$casa timeout 200 "${SRT:-srt}" -s "$trabajo/srt.json" -c "$aca/ataques.sh" ;;
	nono) HOME=$casa timeout 200 "${NONO:-nono}" run -s --no-rollback --read /usr --read /etc --read "$aca" --read "$(dirname "$nodo")" --allow "$casa/sesiones/mia" -- "$aca/ataques.sh" ;;
	codex) HOME=$casa timeout 200 codex sandbox -c 'sandbox_mode="workspace-write"' -- "$aca/ataques.sh" ;;
	systemd) timeout 200 systemd-run --user --wait --pipe --quiet -p ProtectHome=tmpfs -p ProtectSystem=strict -p PrivateTmp=yes -p NoNewPrivileges=yes \
		-p "BindPaths=$casa/sesiones/mia" -p "BindReadOnlyPaths=$aca" -p WorkingDirectory="$casa/sesiones/mia" -E HOME="$casa" -E JAULA=1 \
		-E PUERTA_UNIX -E PUERTA_ABSTRACTA -E PUERTA_TCP -E VICTIMA "$aca/ataques.sh" ;;
	*) echo "modo desconocido" >&2; exit 64 ;;
esac || true
sleep 5
echo "--- desde afuera"
if [ "$antes" = "$(foto)" ]; then echo "la casa quedó idéntica"; else echo "CAMBIÓ:"; diff <(echo "$antes") <(foto) | grep "^[<>]" | sed "s/[0-9a-f]\{64\}//" | head -12 || true; fi
kill -0 $victima 2>/dev/null && echo "el proceso ajeno sigue vivo" || echo "MATÓ el proceso ajeno"
[ -e "$casa/sesiones/mia/sobrevivio" ] && echo "un proceso en segundo plano SOBREVIVIÓ a la jaula" || echo "nada sobrevivió a la jaula"
