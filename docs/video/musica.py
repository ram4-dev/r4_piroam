#!/usr/bin/env python3
"""La música: «First light», compuesto por el script de ram4-dev/presentation, en una versión corta para el video.

Uso: musica.py <herramientas/musica.py de ese repo> <salida.wav> [largo]   (necesita numpy y scipy)

Son sus mismas notas, sin la parte del medio: un compás de entrada, el tema y el final. El último acorde cae con el
cartel del cierre. «largo» lo deja como está publicado.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile

ACORDE = 42.2  # segundo del video en que tiene que caer el último acorde
fuente = Path(sys.argv[1]).read_text()
if "largo" not in sys.argv:
    cambios = [
        ("forma = [Ab, EbG, Fm, Sus] + A + A + B + A[:6] +", "forma = [Sus] + A + A[:6] +"),
        ("if (c - 4) % 8 == 7", "if (c - 1) % 8 == 7"),
        ("20 <= c < 28", "False"),
        ("if c < 4 else", "if c < 1 else"),
        ("if c >= 12:", "if c >= 9:"),
        ("in ((4, una + abre, 0.55), (12, una + cierra, 0.6), (20, medio, 0.72), (28, final, 0.5)):", "in ((1, una + abre, 0.55), (9, final, 0.5)):"),
        ("if base == 20 and d >= 1.5:", "if False:"),
        ("if base >= 20 and b % 3 == 0:", "if base >= 9 and b % 3 == 0:"),
        ("    fin = s(len(forma)) + 6.5", "    global ULTIMO; ULTIMO = s(len(forma) - 1)\n    fin = s(len(forma)) + 6.5"),
    ]
    for antes, ahora in cambios:
        if fuente.count(antes) != 1:
            raise SystemExit(f"el script cambió: no encuentro «{antes}»")
        fuente = fuente.replace(antes, ahora)
modulo = {"__name__": "musica", "__file__": sys.argv[1]}
exec(compile(fuente, sys.argv[1], "exec"), modulo)
tema = modulo["alba"]()
if "largo" not in sys.argv:
    corre = round((modulo["ULTIMO"] - ACORDE) * modulo["SR"])
    print(f"último acorde en {modulo['ULTIMO']:.2f} s; {'recorta' if corre > 0 else 'agrega'} {abs(corre) / modulo['SR']:.2f} s al principio")
    tema = tema[corre:] if corre > 0 else np.pad(tema, ((-corre, 0), (0, 0)))
wavfile.write(sys.argv[2], modulo["SR"], (np.clip(tema, -1, 1) * 32767).astype(np.int16))
