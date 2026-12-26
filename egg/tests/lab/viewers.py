"""Run real viewer pages in an isolated browser slot, with an in-memory world only.
py -3.11 ../tools/slot.py browser -- py -3.11 -B egg/tests/lab/viewers.py --seconds 30 --run smoke
"""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import secrets
import sys
import subprocess
import base64
import tempfile
import time
from urllib.request import urlopen
import threading
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / 'web'
LAB = ROOT / 'tests' / 'lab'

def launch(out,token,seconds):
    from websockets.sync.client import connect
    with tempfile.TemporaryDirectory(dir=out,ignore_cleanup_errors=True) as tmp:
        cmd=[r'C:\Program Files\Google\Chrome\Application\chrome.exe',
             '--headless','--no-first-run','--no-default-browser-check','--user-data-dir='+tmp,
             '--remote-debugging-port=0','--enable-precise-memory-info','--disable-background-networking',
             '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--window-size=1920,1080',
             '--disable-renderer-backgrounding','--disable-background-timer-throttling','about:blank']
        with (out/'chrome.log').open('wb') as log:
            proc=subprocess.Popen(cmd,stdout=log,stderr=log)
            try:
                port=Path(tmp)/'DevToolsActivePort'
                for _ in range(80):
                    if port.is_file() or proc.poll() is not None:break
                    time.sleep(.25)
                if not port.is_file():raise RuntimeError('Chrome did not start. See chrome.log')
                url='http://127.0.0.1:'+port.read_text().splitlines()[0]+'/json/list'
                with urlopen(url,timeout=5) as response:
                    page=next(p for p in json.load(response) if p['type']=='page' and p['url']=='about:blank')
                with connect(page['webSocketDebuggerUrl'],max_size=20_000_000) as ws:
                    seq=0
                    def send(method,**params):
                        nonlocal seq
                        seq+=1
                        ws.send(json.dumps(dict(id=seq,method=method,params=params)))
                        while True:
                            packet=json.loads(ws.recv(timeout=seconds+120))
                            if packet.get('id')==seq:return packet['result']
                    send('Emulation.setDeviceMetricsOverride',width=1920,height=1080,deviceScaleFactor=1,mobile=False)
                    send('Page.navigate',url=f'http://127.0.0.1:17617/lab/{token}?seconds={seconds}')
                    time.sleep(.6)
                    result=send('Runtime.evaluate',expression="window.lab.step().then(()=>window.lab.info())",awaitPromise=True,returnByValue=True)
                    print(str(result)[:500],flush=True)
                    jpg=send('Page.captureScreenshot',format='jpeg',quality=94)
                    (out/'both.jpg').write_bytes(base64.b64decode(jpg['data']))
                    send('Browser.close')
                    proc.wait(timeout=10)
            finally:
                if proc.poll() is None:proc.terminate();proc.wait(timeout=10)

def run(args):
    out=ROOT.parent/'work'/args.run
    out.mkdir(exist_ok=True,parents=True)
    if (out/'stats.jsonl').exists():raise ValueError('Choose a fresh --run name.')
    token=secrets.token_hex(16)
    script=(LAB/'room-memory.mjs').read_text('utf8').replace('export function ledger','window.watchGraphics=function')
    wire=(script+'\n;(()=>{'+(LAB/'viewer-wire.js').read_text('utf8')+'})();').encode()
    class Test(BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def answer(self,data,kind):
            self.send_response(200)
            self.send_header('Content-Type',kind)
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        def do_GET(self):
            path=urlsplit(self.path).path
            if path=='/lab/'+token:
                mode=b' data-close' if args.close else b''
                return self.answer(b'<!doctype html><link rel="icon" href="/icon.svg"><body'+mode+b' style="margin:0;background:#14151a"><script src="/tests/lab/viewer-run.js"></script>', 'text/html')
            if path=='/wire.js':return self.answer(wire,'text/javascript')
            path={'/':'/index.html','/live':'/live.html'}.get(path,path)
            file=(ROOT/path[1:] if path.startswith(('/tests/','/web/')) else WEB/path[1:]).resolve()
            if not (file.is_relative_to(WEB) or file.is_relative_to(ROOT/'tests')) or not file.is_file() or file.suffix not in {
                '.html','.js','.mjs','.css','.glb','.bin','.json','.svg','.jpg','.png','.webp','.rgb9','.woff2','.wasm','.ogg','.wav','.mp3','.jpeg','.hdr','.exr','.ktx2'}:
                return self.send_error(404)
            kind={'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm'}.get(file.suffix) or mimetypes.guess_type(str(file))[0] or 'application/octet-stream'
            data=file.read_bytes()
            if file.suffix=='.html':
                # Fixtures refer to /web while the real server publishes the same modules at /.
                data=data.replace(b'<html lang="en">',b'<html lang="en"><script type="importmap">{"imports":{"/web/":"/"}}</script><script src="/wire.js"></script>')
            self.answer(data,kind)
        def do_POST(self):
            if self.path!='/lab/'+token or self.headers.get('Origin')!='http://127.0.0.1:17617':return self.send_error(403)
            n=int(self.headers.get('Content-Length',0))
            if not 0<n<4_000_000:return self.send_error(413)
            value=json.loads(self.rfile.read(n))
            with (out/'stats.jsonl').open('a',encoding='utf8') as f:print(json.dumps(value),file=f)
            self.answer(b'{}','application/json')
    with ThreadingHTTPServer(('127.0.0.1',17617),Test) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            if args.service:
                photo=subprocess.run([sys.executable,'../tools/shot.py','.',str((out/'both.jpg').relative_to(ROOT.parent)),
                    '--size','2560x720','--page','tests/lab/viewers.html','--js','window.lab.info()',
                    f'run={token}&seconds={args.seconds}'],cwd=ROOT.parent)
                # The photo client times out at ten minutes including startup.
                # Let a running measurement finish writing its final samples.
                if photo.returncode and args.seconds>=590 and (out/'stats.jsonl').exists():
                    time.sleep(25)
                elif photo.returncode:raise RuntimeError('No photo from service')
            else:launch(out,token,args.seconds)
        finally:server.shutdown()
    rows=[json.loads(r) for r in (out/'stats.jsonl').read_text('utf8').splitlines()]
    for row in rows:
        if 'error' in row:print(row['error'][:500])
    assert rows[-1].get('pass') and not any('error' in r for r in rows), 'See stats.jsonl'

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--seconds',type=int,default=30)
    cli.add_argument('--service',action='store_true',help='Use shot.py for a short smoke test')
    cli.add_argument('--close',action='store_true',help='Keep the close shot for the entire run')
    cli.add_argument('--run',default='viewers',type=lambda s:s if s.replace('-','').isalnum() else cli.error('Invalid name'))
    run(cli.parse_args())
