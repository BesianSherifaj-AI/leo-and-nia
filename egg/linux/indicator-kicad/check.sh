#!/bin/bash
# Run from a writable directory. An optional argument selects a local indicator.py.
set -eu
src=$(cd "$(dirname "$0")" && pwd)
helper=${1:-"$src/../indicator.py"}
if [[ $# == 0 && ! -f $helper ]]; then helper=/usr/local/bin/indicator.py; fi
helper=$(realpath "$helper")
work=$(mktemp -d "$PWD/indicator-check.XXXXXX")
cp "$src"/indicator.kicad_{pro,sch} "$work/"
cd "$work"
sch=indicator.kicad_sch

echo "=== KiCad version ==="
kicad-cli version
echo "=== ERC ==="
status=0
# The full report with every warning is always shown. Only an ERC error stops the solve.
kicad-cli sch erc --severity-all -o erc.rpt "$sch" || true
if [[ -f erc.rpt ]]; then cat erc.rpt; fi
kicad-cli sch erc --severity-error --exit-code-violations -o erc-errors.rpt "$sch" >/dev/null || status=$?
# Capture the export even on an ERC violation, but never solve a failed check.
echo "=== SPICE export ==="
kicad-cli sch export netlist --format spice -o out.cir "$sch"
cat out.cir
echo "=== End export ==="
if (( status )); then exit "$status"; fi

solve_indicator() {
    echo "=== R1 $1 ohms ==="
    local code=0
    python3 "$helper" kicad "$sch" -o out.json || code=$?
    if [[ -f out.json ]]; then cat out.json; fi
    if (( code )); then exit "$code"; fi
}

solve_indicator 220
# Only R1 has this Value. Edit the scratch schematic and keep the original export.
grep -q '(property "Value" "220"' "$sch"
sed -i 's/(property "Value" "220"/(property "Value" "440"/' "$sch"
solve_indicator 440
echo "=== Done ==="
echo "The 220 ohm export is in $work/out.cir"
