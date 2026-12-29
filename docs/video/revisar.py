#!/usr/bin/env python3
"""Mira el video armado: cuadros repetidos, saltos, y uno por segundo para verlos. Uso: revisar.py <obra> [archivo]"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

OBRA = Path(sys.argv[1])
VIDEO = Path(sys.argv[2]) if len(sys.argv) > 2 else OBRA / "maestro.mp4"
if (OBRA / "vistas").is_symlink():
    raise SystemExit(f"revisar.py: «{OBRA / 'vistas'}» es un enlace a otra carpeta. No se borró nada.")
ANCHO, ALTO = 640, 360
tabla = json.loads((OBRA / "tabla.json").read_text())
cortes = {p["desde"] for p in tabla["planos"]}
# En grises y a un tercio: alcanza para ver si algo cambió, y cuánto.
lee = subprocess.Popen(
    ["ffmpeg", "-v", "error", "-i", str(VIDEO), "-vf", f"scale={ANCHO}:{ALTO}:flags=area,format=gray", "-f", "rawvideo", "-"],
    stdout=subprocess.PIPE,
)
antes, cambios = None, []
while len(crudo := lee.stdout.read(ANCHO * ALTO)) == ANCHO * ALTO:
    este = np.frombuffer(crudo, np.uint8).astype(np.int16)
    if antes is not None:
        cambios.append(float(np.abs(este - antes).mean()))
    antes = este
cambios = np.array(cambios)
iguales = [n + 1 for n, c in enumerate(cambios) if c < 0.02]
# Un salto: un cuadro que cambia mucho más que los de al lado, y no es un corte.
saltos = []
for n, c in enumerate(cambios):
    if n + 1 in cortes:
        continue
    cerca = np.r_[cambios[max(0, n - 6) : n], cambios[n + 1 : n + 7]]
    cerca = cerca[cerca < 25]
    if c > 3 and c > 3 * np.median(cerca):
        saltos.append((n + 1, round((n + 1) / tabla["fps"], 2), round(c, 1)))
print(f"{len(cambios) + 1} cuadros, {(len(cambios) + 1) / tabla['fps']:.2f} s, {tabla['fps']} por segundo")
print(f"iguales al anterior: {len(iguales)} {iguales[:20]}")
print(f"cambio entre cuadros: mediana {np.median(cambios):.2f}, mayor fuera de los cortes {max(c for n, c in enumerate(cambios) if n + 1 not in cortes):.1f} de 255")
print(f"cambios de golpe (cuadro, segundo, cuánto): {saltos}")
vistas = OBRA / "vistas"
vistas.mkdir(exist_ok=True)
# Solo las que nombra este script.
for viejo in vistas.glob("[0-9][0-9].jpg"):
    viejo.unlink()
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(VIDEO), "-vf", "fps=1:round=down,scale=960:-1", "-q:v", "3", str(vistas / "%02d.jpg")], check=True)
print(f"uno por segundo, en {vistas}")
