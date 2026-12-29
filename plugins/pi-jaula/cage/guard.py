# Runs a program that can't reach the machine's own services: abstract sockets, and what listened on this machine, outside
# the cage, when it started. Landlock tells ports apart and not addresses, so those ports are closed on every host.
# guard.py <ports to leave open, by commas> <program> [args...]. Says on /run/jaula/guard what it could close.
import ctypes, os, re, struct, sys

ALWAYS = {22, 53, 80, 443}
libc = ctypes.CDLL(None, use_errno=True)


def call(number, *args):
    return libc.syscall(ctypes.c_long(number), *args)


def own():
    found = set()
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            for fd in os.listdir(f"/proc/{pid}/fd"):
                link = os.readlink(f"/proc/{pid}/fd/{fd}")
                if link.startswith("socket:["):
                    found.add(link[8:-1])
        except OSError:
            pass
    return found


def outside():
    mine, ports = own(), set()
    for name in ("tcp", "tcp6"):
        try:
            rows = open(f"/proc/net/{name}").read().splitlines()[1:]
        except OSError:
            continue
        for row in rows:
            at = row.split()
            if at[3] == "0A" and at[9] not in mine:
                ports.add(int(at[1].rsplit(":", 1)[1], 16))
    return ports


def close(left):
    abi = call(444, None, ctypes.c_size_t(0), ctypes.c_uint32(1))
    if abi < 4:
        return "none"
    scoped = 1 if abi >= 6 else 0
    rules = struct.pack("QQQ", 0, 2, scoped)[: 24 if scoped else 16]
    ruleset = call(444, rules, ctypes.c_size_t(len(rules)), ctypes.c_uint32(0))
    if ruleset < 0:
        return "none"
    shut = outside() - ALWAYS - left
    for name, value in os.environ.items():
        if name.lower().endswith("_proxy"):
            shut -= {int(port) for port in re.findall(r":(\d+)", value)}
    one = ctypes.create_string_buffer(16)
    for port in range(65536):
        if port not in shut:
            struct.pack_into("QQ", one, 0, 2, port)
            libc.syscall(445, ruleset, 2, one, 0)
    libc.prctl(38, 1, 0, 0, 0)
    if call(446, ctypes.c_int(ruleset), ctypes.c_uint32(0)) != 0:
        return "none"
    os.close(ruleset)
    return ("ports sockets " if scoped else "ports ") + ",".join(map(str, sorted(shut)))


said = close({int(port) for port in sys.argv[1].split(",") if port})
try:
    with open("/run/jaula/guard", "w") as file:
        file.write(said + "\n")
except OSError:
    pass
os.execvp(sys.argv[2], sys.argv[2:])
