"""Render only local fictional eye trials through the shared photo service."""
import base64
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]


def photograph(packet, path):
    request = packet.get("request") or {}
    view = request.get("view")
    size = ("1030x766" if view == "around" else "1542x563" if view in ("read", "closer", "whole")
            else "512x360" if view == "telescope" else "1030x383")
    data = base64.urlsafe_b64encode(json.dumps(packet, allow_nan=False, separators=(",", ":")).encode()).decode()
    query = "setup=vision.mjs&eyes&quality=low&packet=" + data
    call = [sys.executable, "-X", "utf8", "../tools/shot.py", ".", str(path.relative_to(ROOT)),
            "--size", size, "--page", "tests/lab/vision.html", "--js", "window.lab.photo", query]
    result = subprocess.run(call, cwd=ROOT, capture_output=True, text=True, encoding="utf8", check=True)
    photo, status = map(json.loads, result.stdout.splitlines()[-2:])
    if status.get("errors") or photo.get("error") or not photo.get("bytes"):
        raise RuntimeError("Eye camera reported an error. " + result.stdout[-450:])
    return "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode("ascii")
