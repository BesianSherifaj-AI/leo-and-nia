// A small Python interpreter. Source text becomes data, never host code.
class Fault extends Error {
  constructor(kind, message, line) {
    super(message)
    this.kind = kind
    this.line = line
  }
  toString() { return this.kind + (this.message ? ': ' + this.message : '') }
}
function fail(kind, message, line) { throw new Fault(kind, message, line) }
function syntax(line, msg = 'invalid syntax') { fail('SyntaxError', msg, line) }

function lex(source, start = 1) {
  const s = source.replace(/\r\n?/g, '\n'), tokens = [], indents = [0], brackets = []
  let i = 0, line = start, bol = true, content = false
  const emit = (v, kind = 'op', n = line) => tokens.push({v, kind, line:n})
  const number = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)/y
  const word = /[\p{L}_][\p{L}\p{N}_]*/uy
  while (i < s.length) {
    if (bol) {
      let indent = 0
      while (s[i] === ' ' || s[i] === '\t') indent += s[i++] === ' ' ? 1 : 8 - indent % 8
      if (i === s.length) break
      if (!brackets.length && s[i] !== '\n' && s[i] !== '#') {
        if (indent > indents.at(-1)) { indents.push(indent); emit('INDENT','layout') }
        while (indent < indents.at(-1)) { indents.pop(); emit('DEDENT','layout') }
        if (indent !== indents.at(-1)) fail('IndentationError','unindent does not match any outer indentation level',line)
      }
      bol = false
    }
    let c = s[i]
    if (c === ' ' || c === '\t') { i++; continue }
    if (c === '#') { while (i < s.length && s[i] !== '\n') i++; continue }
    if (c === '\n') {
      if (!brackets.length && content) { emit('\n','layout'); content = false }
      line++; i++; bol = true; continue
    }
    if (c === '\\' && s[i+1] === '\n') { i += 2; line++; continue }
    content = true
    const prefix = /^[fr]{1,2}(?=['"])/i.exec(s.slice(i,i+3))?.[0].toLowerCase() || ''
    if (prefix || c === "'" || c === '"') {
      i += prefix.length
      const q = s[i], delim = s.startsWith(q.repeat(3),i) ? q.repeat(3) : q
      const n = line
      i += delim.length
      let value = ''
      while (i < s.length && !s.startsWith(delim,i)) {
        c = s[i++]
        if (c === '\n') { if (delim.length === 1) syntax(n,'unterminated string literal'); line++ }
        if (c !== '\\') { value += c; continue }
        c = s[i++]
        if (c === '\n') line++
        if (prefix.includes('r')) value += '\\' + c
        else if (c === 'x' || c === 'u' || c === 'U') {
          const len = {x:2,u:4,U:8}[c], h = s.slice(i,i+len)
          if (h.length !== len || /[^a-f\d]/i.test(h) || parseInt(h,16)>0x10ffff) syntax(n,'invalid escape sequence')
          value += String.fromCodePoint(parseInt(h,16)); i += len
        } else if (c !== '\n') value += ({n:'\n',t:'\t',r:'\r',b:'\b',f:'\f',v:'\v','0':'\0','\\':'\\',"'":"'",'"':'"'})[c] ?? '\\' + c
      }
      if (i >= s.length) syntax(n,'unterminated string literal')
      i += delim.length
      emit('STRING',prefix.includes('f')?'format':'string',n)
      tokens.at(-1).value = value
      continue
    }
    word.lastIndex = number.lastIndex = i
    const id = word.exec(s), num = id ? null : number.exec(s)
    if (id || num) {
      const value = (id || num)[0]
      emit(value,id?'id':'number'); i += value.length; continue
    }
    const op = /^(?:\*\*=|\/\/=|<<=|>>=|==|!=|<=|>=|[-+*/%&|^]=|\/\/|\*\*|<<|>>|->|[-+*/%&|^~=<>()\[\]{}:;,.])/.exec(s.slice(i,i+3))?.[0]
    if (!op) syntax(line,"invalid character '" + c + "'")
    if ('([{'.includes(op)) brackets.push({op,line})
    if (')]}'.includes(op) && brackets.pop()?.op !== '([{'[')]}'.indexOf(op)]) syntax(line,"unmatched '" + op + "'")
    emit(op); i += op.length
  }
  if (brackets.length) syntax(brackets.at(-1).line,"'" + brackets.at(-1).op + "' was never closed")
  if (content) emit('\n','layout')
  while (indents.length > 1) { indents.pop(); emit('DEDENT','layout') }
  emit('EOF','layout')
  return tokens
}

const prec = new Map(['or','and','== != < > <= >= in is not','|','^','&','<< >>','+ -','* / // %','**']
  .flatMap((g,i)=>g.split(' ').map(op=>[op,i+1])))
const reserved = new Set('if else elif for while break continue pass def class try except finally return raise assert global nonlocal import from as lambda in is not and or True False None del yield with async await'.split(' '))
const aug = new Set('+= -= *= /= //= %= **= <<= >>= &= |= ^='.split(' '))
const node = (k,line,props={})=>({k,line,...props})
class Parser {
  constructor(s,line) { this.tokens = lex(s,line); this.i = this.loops = this.functions = 0 }
  get t() { return this.tokens[this.i] }
  get v() { return this.t.v }
  at(v) { return this.v === v && (this.t.kind !== 'id' || reserved.has(v)) }
  eat(v) { if (this.at(v)) { this.i++; return true } return false }
  need(v) { if (!this.eat(v)) syntax(this.t.line,"expected '" + v + "'") }
  id() {
    if (this.t.kind !== 'id' || reserved.has(this.v)) syntax(this.t.line)
    return this.tokens[this.i++].v
  }
  end() { return this.at('\n') || this.at(';') || this.at('EOF') }
  block() {
    const body = []
    while (!this.at('EOF') && !this.at('DEDENT')) {
      if (this.at('INDENT')) fail('IndentationError','unexpected indent',this.t.line)
      if (['if','for','while','def','class','try'].includes(this.v)) body.push(this.compound())
      else body.push(...this.simpleLine())
    }
    return body
  }
  simpleLine() {
    const body = [this.simple()]
    while (this.eat(';') && !this.at('\n')) body.push(this.simple())
    this.need('\n')
    return body
  }
  suite(loop=false) {
    this.need(':')
    if (loop) this.loops++
    let body
    if (this.eat('\n')) {
      if (!this.eat('INDENT')) fail('IndentationError','expected an indented block',this.t.line)
      body = this.block()
      this.need('DEDENT')
    } else body = this.simpleLine()
    if (loop) this.loops--
    return body
  }
  params(stop) {
    const params = []
    let star = false, defaults = false
    while (!this.at(stop)) {
      const keywords = this.eat('**')
      const rest = !keywords && this.eat('*')
      if (rest && star) syntax(this.t.line)
      if (rest && this.eat(',')) {
        if (this.at(stop)||this.at('**')) syntax(this.t.line,'named arguments must follow bare *')
        star=true
        continue
      }
      const name = this.id()
      if (params.some(p=>p.name===name)) syntax(this.t.line,'duplicate argument ' + name)
      // Type hints document resident code. They never import or execute anything.
      if (stop===')' && this.eat(':')) this.expr()
      const value = this.eat('=') ? this.expr() : null
      if ((rest||keywords) && value || defaults && !value && !rest && !star && !keywords) syntax(this.t.line,'non-default argument follows default argument')
      params.push({name,rest,keywords,value,keyword:star})
      if (keywords) { this.eat(','); break }
      star ||= rest; defaults ||= !!value
      if (!this.eat(',')) break
    }
    return params
  }
  compound() {
    const {v:k,line} = this.tokens[this.i++], a = node(k,line)
    if (k==='def' || k==='class') {
      a.name = this.id()
      if (k==='def') { this.need('('); a.params = this.params(')'); this.need(')'); if (this.eat('->')) this.expr() }
      else if (this.eat('(')) { if (!this.at(')')) a.base = this.expr(); this.need(')') }
      const loops = this.loops, functions = this.functions
      this.loops = 0; this.functions = k==='def' ? functions+1 : 0
      a.body = this.suite()
      this.loops = loops; this.functions = functions
      return a
    }
    if (k==='try') {
      a.body = this.suite(); a.handlers = []
      while (this.eat('except')) {
        const type = this.at(':') ? null : this.expr()
        const name = this.eat('as') ? this.id() : null
        a.handlers.push({type,name,body:this.suite()})
      }
      if (a.handlers.length && this.eat('else')) a.other = this.suite()
      if (this.eat('finally')) a.final = this.suite()
      if (!a.final && !a.handlers.length) syntax(line,"expected 'except' or 'finally' block")
      return a
    }
    if (k==='if') {
      a.branches = []
      do { a.branches.push([this.expr(),this.suite()]) } while (this.eat('elif'))
    } else {
      if (k==='for') { a.target = this.targets(); this.need('in'); a.value = this.sequence() }
      else a.test = this.expr()
      a.body = this.suite(true)
    }
    if (this.eat('else')) a.other = this.suite()
    return a
  }
  simple() {
    const {v:k,line} = this.t, a = node(k,line)
    if (['pass','break','continue','return','raise','assert','nonlocal','global','import','from','del'].includes(k)) {
      this.i++
      if (['break','continue'].includes(k) && !this.loops) syntax(line,"'" + k + "' outside loop")
      if (k==='return' && !this.functions) syntax(line,"'return' outside function")
      if (k==='nonlocal' && !this.functions) syntax(line,'nonlocal declaration not allowed at module level')
      if (k==='return' || k==='raise') a.value = this.end() ? null : this.sequence()
      if (k==='assert') { a.test = this.expr(); if (this.eat(',')) a.value = this.expr() }
      if (k==='del') a.target = this.sequence()
      if (['global','nonlocal','import','from'].includes(k)) {
        if (k==='from') { a.module = this.id(); this.need('import') }
        a.names = []
        do {
          const name = this.id(), alias = (k==='from'||k==='import') && this.eat('as') ? this.id() : name
          a.names.push([name,alias])
        } while (this.eat(','))
      }
      return a
    }
    let value = this.sequence()
    if (this.eat(':')) {
      this.validate(value,true)
      this.expr()
      if (this.end()) return node('pass',line)
      this.need('=')
      return node('assign',line,{targets:[value],value:this.sequence()})
    }
    if (aug.has(this.v)) {
      const op = this.tokens[this.i++].v.slice(0,-1)
      this.validate(value,true)
      return node('aug',line,{target:value,op,value:this.sequence()})
    }
    const targets = []
    while (this.eat('=')) { this.validate(value); targets.push(value); value = this.sequence() }
    return node('assign',line,{targets,value})
  }
  validate(t,single=false) {
    if (['id','attr','sub'].includes(t.k)) return
    if (!single && (t.k==='tuple'||t.k==='list')) {
      if (t.items.filter(x=>x.k==='star').length>1) syntax(t.line,'multiple starred expressions in assignment')
      for (const x of t.items) this.validate(x.k==='star'?x.value:x)
    } else syntax(t.line,'cannot assign to expression')
  }
  item(p=0) { return this.eat('*') ? node('star',this.t.line,{value:this.expr(p)}) : this.expr(p) }
  targets() {
    const line = this.t.line, items = [this.item(4)]
    let tuple = false
    while (this.eat(',')) { tuple = true; if (this.at('in')) break; items.push(this.item(4)) }
    const t = tuple ? node('tuple',line,{items}) : items[0]
    this.validate(t); return t
  }
  sequence() {
    const line = this.t.line, items = [this.item()]
    if (!this.eat(',')) return items[0]
    while (!this.end() && !['=',')',']',':'].includes(this.v)) {
      items.push(this.item()); if (!this.eat(',')) break
    }
    return node('tuple',line,{items})
  }
  expr(p=0) {
    const {line,v} = this.t
    let a
    if (this.eat('lambda')) {
      const params = this.params(':'); this.need(':')
      a = node('lambda',line,{params,value:this.expr()})
    } else if (['-','+','~','not'].includes(v)) {
      this.i++; a = node('unary',line,{op:v,value:this.expr(v==='not'?3:10)})
    } else a = this.atom()
    while (prec.has(this.v) && prec.get(this.v)>=p) {
      let op = this.v
      const q = prec.get(op)
      this.i++
      if (op==='not') { this.need('in'); op='not in' }
      if (op==='is' && this.eat('not')) op='is not'
      const b = this.expr(q+(op==='**'?0:1))
      if (q===3) {
        if (a.k!=='compare' || a.group) a = node('compare',line,{a,ops:[]})
        a.ops.push([op,b])
      } else a = node('binary',line,{a,op,b})
    }
    if (!p && this.eat('if')) {
      const test = this.expr(1); this.need('else')
      a = node('conditional',line,{a,test,b:this.expr()})
    }
    return a
  }
  atom() {
    const {line,v,kind} = this.t
    let a
    if (kind==='number') {
      this.i++
      const raw = v.replaceAll('_','')
      if (Number.isNaN(+raw)) syntax(line,'invalid numeric literal')
      a = node('number',line,{value:+raw,float:!/^0[xbo]/i.test(raw) && /[.eE]/.test(raw)})
    } else if (kind==='string' || kind==='format') {
      const parts = []
      while (this.t.kind==='string'||this.t.kind==='format') {
        const t = this.tokens[this.i++]
        if (t.kind==='string') parts.push(t.value)
        else parts.push(...formatParts(t.value,t.line))
      }
      a = node('string',line,{parts})
    } else if (['True','False','None'].includes(v)) {
      this.i++; a = node('const',line,{value:v==='None'?null:v==='True'})
    } else if (['(','[','{'].includes(v)) {
      this.i++
      const end = {'(':')','[':']','{':'}'}[v]
      let k = v==='('? 'tuple':v==='['?'list':'dict'
      const items = []
      if (!this.at(end)) {
        const spread=v==='{' && this.eat('**')
        const first = spread ? this.expr() : this.item()
        if (v==='{' && !spread && !this.at(':')) k='set'
        items.push(spread?[null,first]:k==='dict' ? (this.need(':'),[first,this.expr()]) : first)
        if (!spread && this.at('for')) a = this.comp(k,items[0],line)
        else if (v==='(' && this.at(')')) { a = first; a.group = true }
        else while (this.eat(',') && !this.at(end)) {
          if (k==='dict'&&this.eat('**')) { items.push([null,this.expr()]); continue }
          const x = this.item()
          if (k==='dict') { this.need(':'); items.push([x,this.expr()]) }
          else items.push(x)
        }
      }
      this.need(end)
      a ||= node(k,line,{items})
    } else a = node('id',line,{name:this.id()})
    for (;;) {
      if (this.eat('.')) a = node('attr',line,{a,name:this.id()})
      else if (this.eat('[')) {
        let index = this.at(':') ? null : this.expr()
        if (this.eat(':')) {
          const stop = this.at(']') || this.at(':') ? null : this.expr()
          const step = this.eat(':') && !this.at(']') ? this.expr() : null
          index = node('slice',line,{start:index,stop,step})
        } else if (this.eat(',')) {
          const items = [index]
          while (!this.at(']')) { items.push(this.expr()); if (!this.eat(',')) break }
          index = node('tuple',line,{items})
        }
        this.need(']'); a = node('sub',line,{a,index})
      } else if (this.eat('(')) {
        const args = []
        while (!this.at(')')) {
          let key = null
          if (this.t.kind==='id' && this.tokens[this.i+1].v==='=') { key=this.id(); this.i++ }
          const spread = this.eat('**') ? 2 : this.eat('*') ? 1 : 0
          let value = this.expr()
          if (this.at('for')) value = this.comp('generator',value,line)
          args.push({key,spread,value})
          if (!this.eat(',')) break
        }
        this.need(')'); a = node('call',line,{a,args})
      } else break
    }
    return a
  }
  comp(kind,item,line) {
    const clauses = []
    while (this.eat('for')) {
      const target = this.targets(); this.need('in')
      const value = this.expr(1), tests = []
      while (this.eat('if')) tests.push(this.expr(1))
      clauses.push({target,value,tests})
    }
    return node('comp',line,{kind,item,clauses})
  }
}
function formatParts(s,line,depth=0) {
  if (depth>2) syntax(line,'f-string: format spec nested too deeply')
  const parts = []
  let buf = ''
  for (let i=0;i<s.length;) {
    const c = s[i++]
    if ((c==='{'||c==='}') && s[i]===c) { buf+=c; i++; continue }
    if (c==='}') syntax(line,"f-string: single '}' is not allowed")
    if (c!=='{') { buf+=c; continue }
    parts.push(buf); buf=''
    let start=i, level=0, quote='', spec='', conv=''
    for (;i<s.length;i++) {
      const ch = s[i]
      if (quote) { if (ch==='\\') i++; else if (quote===ch) quote='' }
      else if (ch==="'"||ch==='"') quote=ch
      else if ('([{'.includes(ch)) level++
      else if (!level && (ch==='}' || ch===':' || ch==='!' && s[i+1]!=='=')) break
      else if (')]}'.includes(ch)) level--
    }
    let source=s.slice(start,i)
    const debug=/(?<![!=<>])=\s*$/.test(source)
    if (debug) { parts.push(source); source=source.replace(/=\s*$/,'') }
    const p = new Parser(source.trim(),line), value = p.sequence()
    p.need('\n'); p.need('EOF')
    if (s[i]==='!') {
      conv=s[i+1]; i+=2
      if (!['r','s','a'].includes(conv)) syntax(line,'f-string: expected !s, !r or !a')
    } else if (debug&&s[i]!==':') conv='r'
    if (s[i]===':') {
      start=++i
      for (level=0;i<s.length;i++) {
        if (s[i]==='{') level++
        if (s[i]==='}'&&level--===0) break
      }
      spec=s.slice(start,i)
      if (spec.includes('{')) spec=node('string',line,{parts:formatParts(spec,line,depth+1)})
    }
    if (s[i++]!=='}') syntax(line,"f-string: expecting '}'")
    parts.push({value,spec,conv})
  }
  parts.push(buf)
  return parts
}
export function compile(source) {
  try {
    const p = new Parser(source), program = p.block()
    p.need('EOF')
    return {ok:true,program}
  } catch (e) {
    return {ok:false,line:e.line||1,message:e instanceof Fault?String(e):'SyntaxError: expression too deeply nested'}
  }
}


class Float {
  constructor(n) { this.n = n }
  valueOf() { return this.n }
}
class Tuple extends Array {}
class Slice { constructor(start,stop,step) { Object.assign(this,{start,stop,step}) } }
class Span {
  constructor(start,stop,step) {
    if (!step) fail('ValueError','range() arg 3 must not be zero')
    Object.assign(this,{start,stop,step,length:integer(Math.max(0,Math.ceil((stop-start)/step)))})
  }
  *[Symbol.iterator]() { for (let i=0;i<this.length;i++) yield this.start+i*this.step }
}
class Callable { constructor(name,fn,kind='function') { Object.assign(this,{name,fn,kind}) } }
class Namespace { constructor(name,fields=new Map()) { Object.assign(this,{name,fields}) } }
class Klass extends Namespace {
  constructor(name,fields,base) { super(name,fields); this.base = base }
  lookup(name) { for(let c=this;c;c=c.base) if(c.fields.has(name)) return c.fields.get(name) }
}
class SuperRef { constructor(base,obj) { this.base=base; this.obj=obj } }
class Instance { constructor(cls) { this.cls=cls; this.fields=new Map() } }
class Jump { constructor(k,value) { this.k=k; this.value=value } }
const isStr = x=>typeof x==='string', isNum = x=>typeof x==='number'||typeof x==='boolean'||x instanceof Float
const seq = x=>Array.isArray(x)||isStr(x)
const kind = x=>x===null?'NoneType':typeof x==='boolean'?'bool':typeof x==='number'?'int':isStr(x)?'str':
  x instanceof Float?'float':x instanceof Tuple?'tuple':Array.isArray(x)?'list':x instanceof Map?'dict':x instanceof Set?'set':
  x instanceof Span?'range':x instanceof Slice?'slice':x instanceof Instance?x.cls.name:x instanceof Klass?'type':x instanceof Callable?x.kind:x instanceof Fault?x.kind:'module'
function typeError(msg) { fail('TypeError',msg) }
function valueError(msg) { fail('ValueError',msg) }
function integer(n) {
  if (!Number.isSafeInteger(n)) fail('OverflowError','integer exceeds the safe integer range')
  return n || 0
}
function intArg(x) {
  if (typeof x!=='number' && typeof x!=='boolean') typeError("'" + kind(x) + "' object cannot be interpreted as an integer")
  return integer(+x)
}
function num(x) {
  if (!isNum(x)) typeError('must be real number, not ' + kind(x))
  return +x
}
function truth(x) {
  if (x instanceof Map || x instanceof Set) return !!x.size
  if (seq(x)||x instanceof Span) return !!x.length
  return x instanceof Float ? x.n!==0 : !!x
}
function iter(x) {
  if (x instanceof Map) return x.keys()
  if (seq(x)||x instanceof Set||x instanceof Span) return x
  typeError("'" + kind(x) + "' object is not iterable")
}
function length(x) {
  if (x instanceof Set || x instanceof Map) return x.size
  if (isStr(x)) return /[\uD800-\uDBFF]/.test(x) ? [...x].length : x.length
  if (Array.isArray(x)||x instanceof Span) return x.length
  typeError("object of type '" + kind(x) + "' has no len()")
}
// Preserve the first key's Python type while looking up equivalent numbers
// (True, 1 and 1.0) and tuples by value. Ordinary string/int keys stay cheap.
const indexes=new WeakMap(), objectIds=new WeakMap(), tupleKeys=new WeakMap()
let nextId=0
function signature(k) {
  if (isNum(k)) return +k
  if (k instanceof Tuple) {
    if (tupleKeys.has(k)) return tupleKeys.get(k)
    let out='('
    for (const v of k) {
      const part=signature(v)
      out+=typeof part==='number'?'n'+part+';':part.length+':'+part
      if (out.length>1000000) fail('MemoryError','tuple key too large')
    }
    tupleKeys.set(k,out)
    return out
  }
  if (Array.isArray(k)||k instanceof Map||k instanceof Set) typeError("unhashable type: '"+kind(k)+"'")
  if (isStr(k)) return 's'+k
  if (k===null) return 'None'
  if (!objectIds.has(k)) objectIds.set(k,++nextId)
  return 'o'+objectIds.get(k)
}
function keyOf(x,k,insert=false) {
  if (isStr(k)||k===null||x.has(k)) return k
  const sig=signature(k)
  if (isNum(k)&&x.has(+k)) return +k
  if (!(k instanceof Tuple)&&!isNum(k)) return k
  let index=indexes.get(x)
  if (!index && (k instanceof Tuple||typeof k!=='number')) {
    index=new Map()
    for (const v of x.keys()) if (v instanceof Tuple||isNum(v)) index.set(signature(v),v)
    indexes.set(x,index)
  }
  if (index) {
    const old=index.get(sig)
    if (old!==undefined&&x.has(old)) return old
    if (insert && (k instanceof Tuple||typeof k!=='number')) index.set(sig,k)
  }
  return k
}
function equal(a,b,seen) {
  if (a===b) return true
  if (isNum(a)&&isNum(b)) return +a===+b
  if (kind(a)!==kind(b)) return false
  if (Array.isArray(a)||a instanceof Map) {
    seen ||= new WeakMap()
    if (seen.get(a)?.has(b)) return true
    if (!seen.has(a)) seen.set(a,new WeakSet())
    seen.get(a).add(b)
  }
  if (Array.isArray(a)) return a.length===b.length && a.every((v,i)=>equal(v,b[i],seen))
  if (a instanceof Map || a instanceof Set) {
    if (a.size!==b.size) return false
    for (const k of a.keys()) {
      const key=keyOf(b,k)
      if (!b.has(key)||a instanceof Map&&!equal(a.get(k),b.get(key),seen)) return false
    }
    return true
  }
  return false
}
function contains(x,v) {
  if (isStr(x)) { if (!isStr(v)) typeError("'in <string>' requires string as left operand"); return x.includes(v) }
  if (x instanceof Map || x instanceof Set) return x.has(keyOf(x,v))
  if (x instanceof Span) return isNum(v) && (+v-x.start)%x.step===0 && (+v-x.start)/x.step>=0 && (+v-x.start)/x.step<x.length
  if (Array.isArray(x)) return x.some(k=>equal(v,k))
  typeError("argument of type '"+kind(x)+"' is not iterable")
}
function compare(a,op,b) {
  if (op==='is'||op==='is not') return (a===b)===(op==='is')
  if (op==='in'||op==='not in') return contains(b,a)===(op==='in')
  if (op==='=='||op==='!=') return equal(a,b)===(op==='==')
  if (a instanceof Set && b instanceof Set) {
    if (op[0]==='>') return compare(b,op.replace('>','<'),a)
    return (op==='<'?a.size<b.size:a.size<=b.size) && [...a].every(x=>contains(b,x))
  }
  if (Array.isArray(a)&&Array.isArray(b)&&kind(a)===kind(b)) {
    for (let i=0;i<Math.min(a.length,b.length);i++) if (!equal(a[i],b[i])) return compare(a[i],op,b[i])
    a=a.length; b=b.length
  } else if (isNum(a)&&isNum(b)) { a=+a; b=+b }
  else if (!isStr(a)||!isStr(b)) typeError("'"+op+"' not supported between instances of '"+kind(a)+"' and '"+kind(b)+"'")
  return op==='<'?a<b:op==='>'?a>b:op==='<='?a<=b:a>=b
}
// Round the exact IEEE-754 value to a decimal place with ties to even.
function roundedDigits(n,places) {
  const bits=new DataView(new ArrayBuffer(8))
  bits.setFloat64(0,Math.abs(n))
  const exponent=(bits.getUint16(0)>>4)&2047
  const mantissa=(bits.getBigUint64(0)&((1n<<52n)-1n))+(exponent?1n<<52n:0n)
  const shift=(exponent||1)-1075
  const a=(mantissa<<BigInt(Math.max(0,shift)))*10n**BigInt(Math.max(0,places))
  const b=(1n<<BigInt(Math.max(0,-shift)))*10n**BigInt(Math.max(0,-places))
  const q=a/b, rem=2n*(a%b)
  return q+BigInt(rem>b||rem===b&&q%2n===1n)
}
function fixed(n,places) {
  if (!Number.isFinite(n)) return floatText(n)
  const s=String(roundedDigits(n,places)).padStart(places+1,'0')
  return places?s.slice(0,-places)+'.'+s.slice(-places):s
}
function floatText(n) {
  if (!Number.isFinite(n)) return Number.isNaN(n)?'nan':n<0?'-inf':'inf'
  const a=Math.abs(n)
  if (a>=1e16 || a>0 && a<1e-4) return n.toExponential().replace(/e([+-])(\d)$/,'e$10$2')
  return String(n)+(Number.isInteger(n)?'.0':'')
}
function quoted(s) {
  const q=s.includes("'")&&!s.includes('"')?'"':"'"
  return q+s.replace(/[\x00-\x1f\\'"\x7f]/g,c=>c===q||c==='\\'?'\\'+c:c==='\n'?'\\n':c==='\t'?'\\t':c==='\r'?'\\r':
    c==="'"||c==='"'?c:'\\x'+c.charCodeAt(0).toString(16).padStart(2,'0'))+q
}
function sliceInfo(s,n) {
  const d=s.step===null?1:intArg(s.step)
  if (!d) valueError('slice step cannot be zero')
  const adjust=(x,def)=>{
    if (x===null) return def
    x=intArg(x)
    return Math.max(d>0?0:-1,Math.min(d>0?n:n-1,x<0?n+x:x))
  }
  const start=adjust(s.start,d>0?0:n-1), stop=adjust(s.stop,d>0?n:-1)
  return new Span(start,stop,d)
}
function indexOf(x,i) {
  const n=length(x)
  const original=intArg(i)
  i=original<0?original+n:original
  if (i<0||i>=n) fail('IndexError',kind(x)+' index out of range (index '+original+', length '+n+')')
  return i
}
class Env {
  constructor(parent=null,cls=false) {
    this.parent=parent; this.cls=cls; this.vars=new Map(); this.links=new Map(); this.locals=new Set()
  }
  get(name) {
    const env=this.links.get(name)
    if (env) return env.get(name)
    if (this.vars.has(name)) return this.vars.get(name)
    if (this.locals.has(name)) fail('UnboundLocalError',"'"+name+"' is read before assignment. Initialize it here or declare global "+name+" to change the outer value.")
    if (this.parent) return this.parent.get(name)
    fail('NameError',"name '"+name+"' is not defined")
  }
  set(name,v) { (this.links.get(name)||this).vars.set(name,v) }
  prepare(body,global) {
    const target=t=>{
      if (t.k==='id') this.locals.add(t.name)
      if (t.k==='star') target(t.value)
      if (t.items) t.items.forEach(target)
    }
    for (const a of body||[]) {
      if (a.k==='def'||a.k==='class') { this.locals.add(a.name); continue }
      if (a.k==='global'||a.k==='nonlocal') for (const [name] of a.names) {
        let e=global
        if (a.k==='nonlocal') {
          e=this.parent
          while (e && e!==global && !e.locals.has(name) && !e.vars.has(name)) e=e.parent
          if (!e||e===global) syntax(a.line,"no binding for nonlocal '"+name+"' found")
        }
        this.links.set(name,e)
      }
      if (a.target) target(a.target)
      a.targets?.forEach(target)
      if (a.body) this.prepare(a.body,global)
      if (a.other) this.prepare(a.other,global)
      if (a.final) this.prepare(a.final,global)
      for (const [,b] of a.branches||[]) this.prepare(b,global)
      for (const h of a.handlers||[]) this.prepare(h.body,global)
    }
  }
}

class Machine {
  constructor({api={},print=()=>{},random=Math.random,now,limits={}}) {
    this.maxStr=limits.string??limits.strings??limits.maxString??limits.maxStringLength??100000
    this.maxItems=limits.collection??limits.collections??limits.items??limits.maxCollection??limits.maxCollectionSize??50000
    this.maxDepth=limits.recursion??limits.depth??limits.maxDepth??200
    this.depth=0; this.line=1; this.print=print; this.random=random
    this.builtin=new Env(); this.global=new Env(this.builtin)
    this.modules=new Map(); this.error=null; this.waitFor=null
    this.install()
    const wrap=(name,f)=>new Callable(name,(args,kw)=>{
      const result=f(args.map(v=>this.plain(v)),Object.fromEntries([...kw].map(([k,v])=>[k,this.plain(v)])),{line:this.line})
      if (result && typeof result==='object' && Object.hasOwn(result,'wait')) return this.pause(result.wait)
      return this.fromJS(result)
    })
    for (const [name,value] of Object.entries(api)) {
      if (typeof value==='function') this.builtin.set(name,wrap(name,value))
      else if (value && typeof value==='object') {
        const fields=new Map()
        for (const [n,f] of Object.entries(value)) if (typeof f==='function') fields.set(n,wrap(n,f))
        const module=new Namespace(name,fields)
        this.builtin.set(name,module)
        this.modules.set(name,module)
      }
    }
    // World clocks are supplied in seconds. A standalone run gets elapsed time only.
    if (!this.modules.has('time')) {
      const start=performance.now()
      const clock=now?new Callable('time',()=>new Float(num(now()))):
        this.builtin.vars.get('time')||new Callable('time',()=>new Float((performance.now()-start)/1000))
      this.modules.set('time',new Namespace('time',new Map([
        ['time',clock],['monotonic',clock],['perf_counter',clock],['sleep',this.builtin.get('sleep')]
      ])))
    }
  }
  // Do not call user methods or expand an entire graph to draw a watch panel.
  inspect(env=this.frame?.env) {
    const brief=(v,level=0)=>{
      if (isStr(v)) return quoted(v.slice(0,75)+(v.length>75?'…':''))
      const obj=v instanceof Instance, data=obj?v.fields:v
      if (data instanceof Map||data instanceof Set||Array.isArray(data)) {
        const n=length(data)
        if (level>0) return '<'+kind(v)+' '+n+'>'
        const pair=obj?'()':data instanceof Tuple?'()':Array.isArray(data)?'[]':'{}'
        const items=[]
        for (const item of data) {
          if (items.length===4) { items.push('…'); break }
          items.push(data instanceof Map?brief(item[0],1)+': '+brief(item[1],1):brief(item,1))
        }
        return (obj?v.cls.name:'')+pair[0]+items.join(', ')+(data instanceof Tuple&&n===1?',':'')+pair[1]
      }
      if (v instanceof Slice) return '<slice>'
      return this.text(v,true).slice(0,96)
    }
    const entries=new Map()
    for (const scope of env&&env!==this.global?[env,this.global]:[this.global]) {
      let scanned=0
      for (const [k,v] of scope.vars) {
        if (++scanned>64||entries.size>=12) break
        if (entries.has(k)||v instanceof Callable||v instanceof Namespace||k.length>64) continue
        const value=brief(v)
        entries.set(k,value.length>96?value.slice(0,95)+'…':value)
      }
    }
    return Object.fromEntries(entries)
  }
  size(n,string=false) {
    const limit=string?this.maxStr:this.maxItems
    if (n>limit) fail('MemoryError',(string?'string':'collection')+' exceeds limit of '+limit)
    return n
  }
  str(s) { this.size(s.length,true); return s }
  push(x,v) { this.size(x.length+1); x.push(v) }
  remove(x,k) {
    if (!x.delete(k)) return false
    if (indexes.has(x)) indexes.get(x).delete(signature(k))
    return true
  }
  put(x,k,v) {
    k=keyOf(x,k,true)
    if (!x.has(k)) this.size(x.size+1)
    if (x instanceof Set) x.add(k); else x.set(k,v)
  }
  array(x) { this.size(length(x)); return Array.from(iter(x)) }
  fromJS(x) {
    if (x==null) return null
    if (isStr(x)) return this.str(x)
    if (typeof x==='number') return Number.isInteger(x)?integer(x):new Float(x)
    if (typeof x==='boolean') return x
    if (Array.isArray(x)) { this.size(x.length); return Array.from(x,v=>this.fromJS(v)) }
    if (typeof x==='object') {
      const m=new Map()
      for (const [k,v] of Object.entries(x)) this.put(m,this.str(k),this.fromJS(v))
      return m
    }
    typeError('unsupported host value')
  }
  plain(x,budget={n:0,seen:new Map()}) {
    if (++budget.n>this.maxItems*3+1) fail('MemoryError','value too large to export')
    if (x instanceof Float) return +x
    if (x===null||isNum(x)||isStr(x)) return x
    if (budget.seen.has(x)) return budget.seen.get(x)
    if (x instanceof Map||x instanceof Instance) {
      const out={}
      budget.seen.set(x,out)
      for (const [k,v] of x.fields||x) Object.defineProperty(out,this.text(k),{
        value:this.plain(v,budget),writable:true,enumerable:true,configurable:true
      })
      return out
    }
    if (Array.isArray(x)||x instanceof Set||x instanceof Span) {
      this.size(length(x))
      const out=[]
      budget.seen.set(x,out)
      for (const v of x) out.push(this.plain(v,budget))
      return out
    }
    return this.text(x)
  }
  text(x,repr=false,seen=new Set()) {
    if (x===null) return 'None'
    if (typeof x==='boolean') return x?'True':'False'
    if (isStr(x)) return repr?this.str(quoted(x)):x
    if (x instanceof Float) return floatText(+x)
    if (typeof x==='number') return String(x)
    if (x instanceof Fault) return x.message
    if (x instanceof Span) return 'range('+x.start+', '+x.stop+(x.step===1?'':', '+x.step)+')'
    if (x instanceof Slice) return 'slice('+[x.start,x.stop,x.step].map(v=>this.text(v,true,seen)).join(', ')+')'
    if (x instanceof SuperRef) return '<super>'
    if (x instanceof Callable || x instanceof Klass) return x.kind==='type'||x instanceof Klass?"<class '"+x.name+"'>":'<function '+x.name+'>'
    if (x instanceof Instance) return '<'+x.cls.name+' object>'
    if (x instanceof Namespace) return "<module '"+x.name+"'>"
    const tuple=x instanceof Tuple, dict=x instanceof Map, set=x instanceof Set
    if (set&&!x.size) return 'set()'
    const [a,b]=tuple?'()':dict||set?'{}':'[]'
    if (seen.has(x)) return a+'...'+b
    seen.add(x)
    let s=a, first=true
    for (const v of x) {
      if (!first) s+=', '
      first=false
      if (dict) s+=this.text(v[0],true,seen)+': '+this.text(v[1],true,seen)
      else s+=this.text(v,true,seen)
      this.str(s)
    }
    seen.delete(x)
    return this.str(s+(tuple&&x.length===1?',':'')+b)
  }
  *display(x) {
    if (x instanceof Instance && x.cls.lookup('__str__')) {
      const s=yield* this.invoke(this.attr(x,'__str__'),[],new Map())
      if (!isStr(s)) typeError('__str__ returned non-string')
      return s
    }
    return this.text(x)
  }
  format(x,spec) {
    const m=/^(?:(.)?([<^>=]))?([+ -])?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([dfFeEgGxXbos%])?$/.exec(spec)
    if (!m) valueError("Invalid format specifier '"+spec+"'")
    let [,fill,align,sign,alternate,zero,width,comma,precision,fmt]=m
    width=this.size(+(width||0),true)
    if (+precision>100) valueError('precision too large')
    let s=this.text(x)
    if (isNum(x)) {
      const n=Math.abs(+x), p=precision===undefined?6:+precision
      if (fmt==='s') valueError("Unknown format code 's' for "+kind(x))
      if (!Number.isFinite(n)) s=Number.isNaN(n)?'nan':'inf'
      else if (fmt==='f'||fmt==='F'||fmt==='%') s=fixed(n*(fmt==='%'?100:1),p)+(fmt==='%'?'%':'')
      else if (fmt==='e'||fmt==='E') s=n.toExponential(p).replace(/e([+-])(\d)$/,'e$10$2')
      else if (fmt==='g'||fmt==='G'||!fmt&&precision!==undefined) {
        const digits=p||1, [mantissa,exp]=n.toExponential(digits-1).split('e')
        if (+exp<-4||+exp>=digits) s=(alternate?mantissa:String(+mantissa))+'e'+exp[0]+exp.slice(1).padStart(2,'0')
        else s=alternate?n.toPrecision(digits):String(+n.toPrecision(digits))
      }
      else if (fmt && 'dxXbo'.includes(fmt)) {
        intArg(x); s=n.toString(({d:10,x:16,X:16,b:2,o:8})[fmt]); if(fmt==='X') s=s.toUpperCase()
      } else s=s.replace(/^-/,'')
      if (fmt&&'FEG'.includes(fmt)) s=s.toUpperCase()
      const base=fmt&&'xXob'.includes(fmt)
      if (comma&&base) {
        if (comma===',') valueError('cannot group non-decimal digits with a comma')
        s=s.replace(/\B(?=(\w{4})+(?!\w))/g,'_')
      } else if (comma) s=s.replace(/^\d+/,w=>w.replace(/\B(?=(\d{3})+(?!\d))/g,comma))
      const prefix=(+x<0||Object.is(+x,-0)?'-':sign==='+'||sign===' '?sign:'')+(alternate&&base?'0'+fmt:'')
      if (zero&&!align||align==='=') s=s.padStart(width-prefix.length,fill||(zero?'0':' '))
      s=prefix+s
    } else {
      if (fmt&&fmt!=='s'||sign||alternate||comma||align==='=') valueError("invalid format for "+kind(x))
      if (precision!==undefined) s=Array.from(s).slice(0,+precision).join('')
    }
    fill ||= zero?'0':' '; align ||= isNum(x)?'>':'<'
    const gap=Math.max(0,width-length(s)), left=align==='>'?gap:align==='^'?Math.floor(gap/2):0
    return this.str(fill.repeat(left)+s+fill.repeat(gap-left))
  }
  op(a,op,b) {
    if (op==='+' && seq(a) && kind(a)===kind(b)) {
      this.size(a.length+b.length,isStr(a)); return a.concat(b)
    }
    if (op==='*' && (seq(a)||seq(b))) {
      if (!seq(a)) [a,b]=[b,a]
      const n=Math.max(0,intArg(b))
      this.size(a.length*n,isStr(a))
      if (isStr(a)) return a.length?a.repeat(n):''
      const result=a instanceof Tuple?new Tuple():[]
      if (a.length) for (let i=0;i<n;i++) for (const x of a) result.push(x)
      return result
    }
    if (a instanceof Set && b instanceof Set && ['|','&','-','^'].includes(op)) {
      const result=new Set()
      for (const x of a) if (op==='|'||contains(b,x)===(op==='&')) this.put(result,x)
      if (op==='|'||op==='^') for (const x of b) if (!contains(a,x)) this.put(result,x)
      return result
    }
    if (a instanceof Map && b instanceof Map && op==='|') {
      const result=new Map(a); for (const [k,v] of b) this.put(result,k,v); return result
    }
    if (!isNum(a)||!isNum(b)) typeError("unsupported operand type(s) for "+op+": '"+kind(a)+"' and '"+kind(b)+"'")
    const x=+a,y=+b
    if (['&','|','^','<<','>>'].includes(op)) {
      const l=BigInt(intArg(a)), r=BigInt(intArg(b))
      if ((op==='<<'||op==='>>') && y<0) valueError('negative shift count')
      if (op==='<<' && y>53 && x) fail('OverflowError','integer exceeds the safe integer range')
      const z=op==='&'?l&r:op==='|'?l|r:op==='^'?l^r:op==='<<'?l<<r:l>>r
      return typeof a==='boolean'&&typeof b==='boolean'&&op.length===1?!!z:integer(Number(z))
    }
    if (!y && ['/','//','%'].includes(op)) fail('ZeroDivisionError',op==='/'?'division by zero':op==='%'?'integer modulo by zero':'integer division or modulo by zero')
    if (!x && op==='**' && y<0) fail('ZeroDivisionError','0.0 cannot be raised to a negative power')
    const rem=x%y
    const quotient=Math.round((x-rem)/y)-(rem && (rem<0)!==(y<0)?1:0)
    const z=op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:op==='/'?x/y:op==='//'?quotient:
      op==='%'?rem && (rem<0)!==(y<0)?rem+y:rem:x**y
    if (Number.isNaN(z)) valueError('math domain error')
    return a instanceof Float||b instanceof Float||op==='/'||op==='**'&&y<0?new Float(z):integer(z)
  }

  sub(x,i) {
    if (x instanceof Map) {
      const key=keyOf(x,i)
      if (!x.has(key)) fail('KeyError',this.text(i,true))
      return x.get(key)
    }
    if (!seq(x)&&!(x instanceof Span)) typeError("'"+kind(x)+"' object is not subscriptable")
    if (isStr(x) && /[\uD800-\uDBFF]/.test(x)) {
      const result=this.sub([...x],i)
      return Array.isArray(result)?result.join(''):result
    }
    if (i instanceof Slice) {
      const span=sliceInfo(i,x.length)
      if (x instanceof Span) return new Span(integer(x.start+span.start*x.step),integer(x.start+span.stop*x.step),integer(x.step*span.step))
      const result=x instanceof Tuple?new Tuple():[]
      for (const j of span) result.push(x[j])
      return isStr(x)?result.join(''):result
    }
    const j=indexOf(x,i)
    return x instanceof Span?integer(x.start+x.step*j):x[j]
  }
  attr(x,name) {
    if (!['constructor','prototype','__proto__','__class__'].includes(name)) {
      if (name==='__name__' && (x instanceof Callable||x instanceof Namespace)) return this.str(x.name)
      if ((x instanceof Slice||x instanceof Span)&&['start','stop','step'].includes(name)) return x[name]
      if (x instanceof Slice&&name==='indices') return new Callable(name,([n])=>{
        if (intArg(n)<0) valueError('length should not be negative')
        const span=sliceInfo(x,+n)
        return Tuple.of(span.start,span.stop,span.step)
      })
      if (name==='fromkeys'&&(x instanceof Map||x===this.builtin.get('dict'))) return new Callable(name,([source,value=null])=>{
        const result=new Map()
        for (const key of iter(source)) this.put(result,key,value)
        return result
      })
      if (x instanceof Callable&&x.kind==='type'&&this.methods.get(x.name)?.has(name)) {
        return new Callable(name,([obj,...args],kw)=>{
          if (obj instanceof Instance||kind(obj)!==x.name) typeError(name+'() needs a '+x.name+' as its first argument')
          return this.methods.get(x.name).get(name)(obj,args,kw)
        })
      }
      if (x instanceof SuperRef) {
        const v=x.base?.lookup(name)
        if (v instanceof Callable) return new Callable(name,(args,kw)=>v.fn([x.obj,...args],kw))
        if (v!==undefined) return v
      } else if (x instanceof Instance) {
        if (x.fields.has(name)) return x.fields.get(name)
        const v=x.cls.lookup(name)
        if (v instanceof Callable) return new Callable(name,(args,kw)=>v.fn([x,...args],kw))
        if (v!==undefined) return v
      } else if (x instanceof Klass) {
        const v=x.lookup(name); if (v!==undefined) return v
      } else if (x instanceof Namespace && x.fields.has(name)) return x.fields.get(name)
      const methods=this.methods.get(kind(x))
      if (methods?.has(name) && !(x instanceof Instance)) return new Callable(name,(args,kw)=>methods.get(name)(x,args,kw))
    }
    fail('AttributeError',"'"+kind(x)+"' object has no attribute '"+name+"'")
  }
  *ref(a,e) {
    if (a.k==='id') return {get:()=>e.get(a.name),set:v=>e.set(a.name,v),del:()=>{e.get(a.name); (e.links.get(a.name)||e).vars.delete(a.name)}}
    const x=yield* this.expr(a.a,e)
    if (a.k==='attr') {
      const fields=()=>{
        if (!(x instanceof Instance||x instanceof Klass)||['constructor','prototype','__proto__','__class__'].includes(a.name)) fail('AttributeError',"cannot set attribute '"+a.name+"'")
        return x.fields
      }
      return {get:()=>this.attr(x,a.name),set:v=>this.put(fields(),a.name,v),del:()=>fields().delete(a.name)}
    }
    const i=yield* this.expr(a.index,e)
    const set=(v,del=false)=>{
      if (x instanceof Map) {
        if (!del) this.put(x,i,v)
        else { this.sub(x,i); this.remove(x,keyOf(x,i)) }
      } else if (Array.isArray(x)&&!(x instanceof Tuple)) {
        if (i instanceof Slice) {
          const span=sliceInfo(i,x.length), values=del?[]:this.array(v)
          this.size(x.length-span.length+values.length)
          if (span.step===1) x.splice(span.start,span.length,...values)
          else if (del) { const remove=new Set(span), keep=x.filter((_,j)=>!remove.has(j)); x.splice(0,x.length,...keep) }
          else {
            if (values.length!==span.length) valueError('attempt to assign sequence of different size to extended slice')
            let j=0; for (const n of span) x[n]=values[j++]
          }
        } else { const j=indexOf(x,i); if (del) x.splice(j,1); else x[j]=v }
      } else typeError("'"+kind(x)+"' object does not support item assignment")
    }
    return {get:()=>this.sub(x,i),set,del:()=>set(null,true)}
  }
  *assign(t,v,e) {
    if (t.k==='tuple'||t.k==='list') {
      const values=this.array(v), n=t.items.length, star=t.items.findIndex(x=>x.k==='star')
      if (values.length<n-(star>=0?1:0)) valueError('not enough values to unpack (expected '+n+', got '+values.length+')')
      if (star<0 && values.length>n) valueError('too many values to unpack (expected '+n+')')
      for (let i=0;i<n;i++) {
        const x=t.items[i]
        if (i===star) yield* this.assign(x.value,values.slice(i,values.length-n+i+1),e)
        else yield* this.assign(x,values[star>=0 && i>star?values.length-n+i:i],e)
      }
    } else (yield* this.ref(t,e)).set(v)
  }
  *collection(a,e,reduce) {
    const k=a.kind||a.k, out=k==='dict'?new Map():k==='set'?new Set():k==='tuple'?new Tuple():[]
    let result=reduce==='sum'?0:reduce==='all'
    const add=function*(m,item,env) {
      if (reduce) {
        const v=yield* m.expr(item,env)
        if (reduce==='sum') result=m.op(result,'+',v)
        else {
          result=truth(v)
          return result===(reduce==='any')
        }
        return false
      }
      if (k==='dict'&&!item[0]) {
        const data=yield* m.expr(item[1],env)
        if (!(data instanceof Map)) typeError("'"+kind(data)+"' object is not a mapping")
        for (const [key,value] of data) m.put(out,key,value)
      } else if (k==='dict') m.put(out,yield* m.expr(item[0],env),yield* m.expr(item[1],env))
      else {
        const insert=v=>k==='set'?m.put(out,v):m.push(out,v)
        if (item.k==='star') { for (const v of iter(yield* m.expr(item.value,env))) insert(v) }
        else insert(yield* m.expr(item,env))
      }
    }
    if (!a.clauses) for (const item of a.items) yield* add(this,item,e)
    else {
      const env=new Env(e)
      function* loop(m,i) {
        if (i===a.clauses.length) return yield* add(m,a.item,env)
        const c=a.clauses[i]
        next: for (const x of iter(yield* m.expr(c.value,env))) {
          yield
          yield* m.assign(c.target,x,env)
          for (const test of c.tests) if (!truth(yield* m.expr(test,env))) continue next
          if (yield* loop(m,i+1)) return true
        }
      }
      yield* loop(this,0)
    }
    return reduce?result:out
  }
  *expr(a,e) {
    if (!a) return null
    this.line=a.line
    switch(a.k) {
      case 'number': return a.float?new Float(a.value):integer(a.value)
      case 'const': return a.value
      case 'id': return e.get(a.name)
      case 'string': {
        let s=''
        for (const part of a.parts) {
          if (isStr(part)) s+=part
          else {
            let v=yield* this.expr(part.value,e)
            if (part.conv==='r'||part.conv==='a') {
              v=this.text(v,true)
              if (part.conv==='a') v=v.replace(/[^\x00-\x7f]/gu,c=>{
                const n=c.codePointAt(0), digits=n<256?2:n<65536?4:8
                return (digits===2?'\\x':digits===4?'\\u':'\\U')+n.toString(16).padStart(digits,'0')
              })
            }
            else if (part.conv==='s'||v instanceof Instance) v=yield* this.display(v)
            const spec=isStr(part.spec)?part.spec:yield* this.expr(part.spec,e)
            s+=spec?this.format(v,spec):this.text(v)
          }
          this.str(s)
        }
        return s
      }
      case 'list': case 'set': case 'tuple': case 'dict': case 'comp': return yield* this.collection(a,e)
      case 'slice': return new Slice(yield* this.expr(a.start,e),yield* this.expr(a.stop,e),yield* this.expr(a.step,e))
      case 'sub': return this.sub(yield* this.expr(a.a,e),yield* this.expr(a.index,e))
      case 'attr': return this.attr(yield* this.expr(a.a,e),a.name)
      case 'conditional': return yield* this.expr(truth(yield* this.expr(a.test,e))?a.a:a.b,e)
      case 'unary': {
        const x=yield* this.expr(a.value,e)
        if (a.op==='not') return !truth(x)
        if (a.op==='~') return integer(-1-intArg(x))
        const n=(a.op==='-'?-1:1)*num(x)
        return x instanceof Float?new Float(n):integer(n)
      }
      case 'binary': {
        const x=yield* this.expr(a.a,e)
        if (a.op==='and'||a.op==='or') return truth(x)===(a.op==='and')?yield* this.expr(a.b,e):x
        const y=yield* this.expr(a.b,e)
        this.line=a.line
        return this.op(x,a.op,y)
      }
      case 'compare': {
        let x=yield* this.expr(a.a,e)
        for (const [op,b] of a.ops) {
          const y=yield* this.expr(b,e)
          if (!compare(x,op,y)) return false
          x=y
        }
        return true
      }
      case 'lambda': return yield* this.define(a,e)
      case 'call': {
        const f=yield* this.expr(a.a,e), args=[], kw=new Map()
        // Keep any/all short-circuiting and sum constant-space on generator inputs.
        const arg=a.args[0]
        if (a.args.length===1&&!arg.key&&!arg.spread&&arg.value.k==='comp'&&
            ['generator','tuple'].includes(arg.value.kind)&&this.reducers.has(f))
          return yield* this.collection(arg.value,e,f.name)
        for (const arg of a.args) {
          const v=yield* this.expr(arg.value,e)
          if (arg.spread===1) { for (const item of iter(v)) this.push(args,item) }
          else if (arg.spread===2) {
            if (!(v instanceof Map)) typeError('expected a mapping')
            for (const [k,x] of v) {
              if (!isStr(k)) typeError('keywords must be strings')
              if (kw.has(k)) typeError('multiple values for keyword argument')
              this.put(kw,k,x)
            }
          } else if (arg.key) {
            if (kw.has(arg.key)) typeError('multiple values for keyword argument')
            this.put(kw,arg.key,v)
          }
          else this.push(args,v)
        }
        this.line=a.line
        return yield* this.invoke(f,args,kw)
      }
      default: syntax(a.line)
    }
  }
  *define(a,e) {
    const defaults=new Map(), name=a.name||'<lambda>', m=this
    for (const p of a.params) if (p.value) defaults.set(p.name,yield* this.expr(p.value,e))
    return new Callable(name,function*(args,kw) {
      const env=new Env(e.cls?e.parent:e)
      let i=0
      for (const p of a.params) {
        let v
        if (p.keywords) { v=new Map(kw); kw.clear() }
        else if (p.rest) { v=Tuple.from(args.slice(i)); i=args.length }
        else if (i<args.length&&!p.keyword) {
          if (kw.has(p.name)) typeError(name+"() got multiple values for argument '"+p.name+"'")
          v=args[i++]
        } else if (kw.has(p.name)) { v=kw.get(p.name); kw.delete(p.name) }
        else if (defaults.has(p.name)) v=defaults.get(p.name)
        else typeError(name+"() missing required argument: '"+p.name+"'")
        env.set(p.name,v)
      }
      if (i<args.length) typeError(name+'() takes '+i+' positional arguments but '+args.length+' were given')
      if (kw.size) typeError(name+"() got an unexpected keyword argument '"+kw.keys().next().value+"'")
      const prev=m.frame
      m.frame={owner:e.owner,self:args[0],env}
      try {
        if (!a.body) return yield* m.expr(a.value,env)
        env.prepare(a.body,m.global)
        yield* m.block(a.body,env)
      } catch (j) {
        if (j instanceof Jump && j.k==='return') return j.value
        throw m.fault(j)
      } finally { m.frame=prev }
      return null
    })
  }
  *invoke(f,args,kw=new Map()) {
    yield
    if (this.depth>=this.maxDepth) fail('RecursionError','maximum recursion depth exceeded')
    this.depth++
    const line=this.line
    try {
      if (f instanceof Klass) {
        const obj=new Instance(f)
        if (f.lookup('__init__')) yield* this.invoke(this.attr(obj,'__init__'),args,kw)
        else if (args.length||kw.size) typeError(f.name+'() takes no arguments')
        return obj
      }
      if (!(f instanceof Callable)) typeError("'"+kind(f)+"' object is not callable")
      const result=f.fn(args,kw)
      return result && typeof result.next==='function'?yield* result:result??null
    } catch (err) { throw this.fault(err) }
    finally { this.depth--; this.line=line }
  }
  fault(err) {
    if (err instanceof Jump) return err
    if (!(err instanceof Fault)) err=err instanceof RangeError?new Fault('RecursionError','maximum recursion depth exceeded'):new Fault('RuntimeError',String(err?.message??err))
    err.line ||= this.line
    if (!err.values) err.values=this.inspect()
    return err
  }
  *pause(seconds) {
    const n=num(seconds)
    if (!Number.isFinite(n)||n<0) valueError('sleep length must be non-negative and finite')
    this.waitFor=n
    yield
    return null
  }
  *block(body,e) {
    for (const a of body||[]) {
      this.line=a.line
      try { yield* this.statement(a,e) } catch (err) { throw this.fault(err) }
      yield
    }
  }
  *statement(a,e) {
    switch(a.k) {
      case 'assign': {
        const v=yield* this.expr(a.value,e)
        for (const t of a.targets) yield* this.assign(t,v,e)
        break
      }
      case 'aug': {
        const ref=yield* this.ref(a.target,e), x=ref.get(), y=yield* this.expr(a.value,e)
        if (a.op==='+'&&Array.isArray(x)&&!(x instanceof Tuple)) {
          const items=this.array(y); this.size(x.length+items.length); for (const v of items) x.push(v)
        } else if (x instanceof Set&&y instanceof Set||x instanceof Map&&y instanceof Map&&a.op==='|') {
          const result=this.op(x,a.op,y)
          x.clear(); indexes.delete(x)
          if (x instanceof Set) for (const v of result) this.put(x,v)
          else for (const [k,v] of result) this.put(x,k,v)
        } else ref.set(this.op(x,a.op,y))
        break
      }
      case 'del': (yield* this.ref(a.target,e)).del(); break
      case 'if': {
        for (const [test,body] of a.branches) if (truth(yield* this.expr(test,e))) return yield* this.block(body,e)
        yield* this.block(a.other,e); break
      }
      case 'for': case 'while': {
        const it=a.k==='for'?iter(yield* this.expr(a.value,e))[Symbol.iterator]():null
        for (;;) {
          yield
          if (it) {
            const next=it.next(); if (next.done) break
            yield* this.assign(a.target,next.value,e)
          } else if (!truth(yield* this.expr(a.test,e))) break
          try { yield* this.block(a.body,e) }
          catch (j) {
            if (!(j instanceof Jump)) throw j
            if (j.k==='break') return
            if (j.k!=='continue') throw j
          }
        }
        yield* this.block(a.other,e); break
      }
      case 'return': case 'break': case 'continue': throw new Jump(a.k,yield* this.expr(a.value,e))
      case 'def': e.set(a.name,yield* this.define(a,e)); break
      case 'class': {
        const base=yield* this.expr(a.base,e)
        if (base!==null && !(base instanceof Klass)) typeError('invalid base class')
        const env=new Env(e,true)
        env.owner=new Klass(a.name,env.vars,base||this.object)
        yield* this.block(a.body,env)
        e.set(a.name,env.owner); break
      }
      case 'import': case 'from': {
        for (const [name,alias] of a.names) {
          const mod=this.modules.get(a.module||name)
          if (!mod) fail('ModuleNotFoundError',"No module named '"+(a.module||name)+"'. Available: "+[...this.modules.keys()].join(', '))
          if (a.module&&!mod.fields.has(name)) fail('ImportError',"cannot import name '"+name+"'")
          e.set(alias,a.module?mod.fields.get(name):mod)
        }
        break
      }
      case 'assert': if (!truth(yield* this.expr(a.test,e))) fail('AssertionError',a.value?this.text(yield* this.expr(a.value,e)):'',a.line); break
      case 'raise': {
        if (!a.value) throw this.active||new Fault('RuntimeError','No active exception to reraise')
        let err=yield* this.expr(a.value,e)
        if (err instanceof Callable && err.exception) err=new Fault(err.name,'')
        if (!(err instanceof Fault)) typeError('exceptions must derive from BaseException')
        throw err
      }
      case 'try': {
        let success=false
        try {
          try { yield* this.block(a.body,e); success=true }
          catch (err) {
            if (!(err instanceof Fault)) throw err
            let handled=false
            for (const h of a.handlers) {
              if (h.type && !this.matches(err,yield* this.expr(h.type,e))) continue
              handled=true
              const prev=this.active; this.active=err
              if (h.name) e.set(h.name,err)
              try { yield* this.block(h.body,e) }
              finally { this.active=prev; if (h.name) e.vars.delete(h.name) }
              break
            }
            if (!handled) throw err
          }
          if (success) yield* this.block(a.other,e)
        } finally { yield* this.block(a.final,e) }
      }
    }
  }
  matches(x,t) {
    if (t instanceof Tuple) return t.some(v=>this.matches(x,v))
    if (t===this.object) return true
    if (t instanceof Klass) {
      if (!(x instanceof Instance)) return false
      for (let c=x.cls;c;c=c.base) if (c===t) return true
      return false
    }
    if (t?.exception) return x instanceof Fault && (['BaseException','Exception',x.kind].includes(t.name)||this.parents.get(x.kind)===t.name)
    if (t?.kind!=='type') typeError('expected a type')
    return kind(x)===t.name||t.name==='int'&&typeof x==='boolean'||t.name==='object'
  }

  *order(mode,args,kw) {
    const key=kw.get('key'), reverse=truth(kw.get('reverse')), sorted=mode==='sorted'
    const it=iter(args.length===1?args[0]:args), pairs=[]
    let best
    for (const x of it) {
      yield
      const v=key==null?x:yield* this.invoke(key,[x])
      if (sorted) this.push(pairs,[v,x])
      else if (!best || compare(v,mode==='min'?'<':'>',best[0])) best=[v,x]
    }
    if (sorted) {
      const first=(a,b)=>compare(a[0],reverse?'>':'<',b[0])
      if (pairs.length<128) return pairs.sort((a,b)=>first(a,b)?-1:first(b,a)?1:0).map(p=>p[1])
      // A large native sort cannot yield back to the world's frame budget.
      // Take from the left on ties, even for descending order.
      let src=pairs,dst=new Array(pairs.length)
      for (let size=1;size<src.length;size*=2) {
        for (let start=0;start<src.length;start+=2*size) {
          const mid=Math.min(start+size,src.length), end=Math.min(mid+size,src.length)
          let i=start,j=mid
          for (let at=start;at<end;at++) {
            if (!(at%64)) yield
            dst[at]=i===mid||j<end&&first(src[j],src[i])?src[j++]:src[i++]
          }
        }
        ;[src,dst]=[dst,src]
      }
      return src.map(p=>p[1])
    }
    if (best) return best[1]
    if (kw.has('default')) return kw.get('default')
    valueError(mode+'() arg is an empty sequence')
  }
  *combine(mode,args,kw) {
    const f=mode==='zip'?null:args.shift(), out=[]
    const its=args.map(x=>iter(x)[Symbol.iterator]())
    while (its.length) {
      yield
      const row=its.map(it=>it.next())
      if (row.some(item=>item.done)) {
        if (mode==='zip'&&truth(kw.get('strict'))&&!row.every(item=>item.done)) valueError('zip() arguments have different lengths')
        break
      }
      const values=row.map(item=>item.value)
      if (mode==='zip') this.push(out,Tuple.from(values))
      else if (mode==='map') this.push(out,yield* this.invoke(f,values))
      else if (truth(f===null?values[0]:yield* this.invoke(f,values))) this.push(out,values[0])
    }
    return out
  }
  updateDict(m,source,kw) {
    if (source!==undefined) for (const pair of source instanceof Map?source:iter(source)) {
      if (length(pair)!==2) valueError('dictionary update sequence element must have length 2')
      const [k,v]=iter(pair); this.put(m,k,v)
    }
    for (const [k,v] of kw) this.put(m,k,v)
    return m
  }
  install() {
    const m=this
    const arity=new Map([
      ...'sleep len repr abs chr ord hex bin oct reversed'.split(' ').map(n=>[n,[1,1]]),
      ...'isinstance divmod'.split(' ').map(n=>[n,[2,2]]),
      ...'str bool int float list tuple dict set'.split(' ').map(n=>[n,[0,n==='int'?2:1]]),
      ...'round enumerate sum format'.split(' ').map(n=>[n,[1,2]]),
      ['slice',[1,3]],
      ['pow',[2,3]],['filter',[2,2]],['map',[2,Infinity]],['type',[1,1]],
      ['sorted',[1,1]],['any',[1,1]],['all',[1,1]],['max',[1,Infinity]],['min',[1,Infinity]]
    ])
    const bind=(name,fn,type=false)=>this.builtin.set(name,new Callable(name,(args,kw)=>{
      const limits=arity.get(name)
      if (limits && (args.length<limits[0]||args.length>limits[1])) typeError(name+'() received an invalid number of arguments')
      return fn(args,kw)
    },type?'type':'function'))
    this.parents=new Map(Object.entries({KeyError:'LookupError',IndexError:'LookupError',ZeroDivisionError:'ArithmeticError',OverflowError:'ArithmeticError',UnboundLocalError:'NameError',RecursionError:'RuntimeError',ModuleNotFoundError:'ImportError'}))
    for (const name of new Set(['Exception','BaseException','AssertionError','TypeError','ValueError','MemoryError','AttributeError','StopIteration','SyntaxError','OSError','NotImplementedError',...this.parents.keys(),...this.parents.values()])) {
      bind(name,([msg=''])=>new Fault(name,this.text(msg)),true)
      this.builtin.get(name).exception=true
    }
    bind('print',function*(args,kw) {
      const sep=kw.get('sep')??' ', end=kw.get('end')??'\n'
      if (!isStr(sep)||!isStr(end)) typeError('sep and end must be strings or None')
      let s=''
      for (let i=0;i<args.length;i++) s=m.str(s+(i?sep:'')+(yield* m.display(args[i])))
      m.print(m.str(s+end)); return null
    })
    bind('sleep',([s])=>this.pause(s))
    bind('len',([x])=>length(x))
    bind('repr',([x])=>this.text(x,true))
    bind('format',([x,spec=''])=>{
      if (!isStr(spec)) typeError('format specifier must be a string')
      return this.format(x,spec)
    })
    bind('slice',([a,b,c=null])=>b===undefined?new Slice(null,a,null):new Slice(a,b,c),true)
    bind('str',([x=''])=>this.display(x),true)
    bind('bool',([x=false])=>truth(x),true)
    bind('int',([x=0,b],kw)=>{
      b ??= kw.get('base')??10
      if (isNum(x)) return integer(Math.trunc(+x))
      if (!isStr(x)) typeError('int() argument must be a string or a real number')
      let s=x.trim().toLowerCase(), sign=s.startsWith('-')?-1:1
      s=s.replace(/^[-+]/,'').replaceAll('_','')
      b=intArg(b)
      const base=({x:16,b:2,o:8})[s[1]]
      if (/^0[xbo]/.test(s)&&(!b||base===b)) { b=base; s=s.slice(2) }
      b ||= 10
      if (b<2||b>36) valueError('int() base must be >= 2 and <= 36, or 0')
      if (!s||[...s].some(c=>!(parseInt(c,36)<b))) valueError('invalid literal for int() with base '+b+': '+quoted(x))
      return integer(sign*parseInt(s,b))
    },true)
    bind('float',([x=0])=>{
      if (isNum(x)) return new Float(+x)
      if (isStr(x)&&x.trim() && !Number.isNaN(+x)) return new Float(+x)
      if (isStr(x)&&/^[+-]?(inf(inity)?|nan)$/i.test(x)) return new Float(/nan/i.test(x)?NaN:x.startsWith('-')?-Infinity:Infinity)
      valueError('could not convert string to float: '+this.text(x,true))
    },true)
    bind('range',args=>{
      if (!args.length||args.length>3) typeError('range expected 1 to 3 arguments')
      const [a,b,d=1]=args.map(intArg)
      return b===undefined?new Span(0,a,1):new Span(a,b,d)
    },true)
    bind('list',([x=[]])=>this.array(x),true)
    bind('tuple',([x=[]])=>Tuple.from(this.array(x)),true)
    bind('dict',([x],kw)=>this.updateDict(new Map(),x,kw),true)
    bind('set',([x=[]])=>{ const s=new Set(); for (const v of iter(x)) this.put(s,v); return s },true)
    this.object=new Klass('object',new Map([['__init__',new Callable('__init__',args=>{
      if (args.length!==1) typeError('object() takes no arguments')
    })]]))
    this.builtin.set('object',this.object)
    bind('super',([cls=this.frame?.owner,obj=this.frame?.self])=>{
      if (!cls) fail('RuntimeError','super(): no arguments')
      if (!(cls instanceof Klass)||!(obj instanceof Instance)||!this.matches(obj,cls)) typeError('invalid arguments to super()')
      return new SuperRef(cls.base,obj)
    })
    bind('type',([x])=>x instanceof Instance?x.cls:this.builtin.vars.get(kind(x))||new Callable(kind(x),()=>null,'type'),true)
    bind('isinstance',([x,t])=>this.matches(x,t))
    bind('abs',([x])=>x instanceof Float?new Float(Math.abs(+x)):Math.abs(num(x)))
    bind('round',([x,d],kw)=>{
      d ??= kw.get('ndigits')
      const n=num(x), places=d==null?0:intArg(d)
      if (places>324 || d!=null&&!Number.isFinite(n)) return x
      if (places< -308) return x instanceof Float?new Float(0):0
      if (!Number.isFinite(n)) fail('OverflowError','cannot convert non-finite float to integer')
      const r=Number(roundedDigits(n,places)+'e'+(-places))*Math.sign(n)
      return d!=null && x instanceof Float?new Float(r):integer(r)
    })
    bind('pow',([x,y,z])=>{
      if (z===undefined) return this.op(x,'**',y)
      let a=BigInt(intArg(x)), b=BigInt(intArg(y)), p=BigInt(intArg(z)), v=1n
      if (!p||b<0) valueError('invalid modular exponent')
      while (b) { if (b&1n) v=v*a%p; a=a*a%p; b>>=1n }
      return Number((v%p+p)%p)
    })
    bind('divmod',([x,y])=>Tuple.of(this.op(x,'//',y),this.op(x,'%',y)))
    bind('ord',([s])=>{ if (!isStr(s)||length(s)!==1) typeError('ord() expected a character'); return s.codePointAt(0) })
    bind('chr',([n])=>{ n=intArg(n); if(n<0||n>0x10ffff) valueError('chr() arg not in range(0x110000)'); return String.fromCodePoint(n) })
    for (const [name,prefix,b] of [['hex','0x',16],['bin','0b',2],['oct','0o',8]]) bind(name,([x])=>(intArg(x)<0?'-':'')+prefix+Math.abs(+x).toString(b))
    bind('reversed',([x])=>this.array(x).reverse())
    bind('enumerate',([x,n],kw)=>{ let i=intArg(n??kw.get('start')??0); return this.array(x).map(v=>Tuple.of(integer(i++),v)) })
    for (const name of ['min','max','sorted']) bind(name,(args,kw)=>this.order(name,args,kw))
    for (const name of ['zip','map','filter']) bind(name,(args,kw)=>this.combine(name,args,kw))
    for (const name of ['sum','any','all']) bind(name,function*([x,n],kw) {
      let result=n??kw.get('start')??0
      for (const v of iter(x)) {
        yield
        if (name==='sum') result=m.op(result,'+',v)
        else if (truth(v)===(name==='any')) return name==='any'
      }
      return name==='sum'?result:name==='all'
    })
    this.reducers=new Set(['sum','any','all'].map(name=>this.builtin.get(name)))
    this.installMath()
    this.installMethods()
  }
  installMath() {
    const math=new Namespace('math'), random=new Namespace('random')
    this.modules.set('math',math); this.modules.set('random',random)
    for (const [key,n] of Object.entries({pi:Math.PI,e:Math.E,tau:2*Math.PI,inf:Infinity,nan:NaN})) math.fields.set(key,new Float(n))
    const add=(name,fn)=>math.fields.set(name,new Callable(name,fn))
    for (const k of 'sqrt cbrt sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh exp expm1 log log2 log10 log1p pow hypot ceil floor trunc'.split(' ')) add(k,args=>{
      const numbers=args.map(num)
      const v=k==='log'&&args.length===2?Math.log(numbers[0])/Math.log(numbers[1]):Math[k](...numbers)
      if (Number.isNaN(v)) valueError('math domain error')
      return ['ceil','floor','trunc'].includes(k)?integer(v):new Float(v)
    })
    for (const op of ['comb','perm']) add(op,([n,k])=>{
      n=intArg(n); k=op==='perm'&&k==null?n:intArg(k)
      if (n<0||k<0) valueError('arguments must be non-negative')
      if (k>n) return 0
      if (op==='comb') k=Math.min(k,n-k)
      let result=1n
      for(let j=1;j<=k;j++) {
        result=result*BigInt(n-j+1)/(op==='comb'?BigInt(j):1n)
        integer(Number(result))
      }
      return Number(result)
    })
    add('modf',([x])=>{ const n=num(x), i=Math.trunc(n); return Tuple.of(new Float(n-i),new Float(i)) })
    add('exp2',([x])=>new Float(2**num(x)))
    add('ldexp',([x,i])=>new Float(num(x)*2**intArg(i)))
    add('frexp',([x])=>{
      const n=num(x), e=n&&Number.isFinite(n)?Math.floor(Math.log2(Math.abs(n)))+1:0
      return Tuple.of(new Float(n/2**(e-1)/2),e)
    })
    add('radians',([x])=>new Float(num(x)*Math.PI/180))
    add('degrees',([x])=>new Float(num(x)*180/Math.PI))
    add('fabs',([x])=>new Float(Math.abs(num(x))))
    add('fmod',([x,y])=>{ if (!num(y)) valueError('math domain error'); return new Float(num(x)%num(y)) })
    add('copysign',([x,y])=>new Float(Math.abs(num(x))*(num(y)<0?-1:1)))
    add('isfinite',([x])=>Number.isFinite(num(x)))
    add('isinf',([x])=>Math.abs(num(x))===Infinity)
    add('isnan',([x])=>Number.isNaN(num(x)))
    add('isclose',([x,y],kw)=>Math.abs(num(x)-num(y))<=Math.max(num(kw.get('abs_tol')??0),num(kw.get('rel_tol')??1e-9)*Math.max(Math.abs(+x),Math.abs(+y))))
    add('isqrt',([n])=>{ if(intArg(n)<0) valueError('isqrt() argument must be nonnegative'); return Math.floor(Math.sqrt(+n)) })
    add('factorial',([n])=>{ if (intArg(n)<0) valueError('factorial() not defined for negative values'); let p=1; for(let i=2;i<=n;i++) p=integer(p*i); return p })
    const gcd=(a,b)=>{ while(b) [a,b]=[b,a%b]; return Math.abs(a) }
    add('gcd',a=>a.map(intArg).reduce(gcd,0))
    add('lcm',a=>a.map(intArg).reduce((x,y)=>x&&y?integer(Math.abs(x/gcd(x,y)*y)):0,1))
    add('prod',([x],kw)=>this.array(x).reduce((p,v)=>this.op(p,'*',v),kw.get('start')??1))
    add('fsum',([x])=>new Float(this.array(x).reduce((s,v)=>s+num(v),0)))
    add('dist',([x,y])=>{ const a=this.array(x), b=this.array(y); if(a.length!==b.length) valueError('both points must have the same dimension'); return new Float(Math.hypot(...a.map((v,i)=>num(v)-num(b[i])))) })
    let rng=this.random
    const rand=(name,fn)=>random.fields.set(name,new Callable(name,fn))
    rand('random',()=>new Float(rng()))
    rand('uniform',([a,b])=>new Float(num(a)+(num(b)-num(a))*rng()))
    rand('randint',([a,b])=>{ if(intArg(b)<intArg(a)) valueError('empty range for randint()'); return integer(+a+Math.floor(rng()*(b-a+1))) })
    rand('randrange',args=>{
      if (!args.length||args.length>3) typeError('randrange() needs stop or start, stop[, step]')
      const [a,b,d=1]=args.map(intArg), span=b===undefined?new Span(0,a,1):new Span(a,b,d)
      if (!span.length) valueError('empty range for randrange()')
      return this.sub(span,Math.floor(rng()*span.length))
    })
    for (const method of ['sample','choices']) rand(method,([source,arg],kw)=>{
      if (!seq(source)&&!(source instanceof Span)) typeError('population must be a sequence')
      const sample=method==='sample', n=length(source), k=intArg(kw.get('k')??(sample?arg:1))
      if (k<0||sample&&k>n) valueError('sample larger than population or negative')
      this.size(k)
      if (!n&&k) fail('IndexError','Cannot choose from an empty sequence')
      const weights=kw.get('weights')??arg, cumulative=kw.get('cum_weights')
      const sums=[], swaps=new Map(), out=[]
      let total=0
      if (!sample&&(weights!=null||cumulative!=null)) {
        if (weights!=null&&cumulative!=null) typeError('give weights or cum_weights, not both')
        const data=cumulative??weights
        if (length(data)!==n) valueError('number of weights does not match population')
        this.size(n)
        for (const weight of iter(data)) {
          const next=cumulative!=null?num(weight):total+num(weight)
          if (!Number.isFinite(next)||next<total) valueError('weights must be finite and nonnegative')
          sums.push(total=next)
        }
        if (!total) valueError('total of weights must be positive')
      }
      // Keep a sparse shuffle so sampling a large range costs only k slots.
      const data=isStr(source)&&source.length!==n?this.array(source):source
      for (let i=0;i<k;i++) {
        const u=rng()
        let index=Math.floor(u*n)
        if (sample) {
          const j=i+Math.floor(u*(n-i))
          index=swaps.get(j)??j
          swaps.set(j,swaps.get(i)??i)
        } else if (sums.length) {
          let lo=0,hi=n-1
          while (lo<hi) {
            const mid=Math.floor((lo+hi)/2)
            if (sums[mid]>u*total) hi=mid
            else lo=mid+1
          }
          index=lo
        }
        out.push(data instanceof Span?this.sub(data,index):data[index])
      }
      return out
    })
    rand('choice',([x])=>{ if(!length(x)) fail('IndexError','Cannot choose from an empty sequence'); return this.sub(x,Math.floor(rng()*length(x))) })
    rand('shuffle',([x])=>{
      if (kind(x)!=='list'||!Array.isArray(x)) typeError('expected list')
      for(let i=x.length-1;i>0;i--) { const j=Math.floor(rng()*(i+1)); [x[i],x[j]]=[x[j],x[i]] }
    })
    rand('seed',([x=null])=>{
      if (x===null) { rng=this.random; return }
      let state=2166136261
      for (const ch of this.text(x)) state=Math.imul(state^ch.codePointAt(0),16777619)
      rng=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
    })
  }
  installMethods() {
    const m=this
    this.methods=new Map()
    const required=new Set('append extend insert count index remove get setdefault add discard join replace startswith endswith removeprefix removesuffix find rfind rindex zfill center ljust rjust partition rpartition'.split(' '))
    const add=(types,names,fn)=>{
      for (const t of types.split(' ')) {
        if (!this.methods.has(t)) this.methods.set(t,new Map())
        for (const n of names.split(' ')) this.methods.get(t).set(n,(x,args,kw)=>{
          const min=n==='insert'||n==='replace'?2:required.has(n)||n==='pop'&&t==='dict'?1:0
          if (args.length<min) typeError(n+'() expected at least '+min+' argument(s)')
          return fn(x,args,kw,n)
        })
      }
    }
    add('list','append',(x,[v])=>{ this.push(x,v) })
    add('list','extend',(x,[v])=>{ const a=this.array(v); this.size(x.length+a.length); for (const item of a) x.push(item) })
    add('list','insert',(x,[i,v])=>{ this.size(x.length+1); x.splice(intArg(i),0,v) })
    add('list','pop',(x,[i=-1])=>x.splice(indexOf(x,i),1)[0])
    add('list','reverse',x=>{ x.reverse() })
    add('list','sort',function*(x,_,kw) { const result=yield* m.order('sorted',[x],kw); x.splice(0,x.length,...result); return null })
    add('list tuple','count',(x,[v])=>x.reduce((n,y)=>n+equal(y,v),0))
    add('list tuple','index',(x,[v,start=0,end=x.length])=>{
      for (const i of sliceInfo(new Slice(start,end,1),x.length)) if (equal(v,x[i])) return i
      valueError(this.text(v,true)+' is not in '+kind(x))
    })
    add('list','remove',(x,[v])=>{ const i=x.findIndex(y=>equal(y,v)); if (i<0) valueError('list.remove(x): x not in list'); x.splice(i,1) })
    add('list set dict','clear',x=>{ if(Array.isArray(x)) x.length=0; else { x.clear(); indexes.delete(x) } })
    add('list set dict','copy',x=>x instanceof Map?new Map(x):x instanceof Set?new Set(x):x.slice())
    add('dict','items keys values',(x,_,kw,n)=>n==='items'?Array.from(x,p=>Tuple.from(p)):Array.from(x[n]()))
    add('dict','get pop setdefault',(x,args,kw,n)=>{
      const [k,v=null]=args, key=keyOf(x,k)
      if (x.has(key)) { const out=x.get(key); if(n==='pop') this.remove(x,key); return out }
      if (n==='setdefault') this.put(x,key,v)
      if (n==='pop'&&args.length<2) fail('KeyError',this.text(k,true))
      return v
    })
    add('dict','popitem',x=>{ if(!x.size) fail('KeyError','popitem(): dictionary is empty'); const p=[...x].at(-1); this.remove(x,p[0]); return Tuple.from(p) })
    add('dict','update',(x,[v],kw)=>{ this.updateDict(x,v,kw) })
    add('set','add',(x,[v])=>{ this.put(x,v) })
    add('set','discard remove',(x,[v],kw,n)=>{ if (!this.remove(x,keyOf(x,v))&&n==='remove') fail('KeyError',this.text(v,true)) })
    add('set','pop',x=>{ if (!x.size) fail('KeyError','pop from an empty set'); const v=x.values().next().value; this.remove(x,v); return v })
    add('set','update union intersection difference symmetric_difference intersection_update difference_update symmetric_difference_update issubset issuperset isdisjoint',(x,args,kw,n)=>{
      const replace=n.endsWith('_update')
      if (replace) n=n.slice(0,-7)
      if (['issubset','issuperset','isdisjoint','symmetric_difference'].includes(n)&&args.length!==1) typeError(n+'() expects one iterable')
      let out=n==='update'?x:new Set(x)
      for (const y of args) {
        const b=new Set()
        for(const v of iter(y)) this.put(n==='update'?x:b,v)
        if (n==='issubset'||n==='issuperset') return compare(x,n==='issubset'?'<=':'>=',b)
        if (n==='isdisjoint') return !this.op(x,'&',b).size
        if (n!=='update') out=this.op(out,({union:'|',intersection:'&',difference:'-',symmetric_difference:'^'})[n],b)
      }
      if (replace) {
        x.clear(); indexes.delete(x)
        for (const value of out) this.put(x,value)
      } else if (n!=='update') return out
    })
    const string=x=>{ if (!isStr(x)) typeError('expected str, got '+kind(x)); return x }
    add('str','upper lower casefold capitalize title swapcase',(s,_,kw,n)=>this.str(
      n==='upper'?s.toUpperCase():n==='capitalize'?s.slice(0,1).toUpperCase()+s.slice(1).toLowerCase():
      n==='title'?s.toLowerCase().replace(/(^|[^\p{L}])\p{L}/gu,v=>v.toUpperCase()):
      n==='swapcase'?[...s].map(c=>c===c.toUpperCase()?c.toLowerCase():c.toUpperCase()).join(''):s.toLowerCase()))
    add('str','isalpha isdigit isdecimal isnumeric isalnum isspace islower isupper isascii',(s,_,kw,n)=>
      n==='isalpha'?/^\p{L}+$/u.test(s):n==='isalnum'?/^[\p{L}\p{N}]+$/u.test(s):n==='isspace'?/^\s+$/.test(s):
      n==='isupper'?s===s.toUpperCase()&&s!==s.toLowerCase():n==='islower'?s===s.toLowerCase()&&s!==s.toUpperCase():
      n==='isascii'?/^[\x00-\x7f]*$/.test(s):/^\p{N}+$/u.test(s))
    add('str','strip lstrip rstrip',(s,[chars=null],kw,n)=>{
      const set=chars===null?null:new Set(string(chars)), trim=c=>set?set.has(c):/\s/.test(c)
      let i=0,j=s.length
      if (n!=='rstrip') while(i<j&&trim(s[i])) i++
      if (n!=='lstrip') while(j>i&&trim(s[j-1])) j--
      return s.slice(i,j)
    })
    add('str','join',(s,[v])=>{ let out='', i=0; for (const a of iter(v)) { this.size(++i); out=this.str(out+(i>1?s:'')+string(a)) } return out })
    add('str','split rsplit splitlines',(s,args,kw,n)=>{
      const out=[]
      if (n==='splitlines') {
        const keep=truth(args[0]??kw.get('keepends'))
        let at=0
        for (const m of s.matchAll(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/g)) {
          const end=m.index+m[0].length
          this.push(out,s.slice(at,keep?end:m.index))
          at=end
        }
        if (at<s.length) this.push(out,s.slice(at))
        return out
      }
      const [sep=kw.get('sep')??null,max=kw.get('maxsplit')??-1]=args
      const reverse=n==='rsplit', limit=intArg(max)
      if (sep==='') valueError('empty separator')
      if (sep!==null) string(sep)
      let lo=0,hi=s.length
      while (lo<=hi) {
        if (sep===null) {
          if (reverse) while (hi>lo&&/\s/.test(s[hi-1])) hi--
          else while (lo<hi&&/\s/.test(s[lo])) lo++
          if (lo===hi) break
        }
        if (out.length===limit) { this.push(out,s.slice(lo,hi)); break }
        if (reverse) {
          let pos=hi
          if (sep===null) while (pos>lo&&!/\s/.test(s[pos-1])) pos--
          else pos=hi<sep.length?0:s.lastIndexOf(sep,hi-sep.length)
          if (sep!==null) pos=hi<sep.length||pos<0?0:pos+sep.length
          this.push(out,s.slice(pos,hi)); hi=pos-(sep?.length??0)
        } else {
          let pos=lo
          if (sep===null) while (pos<hi&&!/\s/.test(s[pos])) pos++
          else { pos=s.indexOf(sep,lo); if (pos<0) pos=hi }
          this.push(out,s.slice(lo,pos)); lo=pos+(sep?.length??0)
        }
      }
      return reverse?out.reverse():out
    })
    add('str','expandtabs',(s,args,kw)=>{
      const size=Math.max(0,intArg(args[0]??kw.get('tabsize')??8))
      let out='',column=0
      for (const c of s) {
        if (c==='\t') {
          const gap=size?size-column%size:0
          this.size(out.length+gap,true); out+=' '.repeat(gap); column+=gap
        } else { out+=c; column=c==='\n'||c==='\r'?0:column+1 }
      }
      return this.str(out)
    })
    add('str','replace',(s,[a,b,count=-1])=>{
      string(a); string(b); intArg(count)
      let out='', start=0, i=0
      while (count!==0 && i<=s.length) {
        const pos=s.indexOf(a,i); if (pos<0) break
        out=this.str(out+s.slice(start,pos)+b); start=pos+a.length; i=start+(a?0:1); count--
      }
      return this.str(out+s.slice(start))
    })
    add('str','startswith endswith removeprefix removesuffix',(s,[v,start=0,end=null],kw,n)=>{
      if (n==='removeprefix') return s.startsWith(string(v))?s.slice(v.length):s
      if (n==='removesuffix') return s.endsWith(string(v))?s.slice(0,s.length-v.length):s
      const w=this.sub(s,new Slice(start,end,1))
      return (v instanceof Tuple?v:[v]).some(t=>n==='startswith'?w.startsWith(string(t)):w.endsWith(string(t)))
    })
    add('str','find rfind index rindex count',(s,[v,start=0,end=null],kw,n)=>{
      string(v)
      const span=sliceInfo(new Slice(start,end,1),length(s)), w=this.sub(s,new Slice(start,end,1))
      if (n==='count') return v?w.split(v).length-1:length(w)+1
      const i=n.startsWith('r')?w.lastIndexOf(v):w.indexOf(v)
      if (i<0 && n.endsWith('index')) valueError('substring not found')
      return i<0?-1:span.start+length(w.slice(0,i))
    })
    add('str','zfill center ljust rjust',(s,[width,fill=' '],kw,n)=>{
      if (length(string(fill))!==1) typeError('fill character must be exactly one character long')
      const gap=Math.max(0,this.size(intArg(width),true)-length(s))
      if (n==='zfill') return s.replace(/^([+-]?)/,'$1'+'0'.repeat(gap))
      const left=n==='rjust'?gap:n==='center'?Math.floor(gap/2):0
      return this.str(fill.repeat(left)+s+fill.repeat(gap-left))
    })
    add('str','partition rpartition',(s,[v],kw,n)=>{
      if (!string(v)) valueError('empty separator')
      const i=n==='partition'?s.indexOf(v):s.lastIndexOf(v)
      return i<0?n==='partition'?Tuple.of(s,'',''):Tuple.of('','',s):Tuple.of(s.slice(0,i),v,s.slice(i+v.length))
    })
    add('str','format',(s,args,kw)=>{
      let i=0,out='',last=0
      for (const match of s.matchAll(/\{\{|\}\}|\{(\w*)(?::([^{}]*))?\}/g)) {
        const [token,key,spec]=match
        const v=key===undefined?token[0]:key===''?args[i++]:/^\d+$/.test(key)?args[+key]:kw.get(key)
        if (v===undefined) fail('KeyError',key)
        out=this.str(out+s.slice(last,match.index)+(key===undefined?v:this.format(v,spec||'')))
        last=match.index+token.length
      }
      return this.str(out+s.slice(last))
    })
  }
}
export function createRun(program,options={}) {
  const m=new Machine(options)
  let task=m.block(program,m.global), status='running'
  return {
    get waitFor() { return m.waitFor },
    get error() { return m.error },
    get line() { return m.line },
    inspect() { return m.inspect() },
    wake() { m.waitFor=null; if(status==='waiting') status='running' },
    has(name) { return m.global.vars.has(name) },
    callable(name) { return m.global.vars.get(name) instanceof Callable },
    get(name) { if (m.global.vars.has(name)) return m.plain(m.global.vars.get(name)) },
    call(name,args=[]) {
      if (status!=='done') throw new Error('run must be done before call()')
      task=(function*(){ yield* m.invoke(m.global.get(name),args.map(x=>m.fromJS(x))) })()
      status='running'
    },
    step(n=1) {
      if (status!=='running') return status
      try {
        for (let i=0;i<n;i++) {
          if (task.next().done) return status='done'
          if (m.waitFor!==null) return status='waiting'
        }
      } catch (err) {
        const f=m.fault(err)
        m.error={line:f.line||m.line,message:String(f)}
        if (f.values&&Object.keys(f.values).length) m.error.values=f.values
        status='error'
      }
      return status
    }
  }
}
// Parse a plot once. All samples share one step allowance and a read-only math namespace.
export function calculator(expression){
  const parser=new Parser(expression.trim()),ast=parser.sequence()
  parser.need('\n');parser.need('EOF')
  const m=new Machine({limits:{collection:256,string:1024,depth:20}}),math=m.modules.get('math')
  m.global.set('math',math)
  for(const [name,value] of math.fields)m.global.set(name,value)
  const plot=/\bx\b/.test(expression),samples=[]
  let left=12000,issue
  for(let i=0;i<=(plot?120:0);i++){
    const x=i/6-10
    m.global.set('x',new Float(x))
    const task=m.expr(ast,m.global)
    try{
      while(left-->0){
        const r=task.next()
        if(m.waitFor!==null)throw Error('Cannot sleep in a calculation.')
        if(!r.done)continue
        const value=num(r.value)
        if(!plot)return {answer:String(value)}
        if(Number.isFinite(value))samples.push([x,value])
        break
      }
    }catch(e){issue=e}
    if(left<=0)throw Error('Calculation too complex.')
  }
  if(samples.length<2)throw issue||Error('No numeric values on -10 to 10.')
  return {samples}
}
export function evaluate(expression,vars={}) {
  try {
    const p=new Parser(expression.trim()), value=p.sequence()
    p.need('\n'); p.need('EOF')
    const m=new Machine({})
    for (const [k,v] of Object.entries(vars)) m.global.set(k,m.fromJS(v))
    const task=m.expr(value,m.global)
    for (let i=0;i<100000;i++) {
      const result=task.next()
      if (result.done) return m.plain(result.value)
      if (m.waitFor!==null) return {error:'RuntimeError: cannot sleep in an expression'}
    }
    return {error:'RuntimeError: step limit exceeded'}
  } catch (e) { return {error:e instanceof Fault?String(e):'RuntimeError: invalid expression'} }
}

