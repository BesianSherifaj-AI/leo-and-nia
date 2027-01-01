// What GitHub's own check starts on, and what it then runs. Reads the workflow file only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'

const root=new URL('../../',import.meta.url),file=new URL('.github/workflows/cpu-regression.yml',root)
// A copy of the tree made without Git leaves the .github folder out.
const skip=existsSync(file)?false:'the workflow file is not in this copy'
const text=skip?'':readFileSync(file,'utf8').replaceAll('\r\n','\n')

test('a change outside egg/ (room/, tools/, a start script) starts the check too',{skip},()=>{
  const on=text.slice(text.indexOf('\non:'),text.indexOf('\npermissions:'))
  assert.match(on,/push:/)
  assert.match(on,/pull_request:/)
  assert.doesNotMatch(on,/paths(-ignore)?:/)
})

test('the check runs the room tests and the rules of the test tool, and names only files that exist',{skip},()=>{
  assert.match(text,/node tools\/test-all\/run\.mjs --suite js --only room\/tests\//)
  assert.match(text,/node --test [^\n]*tools\/test-all\/rules\.test\.mjs/)
  for(const [name] of text.matchAll(/\b(?:egg|tools)\/[\w./-]+\.mjs\b/g))assert.ok(existsSync(new URL(name,root)),name)
})
