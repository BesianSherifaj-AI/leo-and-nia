"""Refit both grooms to published shapes. Run via the project Blender wrapper."""
import sys
import json
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).parent))
from grow import bake

shared=Path.cwd().parent/'share/person2'
if not all((shared/name).is_file() for name in ('READY-head-2','READY-body-2')):
    raise RuntimeError('Missing final head or body shapes')
profiles=json.loads((shared/'hairline.json').read_text(encoding='utf8'))
for who in ('nia','leo'):
    args=SimpleNamespace(head=shared/f'head2-{who}.glb',body=shared/f'body2-{who}.glb',
                         material='head',out=None,profile=profiles[who])
    bake(who,args)
