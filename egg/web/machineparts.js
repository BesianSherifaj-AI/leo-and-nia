// Parts look north. Sizes and offsets are fractions of a cell, rotations in degrees.
import * as T from './vendor/three.module.min.js'
import {easedBox,joinPieces} from './masonry.js'
const PI=Math.PI
const F=-.5,grey='#6b7075',iron='#b6bdc2',dark='#33383d',red='#ff5a3c',off='#5a1d18',warm='#ffd98a'
const post=(on,x,z)=>[[['box',[x,F+.27,z],[.09,.26,.09],'#8a6b4a']],[['box',[x,F+.43,z],[.12,.12,.12],on?red:off]]]
// Each entry returns [body parts, glowing parts] for off and on.
const parts={
  lever:on=>[[['box',[0,F+.08,0],[.34,.16,.44],'#7a7f83'],['box',[0,F+.34,on?-.15:.15],[.09,.52,.09],'#8a6b4a',[on?-32:32,0,0]]],[['ball',[0,F+.58,on?-.3:.3],[.15,.15,.15],on?red:'#7c3b33']]],
  button:on=>[[['box',[0,F+.05,0],[.5,.1,.5],grey],['box',[0,F+(on?.1:.16),0],[.3,on?.08:.16,.3],'#c7b69a']],on?[['box',[0,F+.145,0],[.2,.02,.2],red]]:[]],
  plate:on=>[[['box',[0,F+(on?.02:.05),0],[.86,on?.04:.1,.86],on?'#97907f':'#b9b2a3']],[]],
  daylight:on=>[[['box',[0,-.2,0],[1,.6,1],'#8a6b4a'],['box',[0,.13,0],[.9,.06,.9],'#2f4f86']],on?[['box',[0,.17,0],[.62,.02,.62],'#9fd1ff']]:[]],
  clock:on=>[[['box',[0,0,0],[1,1,1],'#a8893c'],['tube',[0,0,-.49],[.74,.06,.74],'#f4efe4',[90,0,0]],['box',[0,.12,-.53],[.05,.28,.03],dark],['box',[.1,0,-.53],[.22,.05,.03],dark]],[['ball',[0,.5,0],[.2,.2,.2],on?warm:'#4a3a16']]],
  torch:on=>[[['box',[0,F+.26,0],[.1,.52,.1],'#8a6b4a']],[['ball',[0,F+.58,0],[.2,.24,.2],on?red:off]]],
  repeater:on=>{const a=post(on,0,-.26),b=post(on,0,.18);return [[['box',[0,F+.07,0],[.94,.14,.94],'#c9b7ae'],['cone',[0,F+.15,-.02],[.2,.24,.05],'#8c1d1d',[-90,0,0]],...a[0],...b[0]],[...a[1],...b[1]]]},
  and:on=>{const a=post(on,0,-.28),b=post(on,-.28,.12),c=post(on,.28,.12);return [[['box',[0,F+.07,0],[.94,.14,.94],'#7fa3b8'],...a[0],...b[0],...c[0]],[...a[1],...b[1],...c[1]]]},
  observer:on=>[[['box',[0,0,0],[1,1,1],grey],['box',[0,.04,-.49],[.8,.62,.06],dark],['box',[-.2,.14,-.53],[.18,.14,.03],iron],['box',[.2,.14,-.53],[.18,.14,.03],iron]],[['box',[0,0,.505],[.24,.24,.02],on?red:off]]],
  door:on=>[on?[['box',[-.44,0,.42],[.14,1,.9],'#94632f'],['box',[-.35,0,.72],[.05,.1,.1],'#d9a93a']]:[['box',[0,0,0],[1,1,.14],'#94632f'],['box',[0,.02,0],[.6,.6,.16],'#a9763d'],['box',[.38,0,-.1],[.1,.1,.06],'#d9a93a'],['box',[.38,0,.1],[.1,.1,.06],'#d9a93a']],[]],
  note:on=>[[['box',[0,0,0],[1,1,1],'#8a4f7d'],['box',[0,.49,0],[.84,.04,.84],'#5e3355'],['box',[.12,.53,-.06],[.05,.04,.42],'#f4efe4'],['ball',[.02,.53,.14],[.22,.06,.16],'#f4efe4']],on?[['box',[0,.52,0],[.9,.01,.9],'#ff9be4']]:[]],
  rocket:()=>[[['box',[.1,F+.3,0],[.04,.6,.04],'#8a6b4a'],['tube',[0,F+.42,0],[.2,.44,.2],'#d14b62'],['cone',[0,F+.72,0],[.26,.2,.26],'#f0c02e']],[]],
  dial:on=>[[['box',[0,F+.06,0],[.72,.12,.72],'#3b4854'],['tube',[0,F+.17,0],[.5,.1,.5],'#d9dee2'],['box',[0,F+.23,-.13],[.07,.04,.2],red]],on?[['tube',[0,F+.13,0],[.6,.03,.6],'#7ff6ff']]:[]],
  compare:on=>{const a=post(on,0,-.28);return [[['box',[0,F+.07,0],[.94,.14,.94],'#8d7fb8'],['cone',[0,F+.16,.14],[.4,.06,.36],'#f4efe4',[-90,0,0]],...a[0]],a[1]]},
  counter:on=>[[['box',[0,0,0],[1,1,1],'#3e6f5a'],['box',[0,.06,.5],[.84,.6,.03],'#10201a'],['box',[0,.06,-.5],[.3,.3,.03],on?red:off]],[]],
  toggle:on=>[[['box',[0,0,0],[1,1,1],'#a86f4e'],['box',[0,.5,0],[.7,.04,.4],'#4b3b2c'],['box',[on?.16:-.16,.55,0],[.24,.1,.3],'#f4efe4']],[['box',[0,0,-.505],[.24,.24,.02],on?red:off]]],
  chest:on=>[[['box',[0,-.16,.02],[.92,.56,.72],'#9a6a35'],['box',[0,-.16,.02],[.95,.08,.75],'#5c3d1e'],['box',[-.34,-.16,.02],[.09,.58,.76],'#c9a24a'],['box',[.34,-.16,.02],[.09,.58,.76],'#c9a24a'],...(on?[['box',[0,.36,.42],[.94,.7,.16],'#a87540',[-14,0,0]],['box',[-.34,.36,.42],[.1,.72,.18],'#c9a24a',[-14,0,0]],['box',[.34,.36,.42],[.1,.72,.18],'#c9a24a',[-14,0,0]]]:[['box',[0,.2,.02],[.94,.18,.74],'#a87540'],['box',[-.34,.2,.02],[.1,.2,.77],'#c9a24a'],['box',[.34,.2,.02],[.1,.2,.77],'#c9a24a'],['box',[0,.08,-.36],[.16,.2,.06],'#f0d27a']])],[]],
  sign:()=>[[['box',[0,-.3,0],[.08,.42,.08],'#7c5335'],['box',[0,.14,0],[.98,.62,.07],'#c79a63'],['box',[0,.44,0],[1,.05,.09],'#7c5335'],['box',[0,-.16,0],[1,.05,.09],'#7c5335']],[]],
  sapling:()=>[[['box',[0,F+.25,0],[.07,.5,.07],'#7c5335'],['ball',[0,F+.62,0],[.5,.4,.5],'#5fae4e'],['ball',[.16,F+.42,.08],[.28,.22,.28],'#79c465']],[]],
  flower:()=>[[['box',[0,F+.24,0],[.04,.48,.04],'#4c9a4f'],['ball',[.09,F+.18,0],[.2,.05,.1],'#5fae4e'],...[0,72,144,216,288].map(a=>['ball',[.11*Math.cos(a*PI/180),F+.54,.11*Math.sin(a*PI/180)],[.17,.07,.17],'#ffffff'])],[['ball',[0,F+.57,0],[.12,.1,.12],'#ffd23c']]],
  ladder:()=>[[['box',[-.34,0,.42],[.09,1,.09],'#a87b48'],['box',[.34,0,.42],[.09,1,.09],'#a87b48'],...[-.36,-.12,.12,.36].map(y=>['box',[0,y,.42],[.68,.07,.07],'#c1935b'])],[]],
}

const metal='#899398',edge='#4a535a',rubber='#202629',copper='#c67d43',bronze='#c69d5c',steel='#c8ceca'
const box=(p,s,c,r)=>['box',p,s,c,r]
const disk=(z,r,d,c,x=0,y=0)=>['tube',[x,y,z],[r,d,r],c,[90,0,0]]
const ring=(z,r,d,c,x=0,y=0)=>['ring',[x,y,z],[r,d,r],c]
const radial=(n,f)=>Array.from({length:n},(_,i)=>f(Math.cos(i*2*PI/n),Math.sin(i*2*PI/n),i*360/n))
function hardware(z,s=.416){
  return [-s,s].flatMap(x=>[-s,s].flatMap(y=>[disk(z,.058,.026,steel,x,y),box([x,y,z-.014],[.037,.008,.005],rubber,[0,0,25])]))
}
function pistonBase(out){
  return [box([0,0,.371],[.989,.99,.257],edge),disk(.064,.79,.394,metal),disk(-.159,.873,.121,edge),
    ...[-.17,.16].map(z=>ring(z,.86,.024,bronze)),
    ...radial(4,(x,y)=>disk(.041,.096,.508,steel,(x+y)*.386,(x-y)*.386)),
    disk(-.223,.634,.048,bronze),disk(-.247,.381,.07,rubber),...(out?[disk(-.378,.263,.253,steel)]:[])]
}
function pistonFace(sticky,extended){
  return [box([0,0,-.345],[.962,.961,.158],metal),box([0,0,-.43],[.875,.875,.043],edge),
    ...hardware(-.433),
    ...[-.278,-.139,0,.139,.278].map(y=>box([0,y,-.473],[.729,.098,.05],sticky?'#729575':bronze)),
    ...(extended?[disk(.11,.263,.785,steel),ring(-.204,.193,.042,edge)]:[])]
}
Object.assign(parts,{
  piston:()=>[[...pistonBase(false),...pistonFace(false,false)],[]],
  sticky:()=>[[...pistonBase(false),...pistonFace(true,false)],[]],
  'piston out':()=>[pistonBase(true),[]],
  head:()=>[pistonFace(false,true),[]],
  'head sticky':()=>[pistonFace(true,true),[]],
  sensor:on=>[[box([0,0,0],[.96,.96,.746],edge),...[-1,1].flatMap(s=>[
    disk(.392*s,.772,.06,metal),ring(.435*s,.342,.033,bronze),disk(.438*s,.533,.038,rubber),
    ring(.476*s,.205,.019,steel),...hardware(.404*s,.369)
  ])],[['ball',[0,0,0],[.348,.348,.978],on?'#9fe7ff':'#1e3c41']]],
  battery:()=>[[
    box([0,-.057,0],[.938,.856,.921],edge),box([0,-.005,0],[.951,.41,.94],'#893327'),
    ...[-1,1].flatMap(s=>[
      ['tube',[.22*s,.426,0],[.199,.124,.199],s>0?steel:bronze],
      ...[-.306,.303].map(y=>box([0,y,s*.455],[.953,.061,.055],metal)),
      ...[-1,1].map(a=>box([a*.381,-.053,s*.47],[.071,.843,.05],rubber)),
      box([0,-.01,s*.478],[.21,.049,.025],steel)
    ]),box([0,-.01,-.478],[.05,.21,.026],steel)
  ],[]],
  display:()=>[[box([0,0,.04],[.988,.988,.904],edge),box([0,0,-.423],[.975,.944,.049],metal),
    box([0,0,-.451],[.888,.78,.043],rubber),box([0,0,-.472],[.814,.705,.012],'#081d1d'),
    ...hardware(-.45,.438),...Array.from({length:8},(_,i)=>box([i*.048-.18,-.428,-.459],[.024,.04,.013],rubber))
  ],[]],
  fan:()=>[[
    box([0,0,.25],[.984,.984,.50],edge),disk(-.014,.97,.046,rubber),
    ...[-1,1].flatMap(s=>[box([0,.465*s,-.25],[.99,.061,.51],metal),box([.465*s,0,-.25],[.061,.875,.51],metal)]),
    ring(-.443,.921,.047,metal),ring(-.458,.846,.014,steel),...hardware(-.47,.405),
    ...[-1,1].map(s=>box([0,0,-.428],[.926,.029,.027],edge,[0,0,s*45])),disk(-.45,.162,.065,metal),disk(-.486,.061,.012,bronze)
  ],[]],
  blades:()=>[[
    ...radial(9,(x,y,a)=>box([x*.249,y*.249,-.32],[.306,.121,.024],steel,[21,0,a+16])),
    disk(-.335,.225,.12,bronze),ring(-.389,.201,.014,steel)
  ],[]],
  torchlight:()=>[[
    ['tube',[0,-.464,0],[.286,.072,.286],edge],
    ['tube',[0,-.191,0],[.115,.527,.115],edge],
    ...[.065,.341].map(y=>['tube',[0,y,0],[.293,.058,.293],bronze]),
    ['cone',[0,.391,0],[.32,.063,.32],edge],
    ...radial(5,(x,y)=>['tube',[.121*x,.199,.121*y],[.014,.286,.014],edge])
  ],[['tube',[0,.201,0],[.212,.249,.212],'#ffd395']]],
  motor:on=>[[
    box([0,0,.345],[.98,.98,.31],edge),disk(-.031,.76,.557,metal),ring(-.32,.706,.057,bronze),
    ...radial(20,(x,y,a)=>box([x*.384,y*.384,-.017],[.088,.026,.482],edge,[0,0,a])),
    ...[-.245,.18].map(z=>ring(z,.835,.035,copper)),
    disk(-.325,.634,.044,edge),disk(-.362,.439,.058,metal),ring(-.393,.363,.024,bronze),disk(-.428,.238,.128,steel),
    ...radial(6,(x,y)=>disk(-.372,.04,.063,steel,.281*x,.281*y)),
    box([0,.409,.013],[.42,.143,.38],edge)
  ],[box([0,.484,0],[.246,.015,.053],on?'#95efae':'#203c28')]],
  spindle:()=>[[box([0,.064,-.48],[.047,.12,.044],rubber)],[]],
  belt:()=>[[
    box([0,-.09,0],[.982,.816,.992],edge),box([0,.378,0],[.859,.16,1],rubber),
    ...[-1,1].flatMap(s=>[box([.455*s,.348,0],[.081,.301,1],metal),...[-.34,0,.34].map(z=>['tube',[.458*s,.333,z],[.126,.083,.126],bronze,[0,0,90]])]),
    ...hardware(-.499,.352)
  ],[]],
  cleats:()=>[[...Array.from({length:8},(_,i)=>box([0,.474,(i-3.5)/8],[.832,.029,.037],i%4===0?bronze:'#545d61'))],[]],
  launcher:()=>[[
    box([0,0,.267],[.991,.99,.462],edge),...hardware(.016),
    disk(-.103,.779,.291,metal),...[-.082,-.16,-.238].map(z=>ring(z,.777,.024,edge)),
    disk(-.359,.603,.237,rubber),ring(-.438,.571,.071,copper),ring(-.492,.52,.028,metal),
    disk(-.48,.469,.014,'#101212'),disk(-.49,.316,.013,'#c75124')
  ],[]],
  chip:on=>[[
    box([0,-.041,0],[.98,.89,.89],'#214638'),
    box([0,0,-.458],[.88,.79,.037],'#347365'),box([0,0,-.485],[.355,.421,.038],rubber),
    ...Array.from({length:9},(_,i)=>(i-4)*.046).flatMap(y=>[-1,1].flatMap(s=>[
      box([s*.227,y,-.49],[.107,.021,.022],bronze),box([s*.331,y,-.482],[.105,.012,.01],copper)
    ])),...hardware(-.463,.389),box([0,.415,0],[.909,.031,.909],'#386758'),
    box([0,.444,0],[.506,.069,.506],'#202326'),...Array.from({length:8},(_,i)=>(i-3.5)*.059).flatMap(x=>
      [-1,1].flatMap(s=>[box([s*.296,.446,x],[.126,.026,.024],bronze),box([x,.446,s*.296],[.024,.026,.126],bronze)])),
    ...[-.4,.4].flatMap(x=>[-.4,.4].map(z=>['tube',[x,.443,z],[.061,.044,.061],steel])),
    ...[-.19,-.063,.063,.19].map(x=>box([x,.485,0],[.023,.012,.29],edge))
  ],[box([.378,.461,-.235],[.058,.033,.092],on?'#80ffe5':'#983d22')]],
  lamp:on=>[[
    ...[-1,1].flatMap(s=>[['tube',[0,.433*s,0],[.748,.12,.748],edge],['tube',[0,.341*s,0],[.682,.075,.682],bronze]]),
    ...radial(10,(x,y)=>['tube',[.317*x,0,.317*y],[.023,.716,.023],edge]),
    ...[-.257,.257].map(y=>['ring',[0,y,0],[.652,.023,.652],bronze,[90,0,0]]),
    ...(on?[]:[['tube',[0,0,0],[.559,.658,.559],'#b38c56']])
  ],on?[['tube',[0,0,0],[.559,.658,.559],'#ffe8b0']]:[]],
  spring:()=>[[
    ...[-.399,.399].map(y=>box([0,y,0],[.97,.199,.97],'#476b56')),
    ['coil',[0,0,0],[.53,.60,.53],steel]
  ],[]],
  dot:()=>[[['tube',[0,-.463,0],[.20,.072,.20],bronze]],[['tube',[0,-.424,0],[.105,.016,.105],'#ffffff']]],
  arm:()=>[[['tube',[0,-.456,-.264],[.089,.48,.089],copper,[90,0,0]]],[box([0,-.412,-.263],[.027,.009,.474],'#ffffff')]],
  rise:()=>[[['tube',[0,0,-.455],[.093,1,.093],copper]],[box([0,0,-.406],[.028,1,.009],'#ffffff')]]
})

export function machinePieces(kind,on=false){
  const list=parts[kind]?.(on)
  if(!list)return []
  const bake=rows=>rows.length?joinPieces(rows.map(([shape,pos,[w,h,d],color,rot=[0,0,0]])=>{
    let g
    if(shape==='tube')g=new T.CylinderGeometry(w/2,w/2,h,w>.3?28:12)
    else if(shape==='cone')g=new T.ConeGeometry(w/2,h,14).scale(1,1,d/w)
    else if(shape==='ball')g=new T.SphereGeometry(.5,14,9).scale(w,h,d)
    else if(shape==='ring')g=new T.TorusGeometry(w/2,h/2,7,36)
    else if(shape==='coil'){
      const path=Array.from({length:81},(_,i)=>new T.Vector3(w/2*Math.sin(i*.3927),h*(i/80-.5),d/2*Math.cos(i*.3927)))
      g=new T.TubeGeometry(new T.CatmullRomCurve3(path),80,.042,7)
    }else g=easedBox(w,h,d,.018)
    return [g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot.map(a=>a*PI/180)))).translate(...pos),color]
  })):null
  return list.map(bake)
}
export function machineGeometry(kind,on=false){
  const extra=({fan:'blades',belt:'cleats',motor:'spindle'})[kind]
  const pieces=[...machinePieces(kind,on),...(extra?machinePieces(extra):[])].filter(Boolean)
  if(kind==='wire')return machineGeometry('dot')
  return pieces.length?joinPieces(pieces.map(g=>[g])):easedBox()
}
