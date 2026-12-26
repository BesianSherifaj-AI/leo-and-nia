import * as T from './vendor/three.module.min.js'
import {modelBatch,finishesFor} from './model-batch.js'
import {material} from './materials.js'
const pi=Math.PI,face=[0,0,0],metal=0xb5b4a9,ink=0x242b2e,ivory=0xeee9da,gold=0xc59956

// The paint and grip code both work in the local frame of the original mesh.
export function handheld(objects,keep){
  const materials=finishesFor(keep)
  if(objects.cube?.g)cubeInlay(objects.cube.g,keep)
  for(const [id,o] of Object.entries(objects)){
    if(!/^(pen|eraser|spray|block)/.test(id))continue
    const b=modelBatch(),{box,loop,rod,lathe,oval,finish,pipe}=b
    if(id.startsWith('pen')){
      const c=({pen:0x184eb6,pen2:0xb7242d,pen3:0x197843})[id]
      lathe(ivory,0,0,0,[[0,-.056],[.003,-.056],[.0064,-.051],[.0077,-.048],[.0077,.039],[.0072,.041],[0,.041]],face,20)
      lathe(c,0,0,0,[[0,.038],[.0078,.038],[.008,.041],[.008,.055],[.0075,.058],[.005,.06],[0,.06]],face,20)
      rod(ink,[0,-.06,0],[0,-.054,0],.0012,.003)
      for(const y of [-.048,-.045,-.042,.028,.036])loop(c,0,y,0,.00762,.00031)
      box(c,0,.039,-.0085,.0038,.028,.0016,.00063)
      box(c,0,.052,-.0072,.0038,.004,.003,.001)
      oval(c,0,.026,-.0081,.0018,.002,.0013)
      for(let i=0;i<9;i++)box(ink,0,.02-i*.0011,.00768,i%3?.0032:.004,.00048,.00016)
    }else if(id.startsWith('eraser')){
      const c=id==='eraser'?0x449591:0xc87639
      box(c,0,.006,0,.127,.027,.051,.01)
      box(ink,0,-.006,0,.13,.007,.052,.002)
      box(ivory,0,.0193,0,.069,.0014,.021,.0006)
      for(const side of [-1,1])for(let j=0;j<5;j++)box(c,side*(.041+j*.0036),.018,0,.0017,.0019,.03,.0007)
      finish('wool')
      for(let i=0;i<3;i++)box(i===1?0x56565a:0x49494a,0,-.0145,(i-1)*.017,.129,.011,.0168,.0033)
    }else if(id==='spray'){
      finish('steel')
      lathe(metal,0,0,0,[[0,-.099],[.03,-.099],[.033,-.096],[.032,-.09],[.032,.068],[.031,.072],[.027,.076],[.018,.08],[.017,.083],[0,.083]])
      for(const y of [-.098,-.094,.069])loop(metal,0,y,0,.032,.0018)
      loop(metal,0,.082,0,.016,.0015)
      finish('paper')
      rod(0xefe6d1,[0,-.092,0],[0,.068,0],.0324,.0324,40)
      rod(0x91333d,[0,-.069,0],[0,.038,0],.0327,.0327,40)
      for(const y of [-.067,.036])loop(gold,0,y,0,.03265,.00057)
      for(let i=0;i<12;i++)box(ink,0,-.076-i*.00083,.03249,i%3?.011:.014,.00046,.00015)
      finish('plastic')
      lathe(ink,0,0,0,[[0,.083],[.011,.083],[.012,.086],[.012,.097],[.01,.1],[0,.1]])
      rod(ivory,[0,.092,0],[0,.092,-.0138],.0048)
      rod(ink,[0,.092,-.0137],[0,.092,-.014],.0018)
    }else{
      finish('oak')
      box(0xb57c48,0,0,0,.3,.3,.3,.009)
      for(const side of [-1,1]){
        for(const x of [-.132,.132]){
          box(0x795036,x,0,.1499*side,.003,.266,.0004)
          box(0x795036,0,x,.1499*side,.266,.003,.0004)
          box(0x795036,x,.1499*side,0,.003,.0004,.266)
          box(0x795036,.1499*side,0,x,.0004,.266,.003)
        }
        for(const x of [-.061,0,.061])rod(0x654634,[x,0,.1496*side],[x,0,.1504*side],.014)
      }
    }
    if(o.surface)o.g.remove(o.surface)
    const meshes=b.mount(o.g,keep,materials)
    o.surface=meshes[0]
  }
}

export function readingAndWater(can,book,keep){
  const b=modelBatch(),{lathe,finish,pipe,loop,rod,box,oval}=b
  const teal=0x327c75
  finish('steel')
  lathe(teal,0,0,0,[[0,-.075],[.08,-.075],[.085,-.07],[.084,.046],[.081,.067],[.069,.075],[.064,.071],[.079,.045],[.079,-.066],[0,-.066]])
  for(const y of [-.069,.049,.066])loop(teal,0,y,0,y===.066?.078:.084,.0024)
  pipe(teal,[[0,-.057,-.061],[0,-.023,-.132],[0,.041,-.194],[0,.09,-.24]],.012)
  rod(gold,[0,.069,-.22],[0,.09,-.24],.012,.023)
  rod(ink,[0,.09,-.24],[0,.091,-.241],.019)
  pipe(teal,[[0,.062,-.054],[0,.143,-.017],[0,.152,.061],[0,.101,.117],[0,.007,.125],[0,-.033,.077]],.009)
  pipe(0x725239,[[0,.145,-.011],[0,.155,.029],[0,.149,.073]],.011)
  for(const s of [-1,1])oval(gold,.083*s,.044,.002,.002,.005,.005)
  b.mount(can,keep)
  const pages=modelBatch()
  pages.finish('leather')
  for(const s of [-1,1])pages.box(0x743631,s*.075,0,0,.149,.009,.2,.004,[0,0,.043*s])
  pages.rod(0x59252a,[0,0,-.1],[0,0,.1],.0075)
  pages.finish('paper')
  for(const s of [-1,1]){
    for(let j=0;j<4;j++)pages.box(j%2?0xe7dec3:0xc9b99d,s*.072,.005+j*.0028,0,.138,.0029,.189,.001,[0,0,.043*s])
    const shape=new T.PlaneGeometry(.137,.188,14,1),v=shape.attributes.position
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),u=(s*x+.0685)/.137
      v.setXYZ(i,x,.017+.009*Math.sin(pi*u)+.005*u,-v.getY(i))
    }
    shape.computeVertexNormals()
    pages.add(shape,ivory,[s*.072,0,0])
    for(let j=0;j<19;j++){
      // Type follows the camber of the open pages.
      const len=j%7===6?7:11
      for(let k=0;k<len;k++){
        const u=(k+1.5)/14,dx=.137/14
        const h=.017+.009*Math.sin(pi*u)+.005*u+.0002
        const slope=(.009*pi*Math.cos(pi*u)+.005)/.137
        pages.box(0x766859,s*(.0035+.137*u),h,.076-j*.008,dx*.91,.00027,.001,.00006,[0,0,s*slope])
      }
    }
  }
  pages.box(0x916234,0,.018,.043,.007,.001,.143)
  pages.mount(book,keep)
}

export function floorLamp(lamp,keep){
  const b=modelBatch()
  b.finish('brass')
  b.lathe(gold,0,0,0,[[0,.001],[.159,.001],[.17,.009],[.17,.025],[.162,.032],[.081,.038],[.062,.052],[.028,.057],[.023,.07],[.014,.084],[.014,1.59],[0,1.59]],face,36)
  for(const y of [.067,.119,.79,1.48,1.52])b.loop(ink,0,y,0,.0155,.0024)
  for(const y of [1.53,1.83])b.loop(gold,0,y,0,y===1.53?.215:.13,.004)
  for(let j=0;j<3;j++)b.rod(gold,[0,1.55,0],[.21*Math.cos(j*2.094),1.53,.21*Math.sin(j*2.094)],.002)
  b.finish('rubber')
  b.pipe(ink,[[.1,.008,0],[.22,.006,0],[.26,.005,-.13],[.17,.005,-.35],[.21,.005,-.47]],.004)
  b.mount(lamp,keep)
}

export function regulationHoop(ring,keep,r){
  const b=modelBatch(),back=r+.13,red=0xb44326,graphite=0x373b3a
  b.finish('plastic')
  b.box(0xe1ddd1,0,.36,-back,1.16,.8,.035,.012)
  for(const [x,y,w,h] of [[0,.755,1.18,.03],[0,-.035,1.18,.03],[-.575,.36,.03,.8],[.575,.36,.03,.8]])b.box(graphite,x,y,-back+.005,w,h,.05,.006)
  for(const s of [-1,1]){
    b.box(red,s*.243,.36,-back+.018,.031,.383,.003)
    b.box(red,0,.36+s*.176,-back+.018,.493,.031,.003)
  }
  b.finish('steel')
  b.box(graphite,0,.3,-back-.24,.1,.1,.46,.008)
  b.box(red,0,.03,-back+.036,.206,.17,.032,.006)
  for(const s of [-1,1]){
    b.rod(red,[s*.07,-.028,-back+.052],[s*.118,0,-r*.89],.011)
    for(const y of [-.03,.087])b.rod(metal,[s*.079,y,-back+.048],[s*.079,y,-back+.062],.012,.012,6)
  }
  b.box(red,0,0,-back+.079,.135,.04,.127,.006)
  b.loop(red,0,0,0,r,.015,[pi/2,0,0],64)
  const net=modelBatch()
  net.finish('cotton')
  for(let j=0;j<12;j++){
    const angle=j*pi/6,point=(a,k)=>[r*(1-.125*k)*Math.cos(a),-.017-.095*k,r*(1-.125*k)*Math.sin(a)]
    b.loop(red,r*Math.cos(angle),-.017,r*Math.sin(angle),.013,.0035,[0,pi/2-angle,0],10)
    for(const d of [-1,1])for(let k=0;k<4;k++){
      const a=angle+d*k*pi/12,start=point(a,k)
      net.rod(ivory,start,point(a+d*pi/12,k+1),.0035,.0035,5)
      if(d===1)net.oval(0xd4c9ae,...start,.007,.009,.007,face,6)
    }
  }
  b.mount(ring,keep)
  return net.mount(ring,keep)[0]
}

export function counters(keep){
  const x=new T.Shape(),points=[[-.019,.075],[-.019,.019],[-.075,.019],[-.075,-.019],[-.019,-.019],[-.019,-.075],[.019,-.075],[.019,-.019],[.075,-.019],[.075,.019],[.019,.019],[.019,.075]]
  points.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));x.closePath()
  const cross=keep(new T.ExtrudeGeometry(x,{depth:.016,bevelThickness:.004,bevelSize:.003,bevelSegments:3,curveSegments:3}).translate(0,0,-.008).rotateX(-pi/2).rotateY(.785))
  const section=[[.04,-.012],[.063,-.012],[.068,-.008],[.068,.008],[.064,.012],[.04,.012],[.036,.008],[.036,-.008],[.04,-.012]]
  const ring=keep(new T.LatheGeometry(section.map(p=>new T.Vector2(...p)),40))
  return [new T.Mesh(cross,material('marble',{color:0x699980,scale:.19})),new T.Mesh(ring,material('plastic',{color:0xac5538,scale:.19,wear:.24}))]
}

// Bind to the existing cloth, keeping the flag position and visibility under the outdoor renderer.
export function dressFlag(site,keep,parts={}){
  const pole=site.children.find(o=>o.children.some(m=>m.geometry?.parameters?.width===.92&&m.geometry.parameters.height===.56))
  const cloth=pole?.children.find(m=>m.geometry?.parameters?.width===.92)
  if(!cloth)return ()=>{}
  pole.children[0].material=material('teak',{color:0x98643d,wear:.18})
  const b=modelBatch()
  b.finish('brass')
  b.lathe(gold,0,2.09,0,[[0,-.034],[.036,-.034],[.037,-.017],[.024,-.008],[.025,0],[.045,.033],[.044,.056],[.03,.072],[0,.079]])
  for(const y of [1.54,2.02]){
    b.rod(gold,[0,y-.013,0],[0,y+.013,0],.034)
    b.loop(metal,.043,y,0,.024,.004,face,18)
    b.loop(gold,.057,y,0,.012,.003,face,16)
  }
  b.rod(metal,[0,.001,0],[0,.22,0],.04,.036)
  b.mount(pole,keep)
  const fabric=keep(material('canvas',{color:0xe7a62e,scale:.27}).clone())
  fabric.side=T.DoubleSide;fabric.vertexColors=true
  parts.banner=pole
  // Reuse the original mesh as the simulation driver. A fine grid carries the hems and folds.
  const g=keep(new T.PlaneGeometry(.92,.56,46,28)),pos=g.attributes.position,st=g.attributes.uv
  const colors=[]
  for(let i=0;i<st.count;i++){
    const u=st.getX(i),v=st.getY(i),border=u<.045||u>.97||v<.04||v>.96
    colors.push(...(border?[.76,.68,.52]:[1,1,.99]))
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const banner=new T.Mesh(g,fabric)
  banner.position.copy(cloth.position);banner.castShadow=banner.receiveShadow=true
  cloth.visible=false;pole.add(banner)
  return t=>{
    if(!pole.visible)return
    for(let i=0;i<pos.count;i++){
      const u=st.getX(i),v=st.getY(i),a=u*8-t*4.2+v*1.7
      const ripple=.072*Math.sin(a)+.025*Math.sin(1.8*a+v*3.2)+.013*Math.sin(u*23-t*6-v*2)
      pos.setXYZ(i,-.46+.023+u*(.853+.017*Math.cos(a)),(v-.5)*.56-.068*u*u+.024*u*Math.sin(a+.7),u*ripple+.018*Math.sin(15*v+u*4)*Math.sin(u*3.14))
    }
    pos.needsUpdate=true;g.computeVertexNormals()
  }
}

export function gameInlay(game,make){
  const {keep,texture,mesh}=make
  const map=texture(512,512,c=>{
    c.beginPath();c.roundRect(4,4,504,504,38);c.fillStyle='#24453d';c.fill()
    c.strokeStyle='#b48b53';c.lineWidth=3;c.stroke()
    c.beginPath();c.roundRect(13,13,486,486,31);c.setLineDash([4,4]);c.lineWidth=1.5;c.strokeStyle='#c5b585';c.stroke()
    c.setLineDash([]);c.lineCap='round'
    for(const t of [172,340]){
      c.beginPath();c.moveTo(t,33);c.lineTo(t,479);c.moveTo(33,t);c.lineTo(479,t)
      c.lineWidth=7;c.strokeStyle='#152b27';c.stroke()
      c.lineWidth=3.5;c.strokeStyle='#d0ad72';c.stroke()
    }
    for(const x of [32,480])for(const y of [32,480]){
      c.beginPath();c.arc(x,y,4,0,2*pi);c.fillStyle='#d6b475';c.fill()
    }
  })
  const mat=keep(material('suede',{color:0xffffff,scale:.26}).clone())
  Object.assign(mat,{map,alphaTest:.45})
  const face=mesh(game,new T.PlaneGeometry(.58,.58),mat,0,.7625,0,false)
  face.rotation.x=-pi/2
}

// Keep the open basket within the bench footprint, clear of its crossbar and the seat.
export function picnicBasket(parent,keep,seat){
  const root=new T.Group()
  root.position.set(seat.x-.25,0,seat.z+.209);parent.add(root)
  const b=modelBatch(),{finish,lathe,pipe,oval,loop}=b
  const point=(a,y,r=0)=>{
    const k=.84+y*.94+r
    return [Math.cos(a)*.224*k,y,Math.sin(a)*.132*k]
  }
  finish('oak')
  const cane=[0xae7744,0xc88d56,0xb68148,0xd29b65]
  oval(0x73482e,0,.009,0,.19,.008,.112,face,28)
  for(let i=0;i<28;i++){
    const a=i*pi/14
    b.rod(cane[i%4],point(a,.009),point(a,.176),.005,.005,5)
  }
  // Each course passes alternately behind and in front of the uprights.
  for(let j=0;j<15;j++){
    const p=[]
    for(let k=0;k<=56;k++)p.push(point(k*pi/28,.013+j*.0108,.032*Math.cos(k*pi/2+j*pi)))
    pipe(cane[j%4],p,.0058,84)
  }
  for(const y of [.013,.168,.18]){
    const p=Array.from({length:37},(_,i)=>point(pi*i/18,y))
    pipe(0x946037,p,.007,40)
  }
  for(const offset of [-.007,.007]){
    const p=Array.from({length:17},(_,i)=>[offset+.025*Math.sin(i*pi/16),.157+.221*Math.sin(i*pi/16),.135*Math.cos(i*pi/16)])
    pipe(0x84562f,p,.008,22)
  }
  finish('linen')
  // Folded napkins support the cups above the open weave.
  for(const s of [-1,1])b.box(0x999978,s*.093,.047,0,.152,.064,.137,.022)
  finish('ceramic')
  for(const side of [-1,1]){
    const x=side*.105,color=side===1?0x486865:0xe2cfab
    lathe(color,x,.079,0,[[0,0],[.039,0],[.041,.005],[.042,.016],[.046,.021],[.05,.114],[.049,.118],[.045,.119],[.044,.112],[.04,.029],[.036,.016],[0,.015]])
    loop(ivory,x,.195,0,.047,.0025)
    pipe(color,[[x+.041*side,.169,0],[x+.073*side,.175,0],[x+.083*side,.135,0],[x+.043*side,.111,0]],.0075)
  }
  b.mount(root,keep)
  return root
}

// The removable side panels and plugs are flush with the paintable surface.
export function cubeInlay(parent,keep){
  const b=modelBatch()
  b.finish('walnut')
  for(const side of [-1,1])for(const edge of [-.196,.196]){
    for(const axis of [0,1,2]){
      const p=[0,0,0],d=[.391,.391,.391]
      p[axis]=side*.26;d[axis]=.00045
      const j=(axis+1)%3,k=(axis+2)%3
      p[j]=edge;d[j]=.0025
      b.box(0x905831,...p,...d,.0002)
      p[j]=0;d[j]=.394;p[k]=edge;d[k]=.0025
      b.box(0x905831,...p,...d,.0002)
      for(const e of [-.176,.176]){
        p[k]=e;p[j]=edge*.9
        const q=p.slice();q[axis]=side*.2604
        b.rod(0x765539,p,q,.008,.008,10)
      }
    }
  }
  b.mount(parent,keep)
}

// A newly loaded food or toy model gets its trim once, even when its snapshot changes every frame.
export function personalDetails(keep){
  const dressed=new WeakSet(),finishes=finishesFor(keep)
  return (things,models)=>{
    for(const t of things||[]){
      const o=models.get(t.id)
      if(!o?.body||dressed.has(o))continue
      dressed.add(o)
      if(t.food&&t.parts[0]?.shape==='dome'&&t.parts[1]?.name==='food'){
        const q=t.parts[1],b=modelBatch(),items=t.food.parts||[],burnt=t.food.state==='burnt'
        b.finish('ceramic')
        // An uninterrupted rolled lip sits just outside the facets of the glaze.
        for(const [height,radius] of [[2.77,3.474],[2.99,3.496]])
          b.loop(0x345e64,0,height,0,radius,.033,[pi/2,0,0],64)
        // The surface of the broth picks up its ingredient colour. Avoid a uniform disk of paint.
        const broth=new T.Color(q.color).multiplyScalar(burnt?.65:t.food.state==='raw'?.87:.59)
        const y=q.at[1]+.026
        b.rod(broth,[0,y-.005,0],[0,y,0],3.214,3.214,48)
        b.loop(broth.clone().multiplyScalar(.76),0,y,0,3.192,.032,[pi/2,0,0],48)
        for(let j=0;j<47;j++){
          const a=j*2.399+.5*Math.sin(6.83*j),r=Math.sqrt(j+.1)*.423,x=r*Math.sin(a),z=r*Math.cos(a)
          const tint=broth.clone().multiplyScalar(.68+.61*Math.sin(j*.87)**2)
          b.oval(tint,x,y,z,.084,.032,.067,[.1,a,0],7)
          if(j%3===0&&items.includes('basil')){
            b.oval(burnt?0x473222:0x536e27,x,y+.059,z,.125,.032,.29,[.16,a,.25],9)
          }
          if(j%4===0&&items.includes('corn')){
            b.box(burnt?0x332824:0xeec55e,x,y+.055,z,.24,.149,.186,.06,[.22,a,.09])
          }
        }
        for(const m of b.mount(o.body,keep,finishes))m.userData.thing=t.id
      }
      // The stock robot's two emissive lenses turn with its head.
      if(t.parts?.length!==7||t.parts[1].name!=='head'||t.parts[4].name!=='antenna'||t.parts[1].moves!=='swing')continue
      const head=o.moving?.find(m=>m.k===1)?.g,eyes=o.moving?.filter(m=>m.q.name==='eye')
      if(!head||eyes.length!==2||!eyes.every(m=>m.lens))continue
      for(const {g} of eyes){
        g.position.sub(head.position);head.add(g)
        const b=modelBatch()
        b.finish('steel')
        b.loop(0x18222a,0,0,-.227,.26,.048,face,24)
        b.oval(0x0c1d2a,0,0,-.248,.215,.215,.051)
        b.oval(0xe3edec,.08,.105,-.291,.052,.052,.017,face,9)
        for(const m of b.mount(g,keep,finishes))m.userData.thing=t.id
      }
    }
  }
}
