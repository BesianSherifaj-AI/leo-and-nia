"""Egg-only LM Studio placement. Do not touch any other model instance."""
import asyncio
import ctypes as ct
import json
import subprocess
import sys

ALIAS = 'egg-awareness'
MODEL = 'qwen3.5-2b'
RESIDENT_MODELS = {'Leo':'evolution-leo', 'Nia':'evolution-nia'}
CONTEXT = 32768
SLOTS = 4
LIMIT = 18_000_000_000
MIB = 1024 * 1024
RESERVE = 640 * MIB
LOAD_ALLOWANCE = 3400 * MIB

class Nvidia:
    def __init__(self,index=0):
        self.api = ct.CDLL('libnvidia-ml.so.1' if sys.platform.startswith('linux') else 'nvml.dll')
        self.device = ct.c_void_p()
        if self.api.nvmlInit_v2() or self.api.nvmlDeviceGetHandleByIndex_v2(index, ct.byref(self.device)):
            raise OSError('No primary NVIDIA device')

    def memory(self):
        info = (ct.c_ulonglong * 3)()
        if self.api.nvmlDeviceGetMemoryInfo(self.device, ct.byref(info)):
            raise OSError('GPU memory unavailable')
        # Includes driver reservations where reported by NVML.
        return info[0],info[2]

    def used(self):
        return self.memory()[1]

    def close(self):
        self.api.nvmlShutdown()

def _run(*args):
    return subprocess.run(['lms',*args],check=True,timeout=90,capture_output=True,
                          encoding='utf8',errors='replace',
                          creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).stdout

def _existing():
    item=next((x for x in json.loads(_run('ps','--json')) if x.get('identifier')==ALIAS),None)
    if item and (item.get('modelKey')!=MODEL or not item.get('vision')):
        raise RuntimeError('Unexpected model for Egg alias. Leaving it untouched.')
    return item

def _load(placement):
    _run('load',MODEL,'--gpu',placement,'-c','4096','--parallel','2','--identifier',ALIAS,'-y')

def _cpu():
    if not _existing():
        return
    print('Egg memory reserve reached. Moving only egg-awareness to CPU.',flush=True)
    _run('unload',ALIAS)
    _load('off')
    print('Isolated model on CPU. Latency may increase.',flush=True)

def placement(used):
    return 'max' if used + LOAD_ALLOWANCE + RESERVE < LIMIT else 'off'

def prepare_residents(device):
    """Do not replace an already loaded alias, including the older room's instance."""
    for alias in RESIDENT_MODELS.values():
        def status():
            return next((m for m in json.loads(_run('ps','--json')) if m.get('identifier')==alias),None)
        item=status()
        if item is None:
            if placement(device.used())!='max':
                raise RuntimeError('Insufficient GPU headroom for '+alias)
            _run('load',MODEL,'--gpu','max','-c',str(CONTEXT),'--parallel',str(SLOTS),'--identifier',alias,'-y')
            item=status()
        if not item or (item.get('modelKey'),item.get('vision'),item.get('parallel'),item.get('contextLength')) != (MODEL,True,SLOTS,CONTEXT):
            raise RuntimeError('Check LM Studio instance '+alias+' (Qwen3.5 2B, 32768 context, 4 parallel). Left untouched.')
        if not 0 < device.used() < LIMIT-RESERVE:
            raise RuntimeError('The isolated room needs more GPU headroom')

async def watch():
    # One-way downshift prevents repeated transfers at a fluctuating threshold.
    device=None
    try:
        try:
            device=Nvidia()
        except OSError:
            print('NVML unavailable. New Egg loads will use CPU.',flush=True)
        active=await asyncio.to_thread(_existing)
        if not active:
            mode=placement(device.used()) if device else 'off'
            await asyncio.to_thread(_load,mode)
            if mode=='off':
                return
        if not device:
            return
        print('Egg memory guard active, 18 GB total, including other applications.',flush=True)
        while True:
            if device.used() >= LIMIT-RESERVE:
                await asyncio.to_thread(_cpu)
                return
            await asyncio.sleep(1)
    except (OSError,RuntimeError,ValueError,subprocess.SubprocessError) as error:
        print('Egg memory guard unavailable:',str(error)[:200],flush=True)
    finally:
        if device:
            device.close()
