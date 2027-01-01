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


def _check_r1(ohms):
    if ohms is None or not math.isfinite(ohms) or ohms <= 0:
        raise ValueError("R1 must be a positive finite resistance")


def parse_kicad(export):
    """Read R1 and prepare a working deck for this indicator's two DC points."""
    # Local labels are /n1 etc. Keep the original export intact for bring.
    text = re.sub(r"(?i)(?<!\S)/(bat|ctl|n1|n2)(?=\s)", r"\1", export.decode("utf-8-sig"))
    lines = text.strip().splitlines()
    parts, models = {}, {}
    for i, line in enumerate(lines):
        fields = line.lower().split()
        if not fields or fields[0].startswith(("*", "+")):
            continue
        name, *args = fields
        if name == ".model" and len(args) >= 2:
            models[args[0]] = args[1].split("(")[0]
        elif name in ("v1", "v2", "s1", "r1", "d1"):
            if name in parts:
                raise ValueError(f"repeated {name.upper()} in KiCad export")
            parts[name] = args
            if name == "v2":
                lines[i] = "V2 ctl 0 DC {CTL}"
        elif name not in (".title", ".op", ".end"):
            raise ValueError(f"unexpected {name} in KiCad export, expected V1, V2, S1, R1 and LED D1")

    resistor = parts.get("r1", [])
    if len(resistor) != 3 or set(resistor[:2]) != {"n1", "n2"}:
        raise ValueError("expected R1 between n1 and n2 in KiCad export")
    value = re.fullmatch(r"((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|[mk]?)", resistor[2])
    if not value:
        raise ValueError("expected a numeric R1 in KiCad export")
    ohms = float(value[1]) * {"": 1, "m": .001, "k": 1000, "meg": 1e6}[value[2]]
    _check_r1(ohms)
    led = parts.get("d1", [])
    if len(led) < 3 or led[:2] != ["n2", "0"] or models.get(led[2]) != "d":
        raise ValueError("expected LED D1 from n2 to ground and its diode model in KiCad export")
    switch = parts.get("s1", [])
    if len(switch) < 5 or switch[:4] != ["bat", "n1", "ctl", "0"] or models.get(switch[4]) != "sw":
        raise ValueError("expected voltage-controlled switch S1 in KiCad export")
    control = parts.get("v2", [])
    if len(control) < 3 or control[:2] != ["ctl", "0"]:
        raise ValueError("expected switch control V2 in KiCad export")
    if not re.fullmatch(r"bat 0 (?:dc )?6(?:\.0*)?", " ".join(parts.get("v1", []))):
        raise ValueError("expected 6 V source V1 in KiCad export")
    if lines[-1].strip().lower() != ".end":
        raise ValueError("missing .end in KiCad export")
    lines.insert(-1, ".control\nop\nprint i(V1) v(n2) v(n1) @d1[id]\n.endc")
    return ohms, ("\n".join(lines) + "\n").encode()


def _export(schematic, folder, run, keep):
    # Two ERC runs: the full report with every warning is kept beside the result for the resident to read;
    # only an ERC error stops the solve. --severity-error alone would drop the warnings from the report.
    full = keep / "erc.rpt"
    report = folder / "erc-errors.rpt"
    exported = folder / "led.cir"
    try:
        run(["kicad-cli", "sch", "erc", "--severity-all", "-o", str(full), str(schematic)])
        if full.is_file():
            found = re.search(r"Errors\s+(\d+)\s+Warnings\s+(\d+)", full.read_text(errors="replace"))
            if found and int(found.group(2)):
                print(f"KiCad ERC: {found.group(1)} errors, {found.group(2)} warnings. Full report: {full}", file=sys.stderr)
        run(["kicad-cli", "sch", "erc", "--severity-error", "--exit-code-violations", "-o", str(report), str(schematic)])
        run(["kicad-cli", "sch", "export", "netlist", "--format", "spice",
             "-o", str(exported), str(schematic)])
    except FileNotFoundError as exc:
        raise ValueError("kicad-cli not found on PATH") from exc
    except subprocess.CalledProcessError as exc:
        if "erc" in exc.cmd:
            detail = str(exc.output or exc)[:500]
            if report.is_file():
                with report.open(errors="replace") as stream:
                    detail = stream.read(500).strip() or detail
            raise ValueError(f"KiCad ERC failed: {detail}") from exc
        raise ValueError(f"KiCad SPICE export failed: {str(exc.output or exc)[:300]}") from exc
    if not exported.is_file() or not 0 < exported.stat().st_size <= 65536:
        raise ValueError("expected a nonempty KiCad indicator export up to 64 KiB")
    return exported


def solve(path, r_ohm=None, run=_run, *, schematic=None):
    """Use the exact led.cir bytes as the revision for the workshop transfer."""
    path = Path(path)
    result = {}
    try:
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            if schematic is not None:
                exported = _export(schematic, Path(folder), run, path.parent)
                raw = exported.read_bytes()
                r_ohm, template = parse_kicad(raw)
                if path.is_file():
                    with path.open("rb") as existing:
                        if b"{CTL}" in existing.read(65536):
                            raise ValueError("led.cir is a SPICE template. Choose a separate output folder.")
            else:
                _check_r1(r_ohm)
                raw = path.read_bytes()
                if b"{CTL}" not in raw or b"{R}" not in raw:
                    raise ValueError("expected {CTL} and {R} in the indicator netlist")
                template = raw.replace(b"{R}", format(r_ohm, ".17g").encode())
            result.update(netlistHash=hashlib.sha256(raw).hexdigest(), rOhm=r_ohm)
            version = re.search(r"\bngspice[-\s]+(\d+(?:\.\d+)*)", run(["ngspice", "--version"]), re.I)
            if not version:
                raise ValueError("missing ngspice version")
            result["ngspice"] = version[1]
            points = {}
            deck = Path(folder) / "point.cir"
            for state, ctl in (("open", b"0"), ("closed", b"1")):
                deck.write_bytes(template.replace(b"{CTL}", ctl))
                points[state] = parse_point(run(["ngspice", "-n", "-b", str(deck)]))
            if schematic is not None:
                exported.replace(path)
        result.update(points)
    except subprocess.CalledProcessError as exc:
        result["error"] = f"ngspice solve failed: {str(exc.output or exc)[:500]}"
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        result["error"] = str(exc)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["solve", "kicad"])
    parser.add_argument("source", type=Path, help="SPICE template (solve) or .kicad_sch (kicad)")
    parser.add_argument("--r", type=float, help="R1 in ohms for solve only")
    parser.add_argument("-o", "--output", type=Path, help="result JSON (kicad also writes led.cir beside it)")
    args = parser.parse_args(argv)
    output = args.output or args.source.with_suffix(".json")
    if output.resolve() == args.source.resolve():
        parser.error("choose an output path different from the netlist")
    if args.command == "kicad":
        netlist = output.with_name("led.cir")
        if args.r is not None:
            parser.error("kicad reads R1 from the schematic, omit --r")
        if netlist.resolve() in (output.resolve(), args.source.resolve()):
            parser.error("keep led.cir separate from the schematic and output JSON")
        result = solve(netlist, schematic=args.source)
    else:
        if args.r is None:
            parser.error("solve requires --r")
        result = solve(args.source, args.r)
    output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    if "error" in result:
        print(result["error"], file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
