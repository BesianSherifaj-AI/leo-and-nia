// Compile a small regular expression to linked instructions. Only fixed character
// tests use host regexes. A resident's pattern never enters the host regex engine.
const flags={I:2,IGNORECASE:2,M:8,MULTILINE:8,S:16,DOTALL:16,U:32,UNICODE:32,A:256,ASCII:256,NOFLAG:0}
const escapes=new Map(Object.entries({n:'\n',r:'\r',t:'\t',b:'\b',f:'\f',v:'\v',a:'\x07','\\':'\\'}))
const digit=c=>c>='0'&&c<='9'
const gap=(fail,what)=>fail('NotImplementedError',"This computer's Python cannot do "+what+" yet")

function parse(source,mode,{fail,valueError}) {
  if (source.length>1024) gap(fail,'regular expressions over 1024 characters')
  const p=[...source], names=new Map()
  let i=0, groups=0
  const take=c=>{ if (p[i]!==c) return false; i++; return true }
  const need=c=>{ if (!take(c)) valueError('expected '+c+' at position '+i) }
  if (mode<0||mode>314||(mode&~314)) gap(fail,'these regular expression flags')
  while (p[i]==='('&&p[i+1]==='?'&&/[aimsu]/.test(p[i+2]||'')) {
    i+=2
    while (/[aimsu]/.test(p[i]||'')) mode|=flags[p[i++].toUpperCase()]
    if (!take(')')) gap(fail,'scoped regular expression flags')
  }
  const ascii=mode&256, ignore=mode&2
  if (ascii&&mode&32) valueError('ASCII and UNICODE flags are incompatible')
  if (!ascii) mode|=32
  const word=c=>c!==undefined&&(ascii?/\w/:/[\p{L}\p{N}_]/u).test(c)
  const kinds={w:word,d:c=>(ascii?/\d/:/\p{Nd}/u).test(c),
    s:c=>(ascii?/[ \t\r\n\v\f]/:/[\p{White_Space}\x1c-\x1f]/u).test(c)}
  const fold=c=>ignore&&(!ascii||c<='\x7f')?c.toLowerCase():c
  const literal=c=>({char:c,test:x=>fold(x)===fold(c)})
  function character() {
    if (!take('\\')) return literal(p[i++])
    const c=p[i++]
    if (!c) valueError('trailing backslash')
    const test=kinds[c.toLowerCase()]
    if (test) return {test:x=>test(x)===(c===c.toLowerCase())}
    if (escapes.has(c)) return literal(escapes.get(c))
    if (/[a-z0-9]/i.test(c)) gap(fail,'the regular expression escape \\'+c)
    return literal(c)
  }
  function bracket() {
    const negate=take('^'), tests=[]
    do {
      if (i>=p.length) valueError('unterminated character set')
      const a=character()
      if (p[i]==='-'&&p[i+1]!==']'&&i+1<p.length) {
        i++
        const b=character()
        if (!a.char||!b.char||a.char.codePointAt(0)>b.char.codePointAt(0)) valueError('bad character range')
        const inside=x=>a.char.codePointAt(0)<=x.codePointAt(0)&&x.codePointAt(0)<=b.char.codePointAt(0)
        tests.push(x=>inside(x)||!!ignore&&(!ascii||x<='\x7f')&&(inside(fold(x))||inside(x.toUpperCase())))
      } else tests.push(a.test)
      if (tests.length>64) gap(fail,'character sets with over 64 entries')
    } while (!take(']'))
    return x=>tests.some(test=>test(x))!==negate
  }
  function bounds() {
    if (take('*')) return [0,Infinity]
    if (take('+')) return [1,Infinity]
    if (take('?')) return [0,1]
    const start=i
    if (!take('{')) return
    const number=()=>{
      const at=i
      while (digit(p[i])) i++
      if (at<i) return Math.min(100001,Number(p.slice(at,i).join('')))
    }
    const min=number(), comma=take(','), max=comma?number()??Infinity:min
    if ((!comma&&min===undefined)||!take('}')) { i=start; return }
    if (min>max) valueError('min repeat greater than max repeat')
    if (min>100000||max!==Infinity&&max>100000) gap(fail,'regular expression repeat counts over 100000')
    return [min??0,max]
  }
  function group(depth) {
    let capture=true, name
    if (take('?')) {
      if (take(':')) capture=false
      else if (take('P')&&take('<')) {
        const start=i
        while (i<p.length&&p[i]!=='>') i++
        name=p.slice(start,i).join(''); need('>')
        if (!/^[A-Za-z_]\w*$/.test(name)||names.has(name)) valueError('invalid or duplicate group name')
      } else gap(fail,'this regular expression group extension')
    }
    const slot=capture?++groups:0
    if (groups>32||depth>=32) gap(fail,'more than 32 capture groups or nesting levels')
    if (name) names.set(name,slot)
    const body=expression(depth+1)
    need(')')
    return !slot?body:next=>({save:slot*2,next:body({save:slot*2+1,next})})
  }
  function atom(depth) {
    let build, check
    if (take('(')) build=group(depth)
    else if (take('^')) check=(s,j)=>j===0||!!(mode&8)&&s[j-1]==='\n'
    else if (take('$')) check=(s,j,end)=>j===end||s[j]==='\n'&&(!!(mode&8)||j===end-1)
    else if (p[i]==='\\'&&'AZzbB'.includes(p[i+1])) {
      const c=p[i+1]; i+=2
      check=c==='A'?(s,j)=>j===0:c==='Z'||c==='z'?(s,j,end)=>j===end:
        (s,j,end)=>(word(s[j-1])!==(j<end&&word(s[j])))===(c==='b')
    } else {
      if (bounds()) valueError('nothing to repeat')
      const test=take('[')?bracket():take('.')?x=>!!(mode&16)||x!=='\n':character().test
      build=next=>({test,next})
    }
    const range=bounds()
    if (check) {
      if (range) valueError('nothing to repeat')
      return next=>({check,next})
    }
    if (!range) return build
    const [min,max]=range, lazy=take('?')
    if (!lazy&&take('+')) gap(fail,'possessive quantifiers')
    if (bounds()) valueError('multiple repeat')
    return next=>{
      const loop={min,max,lazy,next}
      loop.body=build({again:loop})
      if (!lazy&&loop.body.test&&loop.body.next.again===loop) loop.run=loop.body.test
      return loop
    }
  }
  function expression(depth) {
    const branches=[]
    do {
      const seq=[]
      while (i<p.length&&p[i]!==')'&&p[i]!=='|') seq.push(atom(depth))
      branches.push(seq.reverse())
    } while (take('|'))
    return next=>{
      let entry
      for (let j=branches.length-1;j>=0;j--) {
        let first=next
        for (const build of branches[j]) first=build(first)
        entry=entry?{fork:entry,next:first}:first
      }
      return entry
    }
  }
  const entry=expression(0)({done:true})
  if (i<p.length) valueError('unbalanced parenthesis')
  return {entry,groups,names,mode}
}

// Explicit alternatives avoid JS recursion. Share the work limit across every
// candidate start and every result, including calls to next() on finditer.
function scanner(pattern,s,pos,end,method,fail) {
  let steps=0, skipEmpty=false
  const limit=()=>fail('RuntimeError','regular expression exceeds work limit')
  return function* nextMatch() {
    const pending=[]
    for (;pos<=end;pos++) {
      let pc=pattern.entry, j=pos, caps=[pos], repeat=null
      for (;;) {
        if (++steps>400000||pending.length>8192) limit()
        if (!(steps%8)) yield
        if (pc.done) {
          if ((!skipEmpty||j!==pos)&&(method!=='fullmatch'||j===end)) {
            skipEmpty=j===pos
            pos=j
            caps[1]=j
            return caps
          }
        } else if (pc.test) {
          if (j<end&&pc.test(s[j])) { j++; pc=pc.next; continue }
        } else if (pc.check) {
          if (pc.check(s,j,end)) { pc=pc.next; continue }
        } else if (pc.run) {
          // A greedy run of one character test needs just one range of
          // fallback positions, even when it consumes the entire input.
          const floor=j+pc.min, stop=Math.min(end,j+pc.max)
          while (j<stop&&pc.run(s[j])) {
            if (++steps>400000) limit()
            if (!(steps%8)) yield
            j++
          }
          if (j>=floor) {
            if (j>floor) pending.push({pc:pc.next,j:j-1,floor,caps,repeat})
            pc=pc.next; continue
          }
        } else if (pc.fork) {
          pending.push({pc:pc.fork,j,caps,repeat})
          pc=pc.next; continue
        } else if (pc.save) {
          caps=caps.slice(); caps[pc.save]=j
          pc=pc.next; continue
        } else {
          let n=0, empty=false
          if (pc.again) {
            pc=pc.again; n=repeat.n; empty=j===repeat.start; repeat=repeat.outer
          }
          if (n>=pc.max||empty&&n>=pc.min) { pc=pc.next; continue }
          const more={n:n+1,start:j,outer:repeat}
          if (n>=pc.min) {
            if (pc.lazy) {
              pending.push({pc:pc.body,j,caps,repeat:more})
              pc=pc.next; continue
            }
            pending.push({pc:pc.next,j,caps,repeat})
          }
          pc=pc.body; repeat=more; continue
        }
        if (!pending.length) break
        const choice=pending.at(-1)
        ;({pc,j,caps,repeat}=choice)
        if (j>choice.floor) choice.j--
        else pending.pop()
      }
      if (method==='match'||method==='fullmatch') break
      skipEmpty=false
    }
    return null
  }
}

export function installRe(m,py) {
  const {Namespace,Callable,Tuple,Cursor,intArg,fail,valueError,typeError}=py
  const fields=new Map(Object.entries(flags)), compiled=new WeakMap()
  const string=x=>{
    if (typeof x!=='string') typeError('expected a string')
    return x
  }
  function bind(target,name,params,required,fn) {
    target.set(name,new Callable(name,(args,kw)=>{
      if (args.length>params.length) typeError('too many arguments to '+name)
      const values=args.slice()
      for (const [key,v] of kw) {
        const k=params.indexOf(key)
        if (k<0||k<args.length) typeError('invalid or duplicate argument to '+name)
        values[k]=v
      }
      for (let k=0;k<required;k++) if (values[k]===undefined) typeError('missing argument '+params[k])
      return fn(...values)
    }))
  }
  function compile(pattern,mode=0) {
    mode=intArg(mode)
    if (compiled.has(pattern)) {
      if (mode) valueError('cannot process flags with a compiled pattern')
      return pattern
    }
    string(pattern)
    m.charge(Math.min(1024,pattern.length))
    const spec=parse(pattern,mode,py)
    m.size(spec.names.size)
    const obj=new Namespace('re.Pattern',new Map(Object.entries({
      pattern,flags:spec.mode,groups:spec.groups,groupindex:new Map(spec.names)
    })))
    obj.held=32+pattern.length*24
    m.allocate(obj.held)
    compiled.set(obj,spec)
    methods(obj.fields,obj)
    for (const field of obj.fields.values()) if (field instanceof Callable) field.roots=[obj]
    return obj
  }
  function template(text,spec) {
    const parts=[]
    let i=0, start=0
    m.charge(Math.ceil(text.length/4))
    while ((i=text.indexOf('\\',i))>=0) {
      if (i>start) parts.push(text.slice(start,i))
      const c=text[++i]; i++
      if (!c) valueError('trailing backslash in replacement')
      if (c==='g'||digit(c)) {
        let id=c
        if (c==='g') {
          const end=text.indexOf('>',i)
          if (text[i]!=='<'||end<0) valueError('invalid group reference')
          id=text.slice(i+1,end); i=end+1
        } else {
          if (c==='0') gap(fail,'octal replacement escapes')
          if (digit(text[i])) id+=text[i++]
        }
        const n=/^\d+$/.test(id)?Number(id):spec.names.get(id)
        if (n===undefined||n>spec.groups) valueError('invalid group reference')
        parts.push(n)
      } else if (escapes.has(c)) parts.push(escapes.get(c))
      else if (/[A-Za-z]/.test(c)) valueError('bad escape in replacement')
      else parts.push('\\'+c)
      start=i
      if (parts.length>1024) gap(fail,'replacement templates with over 1024 parts')
    }
    parts.push(text.slice(start))
    return parts
  }
  function* run(method,obj,text,pos=0,end,limit=0,repl) {
    string(text)
    const spec=compiled.get(obj), {groups,names}=spec
    const parts=typeof repl==='string'?template(repl,spec):null
    limit=intArg(limit)
    // Use Python code point positions without copying the entire input for
    // every group. The common BMP-only case can index the string directly.
    let chars=text, offsets=null
    if (/[\ud800-\udbff]/.test(text)) {
      m.allocate(text.length*3)
      chars=[]; offsets=[0]
      for (const c of text) {
        chars.push(c); offsets.push(offsets.at(-1)+c.length)
        if (!(chars.length%64)) yield
      }
    }
    const slice=(a,b)=>offsets?text.slice(offsets[a],offsets[b]):text.slice(a,b)
    const clamp=x=>Math.max(0,Math.min(intArg(x),chars.length))
    pos=clamp(pos); end=end===undefined?chars.length:clamp(end)
    const next=scanner(spec,chars,pos,end,method,fail)
    const group=(caps,n,fallback=null)=>caps[2*n]===undefined?fallback:slice(caps[2*n],caps[2*n+1])
    const tuple=items=>{ m.bulk(items.length); return Tuple.from(items) }
    const numbers=Array.from({length:groups},(_,i)=>i+1)
    function match(caps) {
      m.allocate(320+caps.length)
      const data=new Map(Object.entries({string:text,re:obj,pos,endpos:end}))
      const index=id=>{
        const n=typeof id==='string'?names.get(id):intArg(id)
        if (n===undefined||n<0||n>groups) fail('IndexError','no such group')
        return n
      }
      const item=id=>group(caps,index(id))
      data.set('group',new Callable('group',(args,kw)=>{
        if (kw.size) typeError('group takes no keyword arguments')
        return args.length>1?tuple(args.map(item)):item(args.length?args[0]:0)
      }))
      bind(data,'groups',['default'],0,d=>tuple(numbers.map(n=>group(caps,n,d))))
      bind(data,'groupdict',['default'],0,d=>new Map([...names].map(([k,n])=>[k,group(caps,n,d)])))
      for (const name of ['start','end','span']) bind(data,name,['group'],0,(id=0)=>{
        const k=index(id)*2, a=caps[k]??-1, b=caps[k+1]??-1
        return name==='start'?a:name==='end'?b:tuple([a,b])
      })
      const result=new Namespace('re.Match',data)
      for (const f of data.values()) if (f instanceof Callable) f.roots=[result]
      result.held=caps.length+(offsets?text.length*3:0)
      result.sub=item
      return result
    }
    if (method==='finditer') {
      const cursor=new Cursor(m,function*(){
        const caps=yield* next()
        return caps?{done:false,value:match(caps)}:{done:true}
      })
      cursor.roots=[obj,text]
      cursor.held=offsets?text.length*3:0
      m.allocate(96)
      return cursor
    }
    if (['match','search','fullmatch'].includes(method)) {
      const caps=yield* next()
      return caps?match(caps):null
    }
    const out=[]
    let count=0, from=0, result=''
    const append=s=>{ m.size(result.length+s.length,true); result+=s }
    while (!limit||count<limit) {
      const caps=yield* next()
      if (!caps) break
      yield
      count++
      if (method==='findall') {
        m.push(out,groups>1?tuple(numbers.map(n=>group(caps,n,''))):group(caps,groups,''))
      } else if (method==='split') {
        m.push(out,slice(from,caps[0]))
        for (const n of numbers) m.push(out,group(caps,n))
      } else {
        append(slice(from,caps[0]))
        if (parts) {
          if (parts.length>8) m.charge(parts.length)
          for (const part of parts) append(typeof part==='number'?group(caps,part,''):part)
        } else append(string(m.call(repl,[match(caps)])))
      }
      from=caps[1]
    }
    if (method==='findall') return out
    if (method==='split') { m.push(out,slice(from,end)); return out }
    append(slice(from,end))
    return method==='subn'?tuple([result,count]):result
  }
  function methods(target,obj) {
    for (const name of ['match','search','fullmatch','findall','finditer','split','sub','subn']) {
      const sub=name==='sub'||name==='subn', limited=sub||name==='split'
      const params=obj?[]:['pattern']
      if (sub) params.push('repl')
      params.push('string')
      const required=params.length
      if (limited) params.push(sub?'count':'maxsplit')
      if (!obj) params.push('flags')
      else if (!limited) params.push('pos','endpos')
      bind(target,name,params,required,(...args)=>{
        const mode=args[params.length-1]
        const pattern=obj||compile(args.shift(),mode)
        const repl=sub?args.shift():undefined
        const [text,a,b]=args
        return limited?run(name,pattern,text,0,undefined,a,repl):run(name,pattern,text,obj?a:0,obj?b:undefined)
      })
    }
  }
  methods(fields)
  bind(fields,'compile',['pattern','flags'],1,compile)
  bind(fields,'escape',['pattern'],1,text=>{
    string(text)
    m.charge(Math.ceil(text.length/4))
    return m.str(text.replace(/[()[\]{}?*+\-|^$\\.&~# \t\n\r\v\f]/g,'\\$&'))
  })
  fields.set('error',m.builtin.get('ValueError'))
  m.modules.set('re',new Namespace('re',fields))
}
