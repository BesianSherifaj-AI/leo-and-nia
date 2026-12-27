// The west side of the real north bookcase. No substitute lighting or background.
// room.html?setup=glass-room.mjs&row=1&spines=1&pos=.755,1.342,-5.73&at=.833,1.267,-6.324&fov=40&hour=15
// For two metres use pos=.572,1.477,-4.341&fov=12.8. Optional smoke=1 and drink=juice.
import * as T from '../../web/vendor/three.module.min.js'
import {material} from '../../web/materials.js'
import {glassVessel,glassPane} from '../../web/glassware.js'
import {workshop} from '../../web/joinery-parts.js'
import {contactPatch} from '../../web/materialwall.js'

export default function setup(s,{room,query,report}){
  const root=new T.Group(),atNight=s.sky.hour>18
  root.rotation.y=-Math.PI/24
  const top=query.has('row')?1.152:.90
  root.position.set(.833,top,-6.324)
  room.picture.light.scene.add(root)
  const keep=v=>v,{box,rod,lathe,pipe,finish}=workshop(root,keep)
  const volumes=query.has('spines')
  const wood=material('walnut',{color:volumes?'#714127':'#9e6a43',wear:.24}),brass=material('brass')
  box(wood,0,-.023,0,1.19,.046,.53,.007)
  for(const x of [-.496,.496])for(const z of [-.19,.19])box(wood,x,-(top+.046)/2,z,.045,top-.046,.045,.006)
  function shadow(x,z,w,d=w){
    const o=contactPatch(root,keep,w)
    o.position.set(x,.00035,z);o.scale.y=d/w
  }
  if(volumes){
    // A second line of small print across the back of the table exposes
    // even a few pixels of misplaced blur, especially through the pane.
    const titles=['GARDENS','ORCHARDS','LEAVES','LIGHT','THE SKY','COLOUR','THE TIDES','CLOUDS','RIVERS','FERNS','FLOWERS','MOSS','DESIGN','GROWTH','COASTS','NATURE','WEATHER']
    const tones=['#47372d','#563534','#324039','#343130','#483e36','#492c23','#29362e','#5e3727']
    for(let i=0;i<titles.length;i++){
      const x=i>=12?-.086+.044*(i-12):-.365+i*.044+(i>=6?.357:0),w=.043
      const h=[.216,.243,.242,.225,.208,.204,.188,.208,.217,.241,.239,.224,.2,.215,.232,.215,.219][i]
      const hue=i===13?'#862319':i===14?'#c39c61':i===15?'#173238':tones[i%tones.length]
      const binding=material('leather',{color:hue})
      box(binding,x,h/2,-.222,w,h,.085,.003)
      const map=document.createElement('canvas')
      map.width=192;map.height=1024
      const c=map.getContext('2d')
      c.fillStyle=i===14?'#442818':'#cfaa67';c.strokeStyle=i===14?'#442818':'#b58b4b'
      c.lineWidth=2.7
      for(const y of [56,179,201,374,678,791,928,944]){
        c.fillRect(8,y,176,6)
        c.fillRect(8,y+13,176,2)
      }
      c.font='small-caps 24px Georgia';c.textAlign='center'
      c.fillText(titles[i],96,291,159)
      c.font='23px Georgia'
      c.fillText(String(i+1),96,746)
      for(const y of [122,530,870]){
        c.beginPath()
        c.ellipse(96,y,13,22,0,0,Math.PI*2)
        c.stroke()
        for(const sign of [-1,1]){
          c.beginPath();c.moveTo(96+sign*19,y)
          c.bezierCurveTo(96+sign*67,y-36,96+sign*59,y+30,96+sign*40,y+5);c.stroke()
        }
      }
      const print=new T.CanvasTexture(map)
      print.colorSpace=T.SRGBColorSpace
      const foil=new T.MeshStandardMaterial({map:print,alphaTest:.25,metalness:.5,roughness:.36})
      const type=new T.Mesh(new T.PlaneGeometry(.041,h-.003),foil)
      type.position.set(x,h/2,-.1793)
      root.add(type)
    }
  }
  const line=(x1,y1,z1,x2,y2,z2,r,m)=>rod(m,[x1,y1,z1],[x2,y2,z2],r,r,12)
  // A red apple and pencil make a straight-through optical check.
  const apple=new T.SphereGeometry(1,64,48),p=apple.attributes.position
  const colors=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(x,z)
    const lobe=1+.017*Math.cos(5*a)+y*.115
    p.setXYZ(i,.043*x*lobe,.041*y-.008*Math.pow(Math.max(0,y),15),.043*z*lobe)
    const streak=Math.sin(43*a+y*.34)*.094+Math.cos(3*a)*.16
    colors.push(.49+streak,.008+.042*Math.max(0,y),.009)
  }
  apple.setAttribute('color',new T.Float32BufferAttribute(colors,3));apple.computeVertexNormals()
  const fruit=new T.Mesh(apple,new T.MeshPhysicalMaterial({vertexColors:true,roughness:.32,clearcoat:.36}))
  fruit.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 appleP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nappleP=position;')
    shader.fragmentShader='varying vec3 appleP;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float az=atan(appleP.x,appleP.z)+.043*sin(appleP.y*85.);
      float stripes=pow(.5+.5*sin(az*135.+2.1*sin(az*11.)),6.);
      vec2 v=vec2(az*48.,appleP.y*1050.);
      vec2 cell=floor(v);
      float freckles=fract(52.982*fract(dot(cell,vec2(.06711056,.00583715))));
      float fleck=(1.-smoothstep(.025,.16,length(fract(v)-.5)))*smoothstep(.78,.9,freckles);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.365,.077),fleck*.72+stripes*.092);
    `)
  }
  const ax=-.312,az=-.09
  fruit.position.set(ax,.043,az);fruit.castShadow=fruit.receiveShadow=true;root.add(fruit)
  pipe(wood,[[ax,.074,az],[ax+.004,.089,az],[ax+.011,.097,az]],.002)
  shadow(ax,az,.14)
  const yellow=new T.MeshStandardMaterial({color:0xf6b51d,roughness:.36})
  const a=new T.Vector3(-.271,.005,-.084),b=new T.Vector3(-.1,.005,-.015)
  rod(yellow,a.toArray(),b.toArray(),.0052,.0052,6)
  rod(material('pine'),b.toArray(),[-.081,.005,-.0084],.005,.0015,12)
  rod(material('graphite'),[-.081,.005,-.0084],[-.076,.005,-.0067],.0015,.00025,10)
  line(-.287,.005,-.089,-.27,.005,-.084,.0054,brass)
  const pencilShade=contactPatch(root,keep,.365)
  pencilShade.position.set(-.185,.00042,-.05);pencilShade.scale.y=.07;pencilShade.rotateZ(-.335)
  // Practical reading lamp just beyond the objects.
  const lx=-.471,lz=-.128
  lathe(brass,lx,0,lz,[[0,0],[.058,0],[.058,.005],[.046,.012],[.019,.016],[.01,.025],[.009,.31],[0,.31]],48)
  const silk=material('linen',{color:'#f6d39a'}).clone()
  silk.side=T.DoubleSide;silk.emissiveIntensity=atNight?1.32:.025
  lathe(silk,lx,.197,lz,[[.095,0],[.094,.006],[.058,.125],[.058,.129]],64)
  for(const [h,r] of [[.196,.095],[.326,.058]])lathe(brass,lx,h,lz,[[r,0],[r,.003]],64)
  const lamp=new T.PointLight(0xffbe65,atNight?.63:.13,1.32)
  lamp.position.set(lx+.042,.208,lz+.045);root.add(lamp)
  const profiles=[
    ['tumbler',-.281,.012,{}],['wine',-.145,0,{}],
    ['jar',-.01,.01,{fill:.51,liquid:query.get('drink')||'water'}],
    ['bottle',.136,-.004,{}]
  ]
  if(query.has('smoke'))profiles.push(['tumbler',.257,.019,{finish:'smoked'}])
  if(!query.has('bare'))for(const [name,x,z,opt] of profiles){
    const vessel=glassVessel(name,{...opt,contact:{angle:atNight?-.79:-2.08,power:atNight?.45:.89}})
    vessel.position.set(x,0,z);root.add(vessel)
    if(name==='tumbler')root.userData.tumbler=vessel
  }
  if(!query.has('bare'))lathe(material('cork'),.136,.272,-.004,[[0,0],[.011,0],[.012,.021],[.011,.022],[0,.022]],48)
  const panelX=query.has('smoke')?.39:.274
  for(const x of [panelX-.053,panelX+.053]){
    lathe(brass,x,0,-.145*(x-panelX),[[0,0],[.009,0],[.009,.003],[.006,.006],[.005,.014],[0,.014]],24)
    shadow(x,-.145*(x-panelX),.032)
  }
  if(!query.has('bare')){
    const pane=glassPane(.126,.172,{depth:.006,lift:.01,angle:atNight?-.79:-2.08,reach:atNight?.112:.184})
    pane.position.x=panelX;pane.rotation.y=.145;root.add(pane)
  }
  finish()
  const front=root.userData.tumbler?.children.find(o=>o.renderOrder===5)
  if(front)Object.defineProperty(report,'tile',{enumerable:true,get:()=>front.material.surfaceUniforms.footRect.value.toArray()})
  report.shapes=profiles.map(([shape])=>shape)
}
