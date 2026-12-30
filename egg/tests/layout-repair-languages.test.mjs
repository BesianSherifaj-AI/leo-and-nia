import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {languages} from '../web/lang.js'

const keys=['Repaired layout','Bigger buttons, and small windows without overlaps. New, off until you choose it.']

test('layout repair labels exist in every language catalog',async()=>{
  for(const {code} of languages){
    const catalog=JSON.parse(await readFile(new URL(`../web/lang/${code}.json`,import.meta.url),'utf8'))
    for(const key of keys){
      assert.equal(typeof catalog[key],'string',`${code} missing ${key}`)
      assert.ok(catalog[key].trim(),`${code} has an empty ${key}`)
      if(code!=='en')assert.notEqual(catalog[key],key,`${code} falls back to English for ${key}`)
    }
  }
})
