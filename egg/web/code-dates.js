// UTC arithmetic only. The machine supplies elapsed world seconds from the epoch.
export function installDates(m,{module,fn,Klass,Instance,Tuple,Float,num,intArg,valueError,fail,unsupported}) {
  const day=86400000, pad=(n,k=2)=>String(n).padStart(k,'0')
  const epoch=(y,mo,d,h=0,mi=0,s=0,ms=0)=>{
    const dt=new Date(0)
    dt.setUTCFullYear(y,mo-1,d); dt.setUTCHours(h,mi,s,ms)
    if (!Number.isFinite(+dt)) valueError('date out of range')
    return +dt
  }
  const weekday=t=>(new Date(t).getUTCDay()+6)%7
  const days=(y,mo)=>new Date(epoch(y,mo+1,0)).getUTCDate()
  module('calendar',{
    isleap:([y])=>y%4===0&&(y%100!==0||y%400===0),
    monthrange:([y,mo])=>Tuple.of(weekday(epoch(y,mo,1)),days(y,mo)),
    monthcalendar:([y,mo])=>{
      const weeks=[],n=days(y,mo)
      for (let i=1-weekday(epoch(y,mo,1));i<=n;i+=7)
        m.push(weeks,Array.from({length:m.bulk(7)},(_,j)=>i+j<1||i+j>n?0:i+j))
      return weeks
    }
  })
  const date=new Klass('date',new Map(),m.object), datetime=new Klass('datetime',new Map(),date)
  const delta=new Klass('timedelta',new Map(),m.object),zone=new Klass('timezone',new Map(),m.object)
  const method=(cls,k,f)=>cls.fields.set(k,fn(k,f))
  const duration=ms=>{
    m.allocate(42)
    if (!Number.isSafeInteger(Math.trunc(ms))) fail('OverflowError','timedelta too large')
    const x=new Instance(delta,m)
    x.ms=ms
    const days=Math.floor(ms/day),rest=ms-days*day
    x.fields.set('days',days); x.fields.set('seconds',Math.floor(rest/1000)); x.fields.set('microseconds',Math.round(rest%1000*1000))
    return x
  }
  const units={days:day,seconds:1000,microseconds:.001,milliseconds:1,minutes:60000,hours:3600000,weeks:7*day}
  delta.construct=(args,kw)=>{
    const keys=Object.keys(units)
    if (args.length>keys.length) fail('TypeError','too many arguments for timedelta')
    for (const k of kw.keys()) {
      if (!keys.includes(k)) fail('TypeError','unexpected argument for timedelta: '+k)
      if (keys.indexOf(k)<args.length) fail('TypeError','multiple values for '+k)
    }
    return duration(keys.reduce((n,k,i)=>n+num(args[i]??kw.get(k)??0)*units[k],0))
  }
  method(delta,'total_seconds',([x])=>new Float(x.ms/1000))
  method(delta,'__neg__',([x])=>duration(-x.ms))
  method(delta,'__str__',([x])=>{
    const d=x.fields.get('days'),s=x.fields.get('seconds')
    const fraction=x.fields.get('microseconds')
    return (d?d+' day'+(Math.abs(d)===1?'':'s')+', ':'')+Math.floor(s/3600)+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60)+(fraction?'.'+pad(fraction,6):'')
  })
  for (const k of ['__mul__','__rmul__']) method(delta,k,([x,n])=>duration(x.ms*num(n)))
  zone.construct=([d])=>{
    if (d?.cls!==delta||Math.abs(d.ms)>=day) valueError('invalid timezone offset')
    const z=new Instance(zone,m); z.offset=d.ms; return z
  }
  const utc=zone.construct([duration(0)])
  zone.fields.set('utc',utc)
  const names=['year','month','day','hour','minute','second','microsecond','tzinfo']
  const make=(cls,ms,tz=null)=>{
    if (tz!==null&&tz?.cls!==zone) valueError('invalid timezone')
    const d=new Date(ms)
    if (!Number.isFinite(ms)||d.getUTCFullYear()<1||d.getUTCFullYear()>9999) valueError('date out of range')
    m.allocate(cls===date?48:76)
    const x=new Instance(cls,m)
    x.ms=cls===date?Math.floor(ms/day)*day:ms
    const a=[d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes(),d.getUTCSeconds(),Math.round((ms-Math.floor(ms/1000)*1000)*1000),tz]
    names.slice(0,cls===date?3:8).forEach((k,i)=>x.fields.set(k,a[i]))
    return x
  }
  const offset=x=>x.fields.get('tzinfo')?.offset||0
  const mixed=(x,y)=>!!x.fields.get('tzinfo')!==!!y.fields.get('tzinfo')
  const absolute=x=>x.ms-offset(x)
  const add=(x,y,sign)=>{
    if (x?.cls===delta&&y?.cls===delta) return duration(x.ms+sign*y.ms)
    if (x?.cls===delta&&sign===1) [x,y]=[y,x]
    if (x?.cls!==date&&x?.cls!==datetime) return unsupported
    if (y?.cls===delta) return make(x.cls,x.ms+sign*(x.cls===date?y.fields.get('days')*day:y.ms),x.fields.get('tzinfo'))
    if (sign<0&&y?.cls===x.cls&&mixed(x,y)) fail('TypeError','cannot subtract offset-naive and offset-aware datetimes')
    if (sign<0&&y?.cls===x.cls) return duration(absolute(x)-absolute(y))
    return unsupported
  }
  for (const cls of [date,delta]) {
    method(cls,'__add__',([x,y])=>add(x,y,1))
    method(cls,'__sub__',([x,y])=>add(x,y,-1))
    for (const [key,op] of Object.entries({eq:(a,b)=>a===b,lt:(a,b)=>a<b,le:(a,b)=>a<=b,gt:(a,b)=>a>b,ge:(a,b)=>a>=b}))
      method(cls,'__'+key+'__',([x,y])=>x.cls!==y?.cls?unsupported:mixed(x,y)?key==='eq'?false:fail('TypeError','cannot compare naive and aware datetimes'):op(absolute(x),absolute(y)))
  }
  const format=(x,s)=>{
    m.charge(s.length>>2)
    const [y,mo,d,h,mi,sec,micro]=names.map(k=>x.fields.get(k)??0)
    const codes=new Map(Object.entries({Y:pad(y,4),y:pad(y%100),m:pad(mo),d:pad(d),H:pad(h),M:pad(mi),S:pad(sec),f:pad(micro,6),
      A:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][weekday(x.ms)],
      B:'January February March April May June July August September October November December'.split(' ')[mo-1],
      j:pad(Math.floor((x.ms-epoch(y,1,1))/day)+1,3),w:String((weekday(x.ms)+1)%7),'%':'%'}))
    codes.set('a',codes.get('A').slice(0,3)); codes.set('b',codes.get('B').slice(0,3))
    return m.str(s.replace(/%(.)/g,(_,k)=>codes.get(k)??valueError("This computer's Python cannot do %"+k+" yet. Use %Y-%m-%d.")))
  }
  const iso=(x,sep)=>{
    let text=format(x,'%Y-%m-%d')
    if (x.cls===datetime) {
      text+=sep+format(x,'%H:%M:%S')
      if (x.fields.get('microsecond')) text+='.'+format(x,'%f')
      const n=Math.abs(offset(x))/60000
      if (x.fields.get('tzinfo')) text+=(offset(x)<0?'-':'+')+pad(Math.floor(n/60))+':'+pad(n%60)
    }
    return m.str(text)
  }
  for (const cls of [date,datetime]) {
    cls.construct=(args,kw=new Map())=>{
      const n=cls===date?3:8
      if (args.length>n) fail('TypeError','too many arguments for '+cls.name)
      for (const key of kw.keys()) {
        const i=names.indexOf(key)
        if (i<0||i>=n) fail('TypeError',"This computer's Python cannot do "+cls.name+" with "+key+" yet.")
        if (i<args.length) fail('TypeError','multiple values for '+key)
      }
      const [y,mo,d,h,mi,s,us,tz]=names.map((k,i)=>i===7?args[i]??kw.get(k)??null:intArg(args[i]??kw.get(k)??0))
      if (y<1||y>9999||mo<1||mo>12||d<1||d>days(y,mo)||h<0||h>23||mi<0||mi>59||s<0||s>59||us<0||us>999999) valueError('invalid date or time')
      return make(cls,epoch(y,mo,d,h,mi,s)+us/1000,tz)
    }
    method(cls,'today',()=>make(cls,m.clock()*1000))
    method(cls,'fromtimestamp',([t,tz])=>make(cls,num(t)*1000+(tz?.offset||0),tz))
    method(cls,'fromisoformat',([s])=>{
      const match=/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,6}))?)?)?(Z)?$/.exec(s)
      if (!match) valueError('invalid ISO date')
      if (cls===date) {
        if (match[4]) valueError('invalid ISO date')
        return cls.construct(match.slice(1,4).map(Number))
      }
      return cls.construct([...match.slice(1,7).map(v=>Number(v||0)),Number((match[7]||'').padEnd(6,'0')),match[8]?utc:null])
    })
  }
  method(datetime,'now',([tz],kw)=>{ tz??=kw.get('tz'); return make(datetime,m.clock()*1000+(tz?.offset||0),tz) })
  method(datetime,'utcnow',()=>make(datetime,m.clock()*1000))
  method(datetime,'timestamp',([x])=>new Float(absolute(x)/1000))
  method(datetime,'date',([x])=>make(date,x.ms))
  method(datetime,'astimezone',([x,tz=utc])=>make(datetime,absolute(x)+tz.offset,tz))
  method(datetime,'strptime',([s,fmt])=>{
    m.charge((fmt.length+s.length)>>3)
    const codes='YmdHMS',args=[1900,1,1,0,0,0]
    let j=0
    for (let i=0;i<fmt.length;i++) {
      if (fmt[i]!=='%') { if (fmt[i]!==s[j++]) valueError('date does not match format'); continue }
      const at=codes.indexOf(fmt[++i]),width=at===0?4:2
      if (at<0) valueError("This computer's Python cannot do that date format yet. Use %Y-%m-%d.")
      const part=s.slice(j,j+width)
      if (part.length!==width||!/^[0-9]+$/.test(part)) valueError('date does not match format')
      args[at]=Number(part); j+=width
    }
    if (j!==s.length) valueError('unconverted data remains')
    return datetime.construct(args)
  })
  method(date,'replace',([x],kw)=>{
    const data=new Map(x.fields)
    for (const [k,v] of kw) data.set(k,v)
    return x.cls.construct([],data)
  })
  method(date,'weekday',([x])=>weekday(x.ms))
  method(date,'isoweekday',([x])=>weekday(x.ms)+1)
  method(date,'isocalendar',([x])=>{
    const thu=Math.floor(x.ms/day)*day+(3-weekday(x.ms))*day,y=new Date(thu).getUTCFullYear()
    return Tuple.of(y,1+Math.floor((thu-epoch(y,1,1))/(7*day)),weekday(x.ms)+1)
  })
  method(date,'isoformat',([x,sep,...args],kw)=>{
    if (args.length||[...kw.keys()].some(k=>k!=='sep')) fail('NotImplementedError',"This computer's Python cannot do custom ISO timespec yet.")
    sep??=kw.get('sep')??'T'
    if (typeof sep!=='string'||sep.length!==1) fail('TypeError','sep must be a single character')
    return iso(x,sep)
  })
  method(date,'__str__',([x])=>iso(x,' '))
  method(date,'strftime',([x,s])=>format(x,s))
  method(date,'__format__',([x,s])=>s?format(x,s):iso(x,' '))
  module('datetime',{date,datetime,timedelta:delta,timezone:zone})
}
