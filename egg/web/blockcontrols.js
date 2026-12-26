// Fixtures and their separate moving parts. Local +Y is up and -Z faces out.
const steel='#c8ceca',edge='#4a535a',bronze='#c69d5c',rubber='#202629'
const box=(p,s,c,r)=>['box',p,s,c,r]
const rod=(y,d,h,c,x=0,z=0)=>['tube',[x,y,z],[d,h,d],c]
const screw=(x,y,z)=>[rod(y,.041,.012,steel,x,z),box([x,y+.007,z],[.027,.004,.006],edge,[0,26,0])]
const bolts=(x,z,y)=>[-x,x].flatMap(a=>[-z,z].flatMap(b=>screw(a,y,b)))
const rim=(y,d,w,c)=>['ring',[0,y,0],[d,w,d],c,[90,0,0]]
export const controls={
  'lever base':()=>[[
    box([0,-.46,0],[.34,.08,.44],edge),box([0,-.41,0],[.329,.034,.429],'#7a7f83'),
    ...bolts(.128,.171,-.39),rod(-.38,.243,.035,bronze),rim(-.361,.19,.019,steel),
    ['tube',[0,-.36,0],[.129,.232,.129],rubber,[0,0,90]],
    ...[-1,1].map(s=>['tube',[s*.122,-.36,0],[.081,.024,.081],bronze,[0,0,90]])
  ],[]],
  'lever drive':on=>[[
    rod(.245,.056,.49,steel),rod(.294,.077,.263,'#8a6b4a'),
    ...[.17,.426].map(y=>rod(y,.087,.024,bronze)),
    ['ball',[0,.505,0],[.15,.176,.15],on?'#ff5a3c':'#7c3b33']
  ],[]],
  'button base':()=>[[
    box([0,-.461,0],[.5,.078,.5],edge),box([0,-.414,0],[.484,.027,.484],'#6b7075'),
    ...bolts(.19,.19,-.398),rod(-.394,.401,.037,rubber),rim(-.371,.354,.037,steel),rod(-.372,.319,.022,edge)
  ],[]],
  'button drive':on=>[[
    rod(-.34,.296,.137,'#c7b69a'),rim(-.288,.267,.03,'#c7b69a'),rod(-.27,.254,.018,'#c7b69a')
  ],on?[rim(-.259,.195,.009,'#ff5a3c')]:[]],
  'door base':()=>[[-.35,.35].flatMap(y=>[rod(y,.059,.181,bronze,-.44,-.072),rod(y,.067,.02,edge,-.44,-.072)]),[]],
  'door drive':()=>[[
    ...[-1,1].flatMap(s=>[box([s*.421,0,0],[.158,1,.14],'#94632f'),
      box([0,s*.436,0],[.684,.128,.14],'#94632f')]),
    box([0,-.077,0],[.684,.09,.14],'#94632f'),
    ...[[.17,.404],[-.247,.25]].flatMap(([y,h])=>[
      box([0,y,0],[.683,h,.074],'#a9763d'),
      ...[-1,1].flatMap(s=>[box([s*.322,y,0],[.035,h,.103],'#94632f'),
        box([0,y+s*(h/2-.018),0],[.61,.036,.103],'#94632f')])]),
    ...[-1,1].flatMap(s=>[
      box([.399,0,.077*s],[.08,.168,.022],'#643e21'),
      ['tube',[.399,.025,.099*s],[.061,.05,.061],'#d9a93a',[90,0,0]],
      box([.34,.025,.125*s],[.152,.035,.033],'#d9a93a')
    ])
  ],[]],
  'lamp base':()=>[[
    ...[-1,1].flatMap(s=>[rod(.433*s,.748,.12,edge),rod(.341*s,.682,.075,bronze),
      rim(s*.468,.748,.014,steel),rim(s*.257,.652,.023,bronze)]),
    ...Array.from({length:10},(_,i)=>rod(0,.023,.716,edge,.317*Math.cos(i*Math.PI/5),.317*Math.sin(i*Math.PI/5)))
  ],[]],
  'lamp drive':()=>[[],[rod(0,.559,.658,'#ffe8b0')]]
}
