// Real time and the real sky. The world can run on the clock of this PC. Where the PC stands
// is a setting of the host and lives only in the save, never in the program.
import {skyAt,inView,compass,horizon} from './sky.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(v,a,b,c,d)=>c+(d-c)*clamp((v-a)/(b-a),0,1)
const two=n=>String(n).padStart(2,'0')
const tickAhead=new WeakMap()
export const homePlace=()=>({name:'',lat:45,lon:Math.round(-new Date().getTimezoneOffset()/4)})
// The moment in the world. Without the real clock it is today at the hour that the host has set.
export function moment(s){
  const d=new Date();if(s.sky.sync)return d
  const h=s.sky.hour;d.setHours(Math.floor(h),Math.floor(h%1*60),Math.floor(h*60%1*60),0);return d
}
export const lightHour=s=>s.sky.light??s.sky.hour
export const clockText=s=>two(Math.floor(s.sky.hour))+':'+two(Math.floor(s.sky.hour%1*60))
export function clockSeconds(s,ahead=0){
  if(s.sky.sync){
    const d=new Date(Date.now()+ahead*1000)
    return d.getHours()*3600+d.getMinutes()*60+d.getSeconds()+d.getMilliseconds()/1000
  }
  return s.sky.hour*3600+(s.practiceRoom?s.time+ahead:ahead*(s.sky.rate??1)*60)
}
export function clockStamp(s,decimals=0,ahead=0){
  const scale=10**decimals,units=(Math.floor(clockSeconds(s,ahead+(tickAhead.get(s)||0))*scale+1e-6)%(86400*scale)+86400*scale)%(86400*scale)
  const sec=Math.floor(units/scale)
  return two(Math.floor(sec/3600))+':'+two(Math.floor(sec/60)%60)+':'+two(sec%60)+
    (decimals?'.'+String(units%scale).padStart(decimals,'0'):'')
}
export function atEndOfClockTick(s,dt,run){
  if(!s.practiceRoom&&!s.sky.sync)tickAhead.set(s,dt)
  try{return run()}finally{tickAhead.delete(s)}
}
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],months=['January','February','March','April','May','June','July','August','September','October','November','December']
export const dateText=s=>{const d=moment(s);return days[d.getDay()]+', '+d.getDate()+' '+months[d.getMonth()]+' '+d.getFullYear()}
export const season=s=>{const m=moment(s).getMonth(),q=['winter','spring','summer','autumn'][Math.floor((m+1)%12/3)];return (s.place?.lat??45)<0?{winter:'summer',summer:'winter',spring:'autumn',autumn:'spring'}[q]:q}
// The hour and the rate must be numbers, or every later hour is broken too. A bad hour becomes the last good one:
// that of the last step, else the one the sky was worked out for, else the hour a new world starts with.
const FIRST_HOUR=10,lastHour=new WeakMap()
export function mendClock(s){
  const sky=s.sky;if(!sky)return
  if(!Number.isFinite(sky.hour))sky.hour=[lastHour.get(s),sky.seenHour].find(Number.isFinite)??FIRST_HOUR
  if(sky.hour<0||sky.hour>24)sky.hour=(sky.hour%24+24)%24
  if(!Number.isFinite(sky.rate))sky.rate=1
}
// Once per engine step. The sky is worked out again every few seconds only.
export function timeStep(s,dt){
  const sky=s.sky
  mendClock(s)
  if(sky.sync){const d=new Date();sky.hour=d.getHours()+d.getMinutes()/60+d.getSeconds()/3600}
  else sky.hour=(sky.hour+dt/60*sky.rate)%24
  lastHour.set(s,sky.hour)
  if(!s.place||s.practiceRoom)return
  if(s.time-(sky.seen??-99)<(sky.sync?20:1.5)&&Math.abs((sky.seenHour??99)-sky.hour)<.2)return
  refreshSky(s)
}
export function refreshSky(s){
  const sky=s.sky;sky.seen=s.time;sky.seenHour=sky.hour
  const q=skyAt(moment(s).getTime(),s.place.lat,s.place.lon),up=q.sun.alt,early=q.sun.az<180===(s.place.lat>=0||q.sun.az<180)
  sky.sun={az:q.sun.az,alt:up};sky.moon={az:q.moon.az,alt:q.moon.alt,lit:q.moon.lit,name:q.moon.name,waxing:q.moon.waxing};sky.lst=q.lst;sky.rise=q.sunrise;sky.set=q.sunset;sky.lat=s.place.lat;sky.planets=q.planets.map(({name,az,alt,mag})=>({name,az,alt,mag}))
  sky.light=early?up<-10?lerp(up,-24,-10,1,5):up<0?lerp(up,-10,0,5,6.6):up<10?lerp(up,0,10,6.6,9):lerp(up,10,40,9,12)
    :up<-10?lerp(up,-10,-24,20.8,23.5):up<-2?lerp(up,-2,-10,19.4,20.8):up<5?lerp(up,5,-2,17.8,19.4):lerp(up,40,5,12,17.8)
  if(s.scope?.ra!==undefined){const p=horizon(s.scope.ra,s.scope.dec,sky.lst,sky.lat);if(p.alt>2){s.scope.az=p.az;s.scope.alt=p.alt}}
}
const at=ms=>{if(!ms)return '';const d=new Date(ms);return two(d.getHours())+':'+two(d.getMinutes())}
export function skyText(s){
  const k=s.sky;if(!k.sun)return ''
  const out=['The sun is '+(k.sun.alt>0?Math.round(k.sun.alt)+'° above the horizon in the '+compass(k.sun.az):'down')]
  if(k.rise&&k.set)out.push('sunrise '+at(k.rise)+', sunset '+at(k.set))
  if(k.moon)out.push('the moon is a '+k.moon.name+(k.moon.alt>0?', up in the '+compass(k.moon.az):', not up'))
  return out.join(', ')+'.'
}
// What nature feels like outside: a simple climate from latitude, season and hour, then the weather.
export function airTemperature(s){
  const d=moment(s),lat=s.place?.lat??45,day=(d-new Date(d.getFullYear(),0,1))/864e5,a=Math.abs(lat)
  let t=28-.3*a-(lat<0?-1:1)*.22*a*Math.cos(2*Math.PI*(day-25)/365)+(2.5+a*.05)*Math.cos(2*Math.PI*(s.sky.hour-15)/24)
  const w=s.sky.weather;if(w==='rain')t-=3;if(w==='snow')t=Math.min(t,-1);if(w==='aurora')t-=2
  return Math.round(t*10)/10
}
// ---------- The telescope ----------
// The mount of the telescope turns with the sky, so whatever it points at stays in the middle.
export function follow(s){
  const q=s.scope,k=s.sky;if(!q||k.lst===undefined)return
  if(q.alt<2){q.ra=undefined;return}
  const a=q.az*Math.PI/180,h=q.alt*Math.PI/180,l=k.lat*Math.PI/180,dec=Math.asin(clamp(Math.sin(h)*Math.sin(l)+Math.cos(h)*Math.cos(l)*Math.cos(a),-1,1))
  q.ra=k.lst-Math.atan2(-Math.sin(a)*Math.cos(h),Math.sin(h)*Math.cos(l)-Math.cos(h)*Math.sin(l)*Math.cos(a))*12/Math.PI;q.dec=dec*180/Math.PI
}
// Where a named thing in the sky stands right now.
export const inSky=(s,name)=>{const w=String(name||'').toLowerCase().trim();return w?skyTargets(s,60).find(t=>t.name.toLowerCase()===w)||null:null}
export const LENS=[.1,1,8,25]
const clear=s=>!['rain','snow'].includes(s.sky.weather)
// The sky through the eyepiece: only what really stands there now, at this place on Earth.
// What the lens shows of a planet when it is close enough to be more than a point.
const discs={Mercury:'a tiny grey disc',Venus:'a bright white disc without details',Mars:'a small rusty disc with darker patches',Jupiter:'a round disc with light and brown cloud bands',Saturn:'a yellowish disc with its rings around it',Uranus:'a very small pale green disc',Neptune:'a very small blue disc'}
export function telescope(s,az,alt,fov=8){
  az=((az%360)+360)%360;alt=clamp(alt,-10,90);fov=clamp(fov,.05,40)
  const k=s.sky,dark=(k.sun?.alt??-20)<-6,ms=moment(s).getTime(),where='Direction '+compass(az)+' ('+Math.round(az)+'°), '+Math.round(alt)+'° high, field '+fov+'° wide. '
  if(alt<2)return {az,alt,fov,list:[],text:where,land:true}
  if(!clear(s))return {az,alt,fov,list:[],text:where+'Clouds. The '+k.weather+' hides the sky completely.'}
  const all=inView(ms,s.place?.lat??45,s.place?.lon??0,az,alt,fov),limit=dark?fov<5?9:7.5:(k.sun?.alt??0)>0?-3:2,list=all.filter(o=>o.kind==='moon'||o.kind==='sun'||(o.mag??9)<=limit).slice(0,14)
  const side=o=>{const x=Math.abs(o.dx)<fov*.08?'':o.dx>0?'right':'left',y=Math.abs(o.dy)<fov*.08?'':o.dy>0?'above':'below';return x||y?[y,x].filter(Boolean).join(' '):'in the middle'}
  const say=o=>o.name+(o.kind==='star'||o.name.toLowerCase().includes(o.kind)?'':', '+o.kind)+(Number.isFinite(o.mag)&&o.kind!=='moon'&&o.kind!=='sun'?', magnitude '+o.mag.toFixed(1):'')+(fov<=1&&discs[o.name]?', '+discs[o.name]:'')+(o.kind==='moon'?', '+Math.round((k.moon?.lit??o.lit??0)*100)+'% lit':'')+', '+side(o)
  return {az,alt,fov,list,text:where+(list.length?'You really see: '+list.map(say).join('; ')+'.':dark?'Only very faint stars without a name here.':'The sky is too bright, no stars can be seen'+((k.sun?.alt??0)>0?' by day':' in the twilight')+'.')}
}
// What is worth a look right now, brightest first, as things to point the telescope at.
export function skyTargets(s,count=14){
  const k=s.sky;if(!k.sun)return []
  const ms=moment(s).getTime(),lat=s.place?.lat??45,lon=s.place?.lon??0,dark=k.sun.alt<-6,out=[]
  if(k.moon?.alt>3)out.push({name:'the Moon',az:k.moon.az,alt:k.moon.alt,kind:'moon'})
  const q=skyAt(ms,lat,lon);for(const p of q.planets)if(p.alt>5&&p.mag<(dark?6:-3))out.push({name:p.name,az:p.az,alt:p.alt,kind:'planet'})
  if(dark&&clear(s)){
    const seen=new Set(out.map(o=>o.name)),wide=[];for(const az of [0,60,120,180,240,300])for(const o of inView(ms,lat,lon,az,45,80))if(!seen.has(o.name)&&o.kind!=='moon'&&o.kind!=='planet'&&o.az!==undefined&&o.alt>10){seen.add(o.name);wide.push(o)}
    const deep=wide.filter(o=>o.kind!=='star').sort((a,b)=>(a.mag??9)-(b.mag??9)).slice(0,6),bright=wide.filter(o=>o.kind==='star').sort((a,b)=>a.mag-b.mag).slice(0,9);out.push(...bright,...deep)
  }
  return out.slice(0,count).map(({name,az,alt,kind})=>({name,az,alt,kind}))
}
