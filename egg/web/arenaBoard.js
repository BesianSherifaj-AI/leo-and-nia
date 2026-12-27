// Pure rules for two human/resident seats. Squares run from a1 (0) to h8 (63).
const files = 'abcdefgh'
const file = i => i % 8
const rank = i => Math.floor(i / 8)
const square = (x,y) => x >= 0 && x < 8 && y >= 0 && y < 8 ? 8*y+x : -1
const name = i => files[file(i)] + (rank(i)+1)
const side = p => !p || p === '.' ? -1 : p === p.toUpperCase() ? 0 : 1
const piece = (kind,seat) => seat ? kind.toLowerCase() : kind
const forward = seat => seat ? -1 : 1
const diagonals = [[1,1],[-1,1],[-1,-1],[1,-1]]
const straight = [[1,0],[0,1],[-1,0],[0,-1]]
const rays = [...diagonals,...straight]
const knights = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]

export function newBoard(game) {
  if (game === 'checkers') game = 'draughts'
  if (game !== 'chess' && game !== 'draughts') throw new RangeError('Unknown board game')
  const cells = Array(64).fill('.')
  if (game === 'chess') {
    cells.splice(0,16,...'RNBQKBNRPPPPPPPP')
    cells.splice(48,16,...'pppppppprnbqkbnr')
  } else {
    for (let i=0; i<64; i++) {
      if ((file(i)+rank(i))%2 === 0) cells[i] = i < 24 ? 'M' : i >= 40 ? 'm' : '.'
    }
  }
  const b = {game,cells,turn:0,castling:game === 'chess' ? 'KQkq' : '',ep:null,
    forced:null,quiet:0,winner:null,draw:false,history:[]}
  b.history.push(position(b))
  return b
}

export function boardGrid(b) {
  return Array.from({length:8},(_,row) => b.cells.slice(56-8*row,64-8*row).join(''))
}

// Attack squares include pinned pieces and pawn diagonals, never castling.
function attacked(cells,i,enemy) {
  const x = file(i), y = rank(i)
  for (const [dx,dy] of knights) {
    if (cells[square(x+dx,y+dy)] === piece('N',enemy)) return true
  }
  for (const [dx,dy] of rays) {
    const diagonal = dx && dy
    for (let n=1; n<8; n++) {
      const p = cells[square(x+dx*n,y+dy*n)]
      if (p === '.') continue
      if (side(p) !== enemy) break
      const kind = p.toUpperCase()
      if (kind === 'Q' || kind === (diagonal ? 'B' : 'R')) return true
      if (n === 1 && (kind === 'K' || (kind === 'P' && diagonal && dy === -forward(enemy)))) return true
      break
    }
  }
  return false
}

function inCheck(cells,seat) {
  return attacked(cells,cells.indexOf(piece('K',seat)),1-seat)
}

function* chessCandidates({cells,turn,castling,ep},from) {
  const kind = cells[from].toUpperCase(), x = file(from), y = rank(from)
  if (kind === 'P') {
    const d = forward(turn)
    for (const dx of [0,-1,1]) {
      const to = square(x+dx,y+d)
      if (to < 0) continue
      if (!dx) {
        if (cells[to] !== '.') continue
        if (y === (turn ? 6 : 1) && cells[to+8*d] === '.') yield {from,to:to+8*d}
      } else if (to === ep) {
        yield {from,to,jump:to-8*d}
        continue
      } else if (side(cells[to]) !== 1-turn) continue
      if (y+d === 0 || y+d === 7) {
        for (const promote of 'qrbn') yield {from,to,promote}
      } else yield {from,to}
    }
    return
  }
  const dirs = kind === 'B' ? diagonals : kind === 'R' ? straight : kind === 'N' ? knights : rays
  const limit = kind === 'N' || kind === 'K' ? 1 : 7
  for (const [dx,dy] of dirs) {
    for (let n=1; n<=limit; n++) {
      const to = square(x+dx*n,y+dy*n)
      if (to < 0 || side(cells[to]) === turn) break
      yield {from,to}
      if (cells[to] !== '.') break
    }
  }
  if (kind !== 'K' || from !== (turn ? 60 : 4) || inCheck(cells,turn)) return
  for (const d of [-1,1]) {
    const rook = from+(d === 1 ? 3 : -4)
    if (!castling.includes(piece(d === 1 ? 'K' : 'Q',turn)) || cells[rook] !== piece('R',turn)) continue
    if (cells[from+d] !== '.' || cells[from+2*d] !== '.' || (d === -1 && cells[from-3] !== '.')) continue
    if (!attacked(cells,from+d,1-turn)) yield {from,to:from+2*d,rook}
  }
}

function moved(cells,{from,to,jump,rook,promote}) {
  const next = cells.slice()
  next[to] = promote ? piece(promote.toUpperCase(),side(cells[from])) : cells[from]
  next[from] = '.'
  if (jump != null) next[jump] = '.'
  if (rook != null) {
    next[(from+to)/2] = cells[rook]
    next[rook] = '.'
  }
  return next
}

function* chessMoves(b) {
  for (let i=0; i<64; i++) {
    if (side(b.cells[i]) !== b.turn) continue
    for (const move of chessCandidates(b,i)) {
      if (!inCheck(moved(b.cells,move),b.turn)) yield move
    }
  }
}

// English draughts. A man captures forwards and stops on crowning.
function* draughtsMoves({cells,turn,forced},capturesOnly=false) {
  const steps = []
  let capture = false
  for (let from=0; from<64; from++) {
    if (side(cells[from]) !== turn || (forced && name(from) !== forced)) continue
    const man = cells[from].toUpperCase() === 'M'
    for (const [dx,dy] of diagonals) {
      if (man && dy !== forward(turn)) continue
      const near = square(file(from)+dx,rank(from)+dy)
      if (cells[near] === '.' && !forced && !capturesOnly) steps.push({from,to:near})
      if (side(cells[near]) !== 1-turn) continue
      const to = square(file(from)+2*dx,rank(from)+2*dy)
      if (cells[to] === '.') {
        capture = true
        yield {from,to,jump:near}
      }
    }
  }
  if (!capture) yield* steps
}

const moves = b => b.game === 'chess' ? chessMoves(b) : draughtsMoves(b)
const notation = m => name(m.from)+name(m.to)+(m.promote || '')
const finished = b => b.winner != null || b.draw
export function legalBoardMoves(b) {
  return finished(b) ? [] : Array.from(moves(b),notation)
}

function position(b) {
  // An en passant target distinguishes positions only if a legal capture exists.
  let ep = '-'
  if (b.ep != null) {
    for (const m of chessMoves(b)) if (m.jump != null) { ep = name(b.ep); break }
  }
  return b.cells.join('') + b.turn + b.castling + ep
}

function insufficient(cells) {
  const minors = []
  for (let i=0; i<64; i++) {
    const p = cells[i].toUpperCase()
    if (p === '.' || p === 'K') continue
    if (p !== 'B' && p !== 'N') return false
    minors.push(p === 'B' ? (file(i)+rank(i))%2 : -1)
  }
  return minors.length < 2 || minors.every(c => c >= 0 && c === minors[0])
}

function updateChess(b,move,pawn) {
  const {from,to} = move
  for (const [home,rights] of [[0,'Q'],[4,'KQ'],[7,'K'],[56,'q'],[60,'kq'],[63,'k']]) {
    if (from === home || to === home) {
      for (const right of rights) b.castling = b.castling.replace(right,'')
    }
  }
  b.ep = pawn && Math.abs(from-to) === 16 ? (from+to)/2 : null
}

const fail = text => ({ok:false,text})
export function playBoard(b,seat,input) {
  if (finished(b)) return fail('This game has ended.')
  if (seat !== b.turn) return fail('It is not your turn.')
  const chess = b.game === 'chess'
  const s = typeof input === 'string' ? input.trim().toLowerCase() : ''
  const match = /^([a-h][1-8])[-x ]?([a-h][1-8])([qrbn]?)$/.exec(s)
  if (!match) return fail(chess ? 'Use e2e4, or e7e8q for promotion.' : 'Use a3b4 or a3c5, one jump at a time.')
  const code = match.slice(1).join('')
  const legal = Array.from(moves(b))
  const m = legal.find(move => notation(move) === code)
  if (!m) {
    if (b.forced) return fail('Continue jumping from ' + b.forced + '.')
    if (!chess && legal[0]?.jump != null) return fail('A capture is required.')
    if (chess && legal.some(move => move.promote && notation(move).slice(0,4) === code))
      return fail('Choose a promotion by adding q, r, b or n.')
    return fail('Illegal move. ' + (chess && inCheck(b.cells,seat) ? 'Your king is in check.' : 'Try another square.'))
  }
  const pawn = b.cells[m.from].toUpperCase() === (chess ? 'P' : 'M')
  const capture = m.jump != null || b.cells[m.to] !== '.'
  b.cells = moved(b.cells,m)
  b.quiet = pawn || capture ? 0 : b.quiet+1
  if (!b.quiet) b.history = []
  let text = code + '.'
  if (chess) updateChess(b,m,pawn)
  else {
    b.forced = null
    if (pawn && (rank(m.to) === 0 || rank(m.to) === 7)) {
      b.cells[m.to] = piece('K',seat)
      text += ' Crowned.'
    } else if (capture) {
      b.forced = name(m.to)
      if (!draughtsMoves(b,true).next().done)
        return {ok:true,text:text+' Continue jumping from '+b.forced+'.'}
      b.forced = null
    }
  }
  b.turn = 1-seat
  const check = chess && inCheck(b.cells,b.turn)
  const blocked = moves(b).next().done
  if (blocked && (!chess || check)) {
    b.winner = seat
    return {ok:true,text:text+(chess ? ' Checkmate.' : ' Opponent has no legal moves.'),winner:seat}
  }
  // Local rules automatically apply claimable draws at the end of a full turn.
  const key = position(b)
  b.history.push(key)
  const reason = blocked ? 'stalemate' : chess && insufficient(b.cells) ? 'insufficient material'
    : b.quiet >= (chess ? 100 : 80) ? (chess ? '50-move rule' : '40-move rule')
    : b.history.filter(k => k === key).length >= 3 ? 'threefold repetition' : ''
  if (reason) {
    b.draw = true
    return {ok:true,text:text+' Draw by '+reason+'.',draw:true}
  }
  return {ok:true,text:text+(check ? ' Check.' : '')}
}
