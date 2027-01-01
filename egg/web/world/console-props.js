// The eight things of a game console, as the host places them. Sizes are half sizes in metres and the same
// in the picture, in the hands and in physics. Sockets and keys sit on these outlines, see console-contact.js.
const U=.062 // One unit of a drawn part in the table size. A thing lies with the middle of its picture at 1.94.
const MIDDLE=.12/U
const block=(name,[w,h,d],color,[x,y,z]=[0,0,0],more)=>({name,shape:'box',at:[5+x/U,MIDDLE+y/U,5+z/U],size:[w/U,h/U,d/U],tilt:[0,0,0],color,...more})
const drawn=(name,half,parts)=>({name,size:'table',half,parts})
const lead=(name,color)=>drawn(name,[.03,.025,.02],[
  {name:'coil',shape:'ring',at:[5,MIDDLE,5],size:[.06/U,.05/U,.04/U],tilt:[0,0,0],color},block('plug',[.02,.016,.04],'#2b2f36',[0,-.017,0])])
export const consoleProps={
  supply:{v:2,name:'power supply',what:'two power sockets for a console and a TV',size:'table',half:[.15,.07,.078],parts:[
    {id:'cell',kind:'battery',at:[0,-.015,0],size:[.3,.11,.156]},{id:'output',kind:'voltmeter',at:[0,.0545,0],size:[.058,.029,.035]}],
    links:[{a:'cell.mount',b:'output.mount'},{a:'cell.plus',b:'output.plus'},{a:'cell.minus',b:'output.minus'}]},
  console:drawn('game console',[.17,.055,.19],[block('case',[.34,.086,.38],'#3a4350',[0,-.012,0]),block('lid',[.3,.024,.32],'#596675',[0,.043,0]),
    block('power button',[.03,.02,.004],'#c8402f',[.114,0,.189])]),
  tv:{v:2,name:'television',what:'shows the picture of a game console',size:'table',half:[.265,.29,.23],parts:[
    {id:'case',kind:'frame',at:[0,0,-.01],size:[.53,.58,.44]},{id:'screen',kind:'screen',at:[0,.05,.22],size:[.45,.38,.02],rot:[0,180,0]}],
    links:[{a:'case.mount',b:'screen.mount'}]},
  controller:drawn('game controller',[.098,.028,.052],[block('body',[.196,.046,.104],'#2f3742',[0,-.005,0]),
    ...[['left',-.0764,0],['right',-.0196,0],['up',-.048,-.0302],['down',-.048,.0302]].map(([key,x,z])=>block(key,[.02,.012,.02],'#d9dde2',[x,.022,z])),
    block('light',[.022,.012,.022],'#4c9a4f',[.0441,.022,.0187]),block('restart',[.018,.012,.018],'#c8402f',[.0637,.022,-.0281])]),
  powerLead1:lead('power lead 1','#c8402f'),powerLead2:lead('power lead 2','#e8862e'),
  controllerCable:lead('controller cable','#2f74c9'),videoCable:lead('video cable','#f0c02e')
}
export const isConsoleProp=t=>Object.hasOwn(consoleProps,t?.consoleProp||'')
// A second set gets its own numbers, so nobody mixes up the cables.
export function consolePropName(s,role){
  const base=consoleProps[role].name,taken=new Set(s.things.map(t=>t.name))
  for(let i=1;;i++){const name=i===1?base:base+(/\d$/.test(base)?' of set ':' ')+i;if(!taken.has(name))return name}
}
export const consoleBody=t=>({half:[...t.half],...(t.kg?{kg:t.kg}:{})})
// Where each thing stands, seen from the front of the furniture: metres beside its middle, and the turn.
export const consoleLayout=[
  ['controller',-.85,-.15,0],['console',-.57,0,0],['supply',-.23,.17,0],['tv',.2,0,0],
  ['powerLead1',.54,.28,0],['powerLead2',.66,.28,0],['controllerCable',.78,.28,0],['videoCable',.9,.28,0]
]

// The higher table has a deeper top. Keep the sockets along its back working edge,
// put the controller keys by that edge, and leave space in front of the TV controls.
const tableYaw=-48*Math.PI/180
export const consoleTableLayout=[
  ['controller',-.78,-.385,tableYaw],['console',-.08,0,0],['supply',-.48,-.33,tableYaw+Math.PI],['tv',.60,-.147,tableYaw],
  ['powerLead1',-.78,.39,0],['powerLead2',-.64,.39,0],['controllerCable',-.50,.39,0],['videoCable',-.36,.39,0]
]
