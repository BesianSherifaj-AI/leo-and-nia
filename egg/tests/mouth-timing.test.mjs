import test from 'node:test'
import assert from 'node:assert/strict'
import {mouthAt} from '../web/voiceplay.js'

test('rounding survives to vowel centre before a different lip gesture',()=>{
  for(const [id,key] of [[7,'viseme_ou'],[8,'viseme_oh']]){
    const full=mouthAt({seconds:.3,shapes:[[0,id]]},.1).shapes[key]
    for(const span of [.045,.055,.07,.085,.10,.12])for(const next of [0,1,14,17,21]){
      const line={seconds:.4,shapes:[[0,0],[.10,id],[.10+span,next],[.32,0]]}
      const centre=mouthAt(line,.10+span/2).shapes[key]
      assert.ok(centre>=full-1e-6,'rounded vowel faded before its midpoint')
    }
  }
})

test('short vowels and their neighbours remain visible on a 30 Hz display',()=>{
  for(const [id,key] of [[1,'aa'],[4,'E'],[6,'ih'],[7,'ou'],[8,'oh']]){
    const target=mouthAt({seconds:.3,shapes:[[0,id]]},.1).shapes['viseme_'+key]/2
    for(const span of [.025,.027,.03,.033,.034])for(const r of [.035,.04]){
      const end=.10+span
      const line={seconds:.3,shapes:[[0,0],[.07,19],[.10,id],[end,13],[end+r,17],[end+r+.04,0]]}
      for(let phase=0;phase<100;phase++){
        const seen=new Set()
        for(let frame=phase/100;frame/30<line.seconds;frame++){
          const s=mouthAt(line,frame/30)?.shapes||{}
          if(s.viseme_DD>=.245)seen.add('d')
          if(s['viseme_'+key]>=target)seen.add('vowel')
          if(s.viseme_RR>=.22)seen.add('r')
          if(s.viseme_TH>=.485)seen.add('th')
        }
        assert.deepEqual([...seen],['d','vowel','r','th'],'missing gesture at '+span+' R '+r+' and phase '+phase)
      }
    }
  }
})

test('quiet lead-in, full initial closure before sound, and short vowel before a seal',()=>{
  const samples=new Float32Array(22050)
  samples.fill(.12,Math.round(.185*22050))
  const audio={getChannelData:()=>samples,sampleRate:22050,duration:1}
  const line={seconds:1,shapes:[[0,0],[.10,21],[.24,6],[.27,21],[.33,0]]}
  assert.equal(mouthAt(line,.05,audio),null)
  assert.deepEqual(mouthAt(line,.185,audio).shapes,{viseme_PP:1})
  for(const at of [.1,.27])for(const hz of [30,60,120])for(let phase=0;phase<10;phase++){
    const t=(Math.ceil(at*hz-phase/10)+phase/10)/hz
    assert.deepEqual(mouthAt(line,t,audio).shapes,{viseme_PP:1})
  }
  assert.equal(mouthAt(line,.45,audio),null)
})

test('a brief dental gesture between R and a vowel before closure survives at 30 Hz',()=>{
  const line={seconds:.34,shapes:[[0,0],[.06,18],[.12,1],[.15,13],[.185,17],[.215,1],[.255,21],[.32,0]]}
  for(let phase=0;phase<100;phase++){
    let seen=[]
    for(let f=phase/100;f/30<line.seconds;f++){
      const s=mouthAt(line,f/30)?.shapes||{}
      for(const [name,w] of [['aa',.19],['RR',.22],['TH',.485],['PP',.98]])
        if(s['viseme_'+name]>=w&&seen.at(-1)!==name)seen.push(name)
    }
    assert.deepEqual(seen,['aa','RR','TH','aa','PP'],'missing gesture at phase '+phase)
  }
})
