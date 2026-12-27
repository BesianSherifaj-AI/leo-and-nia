// The visible seam follows the front-to-back arc of the fitted scalp.
// These units are millimetres, like the control points in hair-comb.
export const partAt=z=>7.9+5.9*Math.sin(z*.066)+.60*Math.sin(z*.34)+.22*Math.sin(z*.78)
function crown(z){
  return 102.9*Math.sqrt(Math.max(.1,1-(z/104.6)**2-(partAt(z)/86)**2))+.7
}

// Store the surface, short locks and single hairs together. The last
// component of the stroke attribute selects skin, card or single fibre.
export function roots(points,crop,part,random){
  const pos=[],index=[],colors=[],stroke=[]
  function strip(steps,kind,light,sample){
    const start=pos.length/3
    for(let j=0;j<=steps;j++){
      const t=j/steps
      for(const side of [-1,1]){
        const [x,y,z]=sample(t,side)
        pos.push(x*.001,y*.001,z*.001)
        colors.push(light,light,light)
        stroke.push(side,t,kind)
      }
      const a=start+j*2
      if(j<steps)index.push(a,a+1,a+2,a+2,a+1,a+3)
    }
  }
  if(part){
    strip(42,-1,255,(t,s)=>{
      const z=74-78*t
      return [partAt(z)+s*(.87+.32*Math.sin(z*.56)+.21*Math.cos(z*.88))*Math.min(1,t*16,(1-t)*7),crown(z)+1.4,z]
    })
    // Stagger the seams and lean the three overlapping rows down into
    // the full-length locks. None of the cards bridges the part.
    for(let row=0;row<3;row++)for(const side of [-1,1])for(let i=0;i<24;i++){
      const z0=-31+(i+.28*row+random()*.5)*4.35
      const run=14+row*3+random()*12,lean=Math.min(z0*.115,70-z0)+random()*4-2
      const lift=6+row*1.1+random()*2
      strip(7,1+Math.floor(random()*8),152+random()*75,(t,s)=>{
        const z=z0+lean*t+s*(3.4+1.9*t)*(1-t**4)
        const y=crown(z)+.85+lift*Math.sin(t*2.68)+2*t
        return [partAt(z)+side*(.76+run*t),y,z]
      })
    }
    for(let i=0;i<200;i++){
      const z0=random()*101-30,side=i%2?1:-1,lean=random()*7-3
      const length=4+random()*8,lift=4+random()*8
      strip(3,0,140+random()*98,(t,s)=>{
        const z=z0+t*lean+s*.085*(1-t*t)
        return [partAt(z)+side*(-randomRoot(i)+t*length),crown(z)+1.84+lift*t,z]
      })
    }
  }
  // Interpolate by distance from the ear, brow and nape edge. A square
  // root distribution puts more follicles on the dense side of the rim.
  function sample(col,row,c){
    const i=Math.floor(col),j=Math.min(10,Math.floor(row)),u=col-i,v=row-j
    const a=(64*j+i)*3+c,b=a+(i===63?-189:3)
    return 1000*((points[a]*(1-u)+points[b]*u)*(1-v)+(points[a+192]*(1-u)+points[b+192]*u)*v)
  }
  for(let i=0;i<250;i++){
    const col=i<162?18+random()*28:random()*64
    const p=[0,1,2].map(c=>sample(col,11,c))
    const inward=p.map((x,c)=>sample(col,10,c)-x)
    const span=Math.hypot(...inward),d=12*Math.sqrt(random())-3
    const [x,y,z]=p.map((v,c)=>v+d*inward[c]/span)
    const side=x<0?-1:1,front=z>41
    const nx=x/72,ny=y/104,nz=z/100
    const spread=random()-.5,reach=3+random()*7
    const tx=front?(crop?-.56:.84*side)+spread*.7:-.14*side
    const ty=front?.81+spread:crop?-.92:.34,tz=front?-.39:crop?-.39:-.94
    const w=.085+random()*.065
    strip(3,0,111+random()*118,(t,s)=>{
      const f=s*w*(1-t*t),r=t*reach,h=.45+Math.sin(2.7*t)*1.2
      return [x+tx*r+nx*h+f*(ny*tz-nz*ty)+spread*Math.sin(t*3),
        y+ty*r+ny*h+f*(nz*tx-nx*tz),z+tz*r+nz*h+f*(nx*ty-ny*tx)]
    })
  }
  return {vertices:new Float32Array(pos),colors:new Uint8Array(colors),stroke:new Float32Array(stroke),index:new Uint16Array(index)}
}

function randomRoot(i){return .37+.53*Math.sin(i*7.43)}
