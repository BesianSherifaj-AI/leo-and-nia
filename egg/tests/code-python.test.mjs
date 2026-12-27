import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compile,createRun} from '../web/code.js'

const rows=JSON.parse(readFileSync(new URL('./fixtures/python.json',import.meta.url),'utf8'))
function start(src,opts={}) {
  const c=compile(src)
  assert.equal(c.ok,true,c.message+' at '+c.line+'\n'+src)
  let text=''
  const run=createRun(c.program,{now:()=>1,print:t=>{text+=t},...opts})
  return {run,get out(){return text}}
}
function check(src,want,opts) {
  const state=start(src,opts)
  assert.equal(state.run.step(400000),'done',JSON.stringify(state.run.error)+'\n'+src)
  assert.equal(state.out,want,src)
}
function rejects(src,pattern,opts) {
  const {run}=start(src,opts)
  assert.equal(run.step(400000),'error',src)
  assert.match(run.error.message,pattern,src)
  assert.doesNotThrow(()=>JSON.stringify(run.error))
}

test('260 evening programs and 40 blind cases match Python 3.11 including whitespace',()=>{
  const before=performance.now()
  assert.equal(new Set(rows.map(row=>row.src)).size,300)
  for (const {src,want} of rows) check(src,want)
  assert.ok(performance.now()-before<10000)
})

test('percent fields, rounding, signs, mapping and conversion errors',()=>{
  check(String.raw`m={'x':3,'y':4}
print("x:%d y:%d" % (m["x"],m["y"]))
print("%(x)+05d %(y)#x" % m)
print("%#08X|%*.*s|%.*f|%g|%.17g" % (255,-4,2,"abc",2,2.675,1e-6,1e23))
print("%a %% %r %c" % ('é',"abc",9731))
print("{:z.1f} {:08,d} {:#.0f}".format(-0.01,1000,1.0))
print(-0.0 % 2.0, -0.0)`, "x:3 y:4\n+0003 0x4\n0X0000FF|ab  |2.67|1e-06|9.9999999999999992e+22\n'\\xe9' % 'abc' ☃\n0.0 0,001,000 1.\n0.0 -0.0\n")
  for (const [src,msg] of [
    ['"%s %s" % (1,)', 'TypeError: not enough arguments for format string'],
    ['"%s" % (1,2)', 'TypeError: not all arguments converted during string formatting'],
    ['"%d" % "A"', 'TypeError: %d format: a real number is required, not str'],
    ['"%x" % 1.2', 'TypeError: %x format: an integer is required, not float'],
    ['"%f" % []','TypeError: must be real number, not list'],
    ['"%c" % "Hi"','TypeError: %c requires int or char'],
    ['"%(x)s" % 1','TypeError: format requires a mapping'],
    ['"%*s" % ("x",1)','TypeError: * wants int'],
    ['"%" % 1','ValueError: incomplete format'],
    ['"%q" % 2',"ValueError: unsupported format character 'q' (0x71) at index 1"]
  ]) {
    const {run}=start(src)
    assert.equal(run.step(100),'error',src)
    assert.equal(run.error.message,msg)
  }
})

test('lazy cursors, return values and stepping without replay',()=>{
  const state=start(`def rows():
    yield from (1,2)
    return 8
a=[1,2]
g=(x+1 for x in a)
a=[3]
it=rows()
print(next(it),next(it),list(g))
try: next(it)
except StopIteration as end: print(end.value)
calls=[]
def save(x):
    calls.append(x)
    return x
z=map(save,range(3))
print(calls)
print(next(z),calls)
class I:
    def __iter__(self): self.i=0; return self
    def __next__(self): self.i+=1; return self.i
i=iter(I())
print(next(i),next(i))`)
  let status='running'
  for(let i=0;i<1000&&status==='running';i++) status=state.run.step(1)
  assert.equal(status,'done',state.run.error?.message)
  assert.equal(state.out,'1 2 [2, 3]\n8\n[]\n0 [0]\n1 2\n')
})

test('properties, equality, reflected arithmetic, hash lookup and contexts',()=>{
  check(`class V:
    def __init__(self,x): self.x=x
    def __hash__(self): return hash(self.x)
    def __eq__(self,o): return self.x==o.x
    def __rsub__(self,n): return n-self.x
    def __iadd__(self,n): self.x+=n; return self
    @property
    def value(self): return self.x
    @value.setter
    def value(self,n): self.x=n
    @value.deleter
    def value(self): del self.x
v=V(4)
v+=1
print(9-v,{v:3}[V(5)],hash(v))
v.value=7
print(v.value)
del v.value
print(hasattr(v,'x'))
class Trouble(ValueError): pass
class Quiet:
    def __enter__(self): return 3
    def __exit__(self,t,e,tb): print(t.__name__,e); return True
with Quiet() as n: raise Trouble(n)`,'4 3 5\n7\nFalse\nTrouble 3\n')
})

test('integer promotion, exact long division and plain export',()=>{
  check(`x=10**400
print((x*3)/(x*2),-x//x,(-x-1)%x==x-1,3*x-3*x+1)
print("%#x" % (2**80),hex(2**80))
print(pow(2,100,1000000007), (2**100)>>98)`,'1.5 -1 True 1\n0x100000000000000000000 0x100000000000000000000\n976371285 4\n')
  const {run}=start('x=2**100')
  assert.equal(run.step(10),'done')
  assert.equal(run.get('x'),'1267650600228229401496703205376')
  assert.doesNotThrow(()=>JSON.stringify(run.inspect()))
})

test('clock and text files use the supplied world, including append and exceptions',()=>{
  const files=new Map(),api={
    files:()=>[...files.keys()],save:([key,v])=>{files.set(key,v)},load:([key])=>files.get(key)
  }
  check(String.raw`import time
from datetime import datetime
print(time.time(),datetime.now().isoformat())
with open("a","w") as f: f.write("a\n")
with open("a","a") as f: f.write("b\n")
with open("a") as f:
    print(f.readline().strip(),f.read().strip())
print(f.closed)`,'86401.0 1970-01-02T00:00:01\na b\nTrue\n',{now:()=>86401,api})
  assert.equal(files.get('a'),'a\nb\n')
  rejects('with open("a","w") as f: f.write("A"*32001)',/OSError/,{api})
  assert.equal(files.get('a'),'a\nb\n')
  rejects('open("x")',/OSError/)
})

test('bounded operations, sandbox, diagnostics and cooperative work',()=>{
  for (const src of [
    'print("%1000000000s"%"x")','print("%.*f"%(10**9,3))','[0]*1000000000','"s"*1000000000',
    'print(2**10000000)','print(1<<1000000000)','pow(999,10**30)','bytes(100000000)',
    'import json\nprint(json.dumps([[1]],indent=10000000))',
    'from itertools import product\nprint(list(product("abc",repeat=100000)))',
    'from itertools import count\nprint(list(count()))',
    'def f(n): return f(n+1)\nsorted([3,2],key=f)',
    'class A:\n    def __bool__(self): return bool(self)\nprint(bool(A()))'
  ]) rejects(src,/^(MemoryError|RecursionError|OverflowError|RuntimeError):/)
  for (const src of [
    'getattr(print,"__globals__")','getattr(1,"__class__")','object.__subclasses__()',
    'import sys\nsys.modules','setattr(object,"__proto__",1)','eval("print.constructor")',
    'import json\njson.loads(\'{"__proto__":1}\').__proto__','"{}".format.__class__'
  ]) rejects(src,/^AttributeError:/)
  rejects('import threading',/^ModuleNotFoundError: This computer's Python cannot do threading yet.*frame\(dt\)/)
  for (const src of [
    'from itertools import repeat\nset(repeat(1))',
    'def f():\n    while True: pass\n    yield 1\nnext(f())',
    'from itertools import count, islice\nnext(islice(count(),999999999,None))',
    'sorted(range(40000),key=lambda x:x**2)','eval("sum(range(10**10))")',
    'print(pow(2,2**1000,301))','def f():\n    while True: yield 1\nprint(sum(f()))'
  ]) {
    const {run}=start(src)
    assert.equal(run.step(100),'running',src)
    assert.equal(run.step(100),'running',src)
  }
  const {run}=start('def foo(v):\n    yield v\n    return 1/0\nlist(foo(42))')
  assert.equal(run.step(100),'error')
  assert.equal(run.error.line,3)
  assert.equal(run.error.values.v,'42')
})

test('views, aliases, numeric precision and generator consumers preserve Python behavior',()=>{
  check(`d={"first":1}
keys=d.keys()
d["second"]=2
print(list(keys))
try:
    for key in d: d['third']=3
except RuntimeError: print("changed")
a=[1,2]
alias=a
a*=2
print(alias)
from math import fsum,isclose,inf,isqrt
print(isclose(inf,3.0),fsum([1e16,1,-1e16]),isqrt(2**128))
from decimal import Decimal
print(Decimal('1.20')/Decimal(2), Decimal('1.00')==1, Decimal('2.4')>Decimal('2.0'))
from fractions import Fraction
print(Fraction('1/2')/Fraction('3/4'))
from datetime import datetime, timezone
a=datetime(2025,1,1)
b=datetime(2025,1,1,tzinfo=timezone.utc)
print(a==b)
try: a-b
except TypeError: print("mixed")`, "['first', 'second']\nchanged\n[1, 2, 1, 2]\nFalse 1.0 18446744073709551616\n0.60 True True\n2/3\nFalse\nmixed\n")
  rejects('a=[]\na.append(1,2)',/^TypeError:/)
  rejects('"a".partition("a")',/^MemoryError:/,{limits:{collection:2}})
  for(const statement of ['a=[]\na.extend(rows())','s=set()\ns.update(rows())','d=dict(rows())']) {
    const state=start('def rows():\n    for i in range(20):\n        print("x",end="")\n        yield i,i\n'+statement)
    let status='running'
    for(let i=0;status==='running'&&i<1000;i++) {
      const count=state.out.length
      status=state.run.step(1)
      assert.ok(state.out.length-count<=1,statement)
    }
    assert.equal(status,'done',state.run.error?.message)
    assert.equal(state.out,'x'.repeat(20))
  }
})

test('class formatting protocols, safe lookup, constructors, yield delegation and close',()=>{
  check(`class Label:
    def __int__(self): return 42
    def __index__(self): return 15
    def __getitem__(self,k): return k.upper()
    def __getattr__(self,k): return k.title()
p=Label()
print("%d"%p,"%x"%p,"%(city)s"%p,p.team,hasattr(p,"__globals__"))
def source():
    yield 3
    return 7
def parent():
    end=yield from source()
    yield end
print(list(parent()))
def resource():
    try: yield 1
    finally: print("closed")
g=resource()
print(next(g))
g.close()`, '42 f CITY Team False\n[3, 7]\n1\nclosed\n')
  rejects('class A:\n    def __init__(self): return 1\nA()',/^TypeError: __init__/)
  rejects('class A:\n    a=b=c=d=1\nvars(A)',/^MemoryError:/,{limits:{collection:3}})
  rejects('a=b=c=d=1\nvars()',/^MemoryError:/,{limits:{collection:3}})
})

test('desktop file limit, names and JSON-safe state use the actual save/load API',async()=>{
  const {createWorld}=await import('../web/engine.js')
  const {runComputer}=await import('../web/deskprogram.js')
  const world=createWorld()
  const run=src=>runComputer(world,'Leo',src,{})
  const result=run('with open("score.txt","w") as f: f.write("%d"%(10**30))')
  assert.equal(result.ok,true,result.error)
  assert.equal(world.files['score.txt'].text,'1'+'0'.repeat(30))
  assert.equal(run('print(open("score.txt").read())').out,'1'+'0'.repeat(30))
  for (const k of ['__proto__','constructor','a'.repeat(41)]) {
    assert.equal(run('with open("'+k+'","w") as f: f.write("bad")').ok,false)
    assert.equal(Object.hasOwn(world.files,k),false)
  }
  assert.doesNotThrow(()=>JSON.stringify(world.monitor))
})
