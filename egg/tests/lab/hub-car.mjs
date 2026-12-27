// Workshop specimen. All dimensions, controls, fastenings and power come from this sheet.
import {put} from '../../web/grid.js'
import {apply,control,gear} from '../../web/workshop.js'
import {advance,ready,sample} from '../../web/mechanics.js'
import {runDevices} from '../../web/circuits.js'
export const carSheet=`new assembly Spindle table
add f frame 0 .138 0 size .19 .024 .38 kg .21
add b battery on f top 0 .025
add gas lever on f top -.073 -.065
add turn slider on f top .036 -.071
add s servo 0 .101 -.155 size .17 .05 .135 kg .085 rot 180 0 0
mount f s
add bar frame 0 .068 -.155 size .42 .016 .05 kg .07
add lug frame -.19 .0425 -.155 size .038 .035 .042 kg .022
mount bar lug
wire s.shaft bar.mount
add m motor -.18 0 -.155
mount lug m
mirror lug balance x
mount bar balance
set balance kg .136
add w1 wheel grip .68
add a axle size .2825 .012 .012
add w2 wheel grip .68
fit m.shaft w1.shaft
fit w1.shaft a.a
fit a.b w2.shaft
add rear axle -.113 0 .155 size .074 .012 .012
mirror rear other x
add postL frame -.076 .066 .155 size .021 .120 .034 kg .036
mirror postL postR x
add brace frame 0 .028 .155 size .13 .016 .03 kg .025
mount f brace
mount f postL postR
mount postL rear
mount postR other
add w3 wheel on rear.a
add w4 wheel on other.b
power b gas turn m s
wire gas.out m.in
wire turn.out s.in
test
save
build`
export async function car(s){
  const result=apply(s,'You',{rev:0,ops:[{op:'sheet',text:carSheet}]})
  if(!result.ok)throw Error(result.text)
  const t={...result.job.thing,id:'car',x:-16,y:0,z:4,yaw:0,by:'You',done:result.job.thing.parts.length}
  s.things.push(t)
  s.items.car={x:t.x,y:t.y,z:t.z,vx:0,vy:0,vz:0}
  await ready(s)
  return {t,result}
}
export function run(s,n,read){
  for(let i=0;i<n;i++){
    s.time+=1/60
    advance(s,1/60,{},runDevices(s,1/60,sample(s)).drives)
    if(s.work.devices.car.physics==='error')throw Error(JSON.stringify(s.work.devices.car.physicsFaults))
    read?.(sample(s).car,i)
  }
}
export default async function setup(s,{query,report,engine}){
  const {t}=await car(s)
  if(query.has('track')){
    s.forms.push({id:'track',shape:'box',x:-16,y:.25,z:1.25,w:1,h:.5,d:8.5,mat:'stone',color:'gray',turn:0,tilt:0,roll:0})
    for(const x of [-34,-31])for(let z=-6;z<11;z++)put(s,x,0,z,[z%2?'white':'gold'])
    t.y=.5;s.items.car.y=.5
  }
  if(query.has('wall'))for(const x of [-33,-32])put(s,x,query.has('track')?1:0,4,['brick'])
  run(s,60)
  control(s,'You','car','gas',Number(query.get('gas')??0))
  control(s,'You','car','turn',Number(query.get('steer')??0))
  run(s,Number(query.get('frames')??0))
  if(query.has('held')){
    if(query.has('release')){
      s.people.You.held='car'
      s.items.car.y+=.3;run(s,120)
      s.people.You.held=null;run(s,75)
    }else{
      Object.assign(s.people.Leo,{x:t.x-.31,y:t.y,z:t.z+.36,yaw:0,held:'car'})
      engine.snapPose(s,'Leo')
      run(s,120)
    }
  }
  s.gear={car:gear(s,'car')}
  report.car={x:t.x,y:t.y,z:t.z,speed:t.speedMps,yaw:t.yaw,steer:sample(s).car.s?.angleRad,state:s.work.devices.car.physics}
  if(typeof document!=='undefined'&&query.has('meter')){
    const note=document.createElement('output')
    note.style.cssText='position:fixed;bottom:24px;left:24px;background:#13292bed;color:#fff;border-left:4px solid #edb952;padding:14px 20px;font:600 20px Consolas,monospace;letter-spacing:.4px;z-index:10'
    note.textContent=(query.has('release')?'RELEASED':query.has('held')?'HELD':query.has('wall')?'WALL':query.has('steer')?'STEER '+Math.round(report.car.steer*180/Math.PI)+' deg  /  heading '+Math.round(t.yaw*180/Math.PI)+' deg':t.speedMps>.01?'DRIVE':'REST')+'   /   Z travel '+Math.abs(4-t.z).toFixed(2)+' m   /   '+Math.abs(t.speedMps).toFixed(2)+' m/s'
    document.body.append(note)
  }
}
