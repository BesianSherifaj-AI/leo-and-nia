"""Builds the two real Arch Linux computers of Leo and Nia. Needs Windows with WSL 2 and about 25 GB of disk.

    py -3.11 egg/linux/setup.py            build everything, or go on where it stopped
    py -3.11 egg/linux/setup.py update     bring the programs of the bridge up to date, keep both computers
    py -3.11 egg/linux/setup.py status     what is there
    py -3.11 egg/linux/setup.py remove     delete both computers with everything on them (asks first)

It makes ONE separate WSL distribution called LeoNia. Other distributions, the WSL settings and the home network
are not changed. Windows drives and Windows programs are switched off inside it. The image is the official one of
archlinux.org, its checksum is written down below, and packages come from the signed Arch repositories."""
import argparse, hashlib, os, pathlib, shutil, subprocess, sys, time, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import computers  # noqa: E402  the same rule as the Egg: one data folder, one Linux system
NAME = "LeoNia"  # replaced below by the name that belongs to --data
IMAGE = "archlinux-2026.12.01.184269.wsl"
SHA256 = "6708abd8ea7ed1af3b9eb7f424d0eb8afe28ae329d7187454c3d9e6bf6b3c698"
MIRRORS = ("https://geo.mirror.pkgbuild.com/wsl/2026.12.01.184269/", "https://geo.mirror.pkgbuild.com/wsl/latest/")
FILES = ("inside.sh", "desktop.sh", "web.py", "bridge.py", "indicator.py", "led.cir", "tools.sh", "examples/part.py",
         "indicator-kicad/indicator.kicad_pro", "indicator-kicad/indicator.kicad_sch", "indicator-kicad/check.sh")
CONF = """[boot]
systemd=true

[automount]
enabled=false
mountFsTab=false

[interop]
enabled=false
appendWindowsPath=false

[network]
hostname=leonia
generateHosts=false
generateResolvConf=true

[user]
default=root
"""
SHOWN = {"tools": "programs around the computers", "base": "Arch Linux with desktop, browser, Blender and engineering tools", "dress": "desktop and rules", "pc leo": "Leo's computer", "pc nia": "Nia's computer"}


def wsl(*args, data=None, timeout=120, show=False):
    env = {**os.environ, "WSL_UTF8": "1"}
    r = subprocess.run(["wsl.exe", *args], input=data, stdout=None if show else subprocess.PIPE, stderr=None if show else subprocess.STDOUT, timeout=timeout, env=env)
    return r.returncode, "" if show else r.stdout.decode("utf8", "replace").replace("\0", "").strip()


def inside(*cmd, **more):
    return wsl("-d", NAME, "-u", "root", "--cd", "/", "--exec", *cmd, **more)


def exists():
    code, text = wsl("--list", "--quiet")
    return code == 0 and NAME in text.split()


def stop(why):
    raise SystemExit("\n" + why)


def download(folder):
    folder.mkdir(parents=True, exist_ok=True); path = folder / IMAGE
    good = lambda: hashlib.file_digest(open(path, "rb"), "sha256").hexdigest() == SHA256
    if path.exists() and good():
        return path
    for base in MIRRORS:
        try:
            print("Downloading", base + IMAGE, "(119 MB)", flush=True)
            with urllib.request.urlopen(base + IMAGE, timeout=60) as r, open(path, "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
        except OSError as e:
            print("  not there:", e); continue
        if good():
            return path
        path.unlink()
        stop("The downloaded image does not have the expected checksum, so it was deleted and nothing was installed.")
    stop("The image is no longer on the server. Get the newest archlinux-….wsl from https://archlinux.org/download/, "
         f"put it into {folder}, and write its name and SHA256 into egg/linux/setup.py (IMAGE and SHA256).")


def copy_in():
    for name in FILES:
        data = (HERE / name).read_bytes().replace(b"\r\n", b"\n")
        dest = pathlib.PurePosixPath("/opt/egg") / name
        code, text = inside("sh", "-c", f"mkdir -p {dest.parent} && cat > {dest}.new && chmod 755 {dest}.new && mv {dest}.new {dest}", data=data)
        if code:
            stop("The programs could not be copied: " + text[-300:])
    inside("sh", "-c", "cat > /opt/egg/bridge && chmod 755 /opt/egg/bridge", data=b"#!/bin/sh\nexec python3 -I /opt/egg/bridge.py\n")


def busy():
    code, _ = inside("pgrep", "-f", "[/]opt/egg/bridge[.]py")
    return code != 1


def configure():
    code, text = inside("sh", "-c", "cat > /etc/wsl.conf.new && mv -fT /etc/wsl.conf.new /etc/wsl.conf", data=CONF.encode())
    if code:
        stop("The Linux configuration could not be saved: " + text[-300:])
    code, text = wsl("--terminate", NAME)
    if code:
        stop("WSL refused: " + text[-400:])
    time.sleep(1)


def step(what):
    print(f"\n== {SHOWN[what]}", flush=True); t = time.time()
    # Held back on purpose: every WSL system shares one machine, and other work in there comes first.
    code, _ = inside("systemd-run", "-q", "--wait", "--pipe", "--collect", "-p", "MemoryHigh=1200M", "-p", "CPUWeight=20", "-p", "IOWeight=20", "/opt/egg/inside.sh", *what.split(), timeout=7200, show=True)
    if code:
        stop(f"This step did not finish ({code}). Run the setup again, it goes on where it stopped.")
    print(f"   done in {time.time() - t:.0f} s", flush=True)


def build(data, only_update):
    if shutil.which("wsl.exe") is None or wsl("--version")[0]:
        stop("WSL 2 is not installed. Open a terminal as administrator, run:  wsl --install --no-distribution  and restart the PC.")
    existing = exists()
    if not existing:
        if only_update:
            stop("There is nothing to update yet. Run the setup without 'update'.")
        disk = data / "linux"; disk.mkdir(parents=True, exist_ok=True)
        free = shutil.disk_usage(disk).free / 1e9
        if free < 30:
            stop(f"There are {free:.0f} GB free on this drive, 30 are needed.")
        image = download(data / "linux-image")
        print("Making the separate Linux system", NAME, "in", disk, flush=True)
        code, text = wsl("--import", NAME, str(disk), str(image), "--version", "2", timeout=900)
        if code:
            stop("WSL refused: " + text[-400:])
        shutil.rmtree(data / "linux-image", ignore_errors=True)
    if busy():
        stop("The computers are running. Close the Egg first, then run this again.")
    if not existing or inside("grep", "-q", "enabled=false", "/etc/wsl.conf")[0]:
        configure()
    copy_in()
    for what in (("dress",) if only_update else ("tools", "base", "dress", "pc leo", "pc nia")):
        step(what)
    print("\nBoth computers are ready. Start the Egg, open Computers and turn them on.")
    memory()


def memory():
    code, text = inside("sh", "-c", "free -m | awk 'NR==2{print $2, $7}'")
    try:
        total, free = map(int, text.split()[-2:])
    except ValueError:
        return
    print(f"WSL may use {total / 1024:.0f} GB of memory, {free / 1024:.1f} GB of it are free now.")
    if free < 5000:
        print("Two computers with a browser and Blender like 5 GB or more. To give WSL more, put this into %USERPROFILE%\\.wslconfig\n"
              f"  [wsl2]\n  memory={max(14, round(total / 1024) + 6)}GB\nand run  wsl --shutdown  when nothing important is running in WSL. This setup does not change it for you.")


def status():
    if not exists():
        return print("Not installed.")
    print(inside("sh", "-c", "for n in leo nia; do d=/var/lib/egg/pc/$n; if [ -e $d/disk.img ]; then echo \"$n: installed, $(du -sh $d/disk.img | cut -f1) on disk\"; else echo \"$n: not built\"; fi; done; echo \"base: $(du -sh /var/lib/egg/base | cut -f1)\"")[1])
    memory()


def remove():
    if not exists():
        return print("Not installed.")
    status()
    if busy():
        stop("The computers are running. Close the Egg first.")
    print("\nThis deletes both computers with all their programs and everything on their drives. It cannot be undone.")
    if input(f"Type {NAME} to delete them: ").strip() != NAME:
        return print("Nothing was deleted.")
    code, text = wsl("--unregister", NAME, timeout=300)
    print(text or ("Deleted." if not code else f"WSL answered {code}"))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("what", nargs="?", default="build", choices=("build", "update", "status", "remove"))
    p.add_argument("--data", type=pathlib.Path, default=HERE.parent / "data", help="folder for the disk, normally egg/data")
    a = p.parse_args()
    if os.name != "nt":
        stop("This part runs on Windows.")
    sys.stdout.reconfigure(encoding="utf8", errors="replace")
    table = computers.registered() or {}
    NAME = computers.distribution(a.data, table=table)
    kept = table.get(NAME.casefold())
    if kept is not None and not computers.owned(a.data) and not computers.same_folder(kept, a.data / "linux"):
        stop(f"The Linux system {NAME} is kept in {kept}, not in {a.data / 'linux'}. This setup leaves it alone.")
    {"build": lambda: build(a.data, False), "update": lambda: build(a.data, True), "status": status, "remove": remove}[a.what]()
