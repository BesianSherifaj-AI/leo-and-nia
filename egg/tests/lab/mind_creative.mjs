// Only goals are supplied. The resident chooses the tools and makes every edit.
const themes=['a windy morning','a guessing game','rain on glass','a long walk','a spring festival']
const homes=['garden cottage','tiny stone house','woodland cabin','brick home','seaside retreat']
export const briefs={
  own:['a mug with a handle','a footed vase','a two-tier pedestal','a small round table','an arch with two piers'].map(t=>'Design your own 3D model of '+t+'. Check the result and save it in the shared library.'),
  game:['left arrow','space bar','right arrow','up arrow','down arrow'].map(k=>'Create a tiny original picture game controlled with the '+k+'. Run it and test that key.'),
  program:['Count how many multiples of 7 there are from 1 to 100 inclusive.','Calculate the area of a 12 by 9 rectangle.','Find the average of 4, 6, 14.','Add the first 20 positive whole numbers.','Find how many minutes are in 3 days.'].map(t=>'Write and run a program. '+t+' Print the result.'),
  message:['a walk by the pond','a picnic','watching the sunset','a drawing session','playing a game'].map(t=>'Send Nia a phone message inviting her to join you for '+t+'. Choose a time.'),
  dress:['sporty','evening','casual','sporty','evening'].map(t=>'Change into your '+t+' outfit.'),
  roadtrip:[36,38,40,42,44].map(z=>'Drive Tide electric from the parking area to x 0, z '+z+' metres at a safe speed. Stop there.'),
  material:['a soft blue velvet','a copper and tin alloy','a lacquered oak','an amber signal light','a glazed clay'].map(x=>'Make and save your own material like '+x+'. Show a sample on the workshop rack.'),
  drawing:['Draw a house at sunset.','Paint Nia’s face.','Draw a cat.','Draw something of your own choosing.',
    'I would like a picture of a small sailing boat at night.'],
  computer:['Make a tiny original game with a picture and arrow keys. Run it and test a key.',
    'Write and run a program to find how many whole 8 cm squares fit on a 95 by 60 cm sheet. Show the answer.',
    'Repair your earlier program after its error, then run it. It should print the average of 4, 8 and 12.',
    'Make and run your own little picture game that responds to the space bar. Try it.',
    'Write and run a program that tells me the total length of boards for 7 frames measuring 2 by 3 metres.'],
  music:themes.map(t=>'Compose and play a short original song about '+t+'. Give it a rhythm, at least two instruments and a melody that comes back.'),
  blocks:['garden','reading room','kitchen','front door','terrace'].map(t=>'Design a new block for the '+t+' with your own shape, material, colour and a working effect. Print it, collect it, place it and try its effect.'),
  building:homes.map(t=>'Build a walk-in '+t+' outside. It needs walls, a roof, a usable door and a window.'),
  workshop:['Make a table lamp with a working switch.','Build a small vehicle with a motor and lever. Drive it.',
    'Make and test a lamp with a lever.','Build a powered cart with a lever. Show it driving.',
    'Make a reading light with two lamps controlled by one switch. Test it.',
    'Build a small sprinkler with a valve and measure how much water it uses in a second. Then close the valve and compare.',
    'Design a machine that turns wind into stored electricity. Check whether it is charging.',
    'Make a motor lift a load using a reduction gear. Test and report the direction and torque.',
    'Make a wireless control for a moving machine. See what happens if the channels differ.']
}

// Additional opt-in trials keep the original comparison cases unchanged.
briefs.own.push('Design an original small freestanding 3D sculpture in Model. Inspect the result, save it in the shared library, then use Model print to place it outside at x 30, z 30, size 1.6 metres. Check the outcome.')
briefs.music.push(
  'Make your own two-bar ABC study with a swung offbeat and a deliberate rest. Play it, listen and tell me what you hear.',
  'Record an original idea, layer a different instrument, give it a title and save the mix. Play it on your phone.',
  'Write an original three-bar study. Check for notes outside the key, decide whether to change them and start again from bar two.'
)

export function evidence(kind,i,s,n,ops,programs,score){
  const cells=s.grid.cells,things=s.things.filter(t=>t.by===n),types=Object.values(s.grid.types||{})
  const art=s.gallery.at(-1)?.lines||[s.lines,...Object.values(s.boards||{}).map(b=>b.lines)].filter(Boolean).sort((a,b)=>b.length-a.length)[0]
  if(kind==='material')return {made:s.materials,sample:s.materialSample}
  if(kind==='drawing')return {lines:art,gallery:s.gallery.map(g=>g.title)}
  if(kind==='music')return {score,songs:s.songbook?.songs}
  if(['computer','game','program'].includes(kind))return {programs,monitor:s.monitor,files:s.files}
  if(kind==='own'){
    const d=s.modelDrafts?.[n],library=Object.values(s.work?.shelf||{}).filter(q=>q.by===n&&q.data?.model)
    return {source:d?.edit?.source,savedSource:library.at(-1)?.data?.edit?.source,
      layers:d?.model?.parts.map(p=>p.name),summary:d?.model?.text,
      queued:(s.prints||[]).filter(j=>j.by===n&&j.layers).map(({id,x,z,layers})=>({id,x,z,layers})),
      library:library.map(q=>q.ref),placed:s.forms.filter(t=>t.by===n&&library.some(q=>q.ref===t.ref)).map(t=>t.id)}
  }
  if(kind==='dress')return {outfit:s.cast[n].look.outfit,changed:s.castRev>0,requested:['sporty','evening','casual','sporty','evening'][i]}
  if(kind==='blocks'||kind==='building')return {cells,types,makes:s.grid.makes,bag:s.people[n].bag,printer:s.grid.fabricator,forms:s.forms}
  if(kind==='workshop')return {things,devices:s.work?.devices,items:things.map(t=>s.items[t.id])}
  return {}
}
