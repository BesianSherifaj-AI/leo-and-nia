"""Read actual joint and garment positions with the local, isolated browser service."""
from pathlib import Path
import os,sys,threading,re,subprocess
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit
import run

out=Path(os.environ.get('WEAR_PROBE',run.WORK/'w3'/'measure')).resolve()
out.mkdir(exist_ok=True,parents=True)
run.WEB=Path(os.environ.get('W3_WEB',run.WEB)).resolve()
run.FILES={}
class Local(run.Local):
    def translate_path(self,path):
        s=urlsplit(path).path
        if os.environ.get('W3_CONTROL') and s.startswith('/web/'):
            control=Path(os.environ['W3_CONTROL']).resolve()
            f=control/s[5:]
            if f.resolve().is_relative_to(control) and f.is_file():return str(f)
        if s.startswith(('/web/','/tests/')):
            dest=run.WEB.parent/s.lstrip('/')
            if not dest.resolve().is_relative_to(run.WEB.parent):return str(run.WEB)
            if s.endswith('/wear/gate/vertices.js'):return str(run.SRC/'vertices.js')
            return str(dest)
        return super().translate_path(path)
    def do_GET(self):
        if self.path.startswith('/vertices?'):
            return self.content(b'<script type="module" src="/tests/lab/make/wear/gate/vertices.js"></script>','text/html')
        super().do_GET()
    def do_POST(self):
        if not re.fullmatch('/measure/[a-zA-Z0-9._-]+',self.path):return self.send_error(404)
        length=int(self.headers['Content-Length'])
        assert length<4<<20
        (out/self.path.split('/')[-1]).write_bytes(self.rfile.read(length))
        return self.content(b'ok','text/plain')

if __name__=='__main__':
    for name in ['failure.txt','poses.json']:(out/name).unlink(missing_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),Local) as server:
        assert server.server_port!=18960
        threading.Thread(target=server.serve_forever,daemon=True).start()
        subset=sys.argv[1] if len(sys.argv)>1 else ''
        q=f'port={server.server_port}&poses={subset}@0'
        args=[sys.executable,'../tools/shot.py','.',str((out/'service.jpg').relative_to(run.WORK.parent)),'--size','128',
              '--page','tests/lab/make/wear/vertex-probe.html',q]
        result=subprocess.run(args,text=True,capture_output=True)
        print(result.stdout[-460:],result.stderr[-280:])
        server.shutdown()
    if (out/'failure.txt').exists():raise ValueError((out/'failure.txt').read_text()[:900])
    assert result.returncode==0 and (out/'poses.json').exists()
    print('Measured',subset or 'all sixteen poses')
