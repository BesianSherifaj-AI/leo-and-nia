// Positions are part of a save. Grow the lists only after the original orchard was seeded.
const {sin,cos,hypot,PI}=Math
export const tarn={x:70,z:-20,r:6}
export const oldLots=53
export const polar=(a,r)=>[r*sin(a),r*cos(a)]
export const belt=a=>92+4*sin(3*a+.7)+3*sin(5*a-.4)+1.8*cos(8*a)
export const links=[0,1.13]
export const turnout=-.38
export const lane=a=>polar(a,belt(a))
export const fields=[[-73,-28,16],[25,-108,18],[-2,72,12],[94,56,15]]
export function extend(lots,trees){
  let seed=416
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function free(x,z,gap){
    const r=hypot(x,z),a=Math.atan2(x,z)
    if(r<60+gap*.7||r>129-gap||Math.abs(belt(a)-r)<3.3+gap)return false
    if(hypot(x-tarn.x,z-tarn.z)<8+gap)return false
    if(links.some(t=>r<belt(t)+gap&&Math.abs(a-t)*r<gap+2.6))return false
    if(hypot(x+40,z-100)<15+gap||fields.some(([u,v,h])=>hypot(u-x,v-z)<h+gap))return false
    return lots.every(l=>(x-l.x)**2+(z-l.z)**2>(5.2+gap)**2)
  }
  // Small settlements have their own bearing and spacing. Broad gaps between
  // clusters leave room to design a long building without felling a wood.
  for(let k=0;k<9500&&lots.length<oldLots+162;k++){
    const a=k*2.39996,r=67+rand()*54,u=sin(a)*r,v=cos(a)*r
    if(!free(u,v,5.35))continue
    const yaw=a+rand()*.76-.38,step=11.17+rand()*1.14
    const size=4+Math.floor(rand()*7)
    for(let j=0;j<size&&lots.length<oldLots+162;j++){
      const t=yaw+PI/3*j+(rand()-.5)*.12,d=!j?0:j<=6?step:step*1.8
      const x=u+d*sin(t),z=v+d*cos(t)
      if(free(x,z,5.35)&&trees.every(t=>hypot(x-t.x,z-t.z)>5.7))lots.push({x,z,yaw:yaw+rand()*.29-.145})
    }
  }
  function plant(x,z,kind){
    // Keep the short drive from the loop to the new arena clear too.
    if(Math.abs(Math.atan2(x,z)-turnout)<.033&&hypot(x,z)>belt(turnout)-3&&hypot(x,z)<110)return
    if(!free(x,z,.94)||trees.some(p=>(p.x-x)**2+(p.z-z)**2<5.1))return
    const h=kind===1?2+rand()*1.15:2+rand()*2.5
    const k=kind===1?rand()*.055:kind===2?.061+rand()*.036:rand()
    trees.push({x,z,h,k})
  }
  for(let i=0;i<145;i++){
    const a=(i+rand()*.55)*PI*2/145,r=62+1.4*sin(a*13)+rand()*2
    if(sin(a*9)+cos(a*5)>-.93)plant(...polar(a,r),0)
  }
  for(let i=0;i<10;i++)for(let j=0;j<8;j++)
    plant(55+3.5*i-.96*j+rand()*.54,-10+3.5*j+.96*i+rand()*.54,1)
  for(let i=0;i<235;i++){
    const a=i*2.4,r=rand()*19
    plant(-88+r*cos(a),57+r*sin(a),2)
  }
  // Small groups at the bends break up long views without enclosing the fields.
  for(const [angle,side,species] of [[-.53,1,1],[.18,-1,1],[.38,-1,2],[.82,1,0],[1.65,-1,1],
    [2.12,1,1],[2.72,-1,2],[2.96,1,1],[-2.7,-1,0],[-1.81,1,2],[-.94,1,1]]){
    for(let i=0;i<46;i++){
      const a=angle+rand()*.25-.08
      plant(...polar(a,belt(a)+side*(4.3+rand()**2*14)),species)
    }
  }
  for(let i=0;i<4500&&trees.length<555;i++){
    const a=rand()*PI*2,r=64+rand()*64
    plant(...polar(a,r),0)
  }
}
