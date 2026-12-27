"""Checks both real Linux computers through the bridge, exactly as the Egg uses them. Needs the finished setup.
    py -3.11 egg/linux/check.py            everything that takes about a minute
    py -3.11 egg/linux/check.py heavy      also Blender, a LAN game and freeze, restore, original
Nothing outside the two machines is changed. The addresses of this PC are only tried from inside, to prove that
they can NOT be reached."""
import json, queue, re, socket, struct, subprocess, sys, threading, time

sys.stdout.reconfigure(encoding="utf8", errors="replace")
COMMAND = ["wsl.exe", "-d", "LeoNia", "-u", "root", "--cd", "/", "--exec", "/opt/egg/bridge"]


class Line:
    def __init__(self):
        self.p = subprocess.Popen(COMMAND, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.n, self.wait, self.events, self.lock, self.log = 0, {}, [], threading.Lock(), []
        threading.Thread(target=self.read, daemon=True).start()
        threading.Thread(target=lambda: [self.log.append(x.decode("utf8", "replace").rstrip()) for x in self.p.stderr], daemon=True).start()

    def exactly(self, n):
        b = b""
        while len(b) < n:
            c = self.p.stdout.read(n - len(b))
            if not c:
                raise EOFError
            b += c
        return b

    def read(self):
        try:
            while True:
                m = json.loads(self.exactly(struct.unpack(">I", self.exactly(4))[0])); raw = self.exactly(m["bytes"]) if "bytes" in m else b""
                if "id" in m:
                    self.wait.pop(m["id"]).put((m, raw))
                else:
                    self.events.append((time.time(), m, raw))
        except (EOFError, ValueError, KeyError) as e:
            for q in list(self.wait.values()):
                q.put(({"ok": False, "why": "the line ended " + repr(e)}, b""))

    def ask(self, op, pc=None, raw=None, limit=90, **f):
        with self.lock:
            self.n += 1; q = queue.Queue(); self.wait[self.n] = q
            m = {"id": self.n, "op": op, **({"pc": pc} if pc else {}), **f, **({"bytes": len(raw)} if raw is not None else {})}
            j = json.dumps(m).encode(); self.p.stdin.write(struct.pack(">I", len(j)) + j + (raw or b"")); self.p.stdin.flush()
        t = time.time()
        try:
            a, b = q.get(timeout=limit)
        except queue.Empty:
            a, b = {"ok": False, "why": f"no answer within {limit} s"}, b""
        a["took"] = round(time.time() - t, 2); a["raw"] = b
        return a


bad, lock = [], threading.Lock()


def check(name, good, told=""):
    with lock:
        print(("  ok   " if good else "  FAIL ") + name + (f" · {told}" if told != "" else ""), flush=True)
        if not good:
            bad.append(name)


def pc_tests(b, n, other):
    run = lambda command, wait=20: b.ask("run", n, command=command, wait=wait)
    a = run("whoami; hostname; cat /etc/os-release | head -1; sudo id -u; nproc")
    check(f"{n}: own user, own name, Arch, sudo", a.get("done") and all(x in a.get("text", "") for x in (n + "\n", n + "-pc", "Arch Linux", "\n0\n")), a.get("why") or f"{a['took']} s")
    run("cd /drive/world && export EGG=works"); a = run("pwd; echo $EGG")
    check(f"{n}: the terminal keeps folder and variables", "/drive/world\nworks" in a.get("text", ""), a.get("text", "")[-60:].replace("\n", " | "))
    a = run("cd; false"); check(f"{n}: exit code is told", a.get("code") == 1, a.get("code"))
    a = b.ask("run", n, command="sleep 3; echo later", wait=1); job = a.get("job"); check(f"{n}: a long command goes on", a.get("done") is False and job, a.get("done"))
    time.sleep(3); a = b.ask("job", n, job=job); check(f"{n}: and its end is told later", a.get("done") and "later" in a.get("text", ""), a.get("code"))
    a = run("printf 'a=1\\nfor i in 1 2 3; do\\n  echo line $i\\ndone\\n' > x.sh\nbash x.sh\ncat <<'E'\nzëri ç 你好\nE"); check(f"{n}: several lines, other scripts", "line 3" in a.get("text", "") and "zëri ç 你好" in a.get("text", ""), a.get("code"))
    # what they must not reach: this PC, its networks, the other systems in WSL
    mine = sorted({i[4][0] for i in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)} | {"127.0.0.1", "10.255.255.254", "192.168.1.1", "100.100.100.100"})
    probe = "for a in " + " ".join(mine) + " 10.0.2.2 10.0.2.3 10.77.0.1; do for p in 22 80 135 445 1234 3000 18960; do timeout .4 bash -c \"</dev/tcp/$a/$p\" 2>/dev/null && [ $a != 127.0.0.1 ] && echo \"HIT\":$a:$p; done; done; echo probed"
    a = run(probe, 90); check(f"{n}: this PC and the home network are out of reach", a.get("done") and not re.findall(r"HIT:\d\S+", a.get("text", "")), " ".join(re.findall(r"HIT:\d\S+", a.get("text", ""))) or f"{len(mine) + 3} addresses, {a['took']} s")
    a = run("curl -s -o /dev/null -w '%{http_code}\\n' --max-time 12 https://archlinux.org/; getent hosts leo.lan nia.lan", 20); check(f"{n}: internet and names", "\n200\n" in a.get("text", "") and "10.77.0.3" in a.get("text", ""), f"{a['took']} s")
    a = run(f"ping -c 2 -i .2 {other}.lan | tail -2", 10); check(f"{n}: the other computer is in the same LAN", " 0% packet loss" in a.get("text", ""), a.get("text", "").strip().splitlines()[-2][:80] if a.get("text") else a.get("why"))
    # screen, mouse, keyboard
    a = b.ask("shot", n, width=1280, quality=80); check(f"{n}: a picture of the screen", a.get("ok") and a["raw"][:2] == b"\xff\xd8", f"{len(a['raw']) >> 10} KB, {a['took']} s")
    before = len([1 for _, m, _ in b.events if m.get("event") == "screen" and m["pc"] == n]); b.ask("watch", n, fps=4, width=640, quality=70)
    run("rm -f /drive/world/note.txt; clear", 5); a = b.ask("open", n, what="editor /drive/world/note.txt"); pad = a.get("window")
    check(f"{n}: a program opens by its plain name", a.get("ok") and pad and pad["program"] == "mousepad", a.get("why") or f"{pad and pad['title']}, {a['took']} s")
    if pad:
        b.ask("click", n, x=pad["x"] + pad["w"] // 2, y=pad["y"] + pad["h"] * 2 // 3)
        words = "Tungjatjeta! Përshëndetje ë ç Ë, 你好世界, straße, Ελλάδα, Привет, こんにちは.\nSecond line: a+b=(c*d)/2 {x[1]} \"q\" 'z' ~`|\\ @#$%^&*_<>?;:\n\tlast"
        a = b.ask("type", n, text=words, rate=0); fast = a["took"]; b.ask("key", n, keys="ctrl+s"); time.sleep(.7)
        a = b.ask("get", n, path="/drive/world/note.txt"); got = a["raw"].decode("utf8", "replace").strip(); check(f"{n}: typed in many languages, saved with the keyboard, read back", got == words, f"{len(words)} letters in {fast} s" + ("" if got == words else f", got {got!r}") if a.get("ok") else a.get("why"))
        t = time.time(); b.ask("type", n, text="0123456789", rate=20); check(f"{n}: typing at a chosen speed", .35 < time.time() - t < 1.6, f"{time.time() - t:.2f} s for 10 letters at 20 per second")
        b.ask("key", n, keys="a+shift", seconds=.7); b.ask("drag", n, **{"from": [pad["x"] + pad["w"] // 2, pad["y"] + 18], "to": [420, 300], "seconds": .4}); b.ask("key", n, keys="ctrl+s"); time.sleep(.3)
        rows = b.ask("windows", n).get("windows", []); now = next((w for w in rows if w["id"] == pad["id"]), None); check(f"{n}: a window is moved with the mouse", now and (abs(now["x"] - pad["x"]) > 20 or abs(now["y"] - pad["y"]) > 20), f"{pad['x']},{pad['y']} to {now and now['x']},{now and now['y']}")
        b.ask("close", n, window=pad["id"]); time.sleep(.5); check(f"{n}: and closed", pad["id"] not in [w["id"] for w in b.ask("windows", n).get("windows", [])])
    frames = [m for _, m, r in b.events if m.get("event") == "screen" and m["pc"] == n and r[:2] == b"\xff\xd8"][before:]; b.ask("watch", n, fps=0); check(f"{n}: live pictures only when something changed", 3 < len(frames) < 80, f"{len(frames)} pictures")
    data = bytes(range(256)) * 4096; b.ask("put", n, path="/drive/world/big.bin", raw=data); a = b.ask("get", n, path="/drive/world/big.bin"); check(f"{n}: a file goes in and out unchanged", a["raw"] == data, f"{len(a['raw']) >> 20} MB")
    a = b.ask("get", n, path="/etc/shadow"); check(f"{n}: only the drive is open for files", not a.get("ok"), a.get("why"))
    a = b.ask("put", n, path="/drive/../etc/x", raw=b"x"); check(f"{n}: and no way around", not a.get("ok"), a.get("why"))
    time.sleep(3); check(f"{n}: new things for the Egg are announced", any(m.get("event") == "change" and m["pc"] == n and m["path"].endswith("big.bin") for _, m, _ in b.events))
    a = b.ask("search", n, words="how to make a gear in blender python"); check(f"{n}: a real internet search in the visible browser", a.get("ok") and len(a["results"]) >= 3, a.get("why") or f"{a['engine']}, {len(a['results'])} results, {a['took']} s: {a['results'][0]['title'][:50]}")
    a = b.ask("read", n, url="https://wiki.archlinux.org/title/Blender"); check(f"{n}: reads a page", a.get("ok") and "Blender" in a.get("title", "") and len(a["text"]) > 1500, a.get("why") or f"{a['title'][:40]}, {len(a['text'])} letters, {a['more']} more, {len(a['links'])} links, {a['took']} s")
    a = b.ask("password", n, text="short"); check(f"{n}: a weak password is refused", not a.get("ok"), a.get("why"))
    a = b.ask("stats", n); check(f"{n}: numbers", a.get("ok") and a["memory"] < a["limit"], {k: a.get(k) for k in ("cpu", "memory", "limit", "diskUsed", "programs")} if a.get("ok") else a.get("why"))


def heavy(b, n):
    run = lambda command, wait=60: b.ask("run", n, command=command, wait=wait)
    a = run("cat > /drive/world/cup.py <<'E'\nimport bpy\nbpy.ops.wm.read_factory_settings(use_empty=True)\nbpy.ops.mesh.primitive_torus_add(major_radius=.05, minor_radius=.012)\nbpy.ops.export_scene.gltf(filepath='/drive/world/ring.glb')\nE\nblender -b -P /drive/world/cup.py 2>&1 | tail -2; ls -la /drive/world/ring.glb", 100)
    g = b.ask("get", n, path="/drive/world/ring.glb"); check(f"{n}: Blender makes a 3D file for the Egg", g["raw"][:4] == b"glTF", f"{len(g['raw']) >> 10} KB in {a['took']} s" if g.get("ok") else a.get("text", a.get("why", ""))[-300:])
    run("sudo pacman -Sy --noconfirm --needed cowsay | tail -1; echo keep > /drive/keep.txt; touch ~/gone.txt", 60)
    a = run("cowsay hi | tail -1; ls ~/gone.txt"); check(f"{n}: installs a program", a.get("code") == 0, a.get("text", "")[-80:].replace("\n", " | "))
    a = b.ask("freeze", n); check(f"{n}: freeze", a.get("ok") and a["frozen"] == 1, a.get("why") or f"{a['took']} s"); run("sudo rm -rf /usr/bin/python3 /etc/passwd ~/*; touch /drive/new.txt")
    a = b.ask("restore", n); check(f"{n}: restore after breaking it", a.get("ok"), a.get("why") or f"{a['took']} s"); a = run("cowsay back | tail -1; python3 -c 'print(6*7)'; ls /drive"); check(f"{n}: everything is back, the drive kept its files", all(x in a.get("text", "") for x in ("42", "keep.txt", "new.txt")), a.get("text", a.get("why", ""))[-80:].replace("\n", " | "))
    a = b.ask("original", n); check(f"{n}: back to the very first day", a.get("ok") and a["frozen"] == 0, a.get("why") or f"{a['took']} s"); a = run("command -v cowsay || echo not there; cat /drive/keep.txt"); check(f"{n}: the program is gone, the drive is not", "not there" in a.get("text", "") and "keep" in a.get("text", ""))
    b.ask("settings", n, internet=False); a = run("curl -s --max-time 4 https://archlinux.org/ | head -1; echo code ${PIPESTATUS[0]}", 12); check(f"{n}: internet can be switched off", "code 0" not in a.get("text", ""), a.get("text", "")[-60:].replace("\n", " | ")); b.ask("settings", n, internet=True)
    run("rm -rf /drive/world/* /drive/keep.txt /drive/new.txt")


if __name__ == "__main__":
    b = Line(); a = b.ask("hello", limit=40); check("the bridge answers", a.get("ok") and a["version"] == 1, a.get("why") or f"{a['took']} s"); began = time.time(); started = {}

    def both(job):
        t = [threading.Thread(target=job, args=x) for x in (("leo", "nia"), ("nia", "leo"))]; [x.start() for x in t]; [x.join() for x in t]
    try:
        both(lambda n, o: started.update({n: b.ask("start", n)}))
        for n, a in started.items():
            check(f"{n}: is on", a.get("ok"), a.get("why") or f"{a['took']} s")
        if all(a.get("ok") for a in started.values()):
            both(lambda n, o: pc_tests(b, n, o))
            if "heavy" in sys.argv:
                both(lambda n, o: heavy(b, n))
    finally:
        t = time.time(); b.p.stdin.close()
        try:
            b.p.wait(60)
        except subprocess.TimeoutExpired:
            b.p.kill()
        check("both switch off when the Egg closes", b.p.returncode == 0, f"{time.time() - t:.1f} s")
    print("\n".join(x for x in b.log if "Traceback" in x or "Error" in x or "failed" in x)[:2000])
    print(f"{'ALL GOOD' if not bad else str(len(bad)) + ' FAILED: ' + ', '.join(bad)} · {time.time() - began:.0f} s"); sys.exit(bool(bad))
