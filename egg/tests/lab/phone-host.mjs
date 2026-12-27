// Browser-only isolated host and worker, with no network or live key.
import {initPhones,send,call} from '../../web/messages.js'
import {hostInput,hostPhone} from '../../web/phonebridge.js'
const s={time:42,sky:{hour:14.45},minds:{Leo:{},Nia:{}},people:{Leo:{x:0,y:0,z:0},Nia:{x:0,y:0,z:5}}}
initPhones(s)
const input=hostInput(s,()=>{}),commands=[]
const active=new URLSearchParams(location.search).get('test')
if(active!=='empty'){
  send(s,'Leo','You','I found a quiet spot by the lake.')
  s.sky.hour=14.5
  send(s,'You','Leo','Nice. Can you see the hills from there?')
  send(s,'Leo','You','Yes, I drew them this morning.')
  const canvas=document.createElement('canvas');canvas.width=680;canvas.height=390
  const g=canvas.getContext('2d'),sky=g.createLinearGradient(0,0,0,390)
  sky.addColorStop(0,'#91b5bd');sky.addColorStop(.49,'#ffe2ba');sky.addColorStop(1,'#cfb598')
  g.fillStyle=sky;g.fillRect(0,0,680,390)
  g.fillStyle='#fff6cc';g.beginPath();g.arc(465,121,61,0,7);g.fill()
  for(const [i,c] of ['#9da799','#51807c','#255550','#123e3b'].entries()){
    g.fillStyle=c;g.beginPath();g.moveTo(0,390)
    for(let x=0;x<=680;x++)g.lineTo(x,158+i*55+47*Math.sin(.012*x+i*1.8)+7*Math.sin(x*.05)+2*Math.cos(x*.2))
    g.lineTo(680,390);g.fill()
  }
  send(s,'Leo','You','',canvas.toDataURL('image/jpeg'))
  s.sky.hour=14.55
  const sent=send(s,'You','Leo','I love the light. Meet by the lake at four?')
  sent.read.Leo=43
  send(s,'Nia','You','Tea?')
}
if(active==='call')call(s,'Nia','call','You')
if(active==='group')send(s,'Leo',['Nia','You'],'Is anyone free for a walk?')
let socket
function publish(){
  queueMicrotask(()=>socket.onmessage({data:JSON.stringify({host:{phone:hostPhone(s)}})}))
}
window.WebSocket=class {
  constructor(){this.readyState=1;socket=this;queueMicrotask(()=>this.onopen())}
  send(message){
    if(message==='fiction'){
      this.onmessage({data:JSON.stringify({full:true,snap:{time:42,people:s.people,minds:s.minds}})})
    }else{
      if(message.length>12000)throw Error('Command too long.')
      const [name,r]=JSON.parse(message)
      if(name!=='phone')throw Error('Unexpected input')
      commands.push(r)
      const out=input(r)
      if(!out.ok)throw Error(out.text)
    }
    publish()
  }
}
window.fetch=async url=>{
  if(url!=='/api/connect')throw Error('Unexpected network request')
  return new Response(JSON.stringify({url:'ws://127.0.0.1:1',role:'host'}))
}
async function exercise(){
  const root=document.querySelector('#phone').shadowRoot,$=q=>root.querySelector(q)
  const check=(v,label)=>{if(!v)throw Error(label)}
  const flush=()=>new Promise(r=>requestAnimationFrame(r))
  const say=async text=>{$('textarea').value=text;$('form').requestSubmit();await flush()}
  if(!commands.some(r=>r.action==='read'))await flush()
  check(commands.some(r=>r.action==='read'),'No receipt')
  await say('Hello <b>friend</b>')
  check($('.mine:last-child').textContent.includes('<b>friend</b>'),'Markup escaped')
  const canvas=document.createElement('canvas');canvas.width=600;canvas.height=400
  const g=canvas.getContext('2d')
  for(let i=0;i<600;i++){g.fillStyle='hsl('+i*13+' 53% 50%)';g.fillRect(i,0,1,400)}
  const dt=new DataTransfer()
  dt.items.add(new File([await new Promise(r=>canvas.toBlob(r))],'test.png',{type:'image/png'}))
  const file=$('input[type=file]');file.files=dt.files;await file.onchange()
  $('.send').click();await flush()
  check($('.mine:last-child img')&&commands.filter(c=>c.action==='part').length>1,'Picture send failed')
  $('.back').click();$('.group').click();$('.members label:last-child input').checked=true;$('.primary').click()
  await say('Meet at the gate?')
  check(s.messages.at(-1).to.length===2,'Group selection failed')
  $('.all').click();await flush()
  check(s.calls[0].ringing.length===2,'Call everybody failed')
  $('.end').click();await flush()
  $('textarea').value='Unsent group draft'
  call(s,'Nia','call','You');publish();await flush()
  $('aside button').click();await flush()
  check(!$('textarea').value,'Draft leaked into call')
  await say('Can you hear me?')
  check(s.minds.Nia.heard.at(-1).what.includes('hear me'),'Call speech failed')
  $('.end').click();await flush()
  check(!s.calls.length,'End call failed')
  check($('textarea').value==='Unsent group draft','Chat draft not restored')
  return 'PASS receipts, literal input, picture upload, group, call all, accept, speech, hang, draft isolation'
}
window.lab={s,commands,active,step(){},publish,call,exercise}
location.hash='fiction'
await import('../../web/phonepage.js')
await new Promise(r=>requestAnimationFrame(r))
if(active==='narrow'){document.querySelector('#phone').style.width='324px'}
if(active==='draft'){
  const field=document.querySelector('#phone').shadowRoot.querySelector('textarea')
  field.value='How about a picnic?';field.dispatchEvent(new Event('input'))
}
if(active==='menu')document.querySelector('#phone').shadowRoot.querySelector('.back').click()
document.title='ready'
