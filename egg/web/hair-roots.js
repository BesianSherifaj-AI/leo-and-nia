// The visible seam follows the front-to-back arc of the fitted scalp.
// These units are millimetres, like the control points in hair-comb.
export const partAt=z=>6.5+3.1*Math.sin(z*.069)+.52*Math.sin(z*.262)+.23*Math.sin(z*.773)
// Heights on the central meridian of the fitted lining, every 5 mm.
const meridian=[103,103,102.9,102.6,102,101.2,100.3,99.2,97.9,96.1,94.2,
  92,89.4,86.1,81.4,76,70.1,63.6,54]
export function crown(z){
  const u=Math.min(17.999,Math.abs(z)*.2),i=Math.floor(u)
  return meridian[i]+(meridian[i+1]-meridian[i])*(u-i)
}

// Store the surface, short locks and single hairs together. The last
// component of the stroke attribute selects skin, card or single fibre.
export function roots(points,crop,part,random){
  const pos=[],index=[],colors=[],stroke=[]
  function strip(steps,kind,light,sample){
    const start=pos.length/3
    // Give single hairs room for the pixel filter. The stroke still
    // measures distance from the centre in physical half-widths.
    const pad=part&&kind===0?7:1
    for(let j=0;j<=steps;j++){
      const t=j/steps
      for(const side of [-pad,pad]){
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
      const z=86-90*t
      return [partAt(z)+s*(.844+.094*Math.sin(z*.42)+.05*Math.cos(z*.83))*Math.min(1,t*14,(1-t)*7),crown(z)+1.86,z]
    })
    // Stagger the seams and lean the three overlapping rows down into
    // the full-length locks. None of the cards bridges the part.
    for(let row=0;row<3;row++)for(const side of [-1,1])for(let i=0;i<24;i++){
      const z0=-14+(i+.28*row+random()*.5)*4.18
      const run=14+row*3+random()*12,lean=Math.min(z0*.089,81-z0)+random()*4-2
      const lift=.44+row*.23+random()*.54
      strip(7,1+Math.floor(random()*8),152+random()*75,(t,s)=>{
        const z=z0+lean*t+s*(3.4+1.9*t)*(1-t**4)
        const y=crown(z)+1.48+lift*Math.sin(t*2.55)-1.74*t*t
        return [partAt(z)+side*(.69+.19*Math.sin(z*.54+side*row)+run*t),y,z]
      })
    }
    for(let i=0;i<200;i++){
      const z0=random()*94-8,side=i%2?1:-1,lean=random()*19-8
      const length=6+random()*10,lift=.5+random()*1.4
      strip(3,0,140+random()*98,(t,s)=>{
        const z=z0+t*lean+s*.125*(1-t*t)+1.6*Math.sin(t*3.1+i*.89)
        return [partAt(z0)+side*(-randomRoot(i)+t*length),crown(z)+2.62+lift*Math.sin(t*2.83),z]
      })
    }
  }
  // Neighbouring strips share the same edge. This thin inner layer
  // covers the temple between the hairline and the top of the ear.
  // Its feathered ends disappear before the moving shoulder sections.
  if(part)for(const side of [-1,1])for(let lane=0;lane<14;lane++){
    strip(9,9+lane,216,(t,s)=>{
      const u=(lane+.5+s*.5)/14
      const bend=Math.sin(Math.PI*u*.73)
      const bow=Math.sin(t*2.7)
      const arch=Math.sin(Math.PI*t)*Math.sin(Math.PI*Math.min(1,u*1.58))
      // Recess the inner layer under the moving ear sections. The
      // front edge still reaches the temple at a grazing angle.
      const inset=Math.min(1,u*3)*Math.sin(t*Math.PI)*Math.min(1,t*1.7)
      const x=41+18*bend+(24+3*bend)*Math.sin(t*1.78)+1.6*Math.sin(9*u-4*t)+6*arch-7*inset
      const y=66+13*bend-t*(111+16*bend)
      const z=68-94*u-(26+7*u)*t+3*Math.sin(6*u+3*t)+5*bow+6*arch
      return [side*x,y,z]
    })
  }
  // Interpolate by distance from the ear, brow and nape edge. A square
  // root distribution puts more follicles on the dense side of the rim.
  function sample(col,row,c){
    const i=Math.floor(col),j=Math.min(10,Math.floor(row)),u=col-i,v=row-j
    const a=(64*j+i)*3+c,b=a+(i===63?-189:3)
    return 1000*((points[a]*(1-u)+points[b]*u)*(1-v)+(points[a+192]*(1-u)+points[b+192]*u)*v)
  }
  for(let i=0;i<250;i++){
    const col=i<194?19+random()*26:random()*64
    const p=[0,1,2].map(c=>sample(col,11,c))
    const inward=p.map((x,c)=>sample(col,10,c)-x)
    const span=Math.hypot(...inward),d=13*random()**.78-4.8
    const [x,y,z]=p.map((v,c)=>v+d*inward[c]/span)
    const side=x<0?-1:1,front=z>41
    const nx=x/72,ny=y/104,nz=z/100
    const spread=random()-.5,reach=4+random()*8
    const tx=front?(crop?-.56:.69*side)+spread*.81:-.14*side
    const ty=front?.67+spread:crop?-.92:.34,tz=front?-.37:crop?-.39:-.94
    const w=.066+random()*.044
    strip(3,0,111+random()*118,(t,s)=>{
      const f=s*w*(1-t*t),r=t*reach,h=.32+Math.sin(2.7*t)*1.3
      const curve=front?Math.sin(t*3.14)*(1.1+spread*1.9):0
      return [x+tx*r+nx*h+f*(ny*tz-nz*ty)+spread*Math.sin(t*3)-curve*side,
        y+ty*r+ny*h+f*(nz*tx-nx*tz)+curve,z+tz*r+nz*h+f*(nx*ty-ny*tx)]
    })
  }
  return {vertices:new Float32Array(pos),colors:new Uint8Array(colors),stroke:new Float32Array(stroke),index:new Uint16Array(index)}
}

function randomRoot(i){return 2.2+1.45*Math.sin(i*7.43)}
