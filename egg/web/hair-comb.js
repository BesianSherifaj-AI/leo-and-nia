import {partAt} from './hair-roots.js'

// Millimetres in the groom frame. The ordered scalp rows in each bake are
// the fitting surface. Comb the visible layer in banks across that surface.
const {sin,cos,PI,abs,max,min}=Math
const sat=x=>min(1,max(0,x))
const ease=x=>sat(x)**2*(3-2*sat(x))
const mix=(a,b,t)=>a+(b-a)*t
export const draped=style=>['long','curly','bob','fringe','ponytail','braid','halfup','tied'].includes(style)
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

const laneAt=i=>(i*.61803399)%1
const collar=u=>u>=.139&&u<.35
function bank(g,i,style){
  const {k,info,xyz}=g,at=i*k*3
  const side=i%2?1:-1,u=laneAt(i),r=info[i*4+3]/255-.5
  const lane=Math.round(15*u)/15,phase=lane*19+side*.81+.54*r
  const a=.997+u*2.14,frontal=u<.24,face=1-ease(u*6),back=ease((u-.60)*2.5)
  const angle=.942-1.73*u,h=sin(angle)
  const waves=style!=='fringe',z=103*h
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
  if(waves){
    // Shape one continuous crown from the part to the temples. The
    // two banks have different radii and sweep away from the brow.
    const crown=1-ease((u-.53)/.27)
    const arch=sin(21*u+.48*side)+.43*sin(42*u+side)
    const full=side<0?1:.52,lip=1-ease(u/.19)
    const start=mix(z,81-46*u,lip)+r*2.1
    const rollZ=start+lip*(3+r*5)
    const crownY=108-33*h*h+1.45*arch+1.6*r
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
      points[1][1]+=.8*f
      points[1][2]-=9*f
      points[2][2]-=14*f
      points[2][1]+=1*f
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
  if(waves&&!frontal&&i%4<2){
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
  if(waves){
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
  if(waves&&u>.155&&u<.42){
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
    // The foremost section lifts off the curved brow. The upper
    // lengths fan out from the part, then close over the top of the ear.
    if(u<.32){
      const arc=1-ease((u-.18)/.14),f=u/.32
      const dip=sin(29*u+side*.64),swing=sin(38*u+side)+r
      const fore=1-ease(u/.18),height=4*dip+2*r
      const atBrow=partAt(87-84*u)
      const front=[
        [atBrow+side*(.46+abs(r))+.7*sin(u*117),58+33*ease(u/.29)+3*r,84-82*u+2*r],
        [atBrow+side*(13+4*r),65+34*ease(u/.27)+height+side,87-82*u+3*r],
        [atBrow+side*(36+4*swing),62+32*f+height,84-101*u+3*r],
        [side*(62+18*f+3*r),44+24*f+height,67-155*u+2*dip],
        [side*(70+17*f+3*swing),15+16*f+height,49-216*u+5*dip],
        [side*(76+11*f+3*dip+5*r),-22+8*f+4*swing,33-231*u+3*swing],
        [side*(83+9*f+6*swing),-66+4*swing,42-240*u+7*dip]]
      for(let j=0;j<7;j++)for(let c=0;c<3;c++){
        const weight=j<3?fore:j<5?arc:arc*(.89+.1*dip)
        points[j][c]=mix(points[j][c],front[j][c],weight)
      }
    }
    if(u>.045&&u<.28&&i%3!==0){
      // The inside row lies against the sideburn and fans backwards
      // over the upper ear before flowing forward along the jaw.
      const q=(u-.045)/.235
      const lean=sin(6.5*q+side)
      const sideRow=[[53+17*q,39+18*q,59-40*q],[59+22*q,16+9*q,46-49*q],
        [63+24*q,-13,37-45*q],[73+16*q,-49,38-47*q]]
      for(let j=0;j<4;j++){
        const [x,y,z]=sideRow[j]
        points[3+j]=[side*(x+2*r),y+4*r,z+3*lean+3*r]
      }
    }
    if(frontal){
      // The curtain divides below the ear. A front bank falls across
      // the collar in three wide waves, separated by shallower sections.
      const fan=u/.24,roll=sin(fan*8+side+.6*r),depth=cos(fan*8+side)
      const offset=(fan-.5)*28+8*r
      const arc=[[76,-68,50],[79,-113,60],[84,-161,91],[76,-214,119],
        [80,-254,133],[84,-304,140],[76,-353,137]]
      for(let j=0;j<arc.length;j++){
        const [x,y,z]=arc[j],rise=sin(j*1.72+fan*4.8+side*.82)
        const target=[side*(x+offset+6*roll+6*rise),y+(24*roll+56*r)*j/6,
          z+6*depth+5*rise+12*r-9*fan]
        const w=j?1:.48
        for(let c=0;c<3;c++)points[j+6][c]=mix(points[j+6][c],target[c],w)
      }
    }
    if(u<.096){
      const group=min(3,Math.floor(u/.024)),q=(group-1.5)/1.5
      const wave=sin(q*3.6+side)
      const hairline=[[56,45,64],[60,23,50],[67,-10,38],[76,-44,36],[81,-82,51]]
      for(let j=0;j<hairline.length;j++){
        const [px,py,pz]=hairline[j],ripple=sin(j*1.44+side*.44+q)
        points[j+3]=[side*(px+5*r+3*q+4*ripple),py+2*r,pz-7*q+3*wave+2*r]
      }
      // Four narrow sections leave the temple at different depths.
      // Bend them around the cheek and tuck them into the collar.
      if(i%3===0&&style==='long'){
        const loose=[[57,44,70],[57,22,65],[59,-7,66],[63,-32,60],
          [74,-55,53],[79,-77,51],[77,-96,57],[73,-116,69],
          [76,-140,83],[82,-168,93]]
        for(let j=0;j<loose.length;j++){
          const [x,y,z]=loose[j],t=j/9
          const turn=j*(.81+.19*q)+side*.35+1.45*q
          points[j+3]=[side*(x+3*q+4.4*sin(turn)+2.7*r),
            y+t*(26*q+19*r),z+5*q+5*cos(turn)+4*r]
        }
      }
    }
    if(u>=.096&&u<.264&&i%3!==1){
      // Outside section sweeps over the fitted underlayer. Keep it
      // continuous from the crown so the highlight rounds the temple.
      const q=(u-.086)/.178,h=sin(q*8.7+side*.45)
      const fall=[[48+7*q,76+10*q,70-46*q],[72+10*q,57+8*q,60-47*q],
        [84+10*q,26,48-56*q],[82+7*q,-12,30-50*q],[87+7*q,-59,35-62*q]]
      for(let j=0;j<fall.length;j++){
        const [x,y,z]=fall[j]
        const w=j===0?.42:j===1?.84:1
        const pivot=points[2+j]
        const target=[side*(x+4*r+3.2*h),y+3*r+3*h,z+5*r+3*h]
        for(let c=0;c<3;c++)pivot[c]=mix(pivot[c],target[c],w)
      }
    }
    if(u>=.264&&u<.62){
      // Wrap the next section around the back of the ear. Using an
      // even angular spacing keeps the inside continuous in profile.
      const f=(u-.264)/.356,a=1.52+1.02*f
      const fit=[[74,59],[87,28],[87,-14],[88,-59]]
      for(let j=0;j<4;j++){
        const [radius,y]=fit[j],q=points[3+j]
        const depth=-116*Math.sin(a-1.57)-6+4*sin(7*f+j)+5*r
        const x=side*(radius+3*sin(8*f+j)+5*r)*sin(a)
        const weight=i%3===0?.60:.82
        q[0]=mix(q[0],x,weight)
        q[1]=mix(q[1],y,.65)
        q[2]=mix(q[2],depth,weight)
      }
    }
    // Keep the silhouette within the ear plus 40 mm, including the
    // card edges. Relax the bound again below the jaw.
    for(const point of points){
      const f=ease((point[1]+115)/64)
      // Roll the outer bank over the crown so stray arcs stay connected.
      const limit=94+2*sin(23*u+side)-.0055*max(0,point[1]-17)**2
      const d=abs(point[0])-limit
      point[0]-=side*f*.5*(d+Math.sqrt(d*d+26))
    }
  }
  if(style==='bob'){
    // Rest the short ends against the jaw with a staggered undercurl.
    // Reuse the upper sweep so the roots remain registered to the head.
    const curl=sin(u*26+side*.9),len=126+7*curl+12*r+12*back
    const [x0,,z0]=points[5]
    const rear=ease((u-.49)/.33)
    const xRear=side*((1-u)*159-5+10*r)
    points.splice(6)
    for(let j=1;j<=4;j++){
      const t=j/4,w=sin(t*3.3+.9*curl)
      const xEnd=x0*(1-.11*t*t)+side*w*9+side*5*curl*t
      const zEnd=z0+8*w+6*curl*t-(frontal?0:9*t)+r*13*t
      const comb=rear*ease(t*2)
      points.push([mix(xEnd,xRear+5*w,comb),-22-t*(len-22),mix(zEnd,-118+8*w+6*r,comb)])
    }
  }
  if(style==='curly'){
    for(let j=5;j<points.length;j++){
      const turn=(j-5)*1.77+sin(16*u+side)*1.75+3*u
      const amp=ease((j-5)/2)*(16+4*r)
      points[j][0]+=amp*sin(turn)
      points[j][2]+=amp*cos(turn)
      points[j][1]*=.9
    }
  }
  // Four groups follow the shoulder from behind the ear. Keep the
  // roots close, then let the middle lengths lie across the collar.
  const shoulder=(style==='long'||style==='curly'||style==='halfup')&&collar(u)
  const over=shoulder?u<.305:frontal
  if(shoulder){
    const f=(u-.139)/.211,section=Math.floor(4*f),lane=4*f-section-.5
    const start=58-119*f+10*r,wave=style==='curly'?7:3
    const drop=min(-232,[-332,-283,-248,-342][section]+52*r+15*roll+12*side)
    const flare=[4,13,26,8][section]+9*r+8*lane
    const path=[
      [85,-20,start*.74],[84,-54,start],[81,-86,start+3*roll],
      [82+flare*.2,-106,start+3*roll],
      [85+flare*.43,-121,start+(over?4:-10)],
      [88+flare*.71,-134,start+(over?9:-25)],
      [89+flare,-145,over?62-86*f:-92],
      [89+flare,-159,over?65-63*f:-106],
      [87+flare*.95,-179,over?64-28*f:-118],
      [84+flare*.8,-201,over?79-13*f:-127],
      [79+flare*.8,(drop-201)*.5,over?99+8*roll:-134],
      [80+flare*.97+25*lane,drop,over?129+12*roll:-139]]
    points.splice(5)
    for(let j=0;j<path.length;j++){
      const [x,y,z]=path[j],t=j/(path.length-1)
      const turn=j*1.22+phase+.85*side+lane*.9
      const swing=wave+6*ease((j-6)/4)
      points.push([side*(x+5*r+swing*sin(turn)+5*lane),y+3*t*roll+5*r,
        z+wave*cos(turn)+t*(14*r-11*lane)])
    }
  }
  // The two banks meet over the ear. Ease the abrupt change of direction
  // there without moving either the part or the contacts at the collar.
  if(style==='long'&&u<.62)for(let j=4;j<=5;j++)for(let c=0;c<3;c++){
    points[j][c]=.76*points[j][c]+.12*(points[j-1][c]+points[j+1][c])
  }
  spline(xyz,at,k,points)
  info[4*i]=(shoulder?8:0)|(over?4:0)
  info[4*i+1]=125+22*roll+38*r
  info[4*i+2]=waves&&u<.096&&i%3===0?(style==='long'?74+45*r:88+58*r):255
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
  if(style!=='fade'){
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
    const spin=.22-.92*top-.39*top*front+.27*tuft*top+.075*jitter
    const wave=.25*tuft+.13*jitter
    const height=mix(3.6+1.1*r,10.3+1.5*tuft+2.1*r+.48*jitter,top)
    const bend=sin(x*.092+z*.044)+.5*sin(z*.145-x*.077)
    for(let j=1;j<k;j++){
      const t=j/(k-1),a=spin+wave*t,run=t*reach*(.93-.19*top)
      const drift=sin(PI*t)*(.64+top*2)*wave
      const lift=height*(sin(t*(2.46+.28*bend))+.06*t)-run*run/170
      const along=run*cos(a),cross=run*sin(a)+drift,b=at+3*j
      // The front is combed sideways along the forehead arc.
      const sweep=run*(.76+.18*tuft)
      const rise=run*(.04+.15*tuft)+height*.59*sin(t*3.3)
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
        const weight=roll*(.21+.14*turn+.05*jitter)
        xyz[b]=mix(xyz[b],xx*32,weight)
        xyz[b+1]=mix(xyz[b+1],yy*32,weight)
        xyz[b+2]=mix(xyz[b+2],zz*32,weight)
      }
    }
    // Direct the fringe forward in small groups. On the sides follow
    // the temple down and towards the nape, not vertically off the skull.
    const fringe=ease((z-41)/36)*ease((y-34)/25)*ease((62-abs(x))/22)
    const panel=ease((abs(x)-42)/16)*(1-ease((y-22)/41))
    for(let j=1;j<k;j++){
      const t=j/(k-1),b=at+j*3
      const roll=sin(t*PI*.78),arc=(5+tuft*2)*roll
      const sweep=(-18+6*bend)*t
      const down=(6+10*sin(.108*x+.55))*t
      const press=(sweep*nx-down*ny)/max(.45,nz)
      const weight=fringe*(.57+.23*sin(.126*x+.3))
      xyz[b]=mix(xyz[b],32*(x+sweep+arc*nx),weight)
      xyz[b+1]=mix(xyz[b+1],32*(y+arc*1.8-down),weight)
      xyz[b+2]=mix(xyz[b+2],32*(z-press+arc*1.55+5*t),weight)
      if(panel>0){
        const sy=-9*t,sz=(-6+2*tuft+2*r)*t
        const sx=-(sy*ny+sz*nz)/nx
        const lift=sin(t*2.41)*(4.2+1.5*r)
        xyz[b]=mix(xyz[b],32*(x+sx+nx*lift),panel)
        xyz[b+1]=mix(xyz[b+1],32*(y+sy+ny*lift),panel)
        xyz[b+2]=mix(xyz[b+2],32*(z+sz+nz*lift),panel)
      }
    }
    if(style==='part'||style==='curls'){
      // Blend only the top into the new direction. The fitted temple
      // row and the nape are shared with the scissor cut.
      const f=upper*ease((67-abs(x))/23)*ease((z+67)/42)
      const part=style==='part',dir=x>23?1:-1
      const a=2.23*sin(x*.093+z*.049)+z*.063,radius=7+2.2*tuft+2*r
      for(let j=1;j<k;j++){
        const t=j/(k-1),b=at+j*3,turn=a+t*4.42
        const dx=part?dir*40*t:radius*(sin(turn)-sin(a))-12*t
        const dz=part?-16*t+5*sin(t*3):radius*(cos(turn)-cos(a))+5*t
        const h=part?12*sin(t*2.65):radius*(1-cos(t*4.7))+4*t
        const dot=dx*nx+dz*nz,up=h-(dx*dx+dz*dz)/185-dot
        xyz[b]=mix(xyz[b],32*(x+dx+up*nx),f)
        xyz[b+1]=mix(xyz[b+1],32*(y+up*ny),f)
        xyz[b+2]=mix(xyz[b+2],32*(z+dz+up*nz),f)
      }
    }
    // Tuck long outliers back inside the neighbouring curl. A soft
    // maximum preserves the curvature where a lock meets the envelope.
    for(let j=at+3;j<at+k*3;j+=3){
      const X=xyz[j]/32,Z=xyz[j+2]/32
      const high=111.8-.0065*X*X-.0032*Z*Z+1.1*sin(.14*X+.07*Z)+1.1*r
      const delta=xyz[j+1]/32-high
      xyz[j+1]-=16*top*(delta+Math.sqrt(delta*delta+5))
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
      const gather=.16*arch+.21*t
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
  // The portrait banks are combed offline. Keep the base guides for all
  // variations, including half-up, fade and the other resident's cut.
  const fit=style==='long'?source.styles.wave:style==='short'?source.styles.crop:null
  if(fit){
    const g={...fit,xyz:fit.xyz.slice(),info:fit.info.slice(),fitted:true}
    if(headwear==='hood'||headwear==='hat')cover(g,headwear==='hood')
    return g
  }
  const base=({bob:'long',curly:'long',curls:'short',fringe:'long',part:'short',fade:'short',halfup:'long',ponytail:'bun',tied:'bun',braid:'bun'})[style]||style
  const original=source.styles[base]
  if(!original)throw Error('Unknown cut '+style)
  const g={...original,xyz:original.xyz.slice(),info:original.info.slice()}
  if(base==='short'&&style!=='fade')infill(g)
  for(let i=768;i<g.n;i++){
    if(g.info[i*4]&1)continue
    if(['ponytail','tied','braid'].includes(style)||style==='halfup'&&!collar(laneAt(i))&&g.xyz[3*i*g.k+1]>850&&i%3!==1){
      gather(g,i,style)
    }else if(base==='long'){
      bank(g,i,style)
    }else if(['short','part','fade','curls'].includes(style))crop(g,i,style)
  }
  if(base==='short'&&style!=='fade'){
    tufts(g)
    if(style==='short')trim(g)
  }
  if(style!=='beard'&&(headwear==='hood'||headwear==='hat'))cover(g,headwear==='hood')
  return g
}
// Gather along the fitted skull before branching into the free lengths.
// The same point stream drives the near cards, the shadow and the solver.
function gather(g,i,style){
  const {xyz,info,k}=g,p=i*k*3
  const x=xyz[p]/32,y=xyz[p+1]/32,z=xyz[p+2]/32
  const high=style==='ponytail',short=style==='tied',plait=style==='braid'
  const r=info[4*i+3]/255-.5,angle=i*2.39996,side=x<0?-1:1
  const tie=high?73:style==='halfup'?33:short?8:-34
  if(short&&abs(x)>39&&z>38&&i%4===0){
    spline(xyz,p,k,[[x,y,z],[side*(70+9*r),29,54+12*r],[side*79,-5,41+16*r],
      [side*(83+6*r),-44,31+12*r],[side*79,-77+18*r,51+17*r],[side*88,-105+55*r,48+21*r]])
    info[i*4]=4;info[i*4+2]=110
    return
  }
  const length=plait?8:high?9:short?11:10
  const tx=(plait?5:high?11.4:10)*cos(angle),ty=tie+(high?11:10)*sin(angle),tz=high?-93:short?-117:-116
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
      // Some locks sweep across the crown before joining the tie.
      // Keeping every root on its starting side leaves a notch above it.
      if(high)xx*=1-(i%4===0?.94:.28)*ease((yy-96)/12)*(1-ease((abs(xx)-14)/18))
    }else if(plait){
      const a=f*PI*4.1+2*PI*(i%3)/3
      const d=sin(PI*min(1,f*3)*.5)*(1-.58*f)
      xx=tx+38*sin(a)*d
      yy=ty-343*f
      zz=tz-49*ease(f*2)+22*sin(2*a)*d+11*r
      info[i*4+1]=46+(i%3)*76
    }else{
      const loose=high?28:short?25:31
      const l=high?393:short?157:390
      // Keep the first few centimetres gathered before the tail fans out.
      const fan=high?ease((f-.17)*2.6):ease(f*3)
      xx=tx+(loose*cos(angle)+11*sin(f*11+angle))*fan
      yy=ty+sin(PI*f)*(high?38:15)-l*f**1.38+f*89*r
      zz=tz-(high?74:45)*ease(f*3)+f*20*sin(angle+f*8)+f*24*r+19*ease(f)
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
