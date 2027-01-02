// Offline. Finds the handshake shapes in web/motion/partner.js for the hands the game draws:
//   node tests/lab/fit-clasp.mjs Leo Nia            both shapes of the two residents
//   node tests/lab/fit-clasp.mjs Leo Tess withLeo   the shape of a guest's hand in Leo's
import {figure,skin} from './contact-yard.mjs'
import {createWorld,enqueue,snapPose,tick,housing} from '../../web/engine.js'
import {addResident} from '../../web/cast.js'
import {residentSize} from '../../web/bodies.js'
import {clasp as shapes} from '../../web/motion/partner.js'
import {Vector3} from '../../web/vendor/three.module.min.js'

const [a,b,set,rounds=1400,seed=1,size0=.5]=process.argv.slice(2),guests={Tess:{style:'bob'},You:{}}
const names=[a,b],figs=[await figure(a,guests[a],true),await figure(b,guests[b],true)],s=createWorld(),dt=1/60
for(const {n,look} of figs)if(!s.people[n]){addResident(s,n,{look},housing(s));Object.assign(s.cast[n].look,look)}
for(const [i,n] of names.entries()){
  Object.assign(s.people[n],{x:(i-.5)*.86,z:0,yaw:(.5-i)*Math.PI});snapPose(s,n)
  enqueue(s,n,[{op:'greet',kind:'handshake',to:names[1-i]}])
}
const sizes=figs.map(({n,body,look})=>residentSize(body.who,s.cast[n]?.look||look,look.size))
while(!names.every(n=>s.people[n].action?.joined!=null)&&s.time<20){tick(s,dt);skin.draw(figs,s,sizes,dt)}
if(s.time>=20)throw Error('They never held hands')
const still=JSON.stringify(s)
// Lower is better: no skin through skin, palms that touch, fingers and thumb that close on the other hand.
// The whole shake counts: the way in, the hold with its stroke, and the way out.
function measure(){
  const u=JSON.parse(still),moments=[.55,.72,1,1.3,1.58,1.68]
  let out={cost:0,deep:0},from=u.time,first=null
  for(let i=0;i<110&&moments.length;i++){
    tick(u,dt);skin.draw(figs,u,sizes,dt)
    const t=u.time-(u.people[a].action?.joinAt??from)
    if(t<moments[0])continue
    moments.shift()
    const hold=names.every(n=>u.people[n].action?.gripContact),r=look(hold)
    out.cost+=r.cost;out.deep=Math.max(out.deep,r.deep)
    ;(out.each??=[]).push(+r.deep.toFixed(1));if(hold)first??=r
    if(out.cost>=low.cost)break
  }
  return {...out,...first&&{palm:first.palm,tips:first.tips,apart:first.apart},cost:first||out.cost>=low.cost?out.cost:9999}
}
function look(hold){
  const wrist=figs.map(g=>new Vector3().setFromMatrixPosition(g.body.bones.hand_r.matrixWorld))
  const normal=figs.map(g=>new Vector3(...g.body.marks.palmNormal_r).transformDirection(g.body.bones.hand_r.matrixWorld))
  const limb=figs.map(g=>skin.limbs(g))
  for(const l of limb){skin.place(l.arm);skin.place(l.rest)}
  const hands=limb.map((l,i)=>l.arm.points.filter(q=>q.p.distanceTo(wrist[i])<.24))
  const out={deep:0,palm:[],tips:[]}
  let cost=0
  for(const i of [0,1]){
    const map=skin.sheets(limb[1-i].arm,wrist[1-i],.33),near=new Map()
    const cuff=skin.sheets(limb[1-i].rest,wrist[i],.3)
    let sum=0,all=0,on=0
    for(const q of hands[i])if(q.p.distanceTo(wrist[1-i])<.2){
      const inside=skin.within(q.p,map),r=skin.nearest(q.p,hands[1-i])
      if(inside){r.gap*=-1;out.deep=Math.max(out.deep,-1000*r.gap);sum+=Math.max(0,-1000*r.gap-2.5)**2}
      near.set(q,r)
      if(skin.within(q.p,cuff)){const d=1000*skin.nearest(q.p,limb[1-i].rest.points.filter(w=>w.p.distanceTo(q.p)<.05)).gap;if(d<50){out.deep=Math.max(out.deep,d);sum+=d*d}}
    }
    cost+=.035*sum
    if(!hold)continue
    for(const q of hands[i])if(q.palm&&skin.facing(q).dot(normal[i])>.5){all++;if(Math.abs(near.get(q)?.gap??1)<.005)on++}
    out.palm.push(Math.round(100*on/all));cost+=Math.max(0,16-100*on/all)**2*.25
    const t=skin.digits.map(d=>{let m=.05;for(const q of limb[i].tips[d])m=Math.min(m,near.get(q)?.gap??.05);return 1000*m})
    out.tips.push(t.map(x=>x.toFixed(0)).join('/'))
    t.forEach((x,k)=>{cost+=Math.max(0,x-(k===4?9:k===0?6:2.5))**2*.12})
  }
  const centre=figs.map(g=>new Vector3(...g.body.marks.palm_r).applyMatrix4(g.body.bones.hand_r.matrixWorld))
  out.apart=Math.round(1000*centre[0].distanceTo(centre[1]))
  if(hold)cost+=Math.max(0,out.apart-62)**2*.1
  return {...out,cost:cost+Math.max(0,out.deep-4)**2*.6}
}
const guest=figs.find(f=>f.n!=='Leo'&&f.n!=='Nia')
const target=set?[shapes[set][guest.body.who==='nia'?'woman':'man']]:[shapes.man,shapes.woman]
const fields=Object.keys(target[0]),size={back:.006,off:.005,up:.006,pitch:.12,tilt:.1,roll:.14}
// Palm in palm with the thumb webs together. Wider ranges end in a clasp of fingertips.
const range={back:[0,.032],off:[.012,.034],up:[-.014,.014],pitch:[.05,.6],tilt:[-.25,.4],roll:[-.5,.5],index:[.05,.65],middle:[.1,.7],ring:[.15,.75],pinky:[.15,.8],thumb:[0,.6],spread:[.05,.45]}
let random=Number(seed)
const rnd=()=>{random=random*16807%2147483647;return random/2147483647}
const gauss=()=>Math.sqrt(-2*Math.log(rnd()+1e-9))*Math.cos(2*Math.PI*rnd())
const get=()=>target.map(t=>({...t})),put=x=>x.forEach((v,i)=>Object.assign(target[i],v))
let low={cost:Infinity},best=get(),step=Number(size0)
low=measure()
console.log('start',JSON.stringify(low))
const open={back:.02,off:.024,up:0,pitch:.3,tilt:.05,roll:0,index:.25,middle:.35,ring:.4,pinky:.45,thumb:.05,spread:.15}
const starts=set?[[{...open}],[{...shapes.guest[guest.body.who==='nia'?'woman':'man']}]]:[[{...open},{...open}],[{...shapes.guest.man},{...shapes.guest.woman}]]
for(const x of starts){put(x);const r=measure();console.log('from',JSON.stringify(r));if(r.cost<low.cost){low=r;best=x}}
for(let n=1;n<=rounds;n++){
  const x=best.map(v=>({...v})),wide=rnd()<.15
  for(const v of x)for(const f of fields)if(rnd()<(wide?.7:.22)){
    const [lo,hi]=range[f]||[.02,.9]
    v[f]=Math.min(hi,Math.max(lo,v[f]+gauss()*(size[f]||.12)*step))
  }
  put(x)
  const r=measure()
  if(r.cost<low.cost){low=r;best=x;step=Math.min(1.4,step*1.15)}else step=Math.max(.12,step*.994)
  if(n%200===0)console.log(n,step.toFixed(2),JSON.stringify(low))
}
for(const v of best)console.log('{'+Object.entries(v).map(([k,x])=>k+':'+String(+x.toFixed(4)).replace(/^(-?)0\./,'$1.')).join(',')+'}')
process.exit()
