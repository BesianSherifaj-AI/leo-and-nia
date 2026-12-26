import * as T from './vendor/three.module.min.js'
import {material} from './materials.js'
import {solids,tops} from './places.js'
import {workshop,group,wood,dark,brass} from './joinery-parts.js'

const PI=Math.PI
// The counter faces into the room, with local +X pointing towards the porch.
const burner=-.356, depth=.023
const ingredients={
  apple:0xe6d193,orange:0xeb9338,tomato:0xba371d,pumpkin:0xef982a,carrot:0xdc6f21,
  potato:0xdcb97f,onion:0xebdfc8,corn:0xe9bd4e,basil:0x477635,strawberry:0xbb3a36,
  lavender:0x9886aa,sunflower:0xd5b773,tulip:0x728a45,salt:0xebe9da,sugar:0xe4d7aa,pepper:0x42362e
}
const browned={'raw':0,'still hard':.09,'done just right':.29,'overcooked':.59,'burnt':.98}

function contents(pot,keep){
  const broth=new T.Mesh(keep(new T.CylinderGeometry(.118,.118,.009,32)),keep(new T.MeshStandardMaterial({roughness:.16})))
  const capacity=32
  const bits=new T.InstancedMesh(keep(new T.IcosahedronGeometry(1,1)),keep(new T.MeshStandardMaterial({roughness:.36})),capacity)
  // The pieces fit inside the enamel liner at all times, including after refills.
  keep(bits)
  bits.boundingSphere=new T.Sphere(new T.Vector3(0,.097,0),.145)
  bits.count=0
  broth.position.y=.03
  bits.visible=broth.visible=false
  pot.add(bits,broth)
  const pose=new T.Object3D(),tint=new T.Color(),toast=new T.Color(0x27180e)
  let key=''
  function fill(q){
    const next=q ? q.state+'/'+(q.parts||[]).join('/') : ''
    if(key===next)return
    key=next
    bits.visible=broth.visible=false
    bits.count=0
    if(!q)return
    const parts=q.parts||[],solid=parts.filter(p=>p!=='water'),wet=parts.includes('water')
    const char=browned[q.state]??0,height=q.state==='burnt'?.046:wet?.112:.091
    broth.visible=wet&&q.state!=='burnt'
    broth.position.y=height-.005
    broth.material.color.setHex(solid.length?ingredients[solid[0]]??0xd39b4d:0xa5b2aa).lerp(toast,char)
    if(solid.length)broth.material.color.multiplyScalar(.53)
    if(!solid.length)return
    bits.visible=true
    bits.count=capacity
    for(let i=0;i<bits.count;i++){
      const part=solid[i%solid.length],d=.094*Math.sqrt(i/bits.count),a=i*2.4
      const size=['salt','sugar','pepper'].includes(part)?.005:part==='corn'?.011:.021
      pose.position.set(Math.sin(a)*d,height+(wet?-.006:0)+.006*Math.sin(i*3.1),Math.cos(a)*d)
      pose.scale.set(size*(.76+.2*Math.cos(i)),size*(part==='basil'?.2:.61),size*1.13)
      pose.rotation.set(i*.45,a,a*.39)
      pose.updateMatrix()
      bits.setMatrixAt(i,pose.matrix)
      bits.setColorAt(i,tint.setHex(ingredients[part]??0xd7bc83).lerp(toast,char).multiplyScalar(.79+.21*Math.sin(i)))
    }
    bits.instanceMatrix.needsUpdate=bits.instanceColor.needsUpdate=true
  }
  return {broth,bits,fill}
}

export function makeKitchen(root,keep){
  const {box,rod,lathe,pipe,add,finish}=workshop(root,keep)
  const oak=wood(),iron=dark(),metal=brass(),steel=material('steel',{color:0xc0beb6})
  const stone=material('marble',{color:0xd0c6b1,scale:.9}),nut=material('walnut',{wear:.19})
  const {top,x,z}=solids.kitchen,board=tops.kitchen
  // Recessed plinth and shadow gaps around inset doors and drawer fronts.
  box(nut,0,.052,0,1.092,.104,.456,.005)
  box(nut,0,.395,-.015,1.154,.591,.483,.005)
  box(nut,0,.779,-.015,.441,.19,.483)
  for(const side of [-1,1]){
    box(oak,side*.572,.491,-.009,.029,.774,.524,.004)
    box(oak,0,.49,side*.246,1.13,.764,.022,.002)
  }
  for(let i=-1;i<=1;i++){
    const u=i*.377
    for(let j=0;j<(i===0?3:1);j++){
      const y=i===0?.236+j*.254:.49,h=i===0?.247:.754
      box(oak,u,y,.262,.371,h,.024,.004)
      // A framed panel with a shallow reveal around the field.
      if(i!==0){
        for(const sign of [-1,1]){
          box(oak,u+sign*.166,y,.277,.039,h,.01,.003)
          box(oak,u,y+sign*.356,.277,.294,.042,.01,.003)
        }
      }
      const pull=y+h*.5-.069
      for(const sign of [-1,1])rod(metal,[u+.061*sign,pull,.273],[u+.061*sign,pull,.306],.006)
      rod(metal,[u-.083,pull,.306],[u+.083,pull,.306],.007)
    }
  }
  // Stone surrounds a true open sink. Water can be seen down to the strainer.
  box(stone,-.1825,top-.022,0,.835,.044,.56,.003)
  box(stone,.5725,top-.022,0,.055,.044,.56,.003)
  for(const side of [-1,1]){
    box(stone,.39,top-.022,side*.225,.31,.044,.11,.003)
    box(steel,.39+side*.151,.843,0,.01,.161,.343,.003)
    box(steel,.39,.843,side*.166,.308,.161,.01,.003)
    box(steel,.39+side*.156,.921,0,.026,.006,.365,.002)
    box(steel,.39,.921,side*.17,.29,.006,.025,.002)
  }
  box(steel,.39,.765,0,.303,.015,.331,.004)
  rod(iron,[.39,.772,0],[.39,.774,0],.032,.032,20)
  for(let i=-2;i<=2;i++)rod(steel,[.39+i*.009,.775,-.025],[.39+i*.009,.775,.025],.002)
  rod(metal,[.39,top,-.223],[.39,1.016,-.223],.024,.022,20)
  pipe(metal,[[.39,.991,-.223],[.39,1.165,-.223],[.39,1.232,-.199],[.39,1.259,-.123],[.39,1.231,-.046],[.39,1.174,-.029]],.013,24)
  rod(metal,[.39,1.185,-.029],[.39,1.153,-.029],.017)
  rod(metal,[.39,.981,-.223],[.43,.981,-.223],.014)
  rod(metal,[.427,.981,-.223],[.427,1.041,-.184],.006)
  box(oak,x-board.x,(top+board.top)*.5,z-board.z,board.rx*2,board.top-top,board.rz*2,.005)
  for(const side of [-1,1])box(nut,x-board.x+side*.147,.938,0,.005,.0041,.415)
  // Flush black hob, concentric heating element and physical control.
  box(material('tile',{color:0x232324}),burner,.928,0,.39,.016,.474,.007)
  for(const r of [.113,.146])add(steel,new T.TorusGeometry(r,.0016,4,48).rotateX(PI/2),burner,.937,depth)
  rod(steel,[burner,.936,.2],[burner,.953,.2],.024,.021,20)
  box(iron,burner,.954,.189,.002,.002,.014)
  // Salt and pepper mills sit on the back strip, clear of the cutting surface.
  for(const [u,h,finish] of [[-.092,.166,nut],[.013,.116,oak]]){
    lathe(finish,u,top,-.245,[[.028,0],[.032,.005],[.033,.02],[.023,.051],[.018,h*.63],[.03,h*.74],[.028,h*.78],[.032,h*.84],[.028,h*.94],[.015,h],[0,h]],16)
    rod(metal,[u,top+h,-.245],[u,top+h+.006,-.245],.008)
  }
  finish()
  const pot=group(root,burner,.936,depth),vessel=workshop(pot,keep)
  const enamel=material('tile',{color:0x31564f}),liner=material('tile',{color:0xd8cca9})
  vessel.lathe(enamel,0,0,0,[[0,0],[.1,0],[.113,.005],[.123,.018],[.126,.047],[.127,.143],[.13,.15],[.128,.154],[.119,.154]],40)
  vessel.lathe(liner,0,0,0,[[.12,.154],[.119,.044],[.111,.024],[.103,.018],[0,.018]],40)
  vessel.add(iron,new T.TorusGeometry(.124,.005,6,40).rotateX(PI/2),0,.154,0)
  for(const sign of [-1,1]){
    vessel.pipe(enamel,[[sign*.119,.121,-.046],[sign*.164,.123,-.039],[sign*.171,.123,0],[sign*.164,.123,.039],[sign*.119,.121,.046]],.009,10)
  }
  vessel.finish()
  const flame=new T.Mesh(keep(new T.TorusGeometry(.138,.004,5,48)),keep(new T.MeshBasicMaterial({color:0xe85224})))
  flame.rotation.x=PI/2
  flame.position.set(burner,.94,depth)
  flame.visible=false
  root.add(flame)
  return {pot,flame,...contents(pot,keep)}
}
