import {partAt} from './hair-roots.js'

// Millimetres in the groom frame. The ordered scalp rows in each bake are
// the fitting surface. Comb the visible layer in banks across that surface.
const {sin,cos,PI,abs,max,min}=Math
const sat=x=>min(1,max(0,x))
const ease=x=>sat(x)**2*(3-2*sat(x))
const mix=(a,b,t)=>a+(b-a)*t
export const draped=style=>['long','curly','bob','fringe','ponytail','braid','halfup','tied','wavy'].includes(style)
export const cropped=style=>['short','spiky','fade','part','cap','curls'].includes(style)

function spline(xyz,at,k,controls){
  for(let j=0;j<k;j++){
    const u=j*(controls.length-1)/(k-1),i=min(controls.length-2,Math.floor(u)),t=u-i
    const a=controls[max(0,i-1)],b=controls[i],c=controls[i+1],d=controls[min(i+2,controls.length-1)]
    for(let h=0;h<3;h++){
      const v=.5*(c[h]-a[h]),w=.5*(d[h]-b[h]),s=c[h]-b[h]
      xyz[at+3*j+h]=32*(b[h]+t*(v+t*(3*s-2*v-w+t*(v+w-2*s))))
    }
  }
}

function bank(g,i,style){
  const {k,info,xyz}=g,at=i*k*3
  const side=i%2?1:-1,u=(i*.61803399)%1,r=info[i*4+3]/255-.5
  const lane=Math.round(15*u)/15,phase=lane*19+side*.81+.54*r
  const a=.997+u*2.14,frontal=u<.205,face=1-ease(u*6),back=ease((u-.60)*2.5)
  const angle=.942-1.73*u,h=sin(angle)
  const waves=style==='long',z=103*h
  const part=waves?partAt(z):4.4+3.8*h+sin(10*h)
  const top=waves?101*Math.sqrt(max(.04,cos(angle)**2-(part/86)**2)):101*cos(angle)
  const root=waves?part+side*(.87+1.1*abs(r))+.27*sin(38*u+side):part+side*(.45+2.1*abs(r))+1.8*sin(38*u+side)
  const s=sin(a)*side,c=cos(a)
  const lift=waves?2.3*sin(51*u)+5*r+2.4*sin(phase)+1.7*side:3.8*sin(51*u)+5*r+3.5*sin(phase)
  const high=118-39*h*h+(waves?lift*.47+side*2:lift*.34)
  const roll=sin(phase),sway=side*(14+6*roll)
  const x=(101+lift)*s,z0=(122+lift)*c-8
  const points=[
    [root,top+1.9,z],
    waves?[root+side*(14+5*r),high-5,z+5*h+1.8*side]:[root+side*(12+5*r),high-3,z+4*h],
    waves?[part+side*(44-21*back),high-5,z*.87+z0*.23+4*sin(phase)]:[part+side*(45-25*back),high-7,z*.83+z0*.31],
    [s*88,75+lift-27*face,z*.28+z0*.78],
    [x,28+7*roll,z0-3+4*roll],
    [x+sway,-24+7*roll,z0-17+9*roll],
    [x+side*(2+7*roll),-73+6*roll,z0-6+9*roll]
  ]
  // Keep the part rooted. The leading wave turns away from the cheek,
  // then the front tresses turn back over the collar.
  if(frontal){
    const reach=side*(87+42*u+9*roll)
    points.push([reach,-122,39+13*face+11*roll],[reach+sway,-173,80+11*r],
      [reach+sway*1.6,-220,109+12*roll],[reach-sway,-268,130+10*roll],
      [reach-sway*1.8,-309+17*roll,139+19*r],[reach,-348+27*roll+30*r,117+11*roll])
  }else{
    const rear=-139+26*abs(s)+lift,reach=x+side*(24*(1-back)+6*roll)
    points.push([reach,-127,z0*.55+rear*.45],[reach+18+6*roll,-186+16*roll,rear-8*roll],
      [reach-6,-244+16*roll,rear-14],[reach-22-7*roll,-305+14*roll,rear+10*roll],
      [reach-sway*.4,-358+13*roll,rear-6],[reach+14+9*roll,-405+32*roll+37*r,rear+8*roll])
  }
  if(u>.69){
    // Fan the rear locks out from a whorl. Bringing both banks back to
    // x=0 at the nape twists them across one another in the top view.
    const f=ease((u-.69)/.23),q=(1-u)/.31
    const lane=side*(q*69+4*r)
    const rear=[[root,103-9*q,-7-22*q],[lane*.23+12,116-10*q,-39-13*q],
      [lane*.56,98-11*q,-83+6*q],[lane*.89,70-9*q,-109+11*q+3*r],
      [lane,27,-125+29*q*q+4*r],[lane+3*roll,-24,-126+30*q*q+5*roll],
      [lane+5*roll,-73,-130+24*q*q+5*roll]]
    if(!waves){rear[0]=[root,104-9*q,-20-19*q];rear[1]=[lane*.23,110-10*q,-48-13*q]}
    for(let j=0;j<rear.length;j++)for(let c=0;c<3;c++)points[j][c]=mix(points[j][c],rear[j][c],f)
  }
  if(style==='fringe'){
    for(let j=5;j<points.length;j++){
      points[j][0]=x+side*(3+2*roll)+side*.9*max(0,j-6)
      if(j<7)points[j][2]=z0
    }
    if(u<.14&&i%5){
      const xx=side*u*410,drift=4*roll+4*r
      points.splice(0,points.length,[xx*.49,92,39],[xx*.66,101,57],[xx*.8,89,82-13*abs(xx)/56],
        [xx+drift,63,102-16*abs(xx)/56],[xx+drift,37,108-18*abs(xx)/56],[xx,8+3*r+2*roll,105-18*abs(xx)/56])
    }
  }
  if(style==='wavy'){
    // Shorten by re-combing the free length. Flattening its Y alone would
    // leave the original shoulder spread sticking out sideways.
    points.splice(6)
    const nape=1-ease((c+.74)/1.08)
    points[4]=[s*(87+lift*.45),32+5*roll,z0+7*roll]
    points[5]=[s*(90+lift*.45),-3+6*roll,z0-9+6*roll]
    points.push([s*(94+6*roll),-33+7*roll,z0+3+7*roll],
      [s*(87+6*roll),-56-22*nape+11*r,z0+11*roll],
      [s*(81+6*roll),-70-33*nape+18*r,z0-11+5*roll])
  }else if(style==='long'&&u<.128){
    // Overlapping shorter sweeps grow tangentially out of the front
    // part, then bow out over the temple before rejoining the lengths.
    const gather=min(1,u/.093),shift=5*roll+8*r
    const regular=points.slice(0,7),join=ease((u-.031)/.097)
    points[0]=[root,58+10*gather,82-6*gather]
    points[1]=[part+side*(14+3*r),71+16*gather+shift*.45,87-4*gather]
    points[2]=[part+side*(43+shift*.55),69+17*gather,82-12*gather+shift*.44]
    points[3]=[side*(69+4*roll+7*gather),50+6*roll,70-18*gather+shift*.58]
    points[4]=[side*(85+shift),20+9*roll,53-14*gather+shift]
    points[5]=[side*(90+shift),-13+9*roll,37-17*gather+shift]
    points[6]=[side*(91+shift),-61+10*roll,49-19*gather+shift]
    for(let j=0;j<7;j++)for(let h=0;h<3;h++)points[j][h]=mix(points[j][h],regular[j][h],join)
  }
  if(style==='long'){
    // Shape one continuous crown from the part to the temples. The
    // two banks have different radii and sweep away from the brow.
    const crown=1-ease((u-.53)/.27)
    const arch=sin(21*u+.48*side)+.43*sin(42*u+side)
    const full=side<0?1:.52,lip=1-ease(u/.19)
    const start=mix(z,81-46*u,lip)+r*2.1
    const rollZ=start+lip*(3+r*5)
    const crownY=114-37*h*h+3.5*arch+3*r
    const frontY=58+10*ease(u/.088)
    const scalp=mix(top+1.85,frontY,lip)
    const bank=[
      [partAt(start)+side*(.72+abs(r)),scalp-2*lip,start-2.7*lip],
      [partAt(start)+side*(13+3*r),mix(crownY,frontY+12,lip),rollZ+1.6*arch-1.7*lip],
      [partAt(start)+side*(37+6*full),mix(crownY+1.3*full,frontY+13+5*full,lip),rollZ*.91+z0*.11-9*full+5*r+4*lip],
      [s*87,73-22*lip+3*arch+4*r,start*.21+z0*.82-7*full+10*lip+4*r]
    ]
    for(let j=0;j<4;j++)for(let c=0;c<3;c++)points[j][c]=mix(points[j][c],bank[j][c],crown)
    // A few small locks turn back across the crown. The part fades
    // under the sweep as it approaches the rear whorl.
    if(u>.28&&u<.74&&i%4<2){
      const f=sin(PI*(u-.28)/.46)
      points[0][0]-=side*7*f
      points[1][0]-=side*9*f
      points[1][1]+=3*f
      points[1][2]-=9*f
      points[2][2]-=14*f
      points[2][1]+=2*f
    }
    const drift=sin(10*u+side*.92)+.31*r
    const frontBand=1-ease((u-.15)/.27)
    const arc=1-ease((u-.10)/.18)
    const inner=i%4===2
    for(let j=3;j<=6;j++){
      const t=(j-3)/3
      const move=frontBand*sin(t*2.52)
      points[j][2]-=move*(17+12*drift+4*side+10*r)
      if(u<.19){
        const f=1-ease(u/.19)
        points[j][2]+=f*(10+13*r)*sin(t*PI)
        points[j][0]-=side*(i%3===0?9:1)*f
      }
      points[j][0]+=side*(move*(7+6*drift)+sin(PI*t)*4)
      points[j][2]+=sin(1.87*j+u*6+side*.43)*ease((j-3)/2)*(frontal?12:19)
    }
    if(frontal){
      const lane=side*(91+14*drift+7*r)
      points[6][2]-=(inner?11:2)+15*(1-arc)
      points[7]=[lane+8*side*drift,-115+12*r,16+19*drift+22*r]
      points[8]=[lane+16*side,-166+14*r,63+21*r+12*drift]
      points[9]=[lane+19*side,-225+13*r,107+18*drift+24*r]
      for(let j=9;j<points.length;j++){
        points[j][0]=mix(points[j][0],side*(92+17*drift+19*r+20*sin(j*1.35+u*8)),.62)
        points[j][1]+=16*sin(i*1.23)*ease((j-8)/4)
      }
    }else{
      for(let j=7;j<points.length;j++){
        const phase=j*1.87+u*4.4+side*.63
        points[j][2]+=16*sin(phase)+22*r+10*drift
        points[j][0]+=side*(14*cos(phase)+11*r)
      }
    }
  }
  if(style==='long'&&!frontal&&i%4<2){
    // These inner lengths bridge the air channels between adjacent waves.
    // Ease the root direction into a more even spread behind the neck.
    const inner=side*(1-u)*148
    for(let j=4;j<points.length;j++){
      const t=ease((j-3)/4)
      const xx=inner+10*sin(j*1.7+1.4*u)+8*r
      points[j][0]=mix(points[j][0],xx,t*.79)
      points[j][2]=mix(points[j][2],-139+26*(1-u)+14*r+14*sin(j*1.58+u*4),t*.62)
      points[j][1]+=t*(16+23*r)
    }
  }
  if(style==='long'){
    // Layer the ends at different heights instead of trimming one shelf.
    const wave=sin(27*u+side*1.39),height=30*wave+17*roll+35*r
    for(let j=5;j<points.length;j++){
      const t=(j-5)/(points.length-6)
      points[j][1]+=t*t*height
      if(!frontal){
        const f=ease((j-7)/3)
        const phase=1.67*j+4.1*u+side*.51
        points[j][2]=mix(points[j][2],-140+22*sin(phase)+25*r+7*wave,.65*f)
        points[j][0]+=9*f*sin(phase+.85)
        const fan=ease((j-7)/4)
        points[j][2]+=fan*(19*r+8*wave-3)+fan*6*sin(j*1.54+4*u)
        points[j][1]-=fan*(12+sin(42*u)*12)
      }
      const ribbon=sin(1.89*j+5*u+side+wave)
      if(!frontal)points[j][2]+=ease((j-5)/3)*(9*sin(j*1.75+1.7*u+side*.46)+13*r-5)
      points[j][0]+=ease((j-4)/3)*ribbon*(frontal?9:11)
      if(frontal)points[j][2]+=(8+5*roll)*sin(1.67*j+phase*.24)*sin(PI*t)
    }
  }
  if(style==='long'&&u>.155&&u<.42){
    // Some mid-length sections drape over the outside of the neck
    // before slipping behind the shoulder. They end at staggered levels.
    const q=(u-.155)/.265,f=sin(PI*q)*.65
    for(let j=5;j<points.length;j++){
      const amount=f*ease((j-4)/2)
      const t=j-5
      const lane=side*(96+15*sin(t*1.12+q*6)+21*ease(t/3)+8*r)
      const curl=22*sin(t*1.6+q*4+side*.86)
      const back=8-15*q+curl-130*ease((t-.7)/2.9)
      points[j][0]=mix(points[j][0],lane,amount)
      points[j][1]=mix(points[j][1],-23-t*(37+5*r+5*q),amount)
      points[j][2]=mix(points[j][2],back,amount)
    }
  }
  if(style==='long'&&u<.25&&i%5<2){
    // Fine overlaid sections follow the temple and tuck behind the ear.
    // Their roots overlap the part but their ends sit inside the wave.
    const f=u*4
    const cheek=[[side*(62+7*f),55+5*r,67-31*f],[side*(78+5*r),21,54-45*f],
      [side*(84+5*r),-17,46-49*f],[side*(86+4*r),-62,36-48*f]]
    for(let j=0;j<4;j++)for(let c=0;c<3;c++)points[3+j][c]=mix(points[3+j][c],cheek[j][c],.92)
  }
  if(waves){
    // Alternate near and far sections over the shoulder. Let shorter
    // sections turn in over the back while the long ones turn out.
    if(u>.29){
      const wave=sin(32*u+1.2*side),q=.5+.5*wave
      const a=sin(u*12+side)*.72
      for(let j=7;j<=12;j++){
        const t=j-7,f=ease(t/2)
        const depth=-127-15*q+(17+8*q)*sin(2.02*t+1.26+a+q*.9)+13*r
        points[j][2]=mix(points[j][2],depth,.76*f)
        points[j][1]+=f*(28*q+23*(1-q)*r-17)
        points[j][0]+=side*f*15*sin(1.6*t+wave)
      }
    }
    // The shallow cheek curl grows out of the tucked section. Leave
    // the rest on the ear to support it when viewed from above.
    if(u<.089&&i%5===0){
      const q=u/.089,depth=7*sin(5*q+side)+9*r
      const curl=[[69,56,70],[81,26,59],[78,-9,52],[80,-41,53],
        [90,-69,51],[96,-101,43],[91,-131,43],[87,-156,56],
        [96,-177,72],[101,-202,83]]
      for(let j=0;j<curl.length;j++){
        const [px,py,pz]=curl[j],t=j/9,sweep=sin(j*1.23+side+.84*q)
        points[j+3]=[side*(px+2.5*sweep+6*r-3)+4,py+t*t*(48*r+27*q),
          pz+depth-8*q+3*sweep]
      }
    }
  }
  spline(xyz,at,k,points)
  info[4*i]=frontal?4:0
  info[4*i+1]=125+22*roll+38*r
  info[4*i+2]=waves&&u<.089&&i%5===0?86+71*r:255
}

// The bake samples the sides much more densely than the top. Move a
// subset to a spiral around the whorl, fitting the scalp by its ordered
// rows rather than stretching the original sideburn guides up the head.
function infill(g){
  const {xyz,info,k}=g
  let row=0
  for(let i=768;i<g.n;i++){
    const j=i*k*3
    if(info[i*4]&1||xyz[j+1]>57*32||xyz[j+2]>41*32||i%7>=3)continue
    const a=row++*2.399963,r=.08+.92*Math.sqrt(i*.754877666%1)
    const x=5+47*r*cos(a),z=-37+48*r*sin(a)
    let weight=0,height=0
    for(let h=0;h<768;h++){
      const m=h*3*k
      if(xyz[m+1]<25*32)continue
      const d=1/(14+(xyz[m]/32-x)**2+(xyz[m+2]/32-z)**2)**2
      weight+=d;height+=d*xyz[m+1]
    }
    xyz[j]=x*32;xyz[j+1]=height/weight;xyz[j+2]=z*32
    info[4*i+2]=255
  }
}

function crop(g,i,style){
  const {k,xyz,info}=g,at=i*k*3
  const x=xyz[at]/32,y=xyz[at+1]/32,z=xyz[at+2]/32
  const upper=ease((y-21)/54),front=ease((z-8)/68),side=x<0?-1:1
  const phase=.24*Math.round(x/6)*6+.09*z,r=info[4*i+3]/255-.5
  if(style==='curls'&&upper>.05){
    const turn=phase+side*1.5,rx=sin(turn),rz=cos(turn)
    const radius=9+upper*6+4*r
    for(let j=1;j<k;j++){
      const t=j/(k-1),w=ease(t*4),a=turn+t*5.52,b=at+j*3
      const height=radius*(1-cos(t*5.35))
      xyz[b]=32*(x+upper*radius*w*(sin(a)-rx*.66)+x*.15*w)
      xyz[b+1]=32*(y+height+9*w)
      xyz[b+2]=32*(z+radius*w*(cos(a)-rz*.66)+z*.15*w)
    }
    return
  }
  if(style==='short'){
    // Parallel flow away from a whorl a little off the rear centre.
    // Work on the local tangent plane so side locks follow the skull.
    const d=Math.hypot(x/72,y/107,z/105)
    const nx=x/(72*d),ny=y/(107*d),nz=z/(105*d)
    const dot=.115*nx+.89*ny-.44*nz
    let tx=nx*dot-.115,ty=ny*dot-.89,tz=nz*dot+.44
    // Around the eye of the whorl the hair turns across its centre,
    // then opens out. Diverging straight from a point leaves a bare disk.
    const around=1-ease((Math.hypot(x-7,z+42)-12)/25)
    tx-=.39*around
    tz+=.13*around
    const normal=nx*tx+ny*ty+nz*tz
    tx-=nx*normal;ty-=ny*normal;tz-=nz*normal
    const mag=Math.hypot(tx,ty,tz)||1
    tx/=mag;ty/=mag;tz/=mag
    const bx=ny*tz-nz*ty,by=nz*tx-nx*tz,bz=nx*ty-ny*tx
    const top=upper*ease((67-abs(x))/24),jitter=sin(i*837.13)
    const reach=mix(12,40+10*r,top),tuft=sin(.16*x+.073*z)+.53*cos(.19*z-.11*x)
    // The upper locks fall into larger groups. The arch continues over
    // the front of the head before curling down, so each tip is nested
    // in the group below it instead of turning up into the skyline.
    const fore=ease((z-9)/54)*ease((y-26)/33)
    const spin=-.28-.34*top-.44*top*front+.16*tuft*top+.08*jitter
    const wave=.25*tuft+.13*jitter
    const height=mix(3.2+1.1*r,12.3+1.7*tuft+2.3*r+1.2*jitter,top)
    for(let j=1;j<k;j++){
      const t=j/(k-1),a=spin+wave*t,run=t*reach*(.93-.19*top)
      const drift=sin(PI*t)*(.64+top*2)*wave
      const lift=height*(sin(t*(2.67+.13*jitter))+.19*t)-run*run/176
      const along=run*cos(a),cross=run*sin(a)+drift,b=at+3*j
      // The front is combed sideways along the forehead arc.
      const sweep=run*(.76+.18*tuft)
      const rise=run*(.08+.13*tuft)+height*.62*sin(t*3.3)
      const back=(sweep*nx-rise*ny)/max(nz,.36)
      const flip=fore*ease((z-31)/34)*ease((53-abs(x))/25)*sin(PI*t*.75)
      xyz[b]=32*(x+mix(tx*along+bx*cross,-sweep,fore)+nx*lift)
      xyz[b+1]=32*(y+mix(ty*along+by*cross,rise,fore)+ny*lift+flip*(3+tuft))
      xyz[b+2]=32*(z+mix(tz*along+bz*cross,back,fore)+nz*lift+flip*(7+3*tuft))
    }
    // Give the leading sections a common rolled edge above the brow.
    // Only the outer part of the sweep gets this extra lift.
    const roll=ease((z-45)/25)*ease((y-43)/19)*ease((54-abs(x))/20)
    if(roll>0){
      const fan=sin(.135*x+.04*z),turn=cos(.16*x-.021*z)
      for(let j=1;j<k;j++){
        const t=j/(k-1),b=at+j*3,curl=sin(PI*t)
        const xx=x-(17+6*turn)*t+6*fan*curl
        const yy=y+(18+2*turn)*curl+8*t+2*r
        const zz=z+(17+4*fan)*t+3*sin(PI*t*1.7)+3*r
        const weight=roll*(.19+.09*turn+.06*jitter)
        xyz[b]=mix(xyz[b],xx*32,weight)
        xyz[b+1]=mix(xyz[b+1],yy*32,weight)
        xyz[b+2]=mix(xyz[b+2],zz*32,weight)
      }
    }
    // Tuck long outliers back inside the neighbouring curl. A soft
    // maximum preserves the curvature where a lock meets the envelope.
    for(let j=at+3;j<at+k*3;j+=3){
      const X=xyz[j]/32,Z=xyz[j+2]/32
      const high=111.8-.0056*X*X-.0026*Z*Z+1.4*sin(.14*X+.07*Z)+1.2*r
      const delta=xyz[j+1]/32-high
      xyz[j+1]-=16*top*(delta+Math.sqrt(delta*delta+5))
    }
    return
  }
  if(style==='part'&&upper>.18){
    const s=x>28?1:-1,dx=s*(20+22*upper+6*r)
    for(let j=1;j<k;j++){
      const t=j/(k-1),w=sin(PI*t),h=at+j*3
      const xx=80*Math.tanh((x+dx*t)/80)+x*(1-t)*.09,zz=z-28*t+10*w*front
      const yy=max(16,105*Math.sqrt(max(.01,1-(xx/87)**2-(zz/116)**2)))
      xyz[h]=32*xx
      xyz[h+1]=32*(mix(y,yy,ease(t*4))+w*(13+9*front+5*r))
      xyz[h+2]=32*zz
    }
    return
  }
  for(let j=1;j<k;j++){
    const t=j/(k-1),w=sin(t*PI),h=at+j*3
    const lift=upper*(3+4*front+3.4*sin(phase)+4*r)
    if(style==='fade'){
      const ratio=.12+.88*upper
      for(let c=0;c<3;c++)xyz[h+c]=mix(xyz[at+c],xyz[h+c],ratio)
    }else{
      xyz[h]+=32*upper*(w*6*sin(phase+4*t)-t*5)
      xyz[h+1]+=32*(lift*w+t*upper*(5+4*sin(phase)))
      xyz[h+2]+=32*front*upper*(9*w+7*t+5*sin(t*5+phase)*w)
      const arch=ease((abs(x)-48)/19)*ease((27-y)/26)*ease((z+66)/20)
      xyz[h]+=32*side*arch*1.4*w
      xyz[h+1]-=32*arch*3*t
      if(y<26&&z<47){
        // Comb short sideburns around the ear without a row of hard hooks.
        const blend=.52*ease((26-y)/14)
        xyz[h]=mix(xyz[h],32*(x+side*(2+3*sin(t*2.5))),blend)
        xyz[h+1]=mix(xyz[h+1],32*(y-t*(12+6*r)),blend)
        xyz[h+2]=mix(xyz[h+2],32*(z-t*(7+5*r)),blend)
      }
    }
  }
}

// Cluster neighbouring guides around curved, staggered centres. Keep
// the individual roots and tips spread, and merge the middle sections.
function tufts({xyz,info,k,n}){
  const stride=k*3,keys=new Map()
  for(let i=768;i<n;i++){
    const p=i*stride
    if(info[4*i]&1||xyz[p+1]<32*34)continue
    const x=xyz[p]/32,z=xyz[p+2]/32
    const row=Math.round((z+3*sin(.11*x))/14)
    const col=Math.round((x+6*sin(row*7.41)+.37*z)/15)
    const key=100*row+col
    if(!keys.has(key))keys.set(key,[])
    keys.get(key).push(p)
  }
  const sums=new Float32Array(stride)
  for(const [key,locks] of keys){
    if(locks.length<3)continue
    sums.fill(0)
    for(const p of locks)for(let j=0;j<stride;j++)sums[j]+=xyz[p+j]/locks.length
    const phase=key*2.399963
    for(const p of locks)for(let j=1;j<k;j++){
      const t=j/(k-1),h=p+j*3,arch=sin(PI*t)
      const gather=.18*arch+.14*t
      for(let c=0;c<3;c++)xyz[h+c]=mix(xyz[h+c],sums[j*3+c],gather)
      xyz[h]+=32*arch*(2.4*sin(phase+4.3*t)+1.8*cos(phase))
      xyz[h+1]+=32*arch*(1.76*cos(phase)+.88*sin(phase+t*4.1))
      xyz[h+2]+=32*arch*1.8*cos(phase+3.1*t)
    }
  }
}

// A larger curl needs a shorter chord. Measure after the neighbouring
// locks have gathered so an unruly tuft cannot add several centimetres.
function trim({n,k,xyz,info}){
  for(let i=768;i<n;i++){
    if(info[i*4]&1)continue
    const at=i*k*3,x=xyz[at]/32,y=xyz[at+1]/32
    const top=ease((y-21)/54)*ease((67-abs(x))/24)
    const reach=mix(12,35.2+9.6*info[i*4+3]/255,top)
    let arc=0
    for(let j=at+3;j<at+k*3;j+=3)arc+=Math.hypot(xyz[j]-xyz[j-3],xyz[j+1]-xyz[j-2],xyz[j+2]-xyz[j-1])
    const scale=reach*32/max(arc,1)
    for(let j=at+3;j<at+k*3;j++)xyz[j]=mix(xyz[at+j%3],xyz[j],scale)
  }
}

export function comb(source,style,headwear){
  const base=({curls:'short',fringe:'long',part:'short',fade:'short',wavy:'long',halfup:'long',ponytail:'bun',tied:'bun',braid:'bun'})[style]||style
  const original=source.styles[base]
  if(!original)throw Error('Unknown cut '+style)
  const g={...original,xyz:original.xyz.slice(),info:original.info.slice()}
  if(style==='short')infill(g)
  for(let i=768;i<g.n;i++){
    if(g.info[i*4]&1)continue
    if(['bun','ponytail','tied','braid'].includes(style)||style==='halfup'&&g.xyz[3*i*g.k+1]>1440){
      gather(g,i,style)
    }else if(style==='wavy'||style==='long'||style==='fringe'){
      bank(g,i,style)
    }else if(['short','part','fade','curls'].includes(style))crop(g,i,style)
  }
  if(style==='short'){
    tufts(g)
    trim(g)
  }
  if(style!=='beard'&&(headwear==='hood'||headwear==='hat'))cover(g,headwear==='hood')
  return g
}
// Gather along the fitted skull before branching into the free lengths.
// The same point stream drives the near cards, the shadow and the solver.
function gather(g,i,style){
  const {xyz,info,k}=g,p=i*k*3
  const x=xyz[p]/32,y=xyz[p+1]/32,z=xyz[p+2]/32
  const high=style==='ponytail',bun=style==='bun',short=style==='tied',plait=style==='braid'
  const r=info[4*i+3]/255-.5,angle=i*2.39996,side=x<0?-1:1
  const tie=high?73:style==='halfup'?33:short?8:-34
  if((short||bun)&&abs(x)>39&&z>38&&i%4===0){
    spline(xyz,p,k,[[x,y,z],[side*(70+9*r),29,54+12*r],[side*79,-5,41+16*r],
      [side*(83+6*r),-44,31+12*r],[side*79,-77+18*r,51+17*r],[side*88,-105+55*r,48+21*r]])
    info[i*4]=4;info[i*4+2]=110
    return
  }
  const length=plait?8:high?9:short?11:10
  const tx=(plait?5:10)*cos(angle),ty=tie+10*sin(angle),tz=high?-93:short?-117:-116
  const u0=x/79,v0=y/104,w0=z/105
  const end=Math.atan2(tie/104,-tz/112)
  const a0=Math.atan2(u0,w0),a1=side*PI
  const height=Math.asin(min(.998,max(-.998,v0)))
  for(let j=1;j<k;j++){
    const t=min(1,j/length),f=max(0,(j-length)/(k-1-length)),b=p+3*j
    let xx,yy,zz
    if(j<length){
      const a=mix(a0,a1,t),rise=(z>0?.47:.095)*sin(t*PI)
      const h=mix(height,end,t)+rise
      const lift=sin(t*PI)*(5+r*4)
      const w=ease((t-.71)/.29)
      xx=mix((83+lift)*sin(a)*cos(h),tx,w)
      yy=mix((109+lift)*sin(h),ty,w)
      zz=mix((118+lift)*cos(a)*cos(h),tz,w)
    }else if(bun){
      const a=angle+f*6.8,d=(39+r*7)*sin(PI*f)**.66
      xx=tx+d*cos(a);yy=ty+d*sin(a)+f*8;zz=tz-67*f
    }else if(plait){
      const a=f*PI*4.1+2*PI*(i%3)/3
      const d=sin(PI*min(1,f*3)*.5)*(1-.58*f)
      xx=tx+38*sin(a)*d
      yy=ty-343*f
      zz=tz-49*ease(f*2)+22*sin(2*a)*d+11*r
      info[i*4+1]=46+(i%3)*76
    }else{
      const loose=high?51:short?25:31
      const l=high?393:short?157:390
      xx=tx+(loose*cos(angle)+11*sin(f*11+angle))*ease(f*3)
      yy=ty+sin(PI*f)*(high?38:15)-l*f**1.38+f*89*r
      zz=tz-(high?79:45)*ease(f*3)+f*20*sin(angle+f*8)+f*24*r+19*ease(f)
    }
    xyz[b]=32*xx;xyz[b+1]=32*yy;xyz[b+2]=32*zz
  }
  info[i*4]=0
}

function cover(g,hood){
  const {xyz,k}=g
  for(let i=768*k*3;i<xyz.length;i+=3){
    const x=xyz[i]/32,y=xyz[i+1]/32,z=xyz[i+2]/32
    const weight=ease((y+(hood?132:17))/(hood?69:43))
    if(!weight)continue
    const reach=Math.sqrt((x/(hood?89:85))**2+((y-9)/111)**2+(z/111)**2)
    if(reach<1)continue
    const scale=mix(1,1/reach,weight)
    xyz[i]=32*x*scale;xyz[i+1]=32*(9+(y-9)*scale);xyz[i+2]=32*z*scale
  }
}
