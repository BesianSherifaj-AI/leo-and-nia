"""Independent whole-device monitoring for CPU and room experiments."""
from pathlib import Path
import sys,time,os
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from gpu_budget import Nvidia, LIMIT, RESERVE

def check(device,wait=90):
    deadline=time.monotonic()+wait
    while device.used()>=LIMIT-RESERVE:
        if time.monotonic()>=deadline:
            raise RuntimeError('No GPU headroom for room experiments')
        time.sleep(.5)
if __name__=='__main__':
    d=Nvidia()
    path=Path(sys.argv[1])
    with path.open('a',encoding='utf8') as f:
        while not path.with_suffix('.stop').exists():
            used=d.used()
            print(time.time(),used,file=f,flush=True)
            time.sleep(.5)
    d.close()
