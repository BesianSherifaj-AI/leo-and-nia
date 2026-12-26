import test from 'node:test'
import assert from 'node:assert/strict'
import {skyAt,stars,figures,deepSky,horizon,compass,inView} from '../web/sky.js'

const rad=Math.PI/180, sin=x=>Math.sin(rad*x), cos=x=>Math.cos(rad*x)
const near=(actual,expected,tol)=>assert.ok(Math.abs(actual-expected)<=tol,actual+' should be within '+tol+' of '+expected)
const angle=(a,b)=>Math.acos(Math.min(1,Math.max(-1,sin(a.alt)*sin(b.alt)+cos(a.alt)*cos(b.alt)*cos(a.az-b.az))))/rad
const separation=(a,b)=>angle({az:a.ra*15,alt:a.dec},{az:b.ra*15,alt:b.dec})
const at=(utc,lat=0,lon=0)=>skyAt(Date.parse(utc),lat,lon)

for (const [date,dec] of [
  ['2024-03-20T03:06Z',0],['2024-06-20T20:51Z',23.44],
  ['2024-09-22T12:44Z',0],['2024-12-21T09:20Z',-23.44]
]) test('solar declination on '+date,()=>{
  // At the north pole geometric altitude equals declination.
  near(at(date,90).sun.alt,dec,0.05)
})
test('Greenwich sidereal time at J2000 and east longitude',()=>{
  near(at('2000-01-01T12:00Z').lst,18.69737456,1e-7)
  near(at('2000-01-01T12:00Z',23,30).lst,20.69737456,1e-7)
})
test('new and full Moon at known instants',()=>{
  const full=at('2024-03-25T07:00Z').moon, fresh=at('2024-04-08T18:21Z').moon
  near(full.phase,0.5,0.001); near(full.lit,1,0.003); assert.equal(full.name,'Full Moon')
  near(Math.min(fresh.phase,1-fresh.phase),0,0.001); near(fresh.lit,0,0.001); assert.equal(fresh.name,'New Moon')
  assert.ok(at('2024-04-12T12:00Z').moon.waxing)
  assert.ok(!at('2024-04-28T12:00Z').moon.waxing)
  assert.ok(fresh.size>0.55&&fresh.size<0.58)
})
test('Dallas total eclipse, 2024-04-08',()=>{
  const {sun,moon}=at('2024-04-08T18:42Z',32.7767,-96.797)
  near(sun.alt,64.64,0.1); near(sun.az,187.64,0.1)
  assert.ok(angle(sun,moon)<0.04)
})
test('lunar position away from eclipse, Meeus chapter 47 example',()=>{
  // Geocentric ecliptic position at 1992 Apr 12 0h TT. Place the
  // observer at the sublunar point so parallax is negligible.
  const ms=Date.UTC(1992,3,12)-69000, lon=133.162655, lat=-3.229126, eps=23.44
  const ra=Math.atan2(sin(lon)*cos(eps)-Math.tan(lat*rad)*sin(eps),cos(lon))/rad
  const dec=Math.asin(sin(lat)*cos(eps)+cos(lat)*sin(eps)*sin(lon))/rad
  const observer=ra-skyAt(ms,0,0).lst*15
  const {moon}=skyAt(ms,dec,observer)
  near(moon.alt,90,0.08)
  near(moon.size,2*Math.asin(1737.4/(368409.7-6370))/rad,0.002)
})
test('Jupiter and Saturn great conjunction',()=>{
  const {planets}=at('2020-12-21T18:00Z',51.48,0)
  const get=name=>planets.find(p=>p.name===name)
  near(angle(get('Jupiter'),get('Saturn')),0.102,0.06)
})
test('geocentric ecliptic longitudes at J2000',()=>{
  const {lst,planets}=at('2000-01-01T12:00Z')
  const expected={Mercury:271.9,Venus:241.57,Mars:327.97,Jupiter:25.25,Saturn:40.4,Uranus:314.8,Neptune:303.2}
  assert.equal(planets.length,7)
  for(const {name,az,alt,mag,lit} of planets) {
    const east=cos(alt)*sin(az), north=cos(alt)*cos(az), up=sin(alt)
    const x=up*cos(15*lst)-east*sin(15*lst), y=up*sin(15*lst)+east*cos(15*lst)
    near((Math.atan2(y*cos(23.44)+north*sin(23.44),x)/rad+360)%360,expected[name],0.5)
    assert.ok(Number.isFinite(mag)&&lit>=0&&lit<=1)
  }
})
for (const [city,lat,lon,rise,set] of [
  ['New York',40.7128,-74.006,'2024-06-21T09:25Z','2024-06-22T00:31Z'],
  ['Greenwich',51.4779,0,'2024-06-21T03:43Z','2024-06-21T20:21Z'],
  ['Sydney',-33.87,151.21,'2024-12-20T18:41Z','2024-12-21T09:06Z']
]) test(city+' sunrise and sunset across UTC boundaries',()=>{
  const noon=(Date.parse(rise)+Date.parse(set))/2
  const {sunrise,sunset,moonrise,moonset}=skyAt(noon,lat,lon)
  near(sunrise,Date.parse(rise),180000); near(sunset,Date.parse(set),180000)
  for (const event of [moonrise,moonset]) if (event!==null) {
    const {moon}=skyAt(event,lat,lon)
    near(moon.alt+moon.size/2,-0.5667,0.001)
  }
})
test('midnight sun and polar night',()=>{
  for (const month of [5,11]) {
    const sky=skyAt(Date.UTC(2025,month,21,12),78,15)
    assert.equal(sky.sunrise,null); assert.equal(sky.sunset,null)
    assert.equal(sky.sun.alt>0,month===5)
  }
})
test('Polaris altitude follows geographic latitude',()=>{
  const {ra,dec}=stars.find(s=>s.name==='Polaris')
  for(const lat of [-32,0,42,67]) for(const lst of [0,6,12,18]) near(horizon(ra,dec,lst,lat).alt,lat,0.75)
})
test('horizon cardinal directions and azimuth wrap',()=>{
  near(horizon(6,0,0,0).az,90,1e-8); near(horizon(18,0,0,0).az,270,1e-8)
  near(horizon(0,0,0,35).alt,55,1e-8)
  assert.deepEqual([-45,0,44,90,135,180,225,270,359,405].map(compass),
    ['north-west','north','north-east','east','south-east','south','south-west','west','north','north-east'])
})
test('bright catalog has unique names, plausible data and all showpieces',()=>{
  assert.ok(stars.filter(s=>s.mag<=3.5).length>=180)
  assert.ok(deepSky.length>=20)
  for (const name of ['Pleiades','Orion Nebula','Andromeda Galaxy']) assert.ok(deepSky.some(d=>d.name===name))
  const names=new Set()
  for (const s of [...stars,...deepSky]) {
    assert.ok(s.ra>=0&&s.ra<24&&Math.abs(s.dec)<=90&&Number.isFinite(s.mag))
    assert.ok(s.name&&!names.has(s.name)); names.add(s.name)
    if (s.con) assert.ok(s.con.length===3&&s.bv>=-0.4&&s.bv<2.5)
    else assert.ok(s.kind&&s.size>0)
  }
  for(let i=0;i<stars.length;i++) for(let j=0;j<i;j++) assert.ok(separation(stars[i],stars[j])>0.01)
})
test('Orion contains both shoulders, feet and belt',()=>{
  const names=new Set(figures.Orion.flat().map(i=>stars[i].name))
  for (const n of ['Betelgeuse','Bellatrix','Rigel','Saiph','Mintaka','Alnilam','Alnitak']) assert.ok(names.has(n))
  assert.ok(Object.keys(figures).length>=25)
})
for(const [name,edges] of Object.entries(figures)) test(name+' figure has valid geometry',()=>{
  const nodes=new Set(edges.flat()), visited=new Set([edges[0][0]]), seen=new Set()
  for(const [i,j] of edges) {
    assert.ok(stars[i]&&stars[j]&&i!==j)
    const key=[i,j].sort().join(',')
    assert.ok(!seen.has(key)); seen.add(key)
    assert.ok(separation(stars[i],stars[j])<19,stars[i].name+' to '+stars[j].name)
  }
  for (const i of visited) for (const [a,b] of edges) {
    if (a===i) visited.add(b)
    if (b===i) visited.add(a)
  }
  // The two strokes of the Southern Cross intersect between stars.
  if (name==='Crux') assert.deepEqual([nodes.size,visited.size,edges.length],[4,2,2])
  else assert.deepEqual(visited,nodes)
  for(const i of nodes) for(const j of nodes) assert.ok(separation(stars[i],stars[j])<(name==='Orion'?22:43))
})
test('round field includes both eclipse objects, sorted by true angular distance',()=>{
  const args=[Date.parse('2024-04-08T18:42Z'),32.7767,-96.797]
  const {sun}=skyAt(...args)
  const objects=inView(...args,sun.az,sun.alt,1)
  assert.deepEqual(objects.slice(0,2).map(o=>o.name),['Sun','Moon'])
  near(objects[0].distance,0,1e-8)
  assert.ok(objects[1].dx>0&&objects[1].dy<0)
})
test('view crosses azimuth zero and preserves radial distances',()=>{
  const args=[Date.UTC(2025,7,1),45,0,359,15]
  const objects=inView(...args,90)
  assert.ok(objects.length>10&&objects.some(o=>o.az<20&&o.dx>0))
  let prev=0
  for(const o of objects) {
    const d=angle(o,{az:359,alt:15})
    assert.ok(o.distance>=prev&&d<=45)
    near(Math.hypot(o.dx,o.dy),d,1e-7)
    prev=o.distance
  }
})
test('whole sphere and a narrow J2000 field',()=>{
  const ms=Date.UTC(2000,0,1,12), {lst}=skyAt(ms,51,0), v=stars.find(s=>s.name==='Vega')
  const {az,alt}=horizon(v.ra,v.dec,lst,51)
  assert.deepEqual(inView(ms,51,0,az,alt,0.1).map(o=>o.name),['Vega'])
  assert.equal(inView(ms,51,0,180,40,360).length,stars.length+deepSky.length+9)
})

