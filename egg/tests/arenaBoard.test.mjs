import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newBoard,boardGrid,legalBoardMoves,playBoard} from '../web/arenaBoard.js'

function setup(game,pieces,turn=0) {
  const b = newBoard(game)
  b.cells.fill('.')
  for (const [sq,p] of Object.entries(pieces)) b.cells['abcdefgh'.indexOf(sq[0])+8*(sq[1]-1)] = p
  Object.assign(b,{castling:'',history:[],turn})
  return b
}
function play(b,sequence) {
  let result
  for (const move of sequence.split(' ')) {
    result = playBoard(b,b.turn,move)
    assert.ok(result.ok,move+' '+result.text)
  }
  return result
}
function reject(b,move,seat=b.turn) {
  const before = JSON.stringify(b)
  const result = playBoard(b,seat,move)
  assert.equal(result.ok,false,move)
  assert.equal(JSON.stringify(b),before)
  return result.text
}

test('initial layout, turn enforcement, checkmate and terminal state',()=>{
  const b = newBoard('chess')
  assert.equal(boardGrid(b)[0],'rnbqkbnr')
  assert.equal(boardGrid(b)[7],'RNBQKBNR')
  assert.equal(legalBoardMoves(b).length,20)
  reject(b,'e7e5',1)
  reject(b,'e2e5')
  reject(b,'i4e4')
  const result = play(b,'f2f3 e7e5 g2g4 d8h4')
  assert.equal(result.winner,1)
  assert.match(result.text,/Checkmate/)
  assert.deepEqual(legalBoardMoves(b),[])
  reject(b,'a2a3')
})

test('castling moves the rook, respects attacked squares and lost rights',()=>{
  const b = setup('chess',{e1:'K',h1:'R',a1:'R',e8:'k',f8:'r'})
  b.castling = 'KQ'
  reject(b,'e1g1')
  play(b,'e1c1')
  assert.equal(boardGrid(b)[7],'..KR...R')
  assert.equal(b.castling,'')
  const line = newBoard('chess')
  play(line,'h2h3 a7a6 h1h2 a6a5 h2h1')
  assert.equal(line.castling,'Qkq')
})

test('en passant expires and may not expose the king',()=>{
  const b = newBoard('chess')
  play(b,'e2e4 a7a6 e4e5 d7d5')
  const later = JSON.parse(JSON.stringify(b))
  play(b,'e5d6')
  assert.equal(boardGrid(b)[2],'p..P....')
  assert.equal(boardGrid(b)[3],'........')
  play(later,'a2a3 a6a5')
  reject(later,'e5d6')
  const pin = setup('chess',{a8:'k',e8:'r',e1:'K',e5:'P',d7:'p'},1)
  play(pin,'d7d5')
  reject(pin,'e5d6')
})

test('promotion choice, check and legal replies',()=>{
  const b = setup('chess',{a1:'K',e7:'P',h8:'k',d7:'p'})
  assert.match(reject(b,'e7e8'),/promotion/)
  assert.match(play(b,'e7e8r').text,/Check/)
  assert.equal(boardGrid(b)[0],'....R..k')
  reject(b,'d7d6')
  play(b,'h8h7')
})

test('stalemate, insufficient material, repetition and quiet move limit',()=>{
  const b = setup('chess',{c6:'K',b5:'Q',a8:'k'})
  assert.match(play(b,'b5b6').text,/stalemate/)
  assert.equal(b.draw,true)
  const minor = setup('chess',{e1:'K',a8:'k',d7:'P'})
  assert.match(play(minor,'d7d8n').text,/insufficient/)
  const repeat = newBoard('chess')
  const cycle = 'g1f3 g8f6 f3g1 f6g8'
  play(repeat,cycle)
  assert.match(play(repeat,cycle).text,/threefold/)
  const quiet = setup('chess',{e1:'K',e8:'k',d1:'R'})
  quiet.quiet = 99
  assert.equal(play(quiet,'d1d2').draw,true)
})

test('draughts requires captures and locks a saved chain to the same man',()=>{
  const initial = newBoard('draughts')
  assert.equal(legalBoardMoves(initial).length,7)
  play(initial,'c3d4 b6c5')
  assert.match(reject(initial,'a3b4'),/capture/)
  const b = setup('draughts',{b6:'m',c5:'M',e3:'M',h6:'m',g5:'M'},1)
  play(b,'b6d4')
  const saved = JSON.parse(JSON.stringify(b))
  assert.equal(saved.turn,1)
  assert.equal(saved.forced,'d4')
  reject(saved,'h6f4')
  reject(saved,'g5f6',0)
  play(saved,'d4f2')
  assert.equal(saved.turn,0)
  assert.equal(saved.forced,null)
  assert.equal(boardGrid(saved)[6],'.....m..')
})

test('crowning ends the turn, kings jump backwards, blocked player loses',()=>{
  const b = setup('draughts',{b6:'M',c7:'m',e7:'m'})
  play(b,'b6d8')
  assert.equal(b.turn,1)
  assert.equal(boardGrid(b)[0],'...K....')
  const king = setup('draughts',{d4:'K',c3:'m'})
  assert.equal(play(king,'d4b2').winner,0)
  const blocked = setup('draughts',{a3:'m',b2:'M',c1:'M',g3:'M'})
  assert.equal(play(blocked,'g3h4').winner,0)
})
