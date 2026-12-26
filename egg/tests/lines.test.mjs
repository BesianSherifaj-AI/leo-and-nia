import test from 'node:test'
import assert from 'node:assert/strict'
import {piece,pieces} from '../web/lines.js'
const text='You are offering me a handshake. In my own house. What is the occasion? No, wait. I know. You are checking if I am real. I am. Obviously, and I was thinking about your question for quite a while.'
test('pieces are short, keep every letter and end where a sentence ends',()=>{
  const p=pieces(text)
  assert.equal(p.map(q=>text.slice(...q)).join(''),text)
  assert.ok(p.every(([a,b])=>b-a<=97));assert.match(text.slice(...p[0]).trim(),/[.!?]$/)
  assert.equal(pieces('x'.repeat(300)).map(([a,b])=>b-a).reduce((a,b)=>a+b),300)
})
test('the piece follows the voice, or the time without one',()=>{
  const last=pieces(text).at(-1)[0],words=[[0,0,3],[4,last,2]]
  assert.ok(text.startsWith(piece(text,.5,9,words)));assert.equal(piece(text,4,9,words),text.slice(last).trim())
  assert.equal(piece(text,8.9,9),text.slice(last).trim());assert.equal(piece('Hi.',1,2),'Hi.')
})
