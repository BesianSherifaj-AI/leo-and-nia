// Bedding follows one dip across the face. The fallen fragments no longer do.
import {Batch,rock,fracture,tau} from './fieldstone.js'

const {sin,cos,sqrt}=Math
const chalk=[[1.05,1.14,1.26],[.86,.97,1.12],[.85,.89,.92],[1.14,1.17,1.08],[.7,.78,.91]]

function scree(b,x,z,power){
  const r=b.rand,n=64,shade=power?[.254,.035,.024]:[.76,.596,.353]
  const grain=power?[.84,.224,.067]:[.72,.58,.38],chip=shade.map(c=>c*2.31)
  const ridge=a=>.762+.08*sin(a*3)+.062*cos(a*5)+.03*sin(a*9)+.019*sin(a*17)
  // A small slump on the near face. The top collapses toward the back.
  function sample(a,u){
    const q=ridge(a)*u
    const X=q*cos(a)+.104*(1-u),Z=q*sin(a)-.129*(1-u)
    const slump=.074*Math.exp(-((X+.16)**2+(Z-.245)**2)*32)
    const y=.486*(1-u**1.81)**1.72+.011*sin(23*X+14*Z)*u+.024*sin(a*6)*u-slump-.02
    return [x+X,y,z+Z]
  }
  let prev
  for(let j=20;j>=0;j--){
    const u=j/20,row=[]
    for(let i=0;i<=n;i++){
      const a=tau*i/n,[X,Y,Z]=sample(a,u)
      const grit=(.84+.28*r())*(1-.26*u)
      row.push(b.point(X,Y+(r()-.5)*.019,Z,shade,grit,3,.5,.5,-2))
    }
    if(prev)b.bridge(prev,row)
    prev=row
  }
  for(let i=0;i<157;i++){
    const a=tau*r(),u=sqrt(r())*1.28
    const [X,Y,Z]=sample(a,Math.min(1,u)),q=.006+r()**4*(u>.9?.044:.016)
    const dust=power&&r()<.29&&u<.91
    rock(b,X+cos(a)*Math.max(0,u-1),u>.95?-.015:Y+.002,Z+sin(a)*Math.max(0,u-1),
      q,q*.79,q,a,dust?grain:chip,{chip:true,heat:dust?4:0})
  }
}

// A worn shovel planted in the sand. The back of the blade cups the shaft.
function shovel(b){
  const iron=[.076,.084,.081],wood=[1.32,1.31,1.12]
  function at(x,y,z,c,u,v,tile=3){
    return b.point(-1.92+x-.26*y,y,1.78+z+.068*y,c,1,tile,u,v,tile===3?-2:0)
  }
  let prev
  for(const [y,w] of [[.086,.062],[.205,.108],[.342,.115],[.365,.058]]){
    const row=[]
    for(let i=-4;i<=4;i++)row.push(at(w*i/4,y,-.028*(1-(i/4)**2),iron,.5+i*.1,y))
    if(prev)b.bridge(prev,row)
    prev=row
  }
  function handle(x0,y0,x1,y1,r,c){
    const a=Math.atan2(x1-x0,y1-y0)
    let prev
    for(const [x,y] of [[x0,y0],[x1,y1]]){
      const row=[]
      for(let i=0;i<=10;i++){
        const d=r*cos(i*tau/10)
        row.push(at(x+cos(a)*d,y-sin(a)*d,r*sin(i*tau/10),c,i*.026,.71*y,c===wood?1:3))
      }
      if(prev)b.bridge(prev,row)
      prev=row
    }
  }
  handle(0,.25,0,.485,.024,iron);handle(0,.44,0,1.106,.018,wood)
  for(const i of [-1,1])handle(0,1.08,i*.069,1.198,.013,iron)
  handle(-.082,1.2,.082,1.2,.021,wood)
}

// Cut narrow ledges and undercuts through a continuous, dipping face.
// Joints narrow in places and open elsewhere along the same seam.
function bluff(b,x,z,w,d,top,angle){
  const r=b.rand,shape=fracture(r,21,.57),ca=cos(angle),sa=sin(angle)
  const edge=shape.map(([u,v,e])=>[w*u,d*v,e,r()*.16-.08])
  const cap=1.07+.24*r(),stone=chalk[Math.floor(r()*3)]
  let prev
  function course(y,offset,shade,bevel=0){
    const row=[]
    for(const [u,v,e,joint] of edge){
      const t=y/top,wet=.969+.054*r()
      const erosion=wet*(1-.106*t+offset*(1+e)+.056*sin(9*y+v*2))
      const X=x+(u*ca-v*sa)*erosion+joint*t,Z=z+(v*ca+u*sa)*erosion-.137*t
      const Y=y+.068*X+.044*sin(2*X+Z)+e*.053+t*joint+bevel*e
      row.push(b.point(X,Y,Z,stone,cap*shade*(.85+.31*r()),0,0,0,-3))
    }
    row.push(row[0])
    if(prev)b.bridge(prev,row)
    prev=row
  }
  course(-.24,.14,.5)
  for(const seam of [.13,.37,.515,.83,.974]){
    if(seam>top-.15)break
    course(seam-.055,.03,.82)
    course(seam,-.039,.56)
    course(seam+.026,.059,1)
  }
  course(top-.124,.025,1,.13);course(top,-.032,1.12,.19);course(top+.045,-.28,1.14,.15)
  const peak=b.point(x,top+.077+.068*x,z-.126,stone,1.25,0,0,0,-3)
  for(let i=0;i+1<prev.length;i++)b.indices.push(prev[i],peak,prev[i+1])
}

export function quarryGeometry(){
  const b=new Batch(322),r=b.rand
  for(const [x,z,w,d,top,angle] of [
    [-1.8,-.49,.83,.77,.69,.18],[-.75,-.93,.87,.92,1.09,.33],[.38,-1.08,1,.82,1.26,-.14],
    [1.51,-.61,.87,.79,.83,.51],[1.85,.02,.62,.63,.49,-.45],
    [-.8,-.115,.97,.82,.88,-.19],[.63,-.08,.91,.75,1.05,.24],[.42,.54,.79,.46,.45,-.21]
  ]){
    bluff(b,x,z,w,d,top,angle)
  }
  for(let i=0;i<69;i++){
    const a=tau*r(),q=.067+.335*r()**2,d=1.28+r()*.999
    const x=d*cos(a),z=d*sin(a)-.37
    if(z>.68&&Math.abs(x)>1.01)continue
    rock(b,x,q*.22,z,q*1.17,q*(.52+.44*r()),q*.96,a, chalk[i%5])
  }
  for(let i=0;i<412;i++){
    const a=tau*r(),d=.86+2.35*sqrt(r()),x=d*cos(a),z=d*sin(a)
    if(z>.69&&Math.abs(Math.abs(x)-1.91)<.86)continue
    const q=.013+r()**3*.104*(1.2-.19*d)
    rock(b,x,-.012+q*.16,z,q*1.34,q*.71,q,a,chalk[i%5],{chip:true})
  }
  // A seam of pale spalls at the foot of the face, grading down to chips.
  for(let i=0;i<97;i++){
    const x=(r()-.5)*3,z=.7+.82*r()-.18*x*x,q=.019+.098*r()**3
    rock(b,x,-.007+q*.21,z,q*1.33,q*.54,q,r()*tau,chalk[i%4],{chip:true})
  }
  scree(b,-1.9,1.4,false);scree(b,1.9,1.7,true);shovel(b)
  return b.finish()
}
