"""Capture the local /live wardrobe proof. Run through the shared browser slot."""
import argparse, base64, io, json, subprocess, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

SRC=Path(__file__).resolve().parent
WORK=SRC.parents[5]/'work'
HERE=WORK/'w1gate'
HERE.mkdir(exist_ok=True,parents=True)
WEB=WORK.parent/'egg/web'
LOCKED=WORK.parent.parent/'share/person2'
FILES={f'/models/{part}-{who}.glb':LOCKED/f'{part}2-{who}.glb' for part in ['body','head'] for who in ['leo','nia']}
served=set()
class Local(SimpleHTTPRequestHandler):
    # Reuse local connections for the ES module graph and all asset requests.
    protocol_version='HTTP/1.1'
    def __init__(self,*a,**k): super().__init__(*a,directory=str(WEB),**k)
    def log_message(self,*a): pass
    def send_error(self,code,*args,**kwargs):
        if code==404: print('Missing asset',urlsplit(self.path).path[:100],flush=True)
        super().send_error(code,*args,**kwargs)
    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/favicon.ico': return self.content(b'','image/x-icon')
        if path=='/live':
            html=(WEB/'live.html').read_text(encoding='utf8').replace('<head>', '<head><script src="/gate-init.js"></script>').replace('</body>','<script type="module" src="/gate-fixture.js"></script></body>')
            return self.content(html.encode(), 'text/html; charset=utf-8')
        if path=='/gate-init.js': return self.content((SRC/'init.js').read_bytes(),'text/javascript')
        if path=='/sequence.js': return self.content((SRC/'sequence.js').read_bytes(),'text/javascript')
        if path=='/gate-fixture.js': return self.content((SRC/'fixture.js').read_bytes(),'text/javascript')
        if path=='/shots': return self.content(json.dumps(self.server.plan).encode(),'application/json')
        if path in FILES: served.add(path)
        return super().do_GET()
    def translate_path(self,path):
        fixed=FILES.get(urlsplit(path).path)
        return str(fixed) if fixed else super().translate_path(path)
    def list_directory(self,path): self.send_error(404)
    def end_headers(self):
        self.send_header('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:")
        super().end_headers()
    def content(self,data,mime):
        self.send_response(200); self.send_header('Content-Type',mime); self.send_header('Content-Length',str(len(data))); self.end_headers()
        self.wfile.write(data)
    def do_POST(self):
        if self.path=='/result':
            size=int(self.headers['Content-Length'])
            assert size<8<<20
            result=json.loads(self.rfile.read(size))
            if 'error' in result:
                print('Fixture failed:',result['error'][:600],flush=True)
                self.server.failure=result['error']
            elif 'img' in result:
                i=len(self.server.frames)
                image=Image.open(io.BytesIO(base64.b64decode(result.pop('img').split(',')[1]))).convert('RGB')
                assert image.getextrema()[1][1]-image.getextrema()[1][0]>20
                image.save(HERE/f'{self.server.prefix}-{i:02d}.jpg',quality=97,subsampling=0)
                self.server.frames.append(result)
                if self.server.prefix=='smoke' and i==1:
                    pair=Image.new('RGB',(2*image.width,image.height))
                    pair.paste(Image.open(HERE/'smoke-00.jpg'),(0,0));pair.paste(image,(image.width,0))
                    pair.save(HERE/'smoke.jpg',quality=95)
                    print('Both actors captured',flush=True)
            else:
                if 'defaults' in result: self.server.defaults=result['defaults']
                if 'panel' in result: self.server.panel=result['panel']
                print('Live',result,flush=True)
            return self.content(b'ok','text/plain')
        if self.path!='/api/connect': return self.send_error(404)
        self.rfile.read(int(self.headers.get('Content-Length','0')))
        return self.content(b'{"url":"local-fixture","role":"viewer"}','application/json')

NAMES=['Leo','Nia']
VIEWS=['front','side','back']
AREAS=['collar','sleeve','hem','shoe']
POSES=['sitting','squat','running']
HOURS=[14,20.5]
def plan(args):
    if args.details:
        return [dict(who='Leo',distance=1.2),dict(who='Nia',distance=.4,area='sleeve'),
                dict(who='Leo',distance=.4,area='shoe'),dict(who='Nia',distance=2,pose='sitting')]
    if args.smoke: return [dict(who=n) for n in NAMES]
    shots=[dict(who=n,distance=d,hour=h,view=v)
           for d in (3,1.2) for h in HOURS for n in NAMES for v in VIEWS]
    shots.extend(dict(who=n,distance=.4,area=a,hour=h,view=v)
                 for n in NAMES for h in HOURS for a in AREAS for v in VIEWS)
    outfits=json.loads(args.outfits.read_text(encoding='utf-8-sig'))
    assert len(outfits)==10 and all(o['who'] in NAMES and o['ids'] and o['label'] for o in outfits)
    shots.extend(dict(o,distance=2) for o in outfits)
    shots.extend(dict(who=n,distance=2,pose=p) for p in POSES for n in NAMES)
    if args.check:
        return [shots[i] for i in [0,3,1,2,12,18,24,28,32,33,34,35,63,65,69,70,71,*range(82,88)]]
    return shots

def sheet(frames, dest):
    assert len(frames)==88
    W=3940
    dark='#101b23'; white='#f6f4ef'; grey='#b7c7cf'; gold='#efbb79'
    art=Image.new('RGB',(W,8200),dark)
    draw=ImageDraw.Draw(art)
    def put(x,y,text,size,color=white,bold=False):
        font=ImageFont.load_default(size=size)
        draw.text((x,y),text,fill=color,font=font,anchor='lt')
    def tile(i,x,y,w,h):
        im=Image.open(HERE/f'frame-{i:02d}.jpg')
        art.paste(ImageOps.fit(im,(w,h),method=Image.Resampling.LANCZOS),(x,y))
    def label(x,y,txt): put(x,y,txt,27,grey)
    def band(y,text,right):
        draw.line((40,y,W-40,y),fill='#456070',width=2)
        put(40,y+23,text,39,white,True)
        font=ImageFont.load_default(size=30)
        draw.text((W-40,y+28),right,font=font,fill=gold,anchor='rt')
        return y+90
    put(40,36,'W1   /   Wardrobe',65,white,True)
    put(40,125,'Leo and Nia    /    Live camera study    /    Original day and evening lighting',34,grey)
    put(W-530,59,'88 VIEWS     /     THE EGG',32,gold,True)
    y=202
    for k in range(4):
        y=band(y,('3 m    /    Full length' if k<2 else '1.2 m    /    Upper body'),('Day    14:00' if k%2==0 else 'Evening    20:30'))
        w,h=(508,739) if k==0 else (630,836 if k==1 else 725)
        for col in range(6):
            i=6*k+col;spec=frames[i]['spec']
            x=40+col*(w+16)
            tile(i,x,y,w,h)
            label(x,y+h+13,spec['who']+'    /    '+spec['view'].capitalize())
        if k==0:
            x=40+6*(w+16)
            ref=Image.open(WORK/'goal.png').convert('RGB')
            ref=ImageOps.contain(ref,(W-40-x,h),Image.Resampling.LANCZOS)
            art.paste(ref,(x+(W-40-x-ref.width)//2,y+(h-ref.height)//2))
            put(x+18,y+h+13,'Generated photo reference',27,gold,True)
        y+=h+78
    for row in range(4):
        y=band(y,'40 cm    /    '+NAMES[row//2],('Day    14:00' if row%2==0 else 'Evening    20:30'))
        for col in range(12):
            i=24+row*12+col
            x=40+col*321+(col//3)*5
            tile(i,x,y,310,368)
            label(x,y+383,AREAS[col//3].capitalize()+'   /   '+VIEWS[col%3])
        y+=442
    y=band(y,'2 m    /    Ten additional outfits','Day    14:00')
    for col in range(10):
        i=72+col;spec=frames[i]['spec']
        x=40+col*387
        tile(i,x,y,375,560)
        put(x,y+578,spec['label'],28,white,True)
        put(x,y+616,spec['who'],25,grey)
    y+=683
    y=band(y,'2 m    /    Default outfits in motion','Day    14:00')
    for col in range(6):
        i=82+col;spec=frames[i]['spec']
        x=40+col*646
        tile(i,x,y,630,835)
        label(x,y+850,spec['pose'].capitalize()+'    /    '+spec['who'])
    y+=923
    assert y<=art.height
    art=art.crop((0,0,W,y))
    tmp=HERE/'proof-pending.jpg'
    art.save(tmp,quality=94,subsampling=0,optimize=True)
    with Image.open(tmp) as test: test.verify()
    tmp.replace(dest)
    print('Sheet',dest.name,art.size,flush=True)

def capture(shots,prefix,panel=False,size='784x1040',fixed=False):
    served.clear()
    ThreadingHTTPServer.request_queue_size=128
    with ThreadingHTTPServer(('127.0.0.1',0),Local) as server:
        assert server.server_port!=18960
        server.plan=shots+([{'panel':True}] if panel else [])
        server.frames=[];server.failure=None;server.defaults={};server.panel=None;server.prefix=prefix
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            q=f'port={server.server_port}'+('&fixedQuality=1' if fixed else '')+'@'+','.join(map(str,range((len(server.plan)+23)//24)))
            cmd=[sys.executable,'../tools/shot.py','.',str((HERE/'service.jpg').relative_to(WORK.parent)),'--size',size,'--page','tests/lab/make/wear/gate-live.html',q]
            job=subprocess.run(cmd,capture_output=True,text=True)
            print(job.stdout[-850:],job.stderr[-200:],flush=True)
            if 'Shader Error' in job.stdout or 'INVALID_OPERATION' in job.stdout:
                raise RuntimeError('The live shader did not compile')
            if job.returncode or server.failure or [f['spec'] for f in server.frames]!=shots:
                raise RuntimeError('Incomplete capture: '+str(len(server.frames)))
            if served!=set(FILES): raise RuntimeError(f'Missing accepted assets: {set(FILES)-served}')
            if panel and server.panel!='passed': raise RuntimeError('Panel check did not complete')
            if not all(server.defaults.get(n) for n in NAMES): raise RuntimeError('A real body did not receive its default outfit')
            (HERE/(prefix+'-manifest.json')).write_text(json.dumps(server.frames,indent=2))
            print('Captured',len(server.frames))
        finally: server.shutdown()
    return server.frames

def main():
    parser=argparse.ArgumentParser()
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--smoke',action='store_true',help='Front, both residents at 3 m')
    mode.add_argument('--check',action='store_true',help='Selected views plus all poses')
    mode.add_argument('--details',action='store_true')
    parser.add_argument('--panel',action='store_true',help='Check Studio wardrobe drafts for both residents')
    parser.add_argument('--outfits',type=Path,default=SRC/'outfits.json')
    args=parser.parse_args()
    shots=plan(args)
    prefix='details' if args.details else 'smoke' if args.smoke else 'check' if args.check else 'frame'
    frames=capture(shots,prefix,args.panel,'812x1080' if args.details else '650x860')
    if prefix=='frame': sheet(frames,WORK/'gateW1.jpg')
    if prefix=='details':
        contact=Image.new('RGB',(4*812,1080))
        for i in range(4): contact.paste(Image.open(HERE/f'details-{i:02d}.jpg'),(i*812,0))
        contact.save(HERE/'details.jpg',quality=96,subsampling=0)
    if prefix=='check':
        contact=Image.new('RGB',(6*260,4*344),'#101b23')
        for i in range(len(shots)):
            contact.paste(Image.open(HERE/f'check-{i:02d}.jpg').resize((260,344)),(260*(i%6),344*(i//6)))
        contact.save(HERE/'check.jpg',quality=94)
if __name__=='__main__': main()
