// Local test only. A static scene from createWorld and synthetic public snapshots
// in worker.js format. No worker, model, microphone, save or room connection.
import {createWorld} from '../../web/engine.js'
import {record} from '../../web/activities.js'
import {settle,expand} from '../../web/build.js'
import {installReturn} from '../../web/return.js'
import {createScene} from '../../web/scene.js'

const view=new URLSearchParams(location.search).get('view')||'chronicle'
const report={view,checks:0},next=()=>new Promise(requestAnimationFrame)
function check(ok,name){
  if(!ok)throw Error(name)
  report.checks++
}
function finish(error){
  if(error)report.error=String(error.stack||error).slice(0,560)
  window.lab={info:()=>report,step(){}}
  document.title='ready'
}
window.addEventListener('error',e=>finish(e.error||e.message))
window.addEventListener('unhandledrejection',e=>finish(e.reason))

const s=createWorld()
s.people.You.away=true
s.show={bodies:'simple',names:false};s.paused=true
s.sheets={wall:[],garden:[]};s.blocks=s.grid.cells;s.makes=s.grid.makes
s.sky.hour=11;s.sky.sync=false
const names={Leo:{},Nia:{}}
const snapshot=()=>({
  time:s.time,people:names,minds:names,events:s.events.slice(-24),built:s.world.length,
  garden:s.garden,basket:s.basket,game:s.game,hoops:s.hoops,soccer:s.soccer,sky:s.sky,
  world:s.world,gallery:s.gallery,makes:s.grid.makes,plot:s.plot
})
function drawScene(){
  const original=window.fetch
  window.fetch=(url,options)=>original(typeof url==='string'&&url.startsWith('/models/')?
    new URL('../../web'+url,import.meta.url):url,options)
  const scene=createScene(document.querySelector('#world'),()=>{},false,null,{ratio:1,pixels:900000})
  scene.render(s,'Orbit',0)
}
async function lab(){
  if(view!=='test')drawScene()
  const journal=installReturn(),host=document.querySelector('[data-egg-journal]'),root=host.shadowRoot
  const get=sel=>root.querySelector(sel),all=sel=>[...root.querySelectorAll(sel)]
  const click=sel=>{const b=get(sel);check(!!b&&!b.disabled,'inactive '+sel);b.click()}
  const tab=id=>click('#tab-'+id)
  const send=()=>journal.update(snapshot())
  const pick=value=>{const select=get('select');select.value=value;select.dispatchEvent(new Event('change'))}
  const until=performance.now()+6000
  while(host.hidden&&performance.now()<until)await next()
  check(!host.hidden,'no stylesheet')
  journal.update(new Proxy({},{get(){throw Error('read before opt-in')}}))
  click('.launch');check(get('nav').hidden,'off by default')
  click('.intro button');send();click('input')
  click('.close')
  s.time=247
  s.garden[0]={by:'Nia',seed:'tomato',at:s.time,grown:.04,water:.55}
  record(s,'Nia','garden','planted a tomato');send()
  s.time=392
  const cells=expand({parts:[{shape:'box',x:0,y:0,z:0,w:6,h:1,d:2,color:'wood'},{shape:'box',x:0,y:1,z:0,w:1,h:2,d:2,color:'teal'},{shape:'box',x:5,y:1,z:0,w:1,h:2,d:2,color:'teal'}]})
  const lot=settle(s,{id:1,name:'Footbridge',by:'Leo & Nia',at:s.time,cells})
  record(s,'Leo','world','“Footbridge” now stands in the valley',{lot});send()
  s.time=478
  s.gallery.push({id:2,slot:0,title:'Blue hour',by:'Nia',at:s.time,lines:[
    [0,0,.5,.5,'#23597f',.02],[0,.3,.8,.8,'#ebaa39',.04],[.1,.4,.7,.6,'#5db1a2',.02]]})
  record(s,'Nia','gallery','hung “Blue hour” in the gallery');send()
  s.time=619;s.soccer.red=1;send()
  s.time=703
  s.game={pair:['Leo','Nia'],cells:['Leo','Nia','Leo','Nia','Leo','','Nia','','Leo'],over:s.time}
  record(s,'Leo','game','won a round of tic-tac-toe · 1 to 0');send()
  s.time=779;s.sky.weather='rain'
  s.plot={name:'Birdhouse',by:'Nia',at:s.time,cells:Array(20).fill([0,0,0,'#b9957b']),done:5}
  record(s,'Nia','build','started building “Birdhouse”');send()
  check(!get('.badge').hidden,'in-page badge')
  click('.launch')
  check(all('article').length>=5&&all('article img').length>=5,'illustrated recap')
  click('article .icon')
  check(!!get('.saved'),'entry marked')
  tab('clips');check(all('article').length===1,'marks list')
  s.time=790;send();click('[data-control=mark]')
  check(all('article').length===2&&!get('[data-control=export]').disabled,'manual mark and export')
  if(view==='test'){
    // Capture only the in-memory Blob. No download dialog and no files.
    const original=HTMLAnchorElement.prototype.click
    let data
    try{
      HTMLAnchorElement.prototype.click=function(){data=fetch(this.href).then(r=>r.json())}
      click('[data-control=export]')
    }finally{HTMLAnchorElement.prototype.click=original}
    const payload=await data
    check(payload.marks.length===2&&payload.marks[0].time===779&&payload.marks[1].time===790,'ordered export')
    check(!JSON.stringify(payload).includes('data:image'),'metadata only')
  }
  tab('together');check(all('article').length>=2,'joint events')
  tab('creations');check(all('article').length===2&&all('.palette').length===2,'collection')
  tab('following');pick('place:garden')
  check(all('article').length===1,'only garden')
  click('.close')
  s.time=830;record(s,'Leo','garden','watered the tomato');send()
  check(get('.badge').textContent==='+1'&&get('.sr').textContent.includes('Garden'),'follow badge and announcement')
  click('.launch');check(all('article').length===2,'follow updates')
  pick('person:Nia')
  check(all('article').length===3,'only Nia')
  if(view==='project'){
    pick(get('optgroup[label=Projects] option').value)
    s.plot.done=10;s.time=834;send()
  }else if(view==='test'){
    get('#tab-following').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}))
    check(root.activeElement===get('#tab-chronicle'),'keyboard navigation')
    click('input');check(!get('img'),'image purge')
    get('aside').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
    check(root.activeElement===get('.launch'),'escape returns focus')
    click('.launch');click('footer button')
    check(get('section').hidden&&!get('article'),'stop forgets')
    journal.update(new Proxy({},{get(){throw Error('read after stop')}}))
    click('.intro button');send();tab('clips')
    check(!get('article'),'no old marks')
    tab('following');check(!get('select').value,'no old follow')
    journal.destroy();check(!host.isConnected,'removed')
    const solo=installReturn({features:{chronicle:false,clips:false,together:false,creations:false}})
    const single=document.querySelector('[data-egg-journal]').shadowRoot
    check(single.querySelectorAll('[role=tab]').length===1,'independent feature flags')
    solo.destroy()
    document.querySelector('p').textContent='Viewer lab · '+report.checks+' checks passed'
    finish();return
  }else if(view==='closed')click('.close')
  else if(view==='intro')click('footer button')
  else tab(view)
  if(view==='chronicle'){
    click('.close');s.time=880;s.garden[0].grown=1;send();click('.launch')
  }
  await Promise.all(all('img').map(i=>i.decode()))
  await next()
  const panel=get('.panel'),rect=panel.getBoundingClientRect(),main=get('section')
  report.articles=all('article').length;report.images=all('img').length
  report.panel=[rect.x,rect.y,rect.width,rect.height];report.overflow=main.scrollWidth-main.clientWidth
  check(rect.right<=innerWidth+.1&&rect.bottom<=innerHeight+.1&&rect.x>=0&&rect.y>=0,'panel outside viewport')
  check(report.overflow<=1,'horizontal overflow')
  check(all('[role=tab]').every(n=>n.scrollWidth<=n.clientWidth+1),'clipped tab')
  finish()
}
lab().catch(finish)
