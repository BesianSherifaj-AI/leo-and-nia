import {worldScopes,settingsObject} from './settings-transaction.js'

const timeout=5000
const local=(code,scope,patch)=>({ok:false,code,scope,patch,appliedTick:null})
const sameValue=(value,active)=>settingsObject(value)?
  Object.keys(value).length>0&&Object.entries(value).every(([key,part])=>Object.is(part,active?.[key])):Object.is(value,active)

// This adapter is idle until a private page reads or subscribes to a scope.
// Operation results and authoritative snapshots are independent streams.
export function createSettingsClient(transmit,authorized){
  const scopes=new Map(),unresolved=new Map()
  let clientId,epoch,online=false,poll

  function scopeState(scope){
    if(!scopes.has(scope))scopes.set(scope,{scope,queue:[],listeners:new Set()})
    return scopes.get(scope)
  }
  function failDrafts(s,code){
    for(const intent of s.queue.splice(0))intent.resolve(local(code,s.scope,intent.patch))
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
    s.reading={readId,resolve,promise,timer,reconciling:!!op?.uncertain}
    const request={readId,clientId,scope:s.scope,unresolved:[]}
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
    const intent=s.queue.shift()
    if(intent.expectedRevision!==snapshot.revision||!Number.isSafeInteger(snapshot.deadline)){
      intent.resolve(local(intent.expectedRevision!==snapshot.revision?'stale_revision':'busy',s.scope,intent.patch))
      return drain(s)
    }
    const op={opId:crypto.randomUUID(),clientId,scope:s.scope,ownerEpoch:epoch,deadline:snapshot.deadline,
      expectedRevision:intent.expectedRevision,mode:'apply',patch:intent.patch}
    const entry={...op,resolve:intent.resolve,timer:setTimeout(()=>{
      entry.uncertain=true
      refresh(s)
    },timeout)}
    unresolved.set(s.scope,entry)
    if(!transmit(['settings.apply',op])){
      entry.uncertain=true
      refresh(s)
    }
  }
  function apply(scope,patch,{expectedRevision}={}){
    if(!authorized()||!worldScopes.includes(scope))return Promise.resolve(local('forbidden',scope,patch))
    if(!settingsObject(patch)||!Object.keys(patch).length||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)
      return Promise.resolve(local('invalid_value',scope,patch))
    const s=scopeState(scope)
    if(!online)return Promise.resolve(local('unavailable',scope,patch))
    const keys=JSON.stringify(Object.keys(patch).sort())
    return new Promise(resolve=>{
      const queued=s.queue.findIndex(intent=>intent.keys===keys)
      const intent={keys,patch:structuredClone(patch),expectedRevision,resolve}
      if(queued!==-1){
        const [old]=s.queue.splice(queued,1)
        old.resolve(local('superseded',scope,old.patch))
      }else if(s.queue.length>=64)return resolve(local('busy',scope,patch))
      s.queue.push(intent)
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
        if(intent.expectedRevision===data.revision&&Object.entries(intent.patch).every(([key,value])=>
          key!=='wishes'&&Object.hasOwn(data.active,key)&&sameValue(value,data.active[key]))){
          s.queue.splice(s.queue.indexOf(intent),1)
          intent.resolve({ok:true,code:'unchanged',scope:s.scope,ownerEpoch:epoch,revisionAfter:data.revision,
            appliedTick:null,effective:Object.fromEntries(Object.keys(intent.patch).map(key=>[key,data.active[key]])),pending:{}})
        }
      }
    }
    drain(s)
    for(const listen of s.listeners)listen(data)
  }
  function receive(kind,data){
    if(!online||!authorized()||data?.ownerEpoch!==epoch)return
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
    for(const s of scopes.values()){
      endRead(s)
      clearTimeout(s.retry);delete s.retry
      const op=unresolved.get(s.scope)
      if(op){clearTimeout(op.timer);op.uncertain=true}
    }
  }
  function attach(ownerEpoch){
    detach()
    epoch=ownerEpoch
    online=typeof epoch==='string'&&authorized()
    for(const s of scopes.values())requestRead(s)
  }
  function dispose(){
    detach()
    clearInterval(poll)
    for(const s of scopes.values())failDrafts(s,'unavailable')
    for(const op of unresolved.values())op.resolve(local('outcome_unknown',op.scope,op.patch))
    unresolved.clear()
    scopes.clear()
  }
  function onChange(scope,listen){
    if(!worldScopes.includes(scope))return ()=>{}
    const s=scopeState(scope)
    s.listeners.add(listen)
    if(s.snapshot?.ownerEpoch===epoch&&online)listen(s.snapshot)
    requestRead(s)
    poll??=setInterval(()=>{
      for(const state of scopes.values())if(state.listeners.size&&!unresolved.has(state.scope))requestRead(state)
    },1000)
    poll.unref?.()
    return ()=>{
      s.listeners.delete(listen)
      if(![...scopes.values()].some(state=>state.listeners.size)){clearInterval(poll);poll=undefined}
    }
  }
  const read=scope=>authorized()&&worldScopes.includes(scope)?requestRead(scopeState(scope)):Promise.resolve(null)
  return {api:{read,apply,onChange},receive,attach,detach,dispose}
}
