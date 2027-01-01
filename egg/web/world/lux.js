// Illuminance at a point in lux, apart from the picture. Nothing here is saved or drawn.
// Sun and sky are measured on level ground, a lamp on a surface that faces it.
import {solidAt} from '../grid.js'
import {zone} from '../nav.js'
import {land} from '../places.js'

const rad=Math.PI/180
// Thinner than the thinnest block form, a pane of 4 cm.
const STEP=.03
// Metres. Nothing is built above CEILING; longer rays and lamps further off are not followed.
const CEILING=24,REACH=60,LAMP_REACH=100,NEAREST=.05
// Teaching values, not measurements: daylight left under rain and storm clouds, and the share
// of the open sky that reaches the middle of the glazed Egg.
const clouds={rain:.6,snow:1,storm:.3},INDOORS=.2
// Level light of a clear twilight by sun height in degrees, rounded from common tables.
const twilight=[[-18,.0006],[-12,.008],[-6,3.4],[0,800]]

function finite(n,name){
  if(!Number.isFinite(n))throw new RangeError('Invalid '+name)
  return n
}
// Unit vector to the sun. North is -z, east is +x. The free clock is the one of light.js.
function sunward(sky){
  const hour=finite(sky.hour,'hour')
  if(sky.sun){
    const a=finite(sky.sun.az,'sun azimuth')*rad,h=finite(sky.sun.alt,'sun height')*rad
    if(Math.abs(sky.sun.alt)>90)throw new RangeError('Invalid sun height')
    return [Math.sin(a)*Math.cos(h),Math.sin(h),-Math.cos(a)*Math.cos(h)]
  }
  const a=(hour-6)*Math.PI/12,x=Math.cos(a),y=.84*Math.sin(a),z=.543*Math.sin(a),n=Math.hypot(x,y,z)
  return [x/n,y/n,z/n]
}
// Open level ground. By day the formulas of the lighting engineers (IES, clear and overcast sky).
function daylight(height,weather){
  const cloud=Object.hasOwn(clouds,weather)?clouds[weather]:0
  if(height>0)return cloud?{sun:0,sky:cloud*(300+21000*height)}:
    {sun:127500*Math.exp(-.21/height)*height,sky:800+15500*Math.sqrt(height)}
  const alt=Math.max(-18,Math.asin(Math.max(-1,height))/rad)
  const i=Math.max(1,twilight.findIndex(q=>alt<=q[0])),[a,low]=twilight[i-1],[b,high]=twilight[i]
  return {sun:0,sky:low*(high/low)**((alt-a)/(b-a))*(cloud?cloud*300/800:1)}
}
// The shell of the Egg is not in the grid: a straight wall with a dome on it.
const indoors=(x,y,z)=>zone({x,z})==='in'&&y<2.3+5.45*Math.sqrt(1-(x*x+z*z)/land.shell**2)
const cellOf=(x,y,z)=>[x,y,z].map(v=>Math.floor(v*2)).join()
// True when nothing solid and no shell stands on the way. `own` is the cell of a lamp block.
function clear(s,p,[dx,dy,dz],length,home,own){
  const steps=Math.ceil(length/STEP)
  for(let i=0;i<=steps;i++){
    const d=i===steps?length:i*STEP,x=p.x+dx*d,y=p.y+dy*d,z=p.z+dz*d
    if(indoors(x,y,z)!==home||solidAt(s,x,y,z)&&cellOf(x,y,z)!==own)return false
  }
  return true
}
const escapes=(s,p,dir)=>p.y>=CEILING||clear(s,p,dir,Math.min(REACH,(CEILING-p.y)/dir[1]),false)
// Nine directions that each stand for the same share of level light from an even sky.
const vault=[[0,1,0],...Array.from({length:8},(_,i)=>{
  const a=i*Math.PI/4,r=Math.sqrt(5)/3
  return [r*Math.sin(a),2/3,-r*Math.cos(a)]
})]

// Lamps: {x, y, z, lumens, lit}. `lit` is only a switch, because the lumens of a device
// signal are already dimmed. Light returned by walls and the moon is left out.
export function luxAt(s,point,lamps=[]){
  const p={x:finite(point.x,'x'),y:finite(point.y,'y'),z:finite(point.z,'z')}
  const dir=sunward(s.sky),out={lux:0,sun:0,sky:0,lamps:0}
  for(const q of lamps){
    for(const k of ['x','y','z','lumens'])finite(q[k],'lamp '+k)
    if(q.lumens<0||typeof q.lit!=='boolean'&&!(finite(q.lit,'lamp lit')>=0))throw new RangeError('Invalid lamp')
  }
  if(p.y<0)return out
  const home=indoors(p.x,p.y,p.z),open=daylight(dir[1],s.sky.weather)
  if(home)out.sky=INDOORS*open.sky
  else{
    if(open.sun&&escapes(s,p,dir))out.sun=open.sun
    out.sky=open.sky*vault.filter(d=>escapes(s,p,d)).length/vault.length
  }
  for(const q of lamps){
    const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,d=Math.hypot(dx,dy,dz)
    if(!q.lit||!q.lumens||q.y<0||d>LAMP_REACH)continue
    const own=solidAt(s,q.x,q.y,q.z)?cellOf(q.x,q.y,q.z):undefined
    if(!clear(s,p,d?[dx/d,dy/d,dz/d]:[0,1,0],d,home,own))continue
    out.lamps+=q.lumens/(4*Math.PI*Math.max(NEAREST,d)**2)
  }
  out.lux=finite(out.sun+out.sky+out.lamps,'light')
  return out
}
