"""Record four synthetic moments through the actual eye camera, using the shared photo service.
Run from the project root with py -3.11 -X utf8 egg/tests/eye_scenes.py
Add --final for the six-view browser sheets and measured event histories.
"""
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SCENES = ("pickup", "ball", "entrant", "dance")


def record(final=False):
    directory = "eye-six" if final else "scenes"
    out = ROOT / "work" / directory
    out.mkdir(exist_ok=True, parents=True)
    views = ["final=" + kind if final else "scene=" + kind + "@0,1,2,3" for kind in SCENES]
    call = [sys.executable, "-X", "utf8", "../tools/shot.py", ".", f"work/{directory}/grid.png", *views,
            "--page", "tests/eye-lab.html", "--size", "418x442" if final else "1536x1440",
            "--js", "[window.real,window.score]"]
    result = subprocess.run(call, cwd=ROOT, capture_output=True, text=True, encoding="utf8", check=True)
    rows = [json.loads(line) for line in result.stdout.splitlines() if line]
    if [data[0] for data in rows[:-1]] != [[2, 2]] * len(SCENES) or rows[-1]["errors"]:
        raise RuntimeError(str(rows)[:600])
    with Image.open(out / "grid.png") as image:
        if final:
            assert image.size == (4 * 418, 442)
            stats = {data["kind"]: data for _, data in rows[:-1]}
            for k, kind in enumerate(SCENES):
                assert stats[kind]["dimensions"][:2] == [418, 442] and not stats[kind]["errors"]
                image.crop((418 * k, 0, 418 * (k + 1), 442)).save(out / f"{kind}.jpg", quality=97)
            (out / "events.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf8")
            print("Saved 4 camera sheets and measured events in work/eye-six", rows[-1])
            return
        assert image.size == (4 * 1536, len(SCENES) * 1440)
        for k, kind in enumerate(SCENES):
            (out / kind).mkdir(exist_ok=True)
            for i in range(40):
                x = i // 10 * 1536 + (i % 10) % 3 * 512
                y = k * 1440 + (i % 10) // 3 * 360
                image.crop((x, y, x + 512, y + 360)).save(out / kind / f"{i:02d}.jpg", quality=95)
    print("Saved 4 × 40 real-camera views (0.5 s intervals) in work/scenes", rows[-1])


if __name__ == "__main__":
    record("--final" in sys.argv)
