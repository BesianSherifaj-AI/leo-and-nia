// Six volt modules. Mechanical input is local X. Fluid ports point along Z.
// The original wheel shaft stays at the centre for saved couplings.
export const hubs=new Set(['wheel','tyre','windWheel','waterWheel','propeller','rotor','winch','drill','saw','gear','generator'])
export const motors=new Set(['motor','smallMotor','geared','stepper','servo'])
export const lights=new Set(['lamp','bulb','strip','spot','laser','signal','neon'])
export const displays=new Set(['screen','pixels','segments'])
export const sources=new Set(['battery','solar','generator'])
export const sticks=new Set(['joystick','remote'])
export const controls=new Set([...sticks,'slider','button','lever','switch','dimmer'])
export const transmissions=new Set(['gear','belt','chain','pulley','bearing'])
export const settings={channel:[1,99],grip:[0,2],kg:[.001,1000],ratio:[.05,20],fill:[0,1],open:[0,1],
  pitch:[-1,1],limitA:[.01,50],period:[.1,3600],rangeM:[.1,500],loadKg:[0,50],strokeM:[.001,2]}
export function modules({spec,pin,shaft,source,inputs,outputs,load}){
  const both={...source,...load},drive={shaft:shaft(-.5)},join={a:shaft(-.5),b:shaft(.5)}
  const inlet=pin('fluid','in',[0,0,-.5],[0,0,-1]),outlet=pin('fluid','out',[0,0,.5],[0,0,1])
  const hose={inlet,outlet},rod=pin('rod','out',[.5,0,0],[1,0,0])
  const data=[.04,.025,.035],bus={plus:pin('power','both',[-.28,.5,0],[0,1,0]),minus:pin('return','both',[.28,.5,0],[0,1,0])}
  const parts={
    voltmeter:spec([.058,.057,.035],.049,.004,{...source,
      plus:pin('power','in',[-.218,-.33,-.5],[0,0,-1],{V:6}),
      minus:pin('return','out',[.218,-.33,-.5],[0,0,-1],{V:0})}),
    solar:spec([.16,.009,.12],.075,.63,{}, {supply:true,efficiency:.2}),
    generator:spec([.08,.06,.06],.14,1.4,drive,{supply:true,efficiency:.78}),
    windWheel:spec([.04,.23,.23],.045,0,{shaft:shaft(.5,'out')},{efficiency:.38}),
    waterWheel:spec([.065,.13,.13],.076,0,{shaft:shaft(.5,'out'),...hose},{efficiency:.65}),
    fuse:spec([.045,.017,.022],.009,0,{a:bus.plus,b:{...bus.plus,at:[.28,.5,0]}},{limitA:1}),
    switch:spec(data,.016,.002,source),dimmer:spec(data,.02,.005,source),
    relay:spec(data,.03,.035,{...inputs,...source}),
    lead:spec([.04,.012,.012],.005,0,{...bus,...both}),plug:spec(data,.01,0,{...bus,...both}),
    breadboard:spec([.09,.014,.055],.04,0,{...bus,...inputs,...outputs}),
    pixels:spec([.096,.06,.011],.036,.17,load),segments:spec([.065,.03,.014],.024,.08,load),
    bulb:spec([.04,.054,.04],.027,.25,load,{lumens:125}),
    strip:spec([.18,.009,.014],.016,.26,load,{lumens:150}),
    spot:spec([.045,.046,.073],.036,.38,load,{lumens:200}),
    laser:spec([.012,.012,.065],.014,.04,load,{rangeM:6}),
    signal:spec([.03,.065,.024],.02,.045,load,{lumens:15}),
    neon:spec([.16,.022,.02],.03,.31,load,{lumens:110}),
    buzzer:spec(data,.012,.03,load,{Hz:440}),microphone:spec(data,.008,.01,source,{rangeM:8}),
    camera:spec([.051,.043,.045],.044,.09,outputs,{rangeM:12}),
    smallMotor:spec([.032,.029,.029],.026,2.55,{...load,shaft:shaft(.5,'out')},{maxNm:.026,radSec:510}),
    geared:spec([.08,.05,.05],.16,1.25,{...load,shaft:shaft(.5,'out')},{maxNm:.72,radSec:8}),
    stepper:spec([.06,.05,.05],.12,1,{...load,shaft:shaft(.5,'out')},{maxNm:.22,radSec:18,steps:200}),
    propeller:spec([.024,.14,.14],.012,0,drive,{pitch:1}),
    rotor:spec([.024,.24,.24],.018,0,drive,{pitch:1}),
    tyre:spec([.04,.12,.12],.073,0,{shaft:shaft(0)},{grip:1.12}),
    bearing:spec([.015,.046,.046],.032,0,join,{ratio:1,efficiency:.99}),
    gear:spec([.021,.065,.065],.045,0,join,{ratio:2,efficiency:.94}),
    belt:spec([.03,.07,.12],.04,0,join,{ratio:1.5,efficiency:.91}),
    chain:spec([.03,.07,.12],.068,0,join,{ratio:2,efficiency:.96}),
    pulley:spec([.03,.06,.06],.035,0,join,{ratio:2,efficiency:.94}),
    winch:spec([.09,.055,.055],.084,0,{...drive,rod},{radiusM:.018,strokeM:1,loadKg:0}),
    hook:spec([.02,.055,.035],.03,0,{}, {loadKg:0}),
    spring:spec([.09,.036,.036],.018,0,{rod},{stiffness:85,strokeM:.06}),
    damper:spec([.1,.023,.023],.036,0,{rod},{damping:4,strokeM:.06}),
    hinge:spec([.05,.02,.02],.02,0,{shaft:shaft(.5,'out')}),
    slide:spec([.12,.025,.03],.05,0,{rod},{strokeM:.08}),
    electricPiston:spec([.1,.03,.03],.066,.85,{rod,...load},{forceN:35,strokeM:.08}),
    pump:spec([.087,.056,.066],.12,1.1,{inlet,outlet:pin('fluid','out',[0,.5,-.257],[0,1,0]),...load},{kPa:65,Lps:.065}),
    pipe:spec([.02,.02,.1],.021,0,hose,{Lps:.09}),
    valve:spec([.04,.035,.05],.032,.04,{...hose,...load},{open:1,Lps:.075}),
    tank:spec([.1,.11,.1],.072,0,hose,{litres:.8,fill:1}),
    tap:spec([.04,.05,.04],.03,0,{inlet},{Lps:.04}),
    sprinkler:spec([.065,.055,.065],.023,0,{inlet},{Lps:.028}),
    heater:spec([.07,.025,.05],.045,1.4,load,{watts:8}),
    cooler:spec([.07,.04,.05],.074,1.2,load,{watts:6}),
    fan:spec([.023,.1,.1],.044,.27,load,{radSec:168}),
    magnet:spec(data,.053,.6,load,{forceN:12}),
    clock:spec(data,.014,.012,source,{period:1}),
    counter:spec(data,.014,.015,{...inputs,...source}),memory:spec(data,.014,.014,{...inputs,...source}),
    gps:spec(data,.02,.025,outputs),
    remote:spec([.1,.05,.061],.064,.063,{x:outputs.out,y:outputs.out2},{channel:1,rangeM:30}),
    antenna:spec([.012,.12,.012],.011,0,{}, {gain:1.55}),
    conveyor:spec([.21,.035,.082],.1,.7,load,{mps:.3}),
    gripper:spec([.075,.04,.05],.055,.45,{...load,rod},{forceN:9,strokeM:.043}),
    arm:spec([.15,.045,.045],.1,.9,{...load,rod},{forceN:14,strokeM:.12}),
    printerHead:spec([.04,.055,.04],.062,.95,load,{gramsSec:.32}),
    hopper:spec([.08,.09,.08],.04,.045,load,{grams:240}),
    drill:spec([.1,.038,.038],.08,0,drive,{cutNm:.07}),
    saw:spec([.026,.1,.1],.069,0,drive,{cutNm:.095}),
    float:spec([.24,.075,.09],.061,0,{}, {displacement:.82}),
    keel:spec([.015,.12,.18],.14,0,{}, {drag:1.3}),
    wing:spec([.38,.026,.095],.037,0,{}, {lift:.84}),
    parachute:spec([.42,.27,.42],.03,0,{}, {drag:1.55}),
    balloon:spec([.48,.57,.48],.013,0,{}, {lift:1.03})
  }
  for(const kind of ['airPiston','waterPiston'])parts[kind]=spec([.1,.028,.028],.05,0,{inlet,rod},{areaM2:.00038,strokeM:.075})
  for(const kind of ['light','touch','weight','temperature','water','movement','colour'])
    parts[kind]=spec(data,.012,.012,kind==='water'?{...source,inlet}:source,{rangeM:5})
  return parts
}
