"""Refit both grooms to published shapes. Run via the project Blender wrapper."""
import sys
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).parent))
from grow import bake

shared=Path.cwd().parent/'share/person2'
if not (shared/'READY-head').is_file():
    raise RuntimeError('Missing frozen head shapes')
for who in ('nia','leo'):
    args=SimpleNamespace(head=shared/f'head-{who}.glb',body=shared/f'body-{who}.glb' if (shared/'READY-body').is_file() else None,
                         material='head',out=None)
    bake(who,args)
