"""Fresh local session. Run via py -3.11 ../tools/slot.py browser -- py -3.11 -X utf8 egg/tests/lab/room_stream.py label [--memory].
No model, saved world, external requests, or host browser profile.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / 'egg'))
sys.dont_write_bytecode = True

def memory():
    command = ['nvidia-smi','--query-gpu=memory.used','--format=csv,noheader,nounits']
    return int(subprocess.check_output(command,text=True).splitlines()[0])

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('label')
    parser.add_argument('--memory',action='store_true')
    parser.add_argument('--port',type=int,default=18981)
    args=parser.parse_args()
    if not args.label.replace('-','').isalnum() or not (18900<=args.port<19000 and args.port!=18960):
        parser.error('choose an isolated run label and project test port')
    out=ROOT/'work'/'r3'/args.label
    out.mkdir(parents=True,exist_ok=True)
    os.environ['TEMP']=os.environ['TMP']=str(out)
    import server
    from playwright.sync_api import sync_playwright
    with tempfile.TemporaryDirectory(dir=out) as data:
        mem={}
        def mark(name):
            if args.memory:
                mem[name]=memory()
                print(name,mem[name],'MiB',flush=True)
        mark('before')
        room=server.Room(args.port,Path(data),22,40)
        room.auto_model='none'
        threading.Thread(target=room.serve_forever,daemon=True).start()
        room.runtime.start()
        room.guard.start()
        try:
            with sync_playwright() as pw:
                limit=time.monotonic()+35
                while room.runtime.worker is None and time.monotonic()<limit:
                    time.sleep(.2)
                if room.runtime.worker is None: raise RuntimeError('worker unavailable')
                if args.memory: time.sleep(2)
                mark('worker')
                browser=pw.chromium.launch(channel='chrome',headless=True,args=[
                    '--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--disable-background-networking',
                    '--disable-renderer-backgrounding','--disable-background-timer-throttling',
                    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
                context=browser.new_context(viewport={'width':1280,'height':720},service_workers='block')
                errors=[]
                page=context.new_page()
                page.on('pageerror',lambda e: errors.append(str(e)[:360]))
                page.on('console',lambda m: errors.append(m.text[:600]) if m.type=='error' and len(errors)<10 else None)
                page.add_init_script(path=HERE/'room-stream.js')
                page.goto(room.live_url+'&sound=0',wait_until='commit')
                try:
                    page.wait_for_function('window.cold?.ready',timeout=85000)
                except Exception:
                    print('Incomplete start',errors[:2],flush=True)
                page.screenshot(path=out/'stream.jpg',quality=92)
                mark('stream')
                for name in ['tier','night','lamp','rain','blocks']:
                    page.evaluate('name=>window.cold.next(name)',name)
                    page.wait_for_function('name=>window.cold.report().phases[name]?.frames>=15',arg=name,timeout=35000)
                page.evaluate("window.cold.next('profile')")
                page.wait_for_function('window.cold.frames()>=48',timeout=20000)
                report=page.evaluate('window.cold.report()')
                report['errors']=errors[:10]
                (out/'stream.json').write_text(json.dumps(report,indent=1),encoding='utf8')
                print('First, shown, pair',report['first'],report['shown'],report['people'],'links',len(report['programs']),'resident',len(report['cached']),'errors',errors[:2],flush=True)
                for k,v in report['phases'].items():
                    print(k,{key:round(val,2) for key,val in v.items()},flush=True)
                if args.memory:
                    studio=context.new_page()
                    studio.goto(room.studio_url,wait_until='commit')
                    studio.wait_for_function("window.egg?.scene.bodyReady('Nia') && window.egg.scene.bodyReady('Leo')",timeout=70000)
                    studio.wait_for_timeout(2000)
                    mark('studio')
                    studio.screenshot(path=out/'studio.jpg',quality=90)
                    (out/'memory.json').write_text(json.dumps(mem),encoding='utf8')
                browser.close()
        finally:
            room.runtime.push('quit')
            room.done.wait(3)
            room.shutdown()
            room.close_all()

if __name__=='__main__':
    main()
