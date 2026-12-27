// Workshop parts are modelled in a unit envelope. The pose reader applies
// the actual dimensions once. +X is the shaft and -Z is the display face.
import * as T from './vendor/three.module.min.js'
import {easedBox,joinPieces} from './masonry.js'
import {material} from './materials.js'
const pi=Math.PI,half=pi/2,X=[0,0,-half],Z=[half,0,0],Y=[0,0,0]
const alloy=0xc9c9c1,steel=0x90999b,ink=0x22292b,black=0x15191a,brite=0xe6ded0
const copper=0xc27640,brass=0xba8950,red=0xbc3623,rubber=0x282b2d,paint=0x296573
const pinColor={power:red,return:black,usb:steel,signal:brass}
const ring=(n,f)=>{for(let j=0;j<n;j++){const a=j*2*pi/n;f(Math.cos(a),Math.sin(a),a,j)}}

export function machineFinish(){
  const mat=material('steel',{color:0xffffff,scale:.17,wear:.23}).clone()
  mat.vertexColors=true;mat.roughness=.39;mat.metalness=.36
  // Machined faces reflect the room, dark elastomer and solder mask stay matte.
  const compile=mat.onBeforeCompile.bind(mat)
  mat.onBeforeCompile=q=>{
    compile(q)
    q.fragmentShader=q.fragmentShader.replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      float hardware=smoothstep(.095,.47,dot(vColor.rgb,vec3(.41,.39,.2)));
      roughnessFactor=mix(.63,roughnessFactor*.78,hardware);
      metalnessFactor=mix(.035,.74,hardware);`)
  }
  mat.customProgramCacheKey=()=> 'egg-machined-1'
  return mat
}

// Reusable lathed sections and fixings. Bake once per kind, including the
// collars behind the live plugs. No fastener gets a draw call of its own.
export function workshopPart(kind,spec){
  const bits=[]
  const put=(g,c,x,y,z,rot=Y)=>bits.push([g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(x,y,z),c])
  const box=(c,x,y,z,w,h,d,r=.012,rot)=>put(easedBox(w,h,d,r),c,x,y,z,rot)
  const cyl=(c,x,y,z,r,h,rot=Y,n=16)=>put(new T.CylinderGeometry(r,r,h,n),c,x,y,z,rot)
  const turn=(c,section,rot=Y,n=32)=>put(new T.LatheGeometry(section.map(([r,h])=>new T.Vector2(r,h)),n),c,0,0,0,rot)
  const rim=(c,x,y,z,r,t,rot=Y,n=28)=>put(new T.TorusGeometry(r,t,6,n).rotateX(half),c,x,y,z,rot)
  const bolts=(y,x=.415,z=.409)=>{
    for(const a of [-x,x])for(const b of [-z,z]){
      cyl(alloy,a,y,b,.038,.015,Y,8);cyl(ink,a,y+.008,b,.018,.004,Y,6)
    }
  }
  if(kind==='wheel'){
    turn(rubber,[[.278,-.37],[.299,-.455],[.33,-.48],[.381,-.467],[.439,-.409],[.466,-.326],[.47,.326],[.439,.409],[.381,.467],[.33,.48],[.299,.455],[.278,.37],[.278,-.37]],X,48)
    ring(34,(c,s,a,i)=>{
      for(const f of [-1,1])box(i%2?0x343638:0x303234,.214*f,.475*c,.475*s,.423,.046,.057,.007,[a,.072*f,0])
    })
    for(const f of [-1,1]){
      const x=f*.445
      rim(black,x,0,0,.391,.011,X,40);rim(steel,x,0,0,.299,.017,X,40)
      rim(0x414445,f*.473,0,0,.353,.006,X,40)
      ring(6,(c,s,a)=>{
        box(alloy,.34*f,.184*c,.184*s,.145,.229,.058,.015,[a+.13,0,0])
        cyl(ink,.448*f,.086*c,.086*s,.021,.032,X,8)
        cyl(brite,.465*f,.086*c,.086*s,.016,.015,X,6)
      })
      cyl(steel,.382*f,0,0,.122,.126,X,32)
      cyl(brass,.451*f,0,0,.063,.055,X,24)
      cyl(black,.48*f,0,0,.041,.006,X,16)
    }
    cyl(ink,0,0,0,.098,.76,X)
  }else if(kind==='axle'){
    cyl(alloy,0,0,0,.323,1,X,24)
    for(const s of [-1,1]){
      cyl(brass,s*.4,0,0,.5,.071,X)
      cyl(ink,s*.342,0,0,.381,.045,X)
    }
  }else if(kind==='motor'){
    cyl(ink,-.145,0,0,.383,.651,X,36)
    cyl(steel,-.409,0,0,.465,.157,X,32)
    cyl(paint,-.342,0,0,.48,.058,X,36)
    cyl(steel,-.121,0,0,.431,.39,X,36)
    ring(18,(c,s,a)=>box(alloy,-.12,.453*c,.453*s,.41,.07,.027,.007,[a,0,0]))
    // Slots in the end shield reveal loops of lacquered magnet wire.
    ring(12,(c,s,a,i)=>{
      box(steel,.166,.24*c,.24*s,.19,.193,.081,.012,[a,0,0])
      for(let j=0;j<3;j++){
        const r=.328+(j-1)*.035
        put(new T.TorusGeometry(.074,.014,5,14).scale(1.38,1,1),i%2?copper:0xe08d4d,.172,r*c,r*s,[a+half,0,0])
      }
    })
    for(const x of [.104,.268])rim(alloy,x,0,0,.424,.032,X,36)
    ring(6,(c,s,a)=>{
      box(steel,.274,c*.303,s*.303,.059,.241,.044,.008,[a,0,0])
      cyl(alloy,.301,c*.39,s*.39,.034,.04,X,8)
      cyl(ink,.323,c*.39,s*.39,.017,.006,X,6)
    })
    cyl(steel,.26,0,0,.204,.141,X,32)
    cyl(black,.335,0,0,.163,.021,X,32)
    rim(brass,.345,0,0,.132,.023,X)
    cyl(alloy,.415,0,0,.089,.17,X,24)
    cyl(ink,.498,0,0,.034,.004,X)
    box(ink,.44,.085,0,.117,.011,.022,.003)
    box(paint,-.052,-.461,0,.707,.075,.655)
  }else if(kind==='servo'){
    box(paint,0,-.089,0,1,.822,.982,.051)
    box(ink,0,.238,0,1,.15,1,.035);bolts(.314)
    cyl(steel,0,.352,0,.244,.087);cyl(brass,0,.447,0,.125,.106,Y,12)
    for(let i=-3;i<=3;i++)box(ink,i*.105,-.13,.492,.037,.42,.012)
  }else if(kind==='frame'){
    box(0x3f5057,0,0,0,.984,.77,.996)
    for(const x of [-.448,.448]){
      box(alloy,x,0,0,.1,.99,1)
      box(ink,x,.498,0,.046,.004,.98)
      for(let i=-4;i<=4;i++)cyl(black,x,.499,i*.109,.019,.002)
    }
    for(let i=-3;i<=3;i++)box(steel,i*.11,.403,0,.033,.058,.981)
  }else if(kind==='battery'){
    box(0x89887c,0,-.092,0,.968,.81,.969,.049)
    for(const f of [-1,1]){
      for(let j=-5;j<=5;j++)box(0xb8b5a4,j*.081,-.087,f*.478,.069,.656,.036,.014)
      box(ink,f*.422,-.076,0,.046,.755,.998)
    }
    box(black,0,-.448,0,.991,.104,1,.023)
    box(rubber,0,.313,0,1,.21,1,.039);box(black,0,.231,0,1,.042,1)
    box(0x454847,0,.422,0,.251,.027,.72)
    for(const s of [-1,1]){
      const c=s<0?red:ink
      cyl(c,s*.28,.444,0,.131,.059,Y,24)
      cyl(alloy,s*.28,.473,0,.084,.031,Y,8)
      box(brite,s*.28,.427,.269,.093,.012,.02)
      if(s<0)box(brite,s*.28,.427,.269,.013,.012,.137)
    }
  }else if(['chip','receiver','transmitter','tilt'].includes(kind)){
    box(0x145242,0,-.414,0,1,.17,1,.017)
    box(0x227453,0,-.322,0,.989,.021,.99)
    bolts(-.303,.44,.425)
    box(ink,0,-.174,0,.395,.251,.442,.019)
    cyl(steel,-.144,-.044,-.16,.021,.012)
    for(const s of [-1,1])for(let i=-3;i<=3;i++){
      const u=i*.05
      box(alloy,s*.216,-.201,u,.048,.126,.022,.004)
      box(alloy,s*.249,-.28,u,.091,.053,.022,.003)
      box(0xb59846,s*.339,-.308,u,.1,.015,.01,.001)
      box(brass,u,-.275,s*.262,.019,.056,.085,.003)
      if(i%2){
        box(0xbb8e56,u,-.24,s*.36,.062,.103,.057,.004)
        for(const dx of [-.031,.031])box(alloy,u+dx,-.24,s*.36,.014,.109,.058,.002)
      }
    }
    for(const s of [-1,1]){
      cyl(black,.36*s,-.081,.227*s,.078,.456)
      cyl(alloy,.36*s,.155,.227*s,.074,.022)
      box(steel,.36*s,.168,.227*s,.119,.007,.012)
    }
    if(kind==='receiver'||kind==='transmitter')for(let i=0;i<4;i++)box(brass,0,-.278,-.45+.031*i,.34,.023,.016)
  }else if(kind.startsWith('usb')){
    if(kind==='usbCable'){
      // Anisotropic part scaling needs a shallow bend and horizontal ends.
      const curve=new T.CatmullRomCurve3([[-.237,0,0],[-.16,0,0],[0,-.269,.056],[.16,0,0],[.237,0,0]].map(v=>new T.Vector3(...v)))
      const tube=new T.TubeGeometry(curve,24,.018,10),p=tube.attributes.position
      for(let i=0;i<p.count;i++){
        const core=curve.getPointAt(Math.floor(i/11)/24)
        p.setXYZ(i,p.getX(i),core.y+(p.getY(i)-core.y)*6,core.z+(p.getZ(i)-core.z)*6)
      }
      tube.computeVertexNormals();put(tube,rubber,0,0,0)
      for(const s of [-1,1])for(let j=0;j<4;j++)cyl(ink,s*(.164+j*.016),0,0,.122+j*.019,.014,X)
    }
    else{
      box(paint,-.158,0,0,.684,.98,.99,.074)
      for(let i=0;i<4;i++)box(ink,-.386+.066*i,.492,0,.03,.016,.69)
    }
    for(const s of kind==='usbCable'?[-1,1]:[1]){
      box(ink,s*.295,0,0,.176,1,1,.042)
      box(alloy,s*.429,0,0,.137,.648,.779)
      box(black,s*.496,0,0,.007,.414,.56)
      for(const z of [-.168,.168])box(ink,.44*s,.329,z,.06,.015,.104)
    }
  }else if(kind==='screen'){
    box(rubber,0,0,.026,1,1,.947,.043)
    box(steel,0,0,-.436,.986,.965,.098,.026);box(black,0,0,-.472,.972,.937,.056)
    for(let j=0;j<11;j++)box(black,-.29+j*.058,-.275,.496,.027,.214,.008)
  }else if(kind==='speaker'){
    box(rubber,0,-.108,0,1,.784,1,.053)
    turn(ink,[[0,.44],[.165,.447],[.235,.355],[.344,.46],[.409,.436],[.449,.314],[.44,.264]])
    rim(alloy,0,.404,0,.423,.021);rim(black,0,.444,0,.348,.044)
    put(new T.SphereGeometry(.17,20,10).scale(1,.42,1),0x474c4e,0,.424,0);bolts(.29)
  }else if(kind==='distance'){
    box(paint,0,0,.263,1,1,.474,.041)
    for(const x of [-.235,.235]){
      cyl(steel,x,0,-.228,.211,.5,Z,28)
      cyl(black,x,0,-.477,.184,.019,Z)
      rim(alloy,x,0,-.481,.194,.014,Z)
      for(let j=-2;j<=2;j++)box(steel,x,j*.056,-.491,.274,.011,.009)
    }
  }else{
    const low=['lever','joystick','lamp'].includes(kind),h=low?.29:.594,y=h-.5
    box(ink,0,-.444,0,1,.112,1,.028)
    box(kind==='lever'?0xe89b24:paint,0,h/2-.456,0,.97,h-.041,.971,.048)
    box(steel,0,y-.025,0,.985,.054,.98,.023);bolts(y+.009,.394,.382)
    if(kind==='slider'){
      box(ink,0,.122,0,.882,.063,.208)
      for(let j=-4;j<=4;j++)box(brite,j*.088,.106,-.204,.016,.014,.093)
    }else{
      cyl(black,0,y+.04,0,.375,.078,Y,32)
      cyl(alloy,0,y+.093,0,.332,.046,Y,32)
      if(kind==='lamp'){
        for(const v of [-.035,.243,.369])rim(brass,0,v,0,v>.33?.24:.343,.019)
        ring(8,(c,s)=>cyl(0x66523b,c*.327,.089,s*.327,.013,.42))
        cyl(brass,0,.392,0,.242,.036,Y,24)
        cyl(ink,0,.425,0,.196,.032,Y,24)
      }else if(low){
        for(let j=0;j<4;j++)cyl(rubber,0,-.073+j*.037,0,.248-j*.039,.04,Y,24)
      }
    }
  }
  for(const port of Object.values(spec.ports)){
    if(['shaft','mount','usb'].includes(port.type))continue
    const [x,y,z]=port.at.map((v,i)=>v/spec.size[i]),vertical=!!port.axis[1],c=pinColor[port.type]
    if(vertical){
      const bottom=kind==='battery'?.448:kind==='motor'?.351:kind==='servo'?.31:kind==='button'||kind==='slider'?.1:-.26
      cyl(ink,x,(bottom+y)/2,z,.057,y-bottom)
      cyl(c,x,y-.069,z,.077,.094,Y,12)
      cyl(alloy,x,y-.018,z,.042,.036,Y,8)
    }else{
      box(ink,x,-.061,z*.885,.113,.54,.109)
      cyl(brass,x,y,z*.962,.044,.038,Z,12)
    }
  }
  return joinPieces(bits)
}
