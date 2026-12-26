import test from 'node:test'
import assert from 'node:assert/strict'
import {parseABC,abcText,measure,summary,reviseABC,key,phrase} from '../web/notes.js'
import {phrase as old} from '../web/own.js'

test('legacy note input and Unicode accidentals keep the old API',()=>{
  assert.equal(key('A♭3'),56)
  assert.equal(old,phrase)
  assert.deepEqual(phrase({bpm:60,notes:['C4 1','rest 1','C#4+E4 1']}),[[0,60,.94,.74],[2,61,.94,.74],[2,64,.94,.74]])
})
test('ABC signatures, notes, tuplets, octave marks, rests and accidental reset',()=>{
  const s=parseABC('X:1\nK:G\nQ:1/4=120\n(3F=FF _B,2 z2 f/ f/ z | F8 |')
  assert.deepEqual(s.notes.map(n=>n[1]),[66,65,65,58,78,78,66])
  assert.equal(s.length,4)
  assert.equal(s.notes[3][0],.5)
  assert.equal(parseABC('M:6/8\nQ:3/8=80\nK:Dm\nB6').notes[0][1],70)
  assert.equal(parseABC('K:Ddor\nC8').notes[0][1],60)
  assert.equal(parseABC('M:3/4\nL:1/4\nC>Cz').notes[0][2],.9375)
})
test('pedal defers release, ties do not retrigger, repeats share a clock with lyrics',()=>{
  const s=parseABC('K:C\nV:LH\n|: !p!!ped!"C"[CEG]4- [CEG]2 z !ped-up!z :|\nw: A-ble\nV:2 instrument=bass\nC,8 | C,8 |')
  assert.equal(s.notes.length,8)
  assert.equal(s.notes[1][2],1.875)
  assert.equal(s.notes[1][6].pedal,.3125)
  assert.equal(s.notes[1][6].hand,'left')
  assert.equal(s.notes[1][3],.43)
  assert.deepEqual(s.lyrics.map(l=>l.words[0]),['A','ble','A','ble'])
  assert.deepEqual(measure(s).repeated,['2=1'])
  assert.match(summary(s),/heard triads C/)
  assert.deepEqual(parseABC(abcText(s)).notes,s.notes)
})
test('first and second endings, inline voices, pickup and closing bar',()=>{
  const s=parseABC('[V:a]|: z8 |1 C8 :|2 D8 |]\n[V:b] Z|Z|Z|Z|')
  assert.equal(s.bars.length,4)
  assert.deepEqual(s.notes.map(n=>n[0]),[2.5,7.5])
  assert.equal(parseABC('C2 | z8 | z6 |').length,5)
})
test('edit written bars across a repeat, add a voice and preserve unedited words',()=>{
  const original=parseABC('K:G\n|: z8 | F8 :|\nw: Sun')
  const change=reviseABC(original,{bar:1,abc:'!f!C8'})
  const duo=reviseABC(change,{action:'voice',voice:'lo',abc:'C,8|Z|Z|Z|',instrument:'bass'})
  assert.equal(original.notes.length,2)
  assert.equal(duo.notes.length,5)
  assert.equal(duo.lyrics[1].words[0],'Sun')
  assert.equal(duo.notes[0][4],'bass')
  assert.throws(()=>reviseABC(duo,{bar:0,abc:'Z'}),/fit/)
})
test('clear diagnostics, no silent truncation or automatic composition',()=>{
  assert.throws(()=>parseABC('Z|Z|z10'),/bar 3 has 5 beats of 4/)
  assert.throws(()=>parseABC('A- B7'),/tie/)
  assert.throws(()=>parseABC('z8 |'.repeat(17)),/at most 16/)
  for(const s of ['!', 'C/0', 'H', '[]8','K:bogus\nC8','(3C','C8 |:', 'V:hi instrument=text\nC8'])assert.throws(()=>parseABC(s))
  assert.deepEqual(parseABC('Z').notes,[])
  assert.equal(parseABC('|: Z :|'.repeat(16)).bars.length,32)
})

