"""Start the isolated room in the foreground or report an existing listener."""
import asyncio
import os
from pathlib import Path
import sys
import time
from urllib.request import urlopen
from urllib.error import URLError

base = Path(__file__).resolve().parent
sys.path.insert(0,str(base / 'room'))
sys.dont_write_bytecode = True
os.environ.update(SIM_PORT='18749', SIM_SOLO='', SIM_DATA=str(base / 'data'),
                  SIM_MODEL='egg-awareness', SIM_VOICE_HOME=str(base / 'data' / 'voice'))
import gpu_budget as budget
import server

def running(url, marker):
    try:
        with urlopen(url, timeout=3) as response:
            if marker in response.read(12000):
                return True
            raise RuntimeError('Unexpected local service at '+url)
    except URLError as error:
        if isinstance(error.reason, ConnectionRefusedError):
            return False
        raise

def prepare():
    if not server.DATA.is_file():
        raise RuntimeError('The isolated save is missing')
    api='http://127.0.0.1:1234/v1/models'
    if not running(api,b'"data"'):
        budget._run('daemon','up','--json')
        for _ in range(6):
            if running(api,b'"data"'):
                break
            time.sleep(.5)
        else:
            budget._run('server','start','--port','1234','--bind','127.0.0.1')
    gpu=budget.Nvidia()
    try:
        if not budget._existing():
            budget._load(budget.placement(gpu.used()))
        if not budget._existing() or not 0 < gpu.used() < budget.LIMIT-budget.RESERVE:
            raise RuntimeError('The isolated model needs more GPU headroom')
    finally:
        gpu.close()

if __name__=='__main__':
    if running(server.ORIGIN+'/',b'Awareness Lab'):
        print('Already running at',server.ORIGIN)
    else:
        prepare()
        if sys.platform=='win32':
            asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
        asyncio.run(server.main())
