import {installRe} from './code-re.js'
import {installDates} from './code-dates.js'
import {installItertools} from './code-iter.js'
import {installData} from './code-data.js'

// Exports are interpreter values. No dynamic loading or host property lookup.
export function installLibrary(m,py) {
  const {Namespace,Callable,Instance,Tuple,Float,Bytes,iter,intArg,num,truth,compare,equal,keyOf,valueError,typeError,fail}=py
  const fn=(name,f)=>new Callable(name,f)
  const module=(name,values={})=>{
    const fields=new Map()
    for (const [k,v] of Object.entries(values)) fields.set(k,typeof v==='function'?fn(k,v):v)
    const mod=new Namespace(name,fields)
    m.modules.set(name,mod)
    return mod
  }
  const context={...py,fn,module}
  installRe(m,context)
  installItertools(m,context)
  installDates(m,context)
  installData(m,context)
  const lower='abcdefghijklmnopqrstuvwxyz',upper=lower.toUpperCase(),digits='0123456789'
  module('string',{ascii_lowercase:lower,ascii_uppercase:upper,digits,ascii_letters:lower+upper,
    whitespace:' \t\n\r\v\f',hexdigits:digits+'abcdefABCDEF',octdigits:'01234567',
    punctuation:"!\"#$%&'()*+,-./:;<=>?@[\\]^_\x60{|}~",
    capwords:([s,sep=null])=>{
      m.charge(s.length>>2)
      if (sep==='') valueError('empty separator')
      const words=sep===null?s.trim().split(/\s+/):s.split(sep)
      return m.str(words.map(w=>w?w[0].toUpperCase()+w.slice(1).toLowerCase():'').join(sep??' '))
    },
    Template:([s])=>{
      const t=new Namespace('Template')
      t.roots=[s]
      for (const k of ['substitute','safe_substitute']) t.fields.set(k,fn(k,([d],kw)=>{
        m.charge(s.length>>2)
        let out='',i=0
        for (const match of s.matchAll(/\$\$|\$\{(\w+)\}|\$(\w+)/g)) {
          const name=match[1]||match[2], value=kw.has(name)?kw.get(name):d?.get(name)
          if (name&&value===undefined&&k==='substitute') fail('KeyError',name)
          out=m.str(out+s.slice(i,match.index)+(!name?'$':value===undefined?match[0]:m.text(value)))
          i=match.index+match[0].length
        }
        return m.str(out+s.slice(i))
      }))
      for (const f of t.fields.values()) f.roots=[t]
      return t
    }
  })
  module('sys',{maxsize:9223372036854775807n,byteorder:'little',platform:'egg',version:'3.11 (Egg subset)',version_info:Tuple.of(3,11,0,'final',0)})
  const typing=module('typing')
  for (const k of 'Any Optional Union Tuple List Dict Set Callable Type TypeVar Iterable Iterator Sequence Mapping Generator Generic Protocol Literal Final NamedTuple ClassVar Annotated Self'.split(' ')) {
    const v=new Namespace(k)
    v.sub=()=>v
    typing.fields.set(k,v)
  }
  const op=module('operator',{
    itemgetter:keys=>fn('itemgetter',([x])=>{
      if (keys.length===1) return m.sub(x,keys[0])
      m.bulk(keys.length); m.charge(keys.length>>1)
      return Tuple.from(keys,k=>m.sub(x,k))
    }),
    attrgetter:keys=>fn('attrgetter',([x])=>{
      const get=k=>{
        m.charge(1+(k.length>>2))
        return k.split('.').reduce((a,b)=>m.attr(a,b),x)
      }
      if (keys.length!==1) m.bulk(keys.length)
      return keys.length===1?get(keys[0]):Tuple.from(keys,get)
    }),
    getitem:([x,k])=>m.sub(x,k),
    methodcaller:([name,...args],kw)=>fn('methodcaller',([x])=>m.call(m.attr(x,name),args,new Map(kw))),
    neg:([x])=>m.op(0,'-',x),truth:([x])=>truth(x),not_:([x])=>!truth(x),
    contains:([x,y])=>compare(y,'in',x)
  })
  for (const [name,sign] of Object.entries({add:'+',sub:'-',mul:'*',truediv:'/',floordiv:'//',mod:'%',pow:'**',and_:'&',or_:'|',xor:'^',lshift:'<<',rshift:'>>'}))
    op.fields.set(name,fn(name,([a,b])=>m.op(a,sign,b)))
  for (const [name,sign] of Object.entries({lt:'<',le:'<=',gt:'>',ge:'>=',eq:'==',ne:'!=',is_:'is',is_not:'is not'}))
    op.fields.set(name,fn(name,([a,b])=>compare(a,sign,b)))

  const clone=(x,deep,memo=new Map(),depth=0)=>{
    if (memo.has(x)) return memo.get(x)
    if (depth>m.maxDepth) fail('RecursionError','copy too deep')
    let visits=0
    const copy=v=>{ if (!(++visits%4)) m.charge(); return deep?clone(v,true,memo,depth+1):v }
    if (x instanceof Instance) {
      m.allocate(24)
      const out=new Instance(x.cls,m); memo.set(x,out)
      for (const [k,v] of x.fields) m.put(out.fields,k,copy(v))
      return out
    }
    if (x instanceof Bytes) { m.bulk(x.length); return new Bytes(x,x.mutable) }
    if (x instanceof Map||x instanceof Set||Array.isArray(x)) {
      m.allocate(Array.isArray(x)?5:16)
      const out=x instanceof Map?new Map():x instanceof Set?new Set():x instanceof Tuple?new Tuple():[]
      memo.set(x,out)
      if (x instanceof Map) for (const [k,v] of x) m.put(out,copy(k),copy(v))
      else for (const v of x) Array.isArray(out)?m.push(out,copy(v)):m.put(out,copy(v))
      return out
    }
    return x
  }
  module('copy',{copy:([x])=>clone(x,false),deepcopy:([x])=>clone(x,true)})
  const cache=limit=>fn('lru_cache',([f])=>{
    const entries=new Map()
    let hits=0,misses=0
    const wrapped=fn(f.name,function*(a,kw){
      const key=py.signature(Tuple.of(Tuple.from(a),Tuple.from(kw,p=>Tuple.from(p))))
      if (entries.has(key)) {
        const value=entries.get(key)
        entries.delete(key); entries.set(key,value); hits++; return value
      }
      misses++
      const value=yield* m.invoke(f,a,kw)
      if (limit!==0) {
        if (limit!==null&&entries.size>=limit) entries.delete(entries.keys().next().value)
        m.put(entries,key,value)
      }
      return value
    })
    wrapped.roots=[entries,f]
    wrapped.fields=new Map([
      ['cache_info',fn('cache_info',()=>new Namespace('CacheInfo',new Map(Object.entries({hits,misses,maxsize:limit,currsize:entries.size}))))],
      ['cache_clear',fn('cache_clear',()=>{ entries.clear(); hits=misses=0 })],
      ['__wrapped__',f]
    ])
    for (const key of ['cache_info','cache_clear']) wrapped.fields.get(key).roots=[wrapped]
    return wrapped
  })
  module('functools',{
    reduce:function*([f,x,initial]){
      let value=initial
      for (const v of iter(x)) { yield; value=value===undefined?v:yield* m.invoke(f,[value,v]) }
      if (value===undefined) typeError('reduce() of empty iterable with no initial value')
      return value
    },
    partial:([f,...a],kw)=>fn('partial',(b,k)=>{ m.bulk(a.length+b.length); m.size(kw.size+k.size); return m.invoke(f,a.concat(b),new Map([...kw,...k])) }),
    lru_cache:([n],kw)=>{
      if (n instanceof Callable) return m.call(cache(128),[n])
      if (n===undefined) n=kw.has('maxsize')?kw.get('maxsize'):128
      return cache(n===null?null:Math.max(0,intArg(n)))
    },
    cache:([f])=>m.call(cache(null),[f]),
    wraps:([f])=>fn('wraps',([g])=>{ if (!(g instanceof Callable)) typeError('expected function'); g.name=f.name; g.fields=new Map([['__wrapped__',f]]); return g })
  })

  const list=a=>{ if (!Array.isArray(a)||a instanceof Tuple||a instanceof Bytes) typeError('expected list') }
  const bisect=module('bisect')
  for (const name of ['bisect','bisect_left','bisect_right','insort','insort_left','insort_right']) {
    bisect.fields.set(name,fn(name,([a,x,lo,hi],kw)=>{
      lo=intArg(lo??kw.get('lo')??0); hi=intArg(hi??kw.get('hi')??a.length)
      const insert=name.startsWith('insort'),key=kw.get('key'),get=v=>key?m.call(key,[v]):v,target=insert?get(x):x
      if (lo<0||hi>a.length) valueError('invalid search bounds')
      while (lo<hi) {
        const mid=Math.floor((lo+hi)/2)
        if (name.endsWith('left')?compare(get(a[mid]),'<',target):!compare(target,'<',get(a[mid]))) lo=mid+1
        else hi=mid
      }
      if (!insert) return lo
      list(a); m.size(a.length+1); m.allocate(1); m.charge((a.length-lo)>>4); a.splice(lo,0,x)
    }))
  }
  const less=(a,b)=>compare(a,'<',b)
  const down=(a,i)=>{
    while (2*i+1<a.length) {
      let j=2*i+1
      if (j+1<a.length&&less(a[j+1],a[j])) j++
      if (!less(a[j],a[i])) break
      ;[a[i],a[j]]=[a[j],a[i]]; i=j
    }
  }
  const pop=(a,replacement)=>{
    list(a)
    if (!a.length) fail('IndexError','index out of range')
    const v=a[0],last=replacement===undefined?a.pop():replacement
    if (a.length) { a[0]=last; down(a,0) }
    return v
  }
  const heap=module('heapq',{
    heapify:function*([a]){ list(a); for(let i=Math.floor(a.length/2)-1;i>=0;i--) { yield; down(a,i) } },
    heappush:([a,x])=>{
      list(a); m.push(a,x)
      for (let i=a.length-1;i;) {
        const j=(i-1)>>1
        if (!less(a[i],a[j])) break
        ;[a[i],a[j]]=[a[j],a[i]]; i=j
      }
    },
    heappop:([a])=>pop(a),heapreplace:([a,v])=>pop(a,v),heappushpop:([a,v])=>a.length&&less(a[0],v)?pop(a,v):v
  })
  for (const k of ['nlargest','nsmallest']) heap.fields.set(k,fn(k,function*([n,x],kw){
    kw.set('reverse',k==='nlargest')
    return (yield* m.order('sorted',[x],kw)).slice(0,Math.max(0,intArg(n)))
  }))

  const stats=module('statistics')
  for (const name of 'mean fmean median median_low median_high mode multimode quantiles variance pvariance stdev pstdev'.split(' ')) {
    stats.fields.set(name,fn(name,function*([x],kw){
      const a=m.array(x),n=a.length
      if (!n&&name!=='multimode') valueError('no data points')
      if (name==='mode'||name==='multimode') {
        const counts=new Map()
        let best=0
        for (const v of a) { yield; const k=keyOf(counts,v); m.put(counts,k,(counts.get(k)||0)+1); best=Math.max(best,counts.get(k)) }
        const result=[...counts.keys()].filter(k=>counts.get(k)===best)
        return name==='mode'?result[0]:result
      }
      if (name.startsWith('median')||name==='quantiles') {
        const s=yield* m.order('sorted',[a],new Map())
        if (name==='quantiles') {
          const count=m.size(intArg(kw.get('n')??4)),inclusive=kw.get('method')==='inclusive',out=[]
          if (n<2||count<1) valueError('invalid quantiles')
          for (let i=1;i<count;i++) {
            yield
            const at=i*(inclusive?n-1:n+1)/count-(inclusive?0:1),j=Math.min(n-2,Math.max(0,Math.floor(at))),f=at-j
            out.push(new Float(num(s[j])*(1-f)+num(s[j+1])*f))
          }
          return out
        }
        const j=n>>1
        return n%2||name==='median_high'?s[j]:name==='median_low'?s[j-1]:m.op(m.op(s[j-1],'+',s[j]),'/',2)
      }
      let total=0,floating=false
      for (const v of a) { yield; total=m.op(total,'+',v); floating||=v instanceof Float }
      const mean=num(total)/n
      const result=v=>!floating&&Number.isSafeInteger(v)?v:new Float(v)
      if (name==='mean') return result(mean)
      if (name==='fmean') return new Float(mean)
      const divisor=n-(name.startsWith('p')?0:1)
      if (!divisor) valueError('at least two data points required')
      const variance=a.reduce((t,v)=>t+(num(v)-mean)**2,0)/divisor
      return name.endsWith('stdev')?new Float(Math.sqrt(variance)):result(variance)
    }))
  }
}
