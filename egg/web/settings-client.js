import {worldScopes,settingsObject,settingsPacketLimit} from './settings-transaction.js'
import {validateSettingsPatch} from './settings-validation.js'

const timeout=5000
const lease=120000
const local=(code,scope,patch)=>({ok:false,code,scope,patch,appliedTick:null})
const placeholder='00000000-0000-0000-0000-000000000000'
const edits=patch=>Object.entries(patch).flatMap(([key,value])=>
  settingsObject(value)?Object.keys(value).map(part=>key+'.'+part):[key])
const fits=request=>{
  const json=JSON.stringify(['settings.apply',request])
  return json.length<=settingsPacketLimit||[...json].length<=settingsPacketLimit
}

// This adapter is idle until a private page reads or subscribes to a scope.
// Operation results and authoritative snapshots are independent streams.
export function createSettingsClient(transmit,authorized){
  const scopes=new Map(),unresolved=new Map(),dockPending=new Map()
  let clientId,epoch,resumeToken,online=false
  const dockSessions=new Set()

  // Each opening owns its grants and in-flight operation. A press sends at most
  // one packet, even when the socket throws after accepting it.
  function openDock(listen,{status=()=>{}}={}){
    const states=new Map()
    let closed=false
    const send=packet=>{try{return transmit(packet)}catch{return false}}
    function read(scope){
      if(closed||!online||!authorized())return
      let state=states.get(scope)
      if(!state)states.set(scope,state={})
      if(state.readId||state.op)return
      clientId??=crypto.randomUUID()
      const readId=state.readId=crypto.randomUUID()
      const fail=code=>{
        clearTimeout(state.readTimer)
        delete state.readId
        status(scope,code)
      }
      const admitted=dockPending.get(scope)
      const unresolved=admitted&&!admitted.ack?[admitted.request]:[]
      state.readTimer=setTimeout(()=>fail('timeout'),timeout)
      status(scope,'reading')
      if(!send(['settings.read',{readId,clientId,scope,unresolved,...(resumeToken&&{resumeToken})}]))fail('unavailable')
    }
    function settle(state,result){
      const op=state.op
      if(!op)return
      clearTimeout(op.timer)
      delete state.op
      op.resolve(result)
    }
    function apply(scope,patch,{expectedRevision}){
      const state=states.get(scope),base=state?.base
      const refused=code=>Promise.resolve(local(code,scope,patch))
      if(closed||!online||!authorized()||!base||state.stale||state.readId||state.op||dockPending.has(scope))return refused('unavailable')
      if(base.ownerEpoch!==epoch||base.revision!==expectedRevision)return refused('stale_revision')
      if(validateSettingsPatch(scope,patch))return refused('invalid_value')
      const request=envelope(scope,patch,expectedRevision,crypto.randomUUID(),base.deadline)
      if(!fits(request))return refused('invalid_value')
      if(!Number.isSafeInteger(base.deadline)||performance.now()>=state.grantUntil){
        read(scope)
        return refused('expired')
      }
      return new Promise(resolve=>{
        const {opId,ownerEpoch,deadline}=request
        dockPending.set(scope,{request:{opId,ownerEpoch,deadline},base})
        const uncertain=()=>{
          settle(state,local('outcome_unknown',scope,patch))
          read(scope)
        }
        state.stale=true
        state.op={id:request.opId,resolve,patch,timer:setTimeout(uncertain,timeout)}
        if(!send(['settings.apply',request]))uncertain()
      })
    }
    function receive(kind,data){
      const state=states.get(data.scope)
      if(!state)return
      if(kind==='settings.read'&&state.readId&&state.readId===data.readId){
        delete state.readId
        clearTimeout(state.readTimer)
        const admitted=dockPending.get(data.scope)
        const check=admitted&&!admitted.ack&&data.ops?.find(op=>op.opId===admitted.request.opId)
        const ack=admitted?.ack??(check?.status==='terminal'?check.ack:null), before=state.base??admitted?.base
        const settled=ack||check?.status==='not_seen'||check?.status==='outcome_unknown'&&check.leaseExpired===true
        if(!settingsObject(data.active)||![data.sampleSeq,data.revision,data.ownerTick].every(Number.isSafeInteger)||
          admitted&&!settled ||
          before && (data.sampleSeq<=before.sampleSeq||data.revision<before.revision||data.ownerTick<before.ownerTick) ||
          ack && (data.revision<ack.revisionAfter||data.ownerTick<(ack.appliedTick??ack.ownerTick))){
          status(data.scope,'unavailable')
          return true
        }
        state.base=data
        state.stale=false
        dockPending.delete(data.scope)
        state.grantUntil=performance.now()+lease-timeout
        status(data.scope,null)
        listen(data.scope,data)
        return true
      }
      if(kind==='settings.ack'&&state.op&&state.op.id===data.opId){
        dockPending.get(data.scope).ack=data
        settle(state,data)
        read(data.scope)
        return true
      }
    }
    const session={apply,receive,refresh(scope){
      for(const key of scope?[scope]:worldScopes)if(worldScopes.includes(key))read(key)
    },close(){
      closed=true
      dockSessions.delete(session)
      for(const [scope,state] of states){
        clearTimeout(state.readTimer)
        settle(state,local('outcome_unknown',scope,state.op?.patch))
      }
      states.clear()
    }}
    dockSessions.add(session)
    for(const scope of worldScopes)read(scope)
    return session
  }

  function scopeState(scope){
    if(!scopes.has(scope))scopes.set(scope,{scope,queue:[],listeners:new Set()})
    return scopes.get(scope)
  }
  function failDrafts(s,code,message){
    for(const intent of s.queue.splice(0))intent.resolve({...local(code,s.scope,intent.patch),...(message&&{message})})
  }
  function endRead(s,snapshot=null){
    if(!s.reading)return
    const {timer,resolve}=s.reading
    delete s.reading
    clearTimeout(timer)
    resolve(snapshot)
  }
  function retry(s){
    if(!online||s.retry)return
    s.retry=setTimeout(()=>{delete s.retry;requestRead(s)},1000)
  }
  function requestRead(s){
    if(!online||!authorized())return Promise.resolve(null)
    if(s.reading)return s.reading.promise
    const readId=crypto.randomUUID(),op=unresolved.get(s.scope)
    clientId??=crypto.randomUUID()
    let resolve
    const promise=new Promise(done=>{resolve=done})
    const timer=setTimeout(()=>{
      endRead(s)
      if(op||s.after||s.queue.length)retry(s)
    },timeout)
    const intent=s.queue[0]
    const check=s.scope==='world.sim'&&(s.after?.ack.ok||op?.uncertain)&&intent&&Object.keys(intent.patch).length===1?
      intent.patch:null
    s.reading={readId,resolve,promise,timer,reconciling:!!op?.uncertain,started:performance.now(),check,intent}
    const request={readId,clientId,scope:s.scope,unresolved:[],...(resumeToken&&{resumeToken}),...(check&&{check})}
    if(op?.uncertain)request.unresolved.push({opId:op.opId,ownerEpoch:op.ownerEpoch,deadline:op.deadline})
    if(!transmit(['settings.read',request]))endRead(s)
    return promise
  }
  function refresh(s){
    endRead(s)
    return requestRead(s)
  }
  function finish(s,op,ack,{readBack=false}={}){
    clearTimeout(op.timer)
    unresolved.delete(s.scope)
    op.resolve(ack)
    s.after={ack,expected:op.expectedRevision}
    if(!readBack)refresh(s)
  }
  function drain(s){
    if(!online||!authorized()||unresolved.has(s.scope)||s.after)return
    const {snapshot}=s
    if(!s.queue.length)return
    if(!snapshot||snapshot.ownerEpoch!==epoch)return void requestRead(s)
    const intent=s.queue[0]
    if(intent.expectedRevision===snapshot.revision&&Number.isSafeInteger(snapshot.deadline)&&performance.now()>=s.grantUntil)
      return void requestRead(s)
    s.queue.shift()
    if(intent.expectedRevision!==snapshot.revision||!Number.isSafeInteger(snapshot.deadline)){
      intent.resolve(local(intent.expectedRevision!==snapshot.revision?'stale_revision':'busy',s.scope,intent.patch))
      return drain(s)
    }
    const op=envelope(s.scope,intent.patch,intent.expectedRevision,crypto.randomUUID(),snapshot.deadline)
    if(!fits(op)){
      intent.resolve(local('invalid_value',s.scope,intent.patch))
      return drain(s)
    }
    const entry={...op,resolve:intent.resolve,timer:setTimeout(()=>{
      entry.uncertain=true
      refresh(s)
    },timeout)}
    unresolved.set(s.scope,entry)
    if(!transmit(['settings.apply',op])){
      clearTimeout(entry.timer)
      unresolved.delete(s.scope)
      s.queue.unshift(intent)
      retry(s)
    }
  }
  function envelope(scope,patch,expectedRevision,opId,deadline){
    return {opId,clientId:clientId??placeholder,scope,ownerEpoch:epoch,deadline,expectedRevision,mode:'apply',patch,
      ...(resumeToken&&{resumeToken})}
  }
  function apply(scope,patch,{expectedRevision}={}){
    if(!authorized()||!worldScopes.includes(scope))return Promise.resolve(local('forbidden',scope,patch))
    try{
      const code=validateSettingsPatch(scope,patch)
      if(code)return Promise.resolve(local(code,scope,patch))
      if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)return Promise.resolve(local('invalid_value',scope,patch))
      patch=structuredClone(patch)
    }catch{return Promise.resolve(local('invalid_value',scope,patch))}
    if(!online)return Promise.resolve(local('unavailable',scope,patch))
    const s=scopeState(scope),keys=JSON.stringify(Object.keys(patch).sort())
    const deadline=s.snapshot?.ownerEpoch===epoch?s.snapshot.deadline??0:0
    const validSize=value=>fits(envelope(scope,value,expectedRevision,placeholder,deadline))
    if(!validSize(patch))return Promise.resolve(local('invalid_value',scope,patch))
    return new Promise(resolve=>{
      const old=s.queue.at(-1),parties=[{patch,resolve}]
      let merged=patch
      if(old?.keys===keys&&old.expectedRevision===expectedRevision&&old.epoch===epoch){
        merged=Object.fromEntries(Object.entries(patch).map(([key,value])=>
          [key,settingsObject(value)?{...old.patch[key],...value}:value]))
        if(!validSize(merged))return resolve(local('invalid_value',scope,patch))
        const replaced=new Set(edits(patch))
        for(const party of old.parties){
          const remaining=party.edits.filter(edit=>!replaced.has(edit))
          if(remaining.length)parties.push({...party,edits:remaining})
          else party.resolve(local('superseded',scope,party.patch))
        }
        s.queue.pop()
      }else if(s.queue.length>=64)return resolve(local('busy',scope,patch))
      parties[0].edits=edits(patch)
      s.queue.push({keys,patch:merged,expectedRevision,epoch,parties,
        resolve:result=>{for(const party of parties)party.resolve(result)}})
      drain(s)
    })
  }
  function acceptRead(s,data){
    const old=s.snapshot,reading=s.reading
    if(data.readId!==reading?.readId)return
    if(old?.ownerEpoch===epoch&&(data.revision<old.revision||
      data.revision===old.revision&&data.sampleSeq<=old.sampleSeq))return
    if(s.after?.ack.ownerEpoch===epoch&&data.revision<s.after.ack.revisionAfter){
      endRead(s)
      retry(s)
      return
    }
    s.snapshot=data
    s.grantUntil=reading.started+lease
    endRead(s,data)
    const op=unresolved.get(s.scope)
    if(op?.uncertain&&reading.reconciling){
      const found=data.ops?.find(item=>item.opId===op.opId)
      if(found?.status==='terminal')finish(s,op,found.ack,{readBack:true})
      else if(found?.status==='not_seen'||found?.status==='outcome_unknown'){
        finish(s,op,{...local(found.status,s.scope,op.patch),opId:op.opId,ownerEpoch:op.ownerEpoch},{readBack:true})
      }else retry(s)
    }
    if(s.after){
      const {ack,expected}=s.after
      delete s.after
      if(ack.ownerEpoch!==epoch||['not_seen','outcome_unknown','wrong_epoch'].includes(ack.code))
        failDrafts(s,ack.ok?'stale_revision':ack.code)
      else if(data.revision!==ack.revisionAfter||ack.code==='stale_revision')
        failDrafts(s,'stale_revision')
      else if(ack.ok)for(const intent of [...s.queue]){
        if(intent.expectedRevision===expected)intent.expectedRevision=data.revision
        if(intent===reading.intent&&reading.check&&intent.expectedRevision===data.revision&&data.checked?.code==='unchanged'){
          s.queue.splice(s.queue.indexOf(intent),1)
          intent.resolve(data.checked)
        }
      }
    }
    drain(s)
    for(const listen of s.listeners)listen(data)
  }
  function receive(kind,data){
    if(!online||!authorized()||data?.ownerEpoch!==epoch)return
    for(const session of dockSessions)if(session.receive(kind,data))return
    const s=scopes.get(data.scope)
    if(!s)return
    if(kind==='settings.read')acceptRead(s,data)
    else{
      const op=unresolved.get(s.scope)
      if(op?.opId===data.opId&&op.ownerEpoch===data.ownerEpoch)finish(s,op,data)
    }
  }
  function detach(){
    online=false
    for(const session of dockSessions)session.close()
    for(const s of scopes.values()){
      endRead(s)
      clearTimeout(s.retry);delete s.retry
      const op=unresolved.get(s.scope)
      if(op){clearTimeout(op.timer);op.uncertain=true}
    }
  }
  function attach(ownerEpoch){
    detach()
    if(epoch!==ownerEpoch)dockPending.clear()
    epoch=ownerEpoch
    online=typeof epoch==='string'&&authorized()
    for(const s of scopes.values()){
      if(s.queue.some(intent=>intent.epoch!==epoch))
        failDrafts(s,unresolved.has(s.scope)?'outcome_unknown':'world_changed','not sent: the world changed')
      // A scope observed only by a closed UI stays idle. Explicit reads and unsettled edits keep their reconnect behavior.
      if(!s.observation||s.explicitRead||s.listeners.size||s.queue.length||s.after||unresolved.has(s.scope))requestRead(s)
    }
  }
  function dispose(){
    detach()
    for(const s of scopes.values())failDrafts(s,'unavailable')
    for(const op of unresolved.values())op.resolve(local('outcome_unknown',op.scope,op.patch))
    unresolved.clear()
    dockPending.clear()
    scopes.clear()
  }
  function onChange(scope,listen){
    if(!worldScopes.includes(scope))return ()=>{}
    const s=scopeState(scope)
    s.observation=true
    s.listeners.add(listen)
    if(s.snapshot?.ownerEpoch===epoch&&online)listen(s.snapshot)
    requestRead(s)
    return ()=>s.listeners.delete(listen)
  }
  function read(scope){
    if(!authorized()||!worldScopes.includes(scope))return Promise.resolve(null)
    const s=scopeState(scope)
    s.explicitRead=true
    return requestRead(s)
  }
  const session=token=>{if(typeof token==='string')resumeToken=token}
  return {api:{read,apply,onChange,openDock},receive,session,attach,detach,dispose}
}
