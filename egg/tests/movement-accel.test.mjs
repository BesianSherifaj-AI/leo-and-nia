import {test} from 'node:test'
import assert from 'node:assert/strict'
import {accelerations} from './lab/movement-accel.mjs'

test('both fitted rigs transfer weight without spikes at 60 Hz',async t=>{
  for(const job of ['walk','run','turn','floor','lie']){
    for(const name of ['Leo','Nia']){
      const [worst]=await accelerations(job,name)
      t.diagnostic(name+' '+job+' '+worst.k+' '+worst.peak+' m/s²')
      assert.equal(worst.count,0,name+' '+job+' '+JSON.stringify(worst))
    }
  }
})
