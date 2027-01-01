import {spokenTarget,stopping,stopTargets,groupCalls,haltNames} from './spoken.js'
import {msg} from './lang.js'

// Spoken words keep the recipient and the private mark of the moment he spoke, also in a row that waits
// for its button. Words that were private once never become public, and a box ticked since then counts too.
export function createSpokenSend({room,line,route,target,busy,sayNow}){
  let ref=0
  function deliver(words,channel,to,options){
    const id=++ref,meta={spoken:true,ref:id};if(options.unsure)meta.unsure=true
    if(options.manner)meta.manner=options.manner
    if(options.leg)meta.group=true
    if(options.recordedAt!=null)meta.recordedAt=options.recordedAt
    if(!room()?.live||room().send('chat',channel,words,to,meta)===false)return line.hold(words,'Not connected right now.',options)
    line.words(id,words,options)
  }
  function at(mark){
    try{const [,,manner,to,secret,owner,recordedAt,,group]=JSON.parse(mark);return {to:to||undefined,secret:!!secret,manner,owner,recordedAt,group}}
    catch{return target()}
  }
  return function send(words,{mark=route(),live=false,retry=false,unsure=false,...kept}={}){
    const names=Object.keys(room()?.s?.minds||{}),now=target(),then=retry?kept:at(mark)
    const secret=!!(then.secret||now.secret),named=then.to&&then.to!=='everyone',to=secret&&!named?now.to:then.to
    const stop=stopping(words,names,{misheard:true}),pure=!!stop?.only,options={live,unsure,to,secret,owner:then.owner,group:then.group,manner:then.manner,...(kept.like&&!retry?{like:true}:{}),...(retry&&kept.leg&&secret&&named?{leg:true}:{})}
    if(!pure&&!retry)options.recordedAt=then.recordedAt
    if(kept.show)return line.hold(words,kept.show,{...options,fade:45000})
    // A Stop can bypass a changed route. Its superseded condition cannot.
    if(stop?.prefix)words=stop.prefix
    if(!pure){
      if(secret&&then.group&&then.group!==now.group)return line.hold(words,'The group changed. Review the recipients before sending.',options)
      if(then.owner&&room()?.s?.minds?.[to]?.residentId!==then.owner)return line.hold(words,'The recipient left. Choose a new recipient before sending.',options)
      if(!live&&!retry&&!sayNow())return line.hold(words,'Press Send.',options)
      // The world itself answers whether a mind is there. Only a change of mind or manner under way holds the words back.
      if(busy())return line.hold(words,'The mind is not ready yet. Press Send in a moment.',options)
      if(!retry&&mark!==route())return line.hold(words,'Who hears it has changed. Press Send.',options)
    }
    const known=!names.length||names.includes(to)
    if(secret&&(to==='everyone'||pure&&!known)){
      // Exactly those called, also in a later sentence. A Stop that names nobody is for everybody.
      const halts=pure?stopTargets(words,names,stop).names:stop?haltNames(words,names):[]
      const said=pure?halts:stop&&!halts.length?[]:[...new Set([...halts,...groupCalls(words,names,unsure)])]
      for(const n of said.length?said:names)deliver(words,n,n,{...options,to:n,group:undefined,leg:true,owner:room()?.s?.minds?.[n]?.residentId})
      return
    }
    if(secret&&!known)return line.hold(words,'Choose a resident for this private message.',options)
    // One leg of "Private to everyone" that had to wait: its audience was settled when he spoke.
    if(options.leg)return deliver(words,to,to,options)
    const {refused,said}=pure?{}:spokenTarget(words,{names,to,secret,unsure})
    // "Leo, stop, sit down" in Private to Nia, or "Leo, Nia, stop. Sit down.": the world halts those and refuses the rest.
    if(refused==='unclear'&&!stop)return line.refused(words,msg('Not sent. Check the recipient of the next order.'))
    if(refused==='private'&&!stop)return line.refused(words,msg('Not sent. Private is set to {to}, but you said {names}.',{to,names:said.join(', ')}))
    deliver(words,secret?to:'Room',to,options)
  }
}
