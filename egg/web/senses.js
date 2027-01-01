import {physiologyWords} from './world/physiology-words.js'
import {environmentObservation} from './world/environment-live.js'
import {heldCompassDeg} from './world/compass-live.js'
import {liveAir} from './world/air.js'
import {eyePoint} from './motion/eyes.js'
// Five senses and a body. Everything here is worked out from the real world state: what is
// burning, blooming, ringing, raining or lying in the hand, how far away it is and what it is made of.
import {lookup as substanceInfo} from './material-data.js'
import {campfire,ponds,tarn,solids,landmarks,plot,boardSpots,roomFurniture,land,trees,treeHidden} from './places.js'
import {zone} from './nav.js'
import {hearing} from './band.js'
import {B,cell,kinds,solidAt} from './grid.js'
import {gazeAngles} from './express.js'
import {near as shapesNear,topAt,inside} from './forms.js'
import {airTemperature,lightHour} from './clock.js'
import {create as validateThermal,read as readHeat} from './world/heat.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),PI=Math.PI
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const side=(p,q)=>{const a=wrap(Math.atan2(q.x-p.x,p.z-q.z)-p.yaw)/PI*180;return Math.abs(a)<35?'in front of you':Math.abs(a)>145?'behind you':'on your '+(a>0?'right':'left')}
const far=d=>d<1.2?'very close':d<4?'close by':d<12?'some way off':'far away'

// ---------- Taste ----------
// sweet, sour, salty, bitter, savoury, hot
export const foods={
  apple:{sweet:.6,sour:.35,feel:'crisp and juicy'},orange:{sweet:.6,sour:.55,bitter:.05,feel:'soft and very juicy'},banana:{sweet:.7,feel:'soft and creamy'},bread:{savoury:.3,feel:'soft and filling'},soup:{savoury:.35,feel:'warm and soupy'},cookie:{sweet:.8,feel:'crumbly'},chocolate:{sweet:.85,bitter:.12,feel:'smooth'},tea:{bitter:.2,feel:'warm'},coffee:{bitter:.4,savoury:.12,feel:'warm'},egg:{savoury:.7,feel:'smooth and firm'},grain:{savoury:.25,feel:'dry and small'},seed:{savoury:.25,feel:'small and hard'},crumb:{savoury:.2,feel:'dry and soft'},fishfood:{savoury:.3,feel:'small and dry'},tomato:{sweet:.25,sour:.4,savoury:.55,feel:'soft'},pumpkin:{sweet:.45,savoury:.3,feel:'smooth and thick'},
  carrot:{sweet:.45,savoury:.15,feel:'firm'},potato:{savoury:.4,sweet:.1,feel:'soft and filling'},onion:{savoury:.6,sweet:.2,hot:.25,feel:'silky'},corn:{sweet:.5,savoury:.25,feel:'juicy little kernels'},basil:{savoury:.35,bitter:.12,feel:'fresh herbs'},
  strawberry:{sweet:.75,sour:.35,feel:'soft with tiny seeds'},lavender:{bitter:.4,sweet:.1,feel:'dry and flowery'},sunflower:{savoury:.35,bitter:.1,feel:'nutty and crunchy'},tulip:{bitter:.55,feel:'leafy'},water:{feel:'thin'},salt:{salty:1},sugar:{sweet:1},pepper:{hot:.9}
}
const strength=v=>v<.12?'':v<.3?'a hint of ':v<.62?'':'very '
const tasteNames={sweet:'sweet',sour:'sour',salty:'salty',bitter:'bitter',savoury:'savoury',hot:'spicy'}
export function tasteText(t){
  const list=Object.keys(tasteNames).filter(k=>(t[k]||0)>=.12).sort((a,b)=>t[b]-t[a]).map(k=>{const w=strength(t[k]);return w==='a hint of '?'a bit '+tasteNames[k]:w+tasteNames[k]})
  return (list.join(', ')||'of almost nothing')+(t.feel?', '+t.feel:'')
}
// What really comes out of a pot: a mix of what went in, changed by how long it stood on the fire.
export function cook(parts,seconds){
  const out={sweet:0,sour:0,salty:0,bitter:0,savoury:0,hot:0},n=Math.max(1,parts.filter(p=>!['salt','sugar','pepper'].includes(p)).length),feels=[]
  for(const p of parts){const f=foods[p]||{},season=['salt','sugar','pepper'].includes(p);for(const k in out)out[k]+=(f[k]||0)/(season?n*1.4:n);if(f.feel&&!season)feels.push(f.feel.split(' and ')[0])}
  const need=20+n*8,x=seconds/need
  const state=x<.35?'raw':x<.75?'still hard':x<=1.7?'done just right':x<=2.6?'overcooked':'burnt'
  if(x>.35)out.sour*=.75;if(x>1.7)out.bitter+=.25*(x-1.7);if(state==='burnt'){out.bitter+=.6;out.sweet*=.3}
  for(const k in out)out[k]=clamp(Math.round(out[k]*100)/100,0,1)
  out.feel=(x<.35?[...new Set(feels)].join(' and '):x<.75?'hot outside but still hard inside':x<=1.7?(parts.includes('water')?'warm and soupy':'warm and soft'):x<=2.6?'mushy':'dry and black')
  return {taste:out,state}
}

// ---------- The body ----------
export const freshBody=()=>({food:78,wet:0,warm:21.5,felt:[]})
export const feelIt=(s,n,text)=>{const p=s.people[n];if(!p)return;const b=p.sense??=freshBody();b.felt??=[];if(b.felt.at(-1)?.text===text&&s.time-b.felt.at(-1).at<4)return;b.felt=[...b.felt,{text,at:Math.round(s.time*100)/100}].slice(-6)}
const under=(s,p)=>{for(let y=Math.floor((p.y+2.2)/B);y<Math.floor((p.y+14)/B);y+=1)if(cell(s,Math.floor(p.x/B),y,Math.floor(p.z/B)))return true;return shapesNear(s,p.x,p.z).some(f=>[2.4,3,4,5,6.5,8,10].some(u=>inside(f,p.x,p.y+u,p.z)))}
export const roofed=(s,p)=>zone(p)==='in'||under(s,p)
export function surroundingHeat(s,p){
  const f=dist(p,campfire),indoors=zone(p)==='in';let t=indoors?21.5:airTemperature(s)+(roofed(s,p)?1.5:0)
  if(!indoors){const sun=s.sky.sun?.alt>5&&s.sky.weather==='clear'&&!roofed(s,p)?2.5:0;t+=sun+(f<6?18*Math.exp(-f/1.5):0)}
  else if(s.pot&&dist(p,solids.kitchen)<1.8)t+=3
  return t
}
export function bodyStep(s,dt){
  if((s.bodyAt=(s.bodyAt||0)+dt)<1)return
  const t=s.bodyAt;s.bodyAt=0
  // Nominal 3 mm/h rain and 1 mm/h snow preserve the original wetting rates.
  const {rainMmH,snowMmH}=liveAir(s)
  const wetPerSecond=.02*(rainMmH/3)+.006*snowMmH
  for(const [n,p] of Object.entries(s.people)){
    if(p.away)continue
    const b=p.sense??=freshBody(),rain=wetPerSecond>0&&!roofed(s,p),busy=p.action&&!['idle','rest'].includes(p.action.op)
    b.food=clamp(b.food-t*(busy?.011:.006),0,100);b.wet=clamp(b.wet+(rain?t*wetPerSecond:-t*(b.warm>19?.012:.004)),0,1)
    const want=surroundingHeat(s,p)-(b.wet>.3&&zone(p)!=='in'?4*b.wet:0)+(busy?1.5:0);b.warm+=(want-b.warm)*(1-Math.exp(-t/14));b.warm=Math.round(b.warm*100)/100
    b.felt=(b.felt||[]).filter(f=>s.time-f.at<90)
    if(b.taste&&s.time-b.taste.at>150)delete b.taste
  }
}
const heat=t=>t<2?'freezing cold':t<9?'cold':t<15?'cool':t<19?'fresh':t<25?'pleasantly warm':t<30?'warm':'hot'
const grams={apple:'180 g',orange:'240 g',block:'650 g',ball:'380 g',football:'430 g',pen:'45 g',eraser:'120 g',spray:'280 g',cube:'2.8 kg'}
const skin={apple:'smooth, firm and cool',orange:'dimpled and a little soft',block:'smooth painted wood with sharp edges',ball:'pebbled rubber',football:'stitched leather',pen:'thin smooth plastic',eraser:'soft felt',spray:'cold metal that rattles',cube:'heavy and rough'}
const soil={grass:'soft grass',sand:'loose sand',stone:'hard stone',brick:'hard bricks',wood:'wood',plank:'wooden planks',ice:'slippery ice',glass:'smooth glass',gold:'cold metal',dirt:'crumbly earth',leaves:'springy leaves'},stuff={wood:'wood',stone:'cold stone',brick:'bricks',metal:'cold metal',glass:'smooth glass',glow:'something warm that shines',cloth:'soft cloth',grass:'grass',water:'water',plain:'a smooth painted surface'}
export function standsOn(s,p){
  if(p.air)return ''
  if(p.seated)return 'the wooden bench under you';if(p.ride)return 'the seat under you'
  const z=zone(p);if(z==='in')return Math.abs(p.x-plot.x)<plot.half&&Math.abs(p.z-plot.z)<plot.half?'a soft carpet under your feet':'a wooden floor under your feet';if(z==='deck')return 'wooden boards under your feet'
  const c=p.y>.1&&cell(s,Math.floor(p.x/B),Math.floor(p.y/B+.02)-1,Math.floor(p.z/B)),f=p.y>.04&&!c&&shapesNear(s,p.x,p.z).find(f=>inside(f,p.x,p.y-.04,p.z,.06))
  if(c)return (soil[c[0]]||kinds[c[0]]?.sample&&kinds[c[0]].name||'a hard painted block')+' under your feet';if(f)return (stuff[f.mat]||substanceInfo(f.mat,s)?.name||'a solid shape')+' under your feet'
  return s.sky.weather==='snow'?'crunching snow under your feet':(s.sky.weather==='rain'?'wet ':'soft ')+'grass under your feet'
}
// Exclusive upper limits in °C for held objects, independent of the air description.
const touchBandsC=[[10,'cold'],[25,'cool'],[40,'warm'],[Infinity,'hot']]
function hands(s,p){
  const out=[]
  let thermal
  if((p.held||p.heldLeft)&&s.thermal?.bodies?.length){
    try{thermal=validateThermal(s.thermal)}
    catch(e){if(!(e instanceof TypeError||e instanceof RangeError))throw e}
  }
  for(const [k,word] of [['held','right'],['heldLeft','left']]){
    const id=p[k];if(!id)continue
    const temp=thermal&&readHeat(thermal,id)?.tempC
    const feel=texture=>{
      if(!Number.isFinite(temp))return texture
      const label=touchBandsC.find(([limit])=>temp<limit)[1]
      const original=/\b(cold|cool|warm|hot|lukewarm)\b/
      return original.test(texture)?texture.replace(original,label):texture+', '+label
    }
    const t=s.things.find(t=>t.id===id),kind=id.replace(/\d+$/,'')
    const mass=s.items?.[id]?.kg??t?.kg
    if(t&&!t.food&&typeof t.material==='string'&&Number.isFinite(temp)&&Number.isFinite(mass)&&mass>0){
      out.push('the '+t.name+' in your '+word+' hand, about '+Math.max(1,Math.round(mass*1000))+' g, '+feel(t.material)+(t.on?', and it trembles because it is running':''))
      continue
    }
    if(t){const metal=t.parts.some(q=>/^#(b9c1c7|d9a93a|8b949a)/i.test(q.color)),w=t.food?300:Math.round(t.parts.reduce((a,q)=>a+q.size[0]*q.size[1]*q.size[2],0)*(metal?4:1.6)/10)*10;out.push('the '+t.name+' in your '+word+' hand, about '+Math.max(40,Math.min(4000,w))+' g, '+feel(t.food?t.food.hot>s.time?'hot':'lukewarm':metal?'cool metal':'smooth')+(t.on?', and it trembles because it is running':''))}
    else out.push('the '+(kind==='ball'?'basketball':kind)+' in your '+word+' hand, '+(grams[kind]||'light')+', '+feel(skin[kind]||'smooth'))
  }
  return out
}

// ---------- Ears and nose ----------
export function heard(s,n){
  const m=s.minds[n]
  return m?.hearing===false?[]:(m?.heard||[]).filter(h=>h?.what&&s.time-h.at<20&&h.at<=s.time+.5)
}
// The display has room for eight sounds. Attention can still address a quieter source.
export function ambient(s,n){
  const p=s.people[n],z=zone(p),out=[],add=(key,label,text)=>out.push({id:'sound:'+key,label,facts:[text]})
  if(s.minds[n]?.hearing===false)return out
  if(s.sky.weather==='rain')add('rain','rain',z==='in'?'rain drumming softly on the roof':roofed(s,p)?'rain on the roof above you':'rain all around you')
  const f=dist(p,campfire);if(z!=='in'&&f<9)add('fire','campfire','the campfire crackling, '+far(f)+', '+side(p,campfire))
  if(z!=='in')for(const pond of ponds)if(dist(p,pond)<pond.r+4){
    const name=pond===tarn?'tarn':'pond'
    add(name,name,'water lapping at the '+name+', '+side(p,pond))
  }
  if(s.tune&&!s.tune.over){
    const q=s.tune.studio?solids.computer:s.tune.players?s.people[s.tune.by]||solids.piano:solids.piano,d=dist(p,q)
    if(d<22)add('piano',s.tune.players?'music':'piano',(s.tune.players?hearing(s):'the piano playing “'+(s.tune.title||'something')+'”')+', '+far(d)+', '+side(p,q))
  }
  if(s.pot&&z==='in')add('pot','pot','the pot bubbling in the kitchen')
  if(s.prints?.length&&dist(p,s.prints[0])<30)add('printer','printer','the building printer humming, '+far(dist(p,s.prints[0]))+', '+side(p,s.prints[0]))
  const motors=[]
  for(const [key,r] of Object.entries(s.grid.spin||{})){
    if(!r.on)continue
    const [x,,z]=key.split(',').map(Number),q={x:x*B,z:z*B},d=dist(p,q)
    if(d<14)motors.push({key,q,d})
  }
  for(const {key,q,d} of motors.sort((a,b)=>a.d-b.d))add('motor:'+key,'motor','a motor turning, '+far(d)+', '+side(p,q))
  for(const t of s.things)if(t.on&&t.does?.some(d=>d==='motor'||d==='drive'||d==='fly')){const q=t.big?t:s.items[t.id];if(q&&!q.hidden&&dist(p,q)<12)add('thing:'+t.id,t.name,t.name+' running, '+far(dist(p,q))+', '+side(p,q))}
  if(!out.length&&z!=='in')add('wind','wind',lightHour(s)>6.6&&lightHour(s)<19&&s.sky.weather==='clear'?'wind in the trees and a few birds':'wind in the trees')
  return out
}
export function sounds(s,n){
  if(s.minds[n]?.hearing===false)return []
  const out=heard(s,n).slice(-5).map(h=>h.what)
  for(const a of ambient(s,n))if(!out.length||a.id!=='sound:wind')out.push(a.facts[0])
  return out.length?out.slice(0,8):['almost nothing, the room is quiet']
}
const blooms={carrot:'fresh carrot leaves',potato:'earthy potato plants',onion:'sharp young onions',corn:'sweet corn',basil:'fresh basil',sunflower:'warm sunflowers',tulip:'fresh tulips',tomato:'green tomato leaves',pumpkin:'earthy pumpkin leaves',lavender:'strong lavender',strawberry:'sweet strawberries'}
export function smells(s,n){
  const p=s.people[n],z=zone(p),out=[],add=(q,text,reach)=>{const d=dist(p,q);if(d<reach)out.push([d/reach,(d<reach*.35?'':'faint ')+text])}
  if(z==='in'){
    const beds=[...new Set(s.garden.filter(b=>b&&b.grown>.45).map(b=>b.seed))];if(beds.length)add(solids.garden,beds.map(k=>blooms[k]).join(' and '),5)
    if(s.pot)add(solids.kitchen,'cooking: '+s.pot.parts.join(', ')+(s.pot.state==='burnt'?', and something burning!':''),9)
    for(const id of ['apple','orange'])if(s.items[id]&&!s.items[id].hidden)add(s.items[id],id==='apple'?'a ripe apple':'orange peel',1.3)
    const spray=Object.values(s.people).some(q=>q.action?.op==='spray'||String(q.held||'').startsWith('spray')&&q.action?.op==='draw');if(spray)out.push([.2,'fresh spray paint'])
    if(dist(p,{x:0,z:-4.1})<2&&s.lines.length)out.push([.7,'marker ink'])
  }else{
    add(campfire,'wood smoke',11)
    for(const pond of ponds)add(pond,'pond water and reeds',pond.r+3)
    if(s.sky.weather==='rain')out.push([.3,'wet earth']);else if(s.sky.weather==='snow')out.push([.4,'cold clean snow']);else out.push([.9,'grass'])
    let flowers=0,wood=0;const cx=Math.floor(p.x/B),cz=Math.floor(p.z/B),cy=Math.floor(p.y/B);for(let a=-5;a<=5;a+=1)for(let b=-5;b<=5;b+=1)for(const y of [cy,cy+1]){const k=cell(s,cx+a,y,cz+b)?.[0];if(k==='flower')flowers++;if(k==='wood'||k==='plank')wood++}
    if(flowers)out.push([.3,flowers>3?'many flowers':'a flower']);if(wood>6)out.push([.6,'fresh cut wood'])
  }
  for(const k of ['held','heldLeft']){const t=s.things.find(t=>t.id===p[k]);if(t?.food)out.push([0,t.food.dish+(t.food.state==='burnt'?', burnt':'')])}
  return out.sort((a,b)=>a[0]-b[0]).slice(0,4).map(r=>r[1])
}
// The worker can supply the contact simulator's description when it is installed.
let feelText=()=> ''
export function setFeelText(describe){feelText=describe}
export function touch(s,n){
  const p=s.people[n],b=p.sense??=freshBody(),out=[standsOn(s,p),...hands(s,p)].filter(Boolean)
  const rain=['rain','snow'].includes(s.sky.weather)&&!roofed(s,p);if(rain)out.push(s.sky.weather==='rain'?'raindrops on your skin':'snowflakes on your face')
  if(b.wet>.25)out.push(b.wet>.7?'your clothes are soaked':'your clothes are damp')
  if(zone(p)!=='in'&&dist(p,campfire)<2.6)out.push('the heat of the fire')
  for(const f of (b.felt||[]).filter(f=>s.time-f.at<30).slice(-2))out.push(f.text)
  const contact=feelText(s,n);if(contact)out.push(contact)
  return out
}
export const bodyText=(s,n)=>{
  const p=s.people[n],b=p.sense??=freshBody()
  return 'The air feels '+heat(b.warm)+' ('+Math.round(surroundingHeat(s,p))+' °C). You are '+(b.food<15?'very hungry':b.food<38?'getting hungry':b.food<75?'not hungry':'full')+'.'+physiologyWords(s,n)
}
// What the instrument in their own hand shows to open eyes, or an empty string.
export function heldReading(s,n){
  if(!(s.worldSim?.compass||s.worldSim?.environmentMeter)||!eyesOpen(s,n))return ''
  const bearing=s.worldSim.compass?heldCompassDeg(s,n):null
  return ((bearing==null?'':'Your compass needle points '+(Math.round(bearing)%360)+'° clockwise from north.')
    +(s.worldSim.environmentMeter?environmentObservation(s,n):'')).trim()
}
// All of it, for the mind and for the display in their eyes.
export function senses(s,n){
  const b=s.people[n].sense??=freshBody()
  const reading=heldReading(s,n),body=bodyText(s,n)+(reading&&' '+reading)
  return {hear:sounds(s,n),touch:touch(s,n),smell:smells(s,n),taste:b.taste?[b.taste.text]:[],body,warm:Math.round(surroundingHeat(s,s.people[n])),food:Math.round(b.food),wet:Math.round(b.wet*100)}
}

// Between photographs, use the eye camera's angular limits and measured scene
// geometry. This is a line of sight to a point, never a read of a peer's mind.
const boards=boardSpots.map(b=>({...b,c:Math.cos(b.yaw),u:Math.sin(b.yaw)}))
const edgeX=Math.tan(55*Math.PI/180),edgeY=edgeX*360/512
const failedEyes=new WeakSet()
export const eyesUnavailable=s=>failedEyes.has(s)
export function setEyesUnavailable(s,failed){if(failed)failedEyes.add(s);else failedEyes.delete(s)}
export const eyesOpen=(s,n)=>!eyesUnavailable(s)&&bodyEyesOpen(s,n)
export function bodyEyesOpen(s,n){
  const p=s.people[n],m=s.minds[n],v=p?.face?.pulls??p?.face?.v
  return !!(p&&m&&!p.asleep&&!p.away&&m.vision!==false&&
    !(p.face?.lids>=.92||v?.eyeBlinkLeft>=.92&&v?.eyeBlinkRight>=.92))
}
export {eyePoint}
export function sightLine(s,n){
  const p=s.people[n],eye=eyePoint(s,n)
  const {yaw,pitch}=gazeAngles(p,eye),open=eyesOpen(s,n)
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
  const hour=s.practiceRoom?12:s.sky?.light??s.sky?.hour??12,far=clamp(Math.min(hour-4,22-hour)*6,8,24)
  function project(q){
    const dx=q.x-eye.x,dy=q.y-eye.y,dz=q.z-eye.z
    const ahead=dx*sy-dz*cy,depth=ahead*cp+dy*sp
    return {depth,right:dx*cy+dz*sy,up:dy*cp-ahead*sp}
  }
  function sees(q,name,cellTarget=false){
    const furniture=roomFurniture(s)
    if(!open||!q)return false
    const dx=q.x-eye.x,dy=q.y-eye.y,dz=q.z-eye.z,d2=dx*dx+dy*dy+dz*dz
    const {depth,right,up}=project(q)
    if(!(depth>.025&&d2<=far*far)||Math.abs(right)>depth*edgeX||Math.abs(up)>depth*edgeY)return false
    function blocked(b,r,tall){
      const u=b.x-eye.x,w=b.z-eye.z,f=(u*dx+w*dz)/(dx*dx+dz*dz)
      if(!(f>0&&f<1))return false
      const y=eye.y+dy*f
      return y>b.y&&y<b.y+tall&&(dx*f-u)**2+(dz*f-w)**2<r*r
    }
    for(const k in s.people){
      const b=s.people[k]
      if(k!==n&&k!==name&&!b.away&&blocked(b,.19,1.72-(b.crouch||0)))return false
    }
    if(!s.practiceRoom&&Math.max(eye.x**2+eye.z**2,q.x**2+q.z**2)>land.shell**2){
      for(let i=0;i<trees.length;i++){
        const t=trees[i]
        if(!treeHidden(s,i)&&blocked({x:t.x,y:0,z:t.z},.22,3.5))return false
      }
    }
    const steps=Math.ceil(Math.sqrt(d2)/.11)
    let inside=eye.x*eye.x+eye.z*eye.z<land.shell**2
    for(let i=1;i<=steps;i++){
      const f=i/steps,x=eye.x+dx*f,y=eye.y+dy*f,z=eye.z+dz*f
      if(i<steps&&solidAt(s,x,y,z)&&!(cellTarget&&Math.floor(x/B)===Math.floor(q.x/B)&&
        Math.floor(y/B)===Math.floor(q.y/B)&&Math.floor(z/B)===Math.floor(q.z/B)))return false
      if(s.practiceRoom)continue
      const here=x*x+z*z<land.shell**2
      if(inside!==here&&(s.locked||Math.abs(x)>1.5||z<0))return false
      inside=here
      if(i===steps)break
      if(here&&y<1.92)for(const a of furniture)if(y<a.top&&Math.abs(x-a.x)<a.rx&&Math.abs(z-a.z)<a.rz)return false
      if(y>.68&&y<2.82)for(const a of boards){
        if(Math.abs((x-a.x)*a.c+(z-a.z)*a.u)<2.16&&Math.abs(-(x-a.x)*a.u+(z-a.z)*a.c+.335)<.185)return false
      }
    }
    return true
  }
  return {open,eye,yaw,pitch,sees,project}
}
