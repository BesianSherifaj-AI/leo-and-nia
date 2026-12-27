// Iterators yield interpreter checkpoints separately from Python values.
export function installItertools(m,{module,fn,Tuple,Produced,iter,truth,intArg,equal,valueError,fail}) {
  const tools=module('itertools')
  const lazy=(name,body)=>{
    const f=fn(name,(args,kw)=>{
      const roots=[args,kw]
      return m.generator(body(args,kw,roots),roots)
    })
    tools.fields.set(name,f)
    return f
  }
  const chain=lazy('chain',function*(args){
    for (const x of args) { yield; for (const v of iter(x)) yield new Produced(v) }
  })
  chain.fields=new Map([['from_iterable',fn('from_iterable',([x])=>chain.fn(iter(x)))]])
  lazy('repeat',function*([v,n]) {
    if (n!==undefined) n=intArg(n)
    for (let i=0;n===undefined||i<n;i++) yield new Produced(v)
  })
  lazy('count',function*([start,step],kw) {
    let v=start??kw.get('start')??0
    for (;;) { yield new Produced(v); v=m.op(v,'+',step??kw.get('step')??1) }
  })
  lazy('cycle',function*([x],_,roots) {
    const seen=[]; roots.push(seen)
    for (const v of iter(x)) { m.push(seen,v); yield new Produced(v) }
    while (seen.length) for (const v of seen) yield new Produced(v)
  })
  lazy('islice',function*([x,...args]) {
    if (args.length===1) args.unshift(0)
    let [start,stop,step]=args
    start=intArg(start??0); step=intArg(step??1); stop=stop==null?Infinity:intArg(stop)
    if (step<1||start<0||stop<0) valueError('invalid slice indices')
    const it=m.iterator(x)
    for (let i=0;i<Math.max(start,stop);i++) {
      yield
      const n=yield* m.pull(it)
      if (n.done) break
      if (i>=start&&i<stop&&(i-start)%step===0) yield new Produced(n.value)
    }
  })
  lazy('pairwise',function*([x]) {
    let last
    for (const v of iter(x)) { if (last!==undefined) yield new Produced(Tuple.of(last,v)); last=v }
  })
  lazy('accumulate',function*([x,f],kw) {
    let v=kw.get('initial')??undefined
    if (v!==undefined) yield new Produced(v)
    for (const n of iter(x)) {
      v=v===undefined?n:f?yield* m.invoke(f,[v,n]):m.op(v,'+',n)
      yield new Produced(v)
    }
  })
  lazy('zip_longest',function*(args,kw,roots) {
    const its=args.map(x=>m.iterator(x)); roots.push(its)
    while (its.length) {
      let found=false
      m.bulk(its.length); m.charge(its.length)
      const row=new Tuple()
      for (const it of its) {
        yield
        const n=yield* m.pull(it)
        if (!n.done) found=true
        row.push(n.done?kw.get('fillvalue')??null:n.value)
      }
      if (!found) return
      yield new Produced(row)
    }
  })
  lazy('starmap',function*([f,x]) {
    for (const a of iter(x)) yield new Produced(yield* m.invoke(f,m.array(a)))
  })
  lazy('groupby',function*([x,f],kw) {
    f??=kw.get('key')
    let last,group=[]
    for (const v of iter(x)) {
      yield
      const key=f?yield* m.invoke(f,[v]):v
      if (group.length&&!equal(key,last)) { yield new Produced(Tuple.of(last,m.iterator(group))); group=[] }
      last=key; m.push(group,v)
    }
    if (group.length) yield new Produced(Tuple.of(last,m.iterator(group)))
  })
  for (const name of ['takewhile','dropwhile','filterfalse']) lazy(name,function*([f,x]){
    let skipping=true
    for (const v of iter(x)) {
      yield
      if (skipping) {
        const ok=truth(f?yield* m.invoke(f,[v]):v)
        if (name==='takewhile') { if (!ok) return }
        else if (ok) continue
        else if (name==='dropwhile') skipping=false
      }
      yield new Produced(v)
    }
  })
  for (const name of ['product','combinations','combinations_with_replacement','permutations']) lazy(name,function*(args,kw,roots){
    const product=name==='product',perm=name==='permutations',repeat=intArg(kw.get('repeat')??1)
    const pools=product?args.map(x=>m.array(x)):[m.array(args[0])]
    roots.push(pools)
    const n=pools[0]?.length??0,r=product?pools.length*repeat:intArg(args[1]??n)
    if (repeat<0||r<0) valueError('negative repeat count')
    if (r>m.maxDepth) fail('RecursionError','too many product dimensions')
    if (!product&&name!=='combinations_with_replacement'&&r>n) return
    if (product&&r&&pools.some(x=>!x.length)) return
    const row=[],used=new Set()
    function* visit(i,start) {
      if (i===r) { m.bulk(row.length); m.charge(2*row.length+4); yield new Produced(Tuple.from(row)); return }
      const pool=pools[i%pools.length]
      const limit=name==='combinations'?pool.length-r+i+1:pool.length
      for (let j=start;j<limit;j++) {
        yield
        if (perm&&used.has(j)) continue
        if (perm) used.add(j)
        m.push(row,pool[j])
        yield* visit(i+1,product||perm?0:name==='combinations'?j+1:j)
        row.pop()
        if (perm) used.delete(j)
      }
    }
    yield* visit(0,0)
  })
}
