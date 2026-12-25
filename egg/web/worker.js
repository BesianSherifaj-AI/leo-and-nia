// The one place where the simulation runs. It owns the save, both residents, their
// eye camera and the public feed. Windows only send input and draw what they receive.
import {createScene} from './scene.js'
import {createWorld,upgrade,tick,move,enqueue,halt,say,pinCorrection} from './engine.js'
import {controller} from './controller.js'
import {createLife,activityRequest,goalFor} from './life.js'
import {goalOf,visualQuestion} from './goals.js'
import {reflex} from './reflex.js'
import {catalog,possible} from './agenda.js'
import {picture} from './own.js'

const compact=(k,v)=>typeof v==='number'?Math.round(v*1e4)/1e4:v
// Work in progress may hold thousands of points. Windows only need its outline.
const bulky=new Set(['cells','notes','points','strokes','path','script','ops','log','next','options','moves','now','arms'])
const outline=o=>o&&Object.fromEntries(Object.entries(o).filter(([k])=>!bulky.has(k)))

window.boot=async function(key,url){
  const api=async(path,data={})=>{
    const response=await fetch('/api/'+path,{method:'POST',headers:{'X-Room-Key':key,'Content-Type':'application/json'},body:JSON.stringify(data)})
    const result=await response.json()
    if(!response.ok)throw Object.assign(Error(result.error||'Local server unavailable'),{conflict:result.conflict})
    return result
  }
  const [record,model]=await Promise.all([api('load'),api('status')])
  const s=record.state?upgrade(record.state):createWorld()
  if(!record.state){
    for(const m of Object.values(s.minds))m.initiative=true
    s.people.You.away=true
  }
  if(!s.v2){s.v2=true;for(const m of Object.values(s.minds))m.initiative=true}
  const residents=Object.keys(s.minds),channels=['Room',...residents]
  const scene=createScene(document.getElementById('eyes'),()=>{})
  for(const p of Object.values(s.people))p.speaking=false
  let revision=record.revision,dirty=true,writing=null,watch=false,quitting=false,conflict=false,wasPaused=false
  let saveStatus='Saving…',lastTick=performance.now(),connectedAt=lastTick,savedAt=lastTick
  let full=true,changed=true,sentLines=0,prevInk,prevPaint='',prevChat='',prevHeavy=-1,prevTune='',prevPlot='',prevFrames='',nextSlow=0
  let keys=new Set(),heldUntil=0
  const socket=new WebSocket(url)
  const post=(audience,data)=>{if(watch&&socket.readyState===1)socket.send(audience+JSON.stringify(data,compact))}
  const c=controller(s,api,(n,assist)=>scene.capture(s,n,assist),touch,(n,text)=>life.caption(n,text))
  const paper=document.createElement('canvas')
  // On the graphics card they look at their own work. On the processor they remember it.
  const life=createLife(s,{ready:()=>c.model.ready&&!c.paused,demo:()=>!c.model.ready&&!!c.model.demo,changed:touch,
    picture:()=>c.model.sees?picture(paper,s.lines):null,eyes:n=>c.model.sees?scene.capture(s,n):null,
    engaged:c.engaged,
    brain:(kind,context)=>api('life',{kind,context}),
    speak:row=>{if(s.settings.voice!==false){row.key=s.session.slice(0,8)+'-'+row.id;api('speak',{id:row.key,who:row.who,text:row.text}).catch(()=>{})}}})
  s.settings.voice??=true;s.settings.goal??={label:'Fill the valley together',target:41,mode:'builds',now:0};s.settings.title??='Leo & Nia · Live from the Egg'
  c.setModel(model)
  if(s.paused)c.pause(true)

  function touch(){changed=dirty=true}
  async function save(){
    if(conflict)return
    if(writing){await writing;if(dirty)return save();return}
    if(!dirty)return
    dirty=false;savedAt=performance.now()
    s.paused=quitting?wasPaused:c.paused
    writing=api('save',{revision,state:s}).then(r=>{revision=r.revision;saveStatus='Saved'}).catch(e=>{
      dirty=true;saveStatus='Save failed'
      if(e.conflict){conflict=true;c.pause(true)}
      post('H',{error:e.message})
    }).finally(()=>{writing=null;changed=true})
    return writing
  }

  // ---- What each window may see -------------------------------------------
  const person=p=>{const {queue,action,...rest}=p;return {...rest,action:action&&outline(action)}}
  function publicLife(){
    const minds=Object.fromEntries(residents.map(n=>{
      const m=s.minds[n],a=m.doing,k=a&&catalog[a.kind]
      return [n,{mood:m.mood,label:life.label(n),icon:k?.icon||'·',thinking:life.thinking(n)||(c.busy(n)?'look':null),host:c.engaged(n),
        doing:a?{kind:a.kind,title:a.title||(a.secret?'':a.idea)||'',ask:a.ask,by:a.by,thought:a.secret?'':a.see||'',progress:a.progress??null,at:a.at}:null,
        recent:m.recent.slice(-6).map(r=>({kind:r.kind,label:catalog[r.kind]?.label||r.kind,title:r.title,ask:r.ask}))}]
    }))
    const {poll}=s
    return {minds,caption:s.caption,events:s.events.slice(-24),garden:s.garden,hoops:s.hoops,game:s.game,basket:s.basket,built:s.history.length+s.world.length,
      requests:s.requests.filter(r=>r.status==='waiting'&&!r.own).sort((a,b)=>b.weight-a.weight||a.at-b.at).slice(0,8).map(({id,kind,idea,user,who})=>({id,kind,label:catalog[kind]?.label||'Question',idea,user,who})),
      credits:Object.entries(s.credits).filter(([k])=>k!=='chat').sort((a,b)=>b[1]-a[1]).slice(0,8),
      poll:poll&&{id:poll.id,ends:poll.ends,done:poll.done,winner:poll.winner,options:poll.options},
      show:{title:s.settings.title,goal:{...s.settings.goal,now:s.settings.goal.mode==='builds'?s.history.length+s.world.length:s.settings.goal.now},voice:s.settings.voice!==false},
      engine:{ready:c.model.ready,label:c.model.ready?c.model.label+' · '+c.model.device:c.model.demo?'Scripted demo, no AI':'Their minds are asleep'},paused:c.paused}
  }
  function hostView(){
    return {session:s.session,serial:s.serial,skills:s.skills,drafts:s.drafts,settings:s.settings,minds:Object.fromEntries(residents.map(n=>[n,{...s.minds[n],doing:outline(s.minds[n].doing)}])),requests:s.requests,
      statuses:Object.fromEntries(residents.map(n=>[n,c.status(n)])),possible:Object.fromEntries(residents.map(n=>[n,possible(s,n)])),
      model:c.model,saved:saveStatus,inside:!s.people.You.away}
  }
  function broadcast(now){
    if(!watch||socket.readyState!==1||socket.bufferedAmount>4_000_000)return
    const snap={time:s.time,people:Object.fromEntries(Object.entries(s.people).map(([n,p])=>[n,person(p)])),items:s.items,sky:s.sky,scenery:!!s.scenery,score:s.score||null}
    const out={full,snap}
    // Wipes can clear and replace ink between two consecutive messages.
    if(full||sentLines>s.lines.length||sentLines&&s.lines[sentLines-1]!==prevInk)snap.lines=s.lines
    else if(sentLines<s.lines.length)out.ink=s.lines.slice(sentLines)
    sentLines=s.lines.length;prevInk=s.lines.at(-1)
    const slow=full||changed&&now>=nextSlow-250||now>=nextSlow
    if(slow){
      nextSlow=now+400
      const paint=s.paint.length+JSON.stringify(s.paint.at(-1)||'')
      if(full||paint!==prevPaint){snap.paint=s.paint;prevPaint=paint}
      Object.assign(snap,publicLife())
    }
    const plot=s.plot?s.plot.at+'/'+s.plot.name+'/'+s.plot.cells.length+'/':'',progress=plot+(s.plot?.done??'')
    if(full||progress!==prevPlot){
      snap.plot=s.plot&&(full||!prevPlot.startsWith(plot)||!prevPlot?{...s.plot,log:undefined}:{...s.plot,log:undefined,cells:undefined,total:s.plot.cells.length})
      prevPlot=progress
    }
    const tune=s.tune?s.tune.id+'/'+!!s.tune.over:''
    if(full||tune!==prevTune){snap.tune=s.tune;prevTune=tune}
    if(full||s.heavy!==prevHeavy){Object.assign(snap,{world:s.world,gallery:s.gallery,notes2:s.notes2.slice(-12),boardTitle:s.boardTitle||null});prevHeavy=s.heavy}
    post('A',out)
    if(slow){
      const host=hostView(),chat=s.session+'/'+s.chat.length+'/'+s.chat.at(-1)?.id
      if(full||chat!==prevChat){host.chat=s.chat.slice(-260);prevChat=chat}
      const frames=residents.map(n=>c.frames[n]?.trace?.at+':'+!!c.frames[n]?.trace?.output).join()
      if(full||frames!==prevFrames){host.frames=c.frames;prevFrames=frames}
      post('H',{host})
      changed=false
    }
    full=false
  }

  // ---- Input ----------------------------------------------------------------
  const quiet=()=>[...residents].sort((a,b)=>(s.people[a].quiet||0)-(s.people[b].quiet||0))[0]
  function named(text){
    if(/\b(?:both|you two|everyone|all of you)\b/i.test(text))return residents
    const found=residents.filter(n=>new RegExp('^\\W*(?:hey|hi|hello|ok|okay|so)?\\W*'+n+'\\b','i').test(text)||new RegExp('[,\\s]'+n+'\\W*$','i').test(text))
    return found.length?found:residents.filter(n=>new RegExp('\\b'+n+'\\b','i').test(text)).slice(0,1)
  }
  // The host's words come first. Talking does not interrupt work, a request does.
  function chat(channel,text){
    const who=channel==='Room'?named(text):[channel]
    const targets=who.length?who:[quiet()]
    const canned=(n,kind)=>life.express(n,kind,{},null,channel)
    if(/^\W*(?:(?:leo|nia|both|everyone|please|hey)\W+)*(?:stop|wait|freeze|pause|halt|hold on)\b/i.test(text)){
      s.chat.push(hostLine(channel,text))
      for(const n of who.length?who:residents){c.stop(n);life.cancel(n);life.later(n,45);canned(n,'paused')}
      return
    }
    const wish=activityRequest(text)
    if(wish){
      s.chat.push(hostLine(channel,text))
      const list=catalog[wish.kind].duo?targets.slice(0,1):who.length?who:[residents.find(n=>!s.minds[n].doing||catalog[s.minds[n].doing.kind].light)||quiet()]
      for(const n of list){c.stop(n);c.release(n);life.resume(n);life.direct(n,goalFor(wish.kind,wish.idea,{host:true,secret:channel!=='Room'}));if(channel!=='Room')canned(n,'okay')}
      return
    }
    const goals=targets.map(n=>goalOf(text,n,channel,s.people[n]))
    const physical=goals.some(Boolean)||visualQuestion(text,'')||reflex(null,text,null)
    if(physical&&c.model.ready){
      for(const n of who.length?who:residents)life.cancel(n,true)
      c.chat(channel,text)
      return
    }
    s.chat.push(hostLine(channel,text))
    targets.forEach((n,i)=>{
      const steps=physical&&reflex(goals[i],text,s.people[n])
      if(steps){life.cancel(n,true);halt(s,n);enqueue(s,n,steps);life.later(n,22);canned(n,'okay')}
      else if(physical)canned(n,'cannot')
      else life.converse(n,channel,text)
    })
    if(s.chat.length>900)s.chat.splice(0,100)
  }
  const hostLine=(channel,text)=>({id:s.session+'-'+(++s.serial),channel,from:'You',text,at:Math.round(s.time*100)/100,date:new Date().toISOString()})
  const flag=['auto','approve','voice'],settings={
    chatty:v=>Math.max(0,Math.min(1.2,Number(v)||0)),poll:v=>Math.max(0,Math.min(60,Math.round(Number(v)||0))),title:v=>String(v).slice(0,60),
    goal:v=>({label:String(v.label||'').slice(0,60),target:Math.max(1,Math.min(1e6,Number(v.target)||1)),now:Math.max(0,Math.min(1e6,Number(v.now)||0)),mode:v.mode==='manual'?'manual':'builds'})}

  function walk(dt,now){
    const p=s.people.You,axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
    if(p.away)return
    if(now>heldUntil)keys.clear()
    if(!keys.size){if(!p.action)p.walk=0;return}
    const r=axis('KeyD','KeyA'),f=axis('KeyW','KeyS'),speed=dt*2/Math.max(1,Math.hypot(r,f))
    p.pitch=Math.max(-1.4,Math.min(1.4,p.pitch+axis('ArrowUp','ArrowDown')*dt*1.5))
    if(p.seated||p.sitProgress||['stand','sit'].includes(p.action?.op))return
    p.yaw+=axis('ArrowRight','ArrowLeft')*dt*1.9
    if(p.action&&p.action.op!=='jump')halt(s,'You')
    move(s,'You',(Math.sin(p.yaw)*f+Math.cos(p.yaw)*r)*speed,(-Math.cos(p.yaw)*f+Math.sin(p.yaw)*r)*speed)
  }
  async function input([kind,a,b,d]){
    if(quitting)return
    const resident=residents.includes(a)
    switch(kind){
      case 'attach':watch=true;full=true;break
      case 'detach':watch=false;keys.clear();return
      case 'model':c.setModel(a);break
      case 'chat':
        if(!channels.includes(a)||typeof b!=='string'||!b.trim())return
        s.drafts[a]='';chat(a,b.trim().slice(0,1800))
        break
      case 'draft':if(channels.includes(a)&&typeof b==='string')s.drafts[a]=b.slice(0,1800);return
      // From the audience bridge or from the host's queue.
      case 'request':try{life.request(a)}catch{return}break
      case 'vote':life.vote(String(a.user),a.choice);break
      case 'thanks':life.thank(String(a.user).slice(0,40),String(a.what||'').slice(0,60));break
      case 'approve':life.approve(a);break
      case 'drop':life.drop(a);break
      case 'poll':if(!s.poll)life.openPoll(60);break
      case 'direct':
        if(!resident||!catalog[b])throw Error('Choose a resident and an activity.')
        c.stop(a);c.release(a);life.resume(a);life.direct(a,goalFor(b,String(d||'').slice(0,120),{host:true}))
        break
      case 'stop':if(resident){c.stop(a);life.cancel(a);life.later(a,30)}break
      case 'setting':
        if(flag.includes(a))s.settings[a]=!!b
        else if(settings[a])s.settings[a]=settings[a](b)
        break
      case 'persona':if(resident)s.minds[a].persona=String(b).replace(/\s+/g,' ').slice(0,300);break
      case 'inside':{
        const p=s.people.You
        halt(s,'You');for(const hand of ['right','left'])if(p[hand==='right'?'held':'heldLeft'])enqueue(s,'You',[{op:'drop',hand}])
        if(a)Object.assign(p,{x:0,z:5.6,yaw:0,pitch:-.18});p.away=!a
        break
      }
      case 'sky':
        if(a.weather)s.sky.weather=a.weather,s.sky.until=a.weather==='clear'?0:s.time+240
        if(a.lights)s.sky.lights=a.lights,s.heavy++
        if(Number.isFinite(a.hour))s.sky.hour=(a.hour+24)%24
        if(Number.isFinite(a.rate))s.sky.rate=Math.max(0,Math.min(20,a.rate))
        break
      case 'scenery':s.scenery=!!a;scene.setScenery(s.scenery);break
      case 'pause':c.pause(Boolean(a));keys.clear();break
      case 'settings':
        if(resident){
          if(b==='guidance')s.minds[a].guidance=String(d).slice(0,800)
          if(['hearing','vision','assist','initiative'].includes(b))s.minds[a][b]=Boolean(d)
        }
        break
      case 'pin':if(resident)pinCorrection(s,a,b);break
      case 'unpin':if(resident)s.minds[a].corrections=(s.minds[a].corrections||[]).filter(row=>row.id!==b);break
      case 'reset':
        if(!['Minds','Environment','Everything','Skills','Creations'].includes(a))return
        for(const n of residents)life.cancel(n)
        {const kept=s.settings,away=s.people.You.away
        c.change(a)
        s.settings=kept;s.requests??=[];s.credits??={};s.v2=true;s.people.You.away=away
        if(a==='Everything'){s.credits={};s.requests=[];s.poll=null;for(const m of Object.values(s.minds))m.initiative=true}
        s.caption=null;s.lines2=[];full=true;keys.clear();life.reset()}
        break
      case 'keys':keys=new Set(a);heldUntil=performance.now()+440;return
      case 'jump':if(!c.paused&&!s.people.You.away&&!s.people.You.seated&&!s.people.You.sitProgress)enqueue(s,'You',[{op:'jump'}]);break
      case 'body':
        if(s.people.You.away)throw Error('Step inside first.')
        keys.clear();halt(s,'You')
        if(a!=='stop')enqueue(s,'You',[{op:a,target:a==='sit'?'bench':a==='wipe'?'board':b,
          ...(a==='take'||a==='drop'?{hand:d}:{})}])
        break
      case 'quit':
        wasPaused=c.paused;quitting=true
        c.pause(true);dirty=true
        await save()
        if(dirty){quitting=false;c.pause(wasPaused);throw Error('The save failed, so the room stays open.')}
        post('A',{closed:true})
        await api('quit')
        return
      default:return
    }
    if(kind!=='attach')touch()
  }
  socket.onopen=()=>socket.send(key)
  socket.onmessage=event=>input(JSON.parse(event.data)).catch(e=>post('H',{error:e.message}))
  window.healthy=()=>quitting||(socket.readyState===1||socket.readyState===0&&performance.now()-connectedAt<8000)&&performance.now()-lastTick<8000
  let publish=0
  setInterval(()=>{
    if(quitting||socket.readyState!==1)return
    const now=performance.now(),dt=Math.max(0,Math.min(.25,(now-lastTick)/1000))
    if(!conflict&&!c.paused){
      walk(dt,now);tick(s,dt)
      c.step();life.step()
    }
    lastTick=now
    if(!c.paused)dirty=true
    if(now-savedAt>15000)save()
    if(watch&&now>=publish){broadcast(now);publish=now+(c.paused?300:30)}
  },15)
}
