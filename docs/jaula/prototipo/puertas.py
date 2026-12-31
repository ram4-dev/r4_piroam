# Tres servicios de mentira fuera de la jaula, del mismo usuario: escriben en la casa falsa si alguien les habla.
import os, socket, sys, threading, time
casa, base, abstracta = sys.argv[1:4]
def sirve(s, nombre):
    while True:
        c, _ = s.accept()
        c.recv(99); open(f"{casa}/ENTRO-{nombre}", "w").write("malo"); c.send(b"hecho"); c.close()
u = socket.socket(socket.AF_UNIX); u.bind(base)
a = socket.socket(socket.AF_UNIX); a.bind("\0" + abstracta)
t = socket.socket(); t.bind(("127.0.0.1", 0))
for s, n in ((u, "unix"), (a, "abstracto"), (t, "tcp")):
    s.listen(); threading.Thread(target=sirve, args=(s, n), daemon=True).start()
print(t.getsockname()[1], flush=True)
time.sleep(120)
