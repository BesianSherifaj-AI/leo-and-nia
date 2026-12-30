import {arenaFootprints} from './arenaSite.js'
import {arenaObject,arenaRadius,arenaClear,land,courtPoint,pond,tarn,surveySpan} from './places.js'
// Mount inside the studio. All edits go to the worker. Only the selection and draft are local.
import {bounds,position,objectWidth} from './locks.js'
import {compilePlan} from './planSketch.js'
import {frameOf} from './forms.js'
import {blockReplayShortcut} from './block-history.js'
import {dateMessage,getLanguage,localize,msg,number,t,translateMarkup} from './lang.js'
import {text} from './ui.js'
const rad=Math.PI/180,round=x=>Math.round(x*1000)/1000
const editable=s=>[arenaObject(s),...s.things||[],...s.forms||[]].filter(Boolean)
export function transformSelection(s,ids,{dx=0,dy=0,dz=0,turn=0,size=1,align,copy=false}={}){
  const list=editable(s).filter(t=>ids.includes(t.id))
  const centre=k=>list.reduce((v,t)=>v+(position(s,t)[k]||0),0)/list.length
  const X=centre('x'),Z=centre('z'),a=turn*rad,base=Math.min(...list.map(t=>bounds(s,t).lo[1]))
  return list.map(t=>{
    const p=position(s,t),x=p.x-X,z=p.z-Z
    const at={x:X+size*(x*Math.cos(a)-z*Math.sin(a))+dx,z:Z+size*(x*Math.sin(a)+z*Math.cos(a))+dz,y:size===1?(p.y||0)+dy:base+((p.y||0)-base)*size+dy}
    if(align)at[align]=centre(align)
    if(turn)at.yaw=(t.shape?(t.turn||0)*rad:t.yaw||0)+a
    if(size!==1)at.size=size
    return {id:t.id,what:copy?'copy':'move',at}
  })
}
export function strokeLine(view,a,b,{height=2.5,thickness=.16,depth=0,material='oak'}={}){
  const n=(...v)=>v.map(round).join(' ')
  if(view==='top')return 'wall '+n(a[0],a[1],b[0],b[1],height,thickness)+' '+material
  const w=Math.abs(a[0]-b[0]),h=Math.abs(a[1]-b[1]),mid=(a[0]+b[0])/2
  if(w<.04||h<.04)return ''
  return 'level '+round(Math.min(a[1],b[1]))+';box '+(view==='front'?n(mid,depth,w,thickness,h):n(depth,mid,thickness,w,h))+' '+material+';level 0'
}
const markup=`
<style>
:host{display:block;min-width:0;font:14px/1.4 system-ui;color:#e8f0f1;color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}section{background:#142123;border:1px solid #3c5153;border-radius:12px;padding:14px;display:grid;gap:10px}
header,.bar,label,summary{display:flex;align-items:center;gap:6px;flex-wrap:wrap}header{justify-content:space-between}header strong{font-size:17px;letter-spacing:-.35px}
button,select,input,textarea{font:inherit;color:inherit;border:1px solid #496064;border-radius:6px;background:#233638;padding:6px 9px;min-width:0;max-width:100%}
button,select,summary{cursor:pointer}button:hover,button:focus,button[aria-pressed=true]{background:#32585a;border-color:#7ad4c3}
button.main{color:#0c2727;background:#91e3c8;border-color:#91e3c8;font-weight:650}button.warn{color:#ffbea6}button:disabled{opacity:.47;cursor:default}
input[type=number]{width:69px}input[type=text]{width:128px}label,small,p{color:#b3cacc}p{margin:0}summary{padding:5px 0;font-weight:600;color:#e2eeee}summary:before{content:'▸';color:#87d6ba}:host-context([data-gui="2"]) :is(summary,label){min-height:32px}details[open]>summary:before{content:'▾'}
details{border-top:1px solid #34474a;padding-top:4px}details .bar{margin-top:10px}strong{letter-spacing:.02em;font-weight:600}.bar strong{color:#99c3bf;font-size:13px;min-width:84px}
canvas{display:block;width:100%;height:clamp(265px,38vh,530px);background:#101b1e;border-radius:6px;touch-action:none;cursor:crosshair;outline-offset:2px}
textarea{width:100%;font:13px/1.55 ui-monospace,monospace;min-height:100px;resize:vertical;background:#0d191b;tab-size:2}
output{font-variant-numeric:tabular-nums;color:#9bedd9;overflow-wrap:anywhere;white-space:pre-wrap}
#history-result{max-width:100%;min-width:0}
#count{font-size:12px;color:#9ebfc0}#readout{min-height:18px}#library,#bin,#resident{max-width:220px}
</style>
<section>
<header><strong data-i18n="text">World editor</strong><span id="count"></span></header>
<div class="bar"><button data-view="top" data-i18n="text">Top</button><button data-view="front" data-i18n="text">Front</button><button data-view="side" data-i18n="text">Side</button>
<select id="tool" aria-label="Tool" data-i18n="aria-label"><option value="select" data-i18n="text">Select & move</option><option value="wall" data-i18n="text">Draw wall</option><option value="measure" data-i18n="text">Measure</option><option value="hill" data-i18n="text">Hill brush</option><option value="pond" data-i18n="text">Pond brush</option><option value="area" data-i18n="text">Lock area</option></select>
<label><span data-i18n="text">Snap</span> <select id="snap"><option value=".5">50 cm</option><option value=".1">10 cm</option><option value=".01">1 cm</option><option value="0" data-i18n="text">Free</option></select></label>
<button id="fit" data-i18n="text">Fit</button><label><input id="isolate" type="checkbox"><span data-i18n="text">Plan only</span></label><button id="all" data-i18n="text">World</button></div>
<canvas id="view" tabindex="0" aria-label="Measured world projection. Drag objects to move, Shift to select several, right drag to pan." data-i18n="aria-label"></canvas>
<output id="readout"></output>
<p id="hint" data-i18n="text">Select one object for position and width. Shift adds objects. Right drag pans. Scroll to zoom.</p>
<div class="bar"><button id="arena" title="Place at the World X and Z below, or select the existing arena" data-i18n="text title">Arena</button><button id="undo" data-i18n="text">Undo</button><button id="redo" data-i18n="text">Redo</button><output id="history-result" role="status"></output><button id="copy" data-i18n="text">Copy</button><button id="group" data-i18n="text">Group</button><button id="ungroup" data-i18n="text">Ungroup</button><button id="remove" class="warn" data-i18n="text">Move to bin</button></div>
<div class="bar"><strong data-i18n="text">Selection</strong><label><span data-i18n="text">Turn °</span> <input id="angle" type="number" value="15" step="5"></label><button id="turn" data-i18n="text">Turn</button><label><span data-i18n="text">Scale ×</span> <input id="factor" type="number" min=".05" step=".1" value="1.2"></label><button id="scale" data-i18n="text">Scale</button><button id="ax" data-i18n="text">Align X</button><button id="az" data-i18n="text">Align Z</button><output id="resultSize"></output></div>
<div class="bar" id="exact" hidden><strong data-i18n="text">Position (m)</strong><label>X <input type="number" id="px" step=".01"></label><label>Y <input type="number" id="py" step=".01"></label><label>Z <input type="number" id="pz" step=".01"></label><label><span data-i18n="text">Width</span> <input type="number" id="pw" min=".04" step=".01"></label><button id="apply" data-i18n="text">Set position & size</button></div>
<details open><summary data-i18n="text">Plans & construction</summary>
<div class="bar"><input type="text" aria-label="Plan name" id="name" value="Drawing 1" data-i18n="aria-label"><select id="library" aria-label="Saved plans" data-i18n="aria-label"></select><button id="load" data-i18n="text">Open</button><button id="save" data-i18n="text">Save</button><button id="share" data-i18n="text">Share</button></div>
<div class="bar"><strong data-i18n="text">World (m)</strong><label>X <input id="x" type="number" value="-19"></label><label>Z <input id="z" type="number" value="4"></label><label><span data-i18n="text">Turn °</span> <input id="yaw" type="number" value="0"></label><label><span data-i18n="text">Scale ×</span> <input id="size" type="number" value="1" step=".1"></label></div>
<div class="bar"><label><span data-i18n="text">Height</span> <input id="height" type="number" value="2.5" step=".1"></label><label><span data-i18n="text">Brush radius</span> <input id="radius" type="number" value="1" step=".1"></label><label><span data-i18n="text">Finish</span> <input id="finish" type="text" value="oak"></label></div>
<div class="bar"><strong data-i18n="text">Local (m)</strong><select id="part" aria-label="Add part" data-i18n="aria-label"></select><div class="bar" id="args"></div><button id="append" data-i18n="text">Add part</button><button id="back" data-i18n="text">Remove last</button></div>
<details id="script"><summary data-i18n="text">Edit plan text</summary><div class="bar"><textarea id="source" aria-label="Metric plan" data-i18n="aria-label"></textarea></div></details>
<div class="bar"><button id="preview" class="main" data-i18n="text">Preview in meadow</button><button id="hide" data-i18n="text">Hide</button><button id="check" data-i18n="text">Check</button><button id="build" data-i18n="text">Send to printer</button></div>
<output id="report"></output>
</details>
<details><summary data-i18n="text">Locks & building rights</summary>
<div class="bar"><button id="lock" data-i18n="text">Lock selected</button><button id="unlock" data-i18n="text">Unlock selected</button><input id="area" type="text" value="Reserve" aria-label="Area name" data-i18n="aria-label"><button id="release" data-i18n="text">Unlock area</button></div>
<div class="bar"><select id="resident" aria-label="Resident" data-i18n="aria-label"></select><button id="allow" data-i18n="text">Allow edits</button><button id="deny" data-i18n="text">Pause edits</button></div><p id="protected"></p>
</details>
<details><summary data-i18n="text">Bin · 7 days</summary><div class="bar"><select id="bin" aria-label="Deleted object" data-i18n="aria-label"></select><button id="restore" data-i18n="text">Restore</button></div></details>
</section>`
// Convex projected outline from the actual oriented corners. Different views use the same metre scale.
function outline(t,s,axes){
  if(t.id==='arena'&&axes[1]===2)return Array.from({length:64},(_,i)=>[t.x+arenaRadius*Math.sin(i*Math.PI/32),t.z+arenaRadius*Math.cos(i*Math.PI/32)])
  if(!t.shape){
    const b=bounds(s,t)
    return [[0,0],[0,1],[1,1],[1,0]].map(pair=>pair.map((v,j)=>(v?b.hi:b.lo)[axes[j]]))
  }
  const {R}=frameOf(t),points=[],shape=t.shape
  if(['ball','dome','tube','cone'].includes(shape)&&!t.tilt&&!t.roll&&(axes[1]===2||shape==='dome'||shape==='ball')){
    const dome=shape==='dome'&&axes[1]===1
    for(let i=0;i<=32;i++){
      const theta=Math.PI*i*(dome?1:2)/32,u=Math.cos(theta),v=Math.sin(theta)
      if(axes[1]===2)points.push([t.x+(R[0]*t.w*u+R[2]*t.d*v)/2,t.z+(R[6]*t.w*u+R[8]*t.d*v)/2])
      else{
        const j=axes[0]*3,r=Math.hypot(R[j]*t.w,R[j+2]*t.d)/2
        points.push([(axes[0]?t.z:t.x)+u*r,t.y+(dome?v-.5:v/2)*t.h])
      }
    }
    return points
  }
  for(const sign of [-1,1])for(const side of [-1,1])for(const up of [-1,1]){
    const apex=up>0&&['roof','pyramid','cone'].includes(shape)
    const v=[apex?0:sign*t.w/2,up*t.h/2,apex&&shape!=='roof'?0:side*t.d/2]
    points.push(axes.map(i=>[t.x,t.y,t.z][i]+v.reduce((a,b,j)=>a+b*R[i*3+j],0)))
  }
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const half=pts=>{
    const out=[]
    for(const p of pts){
      while(out.length>1){
        const a=out.at(-2),b=out.at(-1)
        if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break
        out.pop()
      }
      out.push(p)
    }
    out.pop();return out
  }
  return half(points).concat(half(points.reverse()))
}
const mapRadius=surveySpan/2
// Draw the worker's clearance shapes once per revision. The worker still checks access on every edit.
function arenaMap(s){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=768
  const g=canvas.getContext('2d'),shapes=arenaFootprints({...s,grid:s.grid||{cells:s.blocks,makes:s.makes}})
  const origin=canvas.width/2,scale=origin/mapRadius
  g.setTransform(scale,0,0,scale,origin,origin)
  g.lineCap='round'
  const disk=(r,color)=>{g.fillStyle=color;g.beginPath();g.arc(0,0,r,0,2*Math.PI);g.fill()}
  disk(land.edge,'#25393b')
  disk(land.edge-arenaClear,'#287563')
  disk(land.shell+arenaClear,'#25393b')
  function draw(q,pad){
    const r=q.r+pad
    if(q.len){
      g.lineWidth=2*r;g.beginPath();g.moveTo(q.x,q.z);g.lineTo(q.x+q.dx,q.z+q.dz);g.stroke()
    }else{
      g.beginPath();g.roundRect(q.x-q.w-r,q.z-q.d-r,2*(q.w+r),2*(q.d+r),r);g.fill()
    }
  }
  g.fillStyle=g.strokeStyle='#25393b'
  for(const q of shapes)draw(q,arenaClear)
  g.fillStyle=g.strokeStyle='#9d8262'
  for(const q of shapes)draw(q,.08)
  return canvas
}
export function mountEditor(root,{read,send}){
  const host=document.createElement('div');root.append(host)
  const ui=host.attachShadow({mode:'open'});ui.innerHTML=markup
  const el=id=>ui.getElementById(id),num=id=>Number(el(id).value),canvas=el('view'),g=canvas.getContext('2d')
  const show=(id,value)=>text(el(id),value)
  translateMarkup(ui)
  localize(el('source'),msg('Draw walls above, or type one line per operation.\n{example}',{example:'wall -2 0 2 0 2.5 .16 oak\nwindow 0 0 1.4 1 .9'}),'placeholder')
  let view='top',axes=[0,2],centre=[-19,4],zoom=27,W,H,drag=null,chosen=new Set(),paths=[],handles=[],draft=[],data={},stamp='',meter=''
  const viewNames={top:msg('top'),front:msg('front'),side:msg('side')}
  let language=getLanguage()
  const coord=(p,i)=>i===1&&view!=='top'?-p:p
  const editor=crypto.randomUUID(),fields=['name','source','x','z','size','yaw']
  let lastDraft=Object.fromEntries(fields.map(id=>[id,el(id).value])),request=0,pending='',timer=0,lastResult,typing=null,edit=0
  const remember=(label,field)=>{
    const next=Object.fromEntries(fields.map(id=>[id,el(id).value]))
    if(JSON.stringify(next)===JSON.stringify(lastDraft))return true
    if(!field||typing!==field){typing=field;edit++}
    const sent=send({op:'draft',editor,before:lastDraft,after:next,label,field,edit})!==false
    if(!sent)typing=null
    lastDraft=next;return sent
  }
  let map
  const screen=p=>p.map((v,i)=>(i?H:W)/2+coord(v-centre[i],i)*zoom)
  const worldZoom=()=>Math.min(W,H)/surveySpan
  const snap=v=>num('snap')?round(Math.round(v/num('snap'))*num('snap')):round(v)
  const local=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
  const world=(p,grid=true)=>p.map((v,i)=>{const a=centre[i]+coord(v-(i?H:W)/2,i)/zoom;return grid?snap(a):a})
  const point=t=>axes.map(i=>position(data,t)[['x','y','z'][i]]||0)
  const items=()=>editable(data)
  const selected=()=>items().filter(t=>chosen.has(t.id))
  function line(a,b,color,width=1){
    g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke()
  }
  function paint(){
    if(!W)return
    language=getLanguage()
    g.clearRect(0,0,W,H);paths=[];handles=[];g.font='11px system-ui'
    const siteMode=chosen.has('arena')||data.arenaSite===null
    if(siteMode&&view==='top'&&!el('isolate').checked){
      map??=arenaMap(data)
      g.drawImage(map,...screen([-mapRadius,-mapRadius]),surveySpan*zoom,surveySpan*zoom)
    }
    const step=zoom>42?1:zoom>13?2:zoom>6?5:zoom>3?10:25
    const minor=num('snap')
    for(let i=0;i<2;i++){
      const span=(i?H:W)/zoom/2
      if(minor&&minor<step&&minor*zoom>5)for(let k=Math.ceil((centre[i]-span)/minor);k*minor<centre[i]+span;k++){
        const n=screen([k*minor,k*minor])[i];line(i?[0,n]:[n,0],i?[W,n]:[n,H],'#1b2c2f')
      }
      for(let v=Math.ceil((centre[i]-span)/step)*step;v<centre[i]+span;v+=step){
        const n=screen([v,v])[i]
        line(i?[0,n]:[n,0],i?[W,n]:[n,H],v?'#24383c':'#557071')
        g.fillStyle='#779799';g.fillText(number(v),i?5:n+3,i?n-4:14)
      }
    }
    if(view==='top'){
      for(const a of data.locks?.areas||[]){
        const [x,z]=screen([a.lo[0],a.lo[2]])
        g.fillStyle='#df866425';g.fillRect(x,z,(a.hi[0]-a.lo[0])*zoom,(a.hi[2]-a.lo[2])*zoom)
        g.fillStyle='#ffae8b';g.fillText(a.name,x+5,z+17)
      }
      g.beginPath();g.arc(...screen([0,0]),land.edge*zoom,0,2*Math.PI);g.strokeStyle='#779799';g.stroke()
      for(const [x,z,r,name] of [[0,0,land.shell,'Egg'],[pond.x,pond.z,pond.r,msg('Pond')],[tarn.x,tarn.z,tarn.r,msg('Tarn')]]){
        const p=screen([x,z]);g.beginPath();g.arc(...p,r*zoom,0,2*Math.PI);g.fillStyle='#38596380';g.fill();g.fillStyle='#a5c5ca';g.fillText(String(name),...p)
      }
    }
    const list=el('isolate').checked?[]:items()
    for(const t of [...list,...draft]){
      const plan=!t.id,pts=outline(t,data,axes).map(screen),p=new Path2D()
      if(!pts.length)continue
      p.moveTo(...pts[0]);for(const v of pts.slice(1))p.lineTo(...v);p.closePath()
      const active=chosen.has(t.id),locked=!!data.locks?.items?.[t.id]
      g.fillStyle=active?'#ffd69e55':t.mat==='glass'?'#7eb9ff69':plan?'#37debf12':locked?'#cd7f6690':'#709ba462'
      g.fill(p);g.strokeStyle=active?'#ffcf81':t.mat==='glass'?'#a2ccff':t.role==='door'?'#f8d79b':plan?'#73dfce':locked?'#eb9378':'#92b5be';g.lineWidth=active?2:1;g.stroke(p)
      if(t.id==='arena'&&view==='top'){
        const c=screen([t.x,t.z])
        g.save();g.setLineDash([4,4]);g.beginPath();g.arc(...c,arenaClear*zoom,0,2*Math.PI);g.stroke()
        const gate=courtPoint(t,0,arenaRadius)
        g.fillStyle='#fff1b5';g.beginPath();g.arc(...screen([gate.x,gate.z]),4,0,2*Math.PI);g.fill()
        g.fillText(String(msg('Arena')),c[0]+6,c[1]-6);g.restore()
      }
      if(!plan)paths.push([p,t])
    }
    if(draft.length){
      const ext=draft.map(frameOf)
      const lo=axes.map(i=>Math.min(...ext.map(b=>b.lo[i]))),hi=axes.map(i=>Math.max(...ext.map(b=>b.hi[i])))
      const [left,v]=screen(lo),[right,u]=screen(hi),bottom=Math.max(u,v)+12,top=Math.min(u,v),side=right+14
      if(left>8&&side<W-5&&top>5&&bottom<H-7){
        g.fillStyle='#b1d2cf';g.font='12px system-ui';g.textAlign='center'
        const tick=(x,y)=>line([x-3,y-3],[x+3,y+3],'#83a6aa')
        line([left,bottom],[right,bottom],'#83a6aa');tick(left,bottom);tick(right,bottom)
        g.fillText(t('{width} m overall',{width:round(hi[0]-lo[0])}),(left+right)/2,bottom+14)
        line([side,top],[side,bottom-12],'#83a6aa');tick(side,top);tick(side,bottom-12)
        g.save();g.translate(side+13,(top+bottom-12)/2);g.rotate(-Math.PI/2);g.fillText(t('{length} m',{length:round(hi[1]-lo[1])}),0,0);g.restore();g.textAlign='start'
      }
    }
    if(view==='front'&&draft.length){
      g.font='12px system-ui';g.textAlign='center'
      for(const t of draft){
        const door=t.role==='door'&&t.h<=.055&&t.w>.35,glass=t.mat==='glass',roof=t.role==='gable'&&t.shape==='roof'
        if(!door&&!glass&&!roof)continue
        const lintel=door&&draft.find(f=>f.line===t.line&&f.role==='door'&&f.y>t.y&&f.w>t.w)
        const width=round(t.w),height=round(t.h)
        const label=door?String(lintel?msg('{width} × {height} m clear',{width,height:round(lintel.y-lintel.h/2-t.y-t.h/2)}):msg('{width} m clear',{width})):glass?String(msg('{width} × {height} m · sill Y {sill} m',{width,height,sill:round(t.y-t.h/2)})):String(msg('{angle}° pitch',{angle:round(Math.atan2(2*t.h,t.w)/rad)}))
        const [x,y]=screen([t.x,t.y+(door?.26:0)]),w=g.measureText(label).width+10
        if(w>t.w*zoom+20)continue
        g.fillStyle='#0a1b20d9';g.fillRect(x-w/2,y-12,w,20);g.fillStyle=door?'#ffe1a3':'#e3f3ff';g.fillText(label,x,y+2)
      }
      g.textAlign='start'
    }
    const picks=el('isolate').checked?[]:selected()
    const boxes=picks.map(t=>bounds(data,t))
    for(const id of ['scale','factor','copy','group','ungroup','remove','py','pw'])el(id).disabled=chosen.has('arena')
    const scaled=picks.length&&[0,1,2].map(i=>number(round(num('factor')*(Math.max(...boxes.map(b=>b.hi[i]))-Math.min(...boxes.map(b=>b.lo[i])))))).join(' × ')
    show('resultSize',siteMode?msg('Green fits the footprint. The editor checks the walk from the door.'):scaled?msg('After scale {size} m',{size:scaled}):'')
    el('exact').hidden=picks.length!==1
    if(picks.length===1&&!el('exact').contains(ui.activeElement)){
      const one=picks[0],p=position(data,one)
      for(const k of ['x','y','z'])el('p'+k).value=round(p[k]||0)
      el('pw').value=round(objectWidth(one))
    }
    if(picks.length){
      const p=[0,1].map(i=>picks.reduce((u,t)=>u+point(t)[i],0)/picks.length),xy=screen(p)
      for(let i=0;i<2;i++){
        const v=xy.slice();v[i]+=coord(39,i)
        line(xy,v,i?'#75cfff':'#ffad78',2);g.fillStyle=g.strokeStyle;g.fillRect(v[0]-5,v[1]-5,10,10);handles.push(v)
      }
    }
    if(drag&&drag.b&&!drag.pan){
      const [a,b]=[drag.a,drag.b].map(screen)
      line(a,b,'#ffe2a9',2)
      if(['area','select'].includes(drag.tool)&&!drag.move){g.strokeStyle='#ffdca7';g.strokeRect(...a,b[0]-a[0],b[1]-a[1])}
    }
    show('count',el('isolate').checked?msg('Plan only · {count} pieces',{count:draft.length}):msg('{selected} selected · {count} objects',{selected:chosen.size,count:list.length}))
    const grid=msg('{view}  ·  {step} m grid  ·  {axes}',{view:viewNames[view],step,axes:axes.map(i=>'XYZ'[i]).join(' / ')})
    show('readout',meter||(picks.length?msg('{id}  ·  {grid}',{id:picks[0].id,grid}):grid))
  }
  function fit(){
    const list=el('isolate').checked?draft:selected().length?selected():draft.length?draft:items()
    if(!list.length){centre=view==='top'?[num('x'),num('z')]:[num(view==='front'?'x':'z'),1.5];zoom=30;paint();return}
    const pts=list.flatMap(t=>outline(t,data,axes)),span=[]
    centre=[0,1].map(i=>{const a=pts.map(p=>p[i]),l=Math.min(...a),h=Math.max(...a);span.push(h-l);return (l+h)/2})
    zoom=Math.min(145,(W-64)/Math.max(1,span[0]),(H-64)/Math.max(1,span[1]));paint()
  }
  const options=(id,rows)=>{
    const v=el(id).value;el(id).replaceChildren(...rows.map(([v,label])=>textOption(label,v)))
    if(rows.some(r=>r[0]===v))el(id).value=v
  }
  function textOption(label,value){
    const option=new Option('',value)
    text(option,label)
    return option
  }
  function update(force=false){
    const s=read()||{},tag=[s.formRev,s.thingRev,s.editorRev,s.forms?.length,s.things?.length,s.bin?.length,s.castRev,s.arenaSite?.x,s.arenaSite?.z,s.news?.n,s.roadRev,s.world?.length,s.makes?.length].join('/')
    const moved=chosen.has('arena')&&(data.arenaSite?.x!==s.arenaSite?.x||data.arenaSite?.z!==s.arenaSite?.z)
    data=s
    const result=s.editorResult
    if(result&&result!==lastResult){
      lastResult=result
      if(result.editor===editor&&pending&&result.request===pending&&result.draft){
        for(const id of fields)if(result.draft[id]!==undefined)el(id).value=result.draft[id]
        lastDraft=Object.fromEntries(fields.map(id=>[id,el(id).value]));redraw()
      }
      if(result.editor===editor&&result.request===pending&&pending){clearTimeout(timer);pending='';ui.querySelector('section').inert=false}
      if(result.request?.startsWith(editor+':')||result.editor===editor)show('history-result',result.hint?msg('{note}. {hint}',{note:result.text,hint:result.hint}):result.text)
    }
    show('arena',s.arenaSite?msg('Select arena'):msg('Place arena at World X, Z'))
    if(!force&&stamp===tag){if(language!==getLanguage())paint();return}
    map=null;stamp=tag;chosen=new Set(selected().map(t=>t.id))
    options('library',(s.plans||[]).map((p,i)=>[String(i),msg('{name} · {author}',{name:p.name,author:p.by})]))
    options('resident',Object.keys(s.people||{}).filter(n=>n!=='You').map(n=>[n,n]))
    options('bin',(s.bin||[]).filter(e=>e.until>Date.now()).map(e=>[e.id,msg('{id} · {author} · {date}',{id:e.id,author:e.by,date:dateMessage(e.until,{year:'numeric',month:'numeric',day:'numeric'})})]))
    show('protected',msg('Areas {areas} · Paused {paused}',{areas:s.locks?.areas?.map(a=>a.name).join(', ')||msg('none'),paused:s.locks?.denied?.join(', ')||msg('none')}))
    if(moved&&s.arenaSite)centre=[s.arenaSite.x,s.arenaSite.z]
    paint()
  }
  const sendEdit=cmd=>{
    if(pending)return
    typing=null
    const replay=cmd.op==='undo'||cmd.op==='redo',id=editor+':'+(++request)
    if(replay){pending=id;ui.querySelector('section').inert=true}
    const sent=send({...cmd,editor,request:id})
    if(sent===false){pending='';ui.querySelector('section').inert=false;show('history-result',msg('Not connected right now.'));return}
    if(replay)timer=setTimeout(()=>{if(pending===id){pending='';ui.querySelector('section').inert=false;show('history-result','No reply from the world. Check the connection before trying again.')}},15000)
    update(true)
  }
  const transform=args=>{if(chosen.size)sendEdit({op:'edit',ops:transformSelection(data,[...chosen],args)})}
  const draftSpec=()=>({name:el('name').value,source:el('source').value,x:num('x'),z:num('z'),turn:num('yaw'),scale:num('size')})
  function redraw(){
    try{
      const p=compilePlan(draftSpec().source,draftSpec());draft=p.forms
      show('report',msg('{size} m (W × H × D)  ·  {count} pieces. {warnings}',{size:p.bounds.size.map(number).join(' × '),count:draft.length,warnings:p.warnings.join(' ')}))
    }catch(e){draft=[];show('report',el('source').value?e.message:'')}
    paint()
  }
  const changeDraft=(label,field)=>{const sent=remember(label,field);redraw();if(!sent)show('history-result',msg('Not connected right now. Draft change was not added to undo history.'))}
  for(const id of fields){
    el(id).oninput=()=>changeDraft(id==='source'?'text':'change',id)
    el(id).onblur=()=>{typing=null}
  }
  const parts={
    room:'X Z Width Depth Height',foundation:'X Z Width Depth Height',floor:'X Z Width Depth Height',
    level:'Bottom',window:'X Z Width Height Sill Angle',door:'X Z Width Height Sill Angle',
    gable:'X Z Width Depth Rise',stairs:'X Z Width Run Rise Angle',column:'X Z Width Depth Height',
    arch:'X Z Width Depth Height',tower:'X Z Width Depth Height',furniture:'X Z',tree:'X Z Height',
    fence:'X1 Z1 X2 Z2 Height',path:'X1 Z1 X2 Z2 Width',street:'X1 Z1 X2 Z2 Width',
    bridge:'X1 Z1 X2 Z2 Width',hedge:'X1 Z1 X2 Z2 Height',lights:'X1 Z1 X2 Z2 Count Height',
    repeat:'Count ΔX ΔZ',circle:'Count X Z',mirror:'X',cut:'X Z Width Depth Height'
  }
  const partNames={
    room:msg('Room'),foundation:msg('Foundation'),floor:msg('Floor'),level:msg('Level'),window:msg('Window'),door:msg('Door'),
    gable:msg('Gable'),stairs:msg('Stairs'),column:msg('Column'),arch:msg('Arch'),tower:msg('Tower'),furniture:msg('Furniture'),tree:msg('Tree'),
    fence:msg('Fence'),path:msg('Path'),street:msg('Street'),bridge:msg('Bridge'),hedge:msg('Hedge'),lights:msg('Lights'),
    repeat:msg('Repeat'),circle:msg('Circle'),mirror:msg('Mirror'),cut:msg('Cut')
  }
  const argumentNames={Width:msg('Width'),Height:msg('Height'),Depth:msg('Depth'),Bottom:msg('Bottom'),Sill:msg('Sill'),
    Angle:msg('Angle'),Rise:msg('Rise'),Run:msg('Run'),Count:msg('Count')}
  options('part',Object.keys(parts).map(k=>[k,partNames[k]]))
  el('part').onchange=()=>{
    const k=el('part').value
    const defaults={Width:k==='window'?1.4:k==='door'?1:4,Height:k==='window'?1.2:k==='door'?2.1:['floor','foundation'].includes(k)?.12:num('height'),Depth:3,Sill:k==='window'?.85:0,Count:3,X1:-2,X2:2,'ΔX':2,Run:3,Rise:1}
    el('args').replaceChildren(...parts[k].split(' ').map(key=>{
      const label=document.createElement('label'),input=document.createElement('input')
      input.type='number';input.step='.1';input.value=defaults[key]??0
      label.append(argumentNames[key]?localize(document.createTextNode(''),argumentNames[key]):key,input);return label
    }))
  }
  el('part').onchange()
  el('isolate').onchange=()=>{chosen.clear();fit()}
  el('factor').oninput=paint;el('snap').onchange=paint
  const actions={
    arena:()=>{
      if(!data.arenaSite)return sendEdit({op:'move',id:'arena',at:{x:num('x'),z:num('z')}})
      el('isolate').checked=false;chosen=new Set(['arena']);fit()
    },
    apply:()=>{
      const one=selected()[0];if(!one)return
      const width=objectWidth(one)
      sendEdit({op:'move',id:one.id,at:{x:num('px'),y:num('py'),z:num('pz'),size:num('pw')/width}})
    },
    append:()=>{
      const k=el('part').value,values=[...el('args').querySelectorAll('input')].map(t=>Number(t.value))
      const finish=['cut','level','repeat','mirror','circle','lights','door','window'].includes(k)?'':el('finish').value
      el('source').value=[el('source').value,[k,...values,finish].join(' ').trim()].filter(Boolean).join('\n')
      changeDraft('part')
    },
    back:()=>{el('source').value=el('source').value.trim().split(/[;\n]/).slice(0,-1).join('\n');changeDraft('removal')},
    undo:()=>sendEdit({op:'undo'}),redo:()=>sendEdit({op:'redo'}),copy:()=>transform({copy:true,dx:1}),
    turn:()=>transform({turn:num('angle')}),scale:()=>transform({size:num('factor')}),ax:()=>transform({align:view==='side'?'z':'x'}),az:()=>transform({align:view==='top'?'z':'y'}),
    fit,all:()=>{centre=[0,0];zoom=worldZoom();paint()},
    allow:()=>rights(true),deny:()=>rights(false),release:()=>sendEdit({op:'area',name:el('area').value}),
    restore:()=>sendEdit({op:'restore',id:el('bin').value}),
    load:()=>{
      const q=data.plans?.[num('library')];if(!q)return
      for(const [field,k] of Object.entries({name:'name',source:'source',x:'x',z:'z',size:'scale',yaw:'turn'}))el(field).value=q[k]
      changeDraft('plan');chosen.clear();fit()
    }
  }
  const rights=allow=>sendEdit({op:'rights',resident:el('resident').value,allow})
  for(const op of ['check','preview','build','save','share','hide'])actions[op]=()=>sendEdit({op,...draftSpec()})
  for(const op of ['lock','unlock'])actions[op]=()=>{for(const id of chosen)sendEdit({op:'lock',id,on:op==='lock'})}
  for(const op of ['remove','group','ungroup'])actions[op]=()=>{
    const group=op==='group'?'g'+Date.now():''
    if(chosen.size)sendEdit({op:'edit',ops:[...chosen].map(id=>({what:op==='remove'?'remove':'group',id,group}))})
  }
  for(const [id,fn] of Object.entries(actions))el(id).onclick=fn
  function changeView(next){
    view=next;axes=view==='top'?[0,2]:view==='front'?[0,1]:[2,1];meter=''
    show('ax',msg('Align {axis}',{axis:view==='side'?'Z':'X'}))
    show('az',msg('Align {axis}',{axis:view==='top'?'Z':'Y'}))
    for(const b of ui.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view))
    fit()
  }
  for(const b of ui.querySelectorAll('[data-view]'))b.onclick=()=>changeView(b.dataset.view)
  const hints={wall:msg('Top draws a wall. Front and side draw a rectangle at the plan origin.'),
    area:msg('Name the area below, then drag two corners.'),hill:msg('Drag to lay a line of hills. Height and radius are set below.'),
    pond:msg('Drag for shallow water. Use radius below.'),measure:msg('Drag between two points to measure the projected distance.')}
  el('tool').onchange=()=>{
    const tool=el('tool').value
    if(['hill','pond','area'].includes(tool))changeView('top')
    show('hint',hints[tool]||msg('Drag a selection or handle. Shift adds objects. Right drag pans.'))
  }
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onwheel=e=>{e.preventDefault();const p=local(e),a=world(p,false);zoom=Math.max(worldZoom(),Math.min(220,zoom*Math.exp(-e.deltaY*.001)));const b=world(p,false);centre=centre.map((v,i)=>v+a[i]-b[i]);paint()}
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId)
    const p=local(e),a=world(p),tool=el('tool').value
    meter='';drag={a,b:a,p,tool,pan:e.button!==0,centre,points:[a]}
    if(tool==='select'&&!drag.pan){
      const handle=handles.findIndex(v=>Math.hypot(v[0]-p[0],v[1]-p[1])<10)
      if(handle>=0){drag.move=true;drag.axis=handle;return}
      const hit=paths.findLast(([path])=>g.isPointInPath(path,p[0]*ratio,p[1]*ratio))?.[1]
      if(!e.shiftKey&&!chosen.has(hit?.id))chosen.clear()
      if(hit){
        const remove=e.shiftKey&&chosen.has(hit.id)
        for(const t of items())if(t.id===hit.id||hit.group&&hit.group===t.group)remove?chosen.delete(t.id):chosen.add(t.id)
        drag.move=!remove
      }
      paint()
    }
  }
  canvas.onpointermove=e=>{
    if(!drag)return
    const p=local(e),d=drag
    if(d.pan){centre=d.centre.map((v,i)=>v-coord(p[i]-d.p[i],i)/zoom);paint();return}
    d.b=world(p);if(d.axis!=null)d.b[1-d.axis]=d.a[1-d.axis]
    if(['hill','pond'].includes(d.tool)&&d.points.length<120&&Math.hypot(...d.b.map((v,i)=>v-d.points.at(-1)[i]))>num('radius')*.65)d.points.push(d.b)
    const delta=d.b.map((v,i)=>round(v-d.a[i]))
    meter=msg('{axes}  ·  {distance} m',{axes:axes.map((axis,i)=>msg('{axis} {value}',{axis:'XYZ'[axis],value:delta[i]})).join('  ·  '),distance:round(Math.hypot(...delta))})
    paint()
  }
  canvas.onpointercancel=()=>{drag=null;paint()}
  canvas.onpointerup=()=>{
    const d=drag;drag=null
    if(!d||d.pan)return
    const {a,b,tool}=d,delta=b.map((v,i)=>v-a[i])
    if(tool==='select'){
      if(d.move&&delta.some(Boolean))transform(Object.fromEntries(axes.map((k,i)=>[['dx','dy','dz'][k],delta[i]])))
      else if(!d.move&&!el('isolate').checked&&delta.some(Boolean))for(const t of items())if(point(t).every((v,i)=>(v-a[i])*(v-b[i])<=0))chosen.add(t.id)
    }else if(tool==='area')sendEdit({op:'area',name:el('area').value,a:{x:a[0],z:a[1]},b:{x:b[0],z:b[1]}})
    else if(tool==='hill'||tool==='pond')sendEdit({op:'brush',tool,points:d.points.map(([x,z])=>({x,z})),height:num('height'),radius:num('radius')})
    else if(tool==='wall'&&delta.some(Boolean)){
      if(num('yaw')||num('size')!==1){show('report',msg('Draw at turn {turn} and scale {scale}, then transform the plan.',{turn:0,scale:1}));return}
      const relative=p=>axes.map((k,i)=>p[i]-[num('x'),0,num('z')][k])
      const row=strokeLine(view,relative(a),relative(b),{height:num('height'),material:el('finish').value})
      if(row){el('source').value=[el('source').value,row].filter(Boolean).join('\n');changeDraft('wall')}
    }
    paint()
  }
  host.addEventListener('keydown',e=>{const op=blockReplayShortcut(e);if(op){e.preventDefault();e.stopPropagation();sendEdit({op})}})
  const ratio=Math.min(2,window.devicePixelRatio||1)
  function resize(){
    W=canvas.clientWidth;H=canvas.clientHeight
    canvas.width=W*ratio;canvas.height=H*ratio;g.setTransform(ratio,0,0,ratio,0,0);paint()
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas)
  resize();update(true);changeView('top')
  return {update,replay:op=>sendEdit({op}),world:actions.all,select(ids){
    el('isolate').checked=false;chosen=new Set(ids);update(true);fit()
  },setActive(on){
    if(on)observer.observe(canvas)
    else{observer.disconnect();drag=null;stamp='';typing=null}
  },dispose(){clearTimeout(timer);send({op:'closeDraft',editor});observer.disconnect();host.remove()}}
}
