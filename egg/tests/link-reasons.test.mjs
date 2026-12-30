// An order of the host is asked again only when the reason of the failed turn is one that the page knows.
// So every reason that means "the model was in trouble" must begin with a sentence of the released game.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {existsSync,readFileSync} from 'node:fs'
const src=readFileSync(new URL('../providers.py',import.meta.url),'utf8')
const table=src.slice(src.indexOf('FAILURES = {'),src.indexOf('def strict_json'))
const rows=[...table.matchAll(/"(\w+)": \("([^"]+)"/g)].map(m=>[m[1],m[2]])
const known=['Incomplete model decision.','Empty model decision.','Invalid model decision.','The model took too long.','Model request stopped.']
test('six reasons are found',()=>assert.equal(rows.length,6))
for(const [key,reason] of rows)test('the page knows the reason "'+key+'"',()=>assert.ok(known.some(k=>reason.startsWith(k)),reason))
test('the recorder names every reason',()=>{
  const recorder=readFileSync(new URL('../web/recorder.js',import.meta.url),'utf8')
  for(const [,reason] of rows)assert.ok(recorder.includes("['"+reason+"',"),reason)
})
// Package "orders" brings this file. Once both are together, its own list is asked.
const book=new URL('../web/orderbook.js',import.meta.url)
if(existsSync(book))test('the waiting list of the host keeps an order after every reason',async()=>{
  const {retryKind}=await import(book)
  for(const [key,reason] of rows)assert.notEqual(retryKind(reason),'',key+': '+reason)
})
