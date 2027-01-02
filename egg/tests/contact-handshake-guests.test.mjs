import test from 'node:test'
import assert from 'node:assert/strict'
import {figure,clasp} from './lab/contact-yard.mjs'

// Tess has an older look with no body choice. Amy and Tom chose a body independently of their hair.
const guests={Tess:{style:'bob'},Amy:{body:'woman',style:'short'},Tom:{body:'man',style:'long'}}

for(const [a,b,d,o={}] of [
  ['Leo','You',.86],['Nia','You',.86],['Leo','Tess',1],['Nia','Tess',.7],
  ['Leo','Amy',.86,{angle:.15}],['Nia','Amy',.86],['Nia','Tom',.86,{fps:30}],
  ['You','Tess',.86],['You','Tess',.58],['You','Tess',.94,{both:.42}],
  ['Tom','You',.86],['Amy','Tess',.86]
]){
  test(a+' and '+b+' shake hands at '+d+' m '+JSON.stringify(o),async t=>{
    // Fresh solvers keep the previous pair's wrist rotations out of this approach.
    const pair=[await figure(a,guests[a],true),await figure(b,guests[b],true)]
    t.after(()=>pair.forEach(g=>g.body.dispose()))
    const r=clasp(pair,d,o)
    t.diagnostic(JSON.stringify({...r,gaps:undefined}))
    assert.ok(r.joined&&r.holdFrames>=.9*(o.fps||60))
    assert.ok(Math.max(r.wayInMm,r.holdMm,r.wayOutMm)<(guests[a]||a==='You'?6:13),r.where) // 20 mm with the reversed hands
    assert.equal(r.intoBodyMm,0)
    assert.ok(r.palmTouchPercent.every(x=>x>=6),'both palms touch throughout the hold')
    for(const g of r.gaps){
      assert.ok(Object.values(g).every(digit=>digit.all>0),'all five fingertips were measured')
      assert.ok(Math.min(g.middle.far,g.ring.far,g.pinky.far)<(guests[a]||a==='You'?.005:.009),'the fingers close on the other hand')
      assert.ok(g.thumb.far<.02,'the thumb closes over it')
    }
  })
}
