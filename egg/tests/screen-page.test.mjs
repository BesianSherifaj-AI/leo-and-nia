import assert from 'node:assert/strict'
import {test} from 'node:test'
import {existsSync,readdirSync,readFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {openPage,flush,read} from './screen-dom.mjs'
import {check,createLink} from '../web/screen-link.js'
import {setLanguage} from '../web/lang.js'
import {kinds} from '../web/grid.js'
import {shapes,colours,materials} from '../web/forms.js'
import {createScreenLease} from '../web/desklease.js'
import {closeFailure} from '../web/save-status.js'

const plant='ZEBRAPLANT',at={x:3,y:0,z:4},key=c=>c.join()
const mind=()=>({doing:{kind:'draw',progress:.4,idea:plant,title:plant,thought:plant,ask:plant,host:plant},thinking:true,thought:plant,goal:plant,feeling:plant,feelingHost:plant,label:plant,title:plant,idea:plant,recent:[plant],memory:plant,mood:{energy:50,note:plant},icon:plant})
const blocks={'0,0,0':['wood',0,0],'1,0,0':['button',0,0],'2,0,0':['repeater',0,0,2],'3,0,0':['door',1,0]}
const world=()=>structuredClone({time:10,people:{Leo:{x:0,y:0,z:0,yaw:0},Nia:{x:1,y:0,z:0,yaw:0,offer:'You'},You:{x:2,y:0,z:2,yaw:0,pitch:0,away:true}},
  minds:{Leo:mind(),Nia:{...mind(),doing:null}},items:{cup:{x:1},football:{x:2}},gear:{},blocks,sky:{hour:12.75,sun:{alt:30}},locked:false,paused:false,
  things:[{id:'t1',name:'Fan',does:[]},{id:'t2',name:'Radio',does:[],keep:true},{id:'t3',name:'Slide',does:[],big:true},{id:'car1',name:'Car',does:['drive'],big:true,vehicle:true}],
  forms:[{id:'f1',shape:'box',w:2,h:1,d:1,turn:0,tilt:0,roll:0,color:'red',mat:'plain',by:'Leo'}],
  show:{title:plant,goal:plant,captions:true,names:true,bodies:'real',production:{screen:'live',theme:'a',note:plant}},
  stage:{active:true,chat:[{who:plant,text:plant}],people:{Leo:{on:true,move:plant}}},events:[{id:1,at:1,who:'Leo',kind:'say',text:plant}],
  phoneDisplays:{p1:{id:'p1',color:'#ffffff',app:plant,screen:plant,time:plant,words:plant,on:true}},makes:[{id:1,name:'Tower',by:'Leo',x:0,z:0,w:2,d:2,idea:plant,ask:plant}],plot:{at:1,name:'Hut',cells:[],done:0,idea:plant},
  requests:[plant],poll:{text:plant},engine:plant,credits:plant})
const secrets=()=>({minds:{Leo:{tasks:[{text:plant}],feeling:plant}},chat:[{text:plant}],settings:{speed:1,persona:plant,manner:plant},requests:[plant],model:plant,place:plant,phone:{messages:[{from:'Leo',text:plant,read:{}}],call:null},sky:plant,wishes:plant})
const eyes=n=>({hud:{n,clock:'12:45',date:plant,hear:plant,hears:plant,heard:plant,wish:plant,energy:plant,food:plant,smell:['warm wood'],touch:['a wooden floor'],thought:plant,goal:plant,feeling:plant,see:plant,held:[plant],bag:{[plant]:2},near:[{name:'Host',kind:'person',d:2,x:1,y:1,z:1},{name:'Fan',kind:'thing',d:3,x:1,y:1,z:1,note:plant}]}})
const open=(t,o={})=>openPage(t,{state:world(),host:secrets(),...o})
const hits={Leo:{kind:'resident',name:'Leo',point:at},thing:{kind:'thing',id:'t1',point:at},kept:{kind:'thing',id:'t2',point:at},item:{kind:'item',id:'cup',point:at},form:{kind:'form',id:'f1',form:world().forms[0],point:at},board:{kind:'board',id:'wall',point:at},material:{kind:'material',id:'oak',point:at},ground:{kind:'ground',point:at,next:[6,0,8]},sky:{kind:'scenery',point:at}}
for(const k of Object.keys(blocks))hits[blocks[k][0]]={kind:'block',cell:k.split(',').map(Number),next:[...k.split(',').slice(0,1).map(Number),1,0],point:at}
const words=['AI World','Pause','Stop everyone','Set everyone free']
// A Director window on the same line, with the real link code.
function director(page,on={}){const got=[];void navigator.locks.request('egg-control',{},()=>new Promise(()=>{}));const link=createLink('director',{known:()=>true,on:{state:d=>got.push(['state',d]),open:d=>got.push(['open',d]),talk:d=>got.push(['talk',d.on]),brush:d=>got.push(['brush',d]),...on}});return {link,got,opens:()=>got.filter(g=>g[0]==='open').map(g=>g[1])}}
async function onFoot(page,on=true){await page.world({people:{...world().people,You:{x:2,y:0,z:2,yaw:0,pitch:0,away:!on}}});await page.host({inside:on});await page.wait(200);if(on){await page.canvas.requestPointerLock();await flush()}}

test('nothing planted in the private parts is ever drawn, named, logged or sent to the other window',async t=>{
  const page=await open(t),other=director(page);await flush();let looks=0
  const look=where=>{page.draw();looks++;const seen=page.visible();for(const w of words)if(!page.$('stage').classList.contains('clean')&&page.$('cover').hidden)assert.ok(seen.includes(w),where+': the page shows '+w);for(const [k,v] of Object.entries({seen,drawn:page.log.drawn.join(),console:page.log.console.join(),channel:JSON.stringify(page.log.channel),title:page.document.title,windows:JSON.stringify(page.log.opened),world:JSON.stringify(page.log.scene.filter(c=>c[0]==='render').slice(-3))}))assert.ok(!v.includes(plant),where+': '+k)}
  look('start')
  for(const foot of [false,true]){
    if(foot)await onFoot(page)
    for(const [name,hit] of Object.entries(hits))for(const which of [0,2]){if(foot){await page.canvas.requestPointerLock();page.scene.aim=hit}page.pick(hit,which);look(name+which+foot);page.key('Escape')}
  }
  await onFoot(page,false)
  page.$('egg').click();look('menu');page.press('menu','Today’s screen');look('question');page.key('Escape');page.$('door').click();look('door');page.key('Escape')
  for(const n of ['Leo','Nia']){globalThis.egg.app.look(n);await page.host(eyes(n));await page.wait(200);look('eyes of '+n);assert.ok(page.visible().includes('a wooden floor'),'their senses are there')}
  for(const kind of ['move','build','dig','use'])globalThis.egg.app.arm({kind}),look(kind)
  page.key('KeyH');look('hidden');page.key('KeyH')
  for(const p of [{error:plant},{note:plant},{ran:{text:plant}},{host:{damaged:[plant]}},{host:{saved:'Save failed'}}]){globalThis.egg.room.send('block','undo');await page.give(p);look(JSON.stringify(p))}
  dispatchError(page);look('drawing error')
  // The check can see: the same word in a public place is found.
  await page.world({things:[{id:'t1',name:plant,does:[]}]});page.pick(hits.thing,2);assert.ok(page.visible().includes(plant));assert.ok(looks>50&&page.log.scene.some(c=>c[0]==='render'));other.link.close()
})
function dispatchError(page){page.fire('drawing-error',{detail:plant})}

test('what residents say aloud is shown, and only while they say it',async t=>{
  const page=await open(t);await page.world({paused:true,caption:{who:'Leo',text:'Hello there',at:10,until:12}});page.draw();assert.ok(page.visible().includes('Leo: Hello there'))
  await page.world({time:13});page.draw();page.draw();assert.ok(!page.visible().includes('Hello there'))
})

test('the automatic edge speech bubble is separate from public captions',async t=>{
  const page=await open(t),{edgeSpeech,fitSpeech}=page.sceneOptions
  assert.equal(fitSpeech(),false)
  page.press('cams','Films by itself');assert.equal(fitSpeech(),true)
  const caption={who:'Nia',text:'A long public line. '.repeat(13).trim(),at:10,until:12}
  await page.world({paused:true,caption,show:{bubbles:true,captions:false}});page.draw()
  const node=page.$('edgeSpeech'),label='Nia: '+caption.text
  edgeSpeech(label)
  assert.equal(node.textContent,label);assert.equal(node.hidden,false);assert.equal(page.$('caption').hidden,true)
  await page.world({paused:true,caption,show:{bubbles:false,captions:true}});page.draw()
  edgeSpeech('')
  assert.equal(node.hidden,true);assert.equal(page.$('caption').textContent,label)
  globalThis.egg.app.look('Stage');assert.equal(fitSpeech(),true)
  page.press('cams','Free');assert.equal(fitSpeech(),false)
})

test('automatic speech clears the real header height, or zero when the buttons are hidden',async t=>{
  const page=await open(t),{speechTop,edgeSpeech}=page.sceneOptions
  page.$('world').getBoundingClientRect=()=>({top:5})
  page.$('top').getBoundingClientRect=()=>({bottom:65})
  assert.equal(speechTop(),60)
  edgeSpeech('Leo: Hello');assert.equal(page.$('notes').style['--speech-top'],'72px')
  page.key('KeyH');assert.equal(speechTop(),0)
  edgeSpeech('Leo: Hello');assert.equal(page.$('notes').style['--speech-top'],'12px')
  page.key('KeyH');assert.equal(speechTop(),60)
})

test('the title is always exactly AI World',async t=>{
  t.after(()=>setLanguage('en',{save:false}))
  const page=await open(t),same=()=>{assert.equal(page.document.title,'AI World');assert.equal(page.document.titleWrites,0)}
  same();assert.equal(await setLanguage('de',{save:false}),true);await page.wait(400);assert.ok(page.visible().includes('Alle anhalten'),'German is on');same()
  await page.give({closed:true});same();await setLanguage('en',{save:false})
  assert.match(read('screen.html'),/<title>AI World<\/title>/)
})

const codes=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'Key'+c).concat([...'0123456789'].map(c=>'Digit'+c),Array.from({length:12},(_,i)=>'F'+(i+1)),['Space','Enter','Escape','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ControlLeft','AltLeft','Minus','Equal','BracketLeft','BracketRight','Slash','Comma','Period','Semicolon','Quote','Backquote','Backslash','PageUp','PageDown','Home','End','Insert','Delete','Backspace'])
const allowed=new Set(['studio','pause','setting','stop','free','lock','inside','keys','face','jump','peek','body','car','block','thing','form','item','stamp','flag','save','quit'])
test('no key opens a microphone, a text field or a browser box, and no key sends a private command',async t=>{
  const page=await open(t),tried=async where=>{
    for(const code of codes)for(const more of [{},{ctrlKey:true},{altKey:true},{shiftKey:true}]){
      const own=code==='KeyG'&&page.log.sent.length;page.key(code,more);page.key(code,{...more,type:'keyup'})
      if(own!==false){assert.equal(page.log.sent.length,own,where+' G sends nothing')}
      assert.equal(page.document.querySelectorAll('input,textarea,form,dialog,[contenteditable]').length,0,where+' '+code);if(page.$('stage').classList.contains('clean'))page.key('KeyH')
    }
  }
  await tried('closed');const other=director(page);await flush();await tried('open');await onFoot(page);await tried('foot')
  await page.world({people:{...world().people,You:{x:2,y:0,z:2,yaw:0,ride:'car1',away:false}},gear:{car1:{x:0,z:0,yaw:0,warning:'Leo'}}});for(let i=0;i<4;i++){page.draw(40);assert.ok(!page.$('popup').textContent.includes('Leo'),'a car names nobody')}
  assert.ok(page.$('popup').textContent.includes('Drive with WASD'),'the car view ran');await tried('car')
  assert.deepEqual(page.log.forbidden,[]);for(const c of page.log.sent){assert.ok(allowed.has(c[0]),JSON.stringify(c));if(c[0]==='setting')assert.equal(c[1],'speed');if(['stop','free'].includes(c[0]))assert.equal(c[1],'everyone')}
  assert.ok(page.log.sent.some(c=>c[0]==='car'),'the car keys work');other.link.close()
})

test('V and Enter speak only to the Director',async t=>{
  const page=await open(t);for(const code of ['KeyV','Enter']){page.key(code);assert.ok(page.visible().includes('Open Director first.'));page.key(code,{type:'keyup'});await page.wait(4100)}
  assert.equal(page.log.opened.length,0);const other=director(page);await flush()
  page.key('KeyV');page.key('KeyV',{repeat:true});page.key('KeyV',{type:'keyup'});page.key('KeyV');page.fire('blur',{});page.key('KeyV',{type:'keyup'});await flush()
  assert.deepEqual(other.got.filter(g=>g[0]==='talk').map(g=>g[1]),[true,false,true,false]);page.key('Enter');await flush();assert.deepEqual(other.opens(),[{section:'talk',who:null}]);other.link.close()
})

const ground=['Step in here','Build here','Put the flag here','Look here']
test('every click target offers exactly its own rows',async t=>{
  const page=await open(t),menu=(hit,which)=>{page.key('Escape');page.key('Escape');page.pick(hit,which);return [page.buttons('menu'),page.buttons('card')]}
  const person=['Close','Follow','Their eyes','Open in Director'].slice(1).concat()
  for(const which of [0,2]){
    const [m,c]=menu(hits.Leo,which);assert.deepEqual(m,[]);assert.deepEqual(c,['Close',...person])
    assert.deepEqual(menu(hits.thing,which)[0],['Use','Pick up','Always keep','Remove']);assert.equal(menu(hits.kept,which)[0][2],'Do not keep')
    assert.deepEqual(menu(hits.item,which)[0],['Pick up','Put back']);assert.deepEqual(menu(hits.form,which)[0],['Take away','Build with this one'])
    assert.deepEqual(menu(hits.board,which),[[],['Open in Director']]);assert.deepEqual(menu(hits.material,which),[[],[]])
  }
  for(const hit of [hits.ground,hits.sky])assert.deepEqual(menu(hit,2)[0],ground)
  menu(hits.Leo,0);page.pick(hits.ground,0);assert.ok(page.$('card').hidden,'a click on the ground closes the card')
  assert.deepEqual(menu(hits.wood,0),[[],[]]);assert.deepEqual(menu(hits.wood,2)[0],[...(kinds.wood.dir?['Turn']:[]),'Build with this one','Take away',...ground])
  for(const k of ['button','repeater','door']){
    const row=[...(kinds[k].use?['Use']:[]),...(k==='repeater'?['More','Less']:[]),...(kinds[k].dir?['Turn']:[]),'Build with this one','Take away'];assert.deepEqual(menu(hits[k],2)[0].slice(0,row.length),row,k)
    page.key('Escape');if(kinds[k].use)assert.deepEqual(page.commands(()=>page.pick(hits[k],0)),[['block','press',hits[k].cell]])
  }
  await onFoot(page);page.scene.aim=hits.Leo;page.pick(hits.Leo,0);assert.deepEqual(page.buttons('card'),['Close','Follow','Their eyes','Shake hands','High five','Point at Leo','Open in Director'])
  assert.deepEqual(page.commands(()=>{page.press('card','High five');page.press('card','Point at Leo')}),[['body','greet','Leo','high five'],['body','point','Leo']])
})

test('the rows send the right commands',async t=>{
  const page=await open(t),row=(hit,label)=>page.commands(()=>{page.pick(hit,2);page.press('menu',label)})
  assert.deepEqual(row(hits.thing,'Use'),[['thing','use','t1']]);assert.deepEqual(row(hits.thing,'Always keep'),[['thing','keep','t1',true]]);assert.deepEqual(row(hits.thing,'Remove'),[['thing','drop','t1']])
  assert.deepEqual(row(hits.item,'Put back'),[['item','cup','home']]);assert.deepEqual(row(hits.form,'Take away'),[['form','drop','f1']])
  assert.deepEqual(row(hits.repeater,'More'),[['block','tune',[2,0,0],null,null,3]]);assert.deepEqual(row(hits.repeater,'Less'),[['block','tune',[2,0,0],null,null,1]]);assert.deepEqual(row(hits.wood,'Take away'),[['block','dig',[0,0,0]]])
  assert.deepEqual(row(hits.ground,'Put the flag here'),[['flag',{x:3,y:0,z:4}]]);assert.deepEqual(row(hits.ground,'Step in here'),[['inside',true,{x:3,y:0,z:4}]])
  assert.deepEqual(row(hits.item,'Pick up'),[]);assert.equal(page.$('hint').textContent,'Click a place');assert.deepEqual(page.commands(()=>page.pick(hits.ground,0)),[['item','cup',{x:3,y:0,z:4}]]);assert.equal(globalThis.egg.app.tool.kind,'select')
  const top=run=>page.commands(run);assert.deepEqual(top(()=>page.$('stopAll').click()).map(([kind,id,owners,command])=>[kind,command]),[['deliver',['stop','everyone']]]);assert.deepEqual(top(()=>page.$('freeAll').click()),[['free','everyone']]);assert.deepEqual(top(()=>page.$('pause').click()),[['pause',true]])
  page.$('door').click();assert.deepEqual(top(()=>page.press('menu','Call everybody in, then lock')),[['lock',true,true]])
})

test('blocks and boxes: place, facing, box, remove, undo',async t=>{
  const page=await open(t);page.key('Digit3');assert.equal(page.$('hint').textContent,'Click a place');assert.deepEqual(page.commands(()=>page.pick(hits.ground,0)),[['block','place',[6,0,8],'red',2,0]].map(c=>[...c.slice(0,4),page.log.sent.at(-1)?.[4],0]))
  page.key('KeyR');page.press('brush','Box');page.pick(hits.ground,0);assert.equal(page.$('hint').textContent,'Click the opposite corner')
  const [box]=page.commands(()=>page.pick({...hits.ground,next:[8,0,9]},0));assert.deepEqual(box.slice(0,5),['block','fill',[6,0,8],[8,2,9],'red'])
  page.pick(hits.ground,0);page.key('Escape');assert.equal(page.$('hint').textContent,'Click a place','Esc takes the first corner back');page.key('Digit4');assert.equal(page.$('hint').textContent,'Click what should go')
  page.key('Escape');assert.deepEqual(page.commands(()=>page.key('KeyZ',{ctrlKey:true})),[['block','undo']])
})

test('no private word stands on a button, and no hint names a resident',async t=>{
  const page=await open(t),never=['Stop','Set free','Hand pace','Send','Send somewhere','Come here','Everyone, come here','Bring','Give','Open','Talk','Message everyone'],seen=()=>{for(const b of page.document.querySelectorAll('button'))assert.ok(!never.includes(b.textContent),b.textContent);assert.doesNotMatch(page.$('hint').textContent,/Leo|Nia/)}
  for(const hit of Object.values(hits))for(const which of [0,2]){page.pick(hit,which);seen();page.key('Escape');page.key('Escape')}
  const other=director(page);await flush();for(const tool of tools()){await ask(page,other,'arm',{tool});seen()}other.link.close()
})
const full=t=>({name:null,who:null,what:null,back:null,...t})
const tools=()=>[full({kind:'send',who:'Leo'}),full({kind:'flag'}),full({kind:'carry',what:{kind:'resident',id:'Leo'},back:'select'}),full({kind:'carry',what:{kind:'thing',id:'t1'},back:'move'}),full({kind:'spawn',name:'fan'}),full({kind:'form'}),full({kind:'move'}),full({kind:'build'}),full({kind:'dig'})]
async function ask(page,other,type,data){const answer=other.link.ask(type,data);await flush();return answer}

test('tools armed by the Director do their work once and go back, and the gate asks for the tool',async t=>{
  const page=await open(t),other=director(page),p={x:3,y:0,z:4};await flush()
  assert.equal(globalThis.egg.room.send('walk','Leo',p),false);assert.equal(globalThis.egg.room.send('resident','teleport','Leo',p),false)
  const cases=[[tools()[0],['walk','Leo',p,false],'select'],[tools()[1],['flag',p],'select'],[tools()[2],['resident','teleport','Leo',p],'select'],[tools()[3],['thing','move','t1',p],'move']]
  for(const [tool,command,after] of cases){assert.deepEqual(await ask(page,other,'arm',{tool}),{ok:true,why:''});assert.deepEqual(page.commands(()=>page.pick(hits.ground,0)),[command]);assert.equal(globalThis.egg.app.tool.kind,after)}
  await ask(page,other,'arm',{tool:full({kind:'form'})});const [form]=page.commands(()=>page.pick(hits.ground,0));assert.deepEqual(form.slice(0,2),['form','add']);assert.equal(form[2].y,.5);assert.equal(globalThis.egg.app.tool.kind,'form')
  assert.deepEqual(await ask(page,other,'disarm',{}),{ok:true,why:''});assert.equal(globalThis.egg.app.tool.kind,'select')
  assert.deepEqual(await ask(page,other,'arm',{tool:full({kind:'send',who:'Zed'})}),{ok:false,why:'nobody'});other.link.close()
})

test('the Director moves the camera, tags, volume and quality, and only known preferences stay in shared storage',async t=>{
  const page=await open(t,{stored:{egg:JSON.stringify({quality:'low',master:.3,odd:plant,draft:plant,liveMicDelay:4000})}}),other=director(page);await flush()
  assert.deepEqual(await ask(page,other,'view',{name:'Nia'}),{ok:true,why:''});assert.equal(globalThis.egg.app.view,'Nia');assert.deepEqual(await ask(page,other,'view',{name:'Arena'}),{ok:false,why:'nostage'})
  await ask(page,other,'follow',{who:'Leo'});assert.equal(page.scene.following,'Leo');await ask(page,other,'follow',{who:null});assert.equal(page.scene.following,null)
  await ask(page,other,'goto',{x:5,z:6,far:7,y:0});assert.deepEqual(page.log.scene.filter(c=>c[0]==='lookAt').at(-1),['lookAt',5,6,7,0])
  page.scene.goToLandmark=(...args)=>{page.log.scene.push(['goToLandmark',...args]);return 'blocked'}
  assert.deepEqual(await ask(page,other,'landmark',{x:20,z:-11,far:12}),{ok:true,why:'blocked'})
  assert.deepEqual(page.log.scene.find(c=>c[0]==='goToLandmark'),['goToLandmark',20,-11,12])
  assert.equal(globalThis.egg.app.view,'Orbit');assert.ok(!page.visible().includes('No clear angle found'))
  page.scene.frameBody=who=>{page.log.scene.push(['frameBody',who]);return who==='Leo'?true:'blocked'}
  for(const who of ['Leo','Nia']){
    assert.deepEqual(await ask(page,other,'frame.body',{who}),{ok:true,why:who==='Leo'?'':'blocked'})
    assert.deepEqual(page.log.scene.filter(c=>c[0]==='frameBody').at(-1),['frameBody',who])
    assert.equal(globalThis.egg.app.view,'Test')
  }
  page.draw(250)
  assert.equal(page.log.scene.findLast(c=>c[0]==='render')?.[2],'Live')
  assert.deepEqual(await ask(page,other,'frame.body',{who:null}),{ok:true,why:''})
  assert.equal(globalThis.egg.app.view,'Orbit')
  await ask(page,other,'view',{name:'Top'})
  await ask(page,other,'frame.body',{who:null});assert.equal(globalThis.egg.app.view,'Top')
  await ask(page,other,'volume',{key:'voice',value:.5});await ask(page,other,'tags',{on:false});await ask(page,other,'picture',{key:'quality',value:'high'})
  assert.deepEqual(JSON.parse(localStorage.getItem('egg')),{quality:'high',master:.3,liveMicDelay:4000,voice:.5,tags:false})
  other.link.tell('select',{who:'Nia'});await flush();assert.ok(page.$('card').hidden);assert.ok(!page.log.scene.some(c=>c[0]==='select'&&c[1]==='Nia'));page.key('KeyF');assert.equal(page.scene.following,'Nia');other.link.close()
})

test('a Director board camera jump carries the surface angle to the New screen',async t=>{
  const page=await open(t),other=director(page),angle={yaw:Math.PI/2,pitch:.95}
  await flush()
  assert.deepEqual(await ask(page,other,'goto',{x:-5.72,z:-1.61,far:.95,y:-.346,angle}),{ok:true,why:''})
  assert.deepEqual(page.log.scene.filter(c=>c[0]==='lookAt').at(-1),['lookAt',-5.72,-1.61,.95,-.346,angle])
  assert.deepEqual(await ask(page,other,'goto',{x:0,z:0,far:1,y:0,angle:{...angle,note:plant}}),{ok:false,why:'bad'})
  other.link.close()
})

test('no message turns the Stage into the old screen; only his own Go back does',async t=>{
  const page=await open(t),line=new page.Line(),before=page.visible();let n=0
  for(const [type,data] of [['oldscreen',{}],['kept',{}],['open',{section:'person',who:null}],['view',{name:plant}],['state',{}],['goto',{x:'/',z:0,far:1,y:0}],['junk',plant]])line.postMessage({v:1,from:'director',id:'director1-'+(++n),type,data})
  line.postMessage(plant);line.postMessage(null);await flush();assert.deepEqual(page.log.assigned,[]);assert.equal(page.visible(),before);assert.ok(!page.log.console.join().includes(plant));line.close()
  page.$('egg').click();page.press('menu','Today’s screen');assert.ok(page.visible().includes('Viewers will see everything. Go back?'));assert.deepEqual(page.log.assigned,[]);page.press('menu','Cancel');assert.deepEqual(page.log.assigned,[])
  page.$('egg').click();page.press('menu','Today’s screen');page.press('menu','Go back');assert.deepEqual(page.log.assigned,['/']);assert.equal(localStorage.getItem('egg-choice'),'today')
})

test('valid Director messages never assign a Stage page',async t=>{
  const page=await open(t),other=director(page),brush={block:'wood',data:0,face:'up',shape:'one',high:1},form={shape:Object.keys(shapes)[0],w:1,h:1,d:1,turn:0,tilt:0,roll:0,color:Object.keys(colours)[0],mat:materials[0]},orders=[['hello',{ask:false}],['bye',{}],['bye.newer',{}],['brush',{brush,form}],['view',{name:'Orbit'}],['view.reset',{}],['follow',{who:null}],['goto',{x:0,z:0,far:1,y:0}],['arm',{tool:{kind:'select',name:null,who:null,what:null,back:null}}],['disarm',{}],['picture',{key:'quality',value:'mid'}],['tags',{on:true}],['volume',{key:'master',value:.5}],['clean',{on:true}],['select',{who:null}]]
  for(const [type,data] of orders)assert.equal(other.link.tell(type,data),true,type);await flush();assert.deepEqual(page.log.assigned,[]);other.link.close()
})

test('the Director button never keeps a handle, says when nothing opened, and can bring the window forward',async t=>{
  const page=await open(t);page.pick(hits.Leo,0);page.press('card','Open in Director')
  assert.deepEqual(page.log.opened.map(o=>o.slice(0,2)),[['/control.html#KEY123','_blank']]);assert.match(page.log.opened[0][2],/noopener/);await page.wait(3100);assert.ok(page.visible().includes('The window did not open. Press the button again.'))
  page.key('F2');assert.equal(page.log.opened.length,2);page.key('Escape');page.pick(hits.board,0);await page.wait(1100);page.press('card','Open in Director');const other=director(page);await flush()
  assert.deepEqual(other.opens(),[{section:'boards',who:null}]);assert.ok(!page.visible().includes('did not open'));const opened=page.log.opened.length
  await page.wait(2000);page.$('director').click();await flush();assert.deepEqual(other.opens().at(-1),{section:'',who:null});assert.equal(page.log.opened.length,opened);await page.wait(700);assert.ok(page.visible().includes('Director is open. Press again to bring it here.'));page.$('director').click();assert.equal(page.log.opened.length,opened+1);other.link.close()
})

test('a second Stage shows one sentence, no world and no line',async t=>{
  const page=await openPage(t,{lockTaken:true});assert.equal(page.$('coverText').textContent,'The game is open in another window');assert.ok(!page.$('cover').hidden);assert.equal(page.log.built,0);assert.deepEqual(page.log.channel,[]);assert.deepEqual(page.log.fetched.filter(f=>!f.includes('/lang/')),[])
})

test('sound begins only with the button and stays as loud as he set it',async t=>{
  const page=await open(t,{stored:{egg:JSON.stringify({master:.4,voice:.6})}});page.pick(hits.Leo,0);page.key('Escape');page.key('Space');assert.ok(!page.log.sound.some(s=>s[0]==='start'));assert.deepEqual(page.log.sound.filter(s=>s[1]==='master').at(-1),['set','master',0])
  page.$('sound').click();assert.equal(page.log.sound.filter(s=>s[0]==='start').length,1);assert.deepEqual(page.log.sound.filter(s=>s[1]==='master').at(-1),['set','master',.4]);page.$('sound').click();assert.deepEqual(page.log.sound.filter(s=>s[1]==='master').at(-1),['set','master',0])
})

test('the state goes out after hello, on change and every two seconds, never faster than five a second',async t=>{
  const page=await open(t);await page.wait(3000);assert.equal(page.log.channel.filter(m=>m.type==='state').length,0,'nobody listens');const other=director(page),times=[],stamp=()=>{const n=page.log.channel.filter(m=>m.type==='state').length;while(times.length<n)times.push(Date.now())};await flush();stamp();assert.equal(times.length,1)
  for(let i=0;i<60;i++){page.scene.focus.x+=1;await page.wait(50);stamp()}for(let i=1;i<times.length;i++)assert.ok(times[i]-times[i-1]>=150,'gap '+(times[i]-times[i-1]));assert.ok(times.length>8)
  const n=times.length;for(let i=0;i<100;i++){await page.wait(50);stamp()}assert.ok(times.length-n>=2&&times.length-n<=4,'rest '+(times.length-n));for(const m of page.log.channel)assert.equal(check(m,()=>true),'',m.type);other.link.close()
})

test('with the controls hidden nothing opens, and Escape goes back step by step',async t=>{
  const page=await open(t);page.key('KeyH');assert.ok(!page.visible().includes('Stop everyone'));for(const hit of Object.values(hits))for(const which of [0,2]){const sent=page.commands(()=>page.pick(hit,which));assert.deepEqual(sent,[]);assert.deepEqual([page.buttons('menu'),page.buttons('card')],[[],[]])}
  page.key('Digit3');assert.equal(globalThis.egg.app.tool.kind,'select');page.key('Escape');assert.ok(page.visible().includes('Stop everyone'));page.key('Digit3');page.pick(hits.Leo,2);page.pick(hits.thing,0);page.$('egg').click();assert.ok(!page.$('menu').hidden);page.key('Escape');assert.ok(page.$('menu').hidden);assert.equal(globalThis.egg.app.tool.kind,'build');page.key('Escape');assert.equal(globalThis.egg.app.tool.kind,'select')
})

test('Save and close: covered while saving, uncovered only for a failed save, closed when done',async t=>{
  const page=await open(t),failure=closeFailure,secret='PLANTED SAVE DETAIL'
  page.$('egg').click();assert.deepEqual(page.commands(()=>page.press('menu','Save and close')),[['quit']]);assert.equal(page.$('coverText').textContent,'Saving…');assert.ok(!page.$('cover').hidden)
  await page.give({error:secret});assert.equal(page.$('coverText').textContent,'Saving…');assert.ok(!page.$('cover').hidden);assert.ok(!page.visible().includes(secret));assert.ok(page.$('popup').hidden);assert.ok(!localStorage.getItem('egg-kept').includes(secret))
  await page.give({error:failure});assert.ok(page.$('cover').hidden);assert.ok(page.visible().includes('The world is not saved. See Director.'));assert.equal(page.$('popup').textContent,'The world is not saved. See Director.');assert.ok(!page.visible().includes(secret));assert.ok(!page.log.console.join().includes(secret));assert.ok(!JSON.stringify(page.log.channel).includes(secret));assert.ok(!localStorage.getItem('egg-kept').includes(secret))
  page.$('egg').click();page.press('menu','Save and close');await page.give({closed:true});assert.equal(page.$('coverText').textContent,'Everything is saved. You can close this window.');await page.wait(1600);assert.equal(page.log.closed,1);assert.equal(page.log.channel.at(-1).type,'bye')
  const count=page.log.scene.length
  page.draw();await page.wait(360);page.fire('pagehide',{})
  assert.equal(page.log.scene.length,count)
  assert.equal(page.log.scene.filter(([kind])=>kind==='dispose').length,1)
  assert.equal(window.egg.scene,null)
})

test('losing the Stage lease stops drawing and disposes the scene',async t=>{
  const page=await open(t)
  page.loseStage();await flush()
  assert.equal(page.$('cover').hidden,false)
  const count=page.log.scene.length
  page.draw();await page.wait(360);page.fire('pagehide',{})
  assert.equal(page.log.scene.length,count)
  assert.equal(page.log.scene.filter(([kind])=>kind==='dispose').length,1)
})

test('a scene that finishes building after the Stage leaves is disposed without drawing',async t=>{
  let finish
  const page=await open(t,{building:new Promise(resolve=>{finish=resolve})})
  assert.equal(page.log.built,1)
  page.fire('pagehide',{});finish();await flush();page.draw()
  assert.deepEqual(page.log.scene,[['dispose']])
})

test('a click that fails says one sentence; a failure of somebody else says nothing',async t=>{
  const page=await open(t);await page.give({error:'x'});assert.ok(page.$('popup').hidden);page.$('stopAll').click();await page.give({error:plant});assert.equal(page.$('popup').textContent,'That did not work. See Director.');assert.ok(!localStorage.getItem('egg-kept').includes(plant),'only fixed signals wait for the Director');await page.wait(1200);assert.ok(!page.$('director').lastElementChild.hidden,'the dot')
})

test('a lost line clears save intent before the next failed click',async t=>{
  const page=await open(t);page.$('egg').click();page.press('menu','Save and close');await page.give({error:plant});assert.equal(page.$('coverText').textContent,'Saving…');page.socket().onclose();await page.wait(1000);await page.give({full:true,engineId:'e2',snap:world()});page.$('stopAll').click();await page.give({error:plant});assert.equal(page.$('popup').textContent,'That did not work. See Director.')
})

test('a lost line and an old session say only their fixed sentence, and nothing is sent meanwhile',async t=>{
  const page=await open(t);page.log.status=403;page.socket().onclose();await flush();assert.equal(page.$('coverText').textContent,'Reconnecting…');assert.ok(!page.$('cover').hidden)
  assert.deepEqual(page.commands(()=>{page.$('stopAll').click();page.key('Space')}),[]);await page.wait(1000);assert.equal(page.$('coverText').textContent,'This window belongs to an earlier session. Close it and start AI World again.');assert.ok(!page.visible().includes(plant))
})

test('a trouble answer is kept off the reconnect cover and every page output',async t=>{
  const page=await openPage(t,{state:world(),host:secrets()});const trouble='PLANTED ENGINE CRASH';page.log.trouble=trouble;page.log.status=200;page.socket().onclose();await page.wait(800);assert.equal(page.log.connectTroubles.at(-1),trouble);assert.match(read('remote.js'),/if\(trouble\)state\?\.\('waiting',trouble\)/);assert.equal(page.$('coverText').textContent,'Reconnecting…');for(const x of [page.visible(),page.log.console.join(),JSON.stringify(page.log.channel),page.document.title])assert.ok(!x.includes(trouble),x)
})

test('a private monitor never asks for or draws its hidden frame',async t=>{
  const page=await open(t),headers=globalThis.egg.room.assetHeaders,asked=[],drawn=[],answers=[{state:'on',n:5,hidden:true},{state:'on',n:5,hidden:false},{state:'on',n:5,hidden:true}]
  const lease=createScreenLease('pc',{headers,onFrame:img=>drawn.push(img),onStatus:()=>{},request:async path=>{asked.push(path);return path.endsWith('.json')?{ok:true,json:async()=>answers.shift()}:{ok:true,blob:async()=>new Blob()}} ,bitmap:async()=>({close(){}})})
  lease.update(true,0);await flush(12);assert.equal(asked.filter(x=>x.includes('.jpg?')).length,0);assert.deepEqual(drawn,[])
  lease.update(true,2000);await flush(12);assert.equal(asked.filter(x=>x.includes('.jpg?')).length,1,JSON.stringify(asked));assert.equal(drawn.length,1)
  lease.update(true,2400);await flush(12);assert.equal(asked.filter(x=>x.includes('.jpg?')).length,1);assert.equal(drawn.length,1);lease.clear()
})

test('the line has only its fixed names and handlers',()=>{
  const link=read('screen-link.js'),app=read('screen-app.js'),dirs=link.match(/const dirs=\{([^}]+)\}/)[1].match(/(?:'[^']+'|[\w.]+):/g).map(x=>x.slice(0,-1).replace(/^'|'$/g,'')),handlers=app.match(/const handlers=\{([\s\S]*?)\n\}/)[1].match(/^  ([\w.'-]+)(?=\s*[:(])/gm).map(x=>x.trim().replace(/:.*$/,'').replace(/^'|'$/g,''))
  assert.deepEqual(dirs,['hello','bye','bye.newer','brush','view','view.reset','follow','goto','landmark','frame.body','arm','disarm','picture','tags','volume','clean','select','did','state','open','talk'])
  assert.deepEqual(handlers,['hello','select','brush','view','view.reset','follow','goto','landmark','frame.body','arm','disarm','picture','tags','volume','clean'])
  assert.equal([...app.matchAll(/\bgoBack\b/g)].length,2)
})

test('a private act may start the phone buzz and nothing else',()=>{
  const source=read('sound.js'),update=source.slice(source.indexOf('  function update(s){'),source.indexOf('\n  return studio')),unique=(s,re)=>[...new Set([...s.matchAll(re)].map(m=>m[1]))].sort(),keys=source.match(/const effects=\{([\s\S]*?)\n  \}/)[1].match(/(?:^|[,\n]\s*)(\w+):/g).map(x=>x.trim().replace(/[:,]/g,'').trim()),calls=['chime','tap','hush','click','note','strike'].map(n=>[n,[...update.matchAll(new RegExp('\\b'+n+'\\(', 'g'))].length])
  assert.deepEqual(unique(update,/e\.kind==='([^']+)'/g),['gallery','poll','thanks','world'])
  assert.deepEqual(unique(update,/cue\.sound==='([^']+)'/g),['entrance','gong','pad','point'])
  assert.deepEqual(unique(update,/op==='([^']+)'/g),['highfive','water'])
  assert.deepEqual(keys.sort(),['boing','burst','bubble','cheer','clap','kick','material','note','phone','pop','splash','thump'].sort())
  assert.deepEqual(unique(update,/\bs\.([\w$]+)/g),['arena','events','gear','madeSoundEvent','monitor','musicKeys','paused','people','phoneClip','plot','score','session','shots','sky','time'].sort())
  assert.deepEqual(calls,[['chime',5],['tap',3],['hush',4],['click',1],['note',1],['strike',0]])
  for(const [file,fields] of [['worldsound.js',['arena','blocks','campfire','cast','gear','grid','items','locked','materials','paused','people','pot','session','sky','things','time','tune','types','wildlife']],['voiceplay.js',['caption','paused','people','session','time','voiceCut']],['stagebeat.js',['paused','stage','time','tune']]])assert.deepEqual(unique(read(file),/\bs\.([\w$]+)/g),fields.sort(),file)
})

test('every loaded Stage file keeps its fixed network count',()=>{
  const root=fileURLToPath(new URL('../web/',import.meta.url)),seen=new Set,queue=['screen-app.js','screen-switch.js'],edge=/(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew\s+(?:URL|Worker)\(\s*)['"](\.{0,2}\/[^'"]+\.m?js)['"]/g,checks=[/\bfetch\s*\(/g,/\bWebSocket\b/g,/\bEventSource\b/g,/\bsendBeacon\b/g,/\bXMLHttpRequest\b/g,/\/api\//g,/X-Room-Key/g,/getItem\('studio'\)/g]
  while(queue.length){const file=queue.pop();if(seen.has(file))continue;seen.add(file);const source=readFileSync(resolve(root,file),'utf8');for(const m of source.matchAll(edge)){const path=m[1],next=path[0]==='/'?resolve(root,path.slice(1)):resolve(dirname(resolve(root,file)),path);if(path.includes('vendor/'))continue;if(next.startsWith(root)&&existsSync(next))queue.push(next.slice(root.length).replaceAll('\\','/'))}}
  assert.ok(seen.size>300,'the walk found only '+seen.size)
  for(const name of ['app.js','live.js','panels.js','computerview.js','journal.js','mic.js','phonepanel.js'])assert.ok(!seen.has(name),name)
  const table={__ln_preview:[1,0,0,0,0,0,1,0],eyeframe:[1,0,0,0,0,0,0,0],glb:[1,0,0,0,0,0,0,0],'hair-worker':[1,0,0,0,0,0,0,0],head:[2,0,0,0,0,0,0,0],human:[2,0,0,0,0,0,0,0],imports:[1,0,0,0,0,0,0,0],lang:[1,0,0,0,0,0,0,0],light:[1,0,0,0,0,0,0,0],remote:[3,1,0,0,0,3,3,0],sampler:[1,0,0,0,0,0,0,0],'screen-gate':[0,0,0,0,0,0,1,1],sound:[0,0,0,0,0,0,1,0],'studio-face':[1,0,0,0,0,0,0,0],'studio-wear':[1,0,0,0,0,0,0,0],surface:[2,0,0,0,0,0,0,0],'textures/surfaces/decode':[1,0,0,0,0,0,0,0],voiceplay:[2,0,0,0,0,0,0,0],wardrobe:[1,0,0,0,0,0,0,0]}
  const actual={};for(const file of seen){const source=readFileSync(resolve(root,file),'utf8'),counts=checks.map(re=>[...source.matchAll(re)].length);if(counts.some(Boolean))actual[file.replace(/\.m?js$/,'')]=counts}
  assert.deepEqual(actual,table)
})

test('leaving or reloading the page says goodbye on the line and never closes his window',async t=>{
  const page=await open(t),other=director(page);await flush();page.fire('pagehide',{persisted:false});await flush();assert.equal(page.log.closed,0);assert.equal(page.log.channel.at(-1).type,'bye');other.link.close()
})

test('a resident who leaves takes the card, the camera and the choice along',async t=>{
  const page=await open(t);page.pick(hits.Leo,0);globalThis.egg.app.look('Leo');page.pick(hits.Leo,0);const s=world();delete s.minds.Leo;delete s.people.Leo;await page.world({minds:s.minds,people:s.people});await page.wait(400);assert.ok(page.$('card').hidden);assert.equal(globalThis.egg.app.view,'Orbit');assert.equal(page.$('cards').children.length,1)
})

test('only the gate knows the server, the key and the network',()=>{
  const web=new URL('../web/',import.meta.url),files=readdirSync(web).filter(f=>/^screen.*\.(js|html)$/.test(f));assert.deepEqual(files.sort(),['screen-app.js','screen-gate.js','screen-link.js','screen-mean-worker.js','screen-switch.js','screen.html'])
  const secret=/remote\.js|\bfetch\(|WebSocket|EventSource|sendBeacon|XMLHttpRequest|\/api\/|X-Room-Key|getItem\('studio'\)/;assert.match(read('screen-gate.js'),secret);for(const f of files)if(f!=='screen-gate.js')assert.doesNotMatch(read(f),secret,f)
  const app=read('screen-app.js'),imports=[...app.matchAll(/from '\.\/([\w/.-]+)'/g)].map(m=>m[1]);for(const f of ['app','panels','hud','mic','phonepanel','studiopanel','inspectorpanel','materialpanel','stagepanel','live','voiceoffer'])assert.ok(!imports.includes(f+'.js'),f)
  for(const f of imports.filter(f=>f!=='vehiclehost.js'&&!f.startsWith('vendor/')))assert.doesNotMatch(read(f),/getUserMedia|showModal|showOpenFilePicker/,f);assert.doesNotMatch(app,/new Audio\b|AudioContext|speechSynthesis|document\.title/)
  assert.doesNotMatch(read('screen.html'),/<(input|textarea|form|dialog|iframe)\b|contenteditable/i)
})

test('Step in camera choice stays local and keeps walking and looking',async t=>{
  const page=await open(t);await onFoot(page)
  assert.deepEqual(page.buttons('body'),['Put down','Use what I hold','Take what is offered','Sit','Stand up','Get off','Jump','Leave','First person (N)'])
  assert.equal(page.document.pointerLockElement,page.canvas)
  const before=page.log.sent.length;page.key('KeyN');page.draw()
  assert.ok(page.buttons('body').includes('Third person (N)'))
  assert.deepEqual(page.log.scene.filter(c=>c[0]==='stepCamera').at(-1),['stepCamera',true])
  assert.equal(localStorage.getItem('egg-step-camera-screen'),'true')
  assert.equal(localStorage.getItem('egg-step-camera-studio'),null)
  assert.equal(page.document.pointerLockElement,page.canvas)
  page.key('KeyW');assert.ok(page.log.sent.slice(before).some(c=>c[0]==='keys'&&c[1].includes('KeyW')))
  page.key('KeyW',{type:'keyup'});page.key('KeyN');page.draw()
  assert.ok(page.buttons('body').includes('First person (N)'))
  assert.deepEqual(page.log.scene.filter(c=>c[0]==='stepCamera').at(-1),['stepCamera',false])
})

test('Step in reloads only the New screen choice while paused',async t=>{
  const page=await open(t,{state:{...world(),paused:true},stored:{egg:JSON.stringify({thirdPerson:false}),'egg-step-camera-studio':'false','egg-step-camera-screen':'true'}})
  await onFoot(page);page.draw()
  assert.ok(page.buttons('body').includes('Third person (N)'))
  page.scene.stepBlocked=true;page.draw()
  assert.ok(page.buttons('body').includes('First person (N)'))
  assert.equal(localStorage.getItem('egg-step-camera-screen'),'true')
  page.scene.stepBlocked=false;page.draw()
  page.press('body','Third person (N)');page.draw()
  assert.ok(page.buttons('body').includes('First person (N)'))
  assert.equal(localStorage.getItem('egg-step-camera-studio'),'false')
  assert.equal(page.document.pointerLockElement,page.canvas)
})

test('Step in explains sitting and flashes once for a walk press',async t=>{
  const page=await open(t);await onFoot(page)
  const person=(extra)=>({...world().people,You:{x:2,y:0,z:2,yaw:0,pitch:0,away:false,...extra}})
  const status=()=>page.$('seat-status'),stand=()=>page.$('body').children.find(b=>b.dataset.enLabel==='Stand up')
  await page.world({people:person({action:{op:'sit'}})});await page.wait(200)
  assert.equal(status().hidden,true,'approaching the bench is not sitting yet')
  await page.world({people:person({action:{op:'sit'},sitProgress:.2})});await page.wait(200)
  assert.equal(status().textContent,'Sitting down')
  await page.world({people:person({seated:'bench',sitProgress:1})});await page.wait(200)
  assert.equal(status().textContent,'Seated: Stand up to walk');assert.equal(status().hidden,false)
  const commands=page.commands(()=>page.key('KeyW'));assert.ok(commands.some(c=>c[0]==='keys'));assert.ok(!commands.some(c=>c[0]==='body'))
  assert.ok(status().classList.contains('seat-flash'));assert.ok(stand().classList.contains('seat-flash'))
  await page.wait(350);page.key('KeyW',{repeat:true});await page.wait(301)
  assert.ok(!status().classList.contains('seat-flash'));assert.ok(!stand().classList.contains('seat-flash'))
  page.key('KeyW',{type:'keyup'})
  await page.world({people:person({seated:'bench',sitProgress:1,action:{op:'stand'}})});await page.wait(200)
  assert.equal(status().textContent,'Seated: Stand up to walk','the hips are still supported while the stand waits')
  await page.world({people:person({sitProgress:.8,action:{op:'stand'}})});await page.wait(200)
  assert.equal(status().textContent,'Standing up')
  await page.world({people:person({sitProgress:0})});await page.wait(200);assert.equal(status().hidden,true)
  await page.world({people:person({seated:'bench',sitProgress:1})});await page.wait(200);await onFoot(page,false);assert.equal(status().hidden,true)
})

test('F8: the caption follows the measured Step in bar top when the seat row appears or the bar wraps',async t=>{
  const page=await open(t);await onFoot(page)
  const stage=page.$('stage'),bar=page.$('body')
  stage.getBoundingClientRect=()=>({bottom:500})
  for(const top of [380,351,312]){
    bar.getBoundingClientRect=()=>({top,height:80})
    page.resize(bar)
    assert.equal(stage.style['--step-caption-bottom'],(508-top)+'px')
  }
  bar.getBoundingClientRect=()=>({top:0,height:0});page.resize(bar)
  assert.equal(stage.style['--step-caption-bottom'],'')
})
