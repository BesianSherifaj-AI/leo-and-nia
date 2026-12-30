// One checked command has the same meaning in a resident's site and the studio.
import {checkBlock,saveBlock,resolveBlock,opening,blockLabel,familyText} from './blockkit.js'
import {printerCommand,printerState} from './printer.js'
import {transformPart,selectPart,undoTurn} from './buildturn.js'
import {kinds,mapLetter,dirNames} from './grid.js'
import {blockForms} from './blockcatalog.js'
import {openDesk} from './deskstate.js'
const fail=m=>{throw Error(m)}
function showBlock(s,by,doc){openDesk(s,'blocks',doc,by,doc.type.name)}
export function blockCommand(s,by,cmd,site){
  try{
    if(!cmd||typeof cmd!=='object')fail('Write a command with an op.')
    if(cmd.op==='design'||cmd.op==='preview'){
      const d=cmd.op==='design'?saveBlock(s,by,cmd):checkBlock(s,cmd)
      showBlock(s,by,{type:d})
      const face=Object.entries(d.faces).map(([side,f])=>side+' '+f.material).join(', ')
      return (d.id?'Saved '+blockLabel(d.id):'Preview of '+d.name)+' · '+d.material+' '+d.form+
        (d.ref?' (8×8×8 collision grid)':'')+(face?', '+face:'')+'. '+d.price+' stock units each.'+
        (d.id?' Print by name and take the stack before placing.':'')
    }
    if(cmd.op==='rotate'){
      const doc=s.desk?.app==='blocks'&&s.desk.doc
      if(!doc?.type)fail('rotate a closed preview.')
      showBlock(s,by,{...doc,turn:((doc.turn||0)+(cmd.step===-1?3:1))%4})
      return 'Turned the preview of '+doc.type.name+'.'
    }
    if(cmd.op==='list'){
      if(cmd.family==='forms')return blockForms.join(', ')
      if(cmd.family==='mine'||cmd.family==='library')return Object.values(s.grid.types||{}).map(d=>blockLabel(d.id)+' by '+d.by).join(', ')||'No saved block designs.'
      if(cmd.family==='design')return 'form, material, color #rrggbb, faces by north/east/south/west/up/down. Each takes material, color, grid rows and colors by letter, svg path at 32×32 or drawing title. carved uses voxels bottom first, x then z then y. custom uses solid ref. glow color, opacity .05–1, weight .01–500 kg, hardness 0–10, slippery, bouncy 0–1, warm, soft, smell, sound note 0–24 or noise. rules or chip.'
      if(cmd.name){
        const id=resolveBlock(s,cmd.name),d=kinds[id]
        if(!d)fail('No such block '+cmd.name+'.')
        return blockLabel(id)+' · '+d.form+' · '+d.material+(d.about?' · '+d.about:'')+(d.version?' · '+d.price+' units, '+d.weight+' kg, hardness '+d.hardness+
          [d.slick&&'slippery',d.soft&&'soft',d.warm&&'warm',d.smell,d.sound?.join(' ')].filter(Boolean).map(v=>', '+v).join(''):'')
      }
      return familyText(cmd.family||'?')
    }
    if(cmd.op==='undo')return undoTurn(s,by)
    if(cmd.op==='mark')return selectPart(s,by,site,cmd)
    if(['copy','move','turn','mirror'].includes(cmd.op))return transformPart(s,by,site,cmd)
    if(cmd.op==='queue')return queueText(s)
    return printerCommand(s,by,cmd)
  }catch(e){return 'Cannot '+e.message}
}
function queueText(s){
  const m=printerState(s)
  return 'Filament '+m.spools.join('+')+', reserve '+m.reserve+'. Tray '+(m.tray?'#'+m.tray.id+' '+m.tray.count+' '+m.tray.name:'empty')+
    '. Queue '+(m.queue.map(j=>'#'+j.id+' '+j.name+' by '+j.by+' '+(j.paused?'paused':Math.ceil(j.remaining)+' s')).join(', ')||'empty')+'.'
}
// Two elevations. Occluded cells are deliberately left out, unlike the plan view.
export function elevations(s,q,view){
  const w=q.w,d=q.d,front=[],side=[],legend=new Map()
  let loX=w,loZ=d,hiX=-1,hiZ=-1
  for(const [k,c] of Object.entries(s.grid.cells)){
    const [a,y,b]=k.split(',').map(Number),x=a-q.x,z=b-q.z
    if(x<0||x>=w||z<0||z>=d)continue
    if(!legend.has(c[0]))legend.set(c[0],mapLetter(legend.size))
    const code=legend.get(c[0]),f=front[y]??=[],r=side[y]??=[]
    if(!f[x]||f[x].depth<z)f[x]={depth:z,code,c}
    if(!r[z]||r[z].depth<x)r[z]={depth:x,code,c}
    loX=Math.min(x,loX);loZ=Math.min(z,loZ);hiX=Math.max(x,hiX);hiZ=Math.max(z,hiZ)
  }
  if(!front.length)return ''
  if(view&&typeof document!=='undefined')view.image=diagram(front,side,loX,hiX,loZ,hiZ)
  const rows=[],sx=Math.max(1,Math.ceil((hiX-loX+1)/16)),sz=Math.max(1,Math.ceil((hiZ-loZ+1)/16))
  for(let y=front.length-1;y>=0;y-=Math.ceil(front.length/10)){
    let line=''
    for(let x=loX;x<=hiX;x+=sx)line+=front[y]?.[x]?.code||'.'
    line+='  '
    for(let z=hiZ;z>=loZ;z-=sz)line+=side[y]?.[z]?.code||'.'
    rows.push(line)
  }
  return 'South / east, sampled\n'+rows.join('\n')+'\n'+[...legend].map(([k,l])=>l+' '+blockLabel(k)).join(', ')
}
// This is a small orthographic block diagram. No camera move or second 3D context.
function diagram(front,side,x0,x1,z0,z1){
  const sheet=document.createElement('canvas')
  sheet.width=640;sheet.height=288
  const g=sheet.getContext('2d',{willReadFrequently:true}),unit=Math.min(36,296/Math.max(x1-x0+1,z1-z0+1),224/front.length)
  g.fillStyle='#172633';g.fillRect(0,0,640,288)
  for(const [cells,name,left,last,step,start] of [[front,'South',x0,x1,1,0],[side,'East',z1,z0,-1,320]]){
    const w=Math.abs(last-left)+1,x=start+160-w*unit/2
    g.fillStyle='#dce5e2';g.fillRect(start+6,42,308,236)
    g.fillStyle='#f6ebce';g.font='bold 18px Segoe UI';g.fillText(name+'   /   block elevation',start+13,28)
    g.fillStyle='#758178';g.fillRect(start+6,273,308,5)
    for(let y=0;y<cells.length;y++)for(let i=0;i<w;i++){
      const row=cells[y]?.[left+i*step]
      if(!row)continue
      const [id,dir,on]=row.c,k=kinds[id]
      if(!k)continue
      const a=x+unit*i,b=273-unit*(y+1),d=unit
      g.save();g.translate(a,b)
      g.fillStyle=on&&k.litColor||k.faces?.[dirNames[((step===1?2:1)-(dir||0)+4)%4]]?.color||k.color
      const rect=(u,v,w,h)=>g.fillRect(d*u,d*v,d*w,d*h)
      switch(k.form){
        case 'slab':case 'seat':rect(0,.5,1,.5);break
        case 'path':rect(0,.84,1,.16);break
        case 'pillar':rect(.31,0,.38,1);break
        case 'beam':case 'table top':case 'shelf':rect(0,0,1,k.form==='beam'?.32:.16);break
        case 'arch':rect(0,0,1,.23);rect(0,.23,.16,.77);rect(.84,.23,.16,.77);break
        default:rect(0,0,1,1)
      }
      if(k.clear||k.form==='window'){
        g.fillStyle='#a4c8d1';rect(.07,.07,.86,.86);g.strokeStyle='#e2f5fb'
        g.beginPath();g.moveTo(d*.26,d*.6);g.lineTo(d*.62,d*.2);g.stroke()
      }
      g.strokeStyle='rgba(27,34,37,.30)';g.lineWidth=.7;g.strokeRect(0,0,d,d)
      g.restore()
    }
  }
  return sheet.toDataURL('image/jpeg',.86)
}
export function siteKit(s,n,q,vision=false){
  const list=Object.values(s.grid.types||{}).slice(-12),bag=s.people[n].bag||{}
  const names=list.map(d=>d.name),info=list.map(d=>blockLabel(d.id)+' ×'+(bag[d.id]||0)).join(', ')
  const view={},sides=elevations(s,q,vision?view:null)
  const built=q.planBuild&&s.forms?.filter(f=>f.make===q.planBuild),report=s.printed?.find(p=>p.make===q.planBuild)
  const progress=q.planBuild?'Build '+q.planBuild+' · '+(built?.length||0)+' standing. '+(report?.why||'')+'\n'+inspectPlan(built||[]):''
  return {...view,kit:[progress,info?'Library and my bag '+info:'',queueText(s),sides].filter(Boolean).join('\n'),ownBlocks:names}
}
import {siteEditor,inspectPlan} from './plans.js'
export function prepareTurn(s,n,q,r,jobs,quiet=false){
  if(r.program?.trim().startsWith('{')){
    try{
      const cmd=JSON.parse(r.program)
      if(cmd.op==='editor')siteEditor(s,n,q,cmd.cmd,jobs,quiet)
      else if(cmd.op==='take'){
        const tray=printerState(s).tray
        if(!tray)fail('Tray empty. '+queueText(s))
        jobs.push({text:'collect '+tray.name,ops:[{op:'station',target:'fabricator'},{op:'collect',id:cmd.id??tray.id}],keep:true})
      }else q.log.push('- '+blockCommand(s,n,cmd,q))
    }catch(e){q.log.push('- Cannot run block command. '+e.message)}
    r.program=''
  }
  r.place=r.place.filter(w=>{
    const id=opening(s,w)||resolveBlock(s,w.kind)||/^(place|block|fill)$/i.test(w.kind)&&resolveBlock(s,w.part)
    if(!id){q.log.push('- Unknown block '+w.kind+'. No change. kind is the name of a block, e.g. "stone".');return false}
    if(id!==w.kind)q.log.push('- Used '+blockLabel(id)+' for '+(opening(s,w)?'part '+w.part+'. kind is the name of the block.':w.kind+'.'))
    w.kind=id;return true
  })
  q.log=q.log.slice(-24)
}
export function finishTurn(s,jobs){
  const turn='site'+(s.grid.editId=(s.grid.editId||0)+1)
  for(const j of jobs)for(const a of j.ops||[])if(a.op==='blocks')a.turn=turn
}
