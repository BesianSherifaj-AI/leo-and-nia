// Only laboratory marks, never imported by the world or prompts.
import {compile} from '../../web/strokes.js'
import {record} from '../../web/board.js'
export default function setup(s,{query}){
  const marks=[
    {d:'M17 42 Q34 11 67 24 T122 20 Q137 21 135 36 L130 48 Q110 60 86 45 T17 42 Z',color:'none',fill:'#73999a',tool:'watercolour'},
    {d:'M25 53 Q44 24 82 43 T127 42',tool:'watercolour',width:18,color:'#164e70',pressure:[1,.33]},
    {d:'M16 63 Q48 44 89 58 T133 54',tool:'oil',width:11,color:'#3c6053',pressure:[.1,1]},
    {d:'M24 71 Q52 54 87 67 T124 66',tool:'pastel',color:'#ac4b25',width:6,pressure:[1,.2]},
    {d:'circle 105 23 9',color:'none',fill:'#cb8b49',tool:'watercolour'},
    {d:'M9 74 Q34 63 72 72 T135 72',tool:'charcoal',width:2,color:'#353a34',pressure:[.3,1]},
    {d:'text 109 81 5 Nia',width:.43,color:'#38392c'}
  ]
  s.lines=compile(marks,{by:'Nia',paper:'watercolour',place:query.get('place')||'board'}).map(({strokes:m},i)=>record({...m,id:i+1,at:i*3}))
  s.gallery=[{slot:0,id:1,title:'Material study',by:'Nia',lines:s.lines}]
}
