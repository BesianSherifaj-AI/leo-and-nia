import {material} from './materials.js'
import {drawingError} from './recovery.js'
// Furniture and sheet share contact coordinates with the worker. Static
// fittings are batched separately from the changeable art and the wood.
import * as T from './vendor/three.module.min.js'
import {frameFor,supportPose,drawingPlace} from './board.js'
import {paintPiece} from './ink.js'
import {painter} from './painting.js'
import {projector} from './apps/slides.js'

const PI=Math.PI
const metal=0x495355,brass=0xb89a62,shadow=0x2c2723
const std=(keep,opts)=>keep(new T.MeshStandardMaterial(opts))
const walnut=()=>material('walnut',{color:0x916042,wear:.12})
function moulding(make,parent,w,h,z,thick,depth){
  const {box}=make,wood=walnut(make)
  for(const sign of [-1,1]){
    box(parent,wood,0,sign*(h+thick)/2,z,w+2*thick,thick,depth)
    box(parent,wood,sign*(w+thick)/2,0,z,h,thick,depth).rotation.z=PI/2
  }
}
export function boardAt(make,parent,id='wall'){
  const {group,mesh,box,texture,contact,keep,release,bake}=make
  const fixtures=group(parent),tray=group(parent),wood=walnut(make)
  const frame=group(fixtures,0,1.65,-4.29)
  box(frame,shadow,0,0,-.074,4.18,2.18,.072)
  moulding(make,frame,4.032,2.032,.019,.065,.097)
  for(const side of [-1,1]){
    for(const [step,tint] of [[.008,metal],[.026,brass],[.077,0x593923]]){
      box(frame,tint,0,side*(1+step),.067,4+2*step,.009,.012)
      box(frame,tint,side*(2+step),0,.067,.009,2+2*step,.012)
    }
    const x=side*1.78
    box(fixtures,metal,x,.35,-4.36,.063,.7,.083)
    box(fixtures,shadow,x,.036,-4.255,.24,.065,.57)
    box(tray,wood,x,.35,-4.013,.063,.7,.18)
    box(tray,brass,x,.075,-4.013,.072,.12,.19)
    contact(tray,x,-4.02,.49,.73)
    box(tray,metal,x,.593,-4.02,.041,.047,.455).rotation.x=-.41
    for(const y of [-1.048,1.048]){
      const cap=mesh(frame,new T.CylinderGeometry(.013,.013,.009,14),brass,side*2.048,y,.072)
      cap.rotation.x=PI/2
      box(frame,shadow,side*2.048,y,.077,.014,.002,.001).rotation.z=.63
    }
  }
  box(tray,wood,0,.682,-3.97,4.09,.07,.48)
  box(tray,metal,0,.704,-3.975,4.06,.031,.456)
  box(tray,wood,0,.718,-3.737,4.08,.032,.034)
  box(tray,brass,0,.735,-3.737,4.08,.003,.028)
  // Spare drawing sticks lie in individual routed slots, away from the movable pens.
  for(const [i,col] of [0x314b65,0x863f31,0xb78a3a,0x30705b,0x292827].entries()){
    const x=1.23+i*.063
    box(tray,shadow,x,.72,-3.99,.048,.004,.31)
    for(const [z,r,d,tint] of [[0,.021,.20,0xd7d2c1],[.115,.022,.055,col],[-.107,.021,.014,col],[.071,.0215,.012,metal]]){
      mesh(tray,new T.CylinderGeometry(r,r,d,12),tint,x,.744,-3.99+z).rotation.x=PI/2
    }
  }
  bake(tray);bake(fixtures)
  const white=texture(2048,1024,(c,w,h)=>{c.fillStyle='#fff';c.fillRect(0,0,w,h)})
  const update=painter(white,keep)
  const mat=std(keep,{map:white,color:0xe7e8e4,roughness:.51,emissive:0x333432,emissiveMap:white})
  const wall=supportPose(id).local
  const sheet=mesh(fixtures,new T.PlaneGeometry(wall.w,2),mat,wall.x,wall.y,wall.z,false)
  sheet.userData.board=id
  const masonry=group(parent)
  masonry.visible=false
  if(id==='garden'){
    box(masonry,0xbcb5a7,0,1.39,-4.53,4.38,2.78,.24)
    box(masonry,0x9c9286,0,2.815,-4.46,4.48,.082,.47)
    for(const x of [-2.13,2.13])box(masonry,0xbcb5a7,x,1.39,-4.34,.17,2.78,.22)
    bake(masonry)
  }
  const stations=new Map()
  function support(m){
    const f=supportPose(id,m).local,g=group(parent,f.x,f.y,f.z),geo=new T.PlaneGeometry(f.w,2*f.w/3)
    const crop=frameFor(m.side),uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setXY(i,(2+crop.x+(uv.getX(i)-.5)*crop.w)/4,(crop.y-.65+(uv.getY(i)-.5)*2*crop.w/3)/2)
    if(f.desk)g.rotation.y=PI/2
    const face=m.place==='floor'?std(keep,{transparent:true,depthWrite:false,roughness:.97}):
      std(keep,{color:0xe7e8e4,roughness:.51,emissive:0x333432})
    const plane=mesh(g,geo,face,0,0,0,false)
    if(f.flat)plane.rotation.x=-PI/2
    if(m.place==='easel'){
      const stand=group(g)
      for(const sign of [-1,1]){
        box(stand,wood,.27*sign,-.105,-.091,.058,1.205,.056).rotation.z=.16*sign
        box(stand,metal,.36*sign,-.683,-.092,.102,.048,.244)
        box(stand,brass,.28*sign,-.463,-.016,.021,.025,.015)
      }
      box(stand,wood,0,.003,-.14,.076,1.4,.07)
      box(stand,wood,0,-.438,-.018,1.34,.055,.148)
      box(stand,0xe1d3b7,0,0,-.023,1.205,.806,.043)
      box(stand,metal,0,.429,-.024,.27,.054,.099)
      box(stand,brass,0,.432,.032,.05,.02,.015)
      bake(stand)
    }else if(f.desk){
      box(g,shadow,0,-.013,0,f.w+.043,.022,2*f.w/3+.034)
      box(g,metal,0,-.026,0,f.w+.039,.006,2*f.w/3+.03)
    }else if(m.place==='table')box(g,0xf2ebd7,0,-.004,0,f.w+.002,.006,2*f.w/3+.002)
    return {g,attach(){
      const map=texture(2048,1024,()=>{}),update=painter(map,keep)
      face.map=map;if(m.place!=='floor')face.emissiveMap=map;face.needsUpdate=true
      return {map,update}
    },detach({map,update}){
      face.map=null;face.emissiveMap=null;face.needsUpdate=true
      release(update.resource);release(map);map.image.width=map.image.height=0
    }}
  }
  let painted,length=0,last,tail=[],boardLines=[]
  const project=projector(make,sheet)
  function paint(lines,slide){
    project(slide)
    const now=performance.now()
    for(const station of stations.values())if(station.ink&&now-station.emptySince>=5000){
      station.detach(station.ink);delete station.ink;delete station.rows
    }
    if(lines===painted&&length===lines.length&&tail.every(([i,l])=>lines[i]===l)&&last===lines.at(-1))return
    const onBoard=[],bySupport=new Map()
    tail=[]
    for(let i=0;i<lines.length;i++){
      const m=lines[i]?.[7]
      if(m?.trace)tail.push([i,lines[i]])
      const place=drawingPlace(m?.place)
      if(place==='board'){onBoard.push(lines[i]);continue}
      const key=place+':'+(m.side||'')
      if(!stations.has(key))try{stations.set(key,support(m))}
      catch(e){drawingError(id+' drawing '+(m.id??i),e);continue}
      if(!bySupport.has(key))bySupport.set(key,[])
      bySupport.get(key).push(lines[i])
    }
    const repaint=(update,rows,old=[])=>{
      if(rows.length===old.length&&old.every((l,i)=>l===rows[i]))return
      update(rows,rows.length>old.length&&old.every((l,i)=>l===rows[i])?old.length:0)
    }
    try{repaint(update,onBoard,boardLines);boardLines=onBoard}catch(e){drawingError(id+' board',e)}
    for(const [key,station] of stations){
      const rows=bySupport.get(key)
      station.g.visible=!!rows
      if(!rows){station.emptySince??=now;continue}
      delete station.emptySince
      try{station.ink??=station.attach();repaint(station.ink.update,rows,station.rows);station.rows=rows}
      catch(e){drawingError(id+' '+key,e)}
    }
    masonry.visible=id==='garden'&&lines.some(l=>l?.[7]?.place==='wall')
    painted=lines;length=lines.length;last=lines.at(-1)
  }
  return {fixtures,tray,sheet,white,paint}
}

export function galleryAt(make,room,slots){
  const {group,mesh,box,texture,keep,bake}=make,frames=group(room)
  const canvases=slots.map(t=>{
    const g=group(frames,t.x,t.y,t.z);g.rotation.y=t.a+PI
    moulding(make,g,1.095,.65,.022,.038,.067)
    box(g,shadow,0,0,-.017,1.15,.7,.024)
    box(g,brass,0,.427,.073,.56,.023,.058)
    box(g,metal,0,.394,.027,.024,.074,.054)
    box(g,brass,0,-.424,.015,.58,.08,.024)
    bake(g)
    const map=texture(900,540),label=texture(512,70)
    const lit=std(keep,{map,color:0xeae7e0,roughness:.89,emissive:0x52504c,emissiveMap:map})
    mesh(g,new T.PlaneGeometry(1.095,.65),lit,0,0,.006,false)
    mesh(g,new T.PlaneGeometry(.566,.076),std(keep,{map:label,roughness:.6}),0,-.424,.028,false)
    mesh(g,new T.BoxGeometry(.525,.008,.041),keep(new T.MeshBasicMaterial({color:0xffedc8})),0,.414,.075,false)
    return {g,map,label,id:-1}
  })
  return {frames,drawFrames(s){
    canvases.forEach((f,i)=>{
      const piece=s.gallery.find(g=>g?.slot===i),id=piece?.id||0
      if(f.id===id)return
      f.id=id;f.g.visible=!!piece
      if(!piece)return
      try{paintPiece(f.map.image,piece.lines);f.map.needsUpdate=true}
      catch(e){f.g.visible=false;drawingError('Gallery '+id+' '+piece.title,e);return}
      const c=f.label.image.getContext('2d')
      c.fillStyle='#d5bd8a';c.fillRect(0,0,512,70);c.fillStyle='#2b221c';c.textAlign='center'
      c.font='bold 31px Georgia';c.fillText(piece.title,256,32,488)
      c.font='22px Segoe UI';c.fillText([piece.by,piece.series].filter(Boolean).join('  ·  '),256,59,488)
      f.label.needsUpdate=true
    })
  }}
}

export {fitWritingTool as fitNib} from './motion/props.js'
