#!/usr/bin/env python3
"""Solve the two DC points of the Egg's 6 V indicator in the resident's Linux."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def parse_point(text):
    """Read one ngspice print block. V1 reports current into its positive terminal."""
    values = {}
    for line in text.lstrip("\ufeff").splitlines():
        if line.lstrip().lower().startswith(("error:", "fatal error:")):
            raise ValueError(line.strip()[:160])
        name, _, value = line.partition("=")
        name = name.strip().lower()
        if name not in ("i(v1)", "v(n1)", "v(n2)", "@d1[id]"):
            continue
        if name in values:
            raise ValueError(f"repeated ngspice value {name}")
        try:
            values[name] = float(value)
        except ValueError as exc:
            raise ValueError(f"invalid ngspice value {name}") from exc
        if not math.isfinite(values[name]):
            raise ValueError(f"non-finite ngspice value {name}")
    try:
        return dict(ledA=values["@d1[id]"], supplyA=-values["i(v1)"],
                    n1V=values["v(n1)"], n2V=values["v(n2)"])
    except KeyError as exc:
        raise ValueError(f"missing ngspice value {exc.args[0]}") from exc


def _run(argv):
    return subprocess.check_output(argv, stderr=subprocess.STDOUT, timeout=10,
                                   text=True, errors="replace")


def solve(path, r_ohm, run=_run):
    """Identify the revision by the exact template bytes and the chosen R1."""
    path = Path(path)
    result = {}
    try:
        if not math.isfinite(r_ohm) or r_ohm <= 0:
            raise ValueError("R1 must be a positive finite resistance")
        template = path.read_bytes()
        result.update(netlistHash=hashlib.sha256(template).hexdigest(), rOhm=r_ohm)
        if b"{CTL}" not in template or b"{R}" not in template:
            raise ValueError("expected {CTL} and {R} in the indicator netlist")
        version = re.search(r"\bngspice[-\s]+(\d+(?:\.\d+)*)", run(["ngspice", "--version"]), re.I)
        if not version:
            raise ValueError("missing ngspice version")
        result["ngspice"] = version[1]
        points = {}
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            deck = Path(folder) / "point.cir"
            template = template.replace(b"{R}", format(r_ohm, ".17g").encode())
            for state, ctl in (("open", b"0"), ("closed", b"1")):
                deck.write_bytes(template.replace(b"{CTL}", ctl))
                points[state] = parse_point(run(["ngspice", "-n", "-b", str(deck)]))
        result.update(points)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        result["error"] = str(exc)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["solve"])
    parser.add_argument("netlist", type=Path)
    parser.add_argument("--r", required=True, type=float)
    parser.add_argument("-o", "--output", type=Path)
    args = parser.parse_args(argv)
    output = args.output or args.netlist.with_suffix(".json")
    if output.resolve() == args.netlist.resolve():
        parser.error("choose an output path different from the netlist")
    result = solve(args.netlist, args.r)
    output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    if "error" in result:
        print(result["error"], file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
