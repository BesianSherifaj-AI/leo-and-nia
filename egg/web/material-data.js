const catalogue = `
oak        1.50 bc9163 .49 0
walnut     1.32 81543b .42 0
pine       1.34 d1ae7a .56 0
ash        1.52 c9b393 .51 0
teak       1.50 a46b3e .46 0
plank      2.20 b18a61 .57 0
stone      1.75 969187 .79 0
granite    1.10 88847f .36 0
marble     2.30 d8d4cb .27 0
limestone  1.65 c6b99e .71 0
slate      1.70 525961 .64 0
sandstone  1.84 c9a783 .77 0
brick      1.20 a35b43 .79 0
whitebrick 1.20 d9d4c9 .73 0
plaster    1.45 e0dbcf .84 0
concrete   2.40 a6a29b .78 0
tile       1.20 d7d8d2 .26 0
terrazzo   1.15 c2b6a6 .35 0
steel       .85 989fa3 .34 .92
aluminum    .83 bdc0bf .43 .91
iron        .80 545455 .61 .78
brass       .74 d3aa63 .31 .96
copper      .78 c3815b .37 .96
gold        .77 eac268 .25 .98
chrome      .62 c4c8c8 .14 1
rust        .88 965333 .82 .26
linen       .36 c5b49c .89 0
cotton      .30 dbd6cb .91 0
wool        .45 86847c .95 0
velvet      .40 734944 .85 0
canvas      .49 b6a381 .87 0
denim       .34 455d72 .86 0
leather     .58 754332 .53 0
suede       .48 9a7056 .81 0
paper       .37 e3ded5 .81 0
cardboard   .65 b28f65 .80 0
plastic     .42 c8c5bf .37 0
vinyl       .43 6c7273 .44 0
rubber      .48 313234 .72 0
soil       1.10 624935 .92 0
sand       1.35 d5bd94 .83 0
grass      1.45 637744 .91 0
snow       1.90 e1e5e7 .76 0
ice        1.62 b8d4db .22 0 .80
glass      1.25 d5e3e5 .08 0 .19
frosted    1.12 d2dddc .52 0 .66
smoked     1.30 58636b .13 0 .49
mirror     1.20 e2e4e4 .06 1
`
export const surfaces = catalogue.trim().split('\n').map(row => {
  const [name, scale, hex, roughness, metalness, opacity=1] = row.split(/\s+/)
  return {name, scale:+scale, color:parseInt(hex,16), roughness:+roughness, metalness:+metalness, opacity:+opacity}
})
export const names = Object.freeze(surfaces.map(s => s.name))
export const extras=['clay','cork','jade','bark','paver','moss','roof','carbon']
for(const name of extras)surfaces.push({name,scale:.6,color:0x808080,roughness:.5,metalness:0,opacity:1})

// Typical bulk values near room temperature. Strength is MPa in the indicated
// mode, density kg/m³, thermal conductivity W/(m K), electrical conductivity S/m.
// These are gameplay estimates for a dry sample. Grain, alloy, moisture, load
// direction and fabrication matter. Loose material has no tensile strength.
const library=new Map()
const key=v=>String(v??'').toLowerCase().replace(/[ _-]/g,'')
const layers=new Map(surfaces.map((s,i)=>[s.name,i]))
const groups=new Set()
function family(group,mode,sound,friction,burns,breaks,rows){
  for(const row of rows.trim().split('\n')){
    const [id,map,rho,str,k,sigma='0',hex,rough,metal]=row.trim().split(/\s+/)
    const texture=map==='-'?id:map, src=surfaces[layers.get(texture)]
    const color='#'+(hex||src.color.toString(16).padStart(6,'0'))
    library.set(id,{id,name:id,base:id,group,texture,color,scale:src.scale,metal:+(metal??src.metalness),
      rough:+(rough??src.roughness),clear:1-src.opacity,grain:0,glow:0,bumps:1,coat:0,sheen:0,scatter:0,iris:0,
      density:+rho,strength:+str,mode,heat:+k,conductivity:+sigma,conducts:+sigma>=1,
      floats:+rho<998,friction,slippery:friction<.3,burns,breaks,sound})
    groups.add(group)
  }
}
// name, scan, density, strength, heat, conductivity, optional RGB, roughness, metal
family('metal','tension','ring',.42,false,false,`
iron - 7870 250 80 1e7
steel - 7850 510 50 6e6
stainless steel 8000 515 16 1.4e6 bcc0bf .24 1
aluminum - 2700 150 205 3.5e7
copper - 8960 220 385 5.96e7
brass - 8500 350 109 1.6e7
bronze brass 8800 350 60 7e6 b47a4a .38 .96
gold - 19300 120 318 4.1e7
silver chrome 10490 170 429 6.3e7 e8e7e2 .16 1
titanium steel 4510 435 22 2.4e6 999796 .37 .93
lead iron 11340 18 35 4.55e6 747781 .55 .8
castiron iron 7200 200 52 1e6 494846 .67 .81
chrome - 7190 280 94 7.9e6
nickel steel 8900 380 91 1.43e7 c6bfae .23 .98
zinc aluminum 7140 110 116 1.69e7 93999c .41 .87
tin aluminum 7310 20 67 9e6 c3c0ba .35 .9
platinum chrome 21450 140 72 9.4e6 c9c6be .23 1
tungsten steel 19250 550 173 1.8e7 787674 .31 .98
magnesium aluminum 1740 200 156 2.25e7 b6b6b1 .43 .94
pewter iron 7350 42 55 6e6 918e85 .47 .86
brushedsteel steel 7900 520 16 1.4e6 b1b4b7 .29 .97
hammeredbronze brass 8750 360 58 7e6 a57346 .4 .92`)
family('glass','tension','chime',.23,false,true,`
glass - 2500 45 1 1e-12
frosted - 2500 38 1 1e-12
smoked - 2510 45 1 1e-12
mirror - 2500 45 1 1e-12
blueglass glass 2510 45 1 1e-12 60a7de .1
greenglass glass 2510 45 1 1e-12 5dab83 .12
windowglass glass 2500 45 1 1e-12 e4f3ed .12
bottleglass glass 2490 42 1 1e-12 a0d2ae .085
borosilicate glass 2230 40 1.2 1e-13 e0e9e9 .075
crystal glass 3100 38 .8 1e-12 f4eeec .045
temperedglass glass 2500 140 1 1e-12 dbecea .06
obsidian mirror 2400 35 1.5 0 211e24 .12 0`)
family('mineral','compression','clack',.62,false,true,`
rust - 4200 10 2 .001
patina rust 4000 8 2 0 579982 .82 .05
stone - 2600 130 2.5
basalt stone 2950 220 1.7 0 484747 .66
granite - 2700 165 2.8
marble - 2700 105 2.5
limestone - 2400 60 1.5
slate - 2750 145 2.1
sandstone - 2200 50 2
travertine limestone 2450 65 1.7 0 e1c8a3 .54
onyx sandstone 2650 135 2.4 0 b9855e .18
quartz marble 2650 200 7 0 d4d0cd .16
jade jade 3010 250 2.5 0 487761 .2
malachite sandstone 3900 85 2 0 277d5e .22
amethyst jade 2650 200 7 0 854eb1 .15
ruby glass 3980 2000 35 0 c02446 .085
emerald glass 2760 150 3 0 129668 .09
sapphire glass 3980 2000 35 0 255db5 .08
diamond glass 3515 8000 2000 0 e1eef0 .04
opal marble 2110 60 1 0 9bd6cf .18
alabaster marble 2320 40 .5 0 f1debf .32
chalk plaster 1750 12 .6 0 e8e4d9 .96
graphite iron 2200 85 100 1e5 393b3c .4 .34
clay clay 1750 2 .9 0 9b604a .91
terracotta clay 1900 35 .7 0 ba6443 .77
ceramic tile 2300 250 1.6 0 d8d3bd .28
porcelain plastic 2400 400 1.5 0 eae1d3 .2
brick - 1800 25 .72
whitebrick - 1820 30 .74
firebrick brick 2050 35 1.1 0 d9b074 .87
plaster - 1150 9 .35
gypsum plaster 2300 24 .48 0 e2ddcf .9
concrete - 2400 32 1.7
mortar concrete 2100 15 1.1 0 b5b1a8 .85
tile - 2250 200 1.4
terrazzo - 2350 50 1.7
paver paver 2280 55 1.3 0 a48a77 .78
rooftile roof 1950 40 .85 0 9c503c .75
asphalt granite 2350 6 .75 0 3c3a39 .89
ice - 917 8 2.2 1e-6`)
family('wood','bending','knock',.52,true,true,`
oak - 710 100 .17
walnut - 640 101 .16
pine - 510 78 .12
ash - 680 104 .16
teak - 660 98 .16
plank - 560 79 .13
maple ash 705 109 .17  .0 d3b288 .4
cherry walnut 560 85 .14 0 97553a .44
cedar pine 380 52 .1 0 ad704b .58
birch ash 650 114 .16 0 d9bf98 .55
beech oak 710 112 .17 0 bf9069 .52
mahogany walnut 590 83 .15 0 743d2a .32
ebony teak 1120 164 .27 0 372a25 .33
bamboo pine 700 115 .16 0 c4a95f .46
plywood plank 580 46 .13 0 c49660 .66
mdf cardboard 750 30 .14 0 b38a61 .79
balsa ash 160 20 .05 0 e0c798 .72
bark bark 330 8 .08 0 655041 .94
cork cork 240 2 .04 0 b98350 .88`)
family('fibre','tension','rustle',.62,true,false,`
linen - 350 38 .07
cotton - 250 26 .05
wool - 180 12 .04
velvet - 310 19 .055
canvas - 520 55 .09
denim - 450 47 .07
leather - 860 23 .14
suede - 700 18 .12
paper - 800 40 .12
cardboard - 480 14 .09
felt wool 260 6 .045 0 626965 .96
silk cotton 180 54 .05 0 c88e85 .41
satin cotton 220 45 .05 0 c3bbaf .37
jute canvas 460 27 .075 0 a78454 .93
hemp linen 480 52 .08 0 b69e7a .87
tweed wool 375 24 .06 0 656252 .91
fleece wool 140 8 .04 0 bba499 .98
polyester denim 310 42 .06 0 275262 .58
parchment paper 910 26 .14 0 e2c8a4 .72`)
family('polymer','tension','tap',.45,true,false,`
plastic - 1050 42 .18
vinyl - 1380 43 .17
rubber - 1100 20 .16
silicone rubber 1120 8 .2 0 877a73 .61
neoprene rubber 1150 17 .19 0 32363a .78
foam suede 38 .25 .032 0 cfbb87 .97
polystyrene plastic 1050 45 .13 0 dadcdb .48
acrylic glass 1180 70 .19 0 ebeff6 .095
polycarbonate glass 1200 65 .2 0 d6e7e8 .13
abs plastic 1050 43 .18 0 887971 .42
pla plastic 1240 57 .13 0 d7ccaa .39
petg plastic 1270 50 .21 0 678d9d .26
nylon plastic 1140 78 .25 0 e2d9c5 .52
hdpe plastic 950 29 .48 0 c9cdc6 .52
polypropylene plastic 905 32 .22 0 b5c3bc .57
ptfe plastic 2200 24 .25 0 dededa .51
mattplastic vinyl 1030 40 .18 0 646769 .77
glossyplastic plastic 1060 42 .18 0 9c4331 .16
carbonfibre carbon 1580 800 8 1e4 38393b .24
fibreglass canvas 1850 320 .35 0 a5ada0 .47
epoxy plastic 1160 55 .2 0 cdb487 .23
wax plastic 910 2 .25 0 e6c589 .51
beeswax plastic 960 2 .24 0 d9a142 .58
soap plastic 1050 1 .3 0 a5c6ae .42
resin plastic 1200 42 .2 0 b27237 .25`)
family('land','tension','crunch',.74,false,false,`
sand - 1600 0 .27
soil - 1500 .01 .6 .01
grass - 330 1 .09 .01
gravel granite 1650 0 .7 0 978f81 .88
snow - 180 .01 .1
water glass 998 0 .6 .05 89b4bd .06
mud soil 1780 0 1 .1 614639 .41
moss moss 220 .03 .11 0 698249 .96
leaves grass 250 3 .12 .01 618249 .57
straw linen 110 2 .06 0 c8a464 .93
peat soil 380 .01 .09 0 49342a .93`)
family('finish','tension','tick',.46,true,true,`
paint plaster 1320 12 .2 0 d9d3c6 .65
mattepaint plaster 1400 9 .24 0 978461 .86
eggshell plaster 1300 11 .2 0 e1dbcc .49
enamel plastic 1200 25 .2 0 21545a .21
lacquer plastic 1110 18 .19 0 90281e .15
metallicpaint steel 1420 17 .27 0 42607c .3 .63
pearlescent plastic 1300 16 .21 0 c0b5ad .26
limewash plaster 1600 1 .53 0 e4e2d5 .92
signal plastic 1180 60 .19 0 ff4b20 .26
warmlight frosted 2500 43 1 0 ffca86 .43
coollight frosted 2500 43 1 0 c2e5ff .43
amberlight plastic 1190 55 .19 0 ff8b1e .32
phosphor plaster 2450 12 .45 0 81e1a8 .57
retroreflective vinyl 1420 21 .2 0 f1e28b .34`)

function set(ids,changes){
  for(const id of ids.split(' ')) Object.assign(library.get(id),changes)
}
set('rust',{metal:.04})
set('castiron',{breaks:true,sound:'clang'})
set('lead tin pewter',{sound:'thud'})
set('magnesium',{burns:true})
set('steel brushedsteel aluminum brass titanium stainless zinc nickel',{brush:.55})
set('brushedsteel',{brush:.92})
set('hammeredbronze',{bumps:2.4})
set('diamond',{ior:2.41})
set('emerald ruby sapphire',{clear:.81,ior:1.76})
set('crystal',{ior:1.65,clear:.94})
set('glass windowglass borosilicate temperedglass acrylic polycarbonate',{clear:.96,bumps:.06})
set('smoked blueglass greenglass',{clear:.78,bumps:.12})
set('frosted',{clear:.78,rough:.62,color:'#e7edef',bumps:.39})
set('bottleglass',{clear:.93,bumps:.095,ior:1.52})
set('smoked',{clear:.84,color:'#76665d',rough:.11})
set('water',{clear:.89,ior:1.333,sound:'splash',slippery:true,friction:.04})
set('ice',{clear:.55,ior:1.31,slippery:true,friction:.06})
set('glossyplastic enamel lacquer metallicpaint carbonfibre epoxy jade tile porcelain ceramic',{coat:.64})
set('opal pearlescent',{iris:.86})
set('jade quartz porcelain soap wax beeswax alabaster opal amethyst',{scatter:.55})
set('jade',{scale:.34,rough:.18,color:'#3c7154',scatter:.52,bumps:.31})
set('oak',{scale:1.52,color:'#af8050'})
set('velvet',{scale:.096,bumps:.63,sheen:.92})
set('leather',{scale:.125,bumps:.98,rough:.42,coat:.2,wear:.17})
set('marble',{scale:.32,rough:.24,bumps:.24,coat:.32})
set('wax beeswax',{rough:.39,bumps:.24,scatter:.86})
set('porcelain',{scale:.12,bumps:.22})
// Oxide, tool marks and the polish of a worked face are independent of density.
set('steel',{color:'#a6b2be',rough:.25,brush:.51,wear:.14,bumps:.46})
set('aluminum',{color:'#cfd1d0',rough:.46,brush:.35,wear:.12,bumps:.33})
set('brass',{color:'#c6a263',rough:.32,brush:.56,scale:.37,bumps:.55,wear:.14})
set('bronze',{color:'#9a683c',rough:.36,metal:.89,bumps:.72,wear:.27})
set('copper',{color:'#ee906e',rough:.215,brush:.21,metal:.98,wear:.12,bumps:.39})
set('gold',{color:'#ffd15a',rough:.18,metal:1,bumps:.25,wear:.045})
set('chrome',{color:'#d7dce1',rough:.092,metal:1,bumps:.14,wear:.05})
set('castiron',{color:'#41403f',rough:.68,metal:.67,bumps:1.26,scale:.18,wear:.25})
set('glass',{color:'#f1f7f8',rough:.045})
set('terracotta clay',{scale:.31,bumps:.91})
set('granite asphalt',{scale:.35})
set('granite',{color:'#504c49',rough:.21,coat:.52})
set('carbonfibre',{scale:.095})
set('silk satin',{sheen:.86})
set('wool cotton linen tweed felt fleece denim suede',{sheen:.45})
set('signal',{glow:.75})
set('warmlight coollight amberlight',{glow:2.8,clear:0,burns:false})
set('phosphor',{glow:1.1})
set('limewash ptfe soap',{burns:false})
set('polystyrene acrylic pla carbonfibre fibreglass resin wax beeswax soap',{breaks:true})
set('rubber silicone neoprene',{friction:.88,sound:'thump'})
set('ptfe soap',{slippery:true,friction:.12})
set('grass leaves straw peat asphalt',{burns:true})
set('moss leaves grass straw',{sound:'rustle'})
set('snow foam',{sound:'puff'})
export const catalogueIds=Object.freeze([...library.keys()])
export const categories=Object.freeze([...groups])
const aliases={
  wood:'oak',log:'oak',timber:'oak',planks:'plank',floor:'plank',rock:'stone',bricks:'brick',
  whitebrickwall:'whitebrick',tiles:'tile',cement:'concrete',metal:'steel',aluminium:'aluminum',
  stainlesssteel:'stainless',fabric:'linen',cloth:'cotton',rug:'wool',dirt:'soil',leaf:'leaves',
  thinglass:'borosilicate',drinkingglass:'borosilicate',lens:'crystal',glassblock:'glass',
  bottle:'bottleglass',clearglass:'borosilicate',frostedglass:'frosted',smokedglass:'smoked',tintedglass:'smoked',wall:'plaster',
  default:'plaster',clearplastic:'acrylic',matteplastic:'mattplastic',carbonfiber:'carbonfibre',
  oakplank:'oak',walnutplank:'walnut',charredwood:'ash',cobblestone:'stone',parquet:'plank',
  slatetile:'slate',clayplaster:'clay',sageplaster:'plaster',darkconcrete:'concrete',whiteconcrete:'concrete',
  redbrick:'brick',buffbrick:'brick',darkbrick:'brick',claytile:'terracotta',porcelaintile:'porcelain',
  shingle:'slate',light:'warmlight',glowing:'phosphor',glow:'phosphor',led:'signal',mattpaint:'mattepaint'
}
for(const v of library.values())Object.freeze(v)
let current={}
export function useMaterials(s){current=s?.materials||{}}
export function lookup(name,s){
  const id=key(name),custom=s?s.materials:current
  const stock=library.get(Object.hasOwn(aliases,id)?aliases[id]:id)
  if(stock)return stock
  if(custom&&Object.hasOwn(custom,id)&&custom[id]?.id===id&&layers.has(custom[id].texture))return custom[id]
}
// Batches must not enter Three's transmission queue for a single thin sheet.
const films=new Map([['windowglass',0],['borosilicate',1],['bottleglass',2],['smoked',3],
  ['water',4],['blueglass',5],['greenglass',5],['temperedglass',0],['acrylic',1],['polycarbonate',1]])
export function filmStyle(d){return films.get(d?.base)}
export function opticalBatch(d){return d?.clear>0?films.has(d.base)?'thin':true:false}
export function layer(name){
  const id=key(name)
  return layers.get(lookup(name)?.texture??id)??layers.get('plaster')
}
export function cleanName(name){
  if(typeof name!=='string'||!/^[\p{L}\d][\p{L}\d _-]{0,31}$/u.test(name.trim()))throw Error('Use 1 to 32 letters, digits, spaces, dashes or underscores.')
  const id=key(name)
  if(Object.hasOwn(Object.prototype,id)||lookup(id,{})||layers.has(id))throw Error('The Egg already has a material called '+id+'. Save yours under another name of your own, the rest of the line can stay.')
  return id
}
const pigment=v=>{
  if(typeof v!=='string'||!/^#?[\da-f]{6}$/i.test(v))throw Error('Use a six-digit colour such as #b57946.')
  return '#'+v.replace('#','').toLowerCase()
}
const numeric=(v,min,max,k)=>{
  if(!Number.isFinite(v)||v<min||v>max)throw Error(k+' must be between '+min+' and '+max+'.')
  return v
}
export function substance(input,s){
  if(typeof input==='string')return structuredClone(lookup(input,s)??library.get('plaster'))
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Choose a material or a recipe.')
  const source=lookup(input.base??input.id??'plaster',s)
  if(!source)throw Error('Unknown base material. The recipe {"action":"list"} names them all.')
  const d=structuredClone(source)
  if(input.name!=null){
    d.name=String(input.name).trim()
    d.id=key(d.name)===source.id?source.id:cleanName(d.name)
  }
  if(input.color!=null||input.colour!=null)d.color=pigment(input.color??input.colour)
  for(const k of ['metal','rough','clear','glow','grain','scale','bumps','coat','sheen','scatter','iris','brush','wear']){
    if(input[k]!=null)d[k]=numeric(input[k],k==='scale'?.025:k==='grain'?-360:0,({glow:8,grain:360,scale:12,bumps:3})[k]??1,k)
  }
  if(input.layers!=null){
    if(!Array.isArray(input.layers)||input.layers.length>3)throw Error('Use up to three pigment layers.')
    d.layers=input.layers.map(l=>({color:pigment(l.color),amount:numeric(l.amount??.5,0,1,'amount')}))
  }
  if(input.pattern!=null&&!(input.pattern==='drawing'&&input.drawing)){
    const p=input.pattern
    if(typeof p!=='string'||!(/^(plain|stripes|checks|dots|rings|twill|(?:sin|cos)\(-?\d{1,2}\*x[+-]\d{1,2}\*y\))$/.test(p)))throw Error('Use stripes, dots, checks, rings, twill, plain or sin(3*x+2*y).')
    d.pattern=p
    delete d.drawing
  }
  if(input.drawing!=null){
    const rows=input.drawing
    if(!Array.isArray(rows)||!rows.length||rows.length>32||rows.some(r=>typeof r!=='string'||!/^[01.#]{1,32}$/.test(r)||r.length!==rows[0].length))throw Error('Draw a rectangle up to 32 by 32 with dots and #.')
    d.drawing=[...rows];d.pattern='drawing'
  }
  if(input.ink!=null)d.ink=pigment(input.ink)
  return d
}
