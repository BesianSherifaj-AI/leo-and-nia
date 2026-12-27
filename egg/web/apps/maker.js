// A resident supplies the whole maze. The player chooses every move.
export function maze(text){
  const rows=text.trim().split('\n')
  if(rows.length>12||rows.some(r=>r.length>22||r.length!==rows[0].length||/[^.#SG]/.test(r))||text.split('S').length!==2||text.split('G').length!==2)throw Error('Write a rectangular maze up to 22 × 12 using # wall, . floor, one S start and one G goal.')
  return rows
}
export function gameSource(text){
  const rows=maze(text),y=rows.findIndex(r=>r.includes('S')),x=rows[y].indexOf('S')
  return [
    'tiles = '+JSON.stringify(rows),'x = '+x,'y = '+y,'wait = 0',
    'screen.size('+Math.max(160,rows[0].length*32)+', '+Math.max(100,rows.length*32)+')',
    'def frame(dt):','    global x, y, wait','    wait -= dt','    if wait <= 0 and tiles[y][x] != "G":',
    '        a = x + int(key("right")) - int(key("left"))','        b = y + int(key("down")) - int(key("up"))',
    '        if 0 <= a < len(tiles[0]) and 0 <= b < len(tiles) and (a == x or b == y) and tiles[b][a] != "#":',
    '            x, y = a, b','        wait = 0.12','    screen.clear("#122520")',
    '    for j in range(len(tiles)):','        for i in range(len(tiles[j])):',
    '            if tiles[j][i] == "#":','                screen.rect(i*32, j*32, 30, 30, "#497467")',
    '            if tiles[j][i] == "G":','                screen.circle(i*32+16, j*32+16, 14, "#f5c16c")',
    '    screen.circle(x*32+16, y*32+16, 10, "white")','    if tiles[y][x] == "G":','        screen.text(8, 8, "Goal!", "white", 22)'
  ].join('\n')
}
export default {id:'maker',title:'Game maker',icon:'M',draw(g,a,q,ui){
  const {text,panel,colors:c}=ui
  text('Maze studio',65,109,55,c.ink,{weight:600})
  ;['#   Wall','.    Floor','S   Start','G   Goal'].forEach((v,i)=>text(v,66,234+i*77,37,c.ink))
  text('Use arrow keys to play',65,677,30,c.muted)
  panel(64,766,348,87,c.accent,16);text('▶   Play',235,824,39,c.bg,{weight:650,align:'center'})
  const rows=q.text.trim().split('\n'),k=Math.min(122,1320/Math.max(1,...rows.map(r=>r.length)),780/rows.length)
  rows.slice(0,12).forEach((row,j)=>[...row.slice(0,22)].forEach((v,i)=>{
    const x=494+i*k,y=79+j*k
    panel(x,y,k-4,k-4,v==='#'?'#487365':c.panel,8)
    if(v==='S'||v==='G'){g.fillStyle=v==='S'?c.ink:c.warm;g.beginPath();g.arc(x+k/2-2,y+k/2-2,k*.26,0,Math.PI*2);g.fill()}
  }))
  if(!q.text)text('Write a maze with # . S G',512,263,50,c.muted)
},host:{pointer(e,q,send){if(e.type==='pointerdown'&&e.x>64&&e.x<412&&e.y>766&&e.y<853)send('program','app','play','maker')}}}
