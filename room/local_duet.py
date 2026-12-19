"""Opt-in LM Studio placement for one desktop room. No loads on import."""
import json
import re
import secrets
import subprocess
from pathlib import Path

import gpu_budget as gpu

TEXT = 'qwen3.5-9b'
DIALOGUE = ('speech', 'focus', 'dialogue')
# Keep the logical aliases stable in saves. Never adopt another app's aliases.
SPECS = {
    'leo': (gpu.MODEL, gpu.CONTEXT, gpu.SLOTS, 3400),
    'nia': (gpu.MODEL, gpu.CONTEXT, gpu.SLOTS, 3400),
    'speech': (TEXT, 16384, 2, 7500),
}
active = None


def processes():
    return {item['identifier']: item for item in json.loads(gpu._run('ps', '--json'))}


class Models:
    def __init__(self, folder):
        self.record = Path(folder) / 'desktop-session.txt'
        self.prefix = 'leo-nia-' + secrets.token_hex(10) + '-'
        self.closing = False

    def alias(self, role):
        return self.prefix + role

    def route(self, payload):
        if self.closing:
            raise RuntimeError('Room is offloading')
        logical = payload['model']
        if logical not in gpu.RESIDENT_MODELS.values():
            return payload
        schema = payload.get('response_format', {}).get('json_schema', {}).get('name')
        role = 'speech' if schema in DIALOGUE else logical.removeprefix('evolution-')
        return dict(payload, model=self.alias(role))

    def catalog(self, models):
        public = {k:v for k,v in models.items() if not k.startswith('leo-nia-')}
        # A missing desktop model must never fall back to the older room.
        for owner, logical in gpu.RESIDENT_MODELS.items():
            public.pop(logical, None)
            if models.get(self.alias(owner.lower())) and self.alias('speech') in models:
                public[logical] = True
        return public

    def prepare(self, progress):
        global active
        if self.record.exists():
            self.release()  # Recover only this installation's interrupted session.
        self.closing = False
        found = {item['modelKey']:item for item in json.loads(gpu._run('ls', '--json'))}
        for key in (gpu.MODEL, TEXT):
            if key not in found or (key == gpu.MODEL and not found[key].get('vision')):
                raise RuntimeError('Install '+key+' in LM Studio, then try again.')
        device = gpu.Nvidia()
        try:
            # Preflight the weights, then check each remaining allocation against
            # the actual usage. Estimates include the projection and KV buffers.
            need = sum(found[key].get('sizeBytes') or size*gpu.MIB
                       for key,_,_,size in SPECS.values())
            total, used = device.memory()
            ceiling = min(total, gpu.LIMIT) - gpu.RESERVE
            if not 0 < used < ceiling - need:
                raise RuntimeError('GPU is busy. Close other GPU workloads and try again. '
                                   'No other models were stopped.')
            self.record.parent.mkdir(parents=True, exist_ok=True)
            with self.record.open('x', encoding='ascii') as f:
                f.write(self.prefix)
            for role,(key,context,parallel,allowance) in SPECS.items():
                if device.used() + allowance * gpu.MIB >= ceiling:
                    raise RuntimeError('GPU is too busy for the room.')
                alias = self.alias(role)
                progress({'leo':'Loading Leo’s vision and movement…',
                          'nia':'Loading Nia’s vision and movement…',
                          'speech':'Loading 9B reasoning and dialogue…'}[role])
                gpu._run('load', key, '--gpu', 'max', '-c', str(context),
                         '--parallel', str(parallel), '--identifier', alias, '-y')
                item = processes().get(alias, {})
                if (item.get('modelKey') != key or item.get('contextLength') != context
                        or item.get('parallel') != parallel or (key == gpu.MODEL and not item.get('vision'))):
                    raise RuntimeError('LM Studio could not prepare '+role+'. Check model settings.')
                if not 0 < device.used() < ceiling:
                    raise RuntimeError('GPU reserve reached. Close other GPU workloads.')
            active = self
        finally:
            device.close()

    def release(self):
        global active
        self.closing = True
        if not self.record.exists():
            return
        prefix = self.record.read_text(encoding='ascii')
        if not re.fullmatch(r'leo-nia-[0-9a-f]{20}-', prefix):
            raise RuntimeError('Invalid desktop session record. No models were removed.')
        live = processes()
        for role,(key,*_) in reversed(SPECS.items()):
            alias = prefix + role
            if alias in live and live[alias].get('modelKey') == key:
                try:
                    gpu._run('unload', alias)
                except (OSError, TimeoutError, subprocess.SubprocessError):
                    pass  # Verify actual state below, and free other owned instances.
        remaining = processes()
        if any(prefix + role in remaining for role in SPECS):
            raise RuntimeError('Could not verify offload. Check LM Studio and retry.')
        self.record.unlink()
        if active is self:
            active = None
