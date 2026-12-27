// Parse percent fields left to right. Stars consume arguments before the value.
export function percent(m, spec, operand, py) {
  const {Tuple, Float, Instance, kind, length, isNum, fail, fixed, roundedDigits} = py
  const tuple=operand instanceof Tuple, mapping=operand instanceof Map||operand instanceof Instance&&!!operand.cls.lookup('__getitem__')
  const error=msg=>fail('TypeError',msg), invalid=msg=>fail('ValueError',msg)
  let pos=0, at=0, out='', args=tuple?operand:[operand]
  const take=()=>{
    if (pos>=args.length) error('not enough arguments for format string')
    return args[pos++]
  }
  const field=()=>{
    if (spec[at]==='*') {
      at++
      const n=take()
      if (!['bool','int'].includes(kind(n))) error('* wants int')
      if (typeof n==='bigint') fail('OverflowError','Python int too large to convert to C ssize_t')
      return +n
    }
    const start=at
    while (at<spec.length&&spec[at]>='0'&&spec[at]<='9') at++
    return Number(spec.slice(start,at))
  }
  while (at<spec.length) {
    const i=spec.indexOf('%',at)
    if (i<0) { out=m.str(out+spec.slice(at)); break }
    out=m.str(out+spec.slice(at,i)); at=i+1
    if (spec[at]==='%') { out=m.str(out+'%'); at++; continue }
    if (spec[at]==='(') {
      if (!mapping) error('format requires a mapping')
      const start=++at
      let depth=1
      while (depth&&at<spec.length) {
        if (spec[at]==='(') depth++
        if (spec[at++]===')') depth--
      }
      if (depth) invalid('incomplete format key')
      args=[m.sub(operand,spec.slice(start,at-1))]; pos=0
    }
    const start=at
    while (at<spec.length&&'#0- +'.includes(spec[at])) at++
    const flags=spec.slice(start,at), alt=flags.includes('#')
    let w=field(), p
    const left=w<0||flags.includes('-')
    w=m.size(Math.abs(w),true)
    if (spec[at]==='.') { at++; p=m.size(Math.max(0,field()),true) }
    if ('hlL'.includes(spec[at])) at++
    if (at>=spec.length) invalid('incomplete format')
    const c=spec[at++]
    let v=take()
    if (v instanceof Instance&&!('sra'.includes(c))) {
      v=m.numericProtocol(v,'diu'.includes(c)?['__int__','__index__']:'fFeEgG'.includes(c)?['__float__','__index__']:['__index__'])
    }
    let prefix='', s, numeric=false
    if ('sra'.includes(c)) {
      s=m.render(v,c!=='s')
      if (c==='a') s=m.str(s.replace(/[^\x00-\x7f]/gu,ch=>{
        const n=ch.codePointAt(0)
        return n<=255?'\\x'+n.toString(16).padStart(2,'0'):n<=65535?'\\u'+n.toString(16).padStart(4,'0'):'\\U'+n.toString(16).padStart(8,'0')
      }))
      if (p!==undefined) s=[...s].slice(0,p).join('')
    } else if (c==='c') {
      if (typeof v==='string'&&length(v)===1) s=v
      else {
        if (!['bool','int'].includes(kind(v))) error('%c requires int or char')
        if (v<0||v>0x10ffff) fail('OverflowError','%c arg not in range(0x110000)')
        s=String.fromCodePoint(+v)
      }
    } else if ('diuoxXeEfFgG'.includes(c)) {
      numeric=true
      const base='oxX'.includes(c), integral='diu'.includes(c)||base
      if (base&&(!isNum(v)||v instanceof Float)) error('%'+c+' format: an integer is required, not '+kind(v))
      if (!isNum(v)) error(integral?'%'+c+' format: a real number is required, not '+kind(v):'must be real number, not '+kind(v))
      let n=typeof v==='bigint'?v:Number(v)
      if (integral) {
        if (Number.isNaN(n)) invalid('cannot convert float NaN to integer')
        if (n===Infinity||n===-Infinity) fail('OverflowError','cannot convert float infinity to integer')
        if (typeof n!=='bigint') n=BigInt(Math.trunc(n))
        s=(n<0?-n:n).toString(base?c==='o'?8:16:10).padStart(p??1,'0')
      } else {
        if (typeof n==='bigint'&&!Number.isFinite(Number(n))) fail('OverflowError','int too large to convert to float')
        const x=Math.abs(Number(n)), fmt=c.toLowerCase()
        p??=6
        if (!Number.isFinite(x)) s=Number.isNaN(x)?'nan':'inf'
        else if (fmt==='f') s=fixed(x,Math.min(1100,p))+(p===0&&alt?'.':'')+'0'.repeat(Math.max(0,p-1100))
        else {
          const g=fmt==='g', digits=g?p||1:p+1
          let exp=x===0?0:Number(x.toExponential(40).split('e')[1])
          const d=Math.min(1100,digits)
          let raw=String(roundedDigits(x,d-1-exp)).padStart(d,'0')
          if (raw.length>d) { exp++; raw=raw.slice(0,d) }
          raw+='0'.repeat(digits-d)
          const scientific=!g||exp< -4||exp>=digits
          const cut=scientific?1:exp+1
          s=cut<=0?'0.'+'0'.repeat(-cut)+raw:raw.slice(0,cut)+'.'+raw.slice(cut)
          if (!alt) {
            if (g) while(s.endsWith('0')) s=s.slice(0,-1)
            if (s.endsWith('.')) s=s.slice(0,-1)
          }
          if (scientific) s+='e'+(exp<0?'-':'+')+String(Math.abs(exp)).padStart(2,'0')
        }
      }
      if ('XFEG'.includes(c)) s=s.toUpperCase()
      prefix=(n<0||Object.is(n,-0)?'-':flags.includes('+')?'+':flags.includes(' ')?' ':'')+(base&&alt?'0'+c:'')
    } else invalid("unsupported format character '"+c+"' (0x"+c.codePointAt(0).toString(16)+') at index '+length(spec.slice(0,at-1)))
    const gap=Math.max(0,w-length(s)-prefix.length)
    const pad=(numeric&&!left&&flags.includes('0')?'0':' ').repeat(gap)
    out=m.str(out+(left?prefix+s+pad:pad.startsWith('0')?prefix+pad+s:pad+prefix+s))
  }
  if (pos<args.length&&!mapping&&!(!tuple&&Array.isArray(operand))) error('not all arguments converted during string formatting')
  return out
}
