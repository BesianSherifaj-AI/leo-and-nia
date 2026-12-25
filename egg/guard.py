"""Keeps the Egg inside a memory budget so a game, OBS and the show can share one PC."""
import ctypes
import subprocess
import threading
import time

import psutil

GIB = 1024 ** 3


class _Memory(ctypes.Structure):
    _fields_ = [("total", ctypes.c_ulonglong), ("free", ctypes.c_ulonglong), ("used", ctypes.c_ulonglong)]


class _Load(ctypes.Structure):
    _fields_ = [("gpu", ctypes.c_uint), ("memory", ctypes.c_uint)]


class Gpu:
    """Whole-card numbers from the NVIDIA driver. Windows does not expose reliable per-process VRAM."""

    def __init__(self):
        self.handle = None
        self.name = ""
        try:
            self.lib = ctypes.WinDLL("nvml.dll") if hasattr(ctypes, "WinDLL") else ctypes.CDLL("libnvidia-ml.so.1")
            if self.lib.nvmlInit_v2():
                return
            handle = ctypes.c_void_p()
            if self.lib.nvmlDeviceGetHandleByIndex_v2(0, ctypes.byref(handle)) == 0:
                self.handle = handle
                name = ctypes.create_string_buffer(96)
                self.lib.nvmlDeviceGetName(handle, name, 96)
                self.name = name.value.decode(errors="replace")
        except OSError:
            self.lib = None

    def read(self):
        if self.handle:
            memory, load = _Memory(), _Load()
            if self.lib.nvmlDeviceGetMemoryInfo(self.handle, ctypes.byref(memory)) == 0:
                self.lib.nvmlDeviceGetUtilizationRates(self.handle, ctypes.byref(load))
                return {"used": memory.used / GIB, "total": memory.total / GIB, "load": load.gpu}
        try:
            out = subprocess.check_output(
                ["nvidia-smi", "--id=0", "--query-gpu=memory.used,memory.total,utilization.gpu",
                 "--format=csv,noheader,nounits"], timeout=4, text=True, stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            used, total, load = map(int, out.strip().splitlines()[0].split(","))
            return {"used": used / 1024, "total": total / 1024, "load": load}
        except (OSError, subprocess.SubprocessError, ValueError, IndexError):
            return None


def own_ram():
    """Private memory of this server, its worker browser and the model process."""
    total, me = 0, psutil.Process()
    for process in [me, *me.children(recursive=True)]:
        try:
            info = process.memory_info()
            total += getattr(info, "private", info.rss)
        except psutil.Error:
            pass
    return total / GIB


class Guard:
    """Samples memory and reports pressure. The caller decides which model to release."""

    def __init__(self, vram=22.0, ram=40.0, on_pressure=None, on_room=None, reader=None, clock=time.monotonic):
        self.vram, self.ram = float(vram), float(ram)
        self.on_pressure, self.on_room = on_pressure, on_room
        self.gpu = Gpu() if reader is None else None
        self.reader = reader or self.gpu.read
        self.clock = clock
        self.over = self.calm = 0
        self.last_change = -1e9
        self.closed = threading.Event()
        self.state = {}
        self.sample()

    def fits(self, need):
        """True when `need` GiB more stays below the limit and is really free."""
        gpu = self.state.get("gpu")
        return bool(gpu) and gpu["used"] + need <= self.vram and gpu["total"] - gpu["used"] >= need + .3

    def sample(self):
        gpu, memory = self.reader(), psutil.virtual_memory()
        self.state = {"gpu": gpu, "gpuName": self.gpu.name if self.gpu else "", "vramLimit": self.vram, "ramLimit": self.ram,
                      "ram": own_ram(), "systemRam": (memory.total - memory.available) / GIB,
                      "systemTotal": memory.total / GIB, "freeRam": memory.available / GIB}
        return self.state

    def check(self):
        state = self.sample()
        gpu = state["gpu"]
        high = bool(gpu) and gpu["used"] > self.vram or state["ram"] > self.ram or state["freeRam"] < 1.2
        self.over = self.over + 1 if high else 0
        self.calm = 0 if high else self.calm + 1
        # Three samples in a row avoid reacting to a single allocation spike.
        if self.over >= 3 and self.clock() - self.last_change > 20:
            self.over, self.last_change = 0, self.clock()
            if self.on_pressure:
                self.on_pressure(state)
        elif self.calm >= 45 and self.clock() - self.last_change > 600:
            self.calm, self.last_change = 0, self.clock()
            if self.on_room:
                self.on_room(state)
        return state

    def run(self):
        while not self.closed.wait(4):
            try:
                self.check()
            except Exception as exc:  # A monitoring error must never stop the show.
                print("Memory monitor:", type(exc).__name__, flush=True)

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()
        return self

    def close(self):
        self.closed.set()
