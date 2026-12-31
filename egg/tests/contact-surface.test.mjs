// The shoulder touch, measured on the figures the game draws: no part of the hand or forearm may go into the
// other's skin or clothes at any moment of the motion, and the palm rests a small gap above the surface.
import test from 'node:test'
import assert from 'node:assert/strict'
const {figures,run}=await import('./lab/contact-yard.mjs')
const figs=await figures()
for(const [d,o] of [[.5,{}],[.6,{}],[.5,{angle:.15}],[.5,{fps:30}],[.5,{heights:[1.55,1.95]}],[.5,{heights:[1.95,1.55]}]]){
  test('shoulder touch at '+d+' m '+JSON.stringify(o)+' stays out of the body',()=>{
    const r=run(figs,'shoulder touch',d,o)
    assert.ok(r.joined&&r.contactFlag,'they meet')
    assert.ok(r.deepestMm<=6,'deepest '+r.deepestMm+' mm: '+r.where)
    assert.ok(r.palmToSurfaceMm>=10&&r.palmToSurfaceMm<=30,'palm '+r.palmToSurfaceMm+' mm from the surface')
  })
}
test.after(()=>setTimeout(()=>process.exit(),50))
