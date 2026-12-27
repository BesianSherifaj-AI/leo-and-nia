// These share the workshop's single draw per housing. All lathed shafts turn on X.
import * as T from './vendor/three.module.min.js'
import {easedBox,joinPieces} from './masonry.js'
import {workshopPart} from './machineview.js'
const pi=Math.PI,tau=2*pi,X=[0,0,-pi/2],Z=[pi/2,0,0]
const steel=0xb8c1c6,rim=0xeee7d6,brass=0xc89548,bronze=0x916339,ink=0x232a2d,teal=0x24606a,blue=0x204c74,red=0xad3825
const family={smallMotor:'motor',tyre:'wheel',geared:'motor',generator:'motor',stepper:'motor',segments:'screen',pixels:'screen',bulb:'lamp',
  remote:'joystick',dimmer:'slider',switch:'lever',buzzer:'speaker',lead:'usbCable',plug:'usbPlug',relay:'chip',gps:'receiver',
  counter:'chip',memory:'chip',clock:'chip'}
export const housing=k=>family[k]||k
const ring=(n,f)=>{for(let i=0;i<n;i++){const a=tau*i/n;f(Math.cos(a),Math.sin(a),a,i)}}
function blade(){
  // Twist falls off towards the tip. Closed sections give both sides a highlight.
  const g=new T.BufferGeometry(),v=[],ix=[],n=12
  const steps=24
  for(let i=0;i<=steps;i++){
    const u=.5-.5*Math.cos(i*pi/steps),r=.064+.426*u,w=.021*(1-u)+.112*Math.sin(pi*u**1.6)**.51,t=.64-.4*u
    ring(n,(c,s)=>{
      v.push(w*c*t*5.8+.042*s,r,.071*u*u+w*c)
      if(i){const a=v.length/3-1,b=a%n===n-1?a+1-n:a+1;ix.push(a,b-n,b,b-n,a,a-n)}
    })
  }
  for(let j=1;j<n-1;j++)ix.push(0,j+1,j,steps*n,steps*n+j,steps*n+j+1)
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(ix);g.computeVertexNormals()
  return g
}
function toothWheel(n,saw){
  const s=new T.Shape()
  ring(n,(_,__,a,i)=>{
    for(const [f,r] of (saw?[[0,.442],[.75,.5],[.82,.448]]:[[0,.429],[.19,.433],[.3,.473],[.42,.493],[.65,.493],[.77,.473],[.89,.433]])){
      const t=a+tau*f/n
      s[!i&&!f?'moveTo':'lineTo'](r*Math.cos(t),r*Math.sin(t))
    }
  })
  s.closePath()
  const bore=new T.Path();bore.absarc(0,0,.09,0,tau,true);s.holes.push(bore)
  return new T.ExtrudeGeometry(s,{depth:saw?.06:.38,bevelEnabled:!saw,bevelThickness:.02,bevelSize:.005,bevelSegments:1}).center().rotateY(pi/2)
}
export function model(kind,spec){
  const bits=[]
  const put=(g,c,x=0,y=0,z=0,rot=[0,0,0])=>bits.push([g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(x,y,z),c])
  const box=(c,x,y,z,w,h,d,r=.012,rot)=>put(r?easedBox(w,h,d,r):new T.BoxGeometry(w,h,d),c,x,y,z,rot)
  const cyl=(c,x,y,z,r,h,rot=X,n=32)=>put(new T.CylinderGeometry(r,r,h,n),c,x,y,z,rot)
  const tor=(c,x,r,t)=>put(new T.TorusGeometry(r,t,8,40).rotateY(pi/2),c,x)
  const bush=(c,x,lo,hi,w)=>{
    const d=w/2,b=Math.min(.012,(hi-lo)/3,d/2)
    const a=[[lo,-d+b],[lo+b,-d],[hi-b,-d],[hi,-d+b],[hi,d-b],[hi-b,d],[lo+b,d],[lo,d-b],[lo,-d+b]]
    put(new T.LatheGeometry(a.map(p=>new T.Vector2(...p)),40),c,x,0,0,X)
  }
  const fasten=(x,r,n=6)=>ring(n,(c,s)=>{
    cyl(steel,x,c*r,s*r,.031,.034,X,8);cyl(ink,x+Math.sign(x)*.018,c*r,s*r,.015,.003,X,6)
  })
  const line=(points,r,c)=>put(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))),Math.max(24,points.length),r,8),c)
  if(kind==='smallMotor'){
    // A pressed can with open windows around both ends of the armature.
    cyl(ink,-.096,0,0,.335,.706)
    for(let i=0;i<4;i++){
      const x=[-.445,-.253,.063,.251][i]
      cyl(steel,x,0,0,.483,[.058,.099,.1,.054][i],X,48)
    }
    cyl(0xb5b5ad,-.102,0,0,.484,.266,X,48)
    for(const x of [-.359,.16]){
      ring(8,(_,__,a)=>{
        put(new T.CylinderGeometry(.48,.48,.164,6,1,true,a,.484),steel,x,0,0,X)
      })
      ring(8,(c,s,a)=>{
        for(let j=0;j<3;j++){
          const u=a+.545+j*.078
          put(new T.TorusGeometry(.083,.012,6,16).scale(.74,1,1),j===1?0xbf7444:0x9a5129,x,.359*Math.cos(u),.359*Math.sin(u),[u,0,0])
        }
      })
    }
    bush(steel,.264,.082,.474,.054);tor(rim,.286,.445,.009)
    for(let i=0;i<8;i++){
      const a=i*pi/4,x=.259*Math.cos(a),y=.259*Math.sin(a)
      cyl(ink,.293,x,y,.046,.009,X,16)
    }
    fasten(.29,.381,4)
    bush(steel,.302,.053,.153,.064);tor(bronze,.337,.089,.012)
    cyl(steel,.407,0,0,.059,.186);cyl(ink,.5,0,0,.031,.003)
    for(const f of [-1,1])box(brass,-.48,f*.3,0,.04,.073,.15)
  }else if(kind==='voltmeter'){
    box(teal,0,.029,.03,.99,.931,.92,.068)
    box(ink,0,.095,-.415,.885,.59,.107,.037)
    box(steel,0,.095,-.462,.843,.54,.045,.023)
    box(0xfff7db,0,.094,-.487,.792,.482,.017)
    for(let i=-12;i<=12;i++){
      const a=i*.051
      box(ink,.555*Math.sin(a),-.277+.555*Math.cos(a),-.497,i%4?.005:.01,i%4?.029:.064,.005,0,[0,0,-a])
    }
    cyl(brass,0,-.105,-.497,.056,.009,Z)
    box(bronze,0,-.136,-.498,.215,.034,.01,.004)
    for(const f of [-1,1]){
      for(const h of [-.382,.424]){
        cyl(steel,.419*f,h,-.437,.031,.025,Z,12)
        box(ink,.419*f,h,-.453,.037,.008,.005,0,[0,0,.67*f])
      }
      for(const z of [-.31,.31])cyl(ink,.371*f,-.456,z,.072,.079,[0,0,0])
      cyl(ink,.218*f,-.33,-.455,.091,.064,Z)
      cyl(f<0?red:ink,.218*f,-.33,-.483,.072,.036,Z,16)
      cyl(brass,.218*f,-.33,-.501,.042,.005,Z)
      cyl(ink,.218*f,-.33,-.504,.029,.004,Z)
    }
  }else if(['propeller','rotor','windWheel','fan'].includes(kind)){
    const count={rotor:2,fan:6}[kind]||3
    ring(count,(c,s,a)=>put(blade(),0x35393e,0,0,0,[a+.18,0,0]))
    bush(steel,0,.042,.122,.73)
    for(const f of [-1,1]){
      bush(rim,.38*f,.044,.112,.09);tor(ink,.43*f,.05,.006)
      fasten(.439*f,.081,3)
    }
    if(kind==='fan'){tor(ink,0,.476,.024);for(let i=1;i<5;i++)tor(steel,.43,.092*i,.006)}
  }else if(kind==='gear'||kind==='saw'){
    const saw=kind==='saw'
    put(toothWheel(saw?42:34,saw),saw?steel:brass)
    bush(saw?ink:brass,0,.084,.166,.97)
    bush(0x584531,0,.078,.083,.964)
    box(ink,.32,.163,0,.089,.017,.049,.004)
    cyl(ink,.31,.176,0,.028,.029,[0,0,0],6)
    for(const f of [-1,1]){
      if(!saw){tor(0xe9b968,.21*f,.39,.002);bush(0xd9a95b,.222*f,.128,.228,.049)}
      tor(bronze,.481*f,.094,.007)
    }
    if(saw)put(new T.CylinderGeometry(.5,.5,.37,32,1,false,-pi/2,pi).rotateZ(-pi/2).rotateX(-pi/2),teal)
  }else if(kind==='bearing'){
    bush(steel,0,.22,.296,.94);bush(steel,0,.421,.499,.94)
    for(const r of [.238,.279,.437,.483])for(const f of [-1,1])tor(rim,.466*f,r,.005)
    bush(ink,0,.296,.421,.03)
    ring(15,(c,s)=>put(new T.SphereGeometry(.062,16,10).scale(4.9,1,1),steel,0,.358*c,.358*s))
    tor(bronze,0,.363,.014)
  }else if(kind==='spring'){
    const points=Array.from({length:181},(_,i)=>new T.Vector3(Math.max(-.48,Math.min(.48,(i-90)/151)),.407*Math.cos(i*pi/10),.407*Math.sin(i*pi/10)))
    const coil=new T.TubeGeometry(new T.CatmullRomCurve3(points),180,.052,10)
    const v=coil.attributes.position
    for(let i=0;i<v.count;i++){
      const axis=points[Math.floor(i/11)].x
      v.setX(i,axis+(v.getX(i)-axis)*.4)
    }
    coil.computeVertexNormals();put(coil,steel)
  }else if(kind==='solar'){
    box(steel,0,0,0,1,.95,1,.018);box(0x82919a,0,.47,0,.957,.034,.954,0)
    for(let i=0;i<6;i++)for(let j=0;j<5;j++)box((i+j)%3?0x182945:0x1c3051,.158*(i-2.5),.49,.189*(j-2),.153,.019,.183,.005)
    for(let i=-22;i<=22;i++)box(0x4a5971,i*.021,.5,0,.0012,.001,.94,0)
  }else if(kind==='pump'||kind==='tank'||kind==='pipe'||kind==='valve'||kind==='sprinkler'||kind==='tap'){
    const pump=kind==='pump',tank=kind==='tank',r=pump?.35:tank?.467:kind==='pipe'?.27:.3
    cyl(tank?0xb8cbce:pump?blue:bronze,0,0,pump?.086:0,r,tank?.97:pump?.55:.76,Z)
    if(pump){
      cyl(bronze,0,0,-.257,.317,.17,Z,12)
      cyl(0xa67438,0,0,-.327,.332,.033,Z,24)
      cyl(0xb68751,0,0,-.346,.239,.022,Z,36)
      cyl(0x75512e,0,0,-.354,.166,.018,Z,24)
      cyl(brass,0,0,-.365,.139,.024,Z,8)
      cyl(brass,0,.284,-.258,.109,.106,[0,0,0],8)
      for(const upright of [true,false]){
        const g=new T.LatheGeometry([[.053,-.078],[.071,-.078],[.071,.073],[.053,.073],[.053,-.078]].map(x=>new T.Vector2(...x)),24)
        put(g,brass,0,upright?.42:0,upright?-.257:-.423,upright?[0,0,0]:Z)
      }
      for(let i=0;i<3;i++){
        cyl(brass,0,0,-.359-i*.045,.095-i*.006,.019,Z)
        cyl(brass,0,.353+i*.049,-.257,.085,.017,[0,0,0])
      }
      cyl(ink,0,.461,-.257,.051,.006,[0,0,0])
    }
    for(const f of [-1,1]){
      if(pump&&f<0){
        cyl(steel,0,0,-.165,.366,.051,Z);cyl(ink,0,0,-.461,.051,.008,Z)
        continue
      }
      cyl(steel,0,0,.316*f,r+.025,.047,Z)
      cyl(brass,0,0,.413*f,.186,.134,Z,8);cyl(ink,0,0,.482*f,.122,.036,Z)
      cyl(brass,0,0,.49*f,.146,.014,Z)
      cyl(ink,0,0,.499*f,.098,.003,Z)
    }
    if(pump||kind==='valve'){
      ring(16,(c,s,a)=>box(pump?blue:brass,.384*c,.384*s,.089,.125,.027,.45,.01,[0,0,a]))
      ring(6,(c,s)=>{cyl(steel,.277*c,.277*s,-.356,.044,.047,Z,8);cyl(ink,.277*c,.277*s,-.381,.023,.007,Z,6)})
      box(blue,0,-.45,.048,.692,.08,.603,.016)
      for(const x of [-.303,.303])for(const z of [-.202,.296])cyl(steel,x,-.393,z,.035,.048,[0,0,0],6)
      box(kind==='valve'?red:blue,0,.381,.017,.507,.208,.288,.035)
    }else if(kind==='sprinkler'||kind==='tap'){
      cyl(brass,0,.24,0,.121,.44,[0,0,0]);cyl(teal,0,.412,0,.33,.097,[0,0,0])
    }
  }else if(['winch','pulley','waterWheel'].includes(kind)){
    cyl(ink,0,0,0,.327,.78)
    for(let i=-5;i<=5;i++)tor(kind==='winch'?steel:bronze,i*.062,.312,.03)
    for(const f of [-1,1]){bush(teal,.4*f,.08,.47,.087);fasten(.46*f,.186)}
    if(kind==='waterWheel')ring(12,(c,s,a)=>box(steel,0,.406*c,.406*s,.77,.163,.025,.01,[a+.31,0,0]))
  }else if(['belt','chain','conveyor'].includes(kind)){
    for(const f of [-1,1]){
      cyl(steel,0,0,.24*f,.225,.94);cyl(brass,0,0,.24*f,.08,1)
      box(ink,0,.234*f,0,.95,.034,.53)
      if(kind==='chain')for(let j=-4;j<=4;j++)box(steel,0,.252*f,j*.057,.98,.037,.042,.01)
    }
  }else if(['slide','damper','electricPiston','airPiston','waterPiston','drill','arm','hinge','gripper'].includes(kind)){
    cyl(steel,0,0,0,.183,1);cyl(teal,-.18,0,0,.388,.604)
    for(const x of [-.46,.089])cyl(brass,x,0,0,.42,.078)
    if(kind==='gripper')for(const f of [-1,1])box(ink,.26,0,f*.32,.45,.78,.11)
    if(kind==='drill')for(let i=0;i<7;i++)tor(ink,.16+i*.045,.18,.021)
  }else if(kind==='hook'){
    line([[0,.45,0],[0,.1,0],[0,-.21,.27],[0,-.41,0],[0,-.26,-.29],[0,-.07,-.27]],.082,brass)
  }else if(kind==='balloon'||kind==='float'||kind==='parachute'){
    const canopy=kind==='parachute'
    put(new T.SphereGeometry(.5,32,16,0,tau,0,canopy?pi/2:pi),canopy?0xca793a:0xe5d9b5)
    if(canopy)ring(8,(c,s)=>line([[.49*c,0,.49*s],[0,-.49,0]],.004,ink))
  }else if(kind==='wing'||kind==='keel'){
    put(new T.SphereGeometry(.5,24,12),steel)
    box(teal,0,0,.29,.85,.25,.041)
  }else if(kind==='antenna'){
    cyl(ink,0,0,0,.174,1,[0,0,0]);cyl(brass,0,-.405,0,.46,.17,[0,0,0],8)
  }else if(kind==='fuse'){
    cyl(0x9aa9a3,0,0,0,.265,.81)
    for(const f of [-1,1])cyl(steel,f*.39,0,0,.334,.212)
  }else if(['strip','neon','signal','spot','laser'].includes(kind)){
    box(ink,0,0,.084,.99,.99,.82,.055)
    if(kind==='spot'||kind==='laser')cyl(steel,0,0,-.361,.47,.23,Z)
  }else if(kind==='hopper'||kind==='printerHead'){
    put(new T.CylinderGeometry(.49,.083,.76,12),steel,0,.117)
    cyl(brass,0,-.37,0,.116,.26,[0,0,0])
  }else if(['camera','microphone','movement','colour','light','weight','touch','temperature','water','magnet','heater','cooler','breadboard'].includes(kind)){
    box(ink,0,-.423,.135,1,.142,.724,.028)
    box(kind==='heater'?bronze:teal,0,.031,.143,.982,.815,.71,.036)
    if(kind==='breadboard'){
      box(rim,0,.45,0,1,.09,1)
      for(let j=-4;j<=4;j++)for(let k=-3;k<=3;k++)box(ink,j*.098,.498,k*.124,.036,.003,.052,0)
    }else{
      box(steel,0,0,-.236,.94,.854,.073,.036)
      for(const x of [-.399,.399])for(const y of [-.356,.356])cyl(ink,x,y,-.281,.029,.026,Z,8)
      cyl(ink,0,0,-.349,.331,.21,Z);cyl(steel,0,0,-.455,.292,.052,Z)
      cyl(kind==='temperature'?red:0x102639,0,0,-.483,.235,.027,Z)
      if(['camera','colour','light','movement'].includes(kind))cyl(0x527584,-.064,.074,-.498,.063,.004,Z)
      else for(let j=-2;j<=2;j++)box(steel,j*.066,0,-.493,.026,.341,.013,0)
    }
  }else return workshopPart(housing(kind),spec)
  for(const [name,port] of Object.entries(spec.ports)){
    if(kind==='solar'||kind==='voltmeter'||kind==='smallMotor')continue
    const [x,y,z]=port.at.map((v,i)=>v/spec.size[i])
    if(port.type==='power'||port.type==='return'){
      cyl(port.type==='power'?red:ink,x,.417,z,.059,.122,[0,0,0],12);cyl(steel,x,.487,z,.032,.025,[0,0,0],8)
    }else if(port.type==='signal')cyl(brass,x,y,z*.86,.036,.139,Z,12)
  }
  return joinPieces(bits)
}
