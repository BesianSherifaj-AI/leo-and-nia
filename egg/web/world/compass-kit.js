// The compass and its test coil, as the host places them. worldSim.compass holds what the needle obeys:
// which thing is the instrument, and the measured winding of every coil it was calibrated against.
const part=(name,shape,at,size,color,more)=>({name,shape,at,size,tilt:[0,0,0],color,...more})
export const compassGadgets={
  compass:{name:'Compass',what:'a calibrated needle, read it while holding it',size:'hand',compassPart:'reader',parts:[
    part('case','tube',[5,3.2,5],[3.4,.8,3.4],'#b98a3a'),part('dial','tube',[5,3.62,5],[3,.06,3],'#f4efe4'),
    part('north needle','box',[5,3.72,4.35],[.3,.08,1.3],'#c8402f'),part('south needle','box',[5,3.72,5.65],[.3,.08,1.3],'#3a4350')]},
  'test coil':{v:2,name:'Test Coil',what:'a battery coil with a switch that turns a compass needle nearby',size:'table',compassPart:'coil',parts:[
    {id:'cell',kind:'battery',at:[-.1,0,0]},{id:'switch',kind:'switch',at:[0,0,0]},{id:'coil',kind:'magnet',at:[.09,0,0],size:[.08,.05,.07]}],
    links:[{a:'cell.mount',b:'coil.mount'},{a:'cell.mount',b:'switch.mount'},{a:'cell.plus',b:'switch.plus'},{a:'cell.minus',b:'switch.minus'},
      {a:'cell.plus',b:'coil.plus'},{a:'coil.minus',b:'cell.minus'},{a:'switch.out',b:'coil.in'}]}
}
// 2000 turns around the 5 by 7 cm core. Closer than 15 cm a coil is no dipole any more.
const winding={part:'coil',localNorthAxis:{x:1,y:0,z:0},turns:2000,areaM2:.0035,minDistanceM:.15}
export const isCompassPart=t=>t?.compassPart==='reader'||t?.compassPart==='coil'
export function checkCompass(s,design){
  const sim=s.worldSim,config=sim?.compass
  if(sim!==undefined&&sim?.version!==1||config!==undefined&&(config?.version!==1||!Array.isArray(config.coils)))throw Error('This world keeps its instruments in a form this version does not know.')
  if(design.compassPart==='reader'&&s.things.some(t=>t.id===config?.readerItem))throw Error('There is already a compass. Move that one, or remove it first.')
}
export function addCompass(s,t){
  const config=(s.worldSim??={version:1}).compass??={version:1,readerItem:null,coils:[]}
  config.coils=config.coils.filter(row=>s.things.some(q=>q.id===row?.thing))
  if(t.compassPart==='reader')config.readerItem=t.id
  else config.coils.push({thing:t.id,...structuredClone(winding)})
}
