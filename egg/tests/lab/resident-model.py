"""Exercise the worker, Studio and live view from this copy using synthetic replies.

From the checkout root with the lab shot service running, use
    py -3.11 -B ../tools/slot.py browser -- py -3.11 -B -X utf8 egg/tests/lab/resident-model.py

Add --live for the stream screenshot. Both modes verify both viewers.
--recorded RUN own-5 replays a real trial's desk replies, including its print.
--through-print stops replay at the first print request and observes the queue.
--place-copy explicitly adds a fixture print for a save-only order.
Results go to work/m36/runner-supported-{studio,live}.{jpg,log}. No saved world or model is used.
"""
import json, re, secrets, subprocess, sys, threading
from urllib.parse import urlsplit,parse_qs
from pathlib import Path
from http.server import ThreadingHTTPServer
from types import SimpleNamespace
lab=Path(__file__).resolve().parent
out=lab.parents[2]/'work/m36'
sys.path.insert(0,str(lab.parents[1]))
import server


# No normal Room startup, saving, model, mic, voice or settings. Keep production HTTP, CSP and sockets.
class TestHandler(server.Handler):
    def respond(self,result,code=200,kind="application/json",cache="no-store"):
        # A frame's load event is too late to catch a top-level module failure.
        if self.path.split('?')[0] in ('/','/live','/worker.html') and code==200 and isinstance(result,bytes):
            result=result.replace(b'<script',b'<script src="/lab-errors.js"></script><script',1)
        if code>=400:
            record("HTTP",code,self.path.split('?')[0])
        return super().respond(result,code,kind,cache)
    # Only this ephemeral test room can be framed by the loopback lab.
    # The production script and WASM policies stay intact.
    def send_header(self,name,value):
        if name=='Content-Security-Policy' and getattr(self.server,'outer',None):
            value=value.replace("frame-ancestors 'self'","frame-ancestors 'self' "+self.server.outer)
        return super().send_header(name,value)
    def do_POST(self):
        if self.path not in {'/api/connect','/api/status','/api/load','/api/save','/api/stagefeed'}:
            return self.respond({},403)
        return super().do_POST()
    def do_GET(self):
        if self.path.startswith('/runner.html?outer='):
            outer=parse_qs(urlsplit(self.path).query)['outer'][0]
            if not re.fullmatch(r'http://(?:127[.]0[.]0[.]1|localhost):[0-9]+',outer):return self.respond({},403)
            self.server.outer=outer
            record('Lab frame',outer)
        if self.path.split('?')[0] in ['/worker.html','/','/live']:record('GET',self.path.split('?')[0])
        if self.path=='/fixture' and self._local():
            return self.respond([self.server.host_key,self.server.runtime.worker_key,self.server.runtime.url,self.server.stream_key])
        return super().do_GET()

class TestRoom(server.Room):
    def __init__(self):
        self.host_key,self.stream_key=(secrets.token_urlsafe(32) for _ in range(2))
        ThreadingHTTPServer.__init__(self,(server.HOST,0),TestHandler)
        self.origin=f'http://127.0.0.1:{self.server_port}'
        self.runtime=server.Runtime(self)
        self.runtime.think=reply
        self.status=lambda:dict(ready=True,label='Test replies',device='test',sees=False,room=8192,slots=1,minute=0,memory=dict(ram=0,ramLimit=1),voices=[],stage={},audience={})
        self.stage=SimpleNamespace(feed=lambda data:{'enabled':False})
    def load(self):return dict(revision=0,state=None)
    def save(self,data):return dict(revision=data['revision']+1)


log=[]
def record(*args):
    line=' '.join(map(str,args))
    print(line,flush=True)
    log.append(line)
    logfile.write_text('\n'.join(log)+'\n',encoding='utf8')

source='''show(cylinder(40, 10, 40, 32), "Foot", "brass")
show(move(cylinder(9, 63, 9, 24), 0, 36, 0), "Post", "oak")
show(move(cylinder(14, 8, 25, 32), 0, 64, 0), "Support", "brass")
show(move(torus(26, 6, 32, 12), 0, 67, 0), "Halo", "#007e97")'''
answers=iter([dict(do='open app',name='model'),dict(do='model build',name='Halo',program=source),
              dict(do='model save',name='Halo'),dict(do='model print',program='{"size":1.6,"x":30,"z":30}'),dict(do='leave')])
def reply(conn,body):
    num,kind,c=json.loads(body)
    r=next(answers,None) if kind=='code' and c['name']=='Leo' else None
    record('question',num,kind,c['name'],c.get('feedback','')[:250],'=>',r)
    conn.send(json.dumps(['thought',num,r,None if r else 'No fixture response']))

def run():
    global logfile,source,answers
    live='--live' in sys.argv
    name='supported-live' if live else 'supported-studio'
    replay='--recorded' in sys.argv
    if replay:
        i=sys.argv.index('--recorded')
        run_name,case=sys.argv[i+1:i+3]
        if not re.fullmatch(r'[a-zA-Z0-9_-]{1,40}',run_name) or not re.fullmatch(r'own-\d+',case):
            raise ValueError('Expected run name and model trial id.')
        lines=(out.parent/run_name/'after/results.jsonl').read_text('utf8').splitlines()
        row=next(r for r in map(json.loads,lines) if r['id']==case and r['live'])
        source=row['artifact']['savedSource']
        commands=[q['reply'] for q in row['calls'] if q['kind']=='code' and q['name']=='Leo' and q.get('reply')]
        printed=any(c.get('do')=='model print' for c in commands)
        if printed and '--through-print' in sys.argv:
            stop=next(i+1 for i,r in enumerate(commands) if r.get('do')=='model print')
            commands=commands[:stop]
        if not printed:
            if '--place-copy' not in sys.argv:
                raise ValueError('This trial never requested a print.')
            leave=next((i for i,r in enumerate(commands) if r.get('do')=='leave'),len(commands))
            commands.insert(leave,dict(do='model print',program='{"size":1.6,"x":30,"z":30}'))
        answers=iter(commands)
        name=run_name+'-'+case+('-copy' if not printed else '')+('-live' if live else '-studio')
    out.mkdir(parents=True,exist_ok=True)
    logfile=out/f'runner-{name}.log'
    if replay:record('Recorded desk replies',run_name,case,'print chosen in trial:',printed,'commands replayed:',len(commands))
    node=json.loads(subprocess.check_output(
        ['node','--disallow-code-generation-from-strings',str(lab/'resident-geometry.js')]+(['--recorded'] if replay else []),
        input=source.encode('utf8'),timeout=15))
    record('Node proof',json.dumps(node))
    room=TestRoom()
    threading.Thread(target=room.serve_forever,daemon=True).start()
    record('Fresh Studio at',room.origin,'and',room.runtime.url,'using fixture replies only.')
    server.STATIC['/runner.html']=server.ROOT/'tests/lab/resident-model.html'
    server.STATIC['/resident-model.js']=server.ROOT/'tests/lab/resident-model.js'
    server.STATIC['/resident-geometry.js']=lab/'resident-geometry.js'
    server.STATIC['/lab-errors.js']=lab/'resident-errors.js'
    try:
        cmd=[sys.executable,'-B','../tools/shot.py','.', f'work/m36/runner-{name}.jpg','port='+str(room.server_port)+('&stream=1' if live else ''),
             '--page','tests/lab/resident-model.html','--size','1440x900','--js','window.result']
        p=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=160)
        record(p.stdout)
        if p.returncode:raise RuntimeError('Browser proof did not run')
        proof,photo=map(json.loads,p.stdout.strip().splitlines()[-2:])
        if any(line.startswith("HTTP ") for line in log) or not proof.get('passed') or proof['errors'] or photo['errors'] or not photo['saved']:
            raise RuntimeError('Browser proof incomplete')
        if proof['model']!=node['model']:raise RuntimeError('Node and browser model differ')
        record('PASS. Source, packed geometry and triangle count match between Node and the browser.')
    finally:
        room.runtime.close()
        room.shutdown()
        room.server_close()

if __name__=='__main__':run()
