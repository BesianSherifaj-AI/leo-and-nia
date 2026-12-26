"""Use the approved shared photo service when this Windows session cannot
create Playwright's named pipes. The test has its own Room and all pages
are the project's real modules. The shared browser may have a shader cache.
Run from the working copy with py -3.11 egg/tests/lab/room_service.py label.
"""
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import threading
from room_stream import HERE, ROOT, memory

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('label')
    parser.add_argument('--memory',action='store_true')
    opts=parser.parse_args()
    if not opts.label.replace('-','').isalnum(): parser.error('invalid run label')
    out=ROOT/'work'/'r3'/opts.label
    out.mkdir(parents=True,exist_ok=True)
    os.environ['TEMP']=os.environ['TMP']=str(out)
    import server
    run=secrets.token_hex(16)
    base='/lab/'+run
    mem={}
    def mark(key):
        if opts.memory:
            mem[key]=memory()
            print(key,mem[key],'MiB',flush=True)
            (out/'memory.json').write_text(json.dumps(mem))
    class Test(server.Handler):
        def do_GET(self):
            if not self._local():return self.respond({},404)
            if self.path==base:
                return self.respond(b'<!doctype html><link rel="icon" href="/icon.svg"><body><script src="/room-service.js"></script>',kind='text/html')
            if self.path==base+'/config':
                return self.respond(dict(live=room.live_url,worker=room.runtime.worker_key,ws=room.runtime.url,studio=room.studio_url,memory=opts.memory))
            if self.path in ('/room-service.js','/room-stream.js'):
                return self.respond((HERE/self.path[1:]).read_bytes(),kind='text/javascript')
            if self.path.startswith('/live?'):
                raw=server.STATIC['/live'].read_bytes().replace(b'<head>',b'<head><script src="/room-stream.js"></script>')
                return self.respond(raw,kind='text/html')
            return super().do_GET()
        def do_POST(self):
            if self.path.startswith(base+'/') and self._local() and self.headers.get('Origin')==room.origin:
                key=self.path.split('/')[-1]
                size=int(self.headers.get('Content-Length',0))
                if size>4_000_000:return self.respond({},413)
                value=json.loads(self.rfile.read(size))
                if key in ('start','result','studio'):
                    (out/(key+'.json')).write_text(json.dumps(value,indent=1),encoding='utf8')
                if key in ('baseline','worker','studio','stream','steady','viewsClosed'):mark(key)
                return self.respond({})
            return super().do_POST()
    with tempfile.TemporaryDirectory(dir=out) as data:
        room=server.Room(18981,Path(data),22,40)
        room.auto_model='none'
        room.RequestHandlerClass=Test
        threading.Thread(target=room.serve_forever,daemon=True).start()
        mark('before')
        try:
            p=subprocess.run([sys.executable,str(ROOT.parent/'tools/shot.py'),'.',str((out/'stream.jpg').relative_to(ROOT)),
                '--size','1280x720','--page','tests/lab/room-stream.html','--js','window.lab.info()','run='+run],
                cwd=ROOT,capture_output=True,encoding='utf8',errors='replace')
            print(p.stdout[:850].replace(run,'[run]'))
            if opts.memory:
                import time
                time.sleep(1.2)
                mark('closed')
            if not (out/'result.json').is_file():raise RuntimeError('no benchmark output')
            r=json.loads((out/'result.json').read_text(encoding='utf8'))
            for k,v in r['phases'].items():print(k,{key:round(val,2) for key,val in v.items()})
        finally:
            room.shutdown()
            room.close_all()

if __name__=='__main__':
    main()
