import test from 'node:test'
import assert from 'node:assert/strict'
import {compile,createRun} from '../web/code.js'

function launch(source,options={}) {
  const c=compile(source)
  assert.equal(c.ok,true,c.message+' at '+c.line)
  return createRun(c.program,options)
}
function result(source,options) {
  const run=launch(source,options)
  assert.equal(run.step(5000),'done',JSON.stringify(run.error))
  return run.get('out')
}

test('World time, cooperative sleep, host namespace imports and local watches',()=>{
  let t=2.75
  const calls=[]
  const program=[
    'import time, screen',
    'from time import monotonic as now',
    'def update(dt: float) -> None:',
    '    x = time.time() + dt',
    '    time.sleep(0.25)',
    '    screen.pixel(x, now())',
    'update(0.25)'
  ].join('\n')
  const run=launch(program,{now:()=>t,api:{screen:{pixel:args=>{calls.push(args)}}}})
  assert.equal(run.step(100),'waiting')
  assert.equal(run.waitFor,0.25)
  assert.equal(run.line,5)
  assert.deepEqual(run.inspect(),{dt:'0.25',x:'3.0'})
  t+=0.25
  run.wake()
  assert.equal(run.step(100),'done')
  assert.deepEqual(calls,[[3,3]])
  assert.deepEqual(run.inspect(),{})
  assert.equal(result('clock=time()\nimport time\nout=clock+time.time()',{api:{time:()=>4}}),8)
})

test('Errors show the innermost variables without invoking user methods',()=>{
  const run=launch([
    'class Player:',
    '    def __str__(self): raise RuntimeError("unsafe")',
    '    def move(self, i):',
    '        spots = [1,2,3]',
    '        return spots[i]',
    'p = Player()',
    'p.move(4)'
  ].join('\n'))
  assert.equal(run.step(100),'error')
  assert.equal(run.error.line,5)
  assert.match(run.error.message,/index 4, length 3/)
  assert.equal(run.error.values.i,'4')
  assert.equal(run.error.values.spots,'[1, 2, 3]')
  assert.equal(run.error.values.self,'Player()')
  assert.doesNotThrow(()=>JSON.stringify(run.error))
})

test('Watch previews stay bounded and do not alias user data',()=>{
  const run=launch('a=[]\na.append(a)\nb="x"*9000\n'+Array.from({length:20},(_,i)=>'v'+i+'='+i).join('\n'))
  assert.equal(run.step(100),'done')
  const data=run.inspect()
  assert.equal(Object.keys(data).length,12)
  assert.ok(Object.values(data).every(s=>s.length<=96))
  assert.equal(data.a,'[<list 1>]')
  data.a='changed'
  assert.notEqual(run.inspect().a,data.a)
})

test('Formatted labels support dynamic precision, debug syntax and alternate bases',()=>{
  assert.equal(result('v=1.375\np=2\nw=7\nout=f"{v=:{w}.{p}f} {255:#06X} {65535:_b} {0.00001:.3G}"'),
    'v=   1.38 0X00FF 1111_1111_1111_1111 1E-05')
  assert.equal(result('s="blue"\nout=f"{s=} {format(15, \'#x\')}"'),"s='blue' 0xf")
  assert.equal(compile('f"{3!q}"').ok,false)
})

test('Typed definitions, mapping unpack, dictionary defaults, class methods as keys',()=>{
  assert.deepEqual(result([
    'def combine(items: list[str], *, fill: int = 0) -> dict:',
    '    a: dict = dict.fromkeys(items, fill)',
    '    return {**a, "b": 2, **{"A": 5}}',
    'd = combine(["A","b","Z"], fill=1)',
    'out = [(k,d[k]) for k in sorted(d, key=str.lower)]'
  ].join('\n')),[['A',5],['b',2],['Z',1]])
})

test('Updating shared sets, slices, tuple unpacking and strict zip',()=>{
  assert.deepEqual(result([
    's = {1,2,3,4}',
    'alias = s',
    's.intersection_update([2,3,4])',
    's.difference_update({3})',
    's.symmetric_difference_update({4,5})',
    's |= {7}',
    'a, *b, c = sorted(alias)',
    'r = slice(None,None,-2)',
    'try:',
    '    zip([1,2], [3], strict=True)',
    'except ValueError:',
    '    out = a,b,c,"abcde"[r],r.indices(5)'
  ].join('\n')),[2,[5],7,'eca',[4,-1,-2]])
})

test('String splitting preserves original whitespace at maxsplit and line endings',()=>{
  assert.deepEqual(result([
    's="  a  b    c  "',
    'out=(s.split(maxsplit=1),s.rsplit(None,1),"a\\r\\nb\\n".splitlines(keepends=True),"a\\tb".expandtabs(3),"aaa".rsplit("aa",1))'
  ].join('\n')),[['a','b    c  '],['  a  b','c'],['a\r\n','b\n'],'a  b',['a','']])
})

test('Random samples honor weights, sparse spans, seeds and memory limits',()=>{
  const s=[
    'import random as r',
    'r.seed(18)',
    'out = r.randrange(20,1,-3),r.sample(range(10**10),4),r.choices("abc", weights=[0,1,0], k=3)'
  ].join('\n')
  const options={limits:{items:12}}, out=result(s,options)
  assert.deepEqual(out,result(s,options))
  assert.equal((20-out[0])%3,0)
  assert.equal(new Set(out[1]).size,4)
  assert.deepEqual(out[2],['b','b','b'])
  for (const source of ['import random\nrandom.choices("a",k=100000000)','"\\t".expandtabs(10**9)','f"{5:100000000d}"']) {
    const run=launch(source,options)
    assert.equal(run.step(50),'error')
    assert.match(run.error.message,/MemoryError/)
  }
})

test('Generator reductions short-circuit without materializing ranges',()=>{
  const source=[
    'a = any(x == y for x in range(10**8) for y in range(10**8))',
    'b = all((x < 2 for x in range(10**8)))',
    'c = sum(x for x in range(100) if x % 2)',
    'out = a,b,c'
  ].join('\n')
  assert.deepEqual(result(source,{limits:{items:5}}),[true,false,2500])
  const run=launch('any([True if i == 0 else 1/0 for i in range(2)])')
  assert.equal(run.step(100),'error')
  assert.match(run.error.message,/ZeroDivisionError/)
})

test('Large reverse keyed sorts remain stable and pause for the caller',()=>{
  const run=launch('out = sorted(range(319), key=lambda x: x%7, reverse=True)')
  assert.equal(run.step(640),'running')
  // Every comparison is counted, about as much work as a loop of that length.
  assert.equal(run.step(7000),'done')
  assert.deepEqual(run.get('out'),Array.from({length:319},(_,i)=>i).sort((a,b)=>b%7-a%7))
})
