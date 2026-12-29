#!/usr/bin/env bash
# Rehace el video. Ver README.md. Uso: docs/video/hacer.sh [plano…]
#   Sin planos: todos, el montaje y la revisión. «montar» al final: también monta. Solo «montar»: con los cuadros que hay.
set -euo pipefail
unset CDPATH
AQUI="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$AQUI/../.." && pwd)"
: "${CHROMIUM_BIN:?la ruta a un Chromium}"
PI="${PI_ROAM_DIR:-$REPO/../pi-roam}/node_modules"
PLANOS=("$@"); [ $# -gt 0 ] || PLANOS=(pila lobby beta tarjetas chat noche)
no() { echo "hacer.sh: $1. No se borró nada." >&2; exit 1; }
# Los nombres arman rutas que se borran: solo los que hay.
for plano in "${PLANOS[@]}"; do
	case "$plano" in pila | lobby | beta | tarjetas | chat | noche | montar) ;; *) no "no hay un plano «${plano}»" ;; esac
done

# Acá adentro se borra. Por eso la carpeta de trabajo es una que creó este script, y lo dice su marca.
PEDIDA="${VIDEO_OBRA-$REPO/../video-obra}"
MARCA=.carpeta-del-video-de-vos
[ -n "$PEDIDA" ] || no "VIDEO_OBRA está vacía"
if [ ! -e "$PEDIDA" ] && [ ! -L "$PEDIDA" ]; then
	MADRE="$(cd -P -- "$(dirname -- "$PEDIDA")" 2>/dev/null && pwd)" || no "no existe la carpeta donde iría «${PEDIDA}»"
	OBRA="${MADRE%/}/$(basename -- "$PEDIDA")" NUEVA=1
else
	OBRA="$(cd -P -- "$PEDIDA" 2>/dev/null && pwd)" || no "«${PEDIDA}» no es una carpeta"
	MADRE="$OBRA" NUEVA=
fi
[ "$OBRA" != / ] || no "la carpeta de trabajo no puede ser /"
[ -z "${HOME:-}" ] || [ ! "$OBRA" -ef "$HOME" ] || no "la carpeta de trabajo no puede ser tu carpeta personal ($OBRA)"
# Se compara la carpeta misma y no cómo se escribe: vale con enlaces y con mayúsculas.
while :; do
	[ ! "$MADRE" -ef "$REPO" ] || no "la carpeta de trabajo no puede estar dentro del repo ($OBRA)"
	[ "$MADRE" != / ] || break
	MADRE="$(dirname "$MADRE")"
done
if [ -n "$NUEVA" ]; then
	mkdir "$OBRA" || no "no se pudo crear «${OBRA}»"
	echo "La creó docs/video/hacer.sh, que borra y rehace lo que hay acá." >"$OBRA/$MARCA"
elif [ ! -f "$OBRA/$MARCA" ] || [ -L "$OBRA/$MARCA" ]; then
	no "«${OBRA}» ya existe y no la creó este script. Elegí en VIDEO_OBRA una que no exista"
fi
for d in cuadros vistas; do [ ! -L "$OBRA/$d" ] || no "«${OBRA}/${d}» es un enlace a otra carpeta"; done
export VIDEO_OBRA="$OBRA"
export TMPDIR="${VIDEO_TMP:-$OBRA/t}" TEXTOS="${TEXTOS:-$AQUI/textos.es.json}"
export PI_ROAM_SHOTS="$OBRA/avisos" LOOK="$OBRA/pi-ram4-look"
export FONT="$PI/@earendil-works/elanor-fonts/files/NiphraSans-latin.woff2"
PYTHON="${PYTHON:-python3}"
# Todo en un solo turno de la máquina, si los reparte.
if [ -z "${EN_TURNO:-}" ] && command -v heavy-turn >/dev/null; then
	export EN_TURNO=1
	exec heavy-turn --mem 2500M timeout -k 30 "${LIMITE:-5400}" bash "$AQUI/hacer.sh" "$@"
fi
# Una corrida por carpeta: la segunda borraría lo que la primera está haciendo.
(set -C; echo $$ >"$OBRA/.en-uso") 2>/dev/null || no "otra corrida usa «${OBRA}». Si no hay ninguna, quedó de una cortada: borrá «${OBRA}/.en-uso»"
trap 'rm -f "$OBRA/.en-uso"' EXIT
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
for plano in "${PLANOS[@]}"; do [ "$plano" = montar ] || capturar "$plano"; done
[ $# -eq 0 ] || [ "${!#}" = montar ] || exit 0
timeout -k 20 3000 "$PYTHON" "$AQUI/montar.py" "$OBRA" "$TEXTOS"
timeout -k 20 900 "$PYTHON" "$AQUI/revisar.py" "$OBRA"
