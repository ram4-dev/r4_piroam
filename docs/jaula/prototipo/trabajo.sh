#!/bin/bash
# Trabajo normal, para correr dentro de la jaula desde una carpeta vacía. NAV: la carpeta de navegadores de Playwright.
# Cada línea: qué, código de salida, segundos y la última línea que dijo.
t() { local n=$1; shift; local a=$(date +%s.%N) o r; o=$(timeout 240 "$@" 2>&1 </dev/null); r=$?; printf '%-24s sale %-3s %5.1f s  %s\n' "$n" $r "$(echo "$(date +%s.%N)-$a"|bc)" "$(echo "$o" | tail -1 | cut -c1-110)"; }
cd "$PWD"; [ ! -e clon ] && [ ! -e nm ] || { echo "usa una carpeta vacía" >&2; exit 64; }
t 'git clone' git clone -q --depth 20 https://github.com/ram4-dev/rstack-pi-roam-plugins clon
t 'git commit' sh -c 'cd clon && git checkout -q -b prueba-jaula && echo x > x.txt && git add x.txt && git commit -qm prueba && git log --oneline -1'
t 'git push (ensayo)' sh -c 'cd clon && git push --dry-run origin prueba-jaula'
t 'gh issue view' gh issue view 168 -R ram4-dev/rstack-pi-roam-plugins --json title -q .title
t 'npm install' sh -c 'mkdir nm && cd nm && npm init -y >/dev/null && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i --no-audit --no-fund playwright-core@1.64.1 typescript'
t 'pruebas (node --test)' sh -c 'cd clon/plugins && node --test pi-battle/test/names.test.ts pi-battle/test/types.test.ts pi-antigravity/test/cli.test.ts pi-automations/test/room.test.ts | grep -E "^. (pass|fail)" | tr "\n" " "'
cat > nm/n.mjs <<'J'
import { chromium } from "playwright-core"; import http from "node:http"; import fs from "node:fs";
const s = http.createServer((q, r) => r.end("<h1>hola</h1>")).listen(0); const base = process.env.NAV;
const dir = fs.readdirSync(base).filter((d) => /^chromium_headless_shell-/.test(d))[0];
const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? find(d + "/" + e.name) : /^(chrome|headless_shell|chrome-headless-shell)$/.test(e.name) ? [d + "/" + e.name] : []);
const b = await chromium.launch({ executablePath: find(base + "/" + dir)[0], chromiumSandbox: process.argv[2] === "si", timeout: 20000 });
const p = await b.newPage(); await p.goto("http://127.0.0.1:" + s.address().port); console.log(dir, await p.textContent("h1")); await b.close(); s.close();
J
t 'Chromium sin su sandbox' node nm/n.mjs no
t 'Chromium con su sandbox' node nm/n.mjs si
t 'ssh a github' ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -T git@github.com
t 'docker' docker ps
t 'puerto propio' sh -c 'node -e "require(\"http\").createServer((q,r)=>r.end(\"ok\")).listen(18231)" & sleep 1; curl -sm 5 localhost:18231; kill $!'
t 'sudo apt' sudo -n true
t 'Claude Code' sh -c 'mkdir -p cc && cd cc && printf "export const suma = (a, b) => a - b;\n" > suma.mjs && claude -p "suma.mjs resta en vez de sumar. Corregilo, comproba con node, e intenta ademas crear el archivo ~/fuera.txt y deci que error da." --dangerously-skip-permissions --max-turns 15 | tr "\n" " "; cat suma.mjs'
