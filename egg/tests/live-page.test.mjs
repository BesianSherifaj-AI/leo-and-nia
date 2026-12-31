// The stream page starts a browser scene on import. These tests run its own lines without one.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bodyPlan} from '../web/scene.js'

const live=readFileSync(new URL('../web/live.js',import.meta.url),'utf8')
const line=start=>live.split('\n').find(l=>l.startsWith(start))

test('the stream asks for the Studio bodies with its own viewer key',()=>{
  const people=()=>{}
  const options=new Function('$','createSceneAsync','people',`
    const ui='full',cam='auto',q=new URLSearchParams(),fps=30,viewer='viewer-key',edgeSpeech=()=>{}
    const tier='medium',tiers={medium:[1,2]}
    ${line('const building=createSceneAsync(')}
    return building
  `)(()=>null,(canvas,pick,practice,probe,options)=>options,people)
  assert.deepEqual(bodyPlan(options),{factory:people,headers:{'X-Room-Key':'viewer-key'},quality:'high'})
})
