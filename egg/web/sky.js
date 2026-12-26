// Angles are degrees except right ascension and sidereal time (hours).
const rad=Math.PI/180, day=86400000, epoch=Date.UTC(2000,0,1,12)
const sin=x=>Math.sin(x*rad), cos=x=>Math.cos(x*rad)
const asin=x=>Math.asin(Math.max(-1,Math.min(1,x)))/rad
const atan=(y,x)=>Math.atan2(y,x)/rad
const wrap=x=>((x%360)+360)%360
const days=ms=>(ms-epoch)/day
const sidereal=(d,lon)=>wrap(280.46061837+360.98564736629*d+0.000387933*(d/36525)**2+lon)/15
const obliquity=t=>23.439291-0.0130042*t+0.00256*cos(125.04-1934.136*t)
const xyz=(l,b,r=1)=>[r*cos(l)*cos(b),r*sin(l)*cos(b),r*sin(b)]
function equatorial(l,b,eps) {
  const [x,y,z]=xyz(l,b)
  return {ra:wrap(atan(y*cos(eps)-z*sin(eps),x))/15,dec:asin(y*sin(eps)+z*cos(eps))}
}
export function horizon(ra,dec,lst,lat) {
  const h=(lst-ra)*15, east=-cos(dec)*sin(h)
  const north=sin(dec)*cos(lat)-cos(dec)*cos(h)*sin(lat)
  return {az:wrap(atan(east,north)),alt:asin(sin(dec)*sin(lat)+cos(dec)*cos(lat)*cos(h))}
}
const directions=['north','north-east','east','south-east','south','south-west','west','north-west']
export const compass=az=>directions[Math.round(wrap(az)/45)%8]

// Meeus solar longitude and equation of centre, with aberration and nutation.
function solar(t) {
  const mean=wrap(280.46646+36000.76983*t+0.0003032*t*t)
  const m=wrap(357.52911+35999.05029*t-0.0001537*t*t)
  const e=0.016708634-0.000042037*t-0.0000001267*t*t
  const c=(1.914602-0.004817*t-0.000014*t*t)*sin(m)+(0.019993-0.000101*t)*sin(2*m)+0.000289*sin(3*m)
  const lon=mean+c-0.00569-0.00478*sin(125.04-1934.136*t)
  const distance=1.000001018*(1-e*e)/(1+e*cos(m+c))
  return {lon,distance,...equatorial(lon,0,obliquity(t))}
}

// Largest periodic terms from Meeus, Astronomical Algorithms, ch. 47.
// Multipliers of elongation, solar anomaly, lunar anomaly and latitude
// argument, then amplitudes in millionths of a degree and metres.
const longitudeTerms=[
  [0,0,1,0,6288774,-20905355],[2,0,-1,0,1274027,-3699111],[2,0,0,0,658314,-2955968],
  [0,0,2,0,213618,-569925],[0,1,0,0,-185116,48888],[0,0,0,2,-114332,-3149],
  [2,0,-2,0,58793,246158],[2,-1,-1,0,57066,-152138],[2,0,1,0,53322,-170733],
  [2,-1,0,0,45758,-204586],[0,1,-1,0,-40923,-129620],[1,0,0,0,-34720,108743],
  [0,1,1,0,-30383,104755],[2,0,0,-2,15327,10321],[0,0,1,2,-12528,0],
  [0,0,1,-2,10980,79661],[4,0,-1,0,10675,-34782],[0,0,3,0,10034,-23210],
  [4,0,-2,0,8548,-21636],[2,1,-1,0,-7888,24208],[2,1,0,0,-6766,30824],
  [1,0,-1,0,-5163,-8379],[1,1,0,0,4987,-16675],[2,-1,1,0,4036,-12831],
  [2,0,2,0,3994,-10445],[4,0,0,0,3861,-11650],[2,0,-3,0,3665,14403],
  [0,1,-2,0,-2689,-7003],[2,0,-1,2,-2602,0],[2,-1,-2,0,2390,10056],
  [1,0,1,0,-2348,6322],[2,-2,0,0,2236,-9884],[0,1,2,0,-2120,5751],
  [0,2,0,0,-2069,0],[2,-2,-1,0,2048,-4950],[2,0,1,-2,-1773,4130],
  [2,0,0,2,-1595,0],[4,-1,-1,0,1215,-3958],[0,0,2,2,-1110,0],
  [3,0,-1,0,-892,3258],[2,1,1,0,-810,2616],[4,-1,-2,0,759,-1897]
]
const latitudeTerms=[
  [0,0,0,1,5128122],[0,0,1,1,280602],[0,0,1,-1,277693],[2,0,0,-1,173237],
  [2,0,-1,1,55413],[2,0,-1,-1,46271],[2,0,0,1,32573],[0,0,2,1,17198],
  [2,0,1,-1,9266],[0,0,2,-1,8822],[2,-1,0,-1,8216],[2,0,-2,-1,4324],
  [2,0,1,1,4200],[2,1,0,-1,-3359],[2,-1,-1,1,2463],[2,-1,0,1,2211],
  [2,-1,-1,-1,2065],[0,1,-1,-1,-1870],[4,0,-1,-1,1828],[0,1,0,1,-1794],
  [0,0,0,3,-1749],[0,1,-1,1,-1565],[1,0,0,1,-1491],[0,1,1,1,-1475],
  [0,1,1,-1,-1410],[0,1,0,-1,-1344],[1,0,0,-1,-1335],[0,0,3,1,1107],
  [4,0,0,-1,1021],[4,0,-1,1,833],[0,0,1,-3,777],[4,0,-2,1,671],
  [2,0,0,-3,607],[2,0,2,-1,596],[2,-1,1,-1,491],[2,0,-2,1,-451]
]
function lunar(t,lst,lat) {
  const t2=t*t
  const L=wrap(218.3164477+481267.88123421*t-0.0015786*t2+t*t2/538841)
  const D=wrap(297.8501921+445267.1114034*t-0.0018819*t2+t*t2/545868)
  const M=wrap(357.5291092+35999.0502909*t-0.0001536*t2)
  const A=wrap(134.9633964+477198.8675055*t+0.0087414*t2+t*t2/69699)
  const F=wrap(93.272095+483202.0175233*t-0.0036539*t2-t*t2/3526000)
  const e=1-0.002516*t-0.0000074*t2, a1=119.75+131.849*t
  let dl=3958*sin(a1)+1962*sin(L-F)+318*sin(53.09+479264.29*t), dr=0
  let db=-2235*sin(L)+382*sin(313.45+481266.484*t)+175*sin(a1-F)+175*sin(a1+F)+127*sin(L-A)-115*sin(L+A)
  for (const [d,m,a,f,l,r] of longitudeTerms) {
    const arg=d*D+m*M+a*A+f*F, scale=e**Math.abs(m)
    dl+=l*scale*sin(arg); dr+=r*scale*cos(arg)
  }
  for (const [d,m,a,f,b] of latitudeTerms) db+=b*e**Math.abs(m)*sin(d*D+m*M+a*A+f*F)
  const lon=L+dl/1e6-0.00478*sin(125.04-1934.136*t), beta=db/1e6, distance=385000.56+dr/1000
  // Subtract a sea-level observer on the oblate Earth, in equatorial km.
  const eq=equatorial(lon,beta,obliquity(t))
  let [x,y,z]=xyz(eq.ra*15,eq.dec,distance)
  const rho=6378.137/Math.sqrt(1-0.00669438*sin(lat)**2)
  x-=rho*cos(lat)*cos(15*lst); y-=rho*cos(lat)*sin(15*lst); z-=rho*0.99330562*sin(lat)
  const r=Math.hypot(x,y,z)
  return {lon,beta,distance,ra:wrap(atan(y,x))/15,dec:asin(z/r),size:2*asin(1737.4/r)}
}

// Schlyter's mean elements of date, epoch 2000 Jan 0 UT.
// Ascending node, inclination, perihelion argument, a, e, mean anomaly.
function elements(d) {
  return [
    ['Mercury',48.3313+3.24587e-5*d,7.0047+5e-8*d,29.1241+1.01444e-5*d,0.387098,0.205635+5.59e-10*d,168.6562+4.0923344368*d],
    ['Venus',76.6799+2.46590e-5*d,3.3946+2.75e-8*d,54.8910+1.38374e-5*d,0.72333,0.006773-1.302e-9*d,48.0052+1.6021302244*d],
    ['Mars',49.5574+2.11081e-5*d,1.8497-1.78e-8*d,286.5016+2.92961e-5*d,1.523688,0.093405+2.516e-9*d,18.6021+0.5240207766*d],
    ['Jupiter',100.4542+2.76854e-5*d,1.3030-1.557e-7*d,273.8777+1.64505e-5*d,5.20256,0.048498+4.469e-9*d,19.8950+0.0830853001*d],
    ['Saturn',113.6634+2.3898e-5*d,2.4886-1.081e-7*d,339.3939+2.97661e-5*d,9.55475,0.055546-9.499e-9*d,316.9670+0.0334442282*d],
    ['Uranus',74.0005+1.3978e-5*d,0.7733+1.9e-8*d,96.6612+3.0565e-5*d,19.18171-1.55e-8*d,0.047318+7.45e-9*d,142.5905+0.011725806*d],
    ['Neptune',131.7806+3.0173e-5*d,1.7700-2.55e-7*d,272.8461-6.027e-6*d,30.05826+3.313e-8*d,0.008606+2.15e-9*d,260.2471+0.005995147*d]
  ]
}
function planetsAt(t,sun,lst,lat) {
  const d=t*36525+1.5, orbits=elements(d)
  const J=orbits[3][6], S=orbits[4][6], U=orbits[5][6]
  const [sx,sy]=xyz(sun.lon,0,sun.distance)
  return orbits.map(([name,N,i,w,a,e,M],index)=>{
    const m=wrap(M)*rad
    let E=m
    for(let j=0;j<5;j++) E-=(E-e*Math.sin(E)-m)/(1-e*Math.cos(E))
    const u=a*(Math.cos(E)-e), v=a*Math.sqrt(1-e*e)*Math.sin(E)
    const r=Math.hypot(u,v), arg=atan(v,u)+w
    let l=N+atan(sin(arg)*cos(i),cos(arg)), b=asin(sin(arg)*sin(i))
    if (name==='Jupiter') l+=-0.332*sin(2*J-5*S-67.6)-0.056*sin(2*J-2*S+21)+0.042*sin(3*J-5*S+21)
      -0.036*sin(J-2*S)+0.022*cos(J-S)+0.023*sin(2*J-3*S+52)-0.016*sin(J-5*S-69)
    if (name==='Saturn') {
      l+=0.812*sin(2*J-5*S-67.6)-0.229*cos(2*J-4*S-2)+0.119*sin(J-2*S-3)+0.046*sin(2*J-6*S-69)+0.014*sin(J-3*S+32)
      b+=-0.020*cos(2*J-4*S-2)+0.018*sin(2*J-6*S-49)
    }
    if (name==='Uranus') l+=0.040*sin(S-2*U+6)+0.035*sin(S-3*U+33)-0.015*sin(J-U+20)
    const [x,y,z]=xyz(l,b,r), delta=Math.hypot(x+sx,y+sy,z)
    const lon=atan(y+sy,x+sx), beta=asin(z/delta)
    const {ra,dec}=equatorial(lon,beta,obliquity(t))
    const phase=90-asin((r*r+delta*delta-sun.distance**2)/(2*r*delta))
    const ring=Math.abs(sin(beta)*cos(28.06)-cos(beta)*sin(28.06)*sin(lon-169.51-3.82e-5*d))
    const base=[-0.36+0.027*phase+2.2e-13*phase**6,-4.34+0.013*phase+4.2e-7*phase**3,
      -1.51+0.016*phase,-9.25+0.014*phase,-9+0.044*phase-2.6*ring+1.2*ring**2,-7.15+0.001*phase,-6.9+0.001*phase][index]
    return {name,...horizon(ra,dec,lst,lat),mag:base+5*Math.log10(r*delta),lit:(1+cos(phase))/2}
  })
}

const phases=['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent']
const centuries=d=>(d+69/86400)/36525
function positions(ms,lat,lon) {
  const d=days(ms), lst=sidereal(d,lon), t=centuries(d)
  const s=solar(t), m=lunar(t,lst,lat), phase=wrap(m.lon-s.lon)/360
  const elong=90-asin(cos(m.beta)*cos(m.lon-s.lon))
  const angle=atan(s.distance*149597870.7*sin(elong),m.distance-s.distance*149597870.7*cos(elong))
  const sun=horizon(s.ra,s.dec,lst,lat)
  const moon={...horizon(m.ra,m.dec,lst,lat),phase,lit:(1+cos(angle))/2,
    name:phases[Math.round(phase*8)%8],waxing:phase<0.5,size:m.size}
  return {sun,moon,planets:planetsAt(t,s,lst,lat),lst}
}
// Each event belongs to the local mean solar day containing ms.
function events(start,lat,lon,moon) {
  function height(ms) {
    const d=days(ms), t=centuries(d), lst=sidereal(d,lon)
    const obj=moon?lunar(t,lst,lat):solar(t)
    return horizon(obj.ra,obj.dec,lst,lat).alt+(moon?0.5667+obj.size/2:0.8333)
  }
  let rise=null, set=null, prev=height(start)
  const step=day/96
  for (let i=1;i<=96;i++) {
    let hi=start+i*step, lo=hi-step
    const h=height(hi)
    if ((h>=0)!==(prev>=0)) {
      for (let j=0;j<20;j++) {
        const mid=(lo+hi)/2
        if ((height(mid)>=0)===(h>=0)) hi=mid
        else lo=mid
      }
      if (h>=0) rise=Math.round(hi)
      else set=Math.round(hi)
    }
    prev=h
  }
  return [rise,set]
}
let lastDay
export function skyAt(ms,lat,lon) {
  const start=(Math.floor(ms/day+lon/360)-lon/360)*day
  if (!lastDay||lastDay.start!==start||lastDay.lat!==lat||lastDay.lon!==lon) {
    const [sunrise,sunset]=events(start,lat,lon,false)
    const [moonrise,moonset]=events(start,lat,lon,true)
    lastDay={start,lat,lon,values:{sunrise,sunset,moonrise,moonset}}
  }
  return {...positions(ms,lat,lon),...lastDay.values}
}


// Rounded J2000 positions, visual magnitudes and B−V colour indices.
// Each path joins successive local star numbers (0–9, a=10, b=11, ...).
export const stars=[]
export const figures={}
function group(con,figure,paths,rows) {
  const offset=stars.length
  for (const row of rows.trim().split('\n')) {
    const [ra,dec,mag,bv,...name]=row.trim().split(/\s+/)
    stars.push({name:name.join(' '),con,ra:+ra,dec:+dec,mag:+mag,bv:+bv})
  }
  if (!paths) return
  const lines=[]
  for (const path of paths.split(' ')) {
    const ids=Array.from(path,c=>offset+parseInt(c,36))
    for (let j=1;j<ids.length;j++) lines.push([ids[j-1],ids[j]])
  }
  figures[figure]=lines
}
group('Ori','Orion','071 04561 62 43 23 58',`
5.9195 7.407 0.45 1.85 Betelgeuse
5.4189 6.350 1.64 -0.22 Bellatrix
5.2423 -8.202 0.13 -0.03 Rigel
5.7959 -9.670 2.06 -0.18 Saiph
5.6793 -1.943 1.74 -0.20 Alnitak
5.6036 -1.202 1.69 -0.18 Alnilam
5.5334 -0.299 2.23 -0.22 Mintaka
5.5856 9.934 3.39 -0.16 Meissa
5.5906 -5.910 2.77 -0.24 Hatysa
4.8307 6.961 3.19 0.48 Tabit`)
group('UMa','Ursa Major','01230 3456',`
11.0621 61.751 1.79 1.07 Dubhe
11.0307 56.382 2.37 0.03 Merak
11.8972 53.695 2.44 0.04 Phecda
12.2571 57.033 3.31 0.08 Megrez
12.9005 55.960 1.76 -0.02 Alioth
13.3987 54.925 2.23 0.02 Mizar
13.7923 49.313 1.86 -0.19 Alkaid
10.3722 41.499 3.05 1.60 Tania Australis
11.3079 33.094 3.48 1.40 Alula Borealis
9.5476 51.677 3.17 0.46 Theta Ursae Majoris
8.9868 48.042 3.14 0.19 Talitha
10.2849 42.914 3.45 0.03 Tania Borealis
13.4204 54.988 3.99 0.17 Alcor`)
group('UMi','Ursa Minor','01234563',`
2.5303 89.264 1.98 0.60 Polaris
17.5369 86.586 4.35 0.02 Yildun
16.7662 82.037 4.21 0.90 Epsilon Ursae Minoris
15.7343 77.794 4.32 0.04 Zeta Ursae Minoris
16.2918 75.755 4.95 0.39 Eta Ursae Minoris
15.3455 71.834 3.00 0.05 Pherkad
14.8451 74.156 2.08 1.47 Kochab`)
group('Cas','Cassiopeia','01234',`
0.1529 59.150 2.27 0.34 Caph
0.6751 56.537 2.24 1.17 Schedar
0.9451 60.717 2.15 -0.05 Gamma Cassiopeiae
1.4303 60.235 2.68 0.13 Ruchbah
1.9066 63.670 3.35 -0.15 Segin`)
group('Cep','Cepheus','012340',`
21.3096 62.586 2.45 0.22 Alderamin
21.4777 70.561 3.23 -0.22 Alfirk
23.6558 77.633 3.21 1.03 Errai
22.8280 66.200 3.52 1.05 Iota Cephei
22.1809 58.201 3.35 1.57 Zeta Cephei`)
group('Dra','Draco','01230 3456789a',`
17.9434 51.489 2.23 1.52 Eltanin
17.5072 52.301 2.79 0.98 Rastaban
17.5363 55.173 4.88 0.26 Kuma
17.8921 56.873 3.75 1.18 Grumium
19.2093 67.662 3.07 1.00 Altais
18.3509 72.733 3.57 0.49 Chi Draconis
17.1464 65.715 3.17 -0.12 Aldhibah
16.3999 61.514 2.74 0.91 Athebyne
15.4155 58.966 3.29 1.16 Edasich
14.0732 64.376 3.65 -0.05 Thuban
12.5581 69.788 3.87 -0.12 Kappa Draconis`)
group('Cyg','Cygnus','0123 415',`
20.6905 45.280 1.25 0.09 Deneb
20.3705 40.257 2.23 0.68 Sadr
19.9384 35.083 3.89 1.02 Eta Cygni
19.5120 27.960 3.05 1.09 Albireo
19.7496 45.131 2.87 -0.03 Fawaris
20.7702 33.970 2.46 1.03 Aljanah
21.2156 30.227 3.20 0.99 Zeta Cygni`)
group('Lyr','Lyra','01234 14',`
18.6156 38.784 0.03 0.00 Vega
18.7462 37.605 4.36 0.19 Zeta Lyrae
18.8347 33.363 3.52 -0.05 Sheliak
18.9824 32.690 3.25 -0.05 Sulafat
18.9084 36.899 4.30 1.68 Delta² Lyrae`)
group('Aql','Aquila','012 3145 16',`
19.7710 10.613 2.72 1.52 Tarazed
19.8464 8.868 0.77 0.22 Altair
19.9219 6.407 3.71 0.86 Alshain
19.0902 13.863 2.99 0.01 Okab
19.4249 3.115 3.36 0.32 Delta Aquilae
19.1042 -4.883 3.44 -0.10 Lambda Aquilae
20.1884 -0.821 3.24 -0.07 Theta Aquilae`)
group('Tau','Taurus','01234 356',`
5.6274 21.143 3.00 -0.19 Tianguan
4.5987 16.509 0.86 1.54 Aldebaran
4.4777 15.871 3.40 0.18 Chamukuy
4.3299 15.628 3.65 0.99 Prima Hyadum
3.4528 9.733 3.60 0.89 Omicron Tauri
4.4769 19.180 3.53 1.01 Ain
5.4382 28.608 1.65 -0.13 Elnath
3.7914 24.105 2.87 -0.09 Alcyone`)
group('Aur','Auriga','0124530',`
5.2782 45.998 0.08 0.80 Capella
5.9921 44.947 1.90 0.03 Menkalinan
5.9954 37.213 2.62 -0.08 Mahasim
5.0328 43.823 2.99 0.54 Almaaz
4.9499 33.166 2.69 1.53 Hassaleh
5.1086 41.234 3.18 -0.15 Haedus`)
group('Gem','Gemini','01234 0567 18',`
7.5767 31.888 1.58 0.03 Castor
7.7553 28.026 1.14 1.00 Pollux
7.3354 21.982 3.53 0.34 Wasat
7.0685 20.570 4.01 0.79 Mekbuda
6.6285 16.399 1.93 0.00 Alhena
6.7322 25.131 2.98 1.38 Mebsuta
6.3827 22.514 2.87 1.62 Tejat
6.2479 22.507 3.28 1.60 Propus
7.7408 24.398 3.57 0.93 Kappa Geminorum`)
group('CMa','Canis Major','01230 04564 47',`
6.7525 -16.716 -1.46 0.00 Sirius
6.3783 -17.956 1.98 -0.24 Mirzam
6.9356 -17.054 4.37 -0.07 Iota Canis Majoris
7.0626 -15.633 4.12 -0.12 Muliphein
7.1399 -26.393 1.84 0.67 Wezen
6.9771 -28.972 1.50 -0.21 Adhara
6.3386 -30.063 3.02 -0.16 Furud
7.4016 -29.303 2.45 -0.08 Aludra
7.0504 -23.833 3.02 -0.08 Omicron² Canis Majoris`)
group('CMi','Canis Minor','01',`
7.6550 5.225 0.34 0.42 Procyon
7.4525 8.289 2.89 -0.10 Gomeisa`)
group('Per','Perseus','01234 2567',`
1.7277 50.689 4.07 -0.10 Phi Persei
3.0799 53.506 2.93 0.72 Gamma Persei
3.4054 49.861 1.79 0.48 Mirfak
3.7154 47.788 3.01 -0.13 Delta Persei
3.9642 40.010 2.89 -0.20 Epsilon Persei
3.1361 40.956 2.12 -0.05 Algol
3.0863 38.841 3.39 1.65 Gorgonea Tertia
3.9022 31.884 2.85 0.12 Zeta Persei`)
group('And','Andromeda','0123 24',`
0.1398 29.091 2.06 -0.04 Alpheratz
0.6555 30.861 3.27 1.27 Delta Andromedae
1.1622 35.621 2.05 1.58 Mirach
2.0650 42.330 2.10 1.37 Almach
0.9459 38.499 3.87 0.13 Mu Andromedae`)
group('Peg','Pegasus','012 0348 156 07',`
23.0793 15.205 2.49 -0.04 Markab
23.0629 28.083 2.42 1.67 Scheat
22.7167 30.221 2.94 0.85 Matar
22.6910 10.831 3.40 -0.09 Homam
22.1700 6.198 3.53 0.09 Biham
22.8334 24.601 3.48 0.93 Sadalbari
22.1169 25.345 3.76 0.44 Iota Pegasi
0.2206 15.184 2.83 -0.19 Algenib
21.7364 9.875 2.39 1.52 Enif`)
group('Ari','Aries','0123',`
1.8922 19.294 3.88 0.28 Mesarthim
1.9107 20.808 2.64 0.13 Sheratan
2.1196 23.462 2.01 1.15 Hamal
2.8331 27.260 3.61 -0.10 Bharani`)
group('Tri','Triangulum','0120',`
1.8847 29.579 3.41 0.49 Mothallah
2.1591 34.988 3.00 0.14 Beta Trianguli
2.2886 33.847 4.01 0.02 Gamma Trianguli`)
group('Leo','Leo','012345 06780 28',`
10.1395 11.967 1.35 -0.11 Regulus
10.1222 16.763 3.48 -0.03 Eta Leonis
10.3329 19.842 2.08 1.14 Algieba
10.2782 23.417 3.44 0.31 Adhafera
9.8794 26.007 3.88 1.22 Rasalas
9.7642 23.774 2.98 0.81 Epsilon Leonis
11.2373 15.430 3.34 0.00 Chertan
11.8177 14.572 2.14 0.09 Denebola
11.2351 20.524 2.56 0.13 Zosma`)
group('Vir','Virgo','0123 04 156',`
13.4199 -11.161 0.98 -0.23 Spica
12.6943 -1.449 2.74 0.36 Porrima
12.9267 3.397 3.38 1.57 Minelauva
13.0363 10.959 2.83 0.94 Vindemiatrix
13.5782 0.595 3.37 0.11 Heze
12.3318 -0.667 3.89 0.02 Zaniah
11.8449 1.765 3.61 0.52 Zavijava`)
group('Boo','Boötes','0123450 06',`
14.2610 19.182 -0.05 1.23 Arcturus
14.7498 27.074 2.37 0.97 Izar
15.2584 33.315 3.47 0.96 Delta Boötis
15.0324 40.391 3.49 0.96 Nekkar
14.5346 38.308 3.03 0.19 Seginus
14.5305 30.371 3.58 1.30 Rho Boötis
13.9114 18.398 2.68 0.58 Muphrid`)
group('CrB','Corona Borealis','0123456',`
15.5483 31.359 4.14 -0.13 Theta Coronae Borealis
15.4638 29.106 3.68 0.28 Nusakan
15.5781 26.715 2.23 -0.02 Alphecca
15.7124 26.296 3.81 0.02 Gamma Coronae Borealis
15.8266 26.069 4.59 0.80 Delta Coronae Borealis
15.9598 26.878 4.15 1.23 Epsilon Coronae Borealis
16.0240 29.851 4.98 0.31 Iota Coronae Borealis`)
group('Her','Hercules','01230 04 15 26 378',`
16.7149 38.922 3.53 0.92 Eta Herculis
17.2505 36.809 3.16 1.44 Pi Herculis
17.2508 24.839 3.14 0.08 Sarin
16.6881 31.603 2.81 0.65 Zeta Herculis
16.3290 46.313 3.91 -0.15 Tau Herculis
17.9376 37.251 3.86 1.35 Theta Herculis
17.2441 14.390 3.48 1.44 Rasalgethi
16.5037 21.490 2.77 0.94 Kornephoros
16.3653 19.153 3.74 0.27 Gamma Herculis`)

group('Sco','Scorpius','0123456789abd c2',`
16.0906 -19.806 2.62 -0.07 Acrab
16.0056 -22.622 2.32 -0.12 Dschubba
16.3531 -25.593 2.89 0.13 Alniyat
16.4901 -26.432 0.96 1.83 Antares
16.5980 -28.216 2.82 -0.18 Paikauhale
16.8361 -34.293 2.29 1.14 Larawag
16.8645 -38.047 3.08 -0.20 Xamidimura
16.9097 -42.361 3.62 1.39 Zeta² Scorpii
17.2026 -43.239 3.33 0.41 Eta Scorpii
17.6220 -42.998 1.87 0.41 Sargas
17.7081 -39.030 2.41 -0.17 Kappa Scorpii
17.5601 -37.104 1.62 -0.22 Shaula
15.9809 -26.114 2.89 -0.19 Fang
17.5127 -37.296 2.70 -0.18 Lesath
17.7931 -40.127 3.03 0.51 Iota¹ Scorpii`)
group('Sgr','Sagittarius','0120 04562 5386',`
18.3499 -29.828 2.70 1.38 Kaus Media
18.0968 -30.424 2.99 1.00 Alnasl
18.4029 -34.385 1.79 -0.03 Kaus Australis
18.9211 -26.297 2.05 -0.13 Nunki
18.4662 -25.422 2.81 1.03 Kaus Borealis
18.7609 -26.991 3.17 -0.11 Phi Sagittarii
19.0435 -29.880 2.60 0.06 Ascella
19.1627 -21.024 2.89 0.38 Albaldah
19.1157 -27.670 3.32 1.17 Tau Sagittarii`)
group('Lib','Libra','01230 34',`
14.8479 -16.042 2.75 0.15 Zubenelgenubi
15.2834 -9.383 2.61 -0.07 Zubeneschamali
15.5921 -14.789 3.91 1.01 Zubenelhakrabi
15.0678 -25.282 3.29 1.70 Brachium
15.6443 -29.778 3.66 -0.17 Tau Librae`)
group('Oph','Ophiuchus','21086543 37',`
17.5822 12.560 2.08 0.15 Rasalhague
17.7245 4.567 2.76 1.17 Cebalrai
17.7982 2.707 3.75 0.04 Gamma Ophiuchi
17.1729 -15.725 2.43 0.06 Sabik
16.6193 -10.567 2.56 0.02 Zeta Ophiuchi
16.3054 -4.692 3.24 0.97 Yed Posterior
16.2391 -3.694 2.74 1.59 Yed Prior
17.3668 -24.999 3.27 -0.19 Theta Ophiuchi
16.9611 9.375 3.20 1.16 Kappa Ophiuchi`)
group('Ser','Serpens','0123',`
15.9409 15.662 3.85 0.48 Gamma Serpentis
15.7698 15.422 3.65 0.06 Beta Serpentis
15.5800 10.539 3.80 0.26 Delta Serpentis
15.7378 6.426 2.63 1.17 Unukalhai
18.3552 -2.899 3.26 0.94 Eta Serpentis`)
group('Aqr','Aquarius','01234 35',`
20.7946 -9.496 3.77 0.00 Albali
21.5260 -5.571 2.89 0.83 Sadalsuud
22.0964 -0.320 2.95 0.97 Sadalmelik
22.3609 -1.387 3.84 -0.06 Sadachbia
22.4805 -0.020 3.65 0.38 Zeta Aquarii
22.9108 -15.821 3.27 0.05 Skat`)
group('Cap','Capricornus','01234',`
20.3009 -12.545 3.57 0.94 Algedi
20.3502 -14.781 3.05 0.79 Dabih
20.8637 -26.919 4.11 1.64 Omega Capricorni
21.6682 -16.662 3.68 0.32 Nashira
21.7840 -16.127 2.87 0.18 Deneb Algedi`)
group('Crv','Corvus','01230 34',`
12.2634 -17.542 2.59 -0.11 Gienah
12.4977 -16.516 2.94 -0.05 Algorab
12.5731 -23.397 2.65 0.89 Kraz
12.1687 -22.620 3.00 1.33 Minkar
12.1402 -24.729 4.02 0.33 Alchiba`)
group('Hya','Hydra','01230 24567a',`
8.6276 5.704 4.16 0.00 Delta Hydrae
8.7204 3.399 4.30 -0.19 Eta Hydrae
8.9232 5.946 3.11 0.98 Zeta Hydrae
8.7796 6.419 3.38 0.68 Epsilon Hydrae
9.2394 2.314 3.89 -0.07 Theta Hydrae
9.4598 -8.659 1.98 1.44 Alphard
9.8579 -14.847 4.12 0.90 Upsilon¹ Hydrae
10.1765 -12.354 3.61 1.01 Lambda Hydrae
13.3154 -23.172 3.00 0.92 Gamma Hydrae
14.1062 -26.682 3.27 1.09 Pi Hydrae
10.8271 -16.194 3.11 1.25 Nu Hydrae`)
group('Cen','Centaurus','01234 256 37 48',`
14.6601 -60.834 -0.27 0.71 Alpha Centauri
14.0637 -60.373 0.61 -0.23 Hadar
13.6648 -53.466 2.30 -0.22 Epsilon Centauri
13.9257 -47.288 2.55 -0.18 Zeta Centauri
14.1114 -36.370 2.06 1.01 Menkent
12.6920 -48.960 2.17 -0.02 Muhlifain
12.1393 -50.722 2.58 -0.13 Delta Centauri
14.5918 -42.158 2.31 -0.17 Eta Centauri
13.3433 -36.712 2.75 0.04 Iota Centauri
14.9860 -42.104 3.13 -0.20 Kappa Centauri
11.5964 -63.020 3.13 -0.04 Lambda Centauri
13.8251 -41.688 3.41 -0.22 Nu Centauri
13.8269 -42.474 3.47 -0.17 Mu Centauri
12.4673 -50.230 3.91 -0.19 Sigma Centauri`)
group('Cru','Crux','02 13',`
12.4433 -63.099 0.76 -0.24 Acrux
12.7953 -59.689 1.25 -0.23 Mimosa
12.5194 -57.113 1.63 1.59 Gacrux
12.2524 -58.749 2.79 -0.19 Imai
12.3560 -60.401 3.59 1.42 Epsilon Crucis`)
group('Car','Carina','01623 374 34 57',`
6.3992 -52.696 -0.74 0.15 Canopus
7.9463 -52.982 3.47 -0.18 Chi Carinae
9.2848 -59.275 2.25 0.19 Aspidiske
9.7850 -65.072 2.96 0.27 Upsilon Carinae
10.7159 -64.394 2.76 -0.22 Theta Carinae
10.2289 -70.038 3.32 -0.08 Omega Carinae
8.3752 -59.510 1.86 1.20 Avior
9.2200 -69.717 1.67 0.07 Miaplacidus`)
group('Vel','Vela','0123450',`
8.1589 -47.337 1.75 -0.22 Regor
8.7451 -54.709 1.96 0.04 Alsephina
9.3686 -55.011 2.47 -0.14 Markeb
10.7795 -49.420 2.69 0.90 Mu Velorum
9.5117 -40.467 3.60 0.36 Psi Velorum
9.1333 -43.433 2.21 1.67 Suhail`)
group('Pup','Puppis','012340',`
7.2857 -37.097 2.70 1.62 Pi Puppis
7.4872 -43.302 3.25 1.51 Sigma Puppis
8.0597 -40.003 2.25 -0.27 Naos
8.1257 -24.304 2.81 0.43 Tureis
7.8216 -24.860 3.34 1.24 Xi Puppis`)
group('Eri','Eridanus','012345',`
5.1308 -5.086 2.79 0.16 Cursa
4.6053 -3.352 3.93 -0.21 Nu Eridani
3.9672 -13.508 2.95 1.59 Zaurak
3.7208 -9.763 3.54 0.92 Rana
3.5489 -9.458 3.73 0.88 Epsilon Eridani
2.9405 -8.898 3.89 1.11 Eta Eridani
2.9710 -40.305 2.88 0.13 Acamar
2.4498 -47.704 4.25 -0.14 Phi Eridani
1.9326 -51.609 3.70 -0.12 Chi Eridani
1.6286 -57.237 0.46 -0.16 Achernar`)
group('Lep','Lepus','01230 04 15',`
5.5455 -17.823 2.58 0.21 Arneb
5.4708 -20.759 2.84 0.82 Nihal
5.7411 -22.448 3.60 0.47 Gamma Leporis
5.8554 -20.879 3.81 0.99 Delta Leporis
5.3263 -13.177 4.29 -0.24 Lambda Leporis
5.0910 -22.371 3.19 1.46 Epsilon Leporis`)
group('Col','Columba','012',`
5.6608 -34.074 2.65 -0.12 Phact
5.8493 -35.768 3.12 1.16 Wazn
6.3686 -33.436 3.85 0.86 Delta Columbae`)
group('Cet','Cetus','01230 34576',`
3.0379 4.090 2.53 1.64 Menkar
2.7490 10.114 4.27 0.31 Mu Ceti
2.4693 8.460 4.28 -0.05 Xi² Ceti
2.7217 3.236 3.47 0.09 Kaffaljidhma
2.3224 -2.978 3.04 1.53 Mira
1.8577 -10.335 3.73 1.14 Baten Kaitos
0.7265 -17.987 2.04 1.02 Diphda
1.1432 -10.182 3.46 1.16 Eta Ceti
1.4004 -8.183 3.60 1.07 Theta Ceti`)
group('Gru','Grus','0123 14',`
22.1372 -46.961 1.74 -0.07 Alnair
22.7111 -46.885 2.07 1.61 Tiaki
22.4878 -43.496 3.97 1.03 Delta¹ Gruis
21.8988 -37.365 3.01 -0.12 Aldhanab
22.8093 -51.317 3.49 0.08 Epsilon Gruis`)
group('TrA','Triangulum Australe','0120',`
16.8111 -69.028 1.91 1.45 Atria
15.9191 -63.430 2.85 0.29 Beta Trianguli Australis
15.3152 -68.680 2.87 0.01 Gamma Trianguli Australis`)
group('Ara','Ara','01234',`
17.5307 -49.876 2.95 -0.17 Alpha Arae
17.4217 -55.530 2.85 1.46 Beta Arae
17.4232 -56.378 3.34 -0.13 Gamma Arae
16.9770 -55.990 3.13 1.57 Zeta Arae
16.9931 -53.161 4.06 1.45 Epsilon¹ Arae`)
group('Lup','Lupus','01234 25',`
14.6988 -47.388 2.30 -0.20 Alpha Lupi
14.9755 -43.134 2.68 -0.18 Beta Lupi
15.5857 -41.167 2.78 -0.20 Gamma Lupi
15.3562 -40.648 3.22 -0.22 Delta Lupi
15.2048 -52.099 3.41 0.92 Zeta Lupi
15.3780 -44.689 3.37 -0.18 Epsilon Lupi`)
group('Pav','Pavo','013 12',`
20.4275 -56.735 1.94 -0.12 Peacock
20.7493 -66.203 3.42 0.17 Beta Pavonis
20.1454 -66.182 3.56 0.75 Delta Pavonis
21.4407 -65.366 4.22 0.49 Gamma Pavonis`)
group('Phe','Phoenix','02130',`
0.4381 -42.306 2.39 1.09 Ankaa
1.1014 -46.718 3.31 0.89 Beta Phoenicis
1.4728 -43.318 3.41 1.57 Gamma Phoenicis
1.5209 -49.073 3.95 0.99 Delta Phoenicis`)
group('PsA',null,'','22.9608 -29.622 1.16 0.09 Fomalhaut')
group('CVn',null,'','12.9338 38.318 2.89 -0.12 Cor Caroli')
group('Tuc',null,'','22.3084 -60.260 2.86 1.39 Alpha Tucanae')
group('Mus',null,'','12.6197 -69.136 2.69 -0.18 Alpha Muscae')
group('Hyi',null,'',`
1.9795 -61.569 2.86 0.28 Alpha Hydri
0.4279 -77.254 2.80 0.62 Beta Hydri
3.7873 -74.239 3.24 1.62 Gamma Hydri`)

group('Cir',null,'','14.7084 -64.975 3.19 0.24 Alpha Circini')
group('Pic',null,'','6.8032 -61.941 3.27 0.21 Alpha Pictoris')
group('Ret',null,'','4.2404 -62.474 3.35 0.91 Alpha Reticuli')
group('Ind',null,'','20.6261 -47.292 3.11 1.00 Alpha Indi')
group('Dor',null,'','4.5666 -55.045 3.27 -0.10 Alpha Doradus')
group('Lyn',null,'','9.3509 34.392 3.14 1.55 Alpha Lyncis')
group('Cnc','Cancer','4012 13',`
8.7214 21.469 4.66 0.01 Asellus Borealis
8.7448 18.154 3.94 1.08 Asellus Australis
8.2753 9.186 3.53 1.48 Tarf
8.9748 11.858 4.25 0.14 Acubens
8.7783 28.760 4.02 1.01 Iota Cancri`)
group('Del','Delphinus','01230 14',`
20.6606 15.912 3.77 -0.06 Sualocin
20.6258 14.595 3.63 0.44 Rotanev
20.7243 15.075 4.43 0.32 Delta Delphini
20.7776 16.124 4.27 1.03 Gamma² Delphini
20.5535 11.303 4.03 -0.13 Aldulfin`)
group('Sge','Sagitta','023 12',`
19.6683 18.014 4.37 0.78 Sham
19.6842 17.476 4.37 1.05 Beta Sagittae
19.7898 18.535 3.82 1.41 Delta Sagittae
19.9793 19.492 3.47 1.57 Gamma Sagittae`)

// Complete the Great Square with its shared Andromeda corner.
const index=name=>stars.findIndex(s=>s.name===name)
figures.Pegasus.push([index('Algenib'),index('Alpheratz')],[index('Alpheratz'),index('Scheat')])

// Approximate integrated visual magnitude and largest angular extent in degrees.
export const deepSky=[
  ['Pleiades','open cluster',3.79,24.12,1.6,1.83],
  ['Hyades','open cluster',4.45,15.87,0.5,5.5],
  ['Orion Nebula','nebula',5.588,-5.39,4,1.1],
  ['Andromeda Galaxy','galaxy',0.7123,41.269,3.44,3.17],
  ['Triangulum Galaxy','galaxy',1.564,30.66,5.72,1.18],
  ['Beehive Cluster','open cluster',8.67,19.67,3.7,1.58],
  ['Double Cluster','open cluster',2.345,57.13,3.7,1],
  ['Hercules Cluster','globular cluster',16.695,36.46,5.8,0.33],
  ['Omega Centauri','globular cluster',13.447,-47.48,3.7,0.6],
  ['47 Tucanae','globular cluster',0.401,-72.08,4.1,0.52],
  ['Lagoon Nebula','nebula',18.06,-24.38,6,1.5],
  ['Trifid Nebula','nebula',18.044,-23.03,6.3,0.47],
  ['Eagle Nebula','nebula',18.314,-13.79,6,0.58],
  ['Omega Nebula','nebula',18.347,-16.17,6,0.33],
  ['Carina Nebula','nebula',10.752,-59.87,1,2],
  ['Ring Nebula','planetary nebula',18.893,33.03,8.8,0.023],
  ['Dumbbell Nebula','planetary nebula',19.993,22.72,7.5,0.13],
  ['Crab Nebula','supernova remnant',5.575,22.014,8.4,0.1],
  ['Whirlpool Galaxy','galaxy',13.498,47.195,8.4,0.19],
  ['Sombrero Galaxy','galaxy',12.667,-11.62,8,0.15],
  ["Bode's Galaxy",'galaxy',9.926,69.065,6.9,0.45],
  ['Cigar Galaxy','galaxy',9.932,69.68,8.4,0.19],
  ['Large Magellanic Cloud','galaxy',5.39,-69.76,0.9,10.75],
  ['Small Magellanic Cloud','galaxy',0.877,-72.8,2.7,5.3],
  ['Jewel Box','open cluster',12.893,-60.36,4.2,0.17],
  ['Wild Duck Cluster','open cluster',18.851,-6.27,5.8,0.23],
  ['Butterfly Cluster','open cluster',17.668,-32.22,4.2,0.42],
  ['Ptolemy Cluster','open cluster',17.898,-34.79,3.3,1.33]
].map(([name,kind,ra,dec,mag,size])=>({name,kind,ra,dec,mag,size}))

// Precess J2000 coordinates to the mean equator and equinox of date.
function precession(t,lst,lat) {
  const zeta=t*(2306.2181+t*(0.30188+0.017998*t))/3600
  const z=t*(2306.2181+t*(1.09468+0.018203*t))/3600
  const theta=t*(2004.3109-t*(0.42665+0.041833*t))/3600
  return ({ra,dec})=>{
    const [x,y,w]=xyz(ra*15+zeta,dec)
    const a=atan(y,cos(theta)*x-sin(theta)*w)+z
    return horizon(a/15,asin(sin(theta)*x+cos(theta)*w),lst,lat)
  }
}
export function inView(ms,lat,lon,az,alt,fov) {
  const {sun,moon,planets,lst}=positions(ms,lat,lon)
  const project=precession(days(ms)/36525,lst,lat), hits=[]
  const sa=sin(alt), ca=cos(alt)
  function add(item,where,kind) {
    const delta=where.az-az, c=cos(where.alt), s=sin(where.alt)
    const right=c*sin(delta), up=ca*s-sa*c*cos(delta)
    const r=Math.hypot(right,up), distance=atan(r,sa*s+ca*c*cos(delta))
    if (distance>fov/2+1e-10) return
    const scale=r?distance/r:0
    hits.push({...item,...where,kind,distance,dx:right*scale,dy:up*scale})
  }
  add({name:'Sun',mag:-26.74},sun,'sun')
  const angle=90-asin(2*moon.lit-1)
  add({phaseName:moon.name,mag:-12.73+0.026*angle+4e-9*angle**4},
    {...moon,name:'Moon'},'moon')
  for (const p of planets) add(p,p,'planet')
  for (const s of stars) add(s,project(s),'star')
  for (const d of deepSky) add(d,project(d),d.kind)
  return hits.sort((a,b)=>a.distance-b.distance)
}

