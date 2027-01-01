import {lookup} from '../material-data.js'

const handbookHeat=new Map([
  ['copper',[385,'NIST Chemistry WebBook SRD 69, solid copper near 298 K']],
  ['steel',[440,'EN 1993-1-2:2005 §3.4.1.2, carbon steel at 20 °C']],
  ['water',[4180,'IAPWS R6-95(2018), liquid water at 20 °C and 0.1 MPa']],
  ['oak',[1240,'USDA Wood Handbook FPL-GTR-282 ch. 4, oven-dry wood at 20 °C']],
  ['ice',[2100,'IAPWS R10-06(2009), ice Ih near 0 °C and 0.1 MPa']]
])
// Estimates in J/(kg K) for stock grades and bulk mixtures near room temperature.
const heatByGroup={metal:460,glass:800,mineral:850,wood:1500,fibre:1400,polymer:1500,land:1200,finish:1200}
const heatEstimate=new Map(Object.entries({
  aluminum:900,brass:380,bronze:380,hammeredbronze:380,gold:130,silver:235,titanium:525,
  lead:130,chrome:450,nickel:445,zinc:390,tin:230,platinum:135,tungsten:135,magnesium:1020,pewter:230,
  diamond:510,gypsum:1090,concrete:880,cork:1800,rubber:1900,hdpe:2300,
  vinyl:900,ptfe:1000,carbonfibre:850,fibreglass:1000,warmlight:800,coollight:800,snow:2100,mud:2100
}))
// Effective low-field gameplay estimates. The ferromagnetic entries depend on grade and field.
const magneticEstimate=new Map(Object.entries({iron:200,steel:100,castiron:60,nickel:100}))
const catalogueSource={class:'estimate',note:'Inherited from material-data.js, including its zero conductivity entries'}
const permeabilitySource={class:'estimate',note:'Effective low-field relative permeability for the stock grade'}
const stock=id=>{
  const d=typeof id==='string'&&lookup(id,{})
  if(!d)throw RangeError('Unknown stock material')
  return d
}

export function materialSI(id){
  const d=stock(id), reference=handbookHeat.get(d.id)
  return {density:d.density,thermalWmK:d.heat,electricSm:d.conductivity,
    specificHeatJkgK:reference?.[0]??heatEstimate.get(d.id)??heatByGroup[d.group],
    muR:magneticEstimate.get(d.id)??1,
    sources:{density:{...catalogueSource},thermalWmK:{...catalogueSource},electricSm:{...catalogueSource},
      specificHeatJkgK:reference?{class:'handbook',note:reference[1]}:
        {class:'estimate',note:heatEstimate.has(d.id)?'Stock material estimate':'Stock group estimate'},
      muR:{...permeabilitySource}}}
}

// Friction estimates: geometric mean for an unlisted dry pair, with explicit dry estimates
// for selected contacts. Wet static is 75% of dry static; kinetic is 80% of static.
const dryStaticEstimate=new Map([['concrete|rubber',.85],['ice|steel',.05]])
export function pairFriction(a,b,wet=false){
  if(typeof wet!=='boolean')throw TypeError('Expected a boolean wet flag')
  const left=stock(a),right=stock(b)
  const key=left.id<right.id?left.id+'|'+right.id:right.id+'|'+left.id
  const dry=dryStaticEstimate.get(key)??Math.sqrt(left.friction*right.friction)
  const staticFriction=dry*(wet ? .75 : 1)
  return {static:staticFriction,kinetic:staticFriction*.8}
}
