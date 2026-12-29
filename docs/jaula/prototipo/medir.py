# medir.py <veces> -- nombre=orden ... : milisegundos de cada orden (mediana y percentil 90), intercaladas para repartir la carga.
import shlex, statistics, subprocess, sys, time
n, ordenes = int(sys.argv[1]), [a.split("=", 1) for a in sys.argv[3:]]
t = {k: [] for k, _ in ordenes}
for _ in range(n):
    for k, o in ordenes:
        a = time.perf_counter()
        subprocess.run(shlex.split(o), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, timeout=30, check=True)
        t[k].append((time.perf_counter() - a) * 1000)
for k, v in t.items():
    print(f"{k:24} mediana {statistics.median(v):7.1f} ms   p90 {sorted(v)[int(len(v) * .9)]:7.1f} ms")
