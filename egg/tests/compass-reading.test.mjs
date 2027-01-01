import assert from 'node:assert/strict'
import test from 'node:test'
import {runDevices} from '../web/circuits.js'
import {advance,dispose,ready} from '../web/mechanics.js'
import {readCompassDeg} from '../web/world/compass-reading.js'
import {compassDeg} from '../web/world/magnet.js'

const centre={x:0,y:0,z:0},east={x:1,y:0,z:0},point={x:.1,y:0,z:0}
const permanent={
  position:centre,
  calibration:{kind:'permanent',northAxis:east,momentAm2:.2,minDistanceM:.02}
}
const coil={
  position:centre,
  calibration:{kind:'coil',northAxis:east,turns:100,areaM2:.002,minDistanceM:.02},
  signal:{amps:1}
}
const approx=(actual,expected,tolerance=1e-9)=>{
  assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<tolerance,
    'expected '+expected+' ± '+tolerance+', got '+actual)
}

test('an empty source list reads north and a far calibrated magnet tends toward north',()=>{
  assert.equal(readCompassDeg(point,[]),0)
  approx(readCompassDeg({x:100,y:0,z:0},[permanent]),0,1e-6)
})

test('the calibrated moment uses the measured south-to-north axis in world coordinates',()=>{
  const expected=compassDeg(point,[{position:centre,momentAm2:{x:.2,y:0,z:0}}])
  assert.ok(expected>30&&expected<45)
  approx(readCompassDeg(point,[permanent]),expected)
  approx(readCompassDeg(point,[{
    ...permanent,calibration:{...permanent.calibration,northAxis:{x:-8,y:0,z:0}}
  }]),360-expected)
})

test('the coil uses signed solved amps and geometry, including a solved zero',()=>{
  const expected=readCompassDeg(point,[permanent])
  approx(readCompassDeg(point,[coil]),expected)
  approx(readCompassDeg(point,[{...coil,signal:{amps:-1}}]),360-expected)
  assert.equal(readCompassDeg(centre,[{...coil,signal:{amps:0,forceN:12}}]),0)
})

test('unavailable or invalid input invalidates the complete reading',()=>{
  for(const input of [
    {...permanent,calibration:undefined,signal:{forceN:12,powered:true,amps:1}},
    {...permanent,position:{x:NaN,y:0,z:0}},
    {...permanent,calibration:{...permanent.calibration,kind:'guess'}},
    {...permanent,calibration:{...permanent.calibration,momentAm2:0}},
    {...permanent,calibration:{...permanent.calibration,momentAm2:Infinity}},
    {...permanent,calibration:{...permanent.calibration,northAxis:centre}},
    {...permanent,calibration:{...permanent.calibration,northAxis:{x:0,y:0}}},
    {...permanent,calibration:{...permanent.calibration,minDistanceM:undefined}},
    {...permanent,calibration:{...permanent.calibration,minDistanceM:-.02}},
    {...coil,calibration:{...coil.calibration,turns:.5}},
    {...coil,calibration:{...coil.calibration,areaM2:0}},
    {...coil,signal:{powered:false}},
    {...coil,signal:{forceN:12,powered:true}},
    {...coil,signal:{amps:NaN}},
    {...coil,signal:{amps:'1'}},
    {...coil,calibration:{...coil.calibration,areaM2:Number.MAX_VALUE}},
    undefined
  ])assert.equal(readCompassDeg(point,[permanent,input]),null,JSON.stringify(input))
  assert.equal(readCompassDeg(point),null)
  assert.equal(readCompassDeg(null,[permanent]),null)
})

test('the compass reports an unsettled needle at and inside an active source boundary',()=>{
  assert.equal(readCompassDeg(centre,[permanent]),null)
  assert.equal(readCompassDeg({x:.019,y:0,z:0},[permanent]),null)
  assert.equal(readCompassDeg({x:.02,y:0,z:0},[permanent]),null)
  assert.ok(Number.isFinite(readCompassDeg({x:.021,y:0,z:0},[permanent])))
})

test('all calibrated fields contribute to the reading and cancellation leaves the needle free',()=>{
  const source={...permanent,calibration:{...permanent.calibration,
    northAxis:{x:0,y:0,z:-1},momentAm2:.25}}
  assert.equal(readCompassDeg(point,[source]),0)
  assert.equal(readCompassDeg(point,[source,source]),null)
})

test('sampling a solved circuit is read-only and leaves the live steel impulse unchanged',async()=>{
  const run=async(read)=>{
    const s={things:[
      {id:'source',x:18,y:2,z:18,done:2,
        parts:[{id:'coil',kind:'magnet'},{id:'cell',kind:'battery',at:[-.085,0,0]}],
        links:[{a:'cell.plus',b:'coil.plus'},{a:'coil.minus',b:'cell.minus'}]},
      {id:'steel',x:18.1,y:2,z:18,done:1,parts:[{id:'axle',kind:'axle'}],links:[]}
    ],items:{},people:{},time:0}
    const solved=runDevices(s,.1)
    const signal=solved.signals.source.coil
    assert.equal(signal.amps,.6)
    assert.equal(signal.forceN,12)
    if(read){
      const source=Object.freeze({...coil,position:Object.freeze({x:18,y:2,z:18}),
        calibration:Object.freeze({...coil.calibration,northAxis:Object.freeze({...east})}),
        signal:Object.freeze(signal)})
      const sources=Object.freeze([source]),before=structuredClone(s)
      const sample=Object.freeze({x:18.1,y:2,z:18})
      const expected=compassDeg(sample,[{position:source.position,momentAm2:{x:.12,y:0,z:0}}])
      approx(readCompassDeg(sample,sources),expected)
      assert.equal(readCompassDeg(source.position,sources),null)
      assert.deepEqual(s,before)
    }
    await ready(s)
    try{
      advance(s,1/60,{},solved.drives)
      const steel=s.work.devices.steel
      assert.equal(steel.physics,'running',JSON.stringify(steel.physicsFaults))
      assert.ok(steel.body.axle.vx<-.1,'the steel axle must feel the existing magnet pull')
      return steel.body.axle
    }finally{dispose(s)}
  }
  assert.deepEqual(await run(true),await run(false))
})
