"""Prints what a resident would read for one captured turn context, for an engine test."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import resident

turns = json.load(sys.stdin)
json.dump([resident._evidence(t["c"], t["kind"], []) for t in turns], sys.stdout)
