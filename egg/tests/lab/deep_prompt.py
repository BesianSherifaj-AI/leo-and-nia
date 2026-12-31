"""Prints the messages a deep session would send for one captured context, for an engine test."""
import json
import sys
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import deepthink
import inference

with mock.patch.object(inference, "status", lambda *a, **k: {"sees": False}):
    json.dump(deepthink.messages(json.load(sys.stdin)), sys.stdout)
