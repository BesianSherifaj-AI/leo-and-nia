import {$,h,text,button,icon} from './ui.js'
import {msg,localize} from './lang.js'
import {catalog} from './agenda.js'
import {bindLiveMic,createMic} from './mic.js'

export function guardSend(room,{isPrivate,ask,giveBack,cancelDraft}){
  const original=room.send
  room.send=function(...args){
    const [kind,name,action,idea,extra]=args
    // Panel shortcuts can bypass the composer.
    if(kind==='chat'&&extra==null){
      args[4]=room.h?.settings?.manner||'order'
      cancelDraft?.(name)
    }
    if(kind==='stop'||kind==='task'&&['now','drop'].includes(action))cancelDraft?.(name)
    if(kind!=='direct'&&!(kind==='task'&&action==='add'))return original.apply(room,args)
    function submit(command){
      cancelDraft?.(name)
      if(room.deliver)return room.deliver(...command)
      const ok=original.apply(room,command)
      if(ok===false)giveBack(kind==='task'?extra:idea)
      return ok
    }
    if(!isPrivate())return submit(args)
    if(kind==='task')return submit([...args.slice(0,5),{secret:true}])
    if(extra?.with||catalog[action]?.duo){
      ask({words:idea||'',open:()=>submit(args)})
      return false
    }
    return submit(['direct',name,action,idea,{secret:true}])
  }
  return original
}

export function stageCaption(s){
  return [s?.caption,s?.caption?.other].filter(line=>line&&s.time>=line.at-.1&&s.time<line.until+.3)
    .map(line=>line.text).filter(Boolean)
}

export function createTalk({room,mind,prefs,keep,toast,refresh,show,key,chosen,kept,saveDraft}){
  const command=$('command'),to=$('to'),say=$('say'),privateBox=$('private'),mannerBox=$('manner')
  let recording,edit=0,sending=null,savedWords=kept?.words?.trim()||''
  let owners=kept?.owners||{},lost=!!kept?.lost,receipts=kept?.receipts||{}
  const identity=name=>room()?.s?.minds?.[name]?.residentId
  const audience=target=>target==='everyone'?pending||residents():target?[target]:[]
  const stale=target=>audience(target).some(n=>!identity(n)||identity(n)!==owners[n])
  // Freeze the audience of a private group draft, then keep only failed deliveries.
  let pending=Array.isArray(kept?.pending)?kept.pending:null
  const residents=()=>Object.keys(room()?.s?.minds||{})
  let pendingManner=null,holdForReview=!!kept?.words,checkingAsk=false
  let waiting=kept?.words?kept:null,haveNames=false,keptShown=!!kept?.words,lastManner=null
  const manner=()=>room()?.h?.settings?.manner||'order'
  $('mic').append(icon('mic'))
  function stopClocks(){
    const stops=room()?.h?.stops||{}
    if(!privateBox.checked)return {Room:Math.max(0,...Object.values(stops))}
    return Object.fromEntries(audience(to.value).map(n=>[n,stops[n]||0]))
  }
  const speechRoute=()=>JSON.stringify([stopClocks(),room()?.connection,mind().status()?.generation,manner(),to.value,privateBox.checked])
  function holdDraft(){if(recording)recording.route=null;if(say.value.trim())holdForReview=true;liveMic.destination()}
  // Invalidate pending status checks immediately, before the worker's Stop
  // clock catches up. An already sent copy still owns its delivery receipt.
  function cancelDraft(n){
    if(privateBox.checked&&n!=='everyone'&&!audience(to.value).includes(n))return
    if(checkingAsk)edit++
    holdDraft()
  }
  function setManner(v){
    const r=room()
    if(r?.send('setting','manner',v)&&mind().mode==='providers'){
      pendingManner=v===manner()?null:v
      if(pendingManner)holdDraft()
    }
  }
  for(const [v,t,title] of [['order','Order','They do what you say'],['ask','Ask','They hear it as a wish and may say no']])mannerBox.append(button(msg(t),()=>setManner(v),'',{value:v,title:msg(title)}))
  function guide(){
    const status=mind().status(),selecting=mind().selecting,visible=mind().mode==='providers'&&(!status?.ready||selecting)
    $('ask-guide').hidden=!visible
    if(visible)text($('ask-note'),(selecting?'Switching…':status?'Offline':'Status unknown')+' · Ask needs a connected model.')
    for(const node of [say,mannerBox.lastChild]){
      if(visible)node.setAttribute('aria-describedby','ask-note')
      else node.removeAttribute('aria-describedby')
    }
    const notice=$('toast'),offline=String(msg('Ask not sent. Connect Mind and press Send for a reply. Use Order for quick controls.'))
    if(status?.ready&&notice.textContent===offline){notice.classList.remove('on');text(notice,'')}
  }
  function canSend(){
    const r=room(),m=mind()
    if(!r?.live||r.role!=='host'){toast(msg('Not connected right now.'));return false}
    if(m.selecting||m.mode==='pending'||!r.h?.settings){toast(msg('Waiting for room status. Nothing sent.'));return false}
    if(m.mode!=='providers')return true
    if(pendingManner===manner())pendingManner=null
    if(pendingManner){toast(msg('Wait for Ask or Order to update. Nothing sent.'));return false}
    if(manner()==='ask'&&!m.status()?.ready){holdDraft();toast(msg('Ask not sent. Connect Mind and press Send for a reply. Use Order for quick controls.'));return false}
    return true
  }
  function changeWords(){
    if(say.value.trim()===savedWords)return
    edit++;receipts={}
    // A replacement goes to the original group, with the same identities.
    // Only a retry of the same words is limited to missing copies.
    if(pending)pending=Object.keys(owners)
  }
  function persist(){
    if(!haveNames)return
    savedWords=say.value.trim()
    // Keep all original identities while pending narrows to failed recipients.
    const frozen=pending
    if(!savedWords||!privateBox.checked||to.value!=='everyone')pending=null
    else pending??=residents()
    if(!savedWords){lost=false;receipts={}}
    if(savedWords&&audience(to.value).some(n=>Object.hasOwn(owners,n)&&identity(n)!==owners[n])){
      lost=true;setRecipient('')
    }
    if(!lost&&(!frozen||!pending))owners=Object.fromEntries(audience(to.value).map(n=>[n,identity(n)]))
    saveDraft(savedWords?{words:say.value,to:to.value,private:privateBox.checked,owners,...(Object.keys(receipts).length?{receipts}:{}),...(lost?{lost}:{}),
      manner:keptShown&&kept.manner||manner(),...(pending?{pending}:{})}:null)
  }
  function savePreferences(){if(haveNames)keep()}
  function showPrivate(){
    if(privateBox.checked)document.body.dataset.private='1'
    else delete document.body.dataset.private
  }
  function draftLabel(){
    liveMic.destination()
    const n=to.value,isPrivate=privateBox.checked,named=n&&n!=='everyone'
    const label=isPrivate?!n?msg('Choose a resident for this private message.'):n==='everyone'?msg('Private to everyone'):msg('Private to {name}',{name:n}):named?msg('Public to {name}',{name:n}):msg('Public message')
    localize(say,label,'placeholder');localize(say,label,'aria-label')
    localize($('send'),isPrivate?msg('Send privately'):msg('Send publicly'))
    for(const b of $('panel').querySelectorAll('.recipient'))b.setAttribute('aria-pressed',String(!!(isPrivate&&b.value===n)))
  }
  function route(){
    const mark=$('route-mark'),line=$('route-text'),n=to.value
    if(privateBox.checked){
      text(mark,msg('PRIVATE'));mark.hidden=false
      text(line,!n?msg('Choose a resident for this private message.'):n==='everyone'?msg('Each of them hears this alone. Hidden from the stream.'):msg('Only {name} hears this. Hidden from the stream.',{name:n}))
    }else{text(mark,'');mark.hidden=true;text(line,msg('Viewers may hear this.'))}
  }
  function privateChanged(){
    if(recording&&privateBox.checked)recording.private=true
    if(!privateBox.checked&&prefs.private&&say.value.trim()){
      privateBox.checked=true
      toast(msg('Clear the private draft before switching to public.'))
      return
    }
    if(privateBox.checked!==prefs.private){edit++;receipts={}}
    showPrivate()
    if(haveNames)prefs.private=privateBox.checked
    // saveDraft writes the preference and the draft in the same storage operation.
    draftLabel();route();persist()
  }
  function secret(){
    draftLabel();route()
  }
  function setRecipient(n){if(n!==null&&n!==undefined)to.value=n;secret()}
  function recipients(){
    const names=residents(),list=['','everyone',...names]
    const old=to.value
    const roster=JSON.stringify(names.map(n=>[n,identity(n)]))
    if(to.dataset.id!==roster){
      to.dataset.id=roster
      to.replaceChildren(h('option',{value:''},msg('To anyone')),h('option',{value:'everyone'},msg('To everyone')),...names.map(name=>h('option',{value:name},msg('To {name}',{name}))))
      const firstNames=!haveNames&&names.length>0
      let target=old
      if(firstNames){
        if(waiting)target=waiting.to
        else target=names.includes(chosen())?chosen():names[0]
      }
      const left=lost||target&&target!=='everyone'&&!names.includes(target)||
        !!say.value.trim()&&(target==='everyone'&&!pending||stale(target))
      if(recording&&recording.audience.some(([n,id])=>identity(n)!==id))recording.lost=true
      if(left){
        lost=true;to.value=''
        toast(privateBox.checked?msg('Choose a resident for this private message.'):msg('The recipient left. Choose a new recipient before sending.'))
      }else to.value=target||''
      if(firstNames&&waiting){
        say.value=waiting.words
        holdForReview=true
        keptShown=true
        text($('kept'),msg('Kept draft. Look at it first, then press Send.'))
        $('kept').hidden=false
        waiting=null
      }else if(firstNames&&!old&&!target){
        to.value=names[0]
      }
      if(firstNames)haveNames=true
      secret();showPrivate();prefs.private=privateBox.checked;persist()
    }
    return names
  }
  function order(words,composer=false,recorded){
    const r=room(),n=to.value
    // The quick controls have their own audience, independent of draft retries.
    if(!composer&&words==='Stop')return r.send('stop',n||'everyone')
    if(!canSend())return false
    if(!composer)cancelDraft(n||'everyone')
    if(composer&&(lost||stale(n))){
      lost=true;setRecipient('');persist()
      toast(msg('The recipient left. Choose a new recipient before sending.'))
      return false
    }
    const intent=manner()
    function send(...args){
      const channel=args[1]
      args.push(intent)
      if(recorded)args.push(recorded[channel])
      if(!composer)return r.send(...args)
      if(!r.deliverWithId)return r.deliver?r.deliver(...args):r.send(...args)
      if(!Object.hasOwn(receipts,channel)){receipts[channel]=crypto.randomUUID();persist()}
      return r.deliverWithId(receipts[channel],...args)
    }
    if(!privateBox.checked)return send('chat','Room',words,n||undefined)
    const names=n==='everyone'?(composer&&pending)||residents():[n]
    if(!names.length||names.some(name=>!name||!Object.hasOwn(r.s.minds||{},name))){
      setRecipient('')
      persist()
      toast(msg('Choose a resident for this private message.'))
      return false
    }
    const results=names.map(name=>{
      try{return send('chat',name,words,name)}
      catch{return false}
    })
    const revision=edit
    function complete(answers){
      const failed=names.filter((_,i)=>!answers[i])
      if(composer&&edit===revision&&n==='everyone'){
        pending=failed.length?failed:null
        if(pending)persist()
      }
      return !failed.length
    }
    return results.some(r=>r?.then)?Promise.all(results).then(complete):complete(results)
  }
  function draft(n){
    if(n&&privateBox.checked&&!to.value&&say.value.trim()&&residents().includes(n)){setRecipient(n);to.onchange();return true}
    if(say.value.trim()){toast(msg('Finish the current draft before starting a new one.'));say.focus();return false}
    const names=Object.keys(room()?.s?.minds||{})
    if(n&&!names.includes(n)){toast(msg('That resident has left.'));return false}
    to.value=n??'everyone'
    if(n){privateBox.checked=true;privateChanged()}
    else{secret();persist()}
    say.focus();return true
  }
  function choose(n){if(say.value.trim())return; if(n)setRecipient(n);secret();persist()}
  function save(){persist();savePreferences()}
  function update(){
    if(pendingManner===manner())pendingManner=null
    // A draft remembers the switch it was written under. A kept one keeps the switch of its own time.
    if(room()?.h?.settings&&lastManner!==manner()){
      const changed=lastManner!==null
      lastManner=manner()
      if(changed&&!keptShown)persist()
    }
    for(const b of mannerBox.children)b.setAttribute('aria-pressed',String(b.value===(manner()||'order')))
    if(keptShown&&holdForReview){
      const note=manner()===kept.manner?'':kept.manner==='ask'?msg('It was written as Ask. The switch is now on Order.'):msg('It was written as Order. The switch is now on Ask.')
      text($('kept'),note?msg('{draft} {switch}',{draft:msg('Kept draft. Look at it first, then press Send.'),switch:note}):msg('Kept draft. Look at it first, then press Send.'))
      $('kept').hidden=false
    }
    guide()
  }
  const livePrefs={get liveMic(){return prefs.liveMic},set liveMic(v){prefs.liveMic=v},get speech(){return prefs.speech},get liveMicDelay(){return prefs.liveMicDelay},set liveMicDelay(v){prefs.liveMicDelay=v}}
  const liveMic=bindLiveMic({key,room,prefs:livePrefs,save:()=>{},refresh,notify:toast,caption:()=>stageCaption(room()?.s),box:say,
    names:residents,paused:()=>!!room()?.s?.paused,show:(_,why)=>toast(why),
    onDraft:edited,onReview:()=>toast(msg('Draft changed. Review it before sending.')),button:$('live-mic'),preview:$('mic-partial'),countdown:$('mic-countdown'),route:speechRoute})
  prefs.liveMic=false
  function liveMicrophone(on){liveMic.set(!!on)}
  function liveMicDelay(v){liveMic.delay(v);savePreferences()}
  function connection(on){liveMic.connection(on)}
  const mic=createMic({echoCancellation:true,api:(...args)=>room().api(...args),button:$('mic'),fail:toast,
    state(v){
      if(v==='opening'){
        recording={clocks:stopClocks(),audience:audience(to.value).map(n=>[n,identity(n)]),route:mind().selecting?null:speechRoute(),to:to.value,private:privateBox.checked,edit,group:to.value==='everyone'?residents():null}
      }else if(v==='off'){
        recording=null
      }
      liveMic.pushToTalk(v!=='off');$('mic').dataset.state=v
      const status={opening:'Opening the microphone…',on:'Listening. Click again when you are done.',writing:'Writing down what you said…'}[v]
      localize(say,msg(status||'Tell them what to do, or just talk'),'placeholder')
    },
    done(words,result,explicit=false){
      const start=recording
      recording=null
      const secret=!start||start.private||privateBox.checked
      const groupChanged=start?.group&&start.group.join()!==residents().join()
      const changed=!start||start.lost||start.route!==speechRoute()||start.edit!==edit||groupChanged
      const review=changed||!!say.value.trim()||holdForReview||!explicit
      const sendNow=!review&&prefs.sayNow&&mind().status()
      if(sendNow){
        say.value=words
        persist()
        submit(null,start.clocks)
        return
      }
      say.value=(say.value.trim()?say.value+' ':'')+words
      changeWords()
      holdForReview=true
      if(start?.lost||groupChanged||start?.to!==to.value){lost=true;to.value=''}
      if(secret){
        if(to.value!=='everyone'&&!residents().includes(to.value))to.value=''
        privateBox.checked=true
        privateChanged()
      }else persist()
      if(review&&(!secret||to.value))toast(msg('Draft changed. Review it before sending.'))
      say.focus()
    }})
  function record(on,explicit=true){if(on)mic.start();else mic.stop(explicit)}
  function escape(){return liveMic.escape()}
  async function submit(e,recorded){
    e?.preventDefault()
    const draftText=say.value,words=draftText.trim()
    // Edits and recipient changes start a fresh set of receipts. A slow reply
    // must block a duplicate click on this draft only, not the next order.
    if(!words||checkingAsk||sending===receipts)return
    if(!canSend()){holdDraft();return}
    if(mind().mode==='providers'&&manner()==='ask'){
      const routeKey=speechRoute(),epoch=mind().epoch,revision=edit
      checkingAsk=true;$('send').setAttribute('aria-busy','true')
      let fresh
      try{mind().cancelPoll();fresh=await mind().poll()}
      finally{checkingAsk=false;$('send').removeAttribute('aria-busy')}
      if(!fresh||!mind().status()?.ready||epoch!==mind().epoch||revision!==edit||routeKey!==speechRoute()||draftText!==say.value){holdDraft();toast(msg('Ask not sent. Check Mind and your draft before sending again.'));return}
      return finishSend(words,recorded)
    }
    return finishSend(words,recorded)
  }
  async function finishSend(words,recorded){
    const revision=edit,delivery=receipts
    sending=delivery
    let ok
    try{ok=order(words,true,recorded);if(ok?.then)ok=await ok}
    catch{ok=false}
    finally{if(sending===delivery)sending=null}
    if(edit!==revision){
      if(!ok)toast(msg('Completion could not be confirmed.'))
      return !!ok
    }
    if(!ok){
      holdDraft()
      if(pending)toast(msg('Delivery failed. Send again to retry only the missing copies.'))
      else if(!(privateBox.checked&&!to.value))toast(msg('Message not sent. Your draft is still here.'))
      return
    }
    say.value='';holdForReview=false;keptShown=false;$('kept').hidden=true
    liveMic.sent();persist()
    return true
  }
  command.onsubmit=submit
  function edited(){
    changeWords()
    if(!say.value.trim()){holdForReview=false;keptShown=false;$('kept').hidden=true}
    persist()
  }
  say.addEventListener('input',edited)
  say.addEventListener('keydown',e=>{if(e.key==='Enter'&&keptShown){e.preventDefault();$('send').focus()}})
  to.onchange=()=>{edit++;lost=false;owners={};receipts={};pending=null;secret();persist();say.focus()}
  privateBox.onchange=privateChanged
  $('connect-mind').onclick=()=>{show('mind');$('panel').scrollTop=0;const target=$('panel').querySelector('[aria-pressed=true]');if(target&&!target.disabled)target.focus();else $('mind').focus()}
  say.value=waiting?.words||''
  privateBox.checked=!!(waiting?.private||prefs.private||waiting&&!waiting.owners)
  showPrivate()
  if(waiting){text($('kept'),msg('Kept draft. Look at it first, then press Send.'));$('kept').hidden=false}
  recipients();secret();route();draftLabel();update();persist()
  if(haveNames){prefs.private=privateBox.checked;savePreferences()}
  return {order,draft,choose,canSend,setManner,manner,hold:holdDraft,cancelDraft,guide,recipients,focus:()=>say.focus(),liveMicrophone,liveMicDelay,connection,record,escape,save,update}
}
