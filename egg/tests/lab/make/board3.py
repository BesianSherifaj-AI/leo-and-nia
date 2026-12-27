"""Assemble unaltered four-up room captures and their dressed pose measurements."""
import argparse
import csv
from functools import lru_cache
import json
import math
from pathlib import Path
import re

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("work/g2")
PEOPLE = ("nia", "leo")
JOINTS = ("neck", "shoulder", "elbow", "wrist", "hip", "knee")
PAPER, INK, MUTED = "#F7F5EE", "#132F30", "#436664"
LIGHT, RULE, ACCENT = "#ADCBC4", "#426060", "#F4BC80"
SWATCH = {"nia": "#C95053", "leo": "#32816F"}


def cases():
    code = Path(__file__).with_name("gate2-poses.mjs").read_text(encoding="utf-8")
    block = code.split("export const cases=", 1)[1].split("const dt=", 1)[0]
    labels = re.findall(r"\['([^']+)',\d+,", block)
    if len(set(labels)) != 16 or len(labels) != 16:
        raise ValueError("Expected 16 distinct cases in gate2-poses.mjs")
    return labels


def measures(labels):
    samples = json.loads((ROOT / "volumes.json").read_text())
    hits = json.loads((ROOT / "crossings.json").read_text())
    for who in PEOPLE:
        bind, *frames = samples[who]
        if bind["label"] != "Bind" or [s["label"] for s in frames] != labels:
            raise ValueError(f"{who} measurements do not match the rendered poses")
        losses = []
        for joint in JOINTS:
            keys = [joint] if joint == "neck" else [joint + "_l", joint + "_r"]
            delta, number, key = min((s["volumePct"][k], i, k)
                                     for i, s in enumerate(frames, 1) for k in keys)
            side = "" if joint == "neck" else "  " + key[-1].upper()
            losses.append((f"{max(0, -delta):.2f}%", f"{number:02}{side}" if delta < 0 else "-"))
        gaps = [max(s[k] for s in samples[who]) for k in ("seamMm", "neckMm")]
        # A pendulum swing and an unloaded resting palm have no world contact.
        free = {"Arms down", "Walking", "Running", "Sitting"}
        active = [s["contact"] for s in frames if s["label"] not in free | {"Elbow 90", "Elbow 140"}]
        errors = [max(s["contact"]["sole"]["mm"] for s in frames if "sole" in s["contact"]),
                  max(c["palm"]["mm"] for c in active)]
        crossings = sum(hits[who][label] > 0 for label in labels)
        yield who, losses, gaps, errors, crossings


@lru_cache(None)
def font(size):
    return ImageFont.load_default(size=size)


def ledger(source):
    frames=json.loads((ROOT/'volumes.json').read_text())
    cases=json.loads((ROOT/'crossings.json').read_text())
    with (ROOT/'gate2.csv').open('w',newline='') as handle:
        output=csv.writer(handle)
        first=frames['leo'][1]
        output.writerow(['input','resident','pose','skin_cloth_pairs','seam_mm','neck_mm',
                         'sole_target_mm','palm_target_mm','palm_task']+
                        [k+'_degrees' for k in first['angles']]+[k+'_delta_pct' for k in first['volumePct']])
        for who in PEOPLE:
            for f in frames[who][1:]:
                name=f['label']
                task='angle' if name.startswith('Elbow') else 'free' if name in (
                    'Arms down','Walking','Sitting','Running') else 'goal'
                output.writerow([source,who,name,cases[who][name],f['seamMm'],f['neckMm'],
                    f['contact'].get('sole',{}).get('mm'),f['contact']['palm']['mm'],task,
                    *f['angles'].values(),*f['volumePct'].values()])


def board(prefix, median, p95, source, out):
    ledger(source)
    labels = cases()
    parts = [ROOT / f"{prefix}{i}.png" for i in range(4)]
    with Image.open(parts[0]) as strip:
        width, height = strip.size
    if width % 4:
        raise ValueError("Strip must contain four equal-width views")
    cell = width // 4
    scale = cell / 650
    def px(n):
        return round(n * scale)

    # Only the typography and gutters scale. Each capture stays at native resolution.
    margin, gutter, top, step = px(52), px(22), px(232), height + px(100)
    full = 2 * margin + 3 * gutter + width
    foot = top + 4 * step
    page = Image.new("RGB", (full, foot + px(478)), PAPER)
    draw = ImageDraw.Draw(page)

    def label(x, y, title, size, color=INK, anchor="lm"):
        draw.text((px(x), px(y)), title, font=font(px(size)), fill=color, anchor=anchor)

    def bar(x, y, w, h, color):
        draw.rectangle((px(x), px(y), px(x+w)-1, px(y+h)-1), fill=color)

    bar(52, 43, 68, 7, MUTED)
    label(142, 46, f"THE EGG    /    GATE 02    /    TEAM 22    /    {source.upper()}", 28, MUTED)
    label(49, 117, "Dressed pose study", 78)
    for x, who, side in [(52, "nia", "left"), (352, "leo", "right")]:
        bar(x, 176, 26, 26, SWATCH[who])
        label(x+41, 188, who.title() + " on the " + side, 32)

    for x, name, first, second in [
        (1030, "TRIANGLES PER FIGURE", "45,000 / 18,000 / 6,000", "Near / mid / far"),
        (1635, "RIG PER FIGURE", "101 bones, 24 markers", "Up to 4 weights per vertex"),
        (2200, "CPU PER PAIR UPDATE (ms)", f"Median {median:.2f}   /   p95 {p95:.2f}", "Rendering excluded"),
    ]:
        bar(x-36, 54, 2, 132, "#CBD5CA")
        label(x, 67, name, 27, MUTED)
        label(x, 122, first, 40)
        label(x, 176, second, 31, MUTED)

    for row, path in enumerate(parts):
        y = top + row * step
        with Image.open(path) as strip:
            if strip.size != (width, height):
                raise ValueError(f"Unexpected strip dimensions for {path}")
            for col in range(4):
                i = 4 * row + col
                x = margin + col * (cell + gutter)
                page.paste(strip.crop((col * cell, 0, (col + 1) * cell, height)), (x, y))
                baseline = (y + height) / scale + 39
                label(x / scale, baseline, f"{i+1:02}", 31, MUTED)
                bar(x / scale + 59, baseline - 15, 3, 31, "#A6B9AE")
                label(x / scale + 83, baseline, labels[i], 41)

    draw.rectangle((0, foot, full, page.height), fill=INK)
    y = foot / scale
    label(52, y+60, "Peak volume loss vs bind", 48, PAPER)
    label(1580, y+60, "Separation and contact", 48, PAPER)
    cols = [275, 500, 725, 950, 1175, 1400]
    checks = [1690, 1910, 2130, 2350, 2595]
    for x, title in zip(cols + checks, [j.title() for j in JOINTS] +
                        ["Cloth seam", "Neck", "Sole", "Palm*", "Crossings"]):
        label(x, y+137, title, 33, LIGHT, "mm")
    bar(52, y+169, 2666, 2, RULE)
    bar(1538, y+38, 2, 395, RULE)
    for row, (who, losses, gaps, errors, crossings) in enumerate(measures(labels)):
        cy = y + 218 + 101 * row
        label(52, cy, who.title(), 39, PAPER)
        for x, (amount, pose) in zip(cols, losses):
            label(x, cy, amount, 41, PAPER, "mm")
            label(x, cy+43, pose, 27, LIGHT, "mm")
        distances = ["<0.0001" if 0 < d < .0001 else f"{d:.4f}" for d in gaps]
        for x, value in zip(checks, distances + [f"{d:.2f}" for d in errors]):
            label(x, cy, value, 38, PAPER, "mm")
        label(checks[-1], cy, f"{crossings} / {len(labels)}", 39, ACCENT, "mm")
    label(52, y+421, "Worst of 16 poses, either side. Pose number and side appear below each loss.", 29, LIGHT)
    label(1580, y+389, "Peak errors in mm. *Palm goals exclude free swings, rest and elbow angle tests.", 26, LIGHT)
    label(1580, y+432, "Crossings count poses with strict skin-cloth triangle intersections.", 26, LIGHT)
    page.save(out, quality=96, subsampling=0, optimize=True)
    print(f"{out}  {page.width} x {page.height}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix", help="Capture prefix under work/g2, e.g. final-")
    parser.add_argument("median", type=float, help="Median CPU time per pair update in ms")
    parser.add_argument("p95", type=float, help="95th percentile CPU time per pair update in ms")
    parser.add_argument("--source", default="shape-1")
    parser.add_argument("--out", type=Path, default=Path("work/gate2.jpg"))
    args = parser.parse_args()
    if not 0 <= args.median <= args.p95 or not math.isfinite(args.p95):
        parser.error("Expected finite update times with 0 <= median <= p95")
    board(**vars(args))
