#!/usr/bin/env python3
"""Arma el video con los cuadros de capturar.ts: la cámara, el puntero y los carteles. Uso: montar.py <obra> <textos> [plano | sonido]
«sonido» cambia el audio de los mp4 que ya están, sin tocar la imagen.

Cada cuadro del video sale de uno capturado, achicado: la cámara elige qué parte y nunca la estira.
"""
import json
import math
import os
import re
import subprocess
import sys
import wave
from collections import deque
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

AQUI = Path(__file__).parent
OBRA, TEXTOS = Path(sys.argv[1]), Path(sys.argv[2])
SOLO = sys.argv[3] if len(sys.argv) > 3 else None
SOLO_SONIDO = SOLO == "sonido"
SOLO = None if SOLO_SONIDO else SOLO
W, H = 1920, 1080
TODO = json.loads(TEXTOS.read_text())
CARTELES, VOZ = TODO["carteles"], TODO["voz"]
VOCES = Path(os.environ.get("VOCES", AQUI / "voz"))
MUSICA = Path(os.environ.get("MUSICA", OBRA / "musica.wav"))
MUESTRAS = 48000
# La música, en LUFS: cuando nadie habla y debajo de la voz, que está en -20.
MUSICA_SOLA, MUSICA_DEBAJO = -26, -35
PLANOS = [p for p in json.loads((AQUI / "montaje.json").read_text())["planos"] if SOLO in (None, p["plano"])]
FUENTE = os.environ["FONT"]
COLORES = {"tinta": (16, 16, 24), "papel": (253, 253, 255)}
TINTA = COLORES["tinta"]
# El fondo claro de Pi: el velo que aclara lo que está atrás.
VELO = (243, 238, 255)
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
def letra(cuerpo):
    fuente = ImageFont.truetype(FUENTE, cuerpo)
    fuente.set_variation_by_axes([800])
    return fuente


@lru_cache(None)
def palabra(texto, cuerpo, color):
    fuente = letra(cuerpo)
    hoja = Image.new("RGBA", (math.ceil(fuente.getlength(texto)) + 8, round(cuerpo * 1.4)), (*COLORES[color], 0))
    ImageDraw.Draw(hoja).text((4, cuerpo), texto, font=fuente, fill=(*COLORES[color], 255), anchor="ls")
    return hoja


def escribir(sale, letras, t):
    """Las palabras de una frase, directo sobre la imagen: cada una entra cuando se dice."""
    cuerpo, color = letras["cuerpo"], letras["color"]
    if "cartel" in letras:
        texto = CARTELES[letras["cartel"]]
        momentos = [letras["empieza"]] * len(texto.split())
    else:
        texto = letras["texto"]
        dichas = VOZ[letras["frase"]]["palabras"][letras["de"] : letras["a"]]
        momentos = [letras["empieza"] + cuando - 0.06 for _, cuando in dichas]
    if len(momentos) != len(texto.split()):
        raise ValueError(f"no coinciden las palabras de «{texto}» con las que se dicen")
    queda = suave((letras["hasta"] - t) / 0.18)
    fuente, espacio, n = letra(cuerpo), letra(cuerpo).getlength(" ") * 0.9, 0
    for renglon, linea in enumerate(texto.split("\n")):
        palabras = linea.split()
        x = letras["x"]
        if x == "centro":
            x = (W - sum(fuente.getlength(p) for p in palabras) - espacio * (len(palabras) - 1)) / 2
        y = letras["y"] + renglon * cuerpo * 1.02
        for p in palabras:
            entra = suave((t - momentos[n]) / 0.24)
            if entra > 0 and queda > 0:
                pegar(sale, palabra(p, cuerpo, color), x - 4, y - cuerpo * 0.26 + (1 - entra) * 14, min(entra, queda))
            x += fuente.getlength(p) + espacio
            n += 1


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
    if "velo" in plano:
        desde_velo, hasta_velo = plano["velo"]
        tapa = 0.9 * min(suave((t - desde_velo) / 0.45), suave((hasta_velo + 0.35 - t) / 0.45))
        if tapa > 0:
            sale = Image.blend(sale, Image.new("RGB", (W, H), VELO), tapa)
    for letras in plano["letras"]:
        escribir(sale, letras, t)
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


def onda(archivo, canales=1):
    pide = ["ffmpeg", "-v", "error", "-i", str(archivo), "-ar", str(MUESTRAS), "-ac", str(canales), "-f", "f32le", "-"]
    leida = np.frombuffer(subprocess.run(pide, capture_output=True, check=True).stdout, np.float32).copy()
    return leida if canales == 1 else leida.reshape(-1, canales)


def guardar(nombre, pista):
    with wave.open(str(OBRA / nombre), "wb") as sale:
        sale.setnchannels(2)
        sale.setsampwidth(2)
        sale.setframerate(MUESTRAS)
        sale.writeframes((np.clip(pista, -0.89, 0.89) * 32767).astype("<i2").tobytes())


def volumen(archivo):
    """En LUFS, como lo mide ffmpeg."""
    pide = ["ffmpeg", "-hide_banner", "-i", str(archivo), "-af", "ebur128", "-f", "null", "-"]
    dice = subprocess.run(pide, capture_output=True, text=True, check=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", dice)[-1])


def musica(total, tramos):
    """El tema, que baja antes de cada frase y vuelve despacio; entre frases seguidas se queda abajo."""
    if not MUSICA.exists():
        print(f"sin música: no está {MUSICA}")
        return np.zeros((round(total * MUESTRAS), 2), np.float32)
    n = round(total * MUESTRAS)
    tema = onda(MUSICA, 2)[:n]
    tema = np.pad(tema, ((0, n - len(tema)), (0, 0)))
    tema *= 10 ** ((MUSICA_SOLA - volumen(MUSICA)) / 20)
    t = np.arange(n) / MUESTRAS
    abajo = np.zeros(n)
    for desde, hasta in tramos:
        baja = np.clip((t - desde + 0.45) / 0.45, 0, 1)
        vuelve = np.clip((hasta + 0.6 - t) / 0.6, 0, 1)
        abajo = np.maximum(abajo, np.minimum(baja * baja * (3 - 2 * baja), vuelve * vuelve * (3 - 2 * vuelve)))
    tema *= (10 ** (abajo * (MUSICA_DEBAJO - MUSICA_SOLA) / 20))[:, None]
    entra, sale = np.clip(t / 1.5, 0, 1), np.clip((total - t) / 1.8, 0, 1)
    return (tema * (np.sin(entra * np.pi / 2) * np.sin(sale * np.pi / 2))[:, None]).astype(np.float32)


def sonido(total, clics, voces):
    """La voz, la música muy por debajo, un toque en cada clic y una brisa que apenas se oye."""
    azar = np.random.default_rng(164)
    pista = np.zeros(round(total * MUESTRAS) + MUESTRAS, np.float32)
    # Brisa: ruido con pocos agudos, que sube y baja despacio.
    crudo = np.fft.rfft(azar.standard_normal(len(pista)))
    f = np.fft.rfftfreq(len(pista), 1 / MUESTRAS)
    brisa = np.fft.irfft(crudo * (f / 120) / (1 + (f / 260) ** 2.2), len(pista))
    t = np.arange(len(pista)) / MUESTRAS
    brisa *= (0.75 + 0.25 * np.sin(t * 0.9)) * 0.0028 / brisa.std()
    pista += (brisa * np.clip(t / 0.6, 0, 1) * np.clip((total - t) / 1.2, 0, 1)).astype(np.float32)
    # Un clic: dos golpecitos cortos, el de apretar y el de soltar.
    largo = np.arange(round(0.03 * MUESTRAS)) / MUESTRAS
    golpe = np.sin(2 * np.pi * 1900 * largo) * np.exp(-largo * 420) + 0.5 * np.sin(2 * np.pi * 620 * largo) * np.exp(-largo * 260)
    for cuando, fuerza in clics:
        i = round(cuando * MUESTRAS)
        pista[i : i + len(golpe)] += (golpe * 0.07 * fuerza).astype(np.float32)
    if not VOCES.is_dir():
        print(f"sin voz: no están las frases en {VOCES}")
        voces = []
    tramos, sola = [], np.zeros(len(pista), np.float32)
    for cuando, frase, a, b in voces:
        habla = onda(VOCES / f"{frase}.mp3")
        habla = habla[round(a * MUESTRAS) : None if b is None else round(b * MUESTRAS)]
        borde = min(len(habla) // 4, round(0.02 * MUESTRAS))
        habla[:borde] *= np.linspace(0, 1, borde)
        habla[-borde:] *= np.linspace(1, 0, borde)
        i = round(cuando * MUESTRAS)
        sola[i : i + len(habla)] += habla[: len(sola) - i]
        tramos.append((cuando, cuando + len(habla) / MUESTRAS))
    n = round(total * MUESTRAS)
    abajo = musica(total, tramos)
    # Aparte, para medir cada una.
    guardar("solo-voz.wav", np.repeat(sola[:n, None], 2, 1))
    guardar("solo-musica.wav", abajo)
    (OBRA / "tramos.json").write_text(json.dumps(tramos))
    guardar("sonido.wav", (pista + sola)[:n, None] + abajo)


def main():
    pedidos, tabla, van, clics, voces = [], [], 0, [], []
    for plano in PLANOS:
        datos = json.loads((OBRA / "cuadros" / plano["plano"] / "cuadros.json").read_text())
        n0, n1 = round(plano["desde"] * datos["fps"]), round(plano["hasta"] * datos["fps"])
        n1 = min(n1, len(datos["frames"]))
        tabla.append({"plano": plano["plano"], "desde": van, "cuadros": n1 - n0})
        fps = datos["fps"]
        for n in range(max(1, n0), n1):
            antes, ahora = datos["frames"][n - 1]["down"], datos["frames"][n]["down"]
            if antes != ahora:
                clics.append(((van + n - n0) / fps, 1 if ahora else 0.6))
        for cuando, frase, *parte in plano["voz"]:
            voces.append((van / fps + cuando - plano["desde"], frase, *(parte or (0, None))))
        van += n1 - n0
        pedidos += [(plano, datos, n) for n in range(n0, n1)]
    fps = pedidos[0][1]["fps"]
    (OBRA / "tabla.json").write_text(json.dumps({"fps": fps, "cuadros": van, "planos": tabla}))
    sonido(van / fps, clics, voces)
    if SOLO_SONIDO:
        for nombre in ("vos-voz.mp4", "vos-voz-liviano.mp4"):
            nuevo = OBRA / f"nuevo-{nombre}"
            entra = ["-i", str(OBRA / nombre), "-i", str(OBRA / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy"]
            subprocess.run(["ffmpeg", "-v", "error", "-y", *entra, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(nuevo)], check=True)
            nuevo.replace(OBRA / nombre)
        return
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
    comun = ["-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "128k", "-shortest", "-c:v", "libx264", "-preset", "slow", "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    for nombre, tope, crf in (("vos-voz.mp4", "4100k", "19"), ("vos-voz-liviano.mp4", "1150k", "24")):
        rate = ["-crf", crf, "-maxrate", tope, "-bufsize", f"{int(tope[:-1]) * 2}k"]
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(maestro), "-i", str(OBRA / "sonido.wav"), *comun, *rate, str(OBRA / nombre)], check=True)


if __name__ == "__main__":
    main()
