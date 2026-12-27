// A flush inlay on the terrace. The curved, one-sided projection is transparent
// from the doorway. Nothing here changes a person's pose or the walking surface.
import * as T from './vendor/three.module.min.js'
import {nextTask} from './picture-tasks.js'
import {lamp as pointLamp} from './lamps.js'

const tau=Math.PI*2,centre=9.18,radius=1.55
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
function grain(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}
function gradient(g,colors){
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
  return g
}
function spot(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()
}
function star(c,x,y,r,color){
  c.fillStyle=color;c.beginPath()
  for(let i=0;i<8;i++){
    const a=i*tau/8,k=i%2?r*.22:r
    c.lineTo(x+Math.cos(a)*k,y+Math.sin(a)*k*1.3)
  }
  c.closePath();c.fill()
}

// Dark stained radial parquet, brass stringing and a ring of opal footlights.
function* parquet(c){
  const rand=grain(192)
  c.translate(512,512)
  c.fillStyle='#142532';c.fillRect(-512,-512,1024,1024)
  for(let j=0;j<32;j++){
    c.rotate(tau/32);c.save()
    c.beginPath();c.moveTo(0,0);c.arc(0,0,454,-.0975,.0975);c.closePath();c.clip()
    c.fillStyle=gradient(c.createLinearGradient(0,-45,0,45),
      j%2?['#533b38','#946550','#65473f']:['#714b3d','#ad7f62','#87604c'])
    c.fillRect(0,-46,454,92)
    for(let i=0;i<98;i++){
      const y=rand()*90-45
      c.strokeStyle=i%3?'#281d2117':'#ffe9c929';c.lineWidth=.5+rand()
      c.beginPath();c.moveTo(rand()*240,y);c.quadraticCurveTo(310,y+rand()*6-3,455,y+rand()*7-3);c.stroke()
    }
    c.restore()
    yield
  }
  const brass=gradient(c.createLinearGradient(-410,-320,420,450),['#bf8145','#ffdf92','#b37b49','#ffe0aa','#b97736'])
  for(const [r,w] of [[508,8],[496,2],[456,6],[441,2],[422,2],[99,2],[88,4]]){
    c.beginPath();c.arc(0,0,r,0,tau);c.strokeStyle=brass;c.lineWidth=w;c.stroke()
  }
  for(let i=0;i<64;i++){
    c.rotate(tau/64)
    c.fillStyle=brass;c.fillRect(-1.4,427,2.8,i%4?6:12)
    spot(c,0,476,8,'#9c673c')
    spot(c,0,476,6,'#fad98f')
    if(i%4===0)star(c,0,398,10,brass)
  }
  spot(c,0,0,85,'#243544')
  star(c,0,0,58,brass);c.rotate(tau/8);star(c,0,0,35,brass)
}

function* apron(c){
  const rand=grain(117)
  c.fillStyle=gradient(c.createLinearGradient(0,0,0,512),['#171932','#434257','#222c42'])
  c.fillRect(0,0,1024,512)
  for(let x=0;x<1024;x+=32){
    c.fillStyle='#080b1f93';c.fillRect(x,0,1,512)
    c.fillStyle='#ffdaa424';c.fillRect(x+1,0,1,512)
    for(let i=0;i<68;i++){
      c.fillStyle=i%2?'#d3e2ff09':'#0a0d2517'
      c.fillRect(x+rand()*32,rand()*512,1,rand()*163)
    }
    yield
  }
}

// A hand-drawn panorama, painted once when the host switches scenes. Keep the
// horizon and the brightest reflections in the space between the floor marks.
function* panorama(c,night){
  const rand=grain(773),w=2048,h=1024,sea=652
  c.fillStyle=gradient(c.createLinearGradient(0,0,0,sea),night?
    ['#07132c','#102a55','#195076','#46acb4','#bcf6df']:
    ['#191d42','#403867','#905e86','#ee8b7f','#ffd399'])
  c.fillRect(0,0,w,h)
  const glow=(x,y,r,color)=>spot(c,x,y,r,gradient(c.createRadialGradient(x,y,0,x,y,r),[color,color+'50',color+'00']))
  // Fine streaks of cirrus. The cooler sky has an arc of northern light.
  if(night){
    for(let i=0;i<w;i+=2){
      const y=310+74*Math.cos(i*.006)+Math.sin(i*.015)*14
      const g=c.createLinearGradient(i,y-230,i,y+22)
      g.addColorStop(0,'#51ffe200');g.addColorStop(.85,'#5cffd93b');g.addColorStop(1,'#68ffcf00')
      c.fillStyle=g;c.fillRect(i,y-230,2,252)
      if(i&&i%64===0)yield
    }
  }else for(let i=0;i<100;i++){
    c.beginPath();c.fillStyle=i%2?'#ffd3a81f':'#ffd6bd19'
    c.ellipse(rand()*w,320+rand()*283,rand()*153+15,rand()*3+.6,-.025,0,tau);c.fill()
    if(i&&i%10===0)yield
  }
  for(let i=0;i<300;i++){
    const x=rand()*w,y=rand()*460,r=rand()*1.5+.35
    if(i%25===0)star(c,x,y,r*3+1,'#fff3cf')
    else spot(c,x,y,r,'#fff6ded9')
    if(i&&i%50===0)yield
  }
  const y=night?483:548
  glow(1024,y,night?188:330,night?'#adfafa':'#ffc583')
  if(night){
    c.beginPath();c.arc(1024,y,49,-Math.PI/2,0,true)
    c.arc(1073,y-49,49,Math.PI/2,Math.PI)
    c.fillStyle='#fffbdc';c.fill()
    star(c,1050,y-22,9,'#fffbdc')
  }else spot(c,1024,y,85,'#fff2bc')
  // The folded headlands recede towards a gap in the middle.
  const layers=night?['#467b98','#2f5d80','#17365b','#112744']:['#c37779','#985b72','#5b4362','#2f2a4b']
  for(const [j,color] of layers.entries()){
    c.beginPath();c.moveTo(0,sea+1)
    for(let x=0;x<=w;x+=4){
      const d=Math.abs(x-1024)/1024,edge=Math.max(0,d-.12-j*.085)
      const rise=edge*(300+j*19+63*Math.sin(x*.017+j)+24*Math.cos(x*.042-j))
      c.lineTo(x,sea-34+15*j-rise+7*Math.sin(x*.035+j*5)+rand()*4)
      if(x&&x%256===0)yield
    }
    c.lineTo(w,sea+1);c.fillStyle=color;c.fill()
  }
  c.fillStyle=gradient(c.createLinearGradient(0,sea,0,h),night?
    ['#389eaf','#134875','#142e54','#0d1a36']:['#ef9a8e','#ac6279','#513e69','#23233e'])
  c.fillRect(0,sea,w,h-sea)
  for(let i=0;i<2900;i++){
    const v=rand(),x=i%3?rand()*w:1024+(rand()-.5)*(110+380*v)
    const bright=Math.abs(x-1024)<(32+98*v)*rand()
    c.fillStyle=bright?(night?'#e3ffefad':'#ffe8a8b8'):i%2?'#1726482a':'#fceee824'
    c.fillRect(x,sea+v*v*(h-sea),2+rand()*(11+32*v),.5+2*v)
    if(i&&i%100===0)yield
  }
  // A timber sill with a recessed strip of light at the foot of the screen.
  c.fillStyle=gradient(c.createLinearGradient(0,976,0,h),['#281e31','#423649','#16192e'])
  c.fillRect(0,976,w,48)
  c.fillStyle=night?'#b3f1f3':'#ffdc8f';c.fillRect(0,976,w,4)
  c.fillStyle='#bc9863';c.fillRect(0,986,w,1.5)
  // Two hanging strings of lanterns frame the open centre.
  for(const side of [-1,1]){
    const cord=t=>[1024+side*(120+t*890),31+230*t+118*Math.sin(t*Math.PI)]
    c.beginPath();for(let i=0;i<=40;i++)c.lineTo(...cord(i/40))
    c.strokeStyle='#1c243fe0';c.lineWidth=3;c.stroke()
    for(let i=0;i<15;i++){
      const [x,y]=cord((i+.6)/15)
      c.fillStyle='#302741';c.fillRect(x-3,y,6,12)
      glow(x,y+14,24,'#ffc56f');spot(c,x,y+14,6,'#fff0b1')
    }
  }
}

function screenGeometry(){
  const g=new T.PlaneGeometry(8.4,4.2,56,1),p=g.attributes.position
  for(let i=0;i<p.count;i++){
    // Stay behind the last pair of lamps, then sweep forward at the wings.
    const x=p.getX(i),wing=Math.max(0,Math.abs(x)-1.9)
    p.setXYZ(i,x,p.getY(i)+2.09,-2.25+.05*x*x+.29*wing*wing)
  }
  g.computeVertexNormals()
  return g
}

// Solid strips share one draw call, including the two interrupted position marks.
function strips(marks){
  const vertices=[]
  function stripe(x,r,width,a,b,n){
    const point=(t,k)=>[x+k*Math.cos(t),0,k*Math.sin(t)]
    for(let i=0;i<n;i++){
      const u=a+i*(b-a)/n,v=a+(i+1)*(b-a)/n
      vertices.push(...point(u,r),...point(v,r),...point(u,r+width),
        ...point(v,r),...point(v,r+width),...point(u,r+width))
    }
  }
  if(marks)for(const x of [-.59,.59])for(let i=0;i<4;i++){
    const a=tau*i/4
    stripe(x,.263,.013,a+.12,a+tau/4-.12,14)
    stripe(x,.239,.056,a-.022,a+.022,1)
  }
  else{
    stripe(0,1.505,.013,0,tau,144)
    for(let i=0;i<64;i++)stripe(0,1.421,.038,(i+.21)*tau/64,(i+.79)*tau/64,2)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  return g
}

export function createStageView(scene,eyes=false){
  let root,floor,base,marks,rim,screen,last,soles,buildJob,pictureJob,pictureNight,wantsScreen=false,active=false,keyAdded=false
  // Keep the light count stable when the stage is folded away.
  const key=pointLamp(0xffe6cf,0,5.6,1.7)
  key.position.set(-.85,3.15,centre+2.45)
  const sole=new T.Object3D()
  let disposed=false
  async function prime(prepare){
    if(disposed||active||soles)return
    buildJob??=build()
    while(!disposed&&!active&&buildJob){
      if(advance(buildJob,2).done)buildJob=null
      root.visible=false
      if(buildJob)await nextTask()
    }
    if(!disposed&&soles)await prepare?.(root)
  }
  function* paint(w,h,draw){
    const canvas=document.createElement('canvas')
    const scale=eyes?Math.min(1,512/w):1
    canvas.width=w*scale;canvas.height=h*scale
    const c=canvas.getContext('2d');c.scale(scale,scale)
    const work=draw(c)
    if(work?.next)yield* work
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
    return map
  }
  function* build(){
    root=new T.Group();root.name='Terrace stage';root.position.z=centre;scene.add(root)
    if(!keyAdded){scene.add(key);keyAdded=true}
    const add=(g,m,y)=>{
      const mesh=new T.Mesh(g,m)
      mesh.position.y=y;root.add(mesh)
      return mesh
    }
    const apronMap=yield* paint(1024,512,apron)
    base=add(new T.PlaneGeometry(8.4,5.2),new T.MeshStandardMaterial({map:apronMap,roughness:.65}),.0006)
    base.rotation.x=-Math.PI/2;base.receiveShadow=true
    const map=yield* paint(1024,1024,parquet);map.anisotropy=4
    floor=add(new T.CircleGeometry(radius,144),new T.MeshStandardMaterial({map,roughness:.39}),.0015)
    floor.rotation.x=-Math.PI/2;floor.receiveShadow=true
    marks=add(strips(true),new T.MeshBasicMaterial({color:0xffedc4}),.0035)
    rim=add(strips(false),new T.MeshStandardMaterial({color:0x342c27,emissive:0xffffff,roughness:.32}),.0035)
    screen=add(screenGeometry(),new T.MeshBasicMaterial(),0)
    const shade=yield* paint(64,64,c=>{
      c.fillStyle=gradient(c.createRadialGradient(32,32,0,32,32,32),['#190f21bc','#130c1d76','#110c1800'])
      c.fillRect(0,0,64,64)
    })
    soles=new T.InstancedMesh(new T.PlaneGeometry(.31,.49).rotateX(-Math.PI/2),
      new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}),4)
    soles.frustumCulled=false;root.add(soles)
  }
  function advance(job,budget){
    const until=performance.now()+budget
    let step
    do{step=job.next()}while(!step.done&&performance.now()<until)
    return step
  }
  function shadows(s){
    let count=0
    for(const name of ['Leo','Nia']){
      const p=s.people?.[name]
      if(!p?.feet||p.away||Math.hypot(p.x,p.z-centre)>radius)continue
      for(const foot of [p.feet.left,p.feet.right]){
        if(!foot||!Number.isFinite(foot.x+foot.y+foot.z)||foot.y>.15)continue
        const yaw=foot.yaw??p.yaw??0
        sole.position.set(foot.x+.055*Math.sin(yaw),.005,foot.z-centre-.055*Math.cos(yaw))
        sole.rotation.y=-yaw;sole.scale.setScalar(clamp(1-foot.y/.15,0,1))
        sole.updateMatrix();soles.setMatrixAt(count++,sole.matrix)
      }
    }
    soles.count=count
    if(count)soles.instanceMatrix.needsUpdate=true
  }
  function update(s,cam,shot,practice){
    const a=s.stage
    if(practice||!a?.active){active=false;wantsScreen=false;pictureJob=null;key.intensity=0;if(root)root.visible=false;return}
    active=true
    if(!buildJob&&!soles)buildJob=build()
    if(buildJob){
      const step=advance(buildJob,12)
      if(step.done)buildJob=null
      else{if(root)root.visible=false;return}
    }
    root.visible=true
    const light=clamp(a.light??.7,0,1),night=a.backdrop==='tide'
    const phase=(s.time||0)*clamp(a.bpm||100,30,240)/60
    const pulse=a.beat?Math.pow(.5+.5*Math.cos(phase*tau),4):0
    const h=s.sky?.light??s.sky?.hour??12,dark=clamp((Math.abs(h-12)-4)/3,0,1)
    key.intensity=light*(10+dark*15)
    key.color.setHex(night?0xfff2e5:0xffe4cb)
    rim.material.emissive.setHex(night?0x83e4f6:0xffc16a).multiplyScalar(.42+light*.8+pulse*1.3)
    marks.visible=a.marks!==false;shadows(s)
    wantsScreen=a.backdrop!=='open'&&(shot||cam.position.z>centre-1.7&&cam.position.y<5)
    if(!wantsScreen)pictureJob=null
    else if(pictureJob&&pictureNight!==night)pictureJob=null
    if(wantsScreen&&last!==night&&!pictureJob){pictureNight=night;pictureJob=paint(2048,1024,c=>panorama(c,night))}
    if(pictureJob){
      const step=advance(pictureJob,12)
      if(step.done){
        screen.material.map?.dispose();screen.material.map=step.value
        screen.material.needsUpdate=true;last=pictureNight;pictureJob=null
      }
    }
    screen.visible=wantsScreen&&last===night
    base.visible=screen.visible
    screen.material.color.setScalar(.73+.27*light)
  }
  function dispose(){
    disposed=true
    key.removeFromParent();key.dispose()
    if(!root)return
    root.removeFromParent()
    for(const m of [floor,base,rim,marks,screen,soles]){
      if(!m)continue
      m.material.map?.dispose();m.material.dispose();m.geometry.dispose()
    }
    soles?.dispose();root=null;last=undefined;buildJob=null;pictureJob=null
  }
  return {update,dispose,prime,ready:()=>!active||!buildJob&&(!wantsScreen||last===pictureNight&&!pictureJob)}
}
