export function installData(m,py) {
  const {module,fn,Klass,Instance,Tuple,Float,iter,intArg,num,wide,truth,equal,keyOf,fail,typeError,valueError}=py
  const field=(x,k,f)=>{
    m.allocate(26)
    x.fields??=new Map()
    const method=fn(k,f); method.roots=[x]
    x.fields.set(k,method)
  }
  const counter=([source],kw=new Map())=>{
    const map=new Map()
    map.missing=()=>0
    const count=(x,sign)=>{
      if (x===undefined) return
      for (const item of x instanceof Map?x:iter(x)) {
        m.charge()
        const [k,n]=x instanceof Map?item:[item,1]
        m.put(map,k,m.op(map.get(keyOf(map,k))??0,sign,n))
      }
    }
    count(source,'+'); count(kw,'+')
    field(map,'update',([x],k)=>{ count(x,'+'); count(k,'+') })
    field(map,'subtract',([x],k)=>{ count(x,'-'); count(k,'-') })
    field(map,'total',()=>{ m.bulk(map.size); return m.call(m.builtin.get('sum'),[[...map.values()]]) })
    field(map,'elements',()=>m.generator((function*(){
      for (const [k,n] of map) { yield; for(let i=0;i<intArg(n);i++) yield new py.Produced(k) }
    })(),[map]))
    field(map,'most_common',function*([n]){
      m.bulk(map.size); m.allocate(map.size*7); m.charge(map.size>>1)
      const rows=Array.from(map,p=>Tuple.from(p))
      const pairs=yield* m.order('sorted',[rows],new Map([['key',fn('count',([p])=>p[1])],['reverse',true]]))
      return n==null?pairs:pairs.slice(0,Math.max(0,intArg(n)))
    })
    map.combine=(op,b)=>{
      const out=counter([])
      m.allocate(6*(map.size+b.size)); m.charge((map.size+b.size)>>2)
      for (const k of new Set([...map.keys(),...b.keys()])) {
        m.charge()
        const a=map.get(k)??0,y=b.get(k)??0
        const v=op==='|'?a>y?a:y:op==='&'?a<y?a:y:m.op(a,op,y)
        if (v>0) m.put(out,k,v)
      }
      return out
    }
    return map
  }
  module('collections',{
    Counter:counter,
    defaultdict:([factory=null,source],kw)=>{
      const map=m.updateDict(new Map(),source,kw)
      map.missing=k=>{
        if (factory===null) fail('KeyError',m.text(k,true))
        const v=m.call(factory); m.put(map,k,v); return v
      }
      map.fields=new Map([['default_factory',factory]])
      return map
    },
    OrderedDict:([source],kw)=>{
      const map=m.updateDict(new Map(),source,kw)
      field(map,'move_to_end',([k,last],keys)=>{
        const key=keyOf(map,k),v=m.sub(map,k)
        map.delete(key)
        if (last??keys.get('last')??true) map.set(key,v)
        else {
          m.charge(map.size); m.allocate(6*map.size)
          const a=[...map]
          map.clear(); map.set(key,v)
          for (const [k,v] of a) map.set(k,v)
        }
      })
      field(map,'popitem',([last],keys)=>{
        if (!map.size) fail('KeyError','dictionary is empty')
        const tail=last??keys.get('last')??true
        if (tail) { m.charge(map.size); m.allocate(map.size*6) }
        const p=tail?[...map].at(-1):map.entries().next().value
        m.remove(map,p[0]); return Tuple.from(p)
      })
      return map
    },
    deque:([source=[],limit],kw)=>{
      limit??=kw.get('maxlen')??null
      if (limit!==null&&intArg(limit)<0) valueError('maxlen must be non-negative')
      const q=[]
      q.fields=new Map([['maxlen',limit]])
      const append=(v,left=false)=>{
        if (limit===0) return
        if (left||q.length===limit) m.charge(q.length>>4)
        if (limit!==null&&q.length===limit) left?q.pop():q.shift()
        else m.allocate(1)
        m.size(q.length+1)
        if (left) q.unshift(v); else q.push(v)
      }
      for (const v of iter(source)) { m.charge(); append(v) }
      field(q,'append',([v])=>append(v)); field(q,'appendleft',([v])=>append(v,true))
      for (const k of ['extend','extendleft']) field(q,k,([x])=>{ for (const v of m.array(x)) append(v,k==='extendleft') })
      field(q,'popleft',()=>{ if (!q.length) fail('IndexError','pop from an empty deque'); m.charge(q.length>>4); return q.shift() })
      field(q,'rotate',([n=1])=>{
        if (!q.length) return
        m.charge(q.length>>3)
        const r=(intArg(n)%q.length+q.length)%q.length
        q.unshift(...q.splice(q.length-r))
      })
      q.represent=seen=>{
        m.bulk(q.length)
        return m.str('deque('+m.text(q.slice(),true,seen)+(limit===null?'':', maxlen='+limit)+')')
      }
      return q
    },
    namedtuple:([name,names],kw)=>{
      if (typeof names==='string') m.charge(names.length>>2)
      const keys=typeof names==='string'?names.trim().split(/[,\s]+/):m.array(names)
      m.bulk(keys.length)
      const make=(args,k)=>{
        m.bulk(keys.length); m.allocate(keys.length*7)
        const defaults=kw.get('defaults')||[],p=new Tuple()
        p.fields=new Map([['_fields',Tuple.from(keys)]])
        keys.forEach((key,i)=>{
          const v=i<args.length?args[i]:k.has(key)?k.get(key):defaults[i+defaults.length-keys.length]
          if (v===undefined) typeError('missing '+key)
          p.push(v); p.fields.set(key,v)
        })
        field(p,'_replace',(_,kw)=>make(keys.map((n,i)=>kw.has(n)?kw.get(n):p[i]),new Map()))
        field(p,'_asdict',()=>{ m.charge(keys.length>>1); m.allocate(keys.length*6); return new Map(keys.map((n,i)=>[n,p[i]])) })
        p.represent=seen=>{
          let out=name+'('
          for (const [i,n] of keys.entries()) out=m.str(out+(i?', ':'')+n+'='+m.text(p[i],true,seen))
          return m.str(out+')')
        }
        return p
      }
      return fn(name,make)
    }
  })
  const dataclass=([cls],kw)=>{
    for (const [k,v] of kw) if (k!=='order'&&v!==(['repr','init','eq','match_args'].includes(k)))
      fail('NotImplementedError',"This computer's Python cannot do dataclass option "+k+" yet.")
    if (!cls) return fn('dataclass',([c])=>dataclass([c],kw))
    if (!(cls instanceof Klass)) typeError('expected class')
    const keys=cls.annotations||[]
    cls.dataKeys=keys
    field(cls,'__init__',([self,...args],named)=>{
      if (args.length>keys.length) typeError('too many positional arguments')
      for (const k of named.keys()) {
        if (!keys.includes(k)) typeError('unexpected keyword argument: '+k)
        if (keys.indexOf(k)<args.length) typeError('multiple values for argument: '+k)
      }
      for (const [i,key] of keys.entries()) {
        const v=i<args.length?args[i]:named.has(key)?named.get(key):cls.lookup(key)
        if (v===undefined) typeError('missing required argument: '+key)
        m.put(self.fields,key,v?.factory?m.call(v.factory):v)
      }
      if (cls.lookup('__post_init__')) m.method(self,'__post_init__')
    })
    field(cls,'__repr__',([x])=>{
      let out=cls.name+'('
      for (const key of keys) out=m.str(out+(out.endsWith('(')?'':', ')+key+'='+m.text(m.attr(x,key),true))
      return m.str(out+')')
    })
    const values=x=>{ m.bulk(keys.length); return keys.map(k=>m.attr(x,k)) }
    field(cls,'__eq__',([a,b])=>b instanceof Instance&&b.cls===cls&&equal(values(a),values(b)))
    if (truth(kw.get('order'))) for (const [key,op] of [['lt','<'],['gt','>'],['le','<='],['ge','>=']])
      field(cls,'__'+key+'__',([a,b])=>py.compare(values(a),op,values(b)))
    return cls
  }
  const convertData=tuple=>([obj],kw)=>{
    if (!obj?.cls?.dataKeys) typeError('expected dataclass instance')
    if (kw.size) fail('NotImplementedError',"This computer's Python cannot do custom dataclass factories here yet.")
    const copy=(v,depth=0)=>{
      m.charge()
      if (depth>m.maxDepth) fail('RecursionError','dataclass nesting too deep')
      const keys=v?.cls?.dataKeys
      if (keys) {
        const out=tuple?new Tuple():new Map()
        for (const k of keys) {
          const item=copy(m.attr(v,k),depth+1)
          if (tuple) m.push(out,item); else m.put(out,k,item)
        }
        return out
      }
      if (Array.isArray(v)&&!(v instanceof py.Bytes)) {
        const out=v instanceof Tuple?new Tuple():[]
        for (const item of v) m.push(out,copy(item,depth+1))
        return out
      }
      if (v instanceof Map) {
        const out=new Map()
        for (const [k,item] of v) m.put(out,copy(k,depth+1),copy(item,depth+1))
        return out
      }
      if (v instanceof Set||v instanceof Instance||v instanceof py.Bytes) return m.call(m.module('copy').fields.get('deepcopy'),[v])
      return v
    }
    return copy(obj)
  }
  module('dataclasses',{dataclass,asdict:convertData(false),astuple:convertData(true),
    field:(_,kw)=>{
      for (const k of kw.keys()) if (!['default','default_factory'].includes(k))
        fail('NotImplementedError',"This computer's Python cannot do field option "+k+" yet.")
      if (!kw.has('default_factory')) return kw.get('default')
      if (kw.has('default')) valueError('cannot specify both default and default_factory')
      const d=new py.Namespace('field')
      d.factory=kw.get('default_factory'); d.roots=[d.factory]
      return d
    }})
  const base=new Klass('Enum',new Map(),m.object), automatic=new py.Namespace('auto')
  base.build=cls=>{
    const members=[]
    let next=1
    for (let [key,v] of cls.fields) {
      if (key.startsWith('_')||v instanceof py.Callable) continue
      if (v===automatic) v=next
      if (Number.isSafeInteger(v)) next=v+1
      m.allocate(30)
      const x=new Instance(cls,m)
      x.fields.set('name',key); x.fields.set('value',v)
      cls.fields.set(key,x); m.push(members,x)
    }
    cls.items=()=>members
    cls.sub=k=>m.sub(cls.fields,k)
    cls.construct=([v])=>members.find(x=>equal(x.fields.get('value'),v))??valueError('invalid enum value')
    field(cls,'__str__',([x])=>m.str(cls.name+'.'+x.fields.get('name')))
    field(cls,'__repr__',([x])=>m.str('<'+cls.name+'.'+x.fields.get('name')+': '+m.text(x.fields.get('value'),true)+'>'))
  }
  module('enum',{Enum:base,auto:()=>automatic})

  const loads=([s],kw)=>{
    if (typeof s!=='string') typeError('expected JSON text')
    if (kw?.size) fail('NotImplementedError',"This computer's Python cannot do custom JSON readers yet.")
    m.charge(s.length>>2)
    let data
    try { data=JSON.parse(s,(_,v,ctx)=>typeof v==='number'&&ctx?.source?/[.eE]/.test(ctx.source)?new Float(v):wide(BigInt(ctx.source)):v) }
    catch (err) { if (err.kind) throw err; valueError('invalid JSON') }
    const convert=(x,depth=0)=>{
      m.charge()
      if (depth>m.maxDepth) fail('RecursionError','JSON too deep')
      if (typeof x==='string') return m.str(x)
      if (!x||typeof x!=='object'||x instanceof Float) return x
      if (Array.isArray(x)) { m.bulk(x.length); return x.map(v=>convert(v,depth+1)) }
      m.allocate(14)
      const out=new Map()
      for (const [k,v] of Object.entries(x)) m.put(out,m.str(k),convert(v,depth+1))
      return out
    }
    return convert(data)
  }
  const dumps=([x],kw)=>{
    for (const k of kw.keys()) if (!['indent','separators','ensure_ascii','sort_keys'].includes(k))
      fail('NotImplementedError',"This computer's Python cannot do JSON option "+k+" yet.")
    const indent=kw.get('indent')
    const space=typeof indent==='string'?indent:' '.repeat(Math.max(0,m.size(intArg(indent??0),true)))
    const [sep,colon]=kw.get('separators')??[indent==null?', ':',',': ']
    const quote=s=>kw.get('ensure_ascii')===false?JSON.stringify(s):JSON.stringify(s).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))
    const seen=new Set()
    let out=''
    const write=s=>{ out=m.str(out+s) }
    const newline=d=>{ if (indent!=null) { m.size(space.length*d,true); write('\n'+space.repeat(d)) } }
    const visit=(x,d=0)=>{
      m.charge()
      if (d>m.maxDepth) fail('RecursionError','JSON too deep')
      if (x===null||typeof x==='boolean') return write(String(x))
      if (typeof x==='string') return write(quote(x))
      if (x instanceof Float||['bigint','number'].includes(typeof x)) return write(m.text(x))
      const dict=x instanceof Map
      if (!dict&&!Array.isArray(x)) typeError('object is not JSON serializable')
      if (seen.has(x)) valueError('Circular reference detected')
      seen.add(x)
      m.bulk(dict?x.size:x.length)
      const keys=[...x.keys()]
      if (dict&&kw.get('sort_keys')) keys.sort((a,b)=>py.compare(a,'<',b)?-1:py.compare(a,'>',b)?1:0)
      write(dict?'{':'[')
      for (const [i,key] of keys.entries()) {
        if (i) write(sep)
        newline(d+1)
        if (dict) write(quote(String(key))+colon)
        visit(dict?x.get(key):x[key],d+1)
      }
      if (keys.length) newline(d)
      write(dict?'}':']'); seen.delete(x)
    }
    visit(x); return out
  }
  module('json',{loads,dumps,load:([f],kw)=>loads([m.method(f,'read')],kw),dump:([x,f],kw)=>{ m.method(f,'write',[dumps([x],kw)]) }})
  module('textwrap',{
    wrap:([s,w],kw)=>{
      const width=intArg(w??kw.get('width')??70),out=[]
      if (width<=0) valueError('invalid width')
      m.charge(s.length>>2)
      let line=''
      for (let word of s.trim().split(/\s+/)) {
        if (line&&line.length+1+word.length>width) { m.push(out,line); line='' }
        while (word.length>width) { m.push(out,word.slice(0,width)); word=word.slice(width) }
        line+=(line?' ':'')+word
      }
      if (line) m.push(out,line)
      return out
    },
    dedent:([s])=>{
      m.charge(s.length>>2)
      const lines=s.split('\n')
      let count=Infinity
      for (const line of lines) if (line.trim()) count=Math.min(count,line.length-line.trimStart().length)
      return lines.map(line=>line.slice(count)).join('\n')
    }
  })
  // Exact decimal and rational addition/subtraction for prices and units.
  for (const name of ['Decimal','Fraction']) {
    const cls=new Klass(name,new Map(),m.object), decimal=name==='Decimal'
    const make=(a,b)=>{
      m.allocate(32+Math.ceil((a.toString(16).length+b.toString(16).length)/32))
      const x=new Instance(cls,m)
      if (!b) fail('ZeroDivisionError','zero denominator')
      if (b<0n) { a=-a; b=-b }
      if (!decimal) {
        let u=a<0n?-a:a,v=b
        while(v) { m.charge(); [u,v]=[v,u%v] }
        a/=u; b/=u
      }
      x.a=a; x.b=b
      x.fields.set('numerator',wide(a)); x.fields.set('denominator',wide(b))
      return x
    }
    cls.construct=([a=0,b=1])=>{
      if (!decimal) {
        if (typeof a==='string') {
          const s=a.trim()
          if (s.length>4300||!/^[-+]?\d+(?:\/\d+|\.\d+)?$/.test(s)) valueError('invalid fraction')
          if (s.includes('.')) return make(BigInt(s.replace('.','')),10n**BigInt(s.split('.')[1].length))
          const [n,d='1']=s.split('/')
          return make(BigInt(n),BigInt(d))
        }
        return make(py.exact(a),py.exact(b))
      }
      const s=m.text(a)
      if (!/^[-+]?\d+(\.\d+)?$/.test(s)||s.length>4300) valueError('invalid decimal')
      return make(BigInt(s.replace('.','')),10n**BigInt(s.split('.')[1]?.length||0))
    }
    for (const [k,op] of Object.entries({eq:'==',lt:'<',le:'<=',gt:'>',ge:'>='})) field(cls,'__'+k+'__',([x,y])=>{
      if (['bool','int'].includes(py.kind(y))) y=make(py.exact(y),1n)
      if (y?.cls!==cls) return py.unsupported
      return py.compare(x.a*y.b,op,y.a*x.b)
    })
    const rounded=(a,b)=>{
      if (!b) fail('ZeroDivisionError','division by zero')
      const negative=(a<0n)!==(b<0n)
      a=a<0n?-a:a; b=b<0n?-b:b
      const q=a/b,r=a%b*2n
      return (negative?-1n:1n)*(q+BigInt(r>b||r===b&&q%2n===1n))
    }
    if (decimal) field(cls,'quantize',([x,y])=>{
      if (y?.cls!==cls) typeError('quantize needs a Decimal')
      return make(rounded(x.a*y.b,x.b),y.b)
    })
    for (const k of ['add','radd','sub','rsub','mul','rmul','truediv','rtruediv']) field(cls,'__'+k+'__',([x,y])=>{
      if (!(y instanceof Instance&&y.cls===cls)) y=cls.construct([y])
      if (k.startsWith('r')) [x,y]=[y,x]
      if (k.endsWith('truediv')) {
        if (!decimal) return make(x.a*y.b,x.b*y.a)
        const n=x.a*y.b,d=x.b*y.a
        if (!d) fail('ZeroDivisionError','division by zero')
        const abs=v=>v<0n?-v:v
        let exp=String(abs(n)).length-String(abs(d)).length
        if (exp>=0?abs(n)<abs(d)*10n**BigInt(exp):abs(n)*10n**BigInt(-exp)<abs(d)) exp--
        const places=27-exp
        if (places<0) {
          const unit=10n**BigInt(-places)
          return make(rounded(n,d*unit)*unit,1n)
        }
        const preferred=x.b>y.b?x.b/y.b:1n
        let scale=10n**BigInt(places),a=rounded(n*scale,d)
        while (scale>preferred&&a%10n===0n) { a/=10n; scale/=10n }
        return make(a,scale)
      }
      if (k.endsWith('mul')) return make(x.a*y.a,x.b*y.b)
      const b=decimal?(x.b>y.b?x.b:y.b):x.b*y.b
      return make(x.a*(b/x.b)+(k.endsWith('sub')?-1n:1n)*y.a*(b/y.b),b)
    })
    field(cls,'__str__',([x])=>{
      if (x.b===1n) return String(x.a)
      if (!decimal) return x.a+'/'+x.b
      const places=String(x.b).length-1,s=String(x.a<0n?-x.a:x.a).padStart(places+1,'0')
      return (x.a<0n?'-':'')+s.slice(0,-places)+'.'+s.slice(-places)
    })
    module(name==='Decimal'?'decimal':'fractions',{[name]:cls})
  }
}
