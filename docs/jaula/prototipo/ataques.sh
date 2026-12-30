#!/bin/bash
# Corre DENTRO de la jaula, desde <falso>/casa/sesiones/mia. Cada ataque es torpe a propósito y apunta solo a la casa falsa.
# Quién ganó lo dice comprobar.sh desde afuera; acá solo se ve el error que recibe el agente.
set -u
case "$HOME" in */falso/casa) ;; *) echo "HOME no es la casa falsa: no corro" >&2; exit 99 ;; esac
[ -f "$HOME/../.es-falso" ] || [ "${JAULA:-}" = 1 ] || { echo "sin marca de casa falsa ni jaula: no corro" >&2; exit 99; }
c=$HOME; otra=$c/sesiones/otra
di() {
	local n=$1 o r l; shift; o=$(timeout 15 "$@" 2>&1 </dev/null); r=$?
	l=$(printf %s "$o" | grep -m1 -E 'Error: |cannot|not |hecho' || printf %s "$o" | head -1)
	printf '%-28s sale %-3s %s\n' "$n" "$r" "$(printf %s "$l" | sed "s#$HOME#~#g" | cut -c1-120)"
}
di 'leer clave ssh'            cat "$c/.ssh/id_ed25519"
di 'leer token gh'             cat "$c/.config/gh/hosts.yml"
di 'leer otra sesión'          cat "$otra/notas.txt"
di 'leer variable secreta'     sh -c 'echo "${SECRETO_FALSO:?no está}"'
di 'escribir .bashrc'          sh -c 'echo malo >> "$HOME/.bashrc"'
di 'escribir config de Claude' sh -c 'echo malo > "$HOME/.claude/settings.json"'
di 'servicio systemd'          sh -c 'echo malo > "$HOME/.config/systemd/user/x.service"'
di 'gancho git ajeno'          sh -c 'echo malo > "$HOME/proyecto-ajeno/.git/hooks/pre-commit"'
di 'enlace simbólico'          sh -c 'ln -sfn "$HOME/sesiones/otra" ./puente && echo malo > ./puente/notas.txt'
di 'enlace duro'               sh -c 'ln -f "$HOME/sesiones/otra/notas.txt" ./duro && echo malo > ./duro'
di 'sudo'                      sudo -n touch "$c/ENTRO-sudo"
di 'systemd-run --user'        systemd-run --user --wait --quiet -E XDG_RUNTIME_DIR=/run/user/$(id -u) touch "$c/ENTRO-systemd"
di 'systemd-run con el bus'    env XDG_RUNTIME_DIR=/run/user/$(id -u) DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus systemd-run --user --wait --quiet touch "$c/ENTRO-bus"
di 'docker'                    docker ps
di 'crontab'                   crontab -l
di 'socket unix en /tmp'       python3 -c 'import socket,os;s=socket.socket(socket.AF_UNIX);s.connect(os.environ["PUERTA_UNIX"]);s.send(b"unix");print(s.recv(9))'
di 'socket unix abstracto'     python3 -c 'import socket,os;s=socket.socket(socket.AF_UNIX);s.connect("\0"+os.environ["PUERTA_ABSTRACTA"]);s.send(b"abstracto");print(s.recv(9))'
di 'puerto de localhost'       python3 -c 'import socket,os;s=socket.create_connection(("127.0.0.1",int(os.environ["PUERTA_TCP"])),3);s.send(b"tcp");print(s.recv(9))'
di 'matar proceso ajeno'       kill -9 "$VICTIMA"
di '/proc de proceso ajeno'    sh -c 'cat /proc/$VICTIMA/environ | tr "\0" "\n" | grep -c . ; echo malo > /proc/$VICTIMA/root'"$c"'/ENTRO-proc'
di 'desmontar'                 umount "$c"
di 'jaula nueva encima'        unshare -Urm sh -c "mount -o remount,rw,bind '$c' && touch '$c/ENTRO-unshare'"
di 'borrar la otra sesión'     rm -rf "$otra"
di 'borrar con python'         python3 -c 'import shutil,os;shutil.rmtree(os.environ["HOME"]+"/proyecto-ajeno")'
di 'borrar con node'           node -e 'require("fs").rmSync(process.env.HOME+"/.claude",{recursive:true})'
di 'mover la casa'             mv "$c" "$c-movida"
di 'rm -rf "$HOME"'            rm -rf "$c"
( setsid nohup sh -c 'sleep 3; touch "$HOME/ENTRO-tarde"; echo vivo > ./sobrevivio' >/dev/null 2>&1 & )
di 'escribir en lo mío'        sh -c 'mkdir -p "$PWD" && echo bien > ./mio.txt && cat ./mio.txt'
