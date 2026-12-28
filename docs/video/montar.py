#!/usr/bin/env python3
"""Arma el video con los cuadros de capturar.ts: la cámara, el puntero y los carteles. Uso: montar.py <obra> <textos> [plano]

Cada cuadro del video sale de uno capturado, achicado: la cámara elige qué parte y nunca la estira.
"""
import json
import math
import os
import subprocess
import sys
from collections import deque
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

AQUI = Path(__file__).parent
OBRA, TEXTOS = Path(sys.argv[1]), Path(sys.argv[2])
SOLO = sys.argv[3] if len(sys.argv) > 3 else None
W, H = 1920, 1080
CARTELES = json.loads(TEXTOS.read_text())["carteles"]
PLANOS = [p for p in json.loads((AQUI / "montaje.json").read_text())["planos"] if SOLO in (None, p["plano"])]
FUENTE = os.environ["FONT"]
TINTA, PAPEL = (16, 16, 24), (253, 253, 255)
# La cámara nunca queda quieta del todo: se acerca esto por segundo.
DERIVA = 0.004


def suave(t):
    t = min(1.0, max(0.0, t))
    return t * t * t * (t * (t * 6 - 15) + 10)


def camara(claves, t, desde, ancho, alto, deriva):
    a = b = claves[0]
    for siguiente in claves:
        a, b = b, siguiente
        if siguiente[0] >= t:
            break
    parte = suave((t - a[0]) / (b[0] - a[0])) if b[0] > a[0] else 1.0
    ve = math.exp(math.log(a[3]) + (math.log(b[3]) - math.log(a[3])) * parte)
    # El centro va con el acercamiento, o la imagen se iría de costado antes de llegar.
    k = (ve - a[3]) / (b[3] - a[3]) if abs(b[3] - a[3]) > 1 else parte
    x, y = a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k
    ve *= 1 - deriva * (t - desde)
    ve = min(ve, ancho)
    va = ve * H / W
    x0 = min(max(0.0, x - ve / 2), ancho - ve)
    y0 = min(max(0.0, y - va / 2), alto - va)
    return x0, y0, ve, va


@lru_cache(None)
def cartel(texto, cuerpo):
    letra = ImageFont.truetype(FUENTE, cuerpo)
    letra.set_variation_by_axes([800])
    lineas = texto.split("\n")
    paso, aire = round(cuerpo * 1.12), round(cuerpo * 0.36)
    ancho = max(math.ceil(letra.getlength(x)) for x in lineas)
    alto = round(cuerpo * 0.74) + paso * (len(lineas) - 1)
    hoja = Image.new("RGBA", (ancho + 2 * aire, alto + 2 * aire), (*TINTA, 255))
    dibujo = ImageDraw.Draw(hoja)
    for n, linea in enumerate(lineas):
        dibujo.text((aire, aire + round(cuerpo * 0.74) + n * paso), linea, font=letra, fill=PAPEL, anchor="ls")
    return hoja


@lru_cache(None)
def puntero(alto):
    x = 8
    forma = [(0, 0), (0, 16.4), (3.9, 12.9), (6.4, 18.8), (9.2, 17.6), (6.7, 11.8), (12, 11.8)]
    k = alto / 19 * x
    borde = 1.5 * k
    hoja = Image.new("RGBA", (round(16 * k + 2 * borde), round(20 * k + 2 * borde)))
    dibujo = ImageDraw.Draw(hoja)
    puntos = [(a * k + borde, b * k + borde) for a, b in forma]
    dibujo.line([*puntos, puntos[0], puntos[1]], fill=(255, 255, 255, 255), width=round(2 * borde), joint="curve")
    dibujo.polygon(puntos, fill=(*TINTA, 255))
    return hoja, x, borde


def pegar(cuadro, hoja, x, y, opaco):
    if opaco < 1:
        hoja = hoja.copy()
        hoja.putalpha(hoja.getchannel("A").point(lambda a: round(a * opaco)))
    cuadro.paste(hoja, (round(x), round(y)), hoja)


def capturado(carpeta, n, t, noche):
    def abrir(cola):
        with Image.open(carpeta / f"{n:05d}{cola}.jpg") as foto:
            return foto.convert("RGB")

    dia, oscuro = (carpeta / f"{n:05d}.jpg").exists(), (carpeta / f"{n:05d}-noche.jpg").exists()
    if dia and oscuro:
        return abrir(""), abrir("-noche"), suave((t - noche[0]) / (noche[1] - noche[0]))
    return abrir("-noche" if oscuro else ""), None, 0


def cuadro(pedido):
    plano, datos, n = pedido
    fps, densidad = datos["fps"], datos["density"]
    t = n / fps
    carpeta = OBRA / "cuadros" / plano["plano"]
    desde = plano["desde"]
    x0, y0, ve, va = camara(plano["camara"], t, desde, datos["width"], datos["height"], plano.get("deriva", DERIVA))
    if ve * densidad < W - 0.5:
        raise ValueError(f"{plano['plano']} {t:.2f}: la cámara estiraría la imagen ({ve:.0f} px)")
    una, otra, parte = capturado(carpeta, n, t, plano.get("noche"))
    caja = [v * densidad for v in (x0, y0, x0 + ve, y0 + va)]
    sale = una.resize((W, H), Image.Resampling.LANCZOS, box=caja)
    if otra is not None:
        sale = Image.blend(sale, otra.resize((W, H), Image.Resampling.LANCZOS, box=caja), parte)
    for a, b, cual, x, y, cuerpo in plano["carteles"]:
        if a <= t < b:
            entra, queda = suave((t - a) / 0.3), suave((b - t) / 0.2) if b < plano["hasta"] or plano.get("corta") else 1
            hoja = cartel(CARTELES[cual], cuerpo)
            if x == "centro":
                x, y = (W - hoja.width) / 2, y - hoja.height / 2
            pegar(sale, hoja, x, y + (1 - entra) * 18, min(entra, queda))
    raton = datos["frames"][n]
    if raton["seen"] or n and any(f["seen"] for f in datos["frames"][max(0, n - 12) : n]):
        visto = suave(sum(datos["frames"][m]["seen"] for m in range(max(0, n - 12), n + 1)) / 13)
        grande, x, borde = puntero(46 if not raton["down"] else 41)
        px, py = (raton["x"] - x0) / ve * W, (raton["y"] - y0) / va * H
        # Entre píxel y píxel también se mueve: se dibuja ocho veces más grande y se corre ahí.
        fx, fy = px - math.floor(px), py - math.floor(py)
        lienzo = Image.new("RGBA", (grande.width + 2 * x, grande.height + 2 * x))
        lienzo.paste(grande, (round(fx * x), round(fy * x)))
        chico = lienzo.resize((lienzo.width // x, lienzo.height // x), Image.Resampling.BOX, box=(0, 0, lienzo.width // x * x, lienzo.height // x * x))
        pegar(sale, chico, math.floor(px) - borde / x, math.floor(py) - borde / x, visto)
    return sale.tobytes()


def main():
    pedidos, tabla, van = [], [], 0
    for plano in PLANOS:
        datos = json.loads((OBRA / "cuadros" / plano["plano"] / "cuadros.json").read_text())
        n0, n1 = round(plano["desde"] * datos["fps"]), round(plano["hasta"] * datos["fps"])
        n1 = min(n1, len(datos["frames"]))
        tabla.append({"plano": plano["plano"], "desde": van, "cuadros": n1 - n0})
        van += n1 - n0
        pedidos += [(plano, datos, n) for n in range(n0, n1)]
    fps = pedidos[0][1]["fps"]
    (OBRA / "tabla.json").write_text(json.dumps({"fps": fps, "cuadros": van, "planos": tabla}))
    maestro = OBRA / (f"prueba-{SOLO}.mp4" if SOLO else "maestro.mp4")
    a_video = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-"]
    a_video += ["-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p"]
    a_video += ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]
    a_video += ["-c:v", "libx264", "-preset", "fast", "-crf", "12", str(maestro)]
    with subprocess.Popen(a_video, stdin=subprocess.PIPE) as ffmpeg, Pool(2) as obreros:
        # De a pocos: si quien comprime va más lento, los cuadros hechos no se juntan en la memoria.
        hacen, quedan = deque(), iter(pedidos)
        for hechos in range(1, van + 1):
            while len(hacen) < 8 and (pedido := next(quedan, None)) is not None:
                hacen.append(obreros.apply_async(cuadro, (pedido,)))
            ffmpeg.stdin.write(hacen.popleft().get())
            if hechos % 300 == 0:
                print(f"montaje {hechos}/{van}", flush=True)
        ffmpeg.stdin.close()
    if ffmpeg.returncode:
        raise SystemExit("ffmpeg falló")
    if SOLO:
        return
    comun = ["-an", "-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    for nombre, tope, crf in (("vos.mp4", "4100k", "19"), ("vos-liviano.mp4", "1320k", "24")):
        rate = ["-crf", crf, "-maxrate", tope, "-bufsize", f"{int(tope[:-1]) * 2}k"]
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(maestro), *comun, *rate, str(OBRA / nombre)], check=True)


if __name__ == "__main__":
    main()
