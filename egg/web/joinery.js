import {pivot,corner,slant,eyecup} from './eyepiece.js'
import * as T from './vendor/three.module.min.js'
import {pots,surfaces} from './places.js'
import {material} from './materials.js'
import {group,workshop,wood,dark,brass} from './joinery-parts.js'

const PI=Math.PI

export function createFittings({scene,make:{keep,contact}}){
  const bench=group(scene),table=group(scene),plants=group(scene)
  const oak=wood(),iron=dark(),walnut=material('walnut',{wear:.12})
  {
    const {box,rod,finish}=workshop(bench,keep),{x,z,rx,rz,top}=surfaces.bench
    for(const side of [-1,1])for(const u of [x-(rx-.045),x+(rx-.045)]){
      const z1=z+side*.301
      rod(iron,[u,top-.003,z1],[u,top,z1],.008,.007,6)
    }
    // Breadboard ends and a through-tenon stretcher under the slatted seat.
    for(const side of [-1,1]){
      const u=x+side*.73
      for(const sign of [-1,1]){
        rod(walnut,[u,.01,z+sign*.278],[u,.432,z+sign*.196],.037,.047)
        rod(iron,[u,0,z+sign*.276],[u,.031,z+sign*.276],.038,.039)
      }
      box(walnut,u,.408,z,.115,.068,.682,.009)
      box(walnut,u,.153,z,.074,.074,.545,.005)
      box(oak,u+side*.044,.153,z,.045,.045,.078,.003)
      box(oak,x+side*(rx-.044),top-.032,z,.088,.064,rz*2,.006)
      contact(bench,u,z,.55,1.3)
    }
    box(oak,x,.153,z,1.48,.065,.081,.004)
    for(let j=-2;j<=2;j++)box(oak,x,top-.032,z+j*.151,2*rx-.179,.064,.146,.006)
    finish()
  }
  {
    const {box,rod,finish}=workshop(table,keep),{x,z,rx,rz,top}=surfaces.table
    // The top is continuous under the creative grid. The shadow line is below it.
    box(oak,x,top-.024,z,rx*2,.048,rz*2,.01)
    box(walnut,x,.724,z,1.79,.016,.89,.006)
    for(const side of [-1,1]){
      box(oak,x,.676,z+.368*side,1.63,.089,.041,.005)
      box(oak,x+.807*side,.676,z,.041,.089,.732,.005)
      for(const sign of [-1,1]){
        const u=x+side*.81,v=z+sign*.37
        rod(walnut,[u,.019,v],[u,.72,v],.031,.053,18)
        rod(brass(),[u,0,v],[u,.042,v],.032,.033,18)
        rod(brass(),[u,.621,v],[u,.636,v],.052,.052,18)
        contact(table,u,v,.52,.48)
      }
    }
    finish()
  }
  oliveTrees(plants,keep,contact)
  return {bench,table,plants}
}

// A folded blade has different light on either side of its midrib. Gradients
// within the canopy leave the outermost leaves paler than the sheltered ones.
function oliveTrees(plants,keep,contact){
  const {lathe,rod,add,finish}=workshop(plants,keep)
  const clay=material('plaster',{color:0xb97951,scale:.47}),soil=material('soil',{color:0x493325})
  const bark=material('walnut',{color:0x71513b,scale:.63})
  const leaves=keep(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.64}))
  const positions=[],colors=[],indices=[],tint=new T.Color()
  const palette=[0x52663b,0x697948,0x88905a,0x92a16e,0x485d38,0x77834c]
  let seed=1257
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function leaf(x,y,z,angle,size,tilt){
    const i=positions.length/3,c=Math.cos(angle),s=Math.sin(angle)
    const w=size*(.124+.052*rand()),twist=(rand()-.5)*w*1.57
    // A short base fans out to a curved shoulder, tapering at the tip.
    function along(t,k){
      positions.push(x+c*size*t-s*w*k,y+tilt*t+.006*Math.sin(Math.PI*t)+twist*k,z+s*size*t+c*w*k)
    }
    along(.01,.26);along(.46,1);along(1,0);along(.46,-1);along(.01,-.26)
    indices.push(i,i+3,i+1, i+1,i+3,i+2, i,i+4,i+3)
    tint.setHex(palette[Math.floor(rand()*palette.length)])
    for(const k of [.71,1.08,1.19,.83,.63])colors.push(tint.r*k,tint.g*k,tint.b*k)
  }
  for(const [x,z,h] of pots){
    contact(plants,x,z,1.52,1.52)
    lathe(clay,x,0,z,[[.189,0],[.213,.005],[.215,.03],[.208,.041],[.253,.104],[.312,.225],[.335,.32],[.336,.385],[.318,.46],[.271,.532],[.257,.55],[.258,.575],[.278,.579],[.28,.602],[.272,.612],[.242,.612],[.232,.599],[.231,.54]],36)
    rod(soil,[x,.532,z],[x,.558,z],.244,.239,32)
    const a=rand()*6.28,base=[x,.553,z],fork=[x+Math.cos(a)*.058,.56+h*.3,z+Math.sin(a)*.058]
    rod(bark,base,fork,.037,.019,9)
    for(let i=0;i<8;i++){
      const angle=a+i*2.4,c=Math.cos(angle),s=Math.sin(angle),wide=(.23+rand()*.18)*(1-i*.065)
      const end=[x+wide*c,.56+h*(.515+i*.047+rand()*.077),z+wide*s]
      const branch=base.map((v,k)=>v+(fork[k]-v)*(.68+.04*i))
      const elbow=[branch[0]+c*wide*.6,branch[1]+(end[1]-branch[1])*.43,branch[2]+s*wide*.6]
      rod(bark,branch,elbow,.014,.009,7)
      rod(bark,elbow,end,.009,.004,7)
      for(let j=0;j<7;j++){
        const t=.12+j*.144,b=angle+j*2.4+rand(),dx=Math.cos(b)*.14,dz=Math.sin(b)*.14,dy=.084+rand()*.119
        const start=elbow.map((v,k)=>v+(end[k]-v)*t)
        rod(bark,start,[start[0]+dx,start[1]+dy,start[2]+dz],.0038,.0014,5)
        // Olive leaves grow in opposite pairs, rotating along the stem.
        for(let k=0;k<11;k++){
          const f=.052+.093*k,turn=b+k*1.571+.33*rand()
          for(const a of [turn,turn+Math.PI]){
            leaf(start[0]+f*dx,start[1]+f*dy,start[2]+f*dz,a,.043+rand()*.017,rand()*.048-.012)
          }
        }
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  add(leaves,geo)
  finish()
}


// Positions below are relative to the existing porch, chest and azimuth pivots.
export function makeDoor(root,keep){
  const frame=dark(),pull=brass(),glass=material('windowglass')
  const {box,rod,finish}=workshop(root,keep)
  const lock=group(root,1.097,1.24,0)
  box(frame,0,3.121,0,2.28,.038,.113,.002)
  for(const sign of [-1,1]){
    box(wood(),sign*1.11,1.565,0,.06,3.13,.119,.005)
    for(const h of [.18,1.58,2.95])rod(pull,[sign*1.072,h-.06,0],[sign*1.072,h+.06,0],.018)
  }
  finish()
  function leaf(side){
    const g=group(root,side*1.066,0,0)
    const {box,add,rod,finish}=workshop(g,keep)
    const x=-side*.531
    box(frame,x,.067,0,1.06,.115,.053,.003)
    box(frame,x,3.06,0,1.06,.075,.053,.003)
    for(const edge of [-1,1])box(frame,x+edge*.502,1.574,0,.056,2.9,.053,.003)
    // A single, two-sided glass sheet keeps the mountain view clear.
    add(glass,new T.PlaneGeometry(.954,2.9),x,1.574,0)
    for(const sign of [-1,1]){
      for(const edge of [-1,1])box(frame,x+edge*.47,1.574,sign*.009,.015,2.9,.018)
      for(const h of [.928,1.48])rod(pull,[x*1.935,h,sign*.024],[x*1.935,h,sign*.1],.012)
      rod(pull,[x*1.935,.859,sign*.1],[x*1.935,1.549,sign*.1],.015,.015,16)
    }
    finish()
    return g
  }
  const body=workshop(lock,keep)
  body.box(frame,0,0,0,.068,.176,.159,.008)
  body.finish()
  const lamp=keep(new T.MeshBasicMaterial({color:0x86c799,toneMapped:false}))
  const indicator=workshop(lock,keep)
  indicator.box(lamp,0,.023,0,.034,.009,.161,.003)
  indicator.finish()
  return {left:leaf(-1),right:leaf(1),lock,lamp}
}

export function makeClock(root,keep){
  const rim=brass(),ink=dark(),face=material('paper',{color:0xe6deca,scale:.28})
  const {rod,add,box,finish}=workshop(root,keep)
  rod(wood(),[0,0,-.06],[0,0,.011],.374,.377,64)
  rod(face,[0,0,.011],[0,0,.02],.357,.357,64)
  add(rim,new T.TorusGeometry(.364,.014,8,72),0,0,.021)
  add(rim,new T.TorusGeometry(.279,.0015,4,56),0,0,.021)
  for(let i=0;i<60;i++){
    const major=i%5===0
    box(major?rim:ink,0,major?.311:.328,.023,major?.021:.005,major?.054:.019,.005).rotateZ(i*PI/30)
  }
  rod(rim,[0,0,.022],[0,0,.068],.021,.018,12)
  finish()
  function hand(finish,width,length,z){
    const g=group(root,0,0,z),b=workshop(g,keep)
    b.box(finish,0,(length-.063)/2,0,width,length+.063,.006,.002)
    b.finish()
    return g
  }
  return {hour:hand(ink,.028,.207,.033),minute:hand(ink,.017,.294,.044),second:hand(material('copper'),.006,.322,.055)}
}

export function makeChest(root,keep){
  const walnut=material('walnut',{color:0x90593a,wear:.25}),trim=brass(),lining=material('linen',{color:0x8c7457})
  const {rod,box,finish}=workshop(root,keep)
  box(walnut,0,.078,0,.788,.066,.487,.008)
  box(lining,0,.114,0,.74,.017,.44)
  for(const side of [-1,1]){
    box(walnut,0,.295,side*.228,.784,.409,.036,.004)
    box(walnut,side*.371,.295,0,.042,.409,.426,.004)
    for(const sign of [-1,1]){
      rod(walnut,[side*.321,0,sign*.179],[side*.321,.054,sign*.179],.033,.048)
      box(trim,side*.379,.291,sign*.234,.036,.417,.032,.003)
      box(trim,side*.332,.09,sign*.246,.072,.048,.007,.002)
    }
    // Narrow raised rails, with space for the opening to remain hollow.
    for(const y of [.125,.464])box(walnut,0,y,side*.248,.743,.033,.01,.003)
    box(walnut,side*.32,.295,.248,.033,.318,.01,.003)
    rod(trim,[side*.254,.498,-.244],[side*.329,.498,-.244],.011)
  }
  box(trim,0,.451,.253,.087,.09,.012,.004)
  const iron=dark()
  rod(iron,[0,.427,.257],[0,.427,.272],.011)
  for(const side of [-1,1]){
    for(const y of [.117,.296,.462]){
      rod(iron,[side*.379,y,.248],[side*.379,y,.253],.006,.005,6)
      rod(iron,[side*.379,y,-.248],[side*.379,y,-.253],.006,.005,6)
    }
    for(const z of [-.071,.071]){
      box(iron,side*.395,.346,z,.008,.072,.044)
      rod(trim,[side*.393,.349,z],[side*.412,.349,z],.01,.01,6)
    }
    box(iron,side*.41,.312,0,.013,.012,.148)
    for(const z of [-.071,.071])box(iron,side*.41,.329,z,.012,.041,.012)
  }
  finish()
  const lid=group(root,0,.5,-.244),cap=workshop(lid,keep)
  cap.box(walnut,0,.028,.244,.8,.056,.5,.009)
  cap.box(wood(),0,.054,.244,.71,.012,.41,.004)
  for(const side of [-1,1])cap.box(trim,side*.292,.027,.244,.025,.062,.504,.002)
  cap.box(trim,0,-.015,.505,.061,.089,.01,.004)
  for(const side of [-1,1]){
    for(const z of [.073,.208,.362,.456])cap.rod(iron,[side*.292,.058,z],[side*.292,.06,z],.006,.005,6)
    cap.rod(iron,[side*.02,-.018,.509],[side*.02,-.018,.512],.004,.004,6)
  }
  cap.rod(trim,[-.034,-.035,.516],[.034,-.035,.516],.007)
  cap.add(iron,new T.TorusGeometry(.018,.004,5,14),0,-.054,.517)
  cap.finish()
  return {lid}
}

export function makeTelescope(root,keep){
  const iron=dark(),bronze=brass(),oak=wood(),white=material('brass',{color:0xb08a51,wear:.21})
  // The tripod is as tall as an observer needs it, see eyepiece.js.
  const head=pivot.y-.214,stand=group(root,0,0,0);stand.scale.y=head/1.086
  const {rod,finish}=workshop(stand,keep)
  const radial=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r]
  for(let i=0;i<3;i++){
    const a=i*2*PI/3
    rod(iron,radial(a,.215,0),radial(a,.215,.041),.024,.026)
    rod(oak,radial(a,.215,.025),radial(a,.101,.77),.018,.025)
    for(const side of [-1,1])rod(oak,radial(a+side*.14,.149,.501),radial(a+side*.31,.071,1.044),.015,.016,9)
    rod(iron,radial(a,.153,.483),radial(a,.148,.523),.031,.033)
    rod(bronze,radial(a,.174,.303),[0,.34,0],.006,.006,7)
  }
  rod(iron,[0,.326,0],[0,.347,0],.116,.116,16)
  rod(iron,[0,1.014,0],[0,1.073,0],.106,.105,24)
  rod(bronze,[0,1.072,0],[0,1.086,0],.102,.102,24)
  finish()
  const pan=group(root,0,head,0),cradle=workshop(pan,keep)
  cradle.rod(iron,[0,0,0],[0,.034,0],.105,.105,24)
  for(const sign of [-1,1]){
    cradle.box(iron,sign*.095,.12,0,.027,.221,.073,.01)
    cradle.rod(bronze,[sign*.068,.214,0],[sign*.121,.214,0],.039,.039,20)
  }
  cradle.finish()
  const tube=group(pan,0,.214,0),scope=workshop(tube,keep)
  const sleeve=(mat,z0,z1,r0,r1=r0)=>scope.rod(mat,[0,0,z0],[0,0,z1],r0,r1,32)
  sleeve(white,-.222,.284,.065)
  for(const z of [-.204,-.193,.139,.148,.204])sleeve(bronze,z,z+.004,.067)
  sleeve(iron,-.053,.053,.072)
  for(const z of [-.058,.047,.249])sleeve(bronze,z,z+.012,.073)
  sleeve(iron,-.263,-.219,.046,.071)
  sleeve(bronze,-.294,-.263,.03)
  sleeve(iron,-.338,-.294,.023)
  // A diagonal turns the light up to the eye, half way between along the tube and across it.
  const along=d=>[0,Math.sin(slant)*d,corner-Math.cos(slant)*d]
  scope.rod(iron,[-.026,0,corner],[.026,0,corner],.027,.027,24)
  scope.rod(bronze,[-.0275,0,corner],[.0275,0,corner],.017,.017,24)
  scope.rod(bronze,along(.018),along(.047),.0165,.0165,24)
  scope.rod(iron,along(.044),along(.066),.021,.0225,24)
  scope.rod(iron,along(.066),along(eyecup),.0235,.0195,24)
  sleeve(iron,.266,.345,.074,.086)
  sleeve(bronze,.34,.353,.087)
  sleeve(material('tile',{color:0x233d49}),.353,.356,.076)
  scope.add(iron,new T.TorusGeometry(.081,.006,6,32).translate(0,0,.356))
  scope.rod(iron,[0,.054,-.149],[0,.106,-.149],.013)
  scope.rod(white,[0,.099,-.248],[0,.099,-.047],.016,.021)
  scope.rod(iron,[0,.099,-.053],[0,.099,-.03],.023)
  scope.rod(bronze,[-.074,0,-.241],[.074,0,-.241],.009)
  for(const side of [-1,1])scope.rod(iron,[side*.066,0,-.241],[side*.08,0,-.241],.022)
  for(const side of [-1,1]){
    const x=side*.083
    scope.rod(bronze,[x,0,-.241],[x+side*.004,0,-.241],.019,.019,20)
    for(let i=0;i<12;i++){
      const a=i*PI/6,y=.021*Math.cos(a),z=-.241+.021*Math.sin(a)
      scope.rod(bronze,[x,y,z],[x-side*.014,y,z],.0012,.0012,5)
    }
  }
  scope.finish()
  return {pan,tube}
}
