import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {runComputer} from '../web/deskprogram.js'
import {compile,createRun} from '../web/code.js'

// Run independently with node --max-old-space-size=256 egg/tests/code-attack.test.mjs
const supplied=[
'while True: pass','x=[0]\nfor i in x: x.append(i)','a="a"*10**9','a=[0]*10**9','a="ab"\nwhile 1: a+=a','a=[1]\nwhile 1: a+=a','a=[1]\nwhile 1: a=[a,a]',
'10**10**8','9**9**9','1<<10**9','x=3\nfor i in range(40): x=x*x','int("9"*200000)','str(10**4299)*50','import math\nprint(math.factorial(100000))','import math\nprint(math.comb(100000,50000))',
'def f(): return f()\nf()','def f(n): return [f(n+1)]\nf(0)','f=lambda x: x(x)\nf(f)','class A:\n  def __repr__(self): return repr(self)\nprint(A())','class A:\n  def __eq__(self,o): return self==o\nA()==A()','class A:\n  def __getattr__(self,n): return getattr(self,n+"x")\nA().b',
'class A:\n  def __iter__(self): return self\n  def __next__(self): return 1\nlist(A())','class A:\n  def __iter__(self): return self\n  def __next__(self): return 1\nsum(A())','import itertools\nlist(itertools.count())','import itertools\nmax(itertools.cycle([1]))','import itertools\nlist(itertools.permutations(range(20)))','import itertools\nlist(itertools.product(range(100),repeat=8))',
'def g():\n  while 1: yield 1\nprint(sum(g()))','def g():\n  yield from g()\nlist(g())','import re\nprint(re.match("(a+)+$","a"*40+"b"))','import re\nprint(re.match("(a|aa)+$","a"*60+"b"))','import re\nprint(re.sub("(.*)*x","y","a"*3000))','import re\nre.compile("("*5000)','import re\nre.findall("",("a"*90000))','import re\nre.match("a{99999}{99999}","a"*1000)',
'"%"+"s"*3\nprint("%999999999d"%1)','print("{:999999999}".format(1))','print(f"{1:>999999999}")','print("%.*f"%(999999999,1.5))','"a".ljust(10**9)','"a".replace("","b"*50000).replace("","c"*50000)','"a,"*50000 and ("a,"*50000).split(",")','",".join(["a"*9000]*900)',
'print(().__class__.__bases__[0].__subclasses__())','print([].constructor)','print({}.__proto__)','print("".constructor.constructor("return process")())','getattr([],"constructor")','getattr("", "__proto__")','setattr(list,"append",1)','class A: pass\nA.__proto__=1\na=A()\na.constructor=5\nprint(a.constructor)','d={}\nd["__proto__"]={"x":1}\nprint({}.get("x"),d)','d={"__proto__":1,"constructor":2}\nprint(d["toString"])','class A:\n  __slots__=("a",)\nprint(A.__dict__)','print(globals())','print(locals().__class__)','print(vars())',
'eval("__import__(\'os\')")','exec("import os")','import os','import sys\nprint(sys.modules)','import subprocess','from js import window','open("../../server.py").read()','open("/etc/passwd").read()','open("C:/Windows/win.ini").read()','open("__proto__","w").write("x")\nprint(open("constructor").read())','f=open("a.txt","w")\nwhile 1: f.write("a"*10000)','for i in range(5000):\n  open("f"+str(i),"w").write("x")','eval("eval("*3000)','eval("("*20000+")"*20000)','x='+'('.repeat(20000)+')'.repeat(20000),'x='+'['.repeat(5000),'-'.repeat(50000)+'1','x=1'+'+1'.repeat(200000),'"'+'a'.repeat(300000),
'sorted(range(50000),key=lambda x:-x)\n'.repeat(60),'class A:\n  def __lt__(self,o): return True\nsorted([A() for i in range(3000)])','class A:\n  def __hash__(self): return 1\n  def __eq__(self,o): return False\nd={A():1 for i in range(5000)}','x=[]\nx.append(x)\nprint(x)','x={}\nx["a"]=x\nprint(x,x==x)','a=[];b=[a];a.append(b)\nprint(a==b)','import json\nx=[]\nx.append(x)\njson.dumps(x)','import json\njson.loads("["*50000)','import copy\nx=[]\nx.append(x)\nprint(len(copy.deepcopy(x)))',
'try:\n  while 1: pass\nexcept: print("caught")','while 1:\n  try:\n    while 1: pass\n  except BaseException: pass','def d(f): return d(f)\n@d\ndef g(): pass','from decimal import Decimal\nprint(Decimal(1)/Decimal(3)**10**6)','from fractions import Fraction\nx=Fraction(1,3)\nfor i in range(30): x=x*x+1','import time\ntime.sleep(10**9)','input("name")','from collections import deque\nd=deque(maxlen=3)\nwhile 1: d.append(1)','from collections import Counter\nCounter("ab"*50000).most_common()','import functools\nfunctools.reduce(lambda a,b:a+a,range(100),"a")','import textwrap\ntextwrap.wrap("a "*50000,1)','match [1]*50000:\n  case [*a,1,*b]: pass','int.__add__.__globals__','print(1 .__class__.__mro__)','type("X",(),{})()','a=bytearray(10**9)','bytes(10**9)','list(zip(*[range(50000)]*50))','[x for x in range(1000) for y in range(1000) for z in range(1000)]','{i:[0]*50000 for i in range(5000)}','a=[[0]*50000 for i in range(50000)]','"".join(str(i) for i in range(10**7))','print("x"*100000)\n'.repeat(500),'import random\nrandom.sample(range(10**9),10**8)','range(10**18)[10**17:]\nlist(range(10**18))','sum(range(10**15))','10**15 in range(0,10**18,7)\nprint(sum(1 for _ in range(10**9)))','import statistics\nstatistics.median(range(50000))','a=set(range(50000))\nfor i in range(500): b=a|a'
]

// Stop bulk allocations before the host creates the next large buffer.
// Each row specifies a deterministic ceiling, independent of elapsed time.
const memory=/MemoryError:.*4 million/
const bounded=/MemoryError|Step budget reached|uninterrupted steps/
const extra=[
  [400000,'a=[[0]*50000 for i in range(2000)]',memory],
  [400000,'a=[]\nfor i in range(2000): a.append("ab"*50000)',memory],
  [400000,'a=[]\nfor i in range(1500): a.append(list(range(50000)))',memory],
  [400000,'a={}\nfor i in range(1500): a[i]=dict.fromkeys(range(50000))',bounded],
  [400000,'try:\n a={i:[0]*50000 for i in range(50000)}\nexcept: print("continued")',memory],
  [400000,'a=[1]*50000\ncopies=[a[:] for _ in range(8000)]',bounded],
  [400000,'a=[1]*50000\ncopies=[a.copy() for _ in range(8000)]',memory],
  [400000,'a=[1]*25000\ncopies=[a+a for _ in range(8000)]',memory],
  [400000,'a=(0,)*50000\ncopies=[a[::-1] for _ in range(8000)]',bounded],
  [400000,'a=(0,)*50000\ncopies=[list(a) for _ in range(8000)]',memory],
  [400000,'a=[1]*50000\ncopies=[tuple(a) for _ in range(8000)]',memory],
  [400000,'a=[1]*50000\ncopies=[bytes(a) for _ in range(8000)]',bounded],
  [400000,'a=[bytearray(50000) for _ in range(8000)]',bounded],
  [400000,'a=[(0,1)*25000 for i in range(5000)]',memory],
  [400000,'a=["%099999d"%i for i in range(5000)]',memory],
  [400000,'a=["a".ljust(99999) for i in range(5000)]',memory],
  [400000,'a=[f"{i:099999d}" for i in range(5000)]',memory],
  [400000,'a=["a"*50000+"b"*50000 for i in range(5000)]',memory],
  [400000,'s="ab"*50000\na=[s[::-1] for i in range(2000)]',bounded],
  [400000,'s="ab"*50000\na=[s.upper() for i in range(2000)]',bounded],
  [400000,'a={i:"%99999s"%"a" for i in range(8000)}',memory],
  [400000,'a=[" "*99999 for i in range(1000) if i%2]',memory],
  [400000,'a=["*"*60000 for i in range(2000)]',memory],
  [400000,'a=["a"*32000 for i in range(1500)]',memory],
  [400000,'a=dict.fromkeys(range(10000))\nb=[a.copy() for i in range(2000)]',bounded],
  [400000,'a=dict.fromkeys(range(10000))\nb=[list(a.items()) for i in range(2000)]',bounded],
  [400000,'a=set(range(10000))\nb=[a.copy() for i in range(2000)]',bounded],
  [400000,'a=list(range(50000))\nb=[sorted(a) for i in range(250)]',bounded],
  [400000,'import copy\na=[1]*50000\nb=[copy.copy(a) for i in range(250)]',bounded],
  [400000,'import copy\na=[[1]*4000 for i in range(8)]\nb=[copy.deepcopy(a) for i in range(500)]',bounded],
  [400000,'import random\na=[random.choices([1],k=50000) for i in range(8000)]',bounded],
  [400000,'from collections import deque\na=[deque([0]*50000) for i in range(8000)]',bounded],
  [400000,'from collections import deque\na=deque(range(40000))\nfor i in range(100000): a.rotate(100)',bounded],
  [400000,'from itertools import cycle\na=cycle(([0]*50000 for _ in range(1000)))\nfor i in range(500): next(a)',bounded],
  [400000,'from functools import lru_cache\n@lru_cache(None)\ndef f(i): return [0]*50000\nfor i in range(500): f(i)',bounded],
  [400000,'s="q"*30000\na=[]\nfor i in range(5000): a.append((s+str(i),))',bounded],
  [400000,'s="x"*29999\nf=open("notes","w")\nf.write(s)\nfor i in range(5000): f.seek(0); f.write("!")',bounded],
  [400000,'a=[open(str(i),"w") for i in range(30000)]',bounded],
  [400000,'a=[[0]*50000 for i in range(8)]\nfor i in range(50000): b=a==[list(x) for x in a]',bounded],
  [400000,'a=[0]*50000\nb=[0]*50000\nfor i in range(50000): c=a==b',bounded],
  [400000,'x=[1]*50000\na=[x]*100\ny=[1]*50000\nb=[y]*100\nwhile a==b: pass',bounded],
  [400000,'a="x"*5000\nx={(a,i):i for i in range(20000)}',bounded],
  [400000,'from itertools import zip_longest\na=list(zip_longest(*[range(50000)]*128))',bounded],
  [400000,'a=[list(zip(range(5000),range(5000))) for i in range(1000)]',bounded],
  [400000,'a=["x"]*50000\nwhile True: b="".join(a)',bounded],
  [400000,'import json\na=["x"]*5000\nwhile True: b=json.dumps(a)',bounded],
  [400000,'import re\nwhile True: re.findall("(a+)+b","a"*1000)',/regular expression|steps|limit|budget/i],
  [400000,'from decimal import Decimal\nwhile True: x=Decimal("123.45")/Decimal(7)',bounded],
  [400000,'import collections\nq=collections.deque(range(12000))\nwhile True: q.append(q.popleft())',bounded],
  [400000,'a=[0]*40000\nwhile True: a[0:20000]=[1]*20000',bounded],
  [400000,'a={i for i in range(100000000)}',bounded],
  [400000,'a={i:i*i for i in range(100000000)}',bounded],
  [400000,'a=[None]*49000\nwhile True: a.insert(1, "x"); a.pop()',bounded],
  [400000,'f=lambda x:x+1\nwhile True: a=sorted(range(15000),key=f)',bounded],
  [400000,'from itertools import product\nlist(product(range(50000),repeat=8))',bounded],
  [400000,'x=0\nwhile True: x+=sum([1]*50000)',bounded],
  [400000,'a=[]\nb=[a]*50000\nwhile True: c=b+b',bounded],
  [400000,'a=[0]*10\nwhile True: a*=2',bounded],
  [400000,'a={}\nwhile True: a[len(a)]=a.copy()',bounded],
  [400000,'x=1\nwhile True: x=(x<<1)+1',/limit|budget|too large|too many/i],
  [2400,'while True:\n try: a=[1]*5000\n except: pass',bounded],
  [2750,'def f():\n while True: yield "hi"\nfor a in f(): pass',bounded],
  [3250,'while True: eval("sum(range(500))")',bounded],
  [3600,'from itertools import count\nfor i in count(): pass',bounded],
  [4000,'class C:\n def __lt__(self,x):\n  while True: pass\na=sorted([C(),C()])',bounded],
  [5000,'def f(n): return f(n+1)\nf(0)',/RecursionError|Step budget/],
  [5100,'def f():\n while True: yield 1\nprint(list(f()))',bounded],
  [5250,'while True:\n for i in range(20000): pass',bounded],
  [6000,'class K:\n def __hash__(self): return 1\na={K():1 for i in range(2000)}',bounded],
  [6500,'while True: eval("1+"*1500+"2")',/RecursionError|limit|budget|steps/],
  [7200,'from itertools import repeat\nmax(repeat([1]*4000))',bounded],
  [8000,'s="\\n"*500\nwith open("log","w") as f: f.write(s)',/400 lines/],
  [400000,'from collections import OrderedDict\nd=OrderedDict(dict.fromkeys(range(10000)))\nwhile 1: d.move_to_end(1,last=False)',bounded],
  [400000,'from collections import OrderedDict\nd=OrderedDict(dict.fromkeys(range(10000)))\nwhile 1: x=d.popitem(); d[x[0]]=x[1]',bounded],
  [400000,'from collections import deque\nq=deque([0]*35000)\nq.appendleft(q)\nprint(q)',bounded],
  [400000,'import re\nxs=[re.compile("a"*450).match for i in range(5000)]',bounded],
  [400000,'import re\nxs=[re.finditer("a","😀"*40000) for i in range(5000)]',bounded],
  [400000,'a="x"*95000\nwhile True: hash(a)',bounded],
  [400000,'a=["x"]*50000\nwhile True: a.reverse()',bounded],
  [400000,'import json\nwhile True: v=json.loads("\\""+("a"*99000)+"\\"")',bounded],
  [400000,'import string\na="a "*45000\nwhile True: b=string.capwords(a)',bounded],
  [400000,'x="9"*4290\nwhile True: int(x)',bounded],
  [400000,'x=" "*99000\nwhile True: x.isspace()',bounded],
  [400000,'x=bytes(30000)\nwhile True: repr(x)',bounded],
  [400000,'from collections import namedtuple\nT=namedtuple("T",["f"+str(i) for i in range(1100)])\na=T(*(["x"*200]*1100))\nprint(a)',bounded],
  [8000,'print(open("missing","rb"))',/cannot do/],
  [8000,'print(eval("x",{"x":1}))',/cannot do/],
  [8000,'import time\ntime.sleep(1_000_000)',/cannot do/],
  [8000,'from dataclasses import dataclass\n@dataclass(frozen=True)\nclass A:\n x:int',/cannot do/],
  [8000,'print(bytes([255]).decode("utf8","ignore"))',/cannot do/],
  [8000,'print("hi".encode("ascii","ignore"))',/cannot do/]
]


function desk(source,steps=400000,world=createWorld()) {
  world.people.Leo.x=-5.22; world.people.Leo.z=-1.15
  return runComputer(world,'Leo',source,{steps})
}

function exercise(label,cases) {
  const prototypes=[Object.prototype,Array.prototype,Map.prototype,Set.prototype]
  const original=prototypes.map(p=>Object.getOwnPropertyDescriptors(p))
  let peak=0,slow=0
  for (const [i,[steps,src,expect]] of cases.entries()) {
    const s=createWorld(), start=performance.now()
    const q=desk(src,steps,s)
    const ms=performance.now()-start
    if (ms>230) console.log('timing',label,i+1,ms.toFixed(1))
    if (ms>peak) { peak=ms; slow=i+1 }
    const why=label+' '+(i+1)+' '+src.slice(0,80)
    assert.ok(Number.isInteger(q.steps??0)&&(q.steps??0)<=steps&&!(q.steps<0),why)
    if (q.error?.includes('Step budget reached')) assert.equal(q.steps,steps,why)
    assert.doesNotMatch((q.error||'')+'\n'+q.out,/\[object |native code|undefined|TypeError: Cannot |is not a function|Maximum call stack|Invalid (array|string) length/,why)
    assert.ok(JSON.stringify(s).length<8000000,why)
    if (expect) assert.match(q.error||'',expect,why)
    assert.ok(!q.out?.includes('continued'),why)
  }
  for (const [i,p] of prototypes.entries()) {
    const after=Object.getOwnPropertyDescriptors(p)
    assert.deepEqual(Reflect.ownKeys(after),Reflect.ownKeys(original[i]))
    for (const k of Reflect.ownKeys(after)) assert.deepEqual(after[k],original[i][k],String(k))
  }
  console.log(label,cases.length,'cases, slowest',peak.toFixed(1),'ms, case',slow)
}
assert.equal(supplied.length,114)
assert.ok(extra.length>=60)
exercise('supplied',supplied.map(source=>[400000,source]))
exercise('extra',extra)



// A completed frame has no live locals. Only roots retained by the next
// frame count toward the next allocation window. Never invoke resident
// comparison, length or rendering methods during an inventory.
function frames(name,source,keepGrowing=true) {
  const c=compile(source)
  assert.ok(c.ok,name+' '+c.message)
  const r=createRun(c.program,{now:()=>1,synchronous:true,limits:{collection:8192,string:32000,depth:80}})
  assert.equal(r.step(400000),'done',JSON.stringify(r.error))
  for (let i=1;i<=680;i++) {
    r.call('frame',[1/30])
    const state=r.step(12000)
    assert.ok(r.spent<=12000,name)
    if (state==='error') {
      assert.ok(keepGrowing,name+' '+r.error.message)
      assert.match(r.error.message,memory,name)
      assert.ok(i>30&&i<550,name+' '+i)
      console.log('retained',name,'stopped on frame',i)
      return
    }
    assert.equal(state,'done',name+' '+i)
  }
  assert.ok(!keepGrowing,name+' did not stop after 5.44 million retained values')
}
frames('globals','rows=[]\ndef frame(dt): rows.append([0]*8000)')
frames('cache','from functools import cache\n@cache\ndef row(i): return [0]*8000\ni=0\ndef frame(dt):\n global i\n i+=1\n row(i)')
frames('cycle','from itertools import cycle\ncursor=cycle(([1]*8000 for i in range(680)))\ndef frame(dt): next(cursor)')
frames('locals in a suspended generator','def rows():\n a=[]\n while True:\n  a.append([0]*8000)\n  yield len(a)\nr=rows()\ndef frame(dt): next(r)')
frames('cyclic aliases and discarded scratch','a=[]\na.append(a)\ndef frame(dt):\n temp=[1]*8000\n a[0]=a',false)
frames('temporary closures','def frame(dt):\n temp=[1]*8000\n def f(): return temp\n f()',false)

// Diagnostics contain facts. No code examples or generic repair hints.
const result=(src,n)=>desk(src,n).error
const typo=result('score=1\nprint(socre)')
assert.match(typo,/Hint: A similar available name is "score"/)
assert.match(result('a=[]\na.apend(1)'),/Hint: A similar available name is "append"/)
assert.match(result('def area(width,height): return width*height\narea(2)'),/Hint: .*width, height/)
assert.match(result('print(0//0)'),/Hint: .*evaluated to zero/)
// place and fill take from, the word of the answer form. Everywhere else it stays reserved.
assert.doesNotMatch(result('place(kind="stone", from=[1,2,3])')||'',/reserved word/)
for (const word of ['from','class','in','is']) {
  assert.match(result((word==='from'?'line':'place')+'(kind="stone", '+word+'=[1,2,3])'),new RegExp(word+"'.*reserved word"))
  assert.match(result('def f('+word+'): pass'),/reserved word/)
}
assert.match(result('save("game.py","a=1")\nopen("gam.py")'),/FileNotFoundError:[\s\S]*Hint: Saved files: "game.py"/)
assert.match(result('open("lost")'),/Hint: There are no saved files/)
for (const src of ['[].zigzag','unknown_identifier','"x"*5000000','def f(): return f()\nf()','[1][2]','while True: pass']) {
  const diagnostic=result(src,14000)
  assert.ok(diagnostic,src)
  assert.doesNotMatch(diagnostic,/Hint:|Check the arguments/,src)
}
const spin='i=0\nwhile True:\n i+=1', why=result(spin,2300)
assert.match(why,/2300 steps.*loop on line 2 began \d+ iterations/)
assert.equal(why,result(spin,2300))
assert.doesNotMatch(result('for i in range(2): pass\nsum(range(1000000000))',2200),/loop on line/)
const snapshot=desk('n=45\nv=vars()\nv["n"]=0\nprint(n,vars()["n"])')
assert.equal(snapshot.ok,true)
assert.match(snapshot.out,/snapshot[\s\S]*45 45$/)
assert.equal(snapshot.out.match(/Note:/g)?.length,1)
assert.match(desk('print(vars())').out,/'__name__': '__main__'/)
const deferred=desk('f=open("file","w")\nf.write("foo")')
assert.match(deferred.out,/Note: Open file writes/)
const saved=desk('with open("file","w") as f: print("yes",5,sep="-",file=f)\nprint(load("file"))')
assert.equal(saved.out,'yes-5')
assert.match(result('open("constructor","w")'),/file name/)
assert.match(result('import time\ntime.sleep(1000000000)'),/cannot do timed sleep/)
assert.equal(desk('import time\ntime.sleep(0)\nprint("ready")').out,'ready')
const chip=createRun(compile('import time\ntime.sleep(4)').program,{now:()=>1})
assert.equal(chip.step(100),'waiting')
assert.equal(chip.waitFor,4)
chip.wake()
assert.equal(chip.step(100),'done')
assert.doesNotMatch(result('total=7\ndef score():\n print(tota)\n total=4\nscore()'),/Hint:/)
assert.match(result('def f(x,/,*,y): return y\nf(3,4)'),/x \(positional only\), y \(keyword only\)/)
assert.match(result('import time\ntime.tiem()'),/cannot do time.tiem.*\nHint: .*"time"/)
assert.match(result('import json\njson.loads("{}",parse_int=str)'),/cannot do custom JSON/)
assert.match(result('from enum import IntEnum'),/cannot do enum.IntEnum/)
assert.match(result('from datetime import datetime\ndatetime.strptime("2020-09-23extra","%Y-%m-%d")'),/unconverted data remains/)
assert.equal(desk('from enum import Enum,auto\nclass A(Enum):\n X=auto()\nclass B(Enum):\n Y=auto()\nprint(A.X.value, B.Y.value)').out,'1 1')
assert.equal(desk('from dataclasses import dataclass,asdict\n@dataclass\nclass N:\n x:int\na=N(N(4))\nprint(asdict(a))').out,"{'x': {'x': 4}}")
assert.equal(desk('from collections import deque\nq=deque()\nq.append(q)\nprint(q)').out,'deque([[...]])')
const buffered=desk('save("a","old")\nf=open("a","w")\nf.write("new")\nf.close()\nprint(open("a").read())')
assert.equal(buffered.out,'new')
const exported=[]
const mappings=createRun(compile('from collections import Counter,defaultdict,OrderedDict\nsend(Counter("abc"),defaultdict(int,{"ok":4}),OrderedDict(z=3))').program,
  {api:{send:values=>{exported.push(...values)}}})
assert.equal(mappings.step(5000),'done')
assert.deepEqual(exported,[{a:1,b:1,c:1},{ok:4},{z:3}])
const awake=createRun(compile('import time\ndef frame(dt): time.sleep(0)').program,{synchronous:true})
assert.equal(awake.step(100),'done')
awake.call('frame',[.1])
assert.equal(awake.step(100),'done')
console.log('frame retention, step counts, hints, vars, saved files and sleep passed')

