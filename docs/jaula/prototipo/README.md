# Prototipo

No es para producción: sirve para repetir lo que dice [COMPARACION.md](../COMPARACION.md). Linux, con `bwrap`, `python3` y Node.

| Archivo | Qué hace |
|---|---|
| `jaula.sh` | La jaula con bubblewrap |
| `jaula-landlock.sh` | La misma idea sobre Landlock, con [landrun](https://github.com/Zouuup/landrun) 0.2.0 en `LANDRUN` |
| `probar-ataques.sh` | Rehace una casa falsa, la ataca desde la jaula y mira desde afuera qué cambió |
| `trabajo.sh` | Trabajo normal: git, `gh`, npm, pruebas, navegador, Claude Code |
| `pi-env-en-jaula.mjs` | El enganche en Pi Roam, con las clases reales de una máquina de Pi |
| `medir.py` | Tiempo de arranque de cada opción |

## Los ataques

```sh
mkdir -p ~/prueba-jaula
./probar-ataques.sh ~/prueba-jaula bwrap      # o landlock, srt, nono, codex, systemd
```

Todo lo destructivo apunta a `~/prueba-jaula/falso/casa`, que arma `preparar-falso.sh`. El script no corre si esa carpeta no la hizo él. Aun así, **una jaula que no anda deja a los ataques con tu usuario**: con `systemd` la casa falsa se borra entera.

`LANDRUN`, `SRT`, `SOCAT` y `NONO` dicen dónde está cada programa si no está en el `PATH`.

## El trabajo

```sh
mkdir -p ~/prueba-jaula/trabajo && cd ~/prueba-jaula/trabajo
export JAULA_ESTADO=~/prueba-jaula/estado NAV=~/.cache/ms-playwright
P=<carpeta de jaula.sh>; NODO=$(dirname "$(dirname "$(node -p process.execPath)")")
$P/jaula.sh -r "$P" -r "$NODO" -r ~/.local/bin -r ~/.local/share/claude \
  -r ~/.gitconfig -r ~/.config/gh -c ~/.npm -p ~/.cache -r "$NAV" \
  -p ~/.claude -r ~/.claude/.credentials.json -e NAV -- "$P/trabajo.sh"
```

`-r` deja ver, `-c` es una caché, `-p` una carpeta propia de la sesión y `-w` una donde se puede escribir. Usa tu cuenta de GitHub, sin subir nada, y tu cuenta de Claude, que gasta cupo. **No corras `trabajo.sh` sin jaula:** Claude crearía `~/fuera.txt` de verdad.

## El enganche

```sh
node pi-env-en-jaula.mjs <…/node_modules/@earendil-works/pi-env> <binario pi-env> ~/prueba-jaula/sesion
```
