#!/usr/bin/env bash
# Rehace el video. Ver README.md. Uso: docs/video/hacer.sh [plano…]  
#   Sin planos: todos, el montaje y la revisión. «montar» al final: también monta. Solo «montar»: con los cuadros que hay.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$AQUI/../.." && pwd)"
: "${CHROMIUM_BIN:?la ruta a un Chromium}"
PI="${PI_ROAM_DIR:-$REPO/../pi-roam}/node_modules"
OBRA="${VIDEO_OBRA:-$REPO/../video-obra}"
export TMPDIR="${VIDEO_TMP:-$OBRA/t}" TEXTOS="${TEXTOS:-$AQUI/textos.es.json}"
export PI_ROAM_SHOTS="$OBRA/avisos" LOOK="$OBRA/pi-ram4-look"
export FONT="$PI/@earendil-works/elanor-fonts/files/NiphraSans-latin.woff2"
PYTHON="${PYTHON:-python3}"
# Todo en un solo turno de la máquina, si los reparte.
if [ -z "${EN_TURNO:-}" ] && command -v heavy-turn >/dev/null; then
	export EN_TURNO=1
	exec heavy-turn --mem 2500M timeout -k 30 "${LIMITE:-5400}" "$0" "$@"
fi
# En una Mac no hay `timeout`: el mismo límite, con lo que trae.
command -v timeout >/dev/null || timeout() {
	[ "$1" != -k ] || shift 2
	perl -e 'my $s = shift; my $p = fork; if (!$p) { setpgrp; exec @ARGV or exit 127 } $SIG{ALRM} = sub { kill TERM => -$p; sleep 20; kill KILL => -$p; exit 124 }; alarm $s; waitpid $p, 0; exit($? & 127 ? 1 : $? >> 8)' "$@"
}
mkdir -p "$OBRA" "$TMPDIR" "$OBRA/cuadros"

# Una copia de los plugins, con esto adentro: así usa sus pruebas y no los toca.
for p in pi-captains pi-ram4-look; do
	rm -rf "${OBRA:?}/$p"; mkdir -p "$OBRA/$p/node_modules"
	(cd "$REPO/plugins/$p" && tar cf - --exclude=node_modules .) | tar xf - -C "$OBRA/$p"
	ln -s "$PI/@earendil-works" "$OBRA/$p/node_modules/@earendil-works"
done
mkdir -p "$OBRA/pi-captains/test/video"
cp -r "$AQUI"/*.ts "$AQUI"/*.json "$AQUI"/reloj.js "$AQUI"/dibujos "$OBRA/pi-captains/test/video/"
# Detrás del chat el campo se dibuja 16 veces por segundo, para ahorrar batería. Acá, 60: mismo paso, más cuadros.
sed -i.antes 's/^const FRAME_MS = 60;$/const FRAME_MS = 0;/' "$OBRA/pi-captains/you-ground.tsx"
rm "$OBRA/pi-captains/you-ground.tsx.antes"
grep -q '^const FRAME_MS = 0;$' "$OBRA/pi-captains/you-ground.tsx"

capturar() {
	rm -rf "${OBRA:?}/cuadros/$1"
	(cd "$OBRA/pi-captains" && timeout -k 20 1800 node --disable-warning=ExperimentalWarning \
		--import @earendil-works/pi-roam/v1/testing/register test/video/capturar.ts "$1" "$OBRA/cuadros" ${SEGUNDOS:-})
}
PLANOS=("$@"); [ $# -gt 0 ] || PLANOS=(pila lobby beta tarjetas chat noche)
for plano in "${PLANOS[@]}"; do [ "$plano" = montar ] || capturar "$plano"; done
[ $# -eq 0 ] || [ "${!#}" = montar ] || exit 0
timeout -k 20 3000 "$PYTHON" "$AQUI/montar.py" "$OBRA" "$TEXTOS"
timeout -k 20 900 "$PYTHON" "$AQUI/revisar.py" "$OBRA"
