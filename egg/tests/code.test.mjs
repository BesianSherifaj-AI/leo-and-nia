import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, createRun, evaluate } from '../web/code.js'

function start(source,options={}) {
  const c=compile(source)
  assert.equal(c.ok,true,c.message+' at '+c.line)
  let output=''
  const run=createRun(c.program,{print:s=>{output+=s},...options})
  return {run,get output(){return output}}
}
function execute(source,options) {
  const state=start(source,options)
  assert.equal(state.run.step(200000),'done',JSON.stringify(state.run.error))
  return state
}
const examples=[
  ['castle generator',`
def tower(x, z, height=3):
    for y in range(height):
        block(x, y, z, "stone")
    block(x, height, z, "flag")
for x in (0, 6):
    for z in (0, 6):
        tower(x, z, height=4)
for i in range(1, 6):
    for j in (0, 6):
        block(i, 0, j, "wall")
        block(j, 0, i, "wall")
print("Castle ready")`,'Castle ready\n'],
  ['prime sieve',`
limit = 50
prime = [True] * (limit + 1)
prime[:2] = [False, False]
for i in range(2, limit + 1):
    if prime[i]:
        for j in range(i*i, limit+1, i):
            prime[j] = False
print([n for n, ok in enumerate(prime) if ok])`,'[2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47]\n'],
  ['Fibonacci',`
def fib(count):
    a,b = 0,1
    values = []
    while len(values) < count:
        values.append(a)
        a,b = b,a+b
    return values
print(*fib(10), sep=",")`,'0,1,1,2,3,5,8,13,21,34\n'],
  ['tic-tac-toe',`
def winner(board):
    lines = board + list(zip(*board))
    lines.append([board[i][i] for i in range(3)])
    lines.append([board[i][2-i] for i in range(3)])
    for line in lines:
        if line[0] != "." and all(c == line[0] for c in line):
            return line[0]
    return None
print(winner(["X.O","OX.","..X"]), winner(["..."]*3))`,'X None\n'],
  ['invoice',`
name = "gear"
quantity = 7
price = 12.5
print(f"{{{name:>8}}} {quantity:03d} {quantity*price:.2f} {1234567:,}")`,'{    gear} 007 87.50 1,234,567\n'],
  ['stable sort',`
rows = [("b",2), ("a",3), ("z",2)]
rows.sort(key=lambda r: r[1], reverse=True)
print([name for name, score in rows])
print(sorted(rows, key=lambda r: r[0])[0])`,"['a', 'b', 'z']\n('a', 3)\n"],
  ['recursive gcd',`
def gcd(a,b):
    if b == 0:
        return abs(a)
    return gcd(b, a%b)
print(gcd(987,610),gcd(48,18))`,'1 6\n'],
  ['word counts',`
counts = {}
for word in "One two one ONE three two".lower().split():
    counts[word] = counts.get(word, 0) + 1
for word, count in sorted(counts.items()):
    print(word,count)
print(max(counts, key=counts.get))`,'one 3\nthree 1\ntwo 2\none\n'],
  ['class inheritance',`
class Point:
    def __init__(self, x, y=0):
        self.x, self.y = x, y
    def move(self, dx):
        self.x += dx
    def __str__(self):
        return f"({self.x},{self.y})"
class Sprite(Point):
    def tick(self):
        self.move(2)
p = Sprite(3, y=7)
p.tick()
print(p, str(p), isinstance(p, Point), type(p) is Sprite)`,'(5,7) (5,7) True True\n'],
  ['closure factory',`
def counter(initial):
    n = initial
    def inc(step=1):
        nonlocal n
        n += step
        return n
    return inc
a,b = counter(10), counter(1)
print(a(), b(4), a(step=3))`,'11 5 14\n'],
  ['multiple handlers and cleanup',`
def parse(s):
    try:
        n = int(s)
        if n < 0:
            raise ValueError("negative")
    except (ValueError, TypeError) as err:
        print("bad", end=" ")
        return None
    else:
        return n
    finally:
        print("checked", end=" ")
for x in ["2","-2","foo"]:
    print(parse(x))`,'checked 2\nbad checked None\nbad checked None\n'],
  ['prime search with loop else',`
for n in range(2,10):
    for i in range(2,n):
        if n%i == 0:
            break
    else:
        print(n,end=" ")
while n > 7:
    n -= 1
    continue
else:
    print("end")`,'2 3 5 7 end\n'],
  ['motion',`
import math as m
from math import sin, pi
for angle in (0,90,180):
    theta = m.radians(angle)
    print(round(m.cos(theta)), round(sin(theta)))
assert m.isclose(pi, m.pi)`,'1 0\n0 1\n-1 0\n'],
  ['factory parameters',`
def run(label,*values,scale=2):
    print(label, sum(values)*scale)
run("a",1,2,3,scale=4)
run("b",*[3,4])`,'a 24\nb 14\n'],
  ['layout and continuations',String.raw`
# a multi-line string
s = """hello
world"""
total = (1 + # one
         2) + \
        3
if total < 6: pass
elif total == 6: print(s, total, sep=": ")
else: raise AssertionError`,'hello\nworld: 6\n']
]
for (const [name,source,expected] of examples) test(name,()=>{
  const blocks=[]
  const {output}=execute(source,{api:{block:args=>{blocks.push(args)}}})
  assert.equal(output,expected)
  if (name==='castle generator') {
    assert.equal(blocks.length,40)
    assert.deepEqual(blocks[19],[6,4,6,'flag'])
  }
})
test('counter machine resumes across calls',()=>{
  const {run}=execute('n=0\ndef tick(delta=1):\n    global n\n    n+=delta')
  assert.ok(run.has('tick')); assert.equal(run.has('missing'),false)
  for (const args of [[],[3],[-1]]) { run.call('tick',args); assert.equal(run.step(50),'done') }
  assert.equal(run.get('n'),3)
})
test('API conversion, module method, two waits and line numbers',()=>{
  const state=start('a=read(1, x=[True,None])\nturtle.forward(a["d"])\nsleep(0)\nprint(a)',{api:{
    read:(a,kw,info)=>{assert.deepEqual([a,kw,info],[[1],{x:[true,null]},{line:1}]); return {d:3.5}},
    turtle:{forward:(a,kw,info)=>{assert.deepEqual([a,kw,info],[[3.5],{},{line:2}]); return {wait:1.25}}}
  }})
  const {run}=state
  assert.equal(run.step(200),'waiting'); assert.equal(run.waitFor,1.25)
  assert.equal(run.step(20),'waiting'); run.wake()
  assert.equal(run.step(20),'waiting'); assert.equal(run.waitFor,0); run.wake()
  assert.equal(run.step(20),'done'); assert.equal(run.waitFor,null)
  assert.equal(state.output,"{'d': 3.5}\n"); assert.deepEqual(run.get('a'),{d:3.5})
})
test('API error has the calling line',()=>{
  const {run}=start('pass\nmotor()', {api:{motor:()=>{throw Error('jammed')}}})
  assert.equal(run.step(50),'error')
  assert.deepEqual(run.error,{line:2,message:'RuntimeError: jammed'})
})
test('same random input and local seed give repeatable output',()=>{
  const source='import random as r\nprint(r.random(),r.randint(1,4),r.choice("abc"),r.uniform(0,8))\nr.seed("x")\na=list(range(10))\nr.shuffle(a)\nprint(a,r.random())'
  const out=()=>execute(source,{random:()=>0.25}).output
  assert.match(out(),/^0\.25 2 a 2\.0\n/); assert.equal(out(),out())
})
test('aliases, mutation, and slices',()=>{
  assert.equal(execute('a=b=[1,2]\na += [3]\nb[::2]=[9,7]\ndel a[-1]\nprint(b)').output,'[9, 2]\n')
})
test('set and dictionary methods',()=>{
  assert.equal(execute("d={}\nd.setdefault('x',[]).append(2)\nd.update(y=3)\ns=set(d)\ns.discard('x')\ns.add('z')\nprint(d.pop('x'),sorted(s),d)").output,"[2] ['y', 'z'] {'y': 3}\n")
})
test('unpacking',()=>{
  assert.equal(execute('a,*b,c=range(6)\n(x,y),z=(1,2),3\nprint(a,b,c,x,y,z)').output,'0 [1, 2, 3, 4] 5 1 2 3\n')
})
test('float display',()=>{
  assert.equal(execute('print(3.0, 1e16, -0, -0.0, 1e-5, 1/2, 4/2, -3.0//2)').output,'3.0 1e+16 0 0.0 1e-05 0.5 2.0 -2.0\n')
})
test('calculator variables are copied',()=>{
  const v={p:{a:[3,7]}}
  assert.equal(evaluate('p["a"].pop()',v),7); assert.deepEqual(v.p.a,[3,7])
})

const calculations=[
  ['2+3*4',14],['-2**2',-4],['2**3**2',512],['2**-2',0.25],['-7//3',-3],['7%-3',-2],
  ['~2',-3],['(1<<40) | 7',1099511627783],['(15 & 7) ^ 3',4],['-32>>2',-8],['0xff + 0b10 + 0o7',264],
  ['1<2<=2!=5',true],['2<1<missing',false],['0 or [] or 4',4],['False and missing',false],
  ['not 1 in [2]',true],['"x" not in "abc"',true],['None is not False',true],['2 if 1 else 1/0',2],
  ['[1,2,3][-1]',3],['"abcd"[::-1]','dcba'],['list(range(10))[8:1:-3]',[8,5,2]],['"a😀z"[1]','😀'],
  ['(1,2)*2',[1,2,1,2]],['[1, *range(2,4)]',[1,2,3]],['{(1,2):9}[1,2]',9],
  ['{i:i*i for i in range(5) if i%2}',{1:1,3:9}],['sorted({i%3 for i in range(9)})',[0,1,2]],
  ['[(x,y) for x in range(3) for y in range(x)]',[[1,0],[2,0],[2,1]]],
  ['[x for x in range(5) if x>0 if x%2]',[1,3]],['sorted(({1,2}|{2,3})-{1})',[2,3]],
  ['{1,2}&{2,3}',[2]],['{1,2}^{2,3}',[1,3]],['{1,2}.issubset({1,2,3})',true],
  ['len("🌞x")',2],['abs(-4)',4],['min(["abc","d"],key=len)','d'],['max([],default=7)',7],
  ['sum(range(10),10)',55],['round(2.5)',2],['round(-3.5)',-4],['round(1.234,2)',1.23],
  ['int("ff",16)',255],['float("1.25")',1.25],['str((4,))','(4,)'],['bool({})',false],
  ['dict(zip("ab",[1,2]))',{a:1,b:2}],['tuple(reversed("abc"))',['c','b','a']],
  ['list(enumerate("ab",2))',[[2,'a'],[3,'b']]],['list(map(lambda x: x**2,[2,3]))',[4,9]],
  ['list(filter(None,[0,1,"",2]))',[1,2]],['all([]) and not any([])',true],['chr(ord("π"))','π'],
  ['hex(-255)', '-0xff'],['bin(5)','0b101'],['divmod(-5,2)',[-3,1]],['pow(2,10,17)',4],
  ['isinstance(True, int)',true],['type(1.0) is float',true],['repr(["a",None])',"['a', None]"],
  ['"  heLLo  ".strip().title()','Hello'],['"-".join("a b c".split())','a-b-c'],
  ['"abcabc".replace("a","!",1)','!bcabc'],['"abc".startswith(("q","ab"))',true],
  ['"0007".isdigit() and "abc".isalpha()',true],['"banana".count("an")',2],['"abc".find("b")',1],
  ['"{} {:.2f}".format("cost",3.5)','cost 3.50'],['f"{-4:03d}"','-04'],['"x".center(3,".")','.x.'],
  ['[1,1,2].count(1)',2],['[1,2].index(2)',1],['"a\\nb".splitlines()',['a','b']],
]
for (const [expr,value] of calculations) test(expr,()=>assert.deepEqual(evaluate(expr),value))
for (const [source,kind] of [
  ['missing','NameError'],['1/0','ZeroDivisionError'],['{}["x"]','KeyError'],['[][0]','IndexError'],
  ['assert False,"no"','AssertionError'],['1+"a"','TypeError'],['int("abc")','ValueError'],
  ['9007199254740991+1','OverflowError'],['1<<1000000000','OverflowError'],['"a"*100001','MemoryError'],
  ['"a".rjust(1000000000)','MemoryError'],['[0]*50001','MemoryError'],['list(range(10**12))','MemoryError'],
  ['[i for i in range(50001)]','MemoryError'],['def f(): return f()\nf()','RecursionError'],
  ['import os','ModuleNotFoundError'],['__import__("os")','NameError'],['"".constructor','AttributeError'],
  ['[].__proto__','AttributeError'],['(1).__class__','AttributeError'],['print.constructor','AttributeError'],
  ['{}.toString','AttributeError'],['import math\nmath.constructor','AttributeError'],['class C: pass\nC().__proto__=1','AttributeError'],
  ['def f():\n print(x)\n x=1\nx=2\nf()','UnboundLocalError']
]) test('reject '+source,()=>{
  const {run}=start(source)
  assert.equal(run.step(200000),'error')
  assert.match(run.error.message,new RegExp('^'+kind+'(:|$)'))
  assert.equal(run.step(1),'error')
})
for (const s of ['if True\n pass','if True:\npass','def f(:','1 = 2','break','return 2','a=[1,2','"unfinished']) test('syntax '+s,()=>{
  const c=compile(s)
  assert.equal(c.ok,false); assert.ok(c.line>=1); assert.match(c.message,/Error:/)
})
test('exact line and friendly name error',()=>{
  const {run}=start('def f():\n    return x\nf()')
  assert.equal(run.step(100),'error'); assert.deepEqual(run.error,{line:2,message:"NameError: name 'x' is not defined"})
})
test('calculator rejects statements and runaway work',()=>{
  assert.match(evaluate('1\nx=3').error,/SyntaxError/); assert.match(evaluate('sum(range(10**12))').error,/limit/)
})
test('custom limits',()=>{
  for(const source of ['s="abcd"','a=[0,1,2]','def f(n): return f(n-1) if n else 1\nf(4)']) {
    const {run}=start(source,{limits:{string:3,collection:2,recursion:3}})
    assert.equal(run.step(100),'error'); assert.match(run.error.message,/MemoryError|RecursionError/)
  }
})
test('infinite loop stays resumable and exceeds 300k simple steps/s',()=>{
  const {run}=start('i=0\nwhile True:\n    i+=1')
  assert.equal(run.step(0),'running'); assert.equal(run.get('i'),undefined)
  assert.equal(run.step(20000),'running')
  const before=run.get('i'), t=performance.now()
  assert.equal(run.step(600000),'running')
  const elapsed=performance.now()-t
  assert.ok(run.get('i')>before); assert.ok(elapsed<2000,'600k steps took '+elapsed+' ms')
})


test('inherited initialization and super method dispatch',()=>{
  const {output}=execute(`
class Base(object):
    def __init__(self, n):
        self.n = n
    def value(self):
        return self.n
class Child(Base):
    def __init__(self, x):
        super().__init__(x+1)
    def value(self):
        return 2*super().value()
p = Child(4)
print(type(p).__name__, p.value(), isinstance(p, Base))`)
  assert.equal(output,'Child 10 True\n')
})
test('numeric keys retain their original type and tuple keys compare by value',()=>{
  const {output}=execute('d={True:"old",2.0:"b",(0,1):3}\nd[1]="a"\nprint(d,d.pop((0.0,True)))')
  assert.equal(output,"{True: 'a', 2.0: 'b'} 3\n")
})
test('ties to even use the actual binary float, including in format specs',()=>{
  assert.deepEqual(evaluate('[round(2.675,2), round(25,-1), round(35,-1), f"{2.5:.0f}", 5//0.1]'),[2.67,20,40,'2',49])
})
test('int base keyword, combinatorics and splitting fractions',()=>{
  const {output}=execute('import math\nprint(int("101",base=2), math.comb(8,3), math.perm(6,2), math.modf(1.5))')
  assert.equal(output,'5 56 30 (0.5, 1.0)\n')
})
test('cyclic data is printable and exported as an isolated graph',()=>{
  const {run,output}=execute('a=[]\na.append(a)\nprint(a)')
  const data=run.get('a')
  assert.equal(data[0],data); assert.equal(output,'[[...]]\n')
})
test('ordinary dictionary keys cannot mutate JS prototypes',()=>{
  const value=evaluate('{"__proto__":{"polluted":True},"constructor":7}')
  assert.equal(Object.getPrototypeOf(value),Object.prototype)
  assert.equal(value.__proto__.polluted,true); assert.equal(value.constructor,7)
  assert.equal({}.polluted,undefined)
})

test('keyword forwarding, keyword-only defaults and positional extras',()=>{
  const {output}=execute('def f(a,*xs,b=2,**kw): print(a,xs,b,kw)\nf(1,3,5,b=7,**{"c":9})')
  assert.equal(output,"1 (3, 5) 7 {'c': 9}\n")
})
test('missing arguments fail without mutating a list',()=>{
  const {run}=start('a=[]\na.append()')
  assert.equal(run.step(1),'running'); assert.deepEqual(run.get('a'),[])
  assert.equal(run.step(10),'error'); assert.match(run.error.message,/^TypeError:/)
  assert.deepEqual(run.get('a'),[])
})
test('a single compiled program is reusable across isolated runs',()=>{
  const {program}=compile('def add(x,items=[]):\n items.append(x)\n return items\na=add(3)\nb=add(4)')
  for(let i=0;i<2;i++) {
    const run=createRun(program)
    assert.equal(run.step(100),'done'); assert.deepEqual(run.get('a'),[3,4])
  }
})
