// Parts look north. Sizes and offsets are fractions of a cell, rotations in degrees.
import * as T from './vendor/three.module.min.js'
import {easedBox,joinPieces} from './masonry.js'
const PI=Math.PI
const F=-.5,grey='#6b7075',iron='#b6bdc2',dark='#33383d',red='#ff5a3c',off='#5a1d18',warm='#ffd98a'
// Board terminals sit over a plated hole. Light only the inset lens.
function logicBoard(on,color,terminals){
  const body=[box([0,-.451,0],[.944,.098,.944],edge),box([0,-.382,0],[.916,.047,.916],color),
    ...screws(.397,-.354,.397),box([0,-.327,.003],[.201,.065,.127],rubber)]
  const lamps=[]
  for(const [x,z] of terminals){
    body.push(box([x/2,-.355,z],[Math.abs(x)+.022,.012,.028],bronze),
      box([0,-.355,z/2],[.023,.012,Math.abs(z)+.022],copper),
      ['tube',[x,-.331,z],[.159,.049,.159],bronze],['tube',[x,-.249,z],[.108,.146,.108],edge],
      ['tube',[x,-.173,z],[.124,.033,.124],steel])
    lamps.push(['ball',[x,-.156,z],[.093,.092,.093],on?red:off])
  }
  for(const s of [-1,1])for(const z of [-.042,0,.042])body.push(box([s*.119,-.338,z],[.049,.034,.018],steel))
  return [body,lamps]
}
// Each entry returns [body parts, glowing parts] for off and on.
const parts={
  lever:on=>{
    const a=on?-31:31,z=on?-.129:.129
    return [[box([0,-.427,0],[.46,.142,.55],'#cc8d37'),box([0,-.359,0],[.434,.031,.522],iron),
      ['tube',[0,-.335,0],[.307,.043,.307],dark],['tube',[0,-.303,0],[.251,.092,.251],iron,[0,0,90]],
      ...[-1,1].map(s=>['tube',[s*.093,-.301,0],[.108,.047,.108],bronze,[0,0,90]]),
      ['tube',[0,-.089,z],[.064,.499,.064],steel,[a,0,0]],
      ['tube',[0,.074,z*1.74],[.117,.194,.117],rubber,[a,0,0]],
      ['ball',[0,.157,z*2.12],[.119,.115,.119],rubber],...screws(.169,-.339,.204)],
      [['tube',[.149,-.335,.138],[.057,.012,.057],on?red:off]]]
  },
  button:on=>{
    const y=on?-.379:-.321
    return [[box([0,-.459,0],[.52,.082,.52],edge),...screws(.211,-.416,.211),
      ['tube',[0,-.407,0],[.402,.038,.402],steel],['tube',[0,-.38,0],[.348,.042,.348],rubber],
      ['tube',[0,y,0],[.297,.128,.297],'#bc4834'],['tube',[0,y+.065,0],[.272,.017,.272],'#da6752']],
      on?[['ring',[0,y+.075,0],[.19,.013,.19],red,[90,0,0]]]:[]]
  },
  plate:on=>{
    const y=on?-.451:-.419
    return [[box([0,-.48,0],[.886,.04,.886],edge),box([0,y,0],[.851,.042,.851],steel),
      ...screws(.355,y+.023,.355),...[-3,-2,-1,0,1,2,3].map(i=>box([i*.091,y+.023,0],[.048,.007,.665],grey))],[]]
  },
  daylight:on=>[[
    box([0,-.195,0],[.985,.61,.985],'#9b7844'),box([0,.104,0],[.965,.089,.965],steel),
    box([0,.151,0],[.897,.019,.897],rubber),...screws(.455,.153,.455),
    ...Array.from({length:16},(_,i)=>box([(i%4-1.5)*.219,.16,((i>>2)-1.5)*.219],[.212,.013,.212],i%3?'#27436a':'#324e78')),
    ...Array.from({length:12},(_,i)=>box([(i-5.5)*.073,.169,0],[.006,.005,.862],steel)),
    ...[-1,1].map(s=>box([0,-.153,s*.489],[.883,.365,.022],edge))
  ],[box([0,-.153,-.493],[.31,.06,.014],on?'#9fd1ff':'#263e5f')]],
  clock:on=>[[box([0,0,.015],[.993,.994,.967],'#a8893c'),disk(-.462,.877,.028,edge),
    ring(-.477,.81,.045,bronze),disk(-.48,.769,.009,'#f4efe4'),
    ...radial(12,(x,y,a)=>box([.328*x,.328*y,-.487],[.061,.018,.005],rubber,[0,0,a])),
    box([0,.12,-.492],[.028,.275,.009],dark),box([.096,0,-.492],[.206,.038,.009],dark),
    disk(-.494,.066,.01,copper),...hardware(-.476,.405),['tube',[0,.493,0],[.181,.01,.181],rubber]
  ],[['tube',[0,.496,0],[.139,.008,.139],on?warm:'#4a3a16']]],
  torch:on=>[[
    ['tube',[0,-.472,0],[.299,.055,.299],edge],['tube',[0,-.229,0],[.092,.462,.092],'#855a36'],
    ...[-.395,-.101,-.061,.013].map(y=>['tube',[0,y,0],[.134,.038,.134],bronze]),
    ['tube',[0,.042,0],[.219,.051,.219],rubber],['tube',[0,.22,0],[.196,.034,.196],bronze],
    ...radial(4,(x,z)=>['tube',[x*.088,.134,z*.088],[.014,.178,.014],edge])
  ],[['ball',[0,.133,0],[.169,.184,.169],on?red:off]]],
  repeater:on=>logicBoard(on,'#c9b7ae',[[0,-.26],[0,.207]]),
  and:on=>logicBoard(on,'#7fa3b8',[[0,-.28],[-.28,.18],[.28,.18]]),
  observer:on=>[[box([0,0,.029],[.99,.99,.916],grey),box([0,.04,-.432],[.852,.652,.049],dark),
    ...[-.2,.2].flatMap(x=>[disk(-.459,.203,.045,rubber,x,.14),ring(-.478,.187,.018,bronze,x,.14),disk(-.49,.098,.012,'#327284',x,.14)]),
    ...hardware(-.435,.411)
  ],[box([0,0,.491],[.24,.24,.017],on?red:off)]],
  note:on=>[[box([0,0,0],[.941,.934,.884],'#8a4f7d'),box([0,.474,0],[.882,.017,.847],'#5e3355'),
    box([.12,.49,-.06],[.05,.014,.42],'#f4efe4'),['ball',[.02,.49,.14],[.22,.019,.16],'#f4efe4'],
    ...[-1,1].flatMap(s=>[disk(s*.452,.802,.023,edge),ring(s*.472,.717,.052,rubber),
      disk(s*.464,.641,.015,'#384046'),disk(s*.477,.252,.024,bronze),
      ...[-3,-2,-1,0,1,2,3].map(i=>box([0,.081*i,.493*s],[Math.sqrt(.464-.026*i*i),.017,.013],metal))])
  ],[box([-.351,.491,.342],[.067,.015,.067],on?'#ff9be4':'#482941')]],
  rocket:()=>[[box([.101,-.129,0],[.036,.742,.037],'#8a6b4a'),
    ['tube',[0,-.055,0],[.184,.492,.184],'#d14b62'],['cone',[0,.298,0],[.267,.235,.267],'#f0c02e'],
    ...[-.274,-.215,.149].map(y=>['tube',[0,y,0],[.193,.028,.193],bronze]),
    ['tube',[0,-.317,0],[.095,.05,.095],rubber],
    ...[-1,1].map(s=>box([0,-.229,s*.121],[.019,.204,.088],'#af3648',[s*-17,0,0]))],[]],
  dial:on=>[[['box',[0,F+.06,0],[.72,.12,.72],'#3b4854'],['tube',[0,F+.17,0],[.5,.1,.5],'#d9dee2'],['box',[0,F+.23,-.13],[.07,.04,.2],red]],on?[['tube',[0,F+.13,0],[.6,.03,.6],'#7ff6ff']]:[]],
  compare:on=>{
    const [body,lamps]=logicBoard(on,'#8d7fb8',[[0,-.28]])
    for(const s of [-1,1])body.push(box([.098*s,-.338,.227],[.247,.03,.043],steel,[0,-s*32,0]))
    return [body,lamps]
  },
  counter:on=>[[box([0,0,0],[.98,.99,.878],'#3e6f5a'),
    box([0,.062,.452],[.913,.698,.046],edge),box([0,.062,.48],[.834,.609,.032],'#10201a'),
    box([0,0,-.452],[.901,.696,.043],rubber),ring(-.478,.382,.041,bronze),
    ...hardware(-.452,.408),...[-1,1].flatMap(s=>[-2,-1,0,1,2].map(i=>box([i*.116,-.362,s*.446],[.071,.028,.027],steel)))
  ],[disk(-.481,.326,.029,on?red:off)]],
  toggle:on=>[[box([0,-.061,0],[.986,.878,.957],'#a86f4e'),...screws(.4,.381,.402),
    box([0,.387,0],[.742,.029,.427],steel),box([0,.411,0],[.68,.029,.351],rubber),
    box([on?.16:-.16,.454,0],[.295,.085,.306],'#f4efe4'),
    ...[-1,0,1].map(i=>box([(on?.16:-.16)+i*.064,.496,0],[.018,.008,.22],metal)),
    box([0,0,-.475],[.491,.215,.028],edge)
  ],[box([0,0,-.492],[.389,.112,.015],on?red:off)]],
  chest:on=>[[['box',[0,-.16,.02],[.92,.56,.72],'#9a6a35'],['box',[0,-.16,.02],[.95,.08,.75],'#5c3d1e'],['box',[-.34,-.16,.02],[.09,.58,.76],'#c9a24a'],['box',[.34,-.16,.02],[.09,.58,.76],'#c9a24a'],...(on?[['box',[0,.36,.42],[.94,.7,.16],'#a87540',[-14,0,0]],['box',[-.34,.36,.42],[.1,.72,.18],'#c9a24a',[-14,0,0]],['box',[.34,.36,.42],[.1,.72,.18],'#c9a24a',[-14,0,0]]]:[['box',[0,.2,.02],[.94,.18,.74],'#a87540'],['box',[-.34,.2,.02],[.1,.2,.77],'#c9a24a'],['box',[.34,.2,.02],[.1,.2,.77],'#c9a24a'],['box',[0,.08,-.36],[.16,.2,.06],'#f0d27a']])],[]],
  sign:()=>[[['box',[0,-.3,0],[.08,.4,.08],'#7c5335'],['box',[0,.14,0],[.98,.62,.07],'#c79a63'],['box',[0,.44,0],[1,.05,.09],'#7c5335'],['box',[0,-.16,0],[1,.05,.09],'#7c5335']],[]],
  sapling:()=>[[['tube',[0,-.11,0],[.047,.78,.047],'#675039'],
    ...radial(27,(x,z,a)=>['ball',[x*.113,.066+.269*Math.sin(1.74*a),z*.113],[.085,.218,.028],a%2<1?'#7f9950':'#426336',[46,a,18]])],[]],
  flower:()=>[[['tube',[0,F+.277,0],[.022,.552,.022],'#50773d'],
    ...radial(4,(x,z,a)=>['ball',[x*.084,-.28+a*.00059,z*.084],[.067,.213,.023],'#5f8d3c',[60,a,0]]),
    ...radial(13,(x,z,a)=>['ball',[.112*x,.058+.012*Math.sin(a),.112*z],[.072,.061,.171],'#ffffff',[4,90-a,0]]),
    ['ball',[0,.082,0],[.137,.078,.137],'#e9b741']],[]],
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
function screws(x,y,z){
  return [-x,x].flatMap(a=>[-z,z].flatMap(b=>[
    ['tube',[a,y,b],[.039,.014,.039],steel],box([a,y+.007,b],[.022,.004,.006],rubber)
  ]))
}
function pistonBase(out){
  return [box([0,0,.371],[.989,.99,.257],edge),disk(.064,.79,.394,metal),disk(-.159,.873,.121,edge),
    ...[-.17,.16].map(z=>ring(z,.86,.024,bronze)),
    ...[-.085,-.051,.018,.051].map(z=>ring(z,.788,.011,edge)),...hardware(.229,.414),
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
    ...[-1,1].flatMap(s=>[box([0,.465*s,-.25],[.99,.061,.5],metal),box([.465*s,0,-.25],[.061,.875,.5],metal)]),
    ...[.367,.544,.709].map(r=>ring(-.437,r,.011,edge)),
    ring(-.443,.921,.047,metal),ring(-.458,.846,.014,steel),...hardware(-.47,.405),
    ...[-1,1].map(s=>box([0,0,-.428],[.926,.029,.027],edge,[0,0,s*45])),disk(-.45,.162,.065,metal),disk(-.486,.061,.012,bronze)
  ],[]],
  blades:()=>[[
    ...radial(7,(x,y,a)=>['blade',[x*.244,y*.244,-.32],[.335,.168,.033],steel,[0,0,a+11]]),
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
    ...radial(12,(x,y,a)=>['ring',[x*.275,y*.275,-.352],[.102,.016,.102],copper,[0,0,a]]),
    box([0,.409,.013],[.42,.143,.38],edge)
  ],[box([0,.484,0],[.246,.015,.053],on?'#95efae':'#203c28')]],
  spindle:()=>[[box([0,.064,-.48],[.047,.12,.044],rubber)],[]],
  belt:()=>[[
    box([0,-.09,0],[.982,.816,.992],edge),box([0,.378,0],[.859,.16,1],rubber),
    ...[-1,1].flatMap(s=>[box([.455*s,.348,0],[.081,.301,1],metal),...[-.34,0,.34].map(z=>['tube',[.458*s,.333,z],[.126,.083,.126],bronze,[0,0,90]])]),
    ...hardware(-.483,.352)
  ],[]],
  cleats:()=>[[...Array.from({length:8},(_,i)=>box([0,.474,(i-3.5)/8],[.832,.029,.037],i%4===0?bronze:'#545d61'))],[]],
  launcher:()=>[[
    box([0,0,.267],[.991,.99,.462],edge),...hardware(.016),
    disk(-.103,.779,.291,metal),...[-.082,-.16,-.238].map(z=>ring(z,.777,.024,edge)),
    disk(-.359,.603,.237,rubber),ring(-.438,.571,.071,copper),ring(-.485,.52,.028,metal),
    disk(-.48,.469,.014,'#101212'),disk(-.49,.316,.013,'#c75124')
  ],[]],
  chip:on=>[[
    box([0,-.041,0],[.98,.89,.89],'#214638'),
    box([0,0,-.458],[.88,.79,.037],'#347365'),box([0,0,-.48],[.355,.421,.038],rubber),
    ...Array.from({length:9},(_,i)=>(i-4)*.046).flatMap(y=>[-1,1].flatMap(s=>[
      box([s*.227,y,-.488],[.107,.021,.022],bronze),box([s*.331,y,-.482],[.105,.012,.01],copper)
    ])),...hardware(-.463,.389),box([0,.415,0],[.909,.031,.909],'#386758'),
    box([0,.444,0],[.506,.069,.506],'#202326'),...Array.from({length:8},(_,i)=>(i-3.5)*.059).flatMap(x=>
      [-1,1].flatMap(s=>[box([s*.296,.446,x],[.126,.026,.024],bronze),box([x,.446,s*.296],[.024,.026,.126],bronze)])),
    ...[-.4,.4].flatMap(x=>[-.4,.4].map(z=>['tube',[x,.443,z],[.061,.044,.061],steel])),
    ...[-.19,-.063,.063,.19].map(x=>box([x,.485,0],[.023,.012,.29],edge))
  ],[box([.378,.461,-.235],[.058,.033,.092],on?'#80ffe5':'#983d22')]],
  lamp:on=>[[
    ...[-1,1].flatMap(s=>[['tube',[0,.433*s,0],[.748,.12,.748],edge],['tube',[0,.341*s,0],[.682,.075,.682],bronze]]),
    ...radial(10,(x,y)=>['tube',[.317*x,0,.317*y],[.023,.716,.023],edge]),
    ...[-.425,.425].map(y=>['ring',[0,y,0],[.748,.023,.748],steel,[90,0,0]]),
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

// The same jamb runs through stacked door cells. Only the second section
// carries a handle. The pull and the leaf swing together about the hinge.
function door(on,mask){
  const leaf=[box([0,0,0],[.841,1,.077],'#7d5132')]
  for(let i=0;i<5;i++)leaf.push(box([(i-2)*.161,0,0],[.159,1,.098],['#a0693e','#976540','#a8764e'][i%3]))
  for(const s of [-1,1]){
    leaf.push(box([s*.376,0,0],[.077,1,.123],'#865936'))
    if(!(mask&(s>0?2:1)))leaf.push(box([0,s*.448,0],[.693,.104,.125],'#82532e'))
    if(!(mask&3)||(mask&1)&&!(mask&4)){
      leaf.push(disk(.07*s,.122,.029,bronze,.282,.19),disk(.095*s,.05,.055,edge,.282,.19),
        box([.191,.19,.122*s],[.218,.043,.047],bronze))
    }
  }
  const frame=[-1,1].map(s=>box([.46*s,0,0],[.08,1,.145],'#533925'))
  frame.push(['tube',[-.42,-.17,.053],[.049,.227,.049],bronze])
  const g=joinPieces([[assemble(leaf)],[easedBox(.84,1,.094,0),'#82502e']])
  if(on)g.translate(.413,0,-.053).rotateY(-PI/2).translate(-.413,0,.053)
  return [joinPieces([[g],[assemble(frame)]]),null]
}
const caseSize={
  counter:[.49,.439],observer:[.495,.487],clock:[.496,.498],toggle:[.493,.478,.334],
  note:[.47,.442],battery:[.469,.46,.314],display:[.494,.492],belt:[.491,.496,.25],chip:[.49,.445,.361]
}
export function machinePieces(kind,on=false,section=0){
  if(kind==='door')return door(on,section)
  const list=parts[kind]?.(on)
  if(!list)return []
  const [body]=list
  // Bolt heads must touch their own case, including the shallower speaker box.
  if(caseSize[kind]){
    const [side,back,offset=.391]=caseSize[kind]
    for(const s of [-1,1]){
      for(let j=-2;j<=2;j++)body.push(box([s*side,-.17+j*.075,0],[.007,.028,.537],rubber))
      for(const x of [-.392,.392])body.push(disk(Math.min(.493,back+.004),.049,.014,steel,x,s*offset))
    }
  }
  if(kind==='dial'){
    body.push(...radial(16,(x,y,a)=>box([.302*x,-.377,.302*y],[.049,.008,.014],steel,[0,-a,0])))
  }else if(kind==='ladder'||kind==='sign'||kind==='chest'){
    for(const x of [-.34,.34])for(const y of kind==='ladder'?[-.36,-.12,.12,.36]:[.32,-.067])body.push(disk(kind==='ladder'?.374:kind==='sign'?-.037:-.361,.038,.014,bronze,x,y))
    if(kind==='sign')for(const x of [-.354,.354])body.push(box([x,.134,.05],[.067,.58,.036],'#765339'))
  }
  return list.map(assemble)
}
function assemble(rows){
  return rows.length?joinPieces(rows.map(([shape,pos,[w,h,d],color,rot=[0,0,0]])=>{
    let g
    if(shape==='tube')g=new T.CylinderGeometry(w/2,w/2,h,w>.3?28:12)
    else if(shape==='cone')g=new T.ConeGeometry(w/2,h,14).scale(1,1,d/w)
    else if(shape==='ball')g=new T.SphereGeometry(.5,14,9).scale(w,h,d)
    else if(shape==='ring')g=new T.TorusGeometry(w/2,h/2,7,36)
    else if(shape==='blade'){
      g=new T.SphereGeometry(.5,12,6).scale(w,h,d)
      const p=g.attributes.position
      for(let i=0;i<p.count;i++){
        const x=p.getX(i)/w
        p.setZ(i,p.getZ(i)+p.getY(i)*(.45-x*.42));p.setY(i,p.getY(i)+x*x*.143)
      }
      g.computeVertexNormals()
    }else if(shape==='coil'){
      const path=Array.from({length:81},(_,i)=>new T.Vector3(w/2*Math.sin(i*.3927),h*(i/80-.5),d/2*Math.cos(i*.3927)))
      g=new T.TubeGeometry(new T.CatmullRomCurve3(path),80,.042,7)
    }else g=easedBox(w,h,d,.018)
    return [g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot.map(a=>a*PI/180)))).translate(...pos),color]
  })):null
}
export function machineGeometry(kind,on=false){
  const extra=({fan:'blades',belt:'cleats',motor:'spindle'})[kind]
  const pieces=[...machinePieces(kind,on),...(extra?machinePieces(extra):[])].filter(Boolean)
  if(kind==='wire')return machineGeometry('dot')
  return pieces.length?joinPieces(pieces.map(g=>[g])):easedBox()
}
