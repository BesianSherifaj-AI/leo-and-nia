import {installLibrary} from './code-library.js'
import {percent} from './code-percent.js'
// A small Python interpreter. Source text becomes data, never host code.
class Fault extends Error {
  constructor(kind, message, line) {
    super(message)
    this.kind = kind
    this.line = line
  }
  toString() { return this.kind + (this.message ? ': ' + this.message : '') }
}
function fail(kind,message,line,hint) {
  const err=new Fault(kind,message,line)
  if (hint) err.hint=hint
  throw err
}
// Only quote names the interpreter can actually resolve. One insertion,
// deletion, substitution or transposition is enough to suggest a spelling.
const sheetWords=new Set(['stand','wire','fit','power','mount'])
function nearby(name,sources,visible) {
  if (!isStr(name)||name.length<2||name.length>64||blocked.has(name)) return
  let checked=0
  for (const source of sources) if (source) for (const key of source.keys()) {
    if (++checked>512) return
    if (!isStr(key)||key===name||blocked.has(key)||key.startsWith('__')||Math.abs(key.length-name.length)>1) continue
    let i=0
    while (key[i]===name[i]&&i<key.length) i++
    if (key.length===name.length?
      key.slice(i+1)===name.slice(i+1)||key[i]===name[i+1]&&key[i+1]===name[i]&&key.slice(i+2)===name.slice(i+2):
      key.length>name.length?key.slice(i+1)===name.slice(i):name.slice(i+1)===key.slice(i))
      if (!visible||visible(key)) return 'A similar available name is '+JSON.stringify(key)+'.'
  }
}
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
    const prefix = /^[frb]{1,2}(?=['"])/i.exec(s.slice(i,i+3))?.[0].toLowerCase() || ''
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
      emit('STRING',prefix.includes('f')?'format':prefix.includes('b')?'bytes':'string',n)
      tokens.at(-1).value = value
      continue
    }
    word.lastIndex = number.lastIndex = i
    const id = word.exec(s), num = id ? null : number.exec(s)
    if (id || num) {
      const value = (id || num)[0]
      emit(value,id?'id':'number'); i += value.length; continue
    }
    const op = /^(?:\*\*=|\/\/=|<<=|>>=|==|!=|<=|>=|[-+*/%&|^]=|\/\/|\*\*|<<|>>|->|:=|[@+\-*/%&|^~=<>()\[\]{}:;,.])/.exec(s.slice(i,i+3))?.[0]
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
  need(v) {
    if (this.eat(v)) return
    if (v !== '\n') syntax(this.t.line,"expected '" + v + "'")
    // The command was complete, and something else follows on the same line.
    const show = t => t.kind === 'string' ? '"' + t.value + '"' : String(t.v), last = this.tokens[this.i-1], rest = []
    for (let i = this.i; this.tokens[i] && this.tokens[i].kind !== 'layout'; i++) rest.push(this.tokens[i])
    const at = "invalid syntax at '" + show(this.t).slice(0,40) + "'"
    if (last?.kind === 'id' && !reserved.has(last.v) && rest.length && rest.length < 13 && rest.every(t => ['number','string'].includes(t.kind)))
      syntax(this.t.line,at + '. A function is called with round brackets and commas: ' + last.v + '(' + rest.map(show).join(', ') + ')')
    syntax(this.t.line,at + (this.t.kind === 'id' ? '. A new command needs its own line, or ; before it' : '. The command should end before it'))
  }
  id() {
    if (this.t.kind !== 'id' || reserved.has(this.v)) syntax(this.t.line)
    return this.tokens[this.i++].v
  }
  end() { return this.at('\n') || this.at(';') || this.at('EOF') }
  block() {
    const body = []
    while (!this.at('EOF') && !this.at('DEDENT')) {
      if (this.at('INDENT')) fail('IndentationError','unexpected indent',this.t.line)
      if (this.at('@')) {
        const decorators=[]
        while (this.eat('@')) { decorators.push(this.expr()); this.need('\n') }
        if (!this.at('def')&&!this.at('class')) syntax(this.t.line)
        body.push({...this.compound(),decorators})
      } else if (['if','for','while','def','class','try','with'].includes(this.v)||
          this.v==='match'&&!['=','.',':','[','+='].includes(this.tokens[this.i+1].v)&&this.matchHeader()) body.push(this.compound())
      else body.push(...this.simpleLine())
    }
    return body
  }
  matchHeader() {
    for (let j=this.i;this.tokens[j]?.v!=='\n'&&this.tokens[j];j++) if (this.tokens[j].v===':'&&this.tokens[j+1].v==='\n') return true
    return false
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
      if (this.eat('/')) {
        if (!params.length||star||params[0].only) syntax(this.t.line)
        for (const p of params) p.only=true
        if (!this.eat(',')) break
        continue
      }
      const keywords = this.eat('**')
      const rest = !keywords && this.eat('*')
      if (rest && star) syntax(this.t.line)
      if (rest && this.eat(',')) {
        if (this.at(stop)||this.at('**')) syntax(this.t.line,'named arguments must follow bare *')
        star=true
        continue
      }
      if (this.t.kind==='id'&&reserved.has(this.v)) syntax(this.t.line,"'"+this.v+"' is a reserved word and cannot be a parameter name")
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
      const loops = this.loops, functions = this.functions, owner=this.owner
      this.owner=a
      this.loops = 0; this.functions = k==='def' ? functions+1 : 0
      a.body = this.suite()
      this.loops = loops; this.functions = functions; this.owner=owner
      return a
    }
    if (k==='with') {
      const paren=this.eat('(')
      let last=a
      for (;;) {
        last.value=this.expr()
        if (this.eat('as')) { last.target=this.item(4); this.validate(last.target) }
        if (!this.eat(',')||this.at(')')) break
        const inner=node('with',this.t.line)
        last.body=[inner]; last=inner
      }
      if (paren) this.need(')')
      last.body=this.suite()
      return a
    }
    if (k==='match') {
      a.value=this.sequence(); this.need(':'); this.need('\n'); this.need('INDENT')
      a.cases=[]
      while (this.v==='case') {
        this.i++
        const items=[this.item(1)]
        while (this.eat(',')&&!this.at(':')&&!this.at('if')) items.push(this.item(1))
        const pattern=items.length===1?items[0]:node('tuple',line,{items})
        const alias=this.eat('as')?this.id():null
        const guard=this.eat('if')?this.expr():null
        a.cases.push({pattern,alias,guard,body:this.suite()})
      }
      this.need('DEDENT')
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
    if (this.eat('yield')) {
      if (!this.functions) syntax(line,"'yield' outside function")
      this.owner.generator=true
      a.from=this.eat('from')
      if (!this.end()) a.value=this.sequence()
      return a
    }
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
        const paren=k==='from'&&this.eat('(')
        if (k==='from'&&this.eat('*')) { a.all=true; return a }
        do {
          const name = this.id(), alias = (k==='from'||k==='import') && this.eat('as') ? this.id() : name
          a.names.push([name,alias])
        } while (this.eat(',')&&!this.at(')'))
        if (paren) this.need(')')
      }
      return a
    }
    let value = this.sequence()
    if (this.eat(':')) {
      this.validate(value,true)
      this.expr()
      if (this.owner?.k==='class'&&value.k==='id') (this.owner.annotations??=[]).push(value.name)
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
    if (this.eat('yield')) {
      if (!this.functions) syntax(line,"'yield' outside function")
      this.owner.generator=true
      const from=this.eat('from')
      return node('suspend',line,{from,value:this.end()||this.at(')')?null:this.expr()})
    }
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
    if (!p&&this.eat(':=')) {
      if (a.k!=='id') syntax(line)
      return node('walrus',line,{name:a.name,value:this.expr()})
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
      const float=!/^0[xbo]/i.test(raw) && /[.eE]/.test(raw)
      if (!float&&raw.length>15000) fail('OverflowError','integer exceeds size limit',line)
      a = node('number',line,{value:float||Number.isSafeInteger(+raw)?+raw:wide(BigInt(raw)),float})
    } else if (kind==='bytes') {
      this.i++
      a=node('bytes',line,{value:this.tokens[this.i-1].value})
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
        if (!spread && this.at('for')) a = this.comp(k==='tuple'?'generator':k,items[0],line)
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
          if (this.t.kind==='id' && this.tokens[this.i+1].v==='=') {
            if (reserved.has(this.v)) syntax(this.t.line,"'"+this.v+"' is a reserved word and cannot be a keyword argument name")
            key=this.id(); this.i++
          }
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
class DictView {
  constructor(map,mode) { this.map=map; this.mode=mode; this.keysView=mode!=='values' }
  *[Symbol.iterator]() {
    const n=this.map.size
    for (const [k,v] of this.map) {
      if (n!==this.map.size) fail('RuntimeError','dictionary changed size during iteration')
      yield this.mode==='items'?Tuple.of(k,v):this.mode==='values'?v:k
    }
  }
}
class Produced { constructor(value) { this.value=value } }
class Cursor {
  constructor(machine,advance) { this.machine=machine; this.advance=advance }
  [Symbol.iterator]() { return this }
  next() { this.machine.charge(); return this.machine.sync(this.advance()) }
}
class Descriptor {
  constructor(mode,value,setter) { Object.assign(this,{mode,value,setter}) }
}
function byte(v) { const n=intArg(v); if (n<0||n>255) valueError('byte must be in range(0, 256)'); return n }
class Bytes extends Array {
  constructor(data=[],mutable=false) { super(); this.mutable=mutable; for (const n of data) this.push(n) }
  static get [Symbol.species]() { return Array }
}
const unsupported=new Namespace('NotImplemented')
const operators=new Map(Object.entries({'+':'add','-':'sub','*':'mul','/':'truediv','//':'floordiv','%':'mod','**':'pow','|':'or','&':'and','^':'xor','<<':'lshift','>>':'rshift'}))
const relations=new Map(Object.entries({'==':['eq','eq'],'!=':['ne','ne'],'<':['lt','gt'],'>':['gt','lt'],'<=':['le','ge'],'>=':['ge','le']}))
const blocked=new Set(['constructor','prototype','__proto__','__class__','__globals__','__subclasses__'])
class Instance { constructor(cls,machine) { this.machine=machine; this.cls=cls; this.fields=new Map() } }
class Jump { constructor(k,value) { this.k=k; this.value=value } }
// 4,300 decimal digits, including intermediate powers and shifted values.
const intLimit=10n**4300n
function wide(n) {
  if (n>=intLimit||n<=-intLimit) fail('OverflowError','integer exceeds 4300 digits')
  return n<=Number.MAX_SAFE_INTEGER&&n>=Number.MIN_SAFE_INTEGER?Number(n):n
}
function exact(x) {
  if (typeof x==='bigint') return x
  return BigInt(intArg(x))
}
function ratio(a,b) {
  if (!b) fail('ZeroDivisionError','division by zero')
  if (!a) return b<0?-0:0
  const neg=(a<0)!==(b<0)
  if (a<0) a=-a
  if (b<0) b=-b
  let exp=a.toString(2).length-b.toString(2).length
  if ((exp>=0?a<b<<BigInt(exp):a<<BigInt(-exp)<b)) exp--
  if (exp>1023) fail('OverflowError','integer division result too large for a float')
  const scale=Math.max(-1074,exp-52)
  if (scale>0) b<<=BigInt(scale)
  else a<<=BigInt(-scale)
  let q=a/b
  const twice=2n*(a%b)
  if (twice>b||twice===b&&q%2n) q++
  return (neg?-1:1)*Number(q)*2**scale
}
function bigOp(a,op,b) {
  const x=exact(a), y=exact(b)
  if (op==='/') return new Float(ratio(x,y))
  if (op==='**') {
    if (y<0) {
      if (!x) fail('ZeroDivisionError','0.0 cannot be raised to a negative power')
      return new Float(Number(x)**Number(y))
    }
    if (x===1n||x===-1n||x===0n) return !y?1:x===-1n&&!(y%2n)?1:Number(x)
    if (y>14300n||BigInt((x<0?-x:x).toString(2).length-1)*y>14300n) fail('OverflowError','power exceeds integer limit')
    return wide(x**y)
  }
  if (op==='<<'||op==='>>') {
    if (y<0) valueError('negative shift count')
    if (op==='<<'&&y>14300n&&x) fail('OverflowError','shift exceeds integer limit')
    return wide(op==='<<'?x<<y:x>>y)
  }
  if (op==='//'||op==='%') {
    if (!y) fail('ZeroDivisionError',op==='%'?'integer modulo by zero':'integer division or modulo by zero')
    const rem=x%y, adjust=rem!==0n&&(x<0)!==(y<0)
    return wide(op==='//'?x/y-(adjust?1n:0n):adjust?rem+y:rem)
  }
  return wide(op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:op==='&'?x&y:op==='|'?x|y:x^y)
}
const isStr = x=>typeof x==='string', isNum = x=>typeof x==='bigint'||typeof x==='number'||typeof x==='boolean'||x instanceof Float
const seq = x=>Array.isArray(x)||isStr(x)
const kind = x=>x instanceof DictView?'dict_'+x.mode:x===null?'NoneType':typeof x==='boolean'?'bool':typeof x==='number'||typeof x==='bigint'?'int':isStr(x)?'str':
  x instanceof Float?'float':x instanceof Bytes?x.mutable?'bytearray':'bytes':x instanceof Cursor?'generator':x instanceof Tuple?'tuple':Array.isArray(x)?'list':x instanceof Map?'dict':x instanceof Set?'set':
  x instanceof Span?'range':x instanceof Slice?'slice':x instanceof Instance?x.cls.name:x instanceof Klass?'type':x instanceof Callable?x.kind:x instanceof Fault?x.kind:'module'
function typeError(msg) { fail('TypeError',msg) }
function valueError(msg) { fail('ValueError',msg) }
function integer(n) {
  if (typeof n==='bigint') return wide(n)
  if (!Number.isSafeInteger(n)) fail('OverflowError','integer exceeds the safe integer range')
  return n || 0
}
function intArg(x) {
  if (typeof x==='bigint') fail('OverflowError','integer too large for index')
  if (typeof x!=='number' && typeof x!=='boolean') typeError("'" + kind(x) + "' object cannot be interpreted as an integer")
  return integer(+x)
}
function num(x) {
  if (!isNum(x)) typeError('must be real number, not ' + kind(x))
  return Number(x)
}
function truth(x) {
  if (x instanceof DictView) return !!x.map.size
  if (x instanceof Instance) {
    if (x.cls.lookup('__bool__')) {
      const b=x.machine.method(x,'__bool__')
      if (typeof b!=='boolean') typeError('__bool__ should return bool, returned '+kind(b))
      return b
    }
    if (x.cls.lookup('__len__')) return length(x)!==0
  }
  if (x instanceof Map || x instanceof Set) return !!x.size
  if (seq(x)||x instanceof Span) return !!x.length
  return x instanceof Float ? x.n!==0 : !!x
}
function iter(x) {
  if (x instanceof DictView) return x
  if (x instanceof Cursor) return x
  if (x instanceof Instance) return x.machine.iterator(x)
  if (x instanceof Namespace&&x.items) return x.items()
  if (x instanceof Map) return new DictView(x,'keys')
  if (seq(x)||x instanceof Set||x instanceof Span) return x
  typeError("'" + kind(x) + "' object is not iterable")
}
function length(x) {
  if (x instanceof DictView) return x.map.size
  if (x instanceof Instance&&x.cls.lookup('__len__')) {
    const n=intArg(x.machine.method(x,'__len__'))
    if (n<0) valueError('__len__() should return >= 0')
    return n
  }
  if (x instanceof Set || x instanceof Map) return x.size
  if (isStr(x)) return /[\uD800-\uDBFF]/.test(x) ? [...x].length : x.length
  if (Array.isArray(x)||x instanceof Span) return x.length
  typeError("object of type '" + kind(x) + "' has no len()")
}
// Preserve the first key's Python type while looking up equivalent numbers
// (True, 1 and 1.0) and tuples by value. Ordinary string/int keys stay cheap.
const indexes=new WeakMap(), objectIds=new WeakMap(), tupleKeys=new WeakMap()
let nextId=0
function signature(k,m) {
  if (typeof k==='bigint') return 'i'+k
  if (isNum(k)) return +k
  if (k instanceof Tuple) {
    if (tupleKeys.has(k)) return tupleKeys.get(k)
    let out='('
    for (const v of k) {
      const part=signature(v,m)
      out+=typeof part==='number'?'n'+part+';':part.length+':'+part
      if (out.length>1000000) fail('MemoryError','tuple key too large')
    }
    if (m) { m.allocate(stringSlots(out.length)); m.charge((out.length>>5)+1) }
    tupleKeys.set(k,out)
    return out
  }
  if (Array.isArray(k)||k instanceof Map||k instanceof Set) typeError("unhashable type: '"+kind(k)+"'")
  if (isStr(k)) return 's'+k
  if (k===null) return 'None'
  if (!objectIds.has(k)) objectIds.set(k,++nextId)
  return 'o'+objectIds.get(k)
}
function keyOf(x,k,insert=false,m) {
  if (isStr(k)||k===null||x.has(k)) return k
  if (k instanceof Instance&&(k.cls.lookup('__hash__')||k.cls.lookup('__eq__'))) {
    const hash=k.machine.hash(k)
    for (const item of x.keys()) {
      k.machine.charge(24)
      if (item instanceof Instance&&k.machine.hash(item)===hash&&equal(item,k)) return item
    }
    return k
  }
  const sig=signature(k,m)
  if (typeof k!=='bigint'&&isNum(k)&&x.has(+k)) return +k
  if (!(k instanceof Tuple)&&!isNum(k)) return k
  let index=indexes.get(x)
  if (!index && (k instanceof Tuple||typeof k!=='number')) {
    index=new Map()
    if (m) { m.allocate(x.size*4); m.charge(x.size>>2) }
    for (const v of x.keys()) if (v instanceof Tuple||isNum(v)) index.set(signature(v,m),v)
    indexes.set(x,index)
  }
  if (index) {
    const old=index.get(sig)
    if (old!==undefined&&x.has(old)) return old
    if (insert && (k instanceof Tuple||typeof k!=='number')) { m?.allocate(4); index.set(sig,k) }
  }
  return k
}
function equal(a,b,seen,m) {
  if (a instanceof Instance||b instanceof Instance) {
    const v=(a instanceof Instance?a:b).machine.relate(a,'==',b)
    if (v!==unsupported) return truth(v)
    return a===b
  }
  if (a===b) return true
  if (isNum(a)&&isNum(b)) return typeof a==='bigint'||typeof b==='bigint'?a==b:+a===+b
  if (kind(a)!==kind(b)) return false
  if (Array.isArray(a)||a instanceof Map) {
    seen ||= new WeakMap()
    if (seen.get(a)?.has(b)) return true
    if (!seen.has(a)) seen.set(a,new WeakSet())
    seen.get(a).add(b)
  }
  if (Array.isArray(a)) {
    if (a.length!==b.length) return false
    m?.charge((a.length>>3)+1)
    return a.every((v,i)=>equal(v,b[i],seen,m))
  }
  if (a instanceof Map || a instanceof Set) {
    if (a.size!==b.size) return false
    m?.charge((a.size>>2)+1)
    for (const k of a.keys()) {
      const key=keyOf(b,k,false,m)
      if (!b.has(key)||a instanceof Map&&!equal(a.get(k),b.get(key),seen,m)) return false
    }
    return true
  }
  return false
}
function contains(x,v,m) {
  if (m) {
    if (Array.isArray(x)||x instanceof DictView) m.charge(length(x)>>3)
    else if (isStr(x)) m.charge(x.length>>5)
  }
  if (x instanceof DictView) {
    if (x.mode==='keys') return contains(x.map,v,m)
    for (const item of x) if (equal(item,v,undefined,m)) return true
    return false
  }
  if (x instanceof Instance&&x.cls.lookup('__contains__')) return truth(x.machine.method(x,'__contains__',[v]))
  if (x instanceof Instance||x instanceof Cursor) {
    for (const item of iter(x)) if (equal(item,v,undefined,m)) return true
    return false
  }
  if (isStr(x)) { if (!isStr(v)) typeError("'in <string>' requires string as left operand"); return x.includes(v) }
  if (x instanceof Map || x instanceof Set) return x.has(keyOf(x,v,false,m))
  if (x instanceof Span) return isNum(v) && (+v-x.start)%x.step===0 && (+v-x.start)/x.step>=0 && (+v-x.start)/x.step<x.length
  if (Array.isArray(x)) return x.some(k=>equal(v,k,undefined,m))
  typeError("argument of type '"+kind(x)+"' is not iterable")
}
function compare(a,op,b,m) {
  if (a instanceof DictView||b instanceof DictView) m?.charge(((a.map?.size||0)+(b.map?.size||0))>>2)
  if (a?.keysView&&relations.has(op)) a=new Set(a)
  if (b?.keysView&&relations.has(op)) b=new Set(b)
  if (op==='is'||op==='is not') return (a===b)===(op==='is')
  if (op==='in'||op==='not in') return contains(b,a,m)===(op==='in')
  if ((a instanceof Instance||b instanceof Instance)&&op!=='==') {
    const v=(a instanceof Instance?a:b).machine.relate(a,op,b)
    if (v!==unsupported) return truth(v)
  }
  if (op==='=='||op==='!=') return equal(a,b,undefined,m)===(op==='==')
  if (a instanceof Set && b instanceof Set) {
    if (op[0]==='>') return compare(b,op.replace('>','<'),a,m)
    m?.charge(a.size>>2)
    return (op==='<'?a.size<b.size:a.size<=b.size) && [...a].every(x=>contains(b,x,m))
  }
  if (Array.isArray(a)&&Array.isArray(b)&&kind(a)===kind(b)) {
    m?.charge((Math.min(a.length,b.length)>>3)+1)
    for (let i=0;i<Math.min(a.length,b.length);i++) if (!equal(a[i],b[i],undefined,m)) return compare(a[i],op,b[i],m)
    a=a.length; b=b.length
  } else if (isNum(a)&&isNum(b)) { if(typeof a!=='bigint') a=+a; if(typeof b!=='bigint') b=+b }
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
  if (Object.is(n,-0)) return '-0.0'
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
  constructor(parent=null,cls=false,prepared) {
    this.parent=parent; this.cls=cls; this.vars=new Map()
    this.links=prepared?.links??new Map(); this.locals=prepared?.locals??new Set()
  }
  get(name) {
    const env=this.links.get(name)
    if (env) return env.get(name)
    if (this.vars.has(name)) return this.vars.get(name)
    if (this.locals.has(name)) fail('UnboundLocalError',"'"+name+"' is read before assignment. Initialize it here or declare global "+name+" to change the outer value.")
    if (this.parent) return this.parent.get(name)
    if (['input','exec','globals','locals','__import__','breakpoint','compile','memoryview'].includes(name))
      fail('NameError',"This computer's Python cannot do "+name+" yet.")
    const err=new Fault('NameError',"name '"+name+"' is not defined")
    err.missing=name
    throw err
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

// One slot allows roughly 16 bytes. Maps, closures and big integers cost
// multiple slots. Charge before bulk allocations, never after a desktop tick.
const emptyKeywords=new Map()
const memorySlots=4000000
const memoryMessage='program memory limit reached (4 million value slots, about 64 MB)'
const stringSlots=n=>4+Math.ceil(n/8)
const slotsForInt=x=>4+Math.ceil(x.toString(16).length/32)
class Machine {
  constructor({api={},print=()=>{},random=Math.random,now,limits={},synchronous=false,checkName}) {
    this.checkName=checkName
    this.synchronous=synchronous
    this.notices=new Set()
    this.debt=0
    this.allocated=0; this.retained=0; this.frames=0
    this.stop=null
    this.loop=null; this.loopCounts=new Map()
    // Standalone calculators retain legacy display and eager argument validation.
    // The desk supplies a world clock and runs Python programs.
    this.standalone=!now
    // Time zero is the first representable instant of a newly created world.
    this.clock=()=>now?Number(now())||Number.EPSILON:0
    this.maxStr=limits.string??limits.strings??limits.maxString??limits.maxStringLength??100000
    this.maxItems=limits.collection??limits.collections??limits.items??limits.maxCollection??limits.maxCollectionSize??50000
    this.maxDepth=limits.recursion??limits.depth??limits.maxDepth??200
    this.depth=0; this.line=1; this.print=print; this.random=random
    this.builtin=new Env(); this.global=new Env(this.builtin)
    this.modules=new Map(); this.error=null; this.waitFor=null
    this.install()
    this.global.set('__name__','__main__')
    const wrap=(name,f)=>{
      const wrapper=new Callable(name,(args,kw)=>{
        const values=args.map(v=>v===null||typeof v==='number'||isStr(v)||typeof v==='boolean'?v:v instanceof Float?+v:this.plain(v))
        const result=f(values,kw.size?Object.fromEntries([...kw].map(([k,v])=>[k,this.plain(v)])):{},{line:this.line})
        if (result && typeof result==='object' && Object.hasOwn(result,'wait')) return this.pause(result.wait)
        return this.fromJS(result)
      })
      wrapper.api=true
      return wrapper
    }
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
      const clock=now?new Callable('time',()=>new Float(this.clock())):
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
      if (v instanceof DictView) return '<'+kind(v)+' '+v.map.size+'>'
      return this.text(v,true).slice(0,96)
    }
    const entries=new Map()
    for (const scope of env&&env!==this.global?[env,this.global]:[this.global]) {
      let scanned=0
      for (const [k,v] of scope.vars) {
        if (++scanned>64||entries.size>=12) break
        if (scope===this.global&&env!==this.global&&env?.locals.has(k)&&!env.links.has(k)) continue
        if (k==='__name__'||entries.has(k)||v instanceof Callable||v instanceof Namespace||k.length>64) continue
        const value=brief(v)
        entries.set(k,value.length>96?value.slice(0,95)+'…':value)
      }
    }
    return Object.fromEntries(entries)
  }
  notice(key,fact) {
    if (!this.notices.has(key)) { this.notices.add(key); this.print('Note: '+fact+'\n') }
  }
  exhausted() {
    this.stop??=new Fault('MemoryError',memoryMessage,this.line)
    throw this.stop
  }
  allocate(n) {
    this.allocated+=n
    if (this.allocated+this.retained>memorySlots) this.exhausted()
  }
  bulk(n,string=false) {
    this.size(n,string)
    const slots=string?stringSlots(n):n+5
    this.allocate(slots)
    if (slots>=16) this.charge(Math.floor(slots/16))
    return n
  }
  // Reclaim temporary allocations only at completed frame boundaries, when
  // there are no active execution frames. Visit aliases and cycles just once.
  *inventory() {
    let count=0,work=0
    const seen=new Set(), roots=[this.global,this.object,this.ids,this.openFiles]
    function* tail(row,i) { for (;i<row.length;i++) yield row[i] }
    const stack=[roots.values()]
    while (stack.length) {
      if (++work===1024) { work=0; yield }
      const next=stack.at(-1).next()
      if (next.done) { stack.pop(); continue }
      const x=next.value
      if (isStr(x)) count+=stringSlots(x.length)
      else if (typeof x==='bigint') count+=slotsForInt(x)
      else if (x&&typeof x==='object'&&!seen.has(x)) {
        seen.add(x)
        if (Array.isArray(x)) {
          count+=5+x.length
          if (tupleKeys.has(x)) count+=stringSlots(tupleKeys.get(x).length)
          if (!(x instanceof Bytes)) {
            // Scan dense scalar rows in batches, without allocating four
            // million iterator results or pushing an entire row onto the stack.
            let i=0
            while (i<x.length) {
              const value=x[i]
              if (value!==null&&typeof value!=='number'&&typeof value!=='boolean') break
              if (++work===1024) { work=0; yield }
              i++
            }
            if (i<x.length) {
              if (!i) stack.push(x.values())
              else stack.push(tail(x,i))
            }
          }
        } else if (x instanceof Map||x instanceof Set) {
          count+=14+x.size*(x instanceof Map?6:4)+(indexes.get(x)?.size||0)*4
          stack.push(x.values())
          if (x instanceof Map) stack.push(x.keys())
        } else if (x instanceof Env) {
          count+=24
          stack.push([x.vars,x.parent===this.builtin?null:x.parent].values())
        } else if (x instanceof Instance) {
          count+=12
          stack.push([x.cls,x.a,x.b].values())
        } else if (x instanceof Namespace) {
          count+=18
          if (x instanceof Klass) stack.push([x.base].values())
        } else if (x instanceof Descriptor) {
          count+=8; stack.push([x.value,x.setter,x.deleter].values())
        } else if (x instanceof DictView) {
          count+=8; stack.push([x.map].values())
        } else if (x instanceof Slice) {
          count+=8; stack.push([x.start,x.stop,x.step].values())
        } else if (x instanceof Fault) {
          count+=60; stack.push([x.args,x.cls,x.message,x.result].values())
        } else if (x instanceof SuperRef) {
          count+=8; stack.push([x.obj,x.base].values())
        } else count+=x instanceof Cursor?96:x instanceof Callable?28:6
        if (x.fields) stack.push([x.fields].values())
        if (x.roots) stack.push(x.roots.values())
        if (x.held) count+=x.held
      }
      if (count>memorySlots) this.exhausted()
    }
    this.retained=count; this.allocated=0
  }
  size(n,string=false) {
    const limit=string?this.maxStr:this.maxItems
    if (n>limit) fail('MemoryError',(string?'string':'collection')+' exceeds limit of '+limit)
    return n
  }
  str(s) { this.size(s.length,true); return s }
  push(x,v) {
    this.size(x.length+1); this.allocate(1)
    if ((x.length&15)===15) this.charge()
    x.push(v)
  }
  remove(x,k) {
    if (!x.delete(k)) return false
    if (indexes.has(x)) indexes.get(x).delete(signature(k,this))
    return true
  }
  put(x,k,v) {
    k=keyOf(x,k,true,this)
    if (!x.has(k)) {
      this.size(x.size+1)
      this.allocate(x instanceof Set?4:6)
      if ((x.size&3)===3) this.charge()
    }
    if (x instanceof Set) x.add(k); else x.set(k,v)
  }
  array(x) {
    if (x instanceof Cursor||x instanceof Instance||x instanceof Namespace) {
      const a=[]
      for (const v of iter(x)) this.push(a,v)
      return a
    }
    const n=this.bulk(length(x))
    if (x instanceof DictView&&x.mode==='items') { this.allocate(n*7); this.charge(3*n) }
    return Array.from(iter(x))
  }
  // Synchronous hooks (e.g. a comparison inside a native sort) owe the
  // enclosing continuation every step they use. Bound even one such call.
  charge(n=1) {
    this.debt+=n
    if (this.debt>50000) {
      this.stop??=new Fault('RuntimeError','operation exceeds the limit of 50000 uninterrupted steps',this.line)
      throw this.stop
    }
  }
  sync(task) {
    for (;;) {
      const n=task.next()
      if (n.done) return n.value
      this.charge()
      if (this.waitFor!==null) { this.waitFor=null; fail('RuntimeError',"This computer's Python cannot do sleep inside a synchronous callback yet") }
    }
  }
  call(f,args=[],kw=new Map()) { return this.sync(this.invoke(f,args,kw)) }
  method(x,name,args=[]) { return this.call(this.attr(x,name),args) }
  relate(a,op,b) {
    const names=relations.get(op)
    if (names) for (const [obj,other,name] of [[a,b,names[0]],[b,a,names[1]]]) {
      const key='__'+name+'__'
      if (obj instanceof Instance&&obj.cls.lookup(key)) {
        const v=this.method(obj,key,[other])
        if (v!==unsupported) return v
      }
    }
    return unsupported
  }
  numericProtocol(x,names) {
    if (!(x instanceof Instance)) return x
    for (const name of names) if (x.cls.lookup(name)) {
      const v=this.method(x,name)
      if (name==='__float__'?!(v instanceof Float):!['int','bool'].includes(kind(v)))
        typeError(name+' returned non-'+(name==='__float__'?'float':'int')+' (type '+kind(v)+')')
      return v
    }
    return x
  }
  hash(x) {
    if (x instanceof Instance) {
      if (x.cls.lookup('__hash__')) {
        const h=this.method(x,'__hash__')
        if (!['int','bool'].includes(kind(h))) typeError('__hash__ method should return an integer')
        return h===-1?-2:h
      }
      if (x.cls.lookup('__eq__')) typeError("unhashable type: '"+kind(x)+"'")
    }
    if (isNum(x)&&!(x instanceof Float)) {
      const h=Number(exact(x)%2305843009213693951n)
      return h===-1?-2:wide(exact(x)%2305843009213693951n)
    }
    let h=0
    this.notice('hash','This computer uses its own hash values for text, tuples and objects.')
    const key=String(signature(x,this))
    this.charge(key.length>>2)
    for (const c of key) h=(Math.imul(h,31)+c.codePointAt(0))|0
    return h===-1?-2:h
  }
  generator(task,roots=[]) {
    this.allocate(96)
    const m=this
    let frame,active,depth=0,running=false
    const pending=[]
    const cursor=new Cursor(this,function*(sent,closing=false){
      if (running) valueError('generator already executing')
      const outer=[m.frame,m.active,m.depth,m.line,m.loop,m.suspended]
      m.suspended=pending
      running=true; m.frame=frame; m.active=active; m.depth+=depth
      try {
        for (;;) {
          const n=closing?task.return():task.next(sent); sent=undefined; closing=false
          if (n.done) return n
          if (n.value instanceof Produced) {
            m.charge(4)
            return {value:n.value.value,done:false}
          }
          yield
        }
      } finally {
        frame=m.frame; active=m.active; depth=m.depth-outer[2]
        ;[m.frame,m.active,m.depth,m.line,m.loop,m.suspended]=outer
        running=false
      }
    })
    cursor.roots=[roots,pending]
    cursor.close=function*(){
      const n=yield* cursor.advance(undefined,true)
      if (!n.done) fail('RuntimeError','generator ignored GeneratorExit')
      return null
    }
    return cursor
  }
  *pull(it) {
    if (it instanceof Cursor) return yield* it.advance()
    return it.next()
  }
  iterator(x,direct=false) {
    const m=this
    if (x instanceof Cursor) return x
    if (x instanceof Instance) {
      const obj=!direct&&x.cls.lookup('__iter__')?this.method(x,'__iter__'):x
      if (obj instanceof Cursor) return obj
      const byIndex=obj===x&&!obj.cls.lookup('__next__')&&obj.cls.lookup('__getitem__')
      if (!(obj instanceof Instance)||!byIndex&&!obj.cls.lookup('__next__')) typeError("'"+kind(x)+"' object is not iterable")
      let i=0,done=false
      const cursor=new Cursor(this,function*(){
        if (!done) try {
          const value=yield* m.invoke(m.attr(obj,byIndex?'__getitem__':'__next__'),byIndex?[i++]:[])
          return {value,done:false}
        } catch (err) {
          if (err.kind!=='StopIteration'&&!(byIndex&&err.kind==='IndexError')) throw err
          done=true
        }
        return {done:true}
      })
      cursor.roots=[obj]
      return cursor
    }
    const it=iter(x)[Symbol.iterator]()
    const cursor=new Cursor(this,function*(){ return it.next() })
    cursor.roots=[x]
    return cursor
  }
  module(name) {
    if (!this.modules.has(name)&&!this.library) {
      this.library=true
      installLibrary(this,{Callable,Namespace,Instance,Klass,Float,Tuple,Cursor,Produced,Bytes,Slice,Span,kind,iter,length,truth,intArg,wide,exact,num,fail,typeError,valueError,unsupported,
        compare:(a,op,b)=>compare(a,op,b,this), equal:(a,b)=>equal(a,b,undefined,this),
        keyOf:(x,k,add)=>keyOf(x,k,add,this), signature:k=>signature(k,this)})
    }
    return this.modules.get(name)
  }
  missing(name) {
    fail('ModuleNotFoundError',"This computer's Python cannot do "+name+" yet. "+(name==='threading'?'Use frame(dt) for continuous work.':'Available: '+[...this.modules.keys()].join(', ')))
  }
  exceptionClass(t) {
    const cls=new Klass(t.name,new Map(),this.object)
    cls.exception=true
    return cls
  }
  *pattern(p,x,names,e) {
    yield
    if (p.k==='id') { if (p.name!=='_') names.set(p.name,x); return true }
    if (p.k==='binary'&&p.op==='|') {
      const temp=new Map(names)
      if (!(yield* this.pattern(p.a,x,temp,e))) return yield* this.pattern(p.b,x,names,e)
      for (const [k,v] of temp) names.set(k,v)
      return true
    }
    if (p.k==='list'||p.k==='tuple') {
      if (!Array.isArray(x)&&!(x instanceof Span)) return false
      const items=p.items, star=items.findIndex(v=>v.k==='star'), extra=x.length-items.length
      if (star<0?extra!==0:extra< -1) return false
      for (let i=0;i<items.length;i++) {
        const v=i===star?this.sub(x,new Slice(i,i+extra+1,1)):this.sub(x,star>=0&&i>star?i+extra:i)
        if (!(yield* this.pattern(i===star?items[i].value:items[i],v,names,e))) return false
      }
      return true
    }
    if (p.k==='const') return p.value===x
    return equal(yield* this.expr(p,e),x,undefined,this)
  }
  fromJS(x) {
    if (x==null) return null
    if (isStr(x)) return this.str(x)
    if (typeof x==='number') return Number.isInteger(x)?integer(x):new Float(x)
    if (typeof x==='boolean') return x
    if (Array.isArray(x)) { this.bulk(x.length); return Array.from(x,v=>this.fromJS(v)) }
    if (typeof x==='object') {
      const m=new Map()
      for (const [k,v] of Object.entries(x)) this.put(m,this.str(k),this.fromJS(v))
      return m
    }
    typeError('unsupported host value')
  }
  plain(x,budget={n:0,seen:new Map()}) {
    if ((budget.n&15)===15) this.charge(2)
    if (++budget.n>this.maxItems*3+1) fail('MemoryError','value too large to export')
    if (typeof x==='bigint') return this.str(String(x))
    if (x instanceof Float) return +x
    if (x===null||isNum(x)||isStr(x)) return x
    if (budget.seen.has(x)) return budget.seen.get(x)
    if (x instanceof Map||x instanceof Instance) {
      const data=x instanceof Instance?x.fields:x
      this.allocate(data.size*6)
      const out={}
      budget.seen.set(x,out)
      for (const [k,v] of data) Object.defineProperty(out,this.text(k),{
        value:this.plain(v,budget),writable:true,enumerable:true,configurable:true
      })
      return out
    }
    if (Array.isArray(x)||x instanceof Set||x instanceof Span||x instanceof DictView) {
      this.bulk(length(x))
      const out=[]
      budget.seen.set(x,out)
      for (const v of x) out.push(this.plain(v,budget))
      return out
    }
    return this.text(x)
  }
  text(x,repr=false,seen=new Set()) {
    if (x==null) return 'None'
    if (typeof x==='boolean') return x?'True':'False'
    if (isStr(x)) return repr?this.str(quoted(x)):x
    if (x instanceof Float) return floatText(this.standalone&&Object.is(+x,-0)?0:+x)
    if (typeof x==='number'||typeof x==='bigint') return String(x)
    if (x instanceof Fault) return x.message.replace(/ \(index -?\d+, length \d+\)$/,'')
    if (x instanceof Span) return 'range('+x.start+', '+x.stop+(x.step===1?'':', '+x.step)+')'
    if (x instanceof Slice) return 'slice('+[x.start,x.stop,x.step].map(v=>this.text(v,true,seen)).join(', ')+')'
    if (x instanceof SuperRef) return '<super>'
    if (x instanceof Callable || x instanceof Klass) return x.kind==='type'||x instanceof Klass?"<class '"+x.name+"'>":'<function '+x.name+'>'
    if (x instanceof Bytes) {
      this.charge(x.length>>2)
      const raw=String.fromCharCode(...x), q=raw.includes("'")&&!raw.includes('"')?'"':"'"
      let out='b'+q
      for (const b of x) {
        const c=String.fromCharCode(b)
        out=this.str(out+(c===q||c==='\\'?'\\'+c:b===9?'\\t':b===10?'\\n':b===13?'\\r':b<32||b>=127?'\\x'+b.toString(16).padStart(2,'0'):c))
      }
      return this.str(x.mutable?'bytearray('+out+q+')':out+q)
    }
    if (x instanceof DictView) return this.str(kind(x)+'('+this.text(this.array(x),true,seen)+')')
    if (x instanceof Cursor) return '<generator object>'
    if (x instanceof Descriptor) return '<'+x.mode+' object>'
    if (x instanceof Instance) {
      const name=!repr&&x.cls.lookup('__str__')?'__str__':'__repr__'
      if (x.cls.lookup(name)) {
        const s=this.method(x,name)
        if (!isStr(s)) typeError(name+' returned non-string')
        return this.str(s)
      }
      return '<'+x.cls.name+' object>'
    }
    if ((x instanceof Map||Array.isArray(x))&&x.represent) {
      if (seen.has(x)) return '[...]'
      seen.add(x)
      try { return x.represent(seen) } finally { seen.delete(x) }
    }
    if (x instanceof Namespace) return "<module '"+x.name+"'>"
    if (!(Array.isArray(x)||x instanceof Map||x instanceof Set)) return '<object>'
    const tuple=x instanceof Tuple, dict=x instanceof Map, set=x instanceof Set
    if (set&&!x.size) return 'set()'
    const [a,b]=tuple?'()':dict||set?'{}':'[]'
    if (seen.has(x)) return a+'...'+b
    seen.add(x)
    let s=a, first=true
    // Small positive integer sets occupy the corresponding hash table slots.
    this.charge((x.size??x.length)>>2)
    const values=set&&x.size<5&&[...x].every(k=>Number.isSafeInteger(k)&&k>=0)?[...x].sort((a,b)=>(a%8)-(b%8)):x
    for (const v of values) {
      if (!first) s+=', '
      first=false
      if (dict) s+=this.text(v[0],true,seen)+': '+this.text(v[1],true,seen)
      else s+=this.text(v,true,seen)
      this.str(s)
    }
    seen.delete(x)
    return this.str(s+(tuple&&x.length===1?',':'')+b)
  }
  render(x,repr=false) { return this.text(x,repr) }
  *display(x) {
    if (x instanceof Instance && x.cls.lookup('__str__')) {
      const s=yield* this.invoke(this.attr(x,'__str__'),[],new Map())
      if (!isStr(s)) typeError('__str__ returned non-string')
      return s
    }
    return this.text(x)
  }
  format(x,spec) {
    if (x instanceof Instance&&x.cls.lookup('__format__')) return this.method(x,'__format__',[spec])
    const m=/^(?:(.)?([<^>=]))?([+ -])?(z)?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([dfFeEgGxXbos%])?$/.exec(spec)
    if (!m) valueError("Invalid format specifier '"+spec+"'")
    let [,fill,align,sign,z,alternate,zero,width,comma,precision,fmt]=m
    width=this.size(+(width||0),true)
    if (+precision>100) valueError('precision too large')
    let s=this.text(x)
    if (isNum(x)) {
      const n=Math.abs(Number(x)), p=precision===undefined?6:+precision
      if (fmt==='s') valueError("Unknown format code 's' for "+kind(x))
      if (typeof x==='bigint'&&(!fmt||'dxXbo'.includes(fmt))) {
        s=(x<0?-x:x).toString(({x:16,X:16,b:2,o:8})[fmt]||10)
        if (fmt==='X') s=s.toUpperCase()
      } else if (!Number.isFinite(n)) s=Number.isNaN(n)?'nan':'inf'
      else if (fmt==='f'||fmt==='F'||fmt==='%') s=fixed(n*(fmt==='%'?100:1),p)+(!p&&alternate?'.':'')+(fmt==='%'?'%':'')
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
      if (comma&&zero&&!align&&!base&&/^\d+$/.test(s)) {
        const target=width-(x<0||sign&&sign!=='-'?1:0)
        s=s.padStart(Math.floor(target*3/4)+1,'0')
      }
      if (comma) {
        if (base&&comma===',') valueError('cannot group non-decimal digits with a comma')
        const size=base?4:3, end=base?s.length:/^\d*/.exec(s)[0].length
        let grouped=s.slice(0,end%size||Math.min(size,end))
        for (let j=grouped.length;j<end;j+=size) grouped+=comma+s.slice(j,j+size)
        s=this.str(grouped+s.slice(end))
      }
      const prefix=(!(z&&Number(s)===0)&&(x<0||Object.is(Number(x),-0))?'-':sign==='+'||sign===' '?sign:'')+(alternate&&base?'0'+fmt:'')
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
    if (typeof a==='number'&&typeof b==='number') {
      if (op==='+'||op==='-'||op==='*') {
        const n=op==='+'?a+b:op==='-'?a-b:a*b
        return Number.isSafeInteger(n)?n||0:bigOp(a,op,b)
      }
      if (b>0&&a>=0) {
        if (op==='%') return a%b
        if (op==='//') return Math.floor(a/b)
      }
    }
    if (a instanceof Map&&a.combine&&b instanceof Map) return a.combine(op,b)
    if (a?.keysView||b?.keysView) {
      if (a?.keysView) { this.allocate(a.map.size*5); this.charge(a.map.size>>1); a=new Set(a) }
      if (b?.keysView) { this.allocate(b.map.size*5); this.charge(b.map.size>>1); b=new Set(b) }
    }
    if (a instanceof Instance||b instanceof Instance) {
      const name=operators.get(op)
      const methods=[[a,b,'__'+name+'__'],[b,a,'__r'+name+'__']]
      if (b instanceof Instance&&a instanceof Instance&&a.cls!==b.cls&&this.matches(b,a.cls)) methods.reverse()
      for (const [obj,other,key] of methods) if (obj instanceof Instance&&obj.cls.lookup(key)) {
        const v=this.method(obj,key,[other])
        if (v!==unsupported) return v
      }
    }
    if (op==='%'&&isStr(a)) {
      const s=percent(this,a,b,{Tuple,Float,Instance,kind,length,isNum,fail,fixed,roundedDigits})
      this.bulk(s.length,true); return s
    }
    if (op==='+' && seq(a) && kind(a)===kind(b)) {
      this.bulk(a.length+b.length,isStr(a)); return a instanceof Bytes?new Bytes(a.concat(b),a.mutable):a.concat(b)
    }
    if (op==='*' && (seq(a)||seq(b))) {
      if (!seq(a)) [a,b]=[b,a]
      const n=Math.max(0,intArg(b))
      this.bulk(a.length*n,isStr(a))
      if (isStr(a)) return a.length?a.repeat(n):''
      const result=a instanceof Tuple?new Tuple(a.length*n):new Array(a.length*n)
      if (a.length===1) result.fill(a[0])
      else for (let i=0;i<result.length;i++) result[i]=a[i%a.length]
      return a instanceof Bytes?new Bytes(result,a.mutable):result
    }
    if (a instanceof Set && b instanceof Set && ['|','&','-','^'].includes(op)) {
      this.charge((a.size+b.size)>>1)
      if (a===b) {
        if (op==='-'||op==='^') return new Set()
        this.allocate(14+4*a.size)
        return new Set(a)
      }
      const result=new Set()
      for (const x of a) if (op==='|'||contains(b,x,this)===(op==='&')) this.put(result,x)
      if (op==='|'||op==='^') for (const x of b) if (!contains(a,x,this)) this.put(result,x)
      return result
    }
    if (a instanceof Map && b instanceof Map && op==='|') {
      this.allocate(6*a.size); this.charge(a.size>>2)
      const result=new Map(a); for (const [k,v] of b) this.put(result,k,v); return result
    }
    if (!isNum(a)||!isNum(b)) typeError("unsupported operand type(s) for "+op+": '"+kind(a)+"' and '"+kind(b)+"'")
    if (!(a instanceof Float||b instanceof Float)&&(typeof a==='bigint'||typeof b==='bigint'||op==='**'||op==='<<'||op==='>>')) {
      const result=bigOp(a,op,b)
      if (typeof result==='bigint') {
        const slots=slotsForInt(result)
        this.allocate(slots); this.charge(slots)
      }
      return result
    }
    const x=Number(a),y=Number(b)
    if (typeof a==='bigint'&&!Number.isFinite(x)||typeof b==='bigint'&&!Number.isFinite(y)) fail('OverflowError','int too large to convert to float')
    if (['&','|','^','<<','>>'].includes(op)) {
      const l=BigInt(intArg(a)), r=BigInt(intArg(b))
      if ((op==='<<'||op==='>>') && y<0) valueError('negative shift count')
      if (op==='<<' && y>53 && x) fail('OverflowError','integer exceeds the safe integer range')
      const z=op==='&'?l&r:op==='|'?l|r:op==='^'?l^r:op==='<<'?l<<r:l>>r
      return typeof a==='boolean'&&typeof b==='boolean'&&op.length===1?!!z:wide(z)
    }
    if (!y && ['/','//','%'].includes(op)) fail('ZeroDivisionError',op==='/'?'division by zero':op==='%'?'integer modulo by zero':'integer division or modulo by zero',undefined,'The right operand of '+op+' evaluated to zero.')
    if (!x && op==='**' && y<0) fail('ZeroDivisionError','0.0 cannot be raised to a negative power')
    const rem=x%y
    const quotient=Math.round((x-rem)/y)-(rem && (rem<0)!==(y<0)?1:0)
    const z=op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:op==='/'?x/y:op==='//'?quotient:
      op==='%'?rem===0?y<0?-0:0:(rem<0)!==(y<0)?rem+y:rem:x**y
    if (Number.isNaN(z)) valueError('math domain error')
    return a instanceof Float||b instanceof Float||op==='/'||op==='**'&&y<0?new Float(z):integer(z)
  }

  sub(x,i) {
    if (x instanceof Instance&&x.cls.lookup('__getitem__')) return this.method(x,'__getitem__',[i])
    if (x instanceof Namespace&&x.sub) return x.sub(i)
    if (x instanceof Map) {
      const key=keyOf(x,i,false,this)
      if (!x.has(key)&&x.missing) return x.missing(i)
      if (!x.has(key)) fail('KeyError',this.text(i,true))
      return x.get(key)
    }
    if (!seq(x)&&!(x instanceof Span)) typeError("'"+kind(x)+"' object is not subscriptable")
    if (isStr(x) && /[\uD800-\uDBFF]/.test(x)) {
      this.allocate(x.length); this.charge(Math.ceil(x.length/4))
      const result=this.sub([...x],i)
      return Array.isArray(result)?result.join(''):result
    }
    if (i instanceof Slice) {
      const span=sliceInfo(i,x.length)
      if (x instanceof Span) return new Span(integer(x.start+span.start*x.step),integer(x.start+span.stop*x.step),integer(x.step*span.step))
      this.bulk(span.length,isStr(x))
      if (isStr(x)) {
        if (span.step===1) return x.slice(span.start,span.start+span.length)
        this.allocate(span.length)
      }
      if (isStr(x)||x instanceof Bytes) this.charge(span.length>>2)
      const result=x instanceof Tuple?new Tuple(span.length):new Array(span.length)
      let j=span.start
      for (let k=0;k<span.length;k++,j+=span.step) result[k]=x[j]
      return isStr(x)?result.join(''):x instanceof Bytes?new Bytes(result,x.mutable):result
    }
    const j=indexOf(x,i)
    return x instanceof Span?integer(x.start+x.step*j):x[j]
  }
  capture(x,name,fn) {
    this.allocate(28)
    const f=new Callable(name,fn)
    f.roots=[x]
    return f
  }
  bound(x,v) {
    this.allocate(28)
    const f=new Callable(v.name,(args,kw)=>v.fn([x,...args],kw))
    f.user=v.user; f.roots=[x,v]
    return f
  }
  attr(x,name) {
    if (!blocked.has(name)) {
      if (x instanceof Namespace&&!(x instanceof Klass)&&x.fields.has(name)) return x.fields.get(name)
      if (x instanceof Cursor&&name==='__next__') return this.capture(x,name,()=>this.invoke(this.builtin.get('next'),[x]))
      if (x instanceof Cursor&&name==='send') return this.capture(x,name,function*([value]){
        const n=yield* x.advance(value)
        if (n.done) fail('StopIteration','')
        return n.value
      })
      if (x instanceof Cursor&&name==='close'&&x.close) return this.capture(x,name,x.close)
      if (x instanceof Descriptor&&['setter','deleter','getter'].includes(name)) return this.capture(x,name,([f])=>{
        const d=new Descriptor('property',name==='getter'?f:x.value,name==='setter'?f:x.setter)
        d.deleter=name==='deleter'?f:x.deleter
        return d
      })
      if (x instanceof Fault&&name==='value') return x.result??null
      if (x instanceof Fault&&name==='args') return x.args||Tuple.of(x.message)
      if (x instanceof Callable&&x.fields?.has(name)) return x.fields.get(name)
      if ((Array.isArray(x)||x instanceof Map)&&x.fields?.has(name)) return x.fields.get(name)
      if (isNum(x)&&name==='real') return x
      if (isNum(x)&&name==='imag') return x instanceof Float?new Float(0):0
      if (x instanceof Instance||x instanceof Klass) {
        const cls=x instanceof Klass?x:x.cls, d=cls.lookup(name)
        if (d instanceof Descriptor) {
          if (d.mode==='static') return d.value
          if (d.mode==='class') return this.capture(cls,name,(args,kw)=>this.invoke(d.value,[cls,...args],kw))
          return x===cls?d:this.call(d.value,[x])
        }
      }
      if (name==='__name__' && (x instanceof Callable||x instanceof Namespace)) return this.str(x.name)
      if ((x instanceof Slice||x instanceof Span)&&['start','stop','step'].includes(name)) return x[name]
      if (x instanceof Slice&&name==='indices') return this.capture(x,name,([n])=>{
        if (intArg(n)<0) valueError('length should not be negative')
        const span=sliceInfo(x,+n)
        return Tuple.of(span.start,span.stop,span.step)
      })
      if (name==='fromkeys'&&(x instanceof Map||x===this.builtin.get('dict'))) {
        const machine=this
        return new Callable(name,function*([source,value=null]){
          const result=new Map(),it=machine.iterator(source)
          for (;;) {
            const n=yield* machine.pull(it)
            if (n.done) return result
            machine.put(result,n.value,value); machine.charge(3); yield
          }
        })
      }
      if (x instanceof Callable&&x.kind==='type'&&this.methods.get(x.name)?.has(name)) {
        return new Callable(name,([obj,...args],kw)=>{
          if (obj instanceof Instance||kind(obj)!==x.name) typeError(name+'() needs a '+x.name+' as its first argument')
          return this.methods.get(x.name).get(name)(obj,args,kw)
        })
      }
      if (x instanceof SuperRef) {
        const v=x.base?.lookup(name)
        if (v instanceof Callable) return this.bound(x.obj,v)
        if (v!==undefined) return v
      } else if (x instanceof Instance) {
        if (x.fields.has(name)) return x.fields.get(name)
        const v=x.cls.lookup(name)
        if (v instanceof Callable) return this.bound(x,v)
        if (v!==undefined) return v
      } else if (x instanceof Klass) {
        const v=x.lookup(name); if (v!==undefined) return v
      } else if (x instanceof Namespace && x.fields.has(name)) return x.fields.get(name)
      if (x instanceof Instance&&name!=='__getattr__'&&x.cls.lookup('__getattr__')) return this.method(x,'__getattr__',[name])
      const methods=this.methods.get(kind(x))
      if (methods?.has(name) && !(x instanceof Instance)) {
        return this.capture(x,name,(args,kw)=>methods.get(name)(x,args,kw))
      }
    }
    const sources=[x?.fields]
    if (x instanceof Instance||x instanceof Klass) {
      for (let cls=x instanceof Klass?x:x.cls;cls;cls=cls.base) sources.push(cls.fields)
    } else sources.push(this.methods.get(kind(x)))
    const message=x instanceof Namespace&&this.modules.get(x.name)===x&&!blocked.has(name)?
      "This computer's Python cannot do "+x.name+'.'+name+" yet.":"'"+kind(x)+"' object has no attribute '"+name+"'"
    fail('AttributeError',message,undefined,nearby(name,sources))
  }
  delAttr(x,name) {
    if (blocked.has(name)||!(x instanceof Instance||x instanceof Klass)) fail('AttributeError',name)
    const d=x instanceof Instance&&x.cls.lookup(name)
    if (d instanceof Descriptor) {
      if (!d.deleter) fail('AttributeError','property has no deleter')
      this.call(d.deleter,[x])
    } else if (!x.fields.delete(name)) fail('AttributeError',name)
  }
  setAttr(x,name,v) {
    if (!isStr(name)||blocked.has(name)||!(x instanceof Instance||x instanceof Klass)) fail('AttributeError',"cannot set attribute '"+name+"'")
    const d=x instanceof Instance&&x.cls.lookup(name)
    if (d instanceof Descriptor&&d.mode==='property') {
      if (!d.setter) fail('AttributeError','property has no setter')
      this.call(d.setter,[x,v])
    } else this.put(x.fields,name,v)
  }
  *ref(a,e) {
    if (a.k==='id') return {get:()=>e.get(a.name),set:v=>e.set(a.name,v),del:()=>{e.get(a.name); (e.links.get(a.name)||e).vars.delete(a.name)}}
    const x=yield* this.expr(a.a,e)
    if (a.k==='attr') {
      const fields=()=>{
        if (!(x instanceof Instance||x instanceof Klass)||blocked.has(a.name)) fail('AttributeError',"cannot set attribute '"+a.name+"'")
        return x.fields
      }
      return {get:()=>this.attr(x,a.name),set:v=>this.setAttr(x,a.name,v),del:()=>this.delAttr(x,a.name)}
    }
    const i=yield* this.expr(a.index,e)
    const set=(v,del=false)=>{
      if (x instanceof Bytes) {
        if (!x.mutable) typeError("'bytes' object does not support item assignment")
        if (!del) v=i instanceof Slice?this.array(v).map(byte):byte(v)
      }
      if (x instanceof Instance) return this.method(x,del?'__delitem__':'__setitem__',del?[i]:[i,v])
      if (x instanceof Map) {
        if (!del) this.put(x,i,v)
        else { this.sub(x,i); this.remove(x,keyOf(x,i,false,this)) }
      } else if (Array.isArray(x)&&!(x instanceof Tuple)) {
        if (i instanceof Slice) {
          const span=sliceInfo(i,x.length), values=del?[]:this.array(v)
          this.size(x.length-span.length+values.length)
          this.charge(Math.ceil(x.length/16)); this.allocate(Math.max(0,values.length-span.length))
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
    if (t.k==='id') { e.set(t.name,v); return }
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
  *collection(a,e,reduce,first) {
    this.allocate(a.k==='list'||a.k==='tuple'?5:14)
    if (!this.frames) this.charge(3)
    const k=a.kind||a.k, out=k==='dict'?new Map():k==='set'?new Set():k==='tuple'?new Tuple():[]
    let result=reduce==='sum'?0:reduce==='all'
    const add=function*(m,item,env) {
      if (k==='generator'&&!reduce) { yield new Produced(yield* m.expr(item,env)); return }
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
      const env=new Env(e); env.walrus=e.walrus||e
      function* loop(m,i) {
        if (i===a.clauses.length) return yield* add(m,a.item,env)
        const c=a.clauses[i]
        next: for (const x of i===0&&first?first:iter(yield* m.expr(c.value,env))) {
          yield
          yield* m.assign(c.target,x,env)
          for (const test of c.tests) if (!truth(yield* m.expr(test,env))) continue next
          if (yield* loop(m,i+1)) return true
        }
      }
      yield* loop(this,0)
    }
    return reduce?result:k==='generator'?null:out
  }
  *expr(a,e) {
    if (!a) return null
    this.line=a.line
    switch(a.k) {
      case 'number': return a.float?new Float(a.value):integer(a.value)
      case 'const': return a.value
      case 'suspend': return yield* this.produce(a,e)
      case 'walrus': {
        const value=yield* this.expr(a.value,e)
        ;(e.walrus||e).set(a.name,value)
        return value
      }
      case 'bytes': this.bulk(a.value.length); return new Bytes([...a.value].map(c=>c.codePointAt(0)))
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
            else if (part.conv==='s') v=yield* this.display(v)
            const spec=isStr(part.spec)?part.spec:yield* this.expr(part.spec,e)
            s+=spec||v instanceof Instance?this.format(v,spec):this.text(v)
          }
          this.str(s)
        }
        if (a.parts.length!==1||!isStr(a.parts[0])) this.bulk(s.length,true)
        return s
      }
      case 'list': case 'set': case 'tuple': case 'dict': case 'comp': {
        if (a.kind!=='generator') return yield* this.collection(a,e)
        const x=yield* this.expr(a.clauses[0].value,e)
        const first=iter(x)[Symbol.iterator]()
        return this.generator(this.collection(a,e,null,first),[x,e])
      }
      case 'slice': return new Slice(yield* this.expr(a.start,e),yield* this.expr(a.stop,e),yield* this.expr(a.step,e))
      case 'sub': return this.sub(yield* this.expr(a.a,e),yield* this.expr(a.index,e))
      case 'attr': return this.attr(yield* this.expr(a.a,e),a.name)
      case 'conditional': return yield* this.expr(truth(yield* this.expr(a.test,e))?a.a:a.b,e)
      case 'unary': {
        const x=yield* this.expr(a.value,e)
        if (a.op==='not') return !truth(x)
        if (x instanceof Instance&&a.op==='-') return this.method(x,'__neg__')
        if (typeof x==='bigint') return wide(a.op==='~'?~x:a.op==='-'?-x:x)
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
          if (!compare(x,op,y,this)) return false
          x=y
        }
        return true
      }
      case 'lambda': return yield* this.define(a,e)
      case 'call': {
        const callee=a.a
        const f=callee.k==='id'?e.get(callee.name):callee.k==='attr'&&callee.a.k==='id'?
          this.attr(e.get(callee.a.name),callee.name):yield* this.expr(callee,e)
        const args=[]
        let kw
        // Keep any/all short-circuiting and sum constant-space on generator inputs.
        const arg=a.args[0]
        if (a.args.length===1&&!arg.key&&!arg.spread&&arg.value.k==='comp'&&
            ['generator','tuple'].includes(arg.value.kind)&&this.reducers.has(f))
          return yield* this.collection(arg.value,e,f.name)
        for (const arg of a.args) {
          const item=arg.value
          this.line=item.line
          const v=item.k==='number'?(item.float?new Float(item.value):item.value):
            item.k==='id'?e.get(item.name):item.k==='string'&&item.parts.length===1&&isStr(item.parts[0])?this.str(item.parts[0]):
            item.k==='binary'&&item.a.k==='id'&&item.b.k==='number'&&!item.b.float&&!['and','or'].includes(item.op)?
              this.op(e.get(item.a.name),item.op,item.b.value):yield* this.expr(item,e)
          if (arg.spread===1) { for (const item of iter(v)) this.push(args,item) }
          else if (arg.spread===2) {
            kw??=new Map()
            if (!(v instanceof Map)) typeError('expected a mapping')
            for (const [k,x] of v) {
              if (!isStr(k)) typeError('keywords must be strings')
              if (kw.has(k)) typeError('multiple values for keyword argument')
              this.put(kw,k,x)
            }
          } else if (arg.key) {
            kw??=new Map()
            if (kw.has(arg.key)) typeError('multiple values for keyword argument')
            this.put(kw,arg.key,v)
          }
          else { this.size(args.length+1); args.push(v) }
        }
        this.line=a.line
        // Host calls cannot bind or mutate keyword arguments. Keep the same
        // checkpoint as invoke(), without allocating a second continuation.
        if (f instanceof Callable&&f.api) {
          yield
          if (this.depth>=this.maxDepth) fail('RecursionError','maximum recursion depth exceeded')
          const value=f.fn(args,kw||emptyKeywords)
          if (value&&typeof value.next==='function') return yield* value
          if (isStr(value)) this.bulk(value.length,true)
          return value??null
        }
        return yield* this.invoke(f,args,kw)
      }
      default: syntax(a.line)
    }
  }
  *define(a,e) {
    this.allocate(48)
    const defaults=new Map(), name=a.name||'<lambda>', m=this
    for (const p of a.params) if (p.value) defaults.set(p.name,yield* this.expr(p.value,e))
    // Lexical bindings belong to the definition. Each call still gets fresh values.
    let prepared
    function* body(env,self) {
      const prev=m.frame
      m.frame={owner:e.owner,self,env}
      try {
        if (!a.body) return yield* m.expr(a.value,env)
        if (a.body.length===1&&a.body[0].k==='return') return yield* m.expr(a.body[0].value,env)
        if (!prepared) {
          env.prepare(a.body,m.global)
          prepared={locals:env.locals,links:env.links}
        } else { env.locals=prepared.locals; env.links=prepared.links }
        yield* m.block(a.body,env)
      } catch (j) {
        if (j instanceof Jump&&j.k==='return') return j.value
        throw m.fault(j)
      } finally { m.frame=prev }
      return null
    }
    const invalid=msg=>{
      const params=a.params.map(p=>{
        const mode=p.keywords?'extra keywords':p.rest?'extra positional':p.only?'positional only':p.keyword?'keyword only':''
        const info=[mode,p.value?'optional':''].filter(Boolean)
        return p.name+(info.length?' ('+info.join(', ')+')':'')
      })
      fail('TypeError',msg,undefined,params.length?'Declared parameters in order: '+(params.join(', ').length>220?params.length+' parameters in total':params.join(', '))+'.':'This function declares no parameters.')
    }
    const func=new Callable(name,(args,kw)=>{
      const env=new Env(e.cls?e.parent:e,false,prepared)
      let i=0
      for (const p of a.params) {
        let v
        if (p.keywords) { v=new Map(kw); kw.clear() }
        else if (p.rest) { v=Tuple.from(args.slice(i)); i=args.length }
        else if (i<args.length&&!p.keyword) {
          if (!p.only&&kw.has(p.name)) invalid(name+"() got multiple values for argument '"+p.name+"'")
          v=args[i++]
        } else if (!p.only&&kw.has(p.name)) { v=kw.get(p.name); kw.delete(p.name) }
        else if (defaults.has(p.name)) v=defaults.get(p.name)
        else invalid(name+"() missing required argument: '"+p.name+"'")
        env.set(p.name,v)
      }
      if (i<args.length) invalid(name+'() takes '+i+' positional arguments but '+args.length+' were given')
      if (kw.size) invalid(name+"() got an unexpected keyword argument '"+kw.keys().next().value+"'")
      const task=body(env,args[0])
      return a.generator?m.generator(task,[env,func,args]):task
    })
    func.roots=[e,defaults]
    func.user=true
    return func
  }
  *invoke(f,args,kw=new Map()) {
    yield
    if (this.depth>=this.maxDepth) fail('RecursionError','maximum recursion depth exceeded')
    this.depth++
    const line=this.line
    try {
      if (f instanceof Klass) {
        if (f.construct) { this.charge(8); this.allocate(48); return f.construct(args,kw) }
        if (f.exception) {
          this.allocate(64+args.length)
          const err=new Fault(f.name,args.length===1?this.text(args[0]):args.length?this.text(Tuple.from(args)):'')
          err.args=Tuple.from(args); err.cls=f
          return err
        }
        this.allocate(28)
        const obj=new Instance(f,this)
        if (f.lookup('__init__')) {
          const result=yield* this.invoke(this.attr(obj,'__init__'),args,kw)
          if (result!==null) typeError("__init__() should return None, not '"+kind(result)+"'")
        }
        else if (args.length||kw.size) typeError(f.name+'() takes no arguments')
        return obj
      }
      if (f instanceof Instance&&f.cls.lookup('__call__')) return yield* this.invoke(this.attr(f,'__call__'),args,kw)
      if (!(f instanceof Callable)) typeError("'"+kind(f)+"' object is not callable")
      // A Python invocation binds arguments and creates a local environment.
      if (f.user) this.charge(this.frames?3:this.synchronous?32:12)
      const result=f.fn(args,kw)
      const value=result&&!(result instanceof Cursor)&&typeof result.next==='function'?(yield* result)??null:result??null
      if (isStr(value)) this.bulk(value.length,true)
      else if (typeof value==='bigint') this.allocate(slotsForInt(value))
      else if (value instanceof Cursor&&!value.roots) { this.allocate(72); value.roots=args }
      else if (value instanceof Callable&&!value.roots) { this.allocate(28); value.roots=[args,kw] }
      else if (value instanceof Namespace&&!(value instanceof Klass)) this.allocate(24+value.fields.size*28)
      return value
    } catch (err) { throw this.fault(err) }
    finally { this.depth--; this.line=line }
  }
  fault(err) {
    if (this.stop) return this.stop
    if (err instanceof Jump) return err
    if (!(err instanceof Fault)) {
      const hint=err?.hint
      err=err instanceof RangeError?new Fault('RecursionError','maximum recursion depth exceeded'):new Fault('RuntimeError',String(err?.message??err))
      if (isStr(hint)) err.hint=hint
    }
    if (!err.hint&&err.kind==='NameError'&&err.missing) {
      const scopes=[]
      for (let e=this.frame?.env||this.global;e;e=e.parent) scopes.push(e.vars)
      err.hint=nearby(err.missing,scopes,key=>{
        try { (this.frame?.env||this.global).get(key); return true }
        catch { return false }
      })
      if (!err.hint&&sheetWords.has(err.missing)) err.hint=err.missing+' is a line of a workshop sheet, not of Python. There it is written without brackets, for example: stand v 1'
      // The same exception passes through enclosing scopes as it unwinds.
      // Only the scope of the failed lookup can report available names.
      delete err.missing
    }
    err.line ||= this.line
    if (!err.values) err.values=this.inspect()
    return err
  }
  *pause(seconds) {
    const n=num(seconds)
    if (!Number.isFinite(n)||n<0) valueError('sleep length must be non-negative and finite')
    if (this.synchronous) {
      if (!n) return null
      fail('NotImplementedError',"This computer's Python cannot do timed sleep in this run yet. The world clock advances between calls.")
    }
    this.waitFor=n
    yield
    return null
  }
  *block(body,e) {
    for (const a of body||[]) {
      this.line=a.line
      try {
        if (a.k==='assign'&&!a.targets.length&&a.value.k==='call') yield* this.expr(a.value,e)
        else yield* this.statement(a,e)
      } catch (err) { throw this.fault(err) }
      yield
    }
  }
  *produce(a,e) {
    const value=yield* this.expr(a.value,e)
    if (!a.from) return (yield new Produced(value))??null
    const it=this.iterator(value)
    this.suspended?.push(it)
    try {
      let sent
      for (;;) {
        const n=yield* it.advance(sent)
        if (n.done) return n.value??null
        sent=yield new Produced(n.value)
      }
    } finally { this.suspended?.pop() }
  }
  *statement(a,e) {
    switch(a.k) {
      case 'assign': {
        const v=yield* this.expr(a.value,e)
        // A discarded expression is also a legacy scalar result on the desk.
        if (this.standalone&&!a.targets.length&&typeof v==='bigint') fail('OverflowError','store or print a large integer before exporting it')
        for (const t of a.targets) yield* this.assign(t,v,e)
        break
      }
      case 'aug': {
        // Keep scalar loop updates free of reference wrappers and nested continuations.
        const local=a.target.k==='id',ref=local?null:yield* this.ref(a.target,e)
        const x=local?e.get(a.target.name):ref.get()
        const y=a.value.k==='id'?e.get(a.value.name):a.value.k==='number'&&!a.value.float?a.value.value:yield* this.expr(a.value,e)
        if (local&&a.op==='+'&&typeof x==='number'&&typeof y==='number'&&Number.isSafeInteger(x+y)) {
          e.set(a.target.name,x+y); break
        }
        const store=v=>local?e.set(a.target.name,v):ref.set(v)
        const key=x instanceof Instance&&'__i'+operators.get(a.op)+'__'
        if (key&&x.cls.lookup(key)) {
          const result=this.method(x,key,[y])
          store(result===unsupported?this.op(x,a.op,y):result)
        } else if (a.op==='*'&&Array.isArray(x)&&!(x instanceof Tuple)&&(!(x instanceof Bytes)||x.mutable)) {
          const result=this.op(x,'*',y)
          x.length=0
          for (const item of result) x.push(item)
        } else if (a.op==='+'&&Array.isArray(x)&&!(x instanceof Tuple)&&!(x instanceof Bytes)) {
          const items=this.array(y); this.size(x.length+items.length); this.allocate(items.length); for (const v of items) x.push(v)
        } else if (x instanceof Set&&y instanceof Set||x instanceof Map&&y instanceof Map&&a.op==='|') {
          const result=this.op(x,a.op,y)
          x.clear(); indexes.delete(x)
          if (x instanceof Set) for (const v of result) this.put(x,v)
          else for (const [k,v] of result) this.put(x,k,v)
        } else store(this.op(x,a.op,y))
        break
      }
      case 'del': (yield* this.ref(a.target,e)).del(); break
      case 'if': {
        for (const [test,body] of a.branches) if (truth(yield* this.expr(test,e))) return yield* this.block(body,e)
        yield* this.block(a.other,e); break
      }
      case 'for': case 'while': {
        const source=a.k==='for'?yield* this.expr(a.value,e):null
        const it=a.k==='for'?iter(source)[Symbol.iterator]():null
        if (this.suspended&&it) this.suspended.push(source)
        const watch=this.synchronous&&!this.frames
        if (watch&&!this.loopCounts.has(a.line)) this.loopCounts.set(a.line,{line:a.line,count:0})
        const counter=watch&&this.loopCounts.get(a.line), outer=this.loop
        try {
          for (;;) {
            yield
            if (it) {
              const next=it instanceof Cursor?yield* this.pull(it):it.next(); if (next.done) break
              if (a.target.k==='id') e.set(a.target.name,next.value)
              else yield* this.assign(a.target,next.value,e)
            } else if (!truth(yield* this.expr(a.test,e))) break
            if (counter) {
              this.loop=counter
              if (!(++counter.count%32)) this.charge(128)
            }
            try { yield* this.block(a.body,e) }
            catch (j) {
              if (!(j instanceof Jump)) throw j
              if (j.k==='break') return
              if (j.k!=='continue') throw j
            }
          }
        } finally {
          this.loop=outer
          if (this.suspended&&it) this.suspended.pop()
        }
        yield* this.block(a.other,e); break
      }
      case 'return': case 'break': case 'continue': throw new Jump(a.k,yield* this.expr(a.value,e))
      case 'yield': yield* this.produce(a,e); break
      case 'def': case 'class': {
        const decorators=[]
        for (const d of a.decorators||[]) decorators.push(yield* this.expr(d,e))
        let value
        if (a.k==='def') value=yield* this.define(a,e)
        else {
          let base=yield* this.expr(a.base,e)
          if (base?.exception&&base instanceof Callable) base=this.exceptionClass(base)
          if (base!==null && !(base instanceof Klass)) typeError('invalid base class')
          const env=new Env(e,true)
          env.owner=new Klass(a.name,env.vars,base||this.object)
          yield* this.block(a.body,env)
          value=env.owner
          value.annotations=a.annotations||[]
          if (base?.exception) value.exception=true
          if (base?.build) base.build(value)
        }
        for (const d of decorators.reverse()) value=yield* this.invoke(d,[value])
        e.set(a.name,value); break
      }
      case 'import': case 'from': {
        if (a.all) {
          const mod=this.module(a.module)
          if (!mod) this.missing(a.module)
          for (const [name,v] of mod.fields) if (!name.startsWith('_')) e.set(name,v)
        }
        for (const [name,alias] of a.names) {
          const mod=this.module(a.module||name)
          if (!mod) this.missing(a.module||name)
          if (a.module&&!mod.fields.has(name))
            fail('ImportError',"This computer's Python cannot do "+a.module+'.'+name+" yet. Available: "+[...mod.fields.keys()].join(', '))
          e.set(alias,a.module?mod.fields.get(name):mod)
        }
        break
      }
      case 'with': {
        const manager=yield* this.expr(a.value,e), exit=this.attr(manager,'__exit__')
        const value=yield* this.invoke(this.attr(manager,'__enter__'),[])
        let err
        try {
          if (a.target) yield* this.assign(a.target,value,e)
          yield* this.block(a.body,e)
        } catch (cause) {
          if (cause instanceof Jump) throw cause
          err=this.fault(cause)
          if (!truth(yield* this.invoke(exit,[err.cls||this.builtin.vars.get(err.kind)||null,err,null]))) throw err
        } finally { if (!err) yield* this.invoke(exit,[null,null,null]) }
        break
      }
      case 'match': {
        const subject=yield* this.expr(a.value,e)
        for (const c of a.cases) {
          const names=new Map()
          if (!(yield* this.pattern(c.pattern,subject,names,e))) continue
          for (const [name,v] of names) e.set(name,v)
          if (c.alias) e.set(c.alias,subject)
          if (!c.guard||truth(yield* this.expr(c.guard,e))) return yield* this.block(c.body,e)
        }
        break
      }
      case 'assert': if (!truth(yield* this.expr(a.test,e))) fail('AssertionError',a.value?this.text(yield* this.expr(a.value,e)):'',a.line); break
      case 'raise': {
        if (!a.value) throw this.active||new Fault('RuntimeError','No active exception to reraise')
        let err=yield* this.expr(a.value,e)
        if (err?.exception) err=yield* this.invoke(err,[])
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
      if (!(x instanceof Instance)&&!(x instanceof Fault&&x.cls)) return false
      for (let c=x.cls;c;c=c.base) if (c===t) return true
      return false
    }
    if (t?.exception&&x instanceof Fault) for (let c=x.cls;c;c=c.base) if (c.name===t.name) return true
    if (t?.exception) return x instanceof Fault && (['BaseException','Exception',x.kind].includes(t.name)||this.parents.get(x.kind)===t.name)
    if (t?.kind!=='type') typeError('expected a type')
    return kind(x)===t.name||t.name==='int'&&typeof x==='boolean'||t.name==='object'
  }

  *order(mode,args,kw) {
    const key=kw.get('key'), reverse=truth(kw.get('reverse')), sorted=mode==='sorted'
    const it=this.iterator(args.length===1?args[0]:args), pairs=[]
    let best
    for (;;) {
      const item=yield* this.pull(it)
      if (item.done) break
      const x=item.value
      yield
      const v=key==null?x:yield* this.invoke(key,[x])
      if (sorted) { this.allocate(6); this.push(pairs,[v,x]); if (pairs.length%16===0) this.charge(32) }
      else if (!best || compare(v,mode==='min'?'<':'>',best[0],this)) best=[v,x]
    }
    if (sorted) {
      this.bulk(pairs.length); this.allocate(pairs.length)
      const first=(a,b)=>compare(a[0],reverse?'>':'<',b[0],this)
      if (pairs.length<128) return pairs.sort((a,b)=>first(a,b)?-1:first(b,a)?1:0).map(p=>p[1])
      // A large native sort cannot yield back to the world's frame budget.
      // Take from the left on ties, even for descending order.
      let src=pairs,dst=new Array(pairs.length)
      for (let size=1;size<src.length;size*=2) {
        for (let start=0;start<src.length;start+=2*size) {
          const mid=Math.min(start+size,src.length), end=Math.min(mid+size,src.length)
          let i=start,j=mid
          for (let at=start;at<end;at++) {
            if (!(at%16)) { this.charge(3); yield }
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
  combine(mode,args,kw) {
    const m=this, f=mode==='zip'?null:args.shift()
    // Older standalone callers expect strict zip to validate known lengths on construction.
    if (m.standalone&&mode==='zip'&&kw.get('strict')&&args.every(x=>seq(x)||x instanceof Span)&&args.some(x=>length(x)!==length(args[0])))
      valueError('zip() arguments have different lengths')
    const its=args.map(x=>m.iterator(x))
    return m.generator((function*(){
      while (its.length) {
        m.bulk(its.length); m.charge(its.length*2)
        const values=[]
        for (const it of its) {
          const item=yield* m.pull(it)
          if (item.done) {
            if (mode==='zip'&&truth(kw.get('strict'))) {
              if (values.length) valueError('zip() arguments have different lengths')
              for (const other of its.slice(1)) if (!(yield* m.pull(other)).done) valueError('zip() arguments have different lengths')
            }
            return
          }
          values.push(item.value)
        }
        if (mode==='zip') yield new Produced(Tuple.from(values))
        else if (mode==='map') yield new Produced(yield* m.invoke(f,values))
        else if (truth(f===null?values[0]:yield* m.invoke(f,values))) yield new Produced(values[0])
        else yield
      }
    })(),[its,f])
  }
  updateDict(m,source,kw) {
    if (source!==undefined) for (const pair of source instanceof Map?source:iter(source)) {
      if (length(pair)!==2) valueError('dictionary update sequence element must have length 2')
      this.charge(); const [k,v]=iter(pair); this.put(m,k,v)
    }
    for (const [k,v] of kw) this.put(m,k,v)
    return m
  }
  install() {
    const m=this
    const arity=new Map([
      ...'sleep len repr abs chr ord hex bin oct reversed callable id hash'.split(' ').map(n=>[n,[1,1]]),
      ['iter',[1,2]],['next',[1,2]],['vars',[0,1]],['getattr',[2,3]],['setattr',[3,3]],
      ...'isinstance divmod hasattr delattr'.split(' ').map(n=>[n,[2,2]]),
      ...'str bool int float list tuple dict set'.split(' ').map(n=>[n,[0,n==='int'?2:1]]),
      ...'round enumerate sum format'.split(' ').map(n=>[n,[1,2]]),
      ['slice',[1,3]],
      ['pow',[2,3]],['filter',[2,2]],['map',[2,Infinity]],['type',[1,1]],
      ['sorted',[1,1]],['any',[1,1]],['all',[1,1]],['max',[1,Infinity]],['min',[1,Infinity]]
    ])
    const keywords=new Map([
      ['int',['base']], ['round',['ndigits']], ['enumerate',['start']], ['sum',['start']],
      ['sorted',['key','reverse']], ['max',['key','default']], ['min',['key','default']]
    ])
    const bind=(name,fn,type=false)=>this.builtin.set(name,new Callable(name,(args,kw)=>{
      const limits=arity.get(name)
      if (limits && (args.length<limits[0]||args.length>limits[1])) typeError(name+'() received an invalid number of arguments')
      if (limits&&kw.size&&name!=='dict') for (const key of kw.keys()) {
        if (!keywords.get(name)?.includes(key)) fail('TypeError',"This computer's Python cannot do "+name+" with keyword "+key+" yet.")
      }
      return fn(args,kw)
    },type?'type':'function'))
    this.parents=new Map(Object.entries({KeyError:'LookupError',IndexError:'LookupError',ZeroDivisionError:'ArithmeticError',OverflowError:'ArithmeticError',UnboundLocalError:'NameError',RecursionError:'RuntimeError',ModuleNotFoundError:'ImportError'}))
    for (const name of new Set(['Exception','BaseException','AssertionError','TypeError','ValueError','MemoryError','AttributeError','StopIteration','SyntaxError','OSError','FileNotFoundError','FileExistsError','NotImplementedError',...this.parents.keys(),...this.parents.values()])) {
      bind(name,([msg=''])=>new Fault(name,this.text(msg)),true)
      this.builtin.get(name).exception=true
    }
    bind('print',function*(args,kw) {
      const sep=kw.get('sep')??' ', end=kw.get('end')??'\n'
      if (!isStr(sep)||!isStr(end)) typeError('sep and end must be strings or None')
      let s=''
      for (let i=0;i<args.length;i++) s=m.str(s+(i?sep:'')+(yield* m.display(args[i])))
      for (const key of kw.keys()) if (!['sep','end','file','flush'].includes(key)) typeError("invalid keyword argument '"+key+"' for print()")
      const file=kw.get('file')
      m.charge((s.length+end.length)>>5)
      const text=m.str(s+end)
      if (file==null) m.print(text)
      else {
        m.method(file,'write',[text])
        if (truth(kw.get('flush'))) m.method(file,'flush')
      }
      return null
    })
    bind('sleep',([s])=>this.pause(s))
    this.builtin.set('NotImplemented',unsupported)
    for (const [name,mode] of [['staticmethod','static'],['classmethod','class'],['property','property']])
      bind(name,([f])=>new Descriptor(mode,f))
    bind('callable',([x])=>x instanceof Callable||x instanceof Klass||x instanceof Instance&&!!x.cls.lookup('__call__'))
    bind('getattr',([x,name,d])=>{
      if (!isStr(name)) typeError('attribute name must be string')
      try { return this.attr(x,name) } catch (err) { if (d!==undefined&&err.kind==='AttributeError') return d; throw err }
    })
    bind('hasattr',([x,name])=>{
      try { this.attr(x,name); return true } catch (err) { if (err.kind==='AttributeError') return false; throw err }
    })
    bind('setattr',([x,name,v])=>this.setAttr(x,name,v))
    bind('delattr',([x,name])=>{
      this.delAttr(x,name)
    })
    bind('vars',([x])=>{
      if (x===undefined) {
        this.notice('vars', 'vars() shows a snapshot of names in this scope. Built-in names live separately.')
        const vars=(this.frame?.env||this.global).vars
        this.size(vars.size); this.allocate(vars.size*6); this.charge(vars.size>>1)
        return new Map(vars)
      }
      if (x instanceof Instance) return x.fields
      if (x instanceof Namespace) {
        this.size(x.fields.size); this.allocate(x.fields.size*6); this.charge(x.fields.size>>1)
        this.notice('varsType','vars() on a class or module returns a snapshot.')
        return new Map(x.fields)
      }
      typeError('vars() argument must have __dict__ attribute')
    })
    const ids=this.ids=new Map()
    bind('id',([x])=>{
      this.notice('id','Object IDs are local numbers. Equal primitive values share an ID.')
      if (x!==null&&typeof x==='object') {
        if (!objectIds.has(x)) objectIds.set(x,++nextId)
        return objectIds.get(x)
      }
      if (!ids.has(x)) { this.size(ids.size+1); this.allocate(6+(isStr(x)?stringSlots(x.length):0)); ids.set(x,++nextId) }
      return ids.get(x)
    })
    bind('hash',([x])=>this.hash(x))
    bind('iter',([x,stop])=>{
      if (stop===undefined) {
        if (x instanceof Instance&&x.cls.lookup('__iter__')) {
          const it=this.method(x,'__iter__')
          if (!(it instanceof Cursor)&&!(it instanceof Instance&&it.cls.lookup('__next__'))) typeError('iter() returned non-iterator')
          return it
        }
        return this.iterator(x)
      }
      return new Cursor(this,function*(){ const value=yield* m.invoke(x,[]); return {value,done:equal(value,stop,undefined,m)} })
    })
    bind('next',function*([x,d]){
      if (!(x instanceof Cursor)&&!(x instanceof Instance&&x.cls.lookup('__next__'))) typeError("'"+kind(x)+"' object is not an iterator")
      const n=yield* m.pull(x instanceof Cursor?x:m.iterator(x,true))
      if (!n.done) return n.value
      if (d!==undefined) return d
      const err=new Fault('StopIteration',n.value==null?'':m.text(n.value))
      err.result=n.value??null
      throw err
    })
    bind('eval',function*([src,...context],kw){
      if (context.length||kw.size) fail('NotImplementedError',"This computer's Python cannot do eval with a separate namespace yet.")
      if (!isStr(src)) typeError('eval() requires text')
      m.size(src.length,true)
      m.charge(src.length+1)
      const p=new Parser(src.trim()), ast=p.sequence()
      p.need('\n'); p.need('EOF')
      return yield* m.expr(ast,m.frame?.env||m.global)
    })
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
      x=this.numericProtocol(x,['__int__','__index__'])
      if (typeof x==='bigint') return x
      if (isNum(x)) {
        if (Number.isNaN(+x)) valueError('cannot convert float NaN to integer')
        if (!Number.isFinite(+x)) fail('OverflowError','cannot convert float infinity to integer')
        return wide(BigInt(Math.trunc(+x)))
      }
      if (!isStr(x)) typeError('int() argument must be a string or a real number')
      let s=x.trim().toLowerCase(), sign=s.startsWith('-')?-1:1
      s=s.replace(/^[-+]/,'').replaceAll('_','')
      b=intArg(b)
      const base=({x:16,b:2,o:8})[s[1]]
      if (/^0[xbo]/.test(s)&&(!b||base===b)) { b=base; s=s.slice(2) }
      b ||= 10
      if (b<2||b>36) valueError('int() base must be >= 2 and <= 36, or 0')
      if (!s||[...s].some(c=>!(parseInt(c,36)<b))) valueError('invalid literal for int() with base '+b+': '+quoted(x))
      if (s.length>15000) fail('OverflowError','integer exceeds size limit')
      this.charge(2*s.length)
      let n=0n
      for (const c of s) { n=n*BigInt(b)+BigInt(parseInt(c,36)); if (n>=intLimit) fail('OverflowError','integer exceeds size limit') }
      return wide(BigInt(sign)*n)
    },true)
    bind('float',([x=0])=>{
      x=this.numericProtocol(x,['__float__','__index__'])
      if (isNum(x)) return new Float(Number(x))
      if (isStr(x)) this.charge(x.length>>3)
      if (isStr(x)&&x.trim() && !Number.isNaN(+x)) return new Float(+x)
      if (isStr(x)&&/^[+-]?(inf(inity)?|nan)$/i.test(x)) return new Float(/nan/i.test(x)?NaN:x.startsWith('-')?-Infinity:Infinity)
      valueError('could not convert string to float: '+this.text(x,true))
    },true)
    bind('range',args=>{
      if (!args.length||args.length>3) typeError('range expected 1 to 3 arguments')
      const [a,b,d=1]=args.map(intArg)
      return b===undefined?new Span(0,a,1):new Span(a,b,d)
    },true)
    for (const name of ['list','tuple']) bind(name,function*([x=[]]){
      if (!(x instanceof Cursor||x instanceof Instance)) {
        if (name==='list') return m.array(x)
        if (Array.isArray(x)) {
          m.bulk(x.length)
          const out=new Tuple(x.length)
          for (let i=0;i<x.length;i++) out[i]=x[i]
          return out
        }
        const items=m.array(x)
        m.bulk(items.length)
        return Tuple.from(items)
      }
      const it=m.iterator(x), out=name==='list'?[]:new Tuple()
      for (;;) {
        const n=yield* m.pull(it)
        if (n.done) return out
        m.push(out,n.value)
        yield
      }
    },true)
    bind('dict',function*([x],kw){
      const d=new Map()
      yield* m.methods.get('dict').get('update')(d,[x],kw)
      return d
    },true)
    bind('set',function*([x=[]]){
      const s=new Set(),it=m.iterator(x)
      for (;;) {
        const n=yield* m.pull(it)
        if (n.done) return s
        m.put(s,n.value); yield
      }
    },true)
    this.object=new Klass('object',new Map([['__init__',new Callable('__init__',args=>{
      if (args.length!==1) typeError('object() takes no arguments')
    })]]))
    this.builtin.set('object',this.object)
    bind('super',([cls=this.frame?.owner,obj=this.frame?.self])=>{
      if (!cls) fail('RuntimeError','super(): no arguments')
      if (!(cls instanceof Klass)||!(obj instanceof Instance)||!this.matches(obj,cls)) typeError('invalid arguments to super()')
      return new SuperRef(cls.base,obj)
    })
    const types=new Map()
    bind('type',([x])=>{
      if (x instanceof Instance||x instanceof Fault&&x.cls) return x.cls
      const name=kind(x)
      if (this.builtin.vars.has(name)) return this.builtin.get(name)
      if (!types.has(name)) types.set(name,new Callable(name,args=>{
        if (name==='NoneType'&&!args.length) return null
        fail('NotImplementedError',"This computer's Python cannot do construction of "+name+" yet.")
      },'type'))
      return types.get(name)
    },true)
    bind('isinstance',([x,t])=>this.matches(x,t))
    bind('abs',([x])=>typeof x==='bigint'?(x<0?-x:x):x instanceof Float?new Float(Math.abs(+x)):Math.abs(num(x)))
    bind('round',([x,d],kw)=>{
      d ??= kw.get('ndigits')
      if (typeof x==='bigint') {
        if (d==null||intArg(d)>=0) return x
        if (d< -4300) return 0
        const unit=10n**BigInt(-d), a=x<0n?-x:x, q=a/unit, rem=2n*(a%unit)
        return wide((x<0n?-unit:unit)*(q+BigInt(rem>unit||rem===unit&&q%2n===1n)))
      }
      const n=num(x), places=d==null?0:intArg(d)
      if (places>324 || d!=null&&!Number.isFinite(n)) return x
      if (places< -308) return x instanceof Float?new Float(0):0
      if (!Number.isFinite(n)) fail('OverflowError','cannot convert non-finite float to integer')
      const r=Number(roundedDigits(n,places)+'e'+(-places))*Math.sign(n)
      return d!=null && x instanceof Float?new Float(r):integer(r)
    })
    bind('pow',function*([x,y,z]){
      if (z===undefined) return m.op(x,'**',y)
      let a=exact(x), b=exact(y), p=exact(z), v=1n
      if (!p||b<0) valueError('invalid modular exponent')
      while (b) { yield; if (b&1n) v=v*a%p; a=a*a%p; b>>=1n }
      return wide((v%p+p)%p)
    })
    bind('divmod',([x,y])=>Tuple.of(this.op(x,'//',y),this.op(x,'%',y)))
    bind('ord',([s])=>{ if (!isStr(s)||length(s)!==1) typeError('ord() expected a character'); return s.codePointAt(0) })
    bind('chr',([n])=>{ n=intArg(n); if(n<0||n>0x10ffff) valueError('chr() arg not in range(0x110000)'); return String.fromCodePoint(n) })
    for (const [name,prefix,b] of [['hex','0x',16],['bin','0b',2],['oct','0o',8]]) bind(name,([x])=>(exact(x)<0?'-':'')+prefix+(x<0?-exact(x):exact(x)).toString(b))
    bind('reversed',([x])=>this.iterator(this.array(x).reverse()))
    bind('enumerate',([x,n],kw)=>{
      let i=intArg(n??kw.get('start')??0)
      const it=m.iterator(x)
      const cursor=new Cursor(m,function*(){
        const r=yield* m.pull(it)
        if (r.done) return r
        m.allocate(7)
        return {done:false,value:Tuple.of(integer(i++),r.value)}
      })
      cursor.roots=[it]
      return cursor
    })
    for (const name of ['min','max','sorted']) bind(name,(args,kw)=>this.order(name,args,kw))
    for (const name of ['zip','map','filter']) bind(name,(args,kw)=>this.combine(name,args,kw))
    for (const name of ['sum','any','all']) bind(name,function*([x,n],kw) {
      let result=n??kw.get('start')??0
      const it=m.iterator(x)
      for (;;) {
        const n=yield* m.pull(it)
        if (n.done) break
        const v=n.value
        yield
        if (name==='sum') result=m.op(result,'+',v)
        else if (truth(v)===(name==='any')) return name==='any'
      }
      return name==='sum'?result:name==='all'
    })
    this.reducers=new Set(['sum','any','all'].map(name=>this.builtin.get(name)))
    this.installMath()
    this.installMethods()
    this.extras(bind)
  }
  extras(bind) {
    const m=this, table=([x,y,z=''])=>{
      const out=new Map()
      if (x instanceof Map) {
        for (const [k,v] of x) this.put(out,isStr(k)?k.codePointAt(0):k,v)
      } else {
        if (!isStr(x)||!isStr(y)||length(x)!==length(y)) valueError('the first two maketrans arguments must have equal length')
        const chars=[...y]
        let i=0
        for (const c of x) this.put(out,c.codePointAt(0),chars[i++].codePointAt(0))
        for (const c of z) this.put(out,c.codePointAt(0),null)
      }
      return out
    }
    this.builtin.get('str').fields=new Map([['maketrans',new Callable('maketrans',table)]])
    const strings=this.methods.get('str')
    strings.set('maketrans',(_,a)=>table(a))
    strings.set('translate',(s,[table])=>{
      let out=''
      this.charge(s.length>>2)
      for (const c of s) {
        const n=c.codePointAt(0), v=table.has(n)?table.get(n):c
        if (v!==null) out=this.str(out+(isStr(v)?v:String.fromCodePoint(intArg(v))))
      }
      return out
    })
    const encoding=e=>{
      const n=String(e).toLowerCase().replaceAll('-','')
      if (!['utf8','ascii','latin1'].includes(n)) fail('LookupError',"This computer's Python cannot do "+n+" yet. Use utf-8.")
      return n
    }
    const encode=(s,enc='utf-8',errors='strict')=>{
      if (errors!=='strict') fail('NotImplementedError',"This computer's Python cannot do this encoding error mode yet. Only strict is available.")
      if (!isStr(s)) typeError('expected str')
      const n=encoding(enc), data=n==='utf8'?new TextEncoder().encode(s):[...s].map(c=>c.codePointAt(0))
      this.bulk(data.length)
      if (n!=='utf8'&&data.some(c=>c>(n==='ascii'?127:255))) valueError('character outside encoding')
      return new Bytes(data)
    }
    strings.set('encode',(s,[enc,err],kw)=>encode(s,enc??kw.get('encoding'),err??kw.get('errors')))
    for (const name of ['bytes','bytearray']) {
      const mutable=name==='bytearray'
      bind(name,([x=[],enc,err],kw)=>{
        if (isStr(x)) {
          const e=enc??kw.get('encoding')
          if (!e) typeError('string argument without an encoding')
          const b=encode(x,e,err??kw.get('errors')); b.mutable=mutable; return b
        }
        if (isNum(x)&&x<0) valueError('negative count')
        if (Array.isArray(x)) this.charge(x.length>>2)
        if (isNum(x)) {
          const n=this.bulk(intArg(x))
          this.charge(n>>2)
          return new Bytes(new Array(n).fill(0),mutable)
        }
        const a=this.array(x).map(byte)
        return new Bytes(a,mutable)
      },true)
      const methods=new Map()
      methods.set('decode',(x,[e,errors],kw)=>{
        const enc=encoding(e??kw.get('encoding')??'utf-8')
        const policy=errors??kw.get('errors')??'strict'
        if (policy!=='strict'&&!(enc==='utf8'&&policy==='replace')) fail('NotImplementedError',"This computer's Python cannot do this decoding error mode yet. Strict is available.")
        if (enc==='latin1') return this.str(String.fromCharCode(...x))
        if (enc==='ascii'&&x.some(v=>v>127)) valueError('non-ASCII byte')
        try { return this.str(new TextDecoder('utf-8',{fatal:policy==='strict',ignoreBOM:true}).decode(Uint8Array.from(x))) }
        catch(err) { if (err instanceof Fault) throw err; valueError('invalid UTF-8') }
      })
      methods.set('hex',x=>this.str(x.map(v=>v.toString(16).padStart(2,'0')).join('')))
      if (mutable) {
        methods.set('append',(x,[v])=>this.push(x,byte(v)))
        methods.set('extend',(x,[a])=>{ for(const v of this.array(a)) this.push(x,byte(v)) })
      }
      this.methods.set(name,methods)
    }
    bind('open',([name,mode,...extra],kw)=>{
      name??=kw.get('file')
      if (!isStr(name)) typeError('file name must be text')
      this.checkName?.(name)
      if (extra.length||[...kw.keys()].some(k=>!['file','mode','encoding'].includes(k))||encoding(kw.get('encoding')??'utf8')!=='utf8')
        fail('NotImplementedError',"This computer's Python cannot do these file options yet. Saved files use UTF-8 text.")
      this.allocate(560)
      this.charge(40)
      for (const other of this.openFiles??[]) {
        this.charge()
        if (other.fields.get('name')===name) other.flush()
      }
      mode??=kw.get('mode')??'r'
      if (!isStr(mode)||!/^[rwax](?:t\+?|\+t?)?$/.test(mode)) valueError("This computer's Python cannot do this file mode yet. Use r, w or a for text.")
      if (!this.builtin.vars.has('load')||!this.builtin.vars.has('save')) fail('OSError',"This computer's Python cannot do files here yet. Use the desktop.")
      const read=mode[0]==='r'||mode.includes('+'), write=mode[0]!=='r'||mode.includes('+')
      let text='',dirty=mode[0]==='w'||mode[0]==='x',closed=false
      const api=(n,a)=>this.call(this.builtin.get(n),a)
      if (mode[0]!=='w') {
        const exists=this.builtin.vars.has('files')?api('files',[]).includes(name):true
        if (mode[0]==='x'&&exists) fail('FileExistsError',name)
        if (mode[0]==='r'||exists) {
          try { text=api('load',[name]) } catch(err) {
            if (err.missingFile||err.hint) fail('FileNotFoundError',err.message,undefined,err.hint)
            throw err
          }
        } else dirty=true
      }
      let pos=mode[0]==='a'?text.length:0
      const file=new Namespace('TextIOWrapper'), fields=file.fields
      fields.set('closed',false); fields.set('name',name); fields.set('mode',mode)
      file.held=stringSlots(text.length)
      const method=(key,fn)=>{
        const f=new Callable(key,args=>{
          if (closed&&!['close','__exit__'].includes(key)) valueError('I/O operation on closed file.')
          return fn(args)
        })
        f.roots=[file]; fields.set(key,f)
      }
      this.openFiles??=new Set()
      const flush=file.flush=()=>{
        if (dirty) { api('save',[name,text]); dirty=false }
        this.openFiles.delete(file)
      }
      const close=()=>{ flush(); closed=true; fields.set('closed',true) }
      const take=([n=-1],line=false)=>{
        if (!read) fail('OSError','not readable')
        const end=line?text.indexOf('\n',pos):-1
        const s=text.slice(pos,Math.min(intArg(n)<0?text.length:pos+n,end<0?text.length:end+1))
        pos+=s.length; return s
      }
      const put=([s])=>{
        if (!write) fail('OSError','not writable')
        if (!isStr(s)) typeError('write() argument must be str')
        if (mode[0]==='a') pos=text.length
        const size=Math.max(text.length,pos+s.length)
        if (size<=32000) this.bulk(size,true)
        const v=size<=32000?text.slice(0,pos)+s+text.slice(pos+s.length):''
        if (size>32000||v.split('\n').length>400) {
          dirty=false
          fail('OSError','Limit 400 lines and 32000 characters. Nothing was replaced.')
        }
        text=v; pos+=s.length; dirty=true
        file.held=stringSlots(text.length); this.openFiles.add(file)
        return length(s)
      }
      file.items=function*(){ while(pos<text.length) { if (closed) valueError('closed file'); yield take([],true) } }
      method('read',a=>take(a)); method('readline',a=>take(a,true)); method('readlines',()=>m.array(file))
      method('write',put); method('writelines',([a])=>{ for (const s of iter(a)) { m.charge(); put([s]) } })
      method('seek',([n])=>{ n=intArg(n); if (n<0||n>text.length) valueError('invalid seek position'); return pos=n })
      method('tell',()=>pos); method('flush',flush); method('close',close)
      method('__enter__',()=>file); method('__exit__',close)
      if (dirty) this.openFiles.add(file)
      return file
    })
  }
  installMath() {
    const m=this, math=new Namespace('math'), random=new Namespace('random')
    this.modules.set('math',math); this.modules.set('random',random)
    for (const [key,n] of Object.entries({pi:Math.PI,e:Math.E,tau:2*Math.PI,inf:Infinity,nan:NaN})) math.fields.set(key,new Float(n))
    const add=(name,fn)=>math.fields.set(name,new Callable(name,fn))
    for (const k of 'sqrt cbrt sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh exp expm1 log log2 log10 log1p pow hypot ceil floor trunc'.split(' ')) add(k,args=>{
      const numbers=args.map(num)
      const v=k==='log'&&args.length===2?Math.log(numbers[0])/Math.log(numbers[1]):Math[k](...numbers)
      if (Number.isNaN(v)) valueError('math domain error')
      return ['ceil','floor','trunc'].includes(k)?integer(v):new Float(v)
    })
    for (const op of ['comb','perm']) add(op,function*([n,k]){
      n=intArg(n); k=op==='perm'&&k==null?n:intArg(k)
      if (n<0||k<0) valueError('arguments must be non-negative')
      if (k>n) return 0
      if (op==='comb') k=Math.min(k,n-k)
      let result=1n
      for(let j=1;j<=k;j++) {
        yield
        result=result*BigInt(n-j+1)/(op==='comb'?BigInt(j):1n)
        wide(result)
      }
      return wide(result)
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
    add('isclose',([x,y],kw)=>{
      const a=num(x),b=num(y),abs=num(kw.get('abs_tol')??0),rel=num(kw.get('rel_tol')??1e-9)
      if (abs<0||rel<0) valueError('tolerances must be non-negative')
      return a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(abs,rel*Math.max(Math.abs(a),Math.abs(b)))
    })
    add('isqrt',([n])=>{
      const x=exact(n)
      if (x<0) valueError('isqrt() argument must be nonnegative')
      if (!x) return 0
      let r=1n<<BigInt(Math.ceil(x.toString(2).length/2))
      for (;;) { const next=(r+x/r)>>1n; if (next>=r) return wide(r); r=next }
    })
    add('factorial',function*([n]){
      if (intArg(n)<0) valueError('factorial() not defined for negative values')
      let p=1
      for (let i=2;i<=n;i++) { yield; p=m.op(p,'*',i) }
      return p
    })
    const gcd=(a,b)=>{ while(b) [a,b]=[b,a%b]; return Math.abs(a) }
    add('gcd',a=>a.map(intArg).reduce(gcd,0))
    add('lcm',a=>a.map(intArg).reduce((x,y)=>x&&y?integer(Math.abs(x/gcd(x,y)*y)):0,1))
    add('prod',function*([x],kw){
      let p=kw.get('start')??1
      const it=m.iterator(x)
      for (;;) {
        const item=yield* m.pull(it)
        if (item.done) return p
        p=m.op(p,'*',item.value); yield
      }
    })
    add('fsum',function*([x]){
      // Retain low-order terms that would disappear when added to a large value.
      const parts=[]
      let special=0
      for (const item of iter(x)) {
        yield
        let value=num(item),i=0
        if (!Number.isFinite(value)) {
          if (special===-value) valueError('-inf + inf in fsum')
          special+=value; continue
        }
        for (let v of parts) {
          if (Math.abs(value)<Math.abs(v)) [value,v]=[v,value]
          const high=value+v,low=v-(high-value)
          if (low) parts[i++]=low
          value=high
        }
        parts.length=i; parts.push(value)
      }
      return new Float(special!==0?special:parts.reduce((a,b)=>a+b,0))
    })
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
        this.bulk(n); this.charge(n>>2)
        for (const weight of iter(data)) {
          const next=cumulative!=null?num(weight):total+num(weight)
          if (!Number.isFinite(next)||next<total) valueError('weights must be finite and nonnegative')
          sums.push(total=next)
        }
        if (!total) valueError('total of weights must be positive')
      }
      // Keep a sparse shuffle so sampling a large range costs only k slots.
      this.bulk(k); this.charge(k>>2)
      if (sample) this.allocate(k*4)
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
      this.charge(x.length>>2)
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
    const maxArgs=new Map([
      ...'append extend remove add discard join partition rpartition removeprefix removesuffix zfill strip lstrip rstrip expandtabs splitlines format_map'.split(' ').map(k=>[k,1]),
      ...'clear copy reverse sort keys values items popitem upper lower casefold capitalize title swapcase isalpha isdigit isdecimal isnumeric isalnum isspace islower isupper isascii'.split(' ').map(k=>[k,0]),
      ...'insert get setdefault center ljust rjust split rsplit'.split(' ').map(k=>[k,2]),
      ...'replace startswith endswith find rfind index rindex count'.split(' ').map(k=>[k,3])
    ])
    const add=(types,names,fn)=>{
      for (const t of types.split(' ')) {
        if (!this.methods.has(t)) this.methods.set(t,new Map())
        for (const n of names.split(' ')) this.methods.get(t).set(n,(x,args,kw)=>{
          const min=n==='insert'||n==='replace'?2:required.has(n)||n==='pop'&&t==='dict'?1:0
          const max=n==='pop'?t==='dict'?2:t==='list'?1:0:n==='count'&&t!=='str'?1:maxArgs.get(n)
          if (args.length>max) typeError(n+'() takes at most '+max+' argument(s) ('+args.length+' given)')
          if (args.length<min) typeError(n+'() expected at least '+min+' argument(s)')
          if (t==='str'&&x.length>=256) m.charge(x.length>>2)
          return fn(x,args,kw,n)
        })
      }
    }
    add('list','append',(x,[v])=>{ this.push(x,v) })
    add('list','extend',function*(x,[v]){
      if (v===x) { m.bulk(x.length); v=x.slice() }
      const it=m.iterator(v)
      for (;;) {
        const n=yield* m.pull(it)
        if (n.done) return
        m.push(x,n.value)
        yield
      }
    })
    add('list','insert',(x,[i,v])=>{ this.size(x.length+1); this.allocate(1); this.charge(x.length>>4); x.splice(intArg(i),0,v) })
    add('list','pop',(x,[i=-1])=>{ const j=indexOf(x,i); this.charge((x.length-j)>>4); return x.splice(j,1)[0] })
    add('list','reverse',x=>{ this.charge(x.length>>4); x.reverse() })
    add('list','sort',function*(x,_,kw) { const result=yield* m.order('sorted',[x],kw); x.splice(0,x.length,...result); return null })
    add('list tuple','count',(x,[v])=>{ this.charge(x.length>>3); return x.reduce((n,y)=>n+equal(y,v,undefined,this),0) })
    add('list tuple','index',(x,[v,start=0,end=x.length])=>{
      this.charge(x.length>>3)
      for (const i of sliceInfo(new Slice(start,end,1),x.length)) if (equal(v,x[i],undefined,this)) return i
      valueError(this.text(v,true)+' is not in '+kind(x))
    })
    add('list','remove',(x,[v])=>{ this.charge(x.length>>3); const i=x.findIndex(y=>equal(y,v,undefined,this)); if (i<0) valueError('list.remove(x): x not in list'); x.splice(i,1) })
    add('list set dict','clear',x=>{ if(Array.isArray(x)) x.length=0; else { x.clear(); indexes.delete(x) } })
    add('list set dict','copy',x=>{
      if (Array.isArray(x)) { this.bulk(x.length); return x.slice() }
      this.allocate(x.size*(x instanceof Map?6:4)+12); this.charge(x.size>>2)
      return x instanceof Map?new Map(x):new Set(x)
    })
    add('dict','items keys values',(x,_,kw,n)=>new DictView(x,n))
    add('dict','get pop setdefault',(x,args,kw,n)=>{
      const [k,v=null]=args, key=keyOf(x,k,false,this)
      if (x.has(key)) { const out=x.get(key); if(n==='pop') this.remove(x,key); return out }
      if (n==='setdefault') this.put(x,key,v)
      if (n==='pop'&&args.length<2) fail('KeyError',this.text(k,true))
      return v
    })
    add('dict','popitem',x=>{ this.charge(x.size>>2); if(!x.size) fail('KeyError','popitem(): dictionary is empty'); const p=[...x].at(-1); this.remove(x,p[0]); return Tuple.from(p) })
    add('dict','update',function*(x,[v],kw){
      if (v instanceof Cursor||v instanceof Instance) {
        const it=m.iterator(v)
        for (;;) {
          const item=yield* m.pull(it)
          if (item.done) break
          const pair=m.array(item.value)
          if (pair.length!==2) valueError('dictionary update sequence element must have length 2')
          m.put(x,pair[0],pair[1]); yield
        }
        v=undefined
      }
      m.updateDict(x,v,kw)
    })
    add('set','add',(x,[v])=>{ this.put(x,v) })
    add('set','discard remove',(x,[v],kw,n)=>{ if (!this.remove(x,keyOf(x,v))&&n==='remove') fail('KeyError',this.text(v,true)) })
    add('set','pop',x=>{ if (!x.size) fail('KeyError','pop from an empty set'); const v=x.values().next().value; this.remove(x,v); return v })
    add('set','update union intersection difference symmetric_difference intersection_update difference_update symmetric_difference_update issubset issuperset isdisjoint',function*(x,args,kw,n){
      const replace=n.endsWith('_update')
      if (replace) n=n.slice(0,-7)
      if (['issubset','issuperset','isdisjoint','symmetric_difference'].includes(n)&&args.length!==1) typeError(n+'() expects one iterable')
      if (n!=='update') { m.allocate(4*x.size); m.charge(x.size>>2) }
      let out=n==='update'?x:new Set(x)
      for (const y of args) {
        const b=new Set()
        const it=m.iterator(y)
        for (;;) {
          const item=yield* m.pull(it)
          if (item.done) break
          m.put(n==='update'?x:b,item.value)
          yield
        }
        if (n==='issubset'||n==='issuperset') return compare(x,n==='issubset'?'<=':'>=',b)
        if (n==='isdisjoint') return !m.op(x,'&',b).size
        if (n!=='update') out=m.op(out,({union:'|',intersection:'&',difference:'-',symmetric_difference:'^'})[n],b)
      }
      if (replace) {
        x.clear(); indexes.delete(x)
        for (const value of out) m.put(x,value)
      } else if (n!=='update') return out
    })
    const string=x=>{ if (!isStr(x)) typeError('expected str, got '+kind(x)); return x }
    add('str','upper lower casefold capitalize title swapcase',(s,_,kw,n)=>this.str(
      n==='upper'?s.toUpperCase():n==='casefold'?s.toLowerCase().replaceAll('ß','ss').replaceAll('ς','σ'):n==='capitalize'?s.slice(0,1).toUpperCase()+s.slice(1).toLowerCase():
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
    add('str','join',function*(s,[v]){
      if (Array.isArray(v)) {
        m.charge(v.length>>1)
        let n=0
        for (let i=0;i<v.length;i++) n=m.size(n+(i?s.length:0)+string(v[i]).length,true)
        return v.join(s)
      }
      let out='',i=0
      const it=m.iterator(v)
      for (;;) {
        const n=yield* m.pull(it)
        if (n.done) return out
        m.charge(2); m.size(++i); out=m.str(out+(i>1?s:'')+string(n.value)); yield
      }
    })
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
      this.size(3)
      const i=n==='partition'?s.indexOf(v):s.lastIndexOf(v)
      return i<0?n==='partition'?Tuple.of(s,'',''):Tuple.of('','',s):Tuple.of(s.slice(0,i),v,s.slice(i+v.length))
    })
    add('str','format format_map',(s,args,kw,name)=>{
      if (name==='format_map') kw=args.shift()
      let i=0
      const expand=(s,depth=0)=>{
        if (depth>2) valueError('Max string recursion exceeded')
        let out=''
        for (let j=0;j<s.length;) {
          const c=s[j++]
          if ((c==='{'||c==='}')&&s[j]===c) { out+=c; j++; continue }
          if (c!=='{') { if (c==='}') valueError("Single '}' encountered in format string"); out+=c; continue }
          let start=j,level=1
          while (level&&j<s.length) { if (s[j]==='{') level++; if (s[j++]==='}') level-- }
          if (level) valueError("expected '}' before end of string")
          const field=s.slice(start,j-1), colon=field.indexOf(':')
          const [path,conv]=(colon<0?field:field.slice(0,colon)).split('!')
          const key=path.split(/[.[]/,1)[0]
          let v=key===''?args[i++]:/^\d+$/.test(key)?args[+key]:kw.get(key)
          if (v===undefined) fail('KeyError',key)
          for (const [,attr,index] of path.slice(key.length).matchAll(/\.([\w]+)|\[([^\]]+)\]/g))
            v=attr?this.attr(v,attr):this.sub(v,/^\d+$/.test(index)?+index:index)
          if (conv||v instanceof Instance) v=this.text(v,conv==='r'||conv==='a')
          out=this.str(out+this.format(v,colon<0?'':expand(field.slice(colon+1),depth+1)))
        }
        return this.str(out)
      }
      return expand(s)
    })
  }
}
export function createRun(program,options={}) {
  const m=new Machine(options)
  let task=m.block(program,m.global), status='running'
  return {
    get waitFor() { return m.waitFor },
    get spent() { return m.spent||0 },
    limitMessage(limit) {
      const loop=m.loop
      return 'line '+m.line+': Step budget reached ('+limit+' steps).'+(loop?' The loop on line '+loop.line+' began '+loop.count+' iterations.':'')
    },
    get error() { return m.error },
    get line() { return m.line },
    inspect() { return m.inspect() },
    wake() { m.waitFor=null; if(status==='waiting') status='running' },
    has(name) { return m.global.vars.has(name) },
    callable(name) { const v=m.global.vars.get(name); return v instanceof Callable||v instanceof Klass||v instanceof Instance&&!!v.cls.lookup('__call__') },
    get(name) { if (m.global.vars.has(name)) return m.plain(m.global.vars.get(name)) },
    call(name,args=[]) {
      if (status!=='done') throw new Error('run must be done before call()')
      m.frames++
      task=m.invoke(m.global.get(name),args.map(x=>m.fromJS(x)))
      status='running'
    },
    step(n=1) {
      if (status!=='running') return status
      let i=0
      try {
        for (;i<n;i++) {
          if (m.debt) { const paid=Math.min(n-i,m.debt); m.debt-=paid; i+=paid-1; continue }
          const next=task.next()
          if (m.stop) throw m.stop
          if (next.done) {
            if (m.openFiles?.size) {
              for (const file of m.openFiles) file.flush()
              m.notice('files','Open file writes are saved at the end of the program or frame.')
            }
            if ((m.frames||m.global.vars.has('frame'))&&
                (m.allocated>=262144||m.frames&&!(m.frames%128)&&m.allocated>=32768)) {
              task=m.inventory(); continue
            }
            return status='done'
          }
          if (m.waitFor!==null) return status='waiting'
        }
      } catch (err) {
        const f=m.fault(err)
        m.error={line:f.line||m.line,message:String(f)}
        if (f.hint) m.error.hint=f.hint
        if (f.values&&Object.keys(f.values).length) m.error.values=f.values
        status='error'
      } finally { m.spent=Math.min(n,i+1) }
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

