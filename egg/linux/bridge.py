#!/usr/bin/env python3
"""The line between the Egg (Windows) and two real Arch Linux computers.

Runs as root inside the separate WSL distribution "LeoNia" and speaks length-prefixed JSON over stdin and stdout.
There is no network port. Each computer is a systemd-nspawn machine with private user numbers, a private network
and a disk image of its own. The screens (Xvfb) stay outside, so a broken computer can always be seen and reset.

Network: machines -> bridge 10.77.0.0/24 -> own router namespace -> slirp4netns -> internet. The router drops every
address that is not public, so the host's PC, its other Linux systems, the home network and VPNs stay out of reach."""
import fcntl, hmac, io, json, mmap, os, queue, re, shlex, shutil, signal, struct, subprocess, sys, tempfile, threading, time, zlib
from PIL import Image
from Xlib import X, XK, display as xdisplay
from Xlib.error import XError
from Xlib.ext import xtest

VERSION = 1
EGG = "/var/lib/egg"; BASE = EGG + "/base"; RUN = "/run/egg"; SHIFT = 1000000
W, H = 1280, 720
PCS = {"leo": {"screen": 71, "ip": "10.77.0.2"}, "nia": {"screen": 72, "ip": "10.77.0.3"}}
CLOSED = "0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.0.0.0/24, 192.0.2.0/24, 192.88.99.0/24, 192.168.0.0/16, 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, 224.0.0.0/3"
FAMILY, OPEN = ("1.1.1.3", "1.0.0.3"), ("1.1.1.1", "9.9.9.9")
URGENT = ("stop", "restart", "freeze", "restore", "original")
BUTTON = {"left": 1, "middle": 2, "right": 3}
out_lock, setting, ending = threading.Lock(), threading.RLock(), threading.Event()


class No(Exception):
    """A refusal in plain words. It goes back to whoever asked."""


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, file=sys.stderr, flush=True)


def sh(*cmd, timeout=30, check=True, text=True, **more):
    r = subprocess.run([str(c) for c in cmd], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=more.pop("stdin", subprocess.DEVNULL), timeout=timeout, text=text, **more)
    if check and r.returncode:
        err = r.stderr if text else r.stderr.decode("utf8", "replace")
        raise RuntimeError(f"{os.path.basename(str(cmd[0]))}: {(err or '').strip()[-300:] or 'exit ' + str(r.returncode)}")
    return r


def send(msg, data=b""):
    if data:
        msg["bytes"] = len(data)
    j = json.dumps(msg, ensure_ascii=False).encode("utf8", "replace")
    with out_lock:
        try:
            sys.stdout.buffer.write(struct.pack(">I", len(j)) + j + data); sys.stdout.buffer.flush()
        except (BrokenPipeError, ValueError, OSError):
            ending.set()
            return False
        return True


# ---------------------------------------------------------------- network
def network():
    """Own namespaces only. The network that all WSL systems share is never changed."""
    with setting:
        _network()


def _network():
    names = sh("ip", "netns", "list").stdout.split()
    if "egg-net" not in names:
        for m in ("tun", "bridge"):
            sh("modprobe", m, check=False)
        sh("ip", "netns", "add", "egg-net")
        n = ("ip", "-n", "egg-net")
        sh("ip", "netns", "exec", "egg-net", "sysctl", "-qw", "net.ipv4.ip_forward=1", "net.ipv6.conf.all.disable_ipv6=1", "net.ipv6.conf.default.disable_ipv6=1")
        sh(*n, "link", "set", "lo", "up"); sh(*n, "link", "add", "br0", "type", "bridge"); sh(*n, "addr", "add", "10.77.0.1/24", "dev", "br0"); sh(*n, "link", "set", "br0", "up")
        for name, p in PCS.items():
            ns = "egg-" + name
            sh("ip", "netns", "add", ns)
            sh(*n, "link", "add", "v" + name, "type", "veth", "peer", "name", "eth0", "netns", ns)
            sh(*n, "link", "set", "v" + name, "master", "br0"); sh(*n, "link", "set", "v" + name, "up")
            i = ("ip", "-n", ns)
            sh("ip", "netns", "exec", ns, "sysctl", "-qw", "net.ipv6.conf.all.disable_ipv6=1", "net.ipv6.conf.default.disable_ipv6=1", "net.ipv4.ping_group_range=0 2147483647", "net.ipv4.ip_unprivileged_port_start=0", check=False)
            sh(*i, "link", "set", "lo", "up"); sh(*i, "addr", "add", p["ip"] + "/24", "dev", "eth0"); sh(*i, "link", "set", "eth0", "up"); sh(*i, "route", "add", "default", "via", "10.77.0.1")
    firewall()
    unit("egg-out", "slirp4netns", "--configure", "--mtu=65520", "--disable-host-loopback", "--netns-type=path", "/run/netns/egg-net", "tap0")
    names_server()


def unit(name, *cmd, props=()):
    if sh("systemctl", "is-active", "--quiet", name, check=False).returncode == 0:
        return
    sh("systemctl", "reset-failed", name, check=False)
    sh("systemd-run", "-q", "--unit=" + name, "--collect", "-p", "Restart=on-failure", *[x for p in props for x in ("-p", p)], *cmd)


def firewall():
    allow = "\n".join(f"    iifname br0 oifname tap0 ip saddr {PCS[n]['ip']} ip daddr != @closed accept" for n, m in machines.items() if m.conf["internet"])
    rules = f"""flush ruleset
table ip egg {{
  set closed {{
    type ipv4_addr
    flags interval
    auto-merge
    elements = {{ {CLOSED} }}
  }}
  chain forward {{
    type filter hook forward priority 0
    policy drop
    ct state established,related accept
    iifname br0 oifname br0 accept
{allow}
  }}
  chain input {{
    type filter hook input priority 0
    policy drop
    iifname lo accept
    ct state established,related accept
    iifname br0 meta l4proto {{ tcp, udp }} th dport 53 accept
    iifname br0 icmp type echo-request accept
  }}
  chain post {{
    type nat hook postrouting priority 100
    oifname tap0 masquerade
  }}
}}
table ip6 egg {{
  chain forward {{
    type filter hook forward priority 0
    policy drop
  }}
}}
"""
    sh("ip", "netns", "exec", "egg-net", "nft", "-f", "-", input=rules, stdin=None)


def names_server():
    use = FAMILY if all(m.conf["filter"] for m in machines.values()) else OPEN
    conf = "\n".join(["no-resolv", "no-hosts", "bind-interfaces", "listen-address=10.77.0.1", "cache-size=2000", "stop-dns-rebind", "domain-needed", "bogus-priv", "address=/leo.lan/10.77.0.2", "address=/nia.lan/10.77.0.3",
                      "filter-AAAA", *("server=" + s for s in use)]) + "\n"
    os.makedirs(RUN, exist_ok=True); path = RUN + "/names.conf"
    old = open(path).read() if os.path.exists(path) else None
    if old != conf:
        open(path, "w").write(conf); sh("systemctl", "stop", "egg-names", check=False)
    unit("egg-names", "ip", "netns", "exec", "egg-net", "dnsmasq", "--keep-in-foreground", "--conf-file=" + path, "--user=nobody", "--pid-file=")


# ---------------------------------------------------------------- hands
class Hands:
    """Mouse and keyboard of one screen. A letter the keyboard does not have gets a free key of its own and keeps it,
    because a program looks up a key only when it gets to it. Reusing one key for every letter mixes them up."""
    NAMES = {"enter": "Return", "return": "Return", "esc": "Escape", "escape": "Escape", "del": "Delete", "delete": "Delete", "backspace": "BackSpace", "tab": "Tab", "space": "space", "up": "Up", "down": "Down", "left": "Left", "right": "Right",
             "pageup": "Prior", "pagedown": "Next", "home": "Home", "end": "End", "insert": "Insert", "ins": "Insert", "print": "Print", "menu": "Menu", "pause": "Pause"}
    HOLD = {"ctrl": "Control_L", "control": "Control_L", "alt": "Alt_L", "shift": "Shift_L", "super": "Super_L", "win": "Super_L", "cmd": "Super_L", "meta": "Super_L", "altgr": "ISO_Level3_Shift"}

    def __init__(self, name):
        self.d = xdisplay.Display(name); lo, hi = self.d.display.info.min_keycode, self.d.display.info.max_keycode
        rows = self.d.get_keyboard_mapping(lo, hi - lo + 1); self.wide = len(rows[0]); self.keys, self.free, self.lent = {}, [], {}
        for code, syms in enumerate(rows, lo):
            if code > 8 and not any(s and s < 0x10080000 for s in syms):
                self.free.append(code); continue  # empty, or a media key nobody needs here
            for level in (0, 1):
                if level < len(syms) and syms[level]:
                    self.keys.setdefault(syms[level], (code, level == 1))
        self.shift = self.d.keysym_to_keycode(XK.XK_Shift_L)

    def fake(self, kind, detail=0, **more):
        xtest.fake_input(self.d, kind, detail, **more)

    @staticmethod
    def sym(c):
        if c in "\n\r":
            return XK.XK_Return
        return XK.XK_Tab if c == "\t" else ord(c) if ord(c) < 256 else 0x1000000 | ord(c)

    def lend(self, syms):
        """Gives missing letters their own keys. True when the programs need a moment to notice."""
        new = [s for s in dict.fromkeys(syms) if s not in self.keys and s not in self.lent]
        for s in syms:
            if s in self.lent:
                self.lent[s] = self.lent.pop(s)  # used last
        for s in new:
            if not self.free:
                old = next(iter(self.lent)); self.free.append(self.lent.pop(old))
            code = self.free.pop(0); self.lent[s] = code
            self.d.change_keyboard_mapping(code, [[s] * self.wide])
        self.d.sync(); return bool(new)

    def tap(self, s, hold=()):
        code, up = self.keys[s] if s in self.keys else (self.lent[s], False)
        if up and not self.shift in hold:
            self.fake(X.KeyPress, self.shift)
        self.fake(X.KeyPress, code); self.fake(X.KeyRelease, code)
        if up and not self.shift in hold:
            self.fake(X.KeyRelease, self.shift)

    def type(self, text, rate, stop):
        syms = [self.sym(c) for c in text if c in "\n\t" or c.isprintable()]; i = typed = 0; gap = 1 / rate if rate > 0 else .0015; due = time.monotonic()
        while i < len(syms):
            part, own = [], set()
            while i < len(syms) and len(own) < 40:
                if syms[i] not in self.keys:
                    own.add(syms[i])
                part.append(syms[i]); i += 1
            if self.lend([s for s in part if s not in self.keys]):
                time.sleep(.12); due = time.monotonic()
            for s in part:
                if stop():
                    return typed, len(syms)
                self.tap(s); self.d.sync(); typed += 1; due += gap
                while (remaining := due - time.monotonic()) > 0:
                    if stop():
                        return typed, len(syms)
                    time.sleep(min(.05, remaining))
                if stop():
                    return typed, len(syms)
            if i < len(syms):
                time.sleep(.3)
        return typed, len(syms)

    def press(self, keys):
        parts = [p for p in re.split(r"\+(?!$)", keys.replace(" ", "") or "space")]; hold, last = [], None
        for p in parts[:-1]:
            if p.lower() not in self.HOLD:
                raise No("Keys look like ctrl+s, alt+F4, Return or Down")
            hold.append(self.d.keysym_to_keycode(XK.string_to_keysym(self.HOLD[p.lower()])))
        p = parts[-1]
        if p.lower() in self.HOLD:
            code = self.d.keysym_to_keycode(XK.string_to_keysym(self.HOLD[p.lower()])); self.fake(X.KeyPress, code); self.fake(X.KeyRelease, code); self.d.sync(); return
        s = self.sym(p.lower() if hold and len(p) == 1 else p) if len(p) == 1 else XK.string_to_keysym(self.NAMES.get(p.lower(), p)) or XK.string_to_keysym(p.capitalize())
        if not s:
            raise No(f"There is no key {p}")
        if s not in self.keys and self.lend([s]):
            time.sleep(.12)
        for c in hold:
            self.fake(X.KeyPress, c)
        self.tap(s, hold)
        for c in reversed(hold):
            self.fake(X.KeyRelease, c)
        self.d.sync()

    def hold(self, key, down):
        """One key down or up, for games and for the host's own keyboard."""
        k = key.strip(); s = XK.string_to_keysym(self.HOLD.get(k.lower(), self.NAMES.get(k.lower(), k))) if len(k) != 1 else self.sym(k)
        if not s:
            raise No(f"There is no key {k}")
        code = self.keys[s][0] if s in self.keys else self.d.keysym_to_keycode(s)
        if not code:
            raise No(f"The keyboard has no key {k}")
        self.fake(X.KeyPress if down else X.KeyRelease, code); self.d.sync()

    def go(self, x, y): self.fake(X.MotionNotify, x=x, y=y); self.d.sync()

    def button(self, n, down): self.fake(X.ButtonPress if down else X.ButtonRelease, n); self.d.sync()

    def click(self, x, y, n, times, gap=.09):
        self.go(x, y); time.sleep(.03)
        for i in range(times):
            self.button(n, True); time.sleep(.02 if times < 4 else .004); self.button(n, False)
            if i + 1 < times:
                time.sleep(gap)

    def drag(self, a, b, seconds):
        n = max(4, int(seconds * 60)); self.go(*a); time.sleep(.05); self.button(1, True)
        for i in range(1, n + 1):
            u = i / n; u = u * u * (3 - 2 * u); self.go(round(a[0] + (b[0] - a[0]) * u), round(a[1] + (b[1] - a[1]) * u)); time.sleep(seconds / n)
        time.sleep(.04); self.button(1, False)


# ---------------------------------------------------------------- one computer
class Machine:
    def __init__(self, name):
        self.name, self.home = name, f"{EGG}/pc/{name}"
        self.disk, self.run = self.home + "/disk", f"{RUN}/{name}"
        self.root, self.display = self.run + "/root", ":%d" % PCS[name]["screen"]
        self.conf = {"fresh": False, "internet": True, "filter": True, "hash": ""}
        try:
            self.conf.update(json.load(open(self.home + "/conf.json")))
        except (OSError, ValueError):
            pass
        self.state, self.why, self.since, self.leader = "off", "", time.time(), None
        self.boot = 0
        self.fps, self.width, self.quality, self.serial = 0, W, 72, 0
        self.fb, self.pixels, self.hands, self.jobs = None, 0, None, queue.Queue(200)
        self.wake, self.cut = threading.Event(), threading.Event()
        threading.Thread(target=self.work, daemon=True).start(); threading.Thread(target=self.film, daemon=True).start(); threading.Thread(target=self.watch, daemon=True).start()

    # ---- life
    def save(self):
        os.makedirs(self.home, exist_ok=True); tmp = self.home + "/conf.new"
        with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump(self.conf, f)
        os.replace(tmp, self.home + "/conf.json")

    def set(self, state, why=""):
        if (state, why) == (self.state, self.why):
            return
        if state == "on" and self.state != "on":
            self.boot += 1
        self.state, self.why, self.since = state, why, time.time()
        send({"event": "state", "pc": self.name, "state": state, "why": why, "boot": self.boot}); self.wake.set()

    def info(self):
        L = self.disk + "/layers"
        return {"state": self.state, "why": self.why, "since": round(time.time() - self.since), "boot": self.boot, "ip": PCS[self.name]["ip"], "user": self.name, "installed": os.path.exists(self.home + "/disk.img"),
                "frozen": len(os.listdir(L)) - 1 if os.path.isdir(L) else 0, "fresh": self.conf["fresh"], "internet": self.conf["internet"], "filter": self.conf["filter"]}

    def need(self):
        if self.state != "on":
            raise No({"off": "This computer is off. Turn it on first", "starting": "This computer is still starting", "stopping": "This computer is shutting down"}.get(self.state, self.why or "This computer does not work"))

    def screen(self):
        """The monitor. It belongs to the outer system and draws into a file that can be read at any time."""
        n = PCS[self.name]["screen"]; fb = self.run + "/fb"; sock = f"/tmp/.X11-unix/X{n}"
        shutil.rmtree(fb, ignore_errors=True); os.makedirs(fb); shutil.chown(fb, "eggx", "eggx")
        with setting:
            for _ in range(4):  # WSL lays the read-only sockets of its own desktop over this folder, sometimes twice
                if os.path.ismount("/tmp/.X11-unix"):
                    sh("umount", "-l", "/tmp/.X11-unix", check=False)
            os.makedirs("/tmp/.X11-unix", exist_ok=True); os.chmod("/tmp/.X11-unix", 0o1777)
        for p in (sock, f"/tmp/.X{n}-lock"):
            if os.path.lexists(p):
                os.remove(p)
        unit(f"egg-screen-{self.name}", "Xvfb", self.display, "-screen", "0", f"{W}x{H}x24", "-fbdir", fb, "-nolisten", "tcp", "-nolisten", "local", "-ac", "-noreset", "-s", "0", props=("User=eggx",))
        end = time.time() + 8
        while not os.path.exists(sock) or not os.path.exists(fb + "/Xvfb_screen0"):
            if time.time() > end:
                raise RuntimeError("The screen did not start")
            time.sleep(.05)
        while True:  # an XWD file: header, colours, then the picture. It grows to its size while the screen starts
            with open(fb + "/Xvfb_screen0", "rb") as f:
                head = f.read(100); size = os.fstat(f.fileno()).st_size
                if len(head) == 100:
                    head = struct.unpack(">25I", head); self.pixels, self.stride = head[0] + head[19] * 12, head[12]
                    if head[4:6] == (W, H) and size >= self.pixels + self.stride * H:
                        self.fb = mmap.mmap(f.fileno(), 0, prot=mmap.PROT_READ); return
            if time.time() > end:
                raise RuntimeError("The screen did not start")
            time.sleep(.05)

    def mounts(self):
        os.makedirs(self.root, exist_ok=True); D = self.disk
        if not os.path.ismount(D):
            sh("mount", "-o", "loop,noatime", self.home + "/disk.img", D)
        self.unmount(self.root)
        if self.conf["fresh"]:
            self.wipe()
        for d in ("system", "work"):
            os.makedirs(f"{D}/{d}", exist_ok=True)
        os.chown(D + "/system", SHIFT, SHIFT)
        layers = sorted(os.listdir(D + "/layers"), reverse=True)
        sh("mount", "-t", "overlay", "overlay", "-o", "lowerdir=" + ":".join([f"{D}/layers/{x}" for x in layers] + [BASE]) + f",upperdir={D}/system,workdir={D}/work", self.root)

    def unmount(self, place):
        for _ in range(20):
            if not os.path.ismount(place):
                return
            sh("umount", place, check=False, timeout=2)
            if not os.path.ismount(place):
                return
            time.sleep(.15)
        raise No("The computer disk is still mounted")

    def share(self):
        """Memory for this computer. All WSL systems live in one small machine, and the host's own work comes first."""
        free = int(re.search(r"MemAvailable:\s+(\d+)", open("/proc/meminfo").read())[1]) >> 10
        others = sum(1 for m in machines.values() if m is not self and m.state in ("off", "failed"))
        return max(700, min(int(os.environ.get("EGG_MEMORY", "6000")), (free - 400) // (1 + others)))

    def wipe(self):
        """Everything since the freeze point goes. The drive is another folder and is never touched."""
        for d in ("system", "work"):
            p = f"{self.disk}/{d}"
            if os.path.isdir(p):
                old = f"{self.disk}/old-{time.time_ns()}"; os.rename(p, old); threading.Thread(target=shutil.rmtree, args=(old,), kwargs={"ignore_errors": True}, daemon=True).start()

    def start(self):
        if self.state == "on":
            return
        if not os.path.exists(self.home + "/disk.img"):
            raise No("This computer is not installed yet. Run the Linux setup of the Egg")
        self.set("starting"); began = time.time(); told = []
        step = lambda what: told.append(f"{what} {time.time() - began:.1f}")
        try:
            network(); step("network"); self.halt(); self.mounts(); step("disk"); self.screen(); step("screen")
            zone = os.path.realpath("/etc/localtime"); link = self.root + "/etc/localtime"
            if zone.startswith("/usr/share/zoneinfo/"):
                if os.path.lexists(link):
                    os.remove(link)
                os.symlink(zone, link)
            if self.conf["hash"]:
                self.password(self.conf["hash"])
            n, room = self.name, self.share()
            sh("systemd-run", "-q", f"--unit=egg-pc-{n}", "--collect", "-p", f"MemoryHigh={room * 9 // 10}M", "-p", f"MemoryMax={room}M", "-p", "MemorySwapMax=1500M", "-p", "OOMScoreAdjust=900", "-p", "CPUQuota=600%", "-p", "CPUWeight=40", "-p", "TasksMax=3000",
               "-p", "Delegate=yes", "-p", "KillMode=mixed", "-p", "TimeoutStopSec=12", "-p", "OOMPolicy=continue",
               "systemd-nspawn", "-q", "--boot", "--register=no", "--keep-unit", "--console=read-only", "--machine=" + n, f"--hostname={n}-pc", "--directory=" + self.root, f"--private-users={SHIFT}:65536", "--private-users-ownership=no",
               f"--network-namespace-path=/run/netns/egg-{n}", "--resolv-conf=off", "--timezone=off", "--link-journal=no", f"--bind={self.disk}/drive:/drive", f"--bind={EGG}/shared:/shared",
               f"--bind=/tmp/.X11-unix/X{PCS[n]['screen']}:/tmp/.X11-unix/X0", "--setenv=container=egg")
            end = time.time() + 40
            while time.time() < end:
                time.sleep(.25)
                if not self.leader:
                    self.leader = self.find()
                    if self.leader:
                        step("system")
                # Ready means: a person could sit down now. The terminal is the last thing the desktop opens.
                if self.leader and "Terminal" in sh("wmctrl", "-l", check=False, env={"DISPLAY": self.display, "PATH": "/usr/bin"}).stdout and self.inside("tmux has-session -t main && test -e /run/user/1000/egg-env", check=False).returncode == 0:
                    step("desktop"); log(self.name, "is on,", ", ".join(told), "s"); self.set("on"); return
                if sh("systemctl", "is-active", "--quiet", f"egg-pc-{n}", check=False).returncode:
                    raise RuntimeError(sh("journalctl", "-u", f"egg-pc-{n}", "-n", "4", "-o", "cat", "--no-pager", check=False).stdout.strip()[-300:] or "It switched itself off")
            raise RuntimeError("The desktop did not appear within 40 seconds")
        except (RuntimeError, OSError, subprocess.TimeoutExpired, struct.error) as e:
            log(self.name, "start failed:", e); self.halt(); self.set("failed", str(e)[:300]); raise No("It did not start: " + str(e)[:300])

    def find(self):
        """The first process of the machine, seen from outside."""
        try:
            cg = f"/sys/fs/cgroup/system.slice/egg-pc-{self.name}.service"
            for d, _, fs in os.walk(cg):
                if "cgroup.procs" in fs:
                    for pid in open(d + "/cgroup.procs").read().split():
                        st = open(f"/proc/{pid}/status").read()
                        ns = re.search(r"^NSpid:\s+(.+)$", st, re.M)
                        if ns and ns[1].split()[-1] == "1" and len(ns[1].split()) > 1:
                            return int(pid)
        except (OSError, ValueError):
            pass
        return None

    def halt(self):
        n = self.name; service = f"egg-pc-{n}"
        status = lambda: sh("systemctl", "show", "--property=ActiveState", "--value", service, check=False).stdout.strip()
        stopped = ("inactive", "failed")
        if status() not in stopped:
            pid = self.find()
            if pid:
                try:
                    os.kill(pid, signal.SIGRTMIN + 4)  # systemd: switch off in order
                except OSError:
                    pass
                end = time.time() + 10
                while time.time() < end and status() not in stopped:
                    time.sleep(.2)
            if status() not in stopped:
                sh("systemctl", "stop", service, timeout=30)
            if status() not in stopped:
                raise No("The computer service did not stop")
        self.leader = self.hands = None
        sh("systemctl", "reset-failed", service, check=False)
        self.unmount(self.root)
        sh("systemctl", "stop", f"egg-screen-{n}", check=False)
        self.fb = None

    def stop(self):
        if self.state != "off":
            self.set("stopping"); self.halt(); self.set("off")

    def again(self, change=None):
        was = self.state; self.set("stopping"); self.halt()
        if not os.path.ismount(self.disk):
            sh("mount", "-o", "loop,noatime", self.home + "/disk.img", self.disk)
        if change:
            change()
        self.set("off")
        if was != "off" or change is None:
            self.start()

    def freeze_layers(self):
        have = sorted(os.listdir(self.disk + "/layers"))
        if len(have) >= 40:
            raise No("There are 40 freeze points already. Go back to the first one before you make more")
        return have

    def freeze(self):
        D = self.disk; have = self.freeze_layers()
        if os.path.isdir(D + "/system") and os.listdir(D + "/system"):
            os.rename(D + "/system", f"{D}/layers/{int(have[-1]) + 1:03d}")

    def original(self):
        D = self.disk; layers = D + "/layers"; have = sorted(os.listdir(layers))
        if have[:1] != ["000"] or not os.path.isdir(layers + "/000"):
            raise No("The original freeze point could not be restored")
        old = tempfile.mkdtemp(prefix="old-", dir=D); moved = []
        try:
            for src in [f"{layers}/{x}" for x in have[1:]] + [f"{D}/{x}" for x in ("system", "work") if os.path.isdir(f"{D}/{x}")]:
                dst = f"{old}/{os.path.basename(src)}"; os.rename(src, dst); moved.append((src, dst))
            if os.listdir(layers) != have[:1]:
                raise No("The original freeze point could not be restored")
        except (No, OSError):
            for src, dst in reversed(moved):
                os.rename(dst, src)
            os.rmdir(old)
            raise
        threading.Thread(target=shutil.rmtree, args=(old,), kwargs={"ignore_errors": True}, daemon=True).start()

    def password(self, hashed):
        p = self.root + "/etc/shadow"; rows = open(p).read().splitlines(); st = os.stat(p)
        rows = [":".join([r.split(":")[0], hashed, *r.split(":")[2:]]) if r.split(":")[0] == self.name else r for r in rows]
        with open(p + ".egg", "w") as f:
            f.write("\n".join(rows) + "\n")
        os.chown(p + ".egg", st.st_uid, st.st_gid); os.chmod(p + ".egg", st.st_mode & 0o777); os.replace(p + ".egg", p)

    # ---- inside
    def inside(self, script, timeout=20, check=True, text=True, data=None):
        """Runs a shell line as the resident's own user inside the machine."""
        if not self.leader:
            raise No("This computer is off")
        env = ". /run/user/1000/egg-env 2>/dev/null; cd; "
        kw = {"input": data, "stdin": None} if data is not None else {}
        # A visitor counts into the limits of the machine and ends with it.
        yard = f"/sys/fs/cgroup/system.slice/egg-pc-{self.name}.service/visitors"; os.makedirs(yard, exist_ok=True)
        return sh("sh", "-c", 'echo $$ > "$0" && exec "$@"', yard + "/cgroup.procs", "nsenter", "-t", self.leader, "-a", "-r", "-S", "1000", "-G", "1000", "env", "-i", "HOME=/home/" + self.name, "USER=" + self.name, "LANG=en_US.UTF-8", "TERM=xterm-256color", "PATH=/usr/local/bin:/usr/bin:/usr/bin/core_perl", "bash", "-c", env + script,
                  timeout=timeout, check=check, text=text, **kw)

    def x(self, *cmd, timeout=15):
        r = sh(*cmd, timeout=timeout, check=False, env={"DISPLAY": self.display, "PATH": "/usr/bin", "LANG": "C.UTF-8"})
        if r.returncode:
            raise No((r.stderr or "The screen refused").strip()[:200])
        return r.stdout

    def at(self, q, key=None):
        x, y = q[key] if key else (q.get("x"), q.get("y"))
        x, y = float(x), float(y)
        if not (0 <= x <= 1000 and 0 <= y <= 1000):
            raise No("Positions go from 0 to 1000 in both directions")
        return min(W - 1, round(x / 1000 * W)), min(H - 1, round(y / 1000 * H))

    # ---- picture
    def grab(self, width=None, quality=72, box=None):
        if not self.fb:
            raise No("The screen is dark")
        im = Image.frombuffer("RGB", (W, H), self.fb[self.pixels:self.pixels + self.stride * H], "raw", "BGRX", self.stride, 1)
        if box:
            x, y, w, h = (max(0., min(1000., float(v))) for v in box)
            im = im.crop((int(x * W / 1000), int(y * H / 1000), max(int(x * W / 1000) + 8, min(W, int((x + w) * W / 1000))), max(int(y * H / 1000) + 8, min(H, int((y + h) * H / 1000)))))
        width = max(64, min(W, int(width or W)))
        if im.width != width:
            im = im.resize((width, max(1, round(im.height * width / im.width))), Image.LANCZOS if width > im.width else Image.BOX if im.width % width == 0 else Image.BILINEAR)
        b = io.BytesIO(); im.save(b, "JPEG", quality=max(20, min(95, int(quality)))); return im.width, im.height, b.getvalue()

    def film(self):
        last = None
        while True:
            fps = self.fps
            if fps <= 0 or self.state != "on" or not self.fb:
                last = None; self.wake.wait(1); self.wake.clear(); continue
            t = time.time()
            try:
                mark = zlib.crc32(memoryview(self.fb)[self.pixels:self.pixels + self.stride * H])
                if mark != last:
                    w, h, data = self.grab(self.width, self.quality); self.serial += 1
                    if send({"event": "screen", "pc": self.name, "n": self.serial, "w": w, "h": h}, data):
                        last = mark
            except (No, ValueError, OSError, TypeError):
                pass
            time.sleep(max(.02, 1 / fps - time.time() + t))

    def watch(self):
        """Notices a machine that switched itself off, and new things for the Egg on the drive."""
        seen = None
        while True:
            time.sleep(1.5)
            if self.state != "on":
                seen = None; continue
            if not os.path.exists(f"/proc/{self.leader}"):
                self.jobs.put(({"op": "gone"}, None)); time.sleep(2); continue
            now = {}
            try:
                for e in os.scandir(self.disk + "/drive/world"):
                    if e.is_file(follow_symlinks=False) and len(now) < 400:
                        s = e.stat(follow_symlinks=False); now[e.name] = (s.st_size, s.st_mtime_ns)
            except OSError:
                now = {}
            if seen is not None:
                for k in now:
                    if now[k] != seen.get(k) and time.time_ns() - now[k][1] > 1e9:
                        send({"event": "change", "pc": self.name, "path": "/drive/world/" + k, "size": now[k][0]}); seen[k] = now[k]
                seen = {k: seen.get(k) for k in now}
            else:
                seen = now

    # ---- orders
    def work(self):
        while True:
            q, data = self.jobs.get()
            gone = q["op"] == "gone"
            a = {"id": q.get("id")}; body = b""
            if q["op"] in URGENT:
                self.cut.clear()
            try:
                if gone:
                    if self.state == "on" and not self.find():
                        self.halt(); self.set("off", "It was switched off from the inside")
                    continue
                r = getattr(self, "do_" + q["op"])(q, data)
                if isinstance(r, tuple):
                    r, body = r
                a.update({"ok": True, **(r or {})})
            except No as e:
                a.update({"ok": False, "why": str(e)})
            except subprocess.TimeoutExpired:
                a.update({"ok": False, "why": "It took too long"})
            except (RuntimeError, OSError, ValueError, TypeError, KeyError) as e:
                log(self.name, q["op"], repr(e)); a.update({"ok": False, "why": str(e)[:300] or type(e).__name__})
            if not a["ok"] and (gone or self.state in ("starting", "stopping")):
                self.set("failed", a["why"])
            if not gone:
                send(a, body)

    def do_start(self, q, _): self.start(); return self.info()
    def do_stop(self, q, _): self.stop(); return self.info()
    def do_restart(self, q, _): self.again(); return self.info()
    def do_freeze(self, q, _):
        if self.state == "on" or os.path.ismount(self.disk):
            self.freeze_layers()
        self.again(self.freeze); return self.info()
    def do_restore(self, q, _): self.again(self.wipe); return self.info()
    def do_original(self, q, _): self.again(self.original); return self.info()

    def do_settings(self, q, _):
        for k in ("fresh", "internet", "filter"):
            if type(q.get(k)) is bool:
                self.conf[k] = q[k]
        self.save()
        if "egg-net" in sh("ip", "netns", "list").stdout:
            firewall(); names_server()
        return self.info()

    def do_password(self, q, _):
        t = str(q.get("text", ""))
        if not 8 <= len(t) <= 64 or not t.isprintable() or ":" in t:
            raise No("A password has 8 to 64 characters and no colon")
        self.conf["hash"] = sh("openssl", "passwd", "-6", "-stdin", input=t + "\n", stdin=None).stdout.strip(); self.save()
        if self.state == "on":
            self.password(self.conf["hash"])

    def do_password_status(self, q, _):
        hashed = self.conf["hash"]; t = q.get("text")
        salt = re.fullmatch(r"\$6\$([./0-9A-Za-z]{1,16})\$[./0-9A-Za-z]+", hashed)
        matched = False
        if salt and isinstance(t, str) and 8 <= len(t) <= 64 and t.isprintable() and ":" not in t:
            check = sh("openssl", "passwd", "-6", "-salt", salt[1], "-stdin", input=t + "\n", stdin=None).stdout.strip()
            matched = hmac.compare_digest(check, hashed)
        return {"configured": bool(hashed), "matched": matched}

    def do_watch(self, q, _):
        self.width, self.quality, self.fps = int(q.get("width") or W), int(q.get("quality") or 72), max(0, min(8, float(q.get("fps") or 0))); self.wake.set()

    def do_shot(self, q, _):
        self.need(); w, h, data = self.grab(q.get("width"), q.get("quality") or 72, q.get("box")); return {"w": w, "h": h}, data

    def hand(self):
        self.need()
        if not self.hands:
            self.hands = Hands(self.display)
        return self.hands

    def which(self, q):
        b = BUTTON.get(q.get("button") or "left")
        if not b:
            raise No("The button is left, middle or right")
        return b

    def do_click(self, q, _): self.hand().click(*self.at(q), self.which(q), max(1, min(3, int(q.get("times") or 1))))
    def do_move(self, q, _): self.hand().go(*self.at(q))
    def do_down(self, q, _): self.hand().go(*self.at(q)); self.hands.button(self.which(q), True)
    def do_up(self, q, _): self.hand().go(*self.at(q)); self.hands.button(self.which(q), False)
    def do_drag(self, q, _): self.hand().drag(self.at(q, "from"), self.at(q, "to"), max(.05, min(10, float(q.get("seconds") or .4))))
    def do_scroll(self, q, _):
        n = int(q.get("amount", 3))
        if n:
            self.hand().click(*self.at(q), 5 if n > 0 else 4, min(100, abs(n)), .008)
    def do_type(self, q, _):
        typed, total = self.hand().type(str(q.get("text", ""))[:4000].replace("\r\n", "\n").replace("\r", "\n"), max(0, min(500, float(q.get("rate") or 0))), lambda: ending.is_set() or self.cut.is_set())
        if typed < total:
            return {"ok": False, "why": "Typing was interrupted", "interrupted": True, "typed": typed}
    def do_keydown(self, q, _): self.hand().hold(str(q.get("key", ""))[:24], True)
    def do_keyup(self, q, _): self.hand().hold(str(q.get("key", ""))[:24], False)

    def do_key(self, q, _):
        """A key or a combination once. With seconds it is held that long, up to six keys together, as games need it."""
        keys, s = str(q.get("keys", ""))[:80], max(0, min(20, float(q.get("seconds") or 0))); h = self.hand()
        if not s:
            return h.press(keys)
        parts = [p for p in re.split(r"\+(?!$)", keys.replace(" ", "")) if p][:6]; down = []
        try:
            for p in parts:
                h.hold(p, True); down.append(p)
            end = time.time() + s
            while time.time() < end and not ending.is_set() and not self.cut.is_set():
                time.sleep(max(0, min(.05, end - time.time())))
        finally:
            for p in reversed(down):
                h.hold(p, False)

    # ---- terminal
    def tmux(self, line, **k): return self.inside("tmux " + line, **k).stdout

    def do_run(self, q, _):
        """Types a command into the terminal on the screen, like a person, and waits for its end.
        The same shell goes on, so folders and variables stay as they were left."""
        self.need(); cmd = str(q.get("command", "")); wait = max(0, min(120, float(q.get("wait") or 0)))
        if not cmd.strip() or len(cmd) > 20000:
            raise No("A command has 1 to 20000 characters")
        if self.inside("tmux has-session -t main", check=False).returncode:
            self.inside("tmux new-session -d -s main -x 104 -y 26; (setsid xfce4-terminal --disable-server --title=Terminal --geometry=104x26+60+70 --hide-menubar -x tmux attach -t main >/dev/null 2>&1 &)")
        busy, hist, cur = self.tmux("display -p -t main '#{pane_current_command}|#{history_size}|#{cursor_y}'").strip().split("|")
        if busy not in ("bash", "zsh", "fish", "sh"):
            raise No(f"The terminal is busy with {busy}. Type into it, stop it with ctrl+c, or open another terminal window")
        count = int(self.inside("wc -l < /tmp/.egg-done 2>/dev/null || echo 0").stdout.strip() or 0); job = f"{count}:{int(hist) + int(cur)}"
        self.inside("tmux send-keys -t main C-u; tmux load-buffer -b egg -; tmux paste-buffer -d -p -r -b egg -t main; sleep .03; tmux send-keys -t main Enter", data=cmd)
        end = time.monotonic() + wait; a = self.do_job({"job": job}, None, False)
        while not a["done"] and time.monotonic() < end and not ending.is_set() and not self.cut.is_set():
            time.sleep(min(.4, max(0, end - time.monotonic()))); a = self.do_job({"job": job}, None, False)
        return self.do_job({"job": job}, None)

    def do_job(self, q, _, text=True):
        """What became of a command that was still running."""
        self.need(); m = re.fullmatch(r"(\d{1,9}):(\d{1,9})", str(q.get("job", "")))
        if not m:
            raise No("There is no such command")
        row = self.inside(f"tail -n +{int(m[1]) + 1} /tmp/.egg-done 2>/dev/null | head -1").stdout.strip()
        return {"job": m[0], "done": bool(row), "code": int(row) if row else None, **({"text": self.text(int(m[2]), 6000)} if text else {})}

    def text(self, start=None, limit=6000, lines=40):
        hist, cur = map(int, self.tmux("display -p -t main '#{history_size}|#{cursor_y}'").strip().split("|"))
        first = start - hist if start is not None else -max(0, lines - 26)
        if first > cur:
            first = 0  # the terminal was cleared meanwhile
        capture = f"tmux capture-pane -p -J -t main -S {max(-20000, first)}"
        raw = self.inside(f"set -o pipefail; {capture} | tail -c {limit * 4}", text=False).stdout
        t = raw.decode("utf-8", "replace")
        t = "\n".join(r.rstrip() for r in t.splitlines()).strip("\n")
        return t[-limit:]

    def do_terminal(self, q, _): self.need(); return {"text": self.text(lines=max(1, min(400, int(q.get("lines") or 40))), limit=12000)}

    # ---- windows, programs, internet
    def do_windows(self, q, _):
        """Every window with its title bar, in places of 0 to 1000, the topmost last."""
        self.need(); d = self.hand().d; root = d.screen().root; atom = d.intern_atom; rows = []
        d.set_error_handler(lambda *_: None); any_ = X.AnyPropertyType

        def of(w, name):
            p = w.get_full_property(atom(name), any_); return list(p.value) if p and not isinstance(p.value, (bytes, str)) else p.value if p else None
        active = (of(root, "_NET_ACTIVE_WINDOW") or [0])[0]; hide = {atom("_NET_WM_WINDOW_TYPE_DOCK"), atom("_NET_WM_WINDOW_TYPE_DESKTOP")}
        for i in of(root, "_NET_CLIENT_LIST_STACKING") or of(root, "_NET_CLIENT_LIST") or []:
            try:
                w = d.create_resource_object("window", i)
                if hide & set(of(w, "_NET_WM_WINDOW_TYPE") or []):
                    continue
                g = w.get_geometry(); p = root.translate_coords(w, 0, 0); l, r, o, u = of(w, "_NET_FRAME_EXTENTS") or (0, 0, 0, 0); name = of(w, "_NET_WM_NAME") or of(w, "WM_NAME") or b""
                name = name.decode("utf8", "replace") if isinstance(name, bytes) else str(name); cls = w.get_wm_class() or ("", "")
                small = atom("_NET_WM_STATE_HIDDEN") in (of(w, "_NET_WM_STATE") or [])
                rows.append({"id": f"0x{i:08x}", "title": name[:160], "program": cls[1].split(".")[-1].lower(), "x": round((p.x - l) / W * 1000), "y": round((p.y - o) / H * 1000), "w": round((g.width + l + r) / W * 1000), "h": round((g.height + o + u) / H * 1000), "active": i == active, **({"minimized": True} if small else {})})
            except (XError, AttributeError, TypeError, ValueError):
                continue  # it closed in this very moment
        return {"windows": rows[-20:]}

    def window(self, q):
        value = q.get("window", "")
        w = f"0x{value:08x}" if type(value) is int else str(value)
        if not re.fullmatch(r"0x[0-9a-f]{1,10}", w):
            hit = [r for r in self.do_windows({}, None)["windows"] if w and w.lower() in (r["title"] + " " + r["program"]).lower()]
            if not hit:
                raise No("There is no such window")
            w = hit[0]["id"]
        return w

    def do_focus(self, q, _): self.need(); self.x("wmctrl", "-i", "-a", self.window(q))
    def do_close(self, q, _): self.need(); self.x("wmctrl", "-i", "-c", self.window(q))

    def do_open(self, q, _):
        """Opens a program, a file or an address and waits for its window, so the next step meets something."""
        self.need(); what = str(q.get("what", "")).strip()[:1000]
        if not what:
            raise No("Say what to open")
        if re.match(r"https?://", what):
            return self.web("read", what)
        if what.startswith(("/", "~")):
            path = what.replace("~", "/home/" + self.name, 1) if what.startswith("~") else what
            if self.inside("test -e " + shlex.quote(path), check=False).returncode:
                raise No("There is no file " + what)
            line = "xdg-open " + shlex.quote(path)
        else:
            words = shlex.split(what); word = words[0]
            name = {"browser": "chromium", "terminal": "xfce4-terminal", "files": "thunar", "editor": "mousepad", "paint": "gimp", "settings": "xfce4-settings-manager", "firefox": "chromium"}.get(word.lower(), word)
            if self.inside("command -v " + shlex.quote(name), check=False).returncode:
                raise No(f"There is no program {word}. Install it with: sudo pacman -S {word}")
            line = shlex.join([name, *words[1:]])
        old = {w["id"] for w in self.do_windows({}, None)["windows"]}; self.inside("(setsid " + line + " >/tmp/.egg-open.log 2>&1 &)"); end = time.time() + max(1, min(30, float(q.get("wait") or 8)))
        while time.time() < end and not ending.is_set() and not self.cut.is_set():
            time.sleep(.15); new = [w for w in self.do_windows({}, None)["windows"] if w["id"] not in old]
            if new:
                time.sleep(.25); self.x("wmctrl", "-i", "-a", new[-1]["id"]); time.sleep(.1); return {"window": new[-1]}
        said = self.inside("tail -c 300 /tmp/.egg-open.log", check=False).stdout.strip()
        return {"window": None, "text": "No new window yet. " + said}

    def web(self, *args):
        if not self.conf["internet"]:
            raise No("The internet of this computer is switched off")
        r = self.inside("egg-web " + " ".join(shlex.quote(str(a)) for a in args), timeout=110, check=False)
        try:
            a = json.loads(r.stdout.strip().splitlines()[-1])
        except (IndexError, ValueError):
            raise No("The browser did not answer: " + (r.stderr or r.stdout).strip()[-200:])
        if not a.pop("ok", False):
            raise No(a.get("why") or "The page did not open")
        return a

    def do_search(self, q, _): self.need(); return self.web("search", str(q.get("words", ""))[:300])
    def do_read(self, q, _): self.need(); return self.web("read", *([str(q["url"])[:2000]] if q.get("url") else []), int(q.get("from") or 0))

    # ---- files, always with the rights of the resident's own user
    def path(self, q, top=("/drive", "/shared")):
        p = os.path.normpath(str(q.get("path") or "/drive"))
        if not any(p == t or p.startswith(t + "/") for t in top):
            raise No("Only files in /drive and /shared")
        return p

    def do_files(self, q, _):
        self.need(); p = self.path(q)
        r = self.inside("find " + shlex.quote(p) + " -mindepth 1 -maxdepth 1 -printf '%y\\t%s\\t%T@\\t%f\\0' | head -z -n 400", check=False, text=False)
        rows = [x.split("\t", 3) for x in r.stdout.decode("utf-8", "replace").split("\0") if x]
        if not rows and r.stderr.strip():
            raise No("There is no folder " + p)
        files = ({"name": x[3], "dir": x[0] == "d", "size": int(x[1]), "time": int(float(x[2]))}
                 for x in rows if len(x) == 4 and not any(ord(c) < 32 and c != "\n" for c in x[3]))
        return {"path": p, "files": sorted(files, key=lambda f: (not f["dir"], f["name"].lower()))}

    def do_get(self, q, _):
        self.need(); p = self.path(q); most = max(1, min(32 << 20, int(q.get("max") or 32 << 20)))
        script = '''import os, stat, sys
try:
    fd = os.open(sys.argv[1], os.O_RDONLY | os.O_NONBLOCK)
except OSError:
    sys.exit(2)
with os.fdopen(fd, "rb") as f:
    before = os.fstat(fd)
    if not stat.S_ISREG(before.st_mode):
        sys.exit(2)
    size = before.st_size
    if size > int(sys.argv[2]):
        print(size)
        sys.exit(3)
    data = f.read(size + 1)
    after = os.fstat(fd)
    if len(data) != size or (size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_size, after.st_mtime_ns, after.st_ctime_ns):
        sys.exit(4)
    sys.stdout.buffer.write(data)
'''
        r = self.inside(f"exec python3 -I -c {shlex.quote(script)} {shlex.quote(p)} {most}", check=False, text=False, timeout=60)
        if r.returncode == 2:
            raise No("There is no file " + p)
        if r.returncode == 3:
            raise No(f"The file has {int(r.stdout) / 1e6:.1f} MB, the limit is {most / 1e6:.0f} MB")
        if r.returncode or len(r.stdout) > most:
            raise No("The file could not be read completely")
        return {"path": p, "size": len(r.stdout)}, r.stdout

    def do_put(self, q, data):
        self.need(); p = self.path(q)
        if data is None:
            raise No("There are no bytes")
        script = '''import os, stat, sys, tempfile
p = os.path.realpath(sys.argv[1])
folder = os.path.dirname(p)
os.makedirs(folder, exist_ok=True)
fd, tmp = tempfile.mkstemp(prefix=".egg-put-", dir=folder)
try:
    with os.fdopen(fd, "wb") as f:
        try:
            mode = os.stat(p).st_mode
        except FileNotFoundError:
            mask = os.umask(0)
            os.umask(mask)
            mode = 0o666 & ~mask
        else:
            if not stat.S_ISREG(mode):
                sys.exit(1)
        size = 0
        while part := sys.stdin.buffer.read(65536):
            f.write(part)
            size += len(part)
        if size != int(sys.argv[2]):
            sys.exit(1)
        os.fchmod(fd, mode & 0o777)
        f.flush()
        os.fsync(fd)
    os.replace(tmp, p)
finally:
    try:
        os.unlink(tmp)
    except FileNotFoundError:
        pass
'''
        self.inside(f"exec python3 -I -c {shlex.quote(script)} {shlex.quote(p)} {len(data)}", text=False, data=data, timeout=60)
        return {"path": p, "size": len(data)}

    def space(self, d):
        """The disk of a computer grows on demand, so the real disk below can be the smaller one."""
        r = os.statvfs(EGG); return min(d.f_bavail * d.f_frsize, r.f_bavail * r.f_frsize) >> 20

    def do_stats(self, q, _):
        self.need(); cg = f"/sys/fs/cgroup/system.slice/egg-pc-{self.name}.service"; read = lambda f: open(f"{cg}/{f}").read()
        used = lambda: int(re.search(r"usage_usec (\d+)", read("cpu.stat"))[1])
        a, t = used(), time.time(); time.sleep(.25); cpu = (used() - a) / 1e4 / (time.time() - t); d = os.statvfs(self.disk); limit = read("memory.max").strip()
        return {"cpu": round(cpu, 1), "memory": int(read("memory.current")) >> 20, "limit": int(limit) >> 20 if limit.isdigit() else 0, "diskUsed": (d.f_blocks - d.f_bfree) * d.f_frsize >> 20, "diskFree": self.space(d), "diskLimit": d.f_blocks * d.f_frsize >> 20, "uptime": round(time.time() - self.since),
                "programs": sorted({w["program"] for w in self.do_windows({}, None)["windows"]})}


machines = {}


def main():
    stdin = sys.stdin.buffer

    def read(n):
        b = b""
        while len(b) < n:
            c = stdin.read(n - len(b))
            if not c:
                raise EOFError
            b += c
        return b

    os.makedirs(RUN, exist_ok=True); own = open(RUN + "/lock", "w"); mine = False
    for _ in range(60):  # the bridge of an Egg that just closed may still be switching off
        try:
            fcntl.flock(own, fcntl.LOCK_EX | fcntl.LOCK_NB); mine = True; break
        except OSError:
            time.sleep(.25)
    for n in PCS if mine else ():
        machines[n] = Machine(n)
    log("bridge", VERSION, "is ready")
    for s in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(s, lambda *_: (ending.set(), os.close(0)))
    try:
        while not ending.is_set():
            n = struct.unpack(">I", read(4))[0]
            if not 2 <= n <= 262144:
                raise ValueError("broken frame")
            q = json.loads(read(n)); size = q.get("bytes") or 0
            if not isinstance(size, int) or not 0 <= size <= 32 << 20:
                raise ValueError("broken frame")
            data = read(size) if "bytes" in q else None; op = q.get("op")
            if not mine:
                send({"id": q.get("id"), "ok": False, "why": "Another open Egg uses the two computers. Close it first"}); continue
            if op == "hello":
                send({"id": q.get("id"), "ok": True, "version": VERSION, "width": W, "height": H, "passwordStatus": True, "pcs": {k: m.info() for k, m in machines.items()}}); continue
            m = machines.get(q.get("pc"))
            if not m or not isinstance(op, str) or not hasattr(m, "do_" + op):
                send({"id": q.get("id"), "ok": False, "why": "Unknown computer or order"}); continue
            if op in URGENT:
                m.cut.set()  # a waiting command must not hold up the power button
            try:
                m.jobs.put_nowait((q, data))
            except queue.Full:
                send({"id": q.get("id"), "ok": False, "why": "This computer has too many orders waiting"})
    except (EOFError, OSError):
        pass
    except ValueError as e:
        log("line broken:", e)
    ending.set(); log("the Egg closed the line, switching off")
    jobs = [threading.Thread(target=lambda m=m: (m.halt(), m.unmount(m.disk))) for m in machines.values()]
    for j in jobs:
        j.start()
    for j in jobs:
        j.join(25)
    for u in ("egg-names", "egg-out"):
        sh("systemctl", "stop", u, check=False)
    log("off"); os._exit(0)


if __name__ == "__main__":
    main()
