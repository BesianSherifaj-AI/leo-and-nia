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
desktop = __name__ == '__main__' and '--desktop' in sys.argv
if desktop:
    (base / 'data').mkdir(exist_ok=True)
    sys.stdout = sys.stderr = (base / 'data' / 'launcher.log').open('a',encoding='utf-8',buffering=1)
    def report(kind, error, tb):
        import ctypes, traceback
        traceback.print_exception(kind,error,tb)
        ctypes.windll.user32.MessageBoxW(None,str(error)[:350]+'\n\nSee data\\launcher.log','Leo & Nia',16)
    sys.excepthook = report
os.environ.update(SIM_PORT='18785', SIM_SOLO='', SIM_DATA=str(base / 'data'),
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

def ensure_endpoint():
    # A new copy starts with the bundled grip policies and an empty memory.
    api='http://127.0.0.1:1234/v1/models'
    if not running(api,b'"data"'):
        budget._run('daemon','up','--json')
        for _ in range(6):
            if running(api,b'"data"'):
                break
            time.sleep(.5)
        else:
            budget._run('server','start','--port','1234','--bind','127.0.0.1')

def prepare():
    ensure_endpoint()
    gpu=budget.Nvidia()
    try:
        budget.prepare_residents(gpu)
    finally:
        gpu.close()

if __name__=='__main__':
    if desktop:
        from desktop import launch
        launch(running,ensure_endpoint)
    elif running(server.ORIGIN+'/',b'Evolution Room'):
        print('Already running at',server.ORIGIN)
    else:
        prepare()
        if sys.platform=='win32':
            asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
        asyncio.run(server.main())
