// A finished kit retains every part's pivot. A reshaped design uses the general builder.
import {gadgets} from './kits.js'
import {modelBatch} from './model-batch.js'
const pi=Math.PI,half=pi/2,front=[-half,0,0],across=[0,0,-half],face=[0,0,0]
const steel=0xb8b7ac,iron=0x343839,black=0x181e21,brass=0xc89c56,ivory=0xefe3c7
const stamp=ps=>ps.map(p=>[p.name,p.shape,...p.at,...p.size,...p.tilt].join('/')).join('|')
const templates=new Map(Object.entries(gadgets).filter(([,t])=>!t.benchKind&&!t.compassPart).map(([key,t])=>[stamp(t.parts),key]))
export function pattern(t){
  if(t.food&&t.parts?.[0]?.shape==='dome')return 'meal'
  return t.parts?.length&&templates.get(stamp(t.parts))
}
export function craft(key,t,i){
  const q=t.parts[i],{name,color:c,size:[w,h,d]}=q
  const b=modelBatch(),{box,rod,loop,oval,pipe,lathe,finish}=b
  const colour=n=>t.parts.find(p=>p.name===n)?.color||c
  const sides=[-1,1]
  const paint=(r=.12)=>box(c,0,0,0,w,h,d,r)
  const post=(col,x,z,r,lo,hi)=>rod(col,[x,lo,z],[x,hi,z],r,r,24)
  const pin=(x,y,z,r=.065)=>rod(steel,[x,y,z],[x,y,z-.042],r,r,8)
  if(name==='wheel'){
    finish('rubber')
    const radius=h/2
    lathe(c,0,0,0,[[.54,-.37],[.7,-.49],[.89,-.46],[.97,-.32],[.98,.32],[.89,.46],[.7,.49],[.54,.37],[.54,-.37]].map(([r,y])=>[radius*r,w*y]),across)
    for(let j=0;j<28;j++){
      const a=j*pi/14
      box(iron,0,.978*radius*Math.cos(a),.978*radius*Math.sin(a),w*.7,radius*.043,radius*.158,.014,[a,.14,0])
    }
    finish('steel')
    rod(iron,[-w*.48,0,0],[w*.48,0,0],radius*.59,radius*.59,24)
    for(const sign of sides){
      const x=sign*w*.47
      loop(steel,x,0,0,radius*.56,radius*.052,[0,half,0])
      rod(key==='car'?ivory:steel,[x,0,0],[x*1.05,0,0],radius*.51,radius*.4,24)
      oval(brass,x*1.06,0,0,.055,radius*.23,radius*.23)
      for(let j=0;j<6;j++)oval(iron,x*1.055,radius*.32*Math.sin(j*pi/3),radius*.32*Math.cos(j*pi/3),.018,.045,.045,face,7)
    }
  }else if(name==='seat'||name==='back'){
    finish('leather');paint(.28)
    for(let j=-2;j<=2;j++){
      const x=w*j*.183
      if(name==='back')box(c,x,0,-d*.38,w*.175,h*.89,d*.36,.15)
      else box(c,x,h*.37,0,w*.175,h*.36,d*.89,.15)
    }
  }else if(name.includes('lamp')||name==='eye'){
    finish('steel')
    if(name==='lamp')post(iron,0,0,.43,-.5,-.22)
    else{
      rod(iron,[0,0,d*.26],[0,0,-d*.39],w*.56,w*.54,24)
      loop(steel,0,0,-d*.36,w*.5,w*.045,face)
    }
    finish('lens')
    if(name==='lamp')oval(c,0,0,0,.43,.5,.43)
    else oval(c,0,0,-d*.38,w*.44,h*.44,d*.22)
  }else if(key==='car'){
    if(name==='body'){
      paint(.42)
      box(iron,0,-.62,0,4.45,.47,8.74,.2)
      finish('steel')
      for(const z of [-4.48,4.48]){
        box(steel,0,-.42,z,4.52,.31,.31,.14)
        box(black,0,-.45,z*1.034,2,.06,.03,.01)
      }
      for(const z of [-2.9,2.9])rod(iron,[-2.65,-1.6,z],[2.65,-1.6,z],.18)
      for(const s of sides){
        box(brass,s*2.29,.32,0,.055,.065,8.13)
        box(iron,s*2.05,-1.14,0,.59,.28,3.3,.1)
        for(const z of [-2.9,2.9]){
          box(c,s*2.25,-.31,z,.92,.23,2.47,.105)
          box(iron,s*1.92,-1,z,.25,1.25,.55,.12)
        }
        box(0xa2261e,s*1.65,.21,4.47,.63,.36,.17,.09)
      }
      box(black,0,.15,-4.505,1.76,1.23,.14,.06)
      for(let j=-5;j<=5;j++)box(steel,j*.14,.14,-4.58,.061,1.07,.06,.028)
    }else if(name==='hood'){
      paint(.29)
      for(const s of sides)for(let j=0;j<6;j++)box(iron,s*2.096,0,-.72+j*.29,.04,.39,.13,.018,[.2,0,0])
    }else{
      finish('rubber');loop(c,0,0,0,.64,.088,face)
      finish('steel')
      for(let j=0;j<3;j++)rod(steel,[0,0,0],[.62*Math.cos(j*pi*2/3),.62*Math.sin(j*pi*2/3),0],.048)
      rod(iron,[0,0,.06],[0,-.76,-.81],.102);oval(brass,0,0,.06,.17,.17,.08)
    }
  }else if(key==='robot'){
    if(name==='head'){
      finish('steel');paint(.52)
      box(black,0,0,-1.44,2.94,1.86,.28,.137)
      for(const s of sides)rod(iron,[s*1.54,0,0],[s*1.69,0,0],.55)
    }else if(name==='body'){
      finish('steel');paint(.53)
      box(iron,0,-1.62,0,3.89,.85,3.34,.25)
      box(iron,0,.05,-1.683,2.97,2.38,.13,.058)
      box(c,0,.05,-1.757,2.79,2.21,.067)
      for(const s of sides)for(const j of sides)pin(1.18*s,.05+j*.9,-1.79,.1)
      for(let j=0;j<4;j++)box(iron,0,j*.22-.54,-1.805,1.27,.099,.042)
      for(let j=0;j<3;j++)box(j?brass:0x59baaa,j*.29-.29,.62,-1.811,.18,.14,.05)
      post(iron,0,0,.79,1.97,2.29);post(brass,0,0,.67,2.25,2.41)
      rod(iron,[-2.64,-2.8,0],[2.64,-2.8,0],.27)
      box(iron,0,-2.33,0,3.58,1.14,1.56,.31)
    }else{
      post(c,0,0,.085,-.72,.64);post(steel,0,0,.18,-.69,-.29);oval(brass,0,.64,0,.15,.15,.15)
    }
  }else if(key==='foam blaster'){
    if(name==='body'){
      paint(.57)
      box(colour('barrel'),0,-.61,-.1,1.86,.65,4.16,.3)
      for(const s of sides){
        box(c,s*.879,.22,0,.12,1.05,3.88,.055)
        for(let j=-2;j<=2;j++)box(iron,s*.948,.32,j*.28-.36,.04,.5,.127,.017,[.32,0,0])
        for(const z of [-1.64,1.64])rod(steel,[s*.93,.15,z],[s*.97,.15,z],.088,.088,8)
      }
      pipe(colour('grip'),[[0,-.91,-1.66],[0,-2.6,-1.25],[0,-2.81,.48],[0,-2.23,1.08]],.139)
      pipe(colour('tip'),[[0,-.92,.22],[0,-1.44,-.21],[0,-1.96,.02]],.173)
    }else if(name==='barrel'){
      lathe(c,0,0,0,[[.45,-1.8],[.63,-1.8],[.65,-1.72],[.65,1.75],[.45,1.75],[.45,-1.8]])
      for(let j=0;j<5;j++)loop(c,0,-1+j*.34,0,.66,.05)
      post(iron,0,0,.49,-.61,-.57)
    }else if(name==='tip'){
      lathe(c,0,0,0,[[.53,-.25],[.72,-.25],[.85,-.16],[.85,.19],[.78,.28],[.6,.28],[.53,.18],[.53,-.25]],front)
    }else if(name==='grip'){
      finish('rubber');paint(.43)
      for(let j=0;j<6;j++)box(c,0,-1.18+j*.39,0,1.35,.115,1.49,.052)
    }else{
      lathe(c,0,0,0,[[0,-.82],[.61,-.82],[.73,-.47],[.93,.1],[.93,.33],[.86,.36],[.71,-.08],[0,-.32]])
      for(let j=0;j<3;j++)oval([0xeabb39,0x5d9cd5,0xd86536][j],.42*Math.cos(j*2.1),.32,.42*Math.sin(j*2.1),.39,.39,.39)
    }
  }else if(key==='plane'){
    if(name==='body'){
      lathe(c,0,0,0,[[0,-4.71],[.68,-4.59],[.88,-4.13],[.95,-3.25],[.95,.7],[.82,1.86],[.29,4.41],[.12,4.68],[0,4.7]])
      for(const y of [-4.24,-3.88])loop(iron,0,y,0,y===-4.24?.84:.9,.052)
      for(const s of sides)rod(iron,[s*.56,-.58,.49],[s*1.1,-2,.0+2.39],.078)
      box(iron,0,.48,-.91,1.25,1.68,.27,.12)
    }else if(name==='propeller'){
      for(const s of sides)oval(c,0,s*1.09,0,.235,1.12,.081,[0,.42,.09])
      oval(brass,0,0,0,.34,.34,.32)
    }else{
      oval(c,0,0,0,w*.5,h*.5,d*.5)
      if(name==='wing')for(const s of sides)box(ivory,s*3.83,0,0,.31,.225,1.48,.108)
    }
  }else if(key==='drone'){
    if(name==='body'){
      paint(.8);box(iron,0,-.54,0,3.03,.85,3.08,.38)
      for(const s of sides)pipe(iron,[[s*.87,-.6,-.91],[s*1.46,-1.6,-1.2],[s*1.46,-1.6,1.2],[s*.87,-.6,.91]],.102)
      for(let j=-2;j<=2;j++)box(iron,0,1,j*.24,1.38,.041,.106)
    }else if(name==='arm'){
      paint(.17);for(const s of sides){post(iron,s*4.22,0,.46,-.41,.49);post(brass,s*4.22,0,.29,.47,.62)}
    }else{
      for(const s of sides)oval(c,s*.69,0,0,.63,.044,.131,[.27,.09,0])
      post(steel,0,0,.18,-.14,.14)
    }
  }else if(key==='windmill'){
    if(name==='tower'){
      lathe(c,0,0,0,[[0,-3.6],[2,-3.6],[2,-3.28],[1.93,-3.21],[1.19,3.37],[1.19,3.6],[0,3.6]])
      for(let j=0;j<14;j++)loop(c,0,-3+j*.45,0,1.9-j*.051,.043)
      for(const side of sides)box(iron,side*1.49,.7,0,.15,1,.59,.065)
      post(iron,0,0,1.32,3.16,3.57)
      rod(iron,[0,3.4,-1],[0,3.4,-2.43],.21)
    }else if(name==='roof'){
      for(let j=0;j<5;j++)rod(c,[0,-.9+j*.35,0],[0,-.53+j*.35,0],1.5-j*.282,1.16-j*.282,24)
    }else if(name==='wing'){
      finish('oak')
      const vertical=h>w
      const spar=(x,y,l,a)=>vertical?box(c,y,x,0,a,l,.14):box(c,x,y,0,l,a,.14)
      spar(0,0,8.6,.22)
      for(const s of sides){
        spar(2.47*s,.71*s,3.61,.088)
        for(let j=0;j<9;j++)spar(s*(.71+.44*j),s*.35,.101,.81)
      }
    }else if(name==='door'){
      finish('oak')
      for(let j=-2;j<=2;j++)box(c,j*.235,0,.13,.225,2.18,.41)
      for(const y of [-.64,.64])box(iron,0,y,-.09,1.16,.124,.069)
    }else oval(c,0,0,0,.51,.51,.58)
  }else if(key==='lantern'){
    if(name==='base'){
      finish('brass')
      lathe(c,0,0,0,[[0,-.5],[1.88,-.5],[2,-.42],[2,-.23],[1.71,-.12],[1.68,.21],[1.9,.31],[1.9,.52],[.74,.52],[.68,.87],[0,.87]])
      for(const y of [.45,1.03,5.52,5.85])loop(brass,0,y,0,1.68,.073)
      for(let j=0;j<6;j++){const a=j*pi/3,x=1.66*Math.cos(a),z=1.66*Math.sin(a);post(brass,x,z,.063,.38,5.96)}
    }else if(name==='cap'){
      finish('brass');lathe(c,0,0,0,[[0,-1],[1.98,-1],[2.1,-.91],[2.1,-.8],[1.16,-.19],[1.1,.53],[1.25,.61],[1.23,.73],[.47,.94],[0,.94]])
      for(let j=0;j<10;j++)oval(black,1.13*Math.cos(j*pi/5),.17,1.13*Math.sin(j*pi/5),.165,.231,.166)
    }else if(name==='handle'){
      finish('brass');loop(c,0,0,0,1.04,.099,face);rod(iron,[-.53,1,0],[.53,1,0],.16)
    }else{
      finish('lens');lathe(c,0,0,0,[[0,-2],[.61,-2],[1.11,-1.53],[1.3,-.47],[1.14,.8],[.65,1.53],[0,2]])
    }
  }else if(key==='party machine'){
    if(name==='box'){
      paint(.53)
      for(const y of [-2.23,2.2])box(iron,0,y,0,6.04,.32,6.04,.15)
      for(const s of sides)for(let j=0;j<5;j++)box(black,3*s,j*.49-1,0,.07,.18,3)
    }else if(name==='funnel'){
      lathe(c,0,0,0,[[.41,1.8],[.7,1.8],[1.99,-1.57],[2,-1.8],[1.81,-1.8],[.41,1.39],[.41,1.8]])
    }else{
      loop(c,0,0,0,1.46,.24,face);oval(brass,0,0,0,.4,.4,.36)
      for(let j=0;j<8;j++)rod(c,[0,0,0],[1.41*Math.sin(j*pi/4),1.41*Math.cos(j*pi/4),0],.11)
    }
  }else if(key==='fountain'){
    if(name==='drop')oval(c,0,0,0,.52,.6,.52)
    else if(name==='water')post(c,0,0,4,-.21,.21)
    else{
      finish('limestone')
      if(name==='basin')lathe(c,0,0,0,[[0,-1],[4.12,-1],[4.31,-.81],[4.03,-.51],[4.34,.41],[4.5,.55],[4.5,.95],[4.32,1],[3.9,1],[3.79,.29],[0,.29]])
      if(name==='column')lathe(c,0,0,0,[[0,-2],[.73,-2],[.86,-1.36],[.62,-1.24],[.47,1.19],[.74,1.58],[.73,2],[0,2]])
      if(name==='bowl')lathe(c,0,0,0,[[0,.7],[.71,.7],[1.66,.05],[2,-.49],[2,-.69],[1.78,-.69],[1.42,-.18],[0,.27]])
    }
  }else if(key==='meal'){
    if(name==='bowl'){
      finish('ceramic')
      lathe(c,0,0,0,[[0,1.6],[1.68,1.6],[1.74,1.45],[1.71,1.28],[2.33,1.14],[3.15,.18],[3.45,-.99],[3.5,-1.49],[3.45,-1.6],[3.32,-1.6],[3.25,-1.47],[3.03,-.24],[2.43,.59],[1.88,.88],[0,.88]].reverse(),face,48)
      for(const y of [-1.39,-1.17])loop(0x336069,0,y,0,3.46,.046)
    }else if(name==='food'){
      const burnt=t.food.state==='burnt',raw=t.food.state==='raw'
      post(c,0,0,3.22,-.34,.019)
      const tones={carrot:0xe78738,tomato:0xd04223,strawberry:0xb92b33,potato:0xe0c397,basil:0x588035,corn:0xe6b942,pumpkin:0xca742d,onion:0xe7dcbd}
      const mix=t.food.parts?.filter(n=>!['salt','sugar','water','pepper'].includes(n))||[]
      for(let j=0;j<32&&mix.length;j++){
        const k=mix[j%mix.length],tone=burnt?j%2?0x502b1c:0x302621:tones[k]||c
        const a=j*2.4,r=.49*Math.sqrt(j),x=r*Math.cos(a),z=r*Math.sin(a)
        if(k==='basil')oval(tone,x,.17,z,.24,.064,.48,[.13,a,.19])
        else if(k==='carrot')rod(tone,[x,-.04,z],[x+.09,.18,z+.06],.31,.28,11)
        else if(k==='potato'||k==='pumpkin')box(tone,x,.054,z,.68,.42,.56,.135,[.19,a,.23])
        else oval(tone,x,.026,z,.33,raw?.42:.239,.27,[.28,a,.07],9)
      }
    }else{
      finish('steel');oval(c,0,-1.79,0,.59,.81,.15);rod(c,[0,-1.31,0],[0,2.03,0],.11,.153)
      oval(c,0,1.79,0,.26,.71,.125)
    }
  }
  return b.build()
}
