import {studioBlocks} from '../web/blockstudio.js'
import {blockCommand} from '../web/blockcommands.js'
import {printerState} from '../web/printer.js'
import {freshGrid} from '../web/grid.js'
import app from '../web/apps/blocks.js'
const s={time:0,people:{},world:[],grid:freshGrid(),things:[]},checks=[],bind=f=>checks.push(f)
const design={name:'Compass tile',material:'walnut',form:'slab',glow:'#ffc861',rules:['when stepped on: glow 2 s'],
  faces:{up:{material:'brass',svg:'<path d="M16 1 L20 12 L30 16 L20 20 L16 31 L12 20 L2 16 L12 12 Z" fill="#264548"/>'},
    north:{material:'slate',grid:['..XX..XX..','XX..XX..XX'],ink:'gold'},east:{material:'copper'},south:{material:'limestone'}}}
const notes=[]
function send(key,cmd){
  notes.push(blockCommand(s,'You',cmd))
  Object.assign(s,{types:s.grid.types,fabrication:printerState(s)})
  checks.forEach(f=>f())
}
send('',{op:'design',...design})
send('',{op:'print',name:design.name,count:5})
const panel=document.getElementById('panel'),view=document.getElementById('view')
const fake={room:{s,send},brush:{block:'oak plank'},arm(){}}
panel.append(...studioBlocks({bind},fake,{}))
checks.forEach(f=>f())
app.draw(view.getContext('2d'),{w:800,h:480},s.desk.doc)
const revision=s.desk.rev
app.host.key({type:'keydown',key:'ArrowRight'},s.desk.doc,send)
if(s.desk.doc.turn!==1||s.desk.rev!==revision+1)throw Error('Desktop did not rotate the preview.')
app.host.pointer({type:'pointerdown',x:260},s.desk.doc,send)
if(s.desk.doc.turn!==0)throw Error('Desktop did not rotate back.')
const search=panel.querySelector('[type=search]')
search.value='oak planks';search.oninput()
if(!panel.querySelector('.palette button')?.textContent.toLowerCase().includes('oak plank'))throw Error('Search did not find oak plank')
search.value='';search.oninput()
const click=label=>[...panel.querySelectorAll('button[data-en-label]')].find(b=>b.dataset.enLabel===label).click()
click('Pause');click('Resume')
panel.querySelector('.palette button').click();click('Edit selected');click('Save version')
if(Object.values(s.grid.types).at(-1)?.version!==2)throw Error('Version edit did not save.')
search.value='';search.oninput()
const name=panel.querySelector('#new-block-name')
name.value='Rose lintel';panel.querySelector('#block-form').value='arch';name.oninput()
window.summary=()=>({notes,versions:Object.keys(s.grid.types).length,tiles:panel.querySelectorAll('.palette button').length,overflow:[...panel.children].map(n=>n.scrollWidth-n.clientWidth)})
if(new URLSearchParams(location.search).has('desktop')){
  const {registerApp,createDesktop}=await import('../web/desktop.js')
  registerApp(app)
  panel.hidden=true;panel.style.display='none'
  document.body.style.padding=0;view.style.width='100%'
  const desk=createDesktop(view)
  desk.update(s)
  desk.input({type:'wheel',x:620,y:590,deltaY:1},send)
  if(desk.app!=='blocks'||s.desk.doc.turn!==1||!desk.update(s))throw Error('Desktop app did not update.')
}
if(new URLSearchParams(location.search).has('elevations')){
  const {default:build}=await import('./lab/masonry.mjs')
  const {elevations}=await import('../web/blockcommands.js')
  await build(s,{query:new URLSearchParams('sample=house'),report:{}})
  const sample={}
  elevations(s,{x:-46,z:2,w:16,d:12},sample)
  const img=new Image();img.src=sample.image;await img.decode()
  if(img.width!==640||img.height!==288)throw Error('Missing builder picture')
  panel.style.display='none';view.style.width='100%';view.height=360
  view.getContext('2d').drawImage(img,0,0,800,360)
}
setTimeout(()=>{document.title='ready'},850)
