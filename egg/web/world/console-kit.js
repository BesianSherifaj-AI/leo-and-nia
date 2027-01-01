// Standalone bench proof. The host supplies power availability and button contacts.
// A lead has two interchangeable plugs. Connectivity is derived, never latched.
const ports={
  'supply.1':'power','supply.2':'power','console.power':'power','tv.power':'power',
  'pad.out':'usb','console.pad':'usb','console.video':'video','tv.video':'video'
}
const types={lead1:'power',lead2:'power',controller:'usb',display:'video'}
const moves={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1],light:[0,0],restart:[0,0]}
const board=['....*','.##..','..*#.','.#...','...#*']
const start=()=>({x:0,y:4,lit:[]})
export function createKit(){
  return {cables:Object.fromEntries(Object.keys(types).map(id=>[id,[null,null]])),
    supply:false,console:false,tv:false,held:{},game:start()}
}
export function plug(s,id,end,port){
  if(!Object.hasOwn(types,id)||!(end===0||end===1)||!Object.hasOwn(ports,port)
    ||ports[port]!==types[id]||s.cables[id][end]!==null
    ||Object.values(s.cables).some(pair=>pair.includes(port)))return false
  const other=s.cables[id][1-end]
  if(types[id]==='power'&&other&&other.startsWith('supply.')===port.startsWith('supply.'))return false
  s.cables[id][end]=port
  return true
}
export function unplug(s,id,end){
  if(!Object.hasOwn(types,id)||!(end===0||end===1)||s.cables[id][end]===null)return false
  s.cables[id][end]=null
  return true
}
export function setPower(s,which,on){
  if(!['supply','console','tv'].includes(which)||typeof on!=='boolean')return false
  s[which]=on
  return true
}
export function status(s){
  const linked=(a,b)=>Object.values(s.cables).some(pair=>pair.includes(a)&&pair.includes(b))
  const powered=id=>s.supply&&s[id]&&['supply.1','supply.2'].some(p=>linked(p,id+'.power'))
  const console=powered('console'),tv=powered('tv')
  return {console,tv,controller:console&&linked('pad.out','console.pad'),
    video:console&&tv&&linked('console.video','tv.video')}
}

// Each physical button fires only on transition from zero contacts to one.
// Retain contacts through disconnects, so a held button cannot retrigger on replug.
export function button(s,who,key,down){
  if(typeof who!=='string'||!who.trim()||!Object.hasOwn(moves,key)||typeof down!=='boolean')return false
  const held=s.held[key]??=[]
  if(!down){
    const i=held.indexOf(who)
    if(i!==-1)held.splice(i,1)
    return false
  }
  if(held.includes(who))return false
  held.push(who)
  if(held.length!==1||!status(s).controller)return false
  if(key==='restart'){s.game=start();return true}
  const g=s.game
  if(g.lit.length===3)return false
  const [dx,dy]=moves[key],x=g.x+dx,y=g.y+dy,tile=board[y]?.[x]
  if(!tile||tile==='#')return false
  if(key==='light'){
    const id=y*5+x
    if(tile!=='*'||g.lit.includes(id))return false
    g.lit.push(id)
  }else{g.x=x;g.y=y}
  return true
}

// Five text rows for a TV texture. @ is the player, # a wall, * a beacon, + a lit beacon.
export function frame(s){
  const {tv,video}=status(s)
  if(!video)return {mode:tv?'no-signal':'off',rows:[]}
  const {x,y,lit}=s.game
  const rows=board.map((line,j)=>Array.from(line,(c,i)=>
    i===x&&j===y?'@':lit.includes(j*5+i)?'+':c).join(''))
  return {mode:lit.length===3?'won':'play',score:lit.length,rows}
}
