// In-world still lifes. Use room.html?setup=material-tour.mjs&objects=glass|metal|craft.
// Indoors the things sit on the existing table. Outside they rest on a travel chest.
import * as T from '../../web/vendor/three.module.min.js'
import {material} from '../../web/materials.js'
import {glassVessel} from '../../web/glassware.js'
import {contactPatch} from '../../web/materialwall.js'
import {workshop} from '../../web/joinery-parts.js'
import {surfaces} from '../../web/places.js'

export default function setup(s,{room,query}){
  const root=new T.Group(),keep=o=>o,table=surfaces.table
  const outside=query.has('meadow'),objects=query.get('objects')
  root.position.set(...(outside?[14,.64,7.35]:[table.x,table.top,table.z+.303]))
  room.picture.light.scene.add(root)
  const {box,lathe,rod,pipe,finish}=workshop(root,keep)
  const brass=material('brass'),dark=material('castiron'),leather=material('leather')
  if(outside){
    // A camping lantern lights the chest at dusk.
    if(s.sky.hour>=19){
      const lamp=new T.PointLight(0xffdfa5,1.35,2.5)
      lamp.position.set(-.49,.35,.325);root.add(lamp)
      lathe(dark,-.595,0,.1,[[0,0],[.078,0],[.071,.035],[.044,.041],[0,.041]],40)
      rod(material('warmlight'),[-.595,.042,.1],[-.595,.218,.1],.054)
      lathe(brass,-.595,.218,.1,[[0,0],[.078,0],[.078,.009],[.043,.05],[0,.05]],40)
    }
    const wood=material('teak',{wear:.23})
    box(wood,0,-.357,0,1.49,.545,.664,.018)
    box(wood,0,-.04,0,1.5,.08,.68,.012)
    for(const x of [-.562,.562]){
      box(leather,x,-.331,.334,.062,.607,.011,.005)
      box(leather,x,.002,0,.063,.005,.67,.002)
      box(brass,x,-.108,.345,.089,.073,.014,.005)
      box(brass,x,-.079,.356,.024,.089,.01,.003)
      for(const y of [-.131,-.088])for(const dx of [-.031,.031])
        rod(brass,[x+dx,y,.348],[x+dx,y,.355],.004)
    }
    pipe(leather,[[-.108,-.2,.332],[-.085,-.182,.41],[.085,-.182,.41],[.108,-.2,.332]],.014)
    for(const x of [-.108,.108])box(dark,x,-.2,.335,.057,.049,.012,.004)
  }
  const shadow=(x,z,r,y=0)=>{
    const m=contactPatch(root,keep,r*2.95)
    m.position.set(x,y+.0008,z)
    m.material.opacity=.98
  }
  if(objects==='glass'){
    for(const [i,id] of ['drinkingglass','bottleglass','frosted','smoked'].entries()){
      const x=(i-1.5)*.203,z=i===1?-.043:0
      if(id==='frosted'){
        lathe(material(id,{wear:0}),x,0,z,[[0,0],[.056,0],[.059,.003],[.06,.011],[.073,.173],[.073,.177],
          [.072,.178],[.069,.178],[.068,.176],[.055,.016],[0,.016]],72)
        shadow(x,z,.067)
        continue
      }
      const bottle=i===1
      const o=glassVessel(bottle?'bottle':'tumbler',{finish:id,contact:{angle:-2.1,power:.65}})
      o.position.set(x,0,z)
      o.scale.setScalar(bottle?1.32:1.43)
      root.add(o)
      if(bottle)lathe(material('cork'),x,.36,z,[[0,0],[.014,0],[.016,.027],[.015,.028],[0,.028]],40)
    }
  }
  if(objects==='metal'){
    const ids=['steel','brass','copper','bronze','aluminum','gold','chrome','castiron']
    for(const [i,id] of ids.entries()){
      const m=material(id),x=(i-3.5)*.198,z=.023*Math.sin(i*.93)
      // The same rolled lip, flared foot and loop for every cup.
      lathe(m,x,0,z,[[0,.004],[.048,.004],[.049,0],[.056,0],[.057,.004],[.057,.01],[.059,.013],[.064,.15],[.066,.152],[.066,.156],[.064,.158],[.061,.158],[.06,.155],[.055,.015],[0,.015]],64)
      pipe(m,[[x+.06,.127,z],[x+.105,.119,z],[x+.11,.086,z],[x+.094,.051,z],[x+.058,.037,z]],.008,28)
      shadow(x,z,.059)
    }
  }
  if(objects==='craft'){
    const clay=material('clay'),stone=material('marble'),jade=material('jade'),wax=material('wax')
    const profile=[[0,0],[.06,0],[.062,.014],[.088,.046],[.101,.092],[.105,.123],[.101,.162],[.076,.208],[.046,.232],[.042,.256],[.052,.272],[.052,.28],[.044,.282],[.033,.256],[.082,.16],[.06,.025],[0,.025]]
    const rim=new T.SplineCurve(profile.slice(2,-2).map(p=>new T.Vector2(...p)))
    lathe(clay,-.359,0,-.006,[...profile.slice(0,2),...rim.getPoints(78).map(p=>p.toArray()),...profile.slice(-2)],80)
    shadow(-.359,0,.093)
    shadow(-.114,0,.118)
    shadow(.149,0,.12)
    box(stone,-.114,.028,0,.219,.056,.195,.012)
    box(stone,-.114,.067,0,.193,.024,.18,.009)
    const cup=[[.041,.03],[.073,.054],[.088,.091],[.087,.102],[.081,.104],[.065,.062],[.037,.046],[0,.043]]
    const bowl=new T.SplineCurve(cup.map(p=>new T.Vector2(...p)))
    lathe(jade,-.114,.079,0,[[0,0],[.049,0],[.054,.01],[.04,.019],...bowl.getPoints(48).map(p=>p.toArray())],80)
    shadow(-.114,0,.056,.079)
    box(leather,.149,.048,.014,.248,.096,.181,.026)
    box(leather,.149,.108,.014,.248,.043,.181,.018)
    box(brass,.149,.088,.107,.043,.038,.008,.004)
    for(let i=0;i<25;i++)box(material('linen'),.047+i*.0085,.073,.105,.004,.001,.001)
    const textile=material('velvet',{color:'#77223f'})
    const cloth=new T.PlaneGeometry(.223,.343,92,112),pos=cloth.attributes.position
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),u=pos.getY(i)+.1715
      const wave=.009*Math.cos(76*x+u*5+1.6*Math.sin(x*21+u*9))+.003*Math.cos(163*x-u*17)
      const a=Math.min(1.57,Math.max(0,(u-.13)*20))
      pos.setXYZ(i,.38+x,.018-(.05-wave)*(1-Math.cos(a))-Math.max(0,u-.2085)+wave*Math.cos(a),.058+Math.min(.13,u)+(.05-wave)*Math.sin(a))
    }
    cloth.computeVertexNormals()
    const drape=new T.Mesh(cloth,textile.clone());drape.material.side=T.DoubleSide
    drape.castShadow=drape.receiveShadow=true;root.add(drape)
    lathe(wax,.361,0,-.05,[[0,0],[.047,0],[.049,.004],[.049,.182],[.047,.185],[.033,.179],[.018,.176],[0,.175]],64)
    for(const [a,h] of [[.65,.043],[-.34,.023],[1.8,.067]]){
      const x=.361+.048*Math.sin(a),z=-.05+.048*Math.cos(a)
      lathe(wax,x,.184-h,z,[[0,0],[.004,.003],[.002,.012],[.003,h-.004],[.002,h],[0,h]],16)
    }
    rod(dark,[.36,.175,-.05],[.363,.19,-.05],.002)
    if(s.sky.hour>18){
      const flame=new T.Mesh(new T.SphereGeometry(.006,16,12),material('warmlight'))
      flame.scale.y=2.7;flame.position.set(.363,.2,-.05);root.add(flame)
      const light=new T.PointLight(0xffa450,.067,.75)
      light.position.set(.366,.218,-.05);root.add(light)
    }
    shadow(.361,-.05,.049)
  }
  finish()
}
