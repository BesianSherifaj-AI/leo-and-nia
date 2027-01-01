// A compact notation for the same editable parts and links. No implicit parts,
// programs or networks. Every mount, supply and connection is named by the maker.
import {machineLine} from './machineSheet.js'
import {settings,sources,controls as handControls} from './machineKit.js'
import {holdsMany,shaftPoint,highInput,parts as catalogue,partSpec,rotate,extents,settingsOf} from './circuits.js'

const measures=/^([-+]?(?:\d+\.?\d*|\.\d+))(mm|cm|m)$/i
function tokensOf(line){
  const [head]=line.trim().split(/[\s(]/),op=head.toLowerCase()
  if(/^(?:new|save|program|saveturn|transfer)\b/i.test(head)||head.startsWith('{'))return line.trim().split(/\s+/)
  let tokens=line.replace(/[\[\](),=]|->|\u2192/g,' ').trim().split(/\s+/)
  if(['wire','fit','snap','power','mount'].includes(op)&&tokens[2]==='to'&&tokens.length===4)tokens.splice(2,1)
  if(op==='add'){
    if(tokens[3]==='at')tokens.splice(3,1)
    const lookup=t=>t?.toLowerCase()==='tire'?'tyre':Object.keys(catalogue).find(k=>k.toLowerCase()===t?.toLowerCase())
    const type=lookup(tokens[2])
    if(type)tokens[2]=type
    else if(!tokens[2]?.includes('.')&&lookup(tokens[1]))tokens[1]=lookup(tokens[1])
  }
  if(['frame','add','box','ball','cube','sphere','move','resize','copy','mirror'].includes(op)){
    const first=op==='add'||op==='copy'?3:op==='mirror'?4:2
    for(let i=first;i<tokens.length;i++){
      const m=measures.exec(tokens[i])
      if(!m)continue
      if(Object.hasOwn(settings,tokens[i-1])&&!['rangeM','strokeM'].includes(tokens[i-1]))
        throw Error(tokens[i-1]+' is not a length.')
      tokens[i]=String(+m[1]/{mm:1000,cm:100,m:1}[m[2].toLowerCase()])
    }
  }
  if(op==='cube'||op==='sphere')tokens[0]=op==='cube'?'box':'ball'
  return tokens
}
const num=v=>{
  if(v==null||!Number.isFinite(Number(v)))throw Error('Expected a number, got '+(v??'nothing'))
  return Number(v)
}
// What people call pieces that are written in another way.
const flat=/^(?:planks?|boards?|wood|panels?|beams?|plates?|base|sides?|legs?|walls?|shelf|rods?|bars?)$/i,cord=/^(?:wires?|cables?|cords?)$/i
const faces={left:[0,-1],right:[0,1],bottom:[1,-1],top:[1,1],front:[2,-1],back:[2,1]}
function faceOffset(base,part,face,u=0,v=0){
  if(!Object.hasOwn(faces,face))throw Error('Face must be '+Object.keys(faces).join(', '))
  const [axis,sign]=faces[face],a=partSpec(base).size,b=partSpec(part).size
  const pos=[num(u),num(v)]
  pos.splice(axis,0,sign*(a[axis]+b[axis])/2)
  return rotate(pos,base.rot).map((x,i)=>x+base.at[i])
}
function fit(a,pinA,b,pinB){
  const endpoint=(p,name,other)=>{
    const {ports,size}=partSpec(p),port=ports[name]
    if(port?.type!=='shaft'){
      const shafts=Object.keys(ports).filter(k=>ports[k].type==='shaft').map(k=>p.id+'.'+k)
      throw Error((port?p.id+'.'+name+' is a '+port.type+' pin, fit joins shaft pins.':p.id+' is a '+p.kind+' and has no pin '+name+'. Its pins: '+Object.keys(ports).join(', ')+'.')+' '+(shafts.length?'Shaft pin'+(shafts.length>1?'s':'')+' of '+p.id+': '+shafts.join(', ')+'.':p.id+' has no shaft pin.'))
    }
    return rotate(shaftPoint(port,other,size),p.rot)
  }
  const x=endpoint(a,pinA,pinB),y=endpoint(b,pinB,pinA)
  return x.map((v,i)=>a.at[i]+v-y[i])
}

// A machine sheet, whichever command it arrived with. None of this is Python.
export const isSheet=text=>/^\s*(?:assemble\s+indicator\b|new\s+(?:assembly|solid)\b|revise\s*;|add\s+\w+\s+\w+|mount\s+\w+\s+\w+|power\s+\w+\s+\w+|wire\s+\w+\.\w+\s+\w+\.\w+)/i.test(String(text||''))
const closes=t=>/^(?:stand|test|save|build)\b/i.test(t),opens=t=>/^new\s+(?:assembly|solid)\b/i.test(t)
const added_=r=>/^(?:add|frame|box|ball|turn)\s+([\w-]+)/i.exec(r||'')?.[1]
// "revise; 1 new assembly car; 2 add f frame; ... build" writes every line anew.
// That is a whole sheet, nothing of the earlier one stays below it.
function wholeSheet(rows,previous){
  const plain=[]
  for(const row of rows){
    const m=/^(\d+)[.):]?\s+(.*)$/.exec(row)
    if(m&&Number(m[1])!==plain.length+1||/^[+-]/.test(row))return
    plain.push(m?m[2]:row)
  }
  const numbered=/^\d/.test(rows[0]||''),known=new Set((previous||[]).map(added_).filter(Boolean)),ids=plain.map(added_).filter(Boolean)
  if(plain.length<4||!closes(plain.at(-1))||!plain.some(opens)&&!previous?.some(opens))return
  if(!numbered&&!opens(plain[0])&&!(ids.length&&ids.some(id=>known.has(id))))return
  if(plain.some(opens))return plain
  // "remove w1; add w1 wheel on f left ..." changes the earlier sheet, it does not write it anew.
  if(plain.some(r=>known.has(/^remove\s+([\w-]+)/i.exec(r)?.[1])))return
  // A part that is still used but not written again keeps its earlier line.
  const used=new Set(plain.flatMap(r=>/^(?:wire|connect|power|mount|fit|snap|add)\b/i.test(r)?r.split(/[\s,=]+|->/).slice(1).map(w=>w.split('.')[0]):[]))
  const kept=previous.filter(r=>{const id=added_(r);return id&&used.has(id)&&!ids.includes(id)})
  return Object.assign([previous.find(opens),...kept,...plain],{told:kept.length?['Kept from the earlier sheet, because it is still used: '+kept.join('; ')+'.']:[]})
}
// "revise; 9 add m motor 0 0 -0.6" while line 4 adds m already: the newer words count, in the place of the old ones.
function newerWords(next,fresh){
  const told=[],kind=r=>/^add\s+[\w-]+\s+(\w+)/i.exec(r)?.[1]?.toLowerCase()
  for(const id of new Set(fresh.map(added_).filter(Boolean))){
    const at=next.map((r,i)=>added_(r)===id&&kind(r)?i:-1).filter(i=>i>=0)
    if(at.length<2||new Set(at.map(i=>kind(next[i]))).size>1||next.some((r,i)=>i>at[0]&&i<at.at(-1)&&new RegExp('^remove\\s+'+id+'\\b','i').test(r)))continue
    const word=at.map(i=>next[i]).findLast(r=>fresh.includes(r)),old=at.map(i=>next[i]).find(r=>r!==word)
    for(const i of at)next[i]=''
    next[at[0]]=word
    if(old)told.push(id+' was in the sheet already. “'+word+'” took the place of “'+old+'”.')
  }
  return told
}
export function lines(text,previous){
  if(typeof text!=='string'||text.length>6000)throw Error('Sheet limit is 6000 characters.')
  let rows=text.split(/[;\n]/).map(t=>t.trim()).filter(Boolean)
  if(previous&&(/^\d+\s+/.test(rows[0])||rows.length===1&&/^(?:ops\s+)?(?:list|show)(?:\s+(?:ops|lines|sheet|all))?$/i.test(rows[0])))rows.unshift('revise')
  if(rows[0]==='revise'){
    const whole=wholeSheet(rows.slice(1),previous)
    if(whole)return whole.length>80?lines(whole.join(';')):whole
    if(!previous?.length)throw Error('There is no earlier sheet to revise. A sheet begins with new assembly NAME.')
    const next=previous.slice(),added=[],fresh=[]
    let asked=false
    for(const edit of rows.slice(1)){
      if(edit==='revise')continue
      // "16 ops list" asks to see the sheet. It is no line of it.
      if(/^(?:\d+\s+|\+\s*)?(?:ops\s+)?(?:list|show|print|view)(?:\s+(?:ops|lines|sheet|all))?$/i.test(edit)){asked=true;continue}
      const m=edit.replace(/^-(\d+)$/,'$1').match(/^(\d+|\+)\s*(.*)$/)
      fresh.push(m?m[2]:edit)
      if(!m){next.push(edit);continue}
      if(m[1]==='+'){added.push(m[2]);continue}
      const index=Number(m[1])-1
      if(index<0)throw Error('Unknown line '+m[1])
      // A number behind the last line continues the sheet.
      if(index>next.length){if(m[2])next.push(m[2]);continue}
      const gone=/^(?:delete|remove|-)(?:\s+(?:line\s+)?(\d+))?$/i.exec(m[2])
      next[index]=gone&&(!gone[1]||gone[1]===m[1])?'':m[2]
    }
    // Numbers mean the sheet as it was shown, so lines added with + come last. They go before the closing stand, test, save and build.
    const rank=line=>/^(?:test|save|build)\b/i.test(line)?2:/^stand\b/i.test(line)?1:0
    for(const line of added){
      let end=next.length
      while(end&&(!next[end-1]&&rank(line)<2||rank(next[end-1]||'')>rank(line)))end--
      next.splice(end,0,line)
    }
    const told=newerWords(next,fresh)
    rows=next.filter(Boolean)
    if(asked){
      told.unshift('The sheet now: '+rows.map((r,i)=>(i+1)+' '+r).join(' ; '))
      // Whoever only wants to look does not get another copy built.
      if(fresh.every(t=>/^(?:stand|test)\b/i.test(t))){rows=rows.filter(t=>!/^(?:save|build)\b/i.test(t));if(!rows.some(t=>/^test\b/i.test(t)))rows.push('test');Object.defineProperty(rows,'look',{value:true})}
    }
    // A part whose line was written over is missed later on. Keep where it stood.
    const adds=added_,lost={}
    previous.forEach((r,i)=>{const id=adds(r);if(id&&!next.some(q=>adds(q)===id))lost[id]='Line '+(i+1)+' was “'+r+'” until your revise '+(next[i]?'wrote “'+next[i]+'” there. ':'deleted it. ')})
    Object.defineProperty(rows,'lost',{value:lost});Object.defineProperty(rows,'told',{value:told})
  }
  if(rows.join(';').length>6000)throw Error('Sheet limit is 6000 characters.')
  if(!rows.length||rows.length>80)throw Error('Use 1 to 80 commands.')
  return rows
}
export function sheet(rows,initial,shelf={},notices=[]){
  const parts=new Map((initial?.data.parts||[]).map(p=>[p.id,structuredClone(p)])),ops=[]
  notices.push(...rows.told||[])
  let later=()=>'',now=0
  function find(id){
    if(!parts.has(id))throw Error('No part '+id+'. '+(rows.lost?.[id]||'')+later(id)+(Object.hasOwn(faces,id)?id+' is a face, it comes after the part: add NEW_ID KIND on PART '+id+'. ':'')+'Available: '+([...parts.keys()].join(' ')||'none yet, start with frame ID W H D'))
    return parts.get(id)
  }
  let links=(initial?.data.links||[]).slice()
  let roomy=null
  // A tank has outlet and a switch has out. Either word finds the only such pin.
  function named(name){
    const [id,key,...extra]=name.split('.')
    if(extra.length||!key||!parts.has(id))return name
    const ports=Object.keys(partSpec(parts.get(id)).ports)
    if(ports.includes(key)||!/^(in|out|inlet|outlet|input|output)$/.test(key))return name
    const same=ports.filter(q=>q.startsWith(key.startsWith('in')?'in':'out'))
    if(!same.length&&key.startsWith('out')&&sources.has(parts.get(id).kind))return id+'.plus'
    return same.length===1?id+'.'+same[0]:name
  }
  // An axle has two ends and no pin called shaft. The free one is meant.
  function shaftEnd(id,word){
    if(!parts.has(id))return null
    const {ports}=partSpec(parts.get(id)),turns=Object.keys(ports).filter(k=>ports[k].type==='shaft')
    if(turns.includes(word))return word
    if(/^(shaft|end|axle|pin)$/.test(word)&&!Object.hasOwn(ports,word)&&turns.length){
      const by=name=>links.map(l=>l.a===name?l.b:l.b===name?l.a:'').find(Boolean)
      const free=turns.find(k=>!by(id+'.'+k))
      return free||turns.at(-1)
    }
    return turns.length>1&&turns.find(k=>Math.sign(ports[k].at[0])===({left:-1,right:1})[word])||null
  }
  function shaftEnds(id,guest){
    const by=name=>links.map(l=>l.a===name?l.b:l.b===name?l.a:'').find(Boolean)
    const turns=p=>{const {ports}=partSpec(p);return Object.keys(ports).filter(k=>ports[k].type==='shaft')}
    const open=[...parts.values()].filter(q=>q.id!==guest).flatMap(q=>turns(q).map(k=>q.id+'.'+k).filter(n=>!by(n)))
    const own=guest&&parts.has(guest)?turns(find(guest)):[]
    return 'Shaft ends of '+id+': '+turns(find(id)).map(k=>id+'.'+k+(by(id+'.'+k)?' holds '+by(id+'.'+k):' is free')).join(', ')+'. '+
      (open.length?'Free shaft pins on this sheet: '+open.join(', ')+'.':'No other part here has a free shaft pin.')+
      (own.length>1?' '+guest+' itself has two, '+own.join(' and ')+', so it can sit between two parts.':'')
  }
  const onShaft=name=>{const [id,k,...x]=String(name).split('.'),end=k&&!x.length&&shaftEnd(id,k);return end?id+'.'+end:name}
  function pin(name){
    const [id,key,...extra]=name.split('.'),p=find(id),ports=partSpec(p).ports
    if(!key)throw Error('Which pin on '+id+'? '+Object.keys(ports).map(k=>id+'.'+k).join(' or ')+'.')
    if(extra.length||!Object.hasOwn(ports,key))throw Error('No pin '+name+' on '+p.kind+'. Pins: '+Object.keys(ports).join(', ')+(
      p.kind==='transmitter'?'. A transmitter sends what arrives at its in by radio, to every receiver on the same channel, so no wire joins the two':
      p.kind==='receiver'?'. A receiver gives at its out what a transmitter on the same channel sends, so no wire joins the two':''))
    return ports[key]
  }
  // Two parts that already turn on one shaft need no second joint. A gear or belt changes the speed, so it ends the shaft.
  function sameShaft(x,y){
    const rigid=id=>{const p=parts.get(id),ports=p&&partSpec(p).ports;return !!ports&&(p.kind==='axle'||!ports.b)}
    if(x===y||!rigid(x)||!rigid(y))return false
    const seen=[x]
    for(const id of seen)if(rigid(id))for(const l of links)for(const [a,b] of [[l.a,l.b],[l.b,l.a]]){
      const [from,key]=a.split('.'),to=b.split('.')[0]
      if(from!==id||seen.includes(to)||partSpec(find(id)).ports[key]?.type!=='shaft')continue
      if(to===y)return true
      seen.push(to)
    }
    return false
  }
  // The side of a part where its rope or rod comes out.
  function ropeFace(port){
    const at=port.at||[1,0,0],k=at.findIndex(v=>Math.abs(v)===Math.max(...at.map(Math.abs)))
    return Object.keys(faces).find(f=>faces[f][0]===k&&faces[f][1]===(at[k]<0?-1:1))
  }
  // Resolve before positioning. The second connection uses the far face of the hub.
  function ends(a,b){
    const used=name=>links.some(l=>l.a===name||l.b===name)
    const opposite=(id,k)=>{
      const p=find(id),far={shaft:'through',through:'shaft'}[k]||p.kind==='axle'&&{a:'b',b:'a'}[k]
      return far&&partSpec(p).ports[far]?id+'.'+far:null
    }
    // Everything on one shaft turns together. A taken end is replaced by the next free one of the same shaft.
    const side=(name,peer)=>{
      const [id,k]=name.split('.'),[guest,pin]=peer.split('.')
      if(!used(name)||!parts.has(id)||partSpec(find(id)).ports[k]?.type!=='shaft'||!/^(shaft|through)$/.test(pin)&&parts.get(guest)?.kind!=='axle')return name
      const far=opposite(id,k)
      if(far&&!used(far)){notices.push(guest+' sits on the other side of '+id+' ('+far+').');return far}
      for(let at of [name,far])for(let n=0;at&&n<12;n++){
        const link=links.find(l=>l.a===at||l.b===at),[next,held]=(link.a===at?link.b:link.a).split('.')
        at=next===guest?null:opposite(next,held)
        if(at&&!used(at)){notices.push(guest+' sits behind '+next+' on the shaft of '+id+' ('+at+').');return at}
      }
      return name
    }
    if(links.some(l=>l.a===a&&l.b===b||l.a===b&&l.b===a))return [a,b]
    return [side(a,b),side(b,a)]
  }
  function connect(a,b){
    ;[a,b]=ends(a,b)
    a=named(a);b=named(b)
    // Repeating a physical connection in a sheet does not create a second wire.
    if(links.some(l=>l.a===a&&l.b===b||l.a===b&&l.b===a))return
    let x=pin(a),y=pin(b)
    // Water and signal never join. "tank.out pump.in" can only mean the inlet.
    const hose=(name,port,other)=>{
      if(port.type!=='signal'||other.type!=='fluid')return name
      const [id,key]=name.split('.'),ports=partSpec(find(id)).ports,same=Object.keys(ports).filter(k=>k.startsWith(key)&&ports[k].type==='fluid')
      return same.length===1?id+'.'+same[0]:name
    }
    a=hose(a,x,y);b=hose(b,y,x);x=pin(a);y=pin(b)
    if(links.some(l=>l.a===a&&l.b===b||l.a===b&&l.b===a))return
    if((x.type==='fluid')!==(y.type==='fluid')){
      const word=p=>({fluid:'water',power:'power',return:'power',signal:'signal'})[p.type]||p.type
      throw Error(a+' ('+word(x)+' '+x.dir+') cannot connect to '+b+' ('+word(y)+' '+y.dir+'). Water openings only join water openings.')
    }
    if((x.type==='signal'||y.type==='signal')&&(x.type!==y.type||x.dir===y.dir)&&!highInput(x,y)&&!highInput(y,x))
      throw Error(a+' ('+x.type+' '+x.dir+') cannot connect to '+b+' ('+y.type+' '+y.dir+'). Signals need one output and one input.')
    for(const [name,port] of [[a,x],[b,y]]){
      const mount=port.type==='mount'&&!holdsMany(find(name.split('.')[0]))
      if(mount||port.type==='shaft'||port.type==='signal'&&port.dir==='in'||port.type==='usb'){
        const old=links.find(l=>l.a===name||l.b===name)
        if(old){
          const id=name.split('.')[0],ports=partSpec(find(id)).ports,free=Object.keys(ports).filter(k=>ports[k].type!=='mount'&&!links.some(l=>l.a===id+'.'+k||l.b===id+'.'+k))
          if(port.type==='shaft')throw Error(name+' already connected to '+(old.a===name?old.b:old.a)+', one connection per shaft end. '+shaftEnds(id,(name===a?b:a).split('.')[0]))
          throw Error(name+' already connected to '+(old.a===name?old.b:old.a)+(old.line?', by line '+old.line+' ('+rows[old.line-1].slice(0,60)+')':'')+'. Only ONE connection allowed on this '+port.type+' pin.'+(free.length?' Still free on '+id+': '+free.map(k=>k+' ('+ports[k].type+')').join(', ')+'.':''))
        }
      }
    }
    if(a===b)throw Error('Cannot connect '+a+' to itself. Remove the repeated ID.')
    if(highInput(x,y)||highInput(y,x)){
      const [source,input]=highInput(x,y)?[a,b]:[b,a]
      notices.push(input+' tied to '+source+' (1 with power, 0 without).')
    }
    links.push({a,b,line:now});ops.push({op:'connect',a,b})
  }
  const order=rows.map((_,i)=>i),mistakes=[],broken=new Set(),placed=new Set(),unplaced=new Set()
  const adds=(r,id)=>/^(add|frame|box|ball|turn)\b/i.test(r.trim())&&r.trim().split(/[,\s]+/).slice(1,3).includes(id)
  for(let p=0;p<order.length;p++){
    const i=order[p],line=rows[i],start=ops.length
    now=i+1
    const words_=line.trim().split(/[\s,;=]+|->/).filter(Boolean),first=words_[0]?.toLowerCase()
    const named_=/^(wire|connect|power|mount|fit|snap)$/.test(first)?words_.slice(1):first==='add'&&['on','fit'].includes(words_[3])?[words_[4]||'']:[]
    // A line about a part that is added further down waits for that part.
    const wait=Math.max(-1,...named_.map(w=>w.split('.')[0]).filter(id=>id&&!parts.has(id)).map(id=>order.findIndex((k,q)=>q>p&&adds(rows[k],id))))
    if(wait>p){order.splice(wait+1,0,i);order.splice(p--,1);continue}
    // A part named on a later line is a matter of order, not a missing part.
    later=id=>{
      const at=rows.findIndex((r,k)=>k>i&&adds(r,id))
      return at<0?'':'Line '+(at+1)+' adds it, but lines run in order and this is line '+(i+1)+'. '
    }
    const tokens=tokensOf(line);let op=tokens.shift().toLowerCase()
    // A hook and a winch have only the rope in common, whichever pins a line names.
    if(['fit','wire','connect','snap','mount'].includes(op)&&tokens.length===2){
      const pair=tokens.map(t=>t.split('.')[0]),hook=pair.find(id=>parts.get(id)?.kind==='hook'),other=pair.find(id=>id!==hook)
      const ports=hook&&parts.has(other)?partSpec(parts.get(other)).ports:{},rope=Object.keys(ports).find(k=>ports[k].type==='rod')
      if(rope){
        if(!tokens.includes(other+'.'+rope))notices.push(hook+' hangs on '+other+'.'+rope+', the moving end.')
        op='fit';tokens.splice(0,2,other+'.'+rope,hook)
        if(links.some(l=>[l.a,l.b].includes(other+'.'+rope)&&[l.a,l.b].includes(hook+'.mount')))continue
      }
    }
    const word=()=>{if(!tokens.length)throw Error('Missing argument');return tokens.shift()}
    const vector=()=>[num(word()),num(word()),num(word())]
    try{
      if(machineLine(op,tokens,{parts,find,ends,connect,ops,word,num,vector,shelf})){ /* expanded into ordinary edits */ }
      else if(op.startsWith('saveturn(')||op.startsWith('{')){
        const json=op.startsWith('{')
        const value=json?JSON.parse(line):JSON.parse('['+line.slice(line.indexOf('(')+1,-1)+']')
        const [name,profile]=json?[value.saveTurn,value.profile]:value
        if(Object.keys(value).length!==2||!json&&!line.endsWith(')')||typeof name!=='string'||!Array.isArray(profile))
          throw Error('Use saveTurn("NAME",[[radius,height],...])')
        parts.clear();links=[];tokens.length=0
        ops.push({op:'new',kind:'solid',name},{op:'turn',id:'outline',angle:360,profile},{op:'test'},{op:'save'})
      }else if(op==='program'){
        const file=word(),source=line.split(/\s+/).slice(2).join(' ')
        if(!source)throw Error('Name a file and supply its source. Use | between source lines.')
        ops.push({op,file,text:source.replace(/\s*\|\s*/g,'\n    ')})
        tokens.length=0
      }else if(op==='assemble'){
        if(rows.length!==1||tokens[0]!=='indicator'||!/^t\d+$/.test(tokens[1]))
          throw Error('Use assemble indicator CASE_ID on its own, for example assemble indicator t1.')
        word();ops.push({op,id:word()})
      }else if(op==='transfer'){
        ops.push({op,file:word(),via:word(),target:word()})
      }else if(op==='new'){
        if(ops.findLastIndex(q=>q.op==='new')>ops.findLastIndex(q=>q.op==='save'))
          throw Error('New would discard your earlier design. Save each one first. Only the last can be built in this sheet. To start over, send a sheet that begins with new, without revise.')
        if(tokens.length<2)throw Error('Use new solid NAME or new assembly NAME SIZE.')
        if(!['assembly','solid'].includes(tokens[0]))throw Error('Use new assembly NAME SIZE or new solid NAME.')
        const kind=word(),sizes={hand:.34,table:.62,big:1.5,ride:2.4}
        let size='table',told=false
        if(kind==='assembly'&&tokens.length>1){
          if(tokens.at(-1)==='m'&&Number.isFinite(Number(tokens.at(-2))))tokens.pop()
          const values=[]
          while(tokens.length>1&&values.length<3&&Number.isFinite(Number(tokens.at(-1))))values.push(num(tokens.pop()))
          if(values.length){
            if(values.some(x=>x<=0))throw Error('Spans must be positive.')
            size=Object.keys(sizes).find(k=>sizes[k]>=Math.max(...values))
            if(!size)throw Error('Span exceeds the largest machine size of 2.4 m.')
            told=true
          }
          if(tokens.length>1&&Object.hasOwn(sizes,tokens.at(-1))){
            const named=tokens.pop()
            if(values.length&&Math.max(...values)>sizes[named])throw Error('Span exceeds '+named+' size.')
            size=named;told=true
          }
        }
        const name=tokens.splice(0).join(' ').replace(/^["']|["']$/g,'')
        parts.clear();links=[];ops.push({op,kind,name,size});roomy=kind==='assembly'&&!told?ops.at(-1):null
      }else if(op==='turn'){
        const id=word(),profile=[]
        if(tokens.length%2||tokens.length<6)throw Error('turn '+id+' needs at least 3 radius-height pairs. Got '+tokens.length+' numbers.')
        while(tokens.length)profile.push([num(word()),num(word())])
        ops.push({op,id,profile,angle:360})
      }else if(op==='box'||op==='ball'){
        const id=word(),size=vector(),at=tokens.length?vector():[0,0,0]
        ops.push({op,id,size,at})
      }else if(op==='join'||op==='cut'){
        if(tokens.length!==3||tokens.slice(1).includes(tokens[0]))throw Error(op+' NEW_ID FIRST_ID SECOND_ID needs 3 IDs, result first. Give it a fresh ID.')
        ops.push({op,id:word(),a:word(),b:word()})
      }else if(op==='frame'){
        const id=word(),size=vector(),at=tokens.length?vector():[0,0,0]
        if(parts.has(id))throw Error('Part '+id+' already exists. Use a unique ID.')
        const part={op:'add',id,kind:'frame',size,at,rot:[0,0,0]}
        partSpec(part);parts.set(id,part);ops.push(part)
      }else if(op==='add'){
        let id=word(),type=word()
        const kindFirst=Object.hasOwn(catalogue,id)&&!Object.hasOwn(catalogue,type.split('.')[0])
        if(kindFirst)[id,type]=[type,id]
        const [kind,pin,...extra]=type.split('.')
        if(!Object.hasOwn(catalogue,kind))throw Error('Unknown kind '+kind+'. '+(flat.test(kind)?'Flat and long pieces are frames: frame ID W H D X Y Z in metres. ':cord.test(kind)?'Wires are no parts: wire PART.PIN PART.PIN. ':'')+'Use add ID KIND. Kinds: '+Object.keys(catalogue).join(' '))
        // The very same part once more, after a revise with + for example, adds nothing and stops nothing.
        if(parts.has(id)&&parts.get(id).kind===kind&&!pin&&!tokens.length){notices.push(id+' is there already, the second “add '+id+' '+kind+'” was left out.');continue}
        if(parts.has(id))throw Error('Part '+id+' already exists. Use a unique ID.')
        if(tokens[0]==='shaft'&&catalogue[kind].ports.shaft)word()
        if(pin&&(!Object.hasOwn(partSpec({id,kind}).ports,pin)||extra.length))throw Error('Unknown port '+type)
        const p={op,id,kind,at:[0,0,0],rot:[0,0,0],size:'medium'}
        // In the alternate KIND ID W H D X Y Z form dimensions come first, like box/ball.
        if(tokens[0]==='size'){
          word();p.size=Number.isFinite(Number(tokens[0]))?vector():word()
        }else if(tokens.length>=6&&tokens.slice(0,6).every(n=>Number.isFinite(Number(n)))){
          const lengths=v=>v.every(n=>Number(n)>=.001&&Number(n)<=2.4)
          if(lengths(tokens.slice(0,3))&&(kindFirst||!lengths(tokens.slice(3,6))))p.size=vector()
        }
        const seat=tokens.findIndex((t,k)=>t==='on'&&k>1&&k<4&&tokens.slice(0,k).every(n=>Number.isFinite(Number(n))))
        if(seat>0){if(tokens.splice(0,seat).some(Number))notices.push(id+' sits '+tokens.slice(0,3).join(' ')+', the numbers before it were left out.')}
        const side=tokens[0]==='on'&&/^([\w-]+)\.(\w+)$/.exec(tokens[1]||'')
        if(side&&parts.has(side[1])){
          const {ports}=partSpec(find(side[1])),shafts=Object.keys(ports).filter(k=>ports[k].type==='shaft')
          if(Object.hasOwn(faces,side[2])&&!Object.hasOwn(ports,side[2])&&!shaftEnd(side[1],side[2]))tokens.splice(1,1,side[1],side[2])
          else if(!Object.hasOwn(ports,side[2])&&!shaftEnd(side[1],side[2]))throw Error(side[1]+' is a '+find(side[1]).kind+' and has no '+side[2]+'. '+(shafts.length?'Its shaft: '+shafts.map(k=>side[1]+'.'+k).join(', ')+'. ':'')+'Its faces: '+Object.keys(faces).join(', ')+'.')
        }
        // "on w.rod" and "on w rod" are the same place.
        if(tokens[0]==='on'&&/^[^.]+\.[^.]+$/.test(tokens[1]||'')){
          const [on,pin]=tokens[1].split('.')
          if(parts.has(on)&&partSpec(find(on)).ports[pin]?.type==='rod')tokens.splice(1,1,on,pin)
        }
        if(kind==='hook'&&tokens[0]==='on'&&tokens.length===2&&parts.has(tokens[1])){
          const {ports}=partSpec(find(tokens[1])),rope=Object.keys(ports).find(k=>ports[k].type==='rod')
          if(rope)tokens.push(rope)
        }
        let base,face,u,v,axis,hose,hang
        // A wheel on the end of an axle sits on its shaft: on a a, on a b, on a left, on a right.
        if(['on','fit'].includes(tokens[0])&&Object.values(partSpec(p).ports).some(q=>q.type==='shaft')){
          if(tokens[1]?.includes('.'))tokens[1]=onShaft(tokens[1])
          else{
            const end=tokens.length>2&&shaftEnd(tokens[1],tokens[2])
            if(end)tokens.splice(1,2,tokens[1]+'.'+end)
            else if(parts.has(tokens[1])&&(tokens.length<3||Number.isFinite(Number(tokens[2])))){
              // "wheel on a" names no end. The first free one is meant.
              const on=tokens[1],{ports}=partSpec(find(on)),turns=Object.keys(ports).filter(k=>ports[k].type==='shaft')
              const free=turns.find(k=>!links.some(l=>l.a===on+'.'+k||l.b===on+'.'+k))
              if(turns.length&&!free)tokens[1]=on+'.'+turns.at(-1)
              if(free){tokens[1]=on+'.'+free;if(turns.length>1)notices.push(id+' sits on '+on+'.'+free+', the first free end of '+on+'.')}
            }
          }
          // "on m.shaft right" names the same single place twice.
          if(tokens[1]?.includes('.')&&['left','right'].includes(tokens[2]))tokens.splice(2,1)
        }
        // On an opening for water: beside it, joined to it.
        const [tap,mouth]=tokens[0]==='on'?tokens[1]?.includes('.')?tokens[1].split('.'):[tokens[1],tokens[2]]:[]
        if(parts.has(tap)&&partSpec(find(tap)).ports[mouth]?.type==='fluid'){
          const spec=partSpec(find(tap)),port=spec.ports[mouth],own=Object.entries(partSpec(p).ports).find(([,q])=>q.type==='fluid'&&q.dir!==port.dir)?.[0]
          if(!own)throw Error('A '+kind+' has no opening for water to join '+tap+'.'+mouth+'. Its pins: '+Object.keys(partSpec(p).ports).join(', ')+'.')
          tokens.splice(0,tokens[1].includes('.')?2:3)
          while(tokens.length&&Number.isFinite(Number(tokens[0])))word()
          const far=(port.at||[0,0,0]).map((v,k)=>Math.abs(v)/spec.size[k]),k=far.indexOf(Math.max(...far)),side=(port.at?.[k]||(mouth==='inlet'?-1:1))<0?-1:1
          hose={face:Object.keys(faces).find(f=>faces[f][0]===k&&faces[f][1]===side),from:tap+'.'+mouth,own}
        }
        // On a shaft pin, e.g. add w wheel on a.b, or add w wheel fit a.b
        const at=['on','fit'].includes(tokens[0])&&/^[^.]+\.[^.]+$/.test(tokens[1]||'')&&tokens[1].split('.')
        if(at&&(tokens[0]==='fit'||partSpec(find(at[0])).ports[at[1]]?.type==='shaft')){
          tokens.splice(0,2)
          const own=Object.entries(partSpec(p).ports).find(([,q])=>q.type==='shaft')?.[0]
          if(!own)throw Error('A '+kind+' has no shaft pin to put on '+at.join('.')+'. Its pins: '+Object.keys(partSpec(p).ports).join(', ')+'.')
          // The shaft fixes the place, so an offset on it says nothing. Three numbers are a size.
          const spread=tokens.findIndex(t=>!Number.isFinite(Number(t))),given=spread<0?tokens.length:spread
          if(given===2||given===1&&kind!=='axle'||given===3&&tokens.slice(0,3).some(n=>Number(n)<.001)){
            if(tokens.splice(0,given).some(Number))notices.push(id+' sits on '+at.join('.')+', the numbers behind it were left out.')
          }
          const [on,pin]=ends(at.join('.'),id+'.'+own)[0].split('.')
          axis={part:find(on),pin,own}
        }else if(tokens[0]==='on'){
          word();base=find(word())
          // The rope of a winch and the rod of a piston carry what hangs on them.
          const ports=partSpec(base).ports,rope=Object.keys(ports).find(k=>ports[k].type==='rod'),busy=k=>links.some(l=>l.a===base.id+'.'+k||l.b===base.id+'.'+k)
          if(rope&&(tokens[0]===rope||kind==='hook'&&Object.hasOwn(faces,tokens[0])&&busy('mount')&&!busy(rope))){
            if(tokens[0]!==rope)notices.push(id+' hangs on '+base.id+'.'+rope+', the moving end.')
            tokens[0]=ropeFace(ports[rope]);hang=rope
          }
          if(!Object.hasOwn(faces,tokens[0]))throw Error('on '+base.id+' needs one of its faces: '+Object.keys(faces).join(', ')+'.'+(tokens.length?' This has '+tokens[0]+'.':''))
          face=word()
          // "on f bottom left" stands at the left edge of that face.
          const edge=[0,0,0]
          while(Object.hasOwn(faces,tokens[0])&&faces[tokens[0]][0]!==faces[face][0]){
            const [k,side]=faces[word()];edge[k]=side*Math.max(0,partSpec(base).size[k]-partSpec(p).size[k])/2
          }
          edge.splice(faces[face][0],1)
          const spread=tokens.findIndex(t=>!Number.isFinite(Number(t))),given=spread<0?tokens.length:spread
          // X Y Z from the middle of the face is understood too. A part always touches
          // the face it stands on, so the number that leads away from it is left out.
          if(given===3&&(kind!=='axle'||Number(tokens[2])<.001)&&Object.hasOwn(faces,face)){
            const [axis]=faces[face],[off]=tokens.splice(axis,1)
            if(Number(off))notices.push(id+' touches '+base.id+' '+face+', '+'xyz'[axis]+' '+off+' was left out. Two numbers belong there, '+['y and z','x and z','x and y'][axis]+'.')
          }else if([1,3].includes(given)&&kind!=='axle')throw Error('on '+base.id+' '+face+' takes two numbers, across and along that face in metres. This has '+given+'.')
          if(Number.isFinite(Number(tokens[0]))){u=num(word());v=num(word())}
          if(edge.some(Boolean)){u=(u||0)+edge[0];v=(v||0)+edge[1]}
        }else if(Number.isFinite(Number(tokens[0])))p.at=vector()
        if(kind==='axle'&&Number.isFinite(Number(tokens[0]))&&!Number.isFinite(Number(tokens[1]))){
          p.size=partSpec(p).size;p.size[0]=num(word())
        }else if(Number.isFinite(Number(tokens[0])))p.size=vector()
        while(tokens.length){
          const key=word()
          if(key==='size')p.size=Number.isFinite(Number(tokens[0]))?vector():word()
          else if(key==='shaft'&&catalogue[kind].ports.shaft)continue
          else if(key==='rot')p.rot=vector()
          else if(key==='yaw')p.rot[1]=num(word())
          else if(key==='material')p.material=word()
          else if(Object.hasOwn(settings,key))(p.params??={})[key]=num(word())
          else if(key==='ref')p.ref=word()
          else if(['small','medium','large'].includes(key))p.size=key
          else throw Error('Unknown add option '+key+'. After the kind come: on PART FACE, on PART.SHAFTPIN, X Y Z, size, rot X Y Z, yaw, material. fit, wire and power are lines of their own.')
        }
        partSpec(p)
        if(base){p.at=faceOffset(base,p,face,u,v);if(!u&&!v)unplaced.add(id)}
        // Added without any place, it may still go where a shaft wants it, also after mount.
        else if(kind!=='frame'&&!axis&&!hose&&!p.at.some(Boolean))unplaced.add(id)
        if(axis)p.at=fit(axis.part,axis.pin,p,axis.own)
        if(hose)p.at=faceOffset(find(tap),p,hose.face)
        parts.set(id,p);ops.push(p)
        if(base)connect(base.id+'.'+(hang||'mount'),id+'.mount')
        if(axis)connect(axis.part.id+'.'+axis.pin,id+'.'+axis.own)
        if(hose){
          connect(hose.from,id+'.'+hose.own)
          const held=links.map(l=>l.a===tap+'.mount'?l.b:l.b===tap+'.mount'?l.a:'').find(Boolean)?.split('.')[0]
          if(!held||find(held).kind==='frame'){connect((held||tap)+'.mount',id+'.mount');notices.push(id+' sits at '+hose.from+', joined to it and fastened to '+(held||tap)+'.')}
        }
      }else if(op==='wire'||op==='connect'||op==='disconnect'){
        const a=word()
        if(op==='disconnect'&&!tokens.length&&!a.includes('.')){
          find(a)
          const hasId=l=>l.a.startsWith(a+'.')||l.b.startsWith(a+'.')
          for(const l of links.filter(hasId))ops.push({op,a:l.a,b:l.b})
          links=links.filter(l=>!hasId(l))
        }else if(!tokens.length)throw Error('Name both ends of a wire.')
        // "wire l.out m.in l.out m2.in" lists pairs. Every second name is a source again.
        const gives=t=>{const [id,k]=t.split('.');return parts.has(id)&&partSpec(find(id)).ports[k]?.dir==='out'}
        if(op!=='disconnect'&&tokens.length>2&&tokens.length%2&&gives(a)&&tokens.every((t,k)=>gives(t)===!!(k%2))){
          connect(a,word())
          while(tokens.length)connect(word(),word())
        }
        while(tokens.length){
          const b=word()
          if(op==='disconnect'){
            links=links.filter(l=>!(l.a===a&&l.b===b||l.a===b&&l.b===a))
            ops.push({op,a,b})
          }else connect(a,b)
        }
      }else if(op==='power'||op==='mount'){
        let a=word()
        if(!tokens.length)throw Error('Name the parts to connect.')
        // Power always joins both poles, so a pin behind the name adds nothing.
        if(op==='power'&&[a,...tokens].some(t=>t.includes('.'))){
          a=a.split('.')[0];const fed=[...new Set(tokens.map(t=>t.split('.')[0]))].filter(t=>t!==a);tokens.splice(0,tokens.length,...fed)
          notices.push('power '+[a,...fed].join(' ')+' joins plus and minus of each, the pins were left out.')
          if(!fed.length)throw Error('Name the parts '+a+' feeds.')
        }
        if([a,...tokens].some(t=>t.includes('.')))throw Error(op+' takes bare IDs only, no pins. Couple shafts with fit ID.PIN ID.PIN.')
        if(op==='power'&&!sources.has(find(a).kind))throw Error(a+' is a '+find(a).kind+'. First ID must be a battery, solar or generator.')
        while(tokens.length){
          const b=word()
          if(op==='power'&&parts.has(b)&&b!==a&&!partSpec(find(b)).ports.plus){notices.push(b+' is a '+find(b).kind+' and needs no power, it was left out.');continue}
          for(const pin of op==='power'?['plus','minus']:['mount'])connect(a+'.'+pin,b+'.'+pin)
        }
      }else if(op==='fit'){
        const shaft=name=>name.includes('.')?onShaft(name):partSpec(find(name)).ports.shaft?name+'.shaft':name
        const kindOf=name=>{const [id,k]=name.split('.');return k&&parts.has(id)?partSpec(find(id)).ports[k]?.type:''}
        // "tank.out pump.in" joins two openings for water.
        const water=t=>{const [id,k,...x]=t.split('.');return k&&!x.length&&parts.has(id)&&Object.entries(partSpec(find(id)).ports).some(([key,q])=>q.type==='fluid'&&key.startsWith(k))}
        if(tokens.length===2&&(tokens.every(water)||tokens.every(t=>['fluid','signal','usb'].includes(kindOf(t))))){connect(word(),word());for(let j=start;j<ops.length;j++)ops[j].line=i+1;continue}
        // "fit w.rod h" hangs h on the rope of w.
        const rope=tokens.length===2&&tokens.find(t=>kindOf(t)==='rod'),load=rope&&tokens.find(t=>t!==rope)
        if(load&&parts.has(load.split('.')[0])&&['','mount'].includes(kindOf(load))){
          tokens.splice(0,2)
          const [from,key]=rope.split('.'),id=load.split('.')[0],p=find(id),at=faceOffset(find(from),p,ropeFace(partSpec(find(from)).ports[key]))
          const old=links.find(l=>l.a===id+'.mount'||l.b===id+'.mount')
          if(old&&!holdsMany(p)){links=links.filter(l=>l!==old);ops.push({op:'disconnect',a:old.a,b:old.b});notices.push(id+' was taken off '+(old.a.startsWith(id+'.')?old.b:old.a).split('.')[0]+' to hang on '+rope+'.')}
          parts.set(id,{...p,at});ops.push({op:'move',id,at});connect(rope,id+'.mount')
          for(let j=start;j<ops.length;j++)ops[j].line=i+1
          continue
        }
        const one=shaft(word()),two=shaft(word()),pair=[one,two].map(t=>t.split('.')[0])
        if(sameShaft(...pair)&&!links.some(l=>l.a===one&&l.b===two||l.a===two&&l.b===one)){notices.push(pair.join(' and ')+' already turn on one shaft.');continue}
        // What already sits on a held shaft stays there. The part that turns on nothing yet comes to it.
        const turns=id=>links.some(l=>[[l.a,l.b],[l.b,l.a]].some(([x])=>x.split('.')[0]===id&&partSpec(find(id)).ports[x.split('.')[1]]?.type==='shaft'))
        const swap=pair[0]!==pair[1]&&parts.has(pair[0])&&parts.has(pair[1])&&turns(pair[1])&&!turns(pair[0])&&['axle','wheel','tyre'].includes(find(pair[0]).kind)
        const [a,b]=swap?ends(two,one):ends(one,two),[first,pinA]=a.split('.'),[second,pinB]=b.split('.'),part=find(second)
        if(a.split('.').length>2||b.split('.').length>2)throw Error('Use two part.pin names.')
        for(const id of [!pinA&&first,!pinB&&second])if(id){
          const ports=partSpec(find(id)).ports
          throw Error('Which shaft on '+id+'? '+Object.keys(ports).filter(k=>ports[k].type==='shaft').map(k=>id+'.'+k).join(' or ')+'.')
        }
        const at=fit(find(first),pinA,part,pinB)
        // Keep the original add unchanged so transforms occur in command order.
        // What already turns on the same shaft comes along, unless it is fixed somewhere.
        const train=start=>{
          const line=[start]
          for(const id of line)for(const l of links)for(const [x,y] of [[l.a,l.b],[l.b,l.a]]){
            const [from,key]=x.split('.'),to=y.split('.')[0]
            if(from===id&&!line.includes(to)&&partSpec(find(id)).ports[key]?.type==='shaft')line.push(to)
          }
          return line
        }
        const line=train(second),lead=train(first)
        // A part that an earlier fit put there is placed by its shaft, no longer by the face it was added on.
        const fixed=id=>links.some(l=>l.a===id+'.mount'||l.b===id+'.mount')&&!placed.has(id)&&!unplaced.has(id)||find(id).kind==='frame'
        const held=line.includes(first)||line.slice(1).some(fixed)
        // When the wheels have their place already, the motor nobody placed comes to them.
        // Neither may a new fit pull a wheel off the axle it already sits on. The single part comes, wherever it was put.
        const turn=held&&line.length>1&&!line.includes(first)&&!lead.slice(1).some(fixed)
        const along=[...(turn?lead:held?[second]:line)],goal=turn?first:second
        const target=turn?fit(part,pinB,find(first),pinA):at,by=target.map((v,k)=>v-(find(goal).at?.[k]||0))
        // A place the builder chose is never left in silence.
        const at3=v=>(v||[0,0,0]).map(n=>+n.toFixed(3)).join(' ')
        if(turn&&fixed(first)&&Math.hypot(...by)>.001)notices.push(first+' left its place '+at3(find(first).at)+' for '+at3(target)+', onto '+b+'. '+second+' already turns with '+line.slice(1).join(', ')+' and stays.')
        else{
        const came=along.filter(id=>unplaced.has(id)&&!placed.has(id))
        if((turn||along.length>1)&&came.length&&Math.hypot(...by)>.001)notices.push(along.join(', ')+(along.length>1?' move':' moves')+' to '+(turn?b:a)+(along.length>1?' as one piece.':'.'))
        }
        // What hangs on a rope or rod goes where its winch goes.
        for(const id of along)for(const l of links)for(const [x,y] of [[l.a,l.b],[l.b,l.a]]){
          const [from,key]=x.split('.'),to=y.split('.')[0]
          if(from===id&&partSpec(find(id)).ports[key]?.type==='rod'&&!along.includes(to))along.push(to)
        }
        for(const id of along){
          const q=find(id),to=id===goal?target:(q.at||[0,0,0]).map((v,k)=>v+by[k])
          parts.set(id,{...q,at:to});ops.push({op:'move',id,at:to});placed.add(id)
        }
        connect(a,b)
      }else if(op==='remove'){
        const id=word(),attached=links.filter(l=>l.a.startsWith(id+'.')||l.b.startsWith(id+'.'))
        find(id)
        // A part takes its wires along, and says which.
        for(const l of attached)ops.push({op:'disconnect',a:l.a,b:l.b})
        links=links.filter(l=>!attached.includes(l))
        if(attached.length)notices.push('Removed '+id+' with its connections '+attached.slice(0,5).map(l=>l.a+' to '+l.b).join(', ')+(attached.length>5?' and '+(attached.length-5)+' more':'')+'.')
        parts.delete(id);ops.push({op,id})
      }
      else if(['move','rotate','resize'].includes(op)){
        const id=word(),key={move:'at',rotate:'rot',resize:'size'}[op],values=vector()
        if(parts.has(id))parts.set(id,{...find(id),[key]:values})
        ops.push({op,id,[key]:values})
      }else if(op==='set'){
        const id=tokens[0],p=parts.get(id)
        if(p&&['valve','tap'].includes(p.kind)&&tokens.length===2)tokens.splice(1,0,'open')
        // A lever is no part of the plan until it is built. The rest of the sheet still counts.
        if(p&&handControls.has(p.kind)&&Number.isFinite(Number(tokens.at(-1)))&&!settingsOf(p.kind).includes(tokens[1])){
          notices.push(line+' was left out: '+id+' is moved on the built machine, there it starts at 0. To try the design with it: stand '+id+' '+tokens.at(-1)+'.')
          continue
        }
        const port=!p&&tokens.length===2&&id.includes('.')&&parts.get(id.split('.')[0])
        if(port&&partSpec(port).ports[id.split('.')[1]]?.type==='signal'&&partSpec(port).ports[id.split('.')[1]].dir==='in')throw Error(id+' is a pin and gets its value from a wire: wire OTHER.out '+id+'. For always on, wire BATTERY.plus '+id+'.')
        // "set r.lever 1" looks for a lever on a receiver. A lever is a part of its own.
        const named=p?null:tokens.slice(0,2).find(t=>t.includes('.'))?.split('.'),owner=named&&parts.get(named.at(-2)),wish=named?.at(-1)
        if(owner&&!settingsOf(owner.kind).includes(wish)){
          const base=[...parts.values()].find(q=>q.kind==='frame')?.id,keys=settingsOf(owner.kind)
          throw Error(owner.id+' is a '+owner.kind+' and has nothing called '+wish+'. '+(Object.hasOwn(catalogue,wish)?'A '+wish+' is a part of its own: add NAME '+wish+(base?' on '+base+' top':'')+(handControls.has(wish)?' ; wire NAME.out PART.in':'')+'. ':'')+(keys.length?'Settings of '+owner.id+': '+keys.map(k=>'set '+owner.id+' '+k+' NUMBER').join(', ')+'.':''))
        }
        if(!p&&tokens.length===2&&/^t\d+\./.test(id))throw Error('This line moves a built machine. It is sent without design lines: {"sheet":"set '+id+' '+tokens[1]+'"}.')
        if(!p&&tokens.length===2)throw Error('In a design it is set ID KEY NUMBER, for example set tank fill 0.5. The lever or button of a built machine is moved by a line of its own: set t1.'+id+' '+tokens[1]+', with the number of that machine.')
        if(p&&!settingsOf(p.kind).includes(tokens[1]))throw Error(id+' is a '+p.kind+'. In a design it is set '+id+' KEY NUMBER, and its keys are '+settingsOf(p.kind).join(', ')+'.')
        ops.push({op,id:word(),key:word(),value:num(word())})
      }
      else if(op==='size'){ops.push({op,size:word()});roomy=null}
      else if(op==='save')ops.push({op,name:tokens.shift()})
      else if(op==='test'||op==='build'){
        if(op==='build'&&tokens[0]==='it')word()
        ops.push({op})
      }
      else throw Error('Unknown command '+op)
      if(tokens.length)throw Error('Extra words: '+tokens.join(' '))
      if(ops.length>320)throw Error('Sheet exceeds 320 edits.')
      for(let j=start;j<ops.length;j++)ops[j].line=i+1
    }catch(e){
      // What only follows from an earlier mistake is not told as one of its own.
      const ids=words_.slice(1).map(w=>w.split('.')[0])
      if(!ids.some(id=>broken.has(id)))mistakes.push([i,'ine '+(i+1)+' ('+line.slice(0,70)+'): '+e.message])
      if(first==='new')break
      if(/^(add|frame|box|ball|turn|copy|mirror|join|cut)$/.test(first)){const id=words_.slice(1,3).find(w=>!Object.hasOwn(catalogue,w)&&!parts.has(w));if(id)broken.add(id)}
    }
  }
  if(mistakes.length){
    mistakes.sort((a,b)=>a[0]-b[0])
    throw Error('L'+mistakes[0][1]+mistakes.slice(1,5).map(m=>'\nAlso l'+m[1]).join('')+(mistakes.length>5?'\nAnd '+(mistakes.length-5)+' more lines.':''))
  }
  // Nobody named a size. The parts decide how large the machine is.
  if(roomy){
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
    for(const p of parts.values()){
      const half=extents({...p,at:p.at||[0,0,0],rot:p.rot||[0,0,0],size:partSpec(p).size})
      for(const k of [0,1,2]){lo[k]=Math.min(lo[k],(p.at?.[k]||0)-half[k]);hi[k]=Math.max(hi[k],(p.at?.[k]||0)+half[k])}
    }
    const span=Math.max(...hi.map((v,k)=>v-lo[k])),size=span>.62?span<=1.5?'big':span<=2.4?'ride':'':''
    if(size){roomy.size=size;notices.push('Size '+size+', because the parts span '+span.toFixed(2)+' m. A table machine ends at 0.62 m, a '+size+' one stands outside.')}
  }
  return closing(ops,notices)
}
// test, save and build belong to the whole design. Lines written after build still
// count as part of it, and each of the three runs once, at the end.
function closing(ops,notices){
  const first=ops.findIndex(q=>q.op==='build'),rest=ops.slice(first+1)
  if(first<0||!rest.length||rest.some(q=>q.op==='new'))return ops
  const start=ops.findLastIndex((q,i)=>i<first&&q.op==='new')+1
  const last=op=>ops.findLast((q,i)=>i>=start&&q.op===op)
  const ends=['test','save','build']
  notices.push(rest.every(q=>ends.includes(q.op))?'test, save and build stood there more than once and ran once.':'Lines after build came first, then test, save and build ran once.')
  return [...ops.slice(0,start),...ops.slice(start).filter(q=>!ends.includes(q.op)),...[last('test'),last('save')||{op:'save',line:last('build').line},last('build')].filter(Boolean)]
}
