"""Offline contact and actuator regression. Never connects to an existing room or trains."""
import json
from explore_awareness import run
from isolated import root

if __name__ == '__main__':
    skills = json.loads((root / 'training/grips.json').read_text(encoding='utf-8'))
    result = run("async skills => (await import('/tests/grip_evolution.js')).run(skills)", skills)
    print(json.dumps(result, indent=2))
