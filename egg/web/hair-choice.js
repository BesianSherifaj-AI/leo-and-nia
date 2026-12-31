// Shared by cast and wardrobe. No renderer or clock needed in the worker.
import {looks} from './cast.js'
import {msg} from './lang.js'

export const hairStyles=Object.freeze([
  'short','bob','long','curly','spiky','cap','bald',
  'ponytail','halfup','part','fade','tied','curls'
])
// Old saves keep the same body inference and do not roll a random cut.
// The mirror offers and accepts only the current catalogue.
const retired={bun:'bob',wavy:'part',fringe:'halfup',braid:'ponytail'}
export const savedHairStyle=s=>typeof s==='string'&&Object.hasOwn(retired,s)?retired[s]:s
export const hairColours=Object.freeze({
  black:'#201b20',brown:'#49312b',chestnut:'#743e2c',auburn:'#893c27',
  copper:'#b35c33',blonde:'#d9b36a',blond:'#d9b36a',platinum:'#eee1c7',
  grey:'#8a8f98',gray:'#8a8f98',silver:'#bfc1cb',white:'#ece8df',
  red:'#b0412f',pink:'#da7995',purple:'#794990',blue:'#3f5fa8',
  teal:'#287574',green:'#397655'
})
export const hairHelp='At the wardrobe mirror choose style ('+hairStyles.join(', ')+
  '), hair (dye), roots or any combination. Use #RRGGBB or '+Object.keys(hairColours).join(', ')+
  '. '+String(msg('Leo and Nia can use "natural" or "default" for hair to restore their own colour.'))+
  ' Use roots "default" to remove a root tint. Leave fields blank to keep them. You can decline or do nothing.'

// Read the cast defaults at call time. The mirror and Dressing room use the same
// limits for each resident's approved body, including saved body overrides.
const castHair=who=>who==='Leo'||who==='Nia'?looks[who]:null
export function fixedHairLimits(who,look){
  const base=castHair(who),fixed=!!base&&look.body!==(who==='Leo'?'woman':'man')
  // The own hair of the detailed bodies takes one dye. Another cut brings strands that can carry a root tint.
  const own=look.style==null||savedHairStyle(look.style)===base?.style||look.style==='bald'
  return {cut:false,roots:fixed&&own&&!!look.roots}
}

const clean=v=>v==null?'':typeof v==='string'?v.trim().toLowerCase():null
const colour=v=>Object.hasOwn(hairColours,v)?hairColours[v]:/^#[0-9a-f]{6}$/.test(v)?v:null
const fail=text=>({ok:false,text,seconds:0,pending:false})
const legacyBody=style=>['bun','long','bob','curly'].includes(style)?'woman':'man'

// The wear action supplies the actor and continuous time at the mirror, never
// fields from a resident's answer. It can discard an interrupted job safely.
export function planHair(s,who,choice){
  const person=s?.cast&&Object.hasOwn(s.cast,who)&&s.cast[who],look=person?.look
  if(!look)return fail('No saved look for this resident.')
  if(!choice||typeof choice!=='object'||Array.isArray(choice)||
    Object.keys(choice).some(key=>!['style','hair','roots'].includes(key)))
    return fail('Choose only style, hair or roots for your own hair.')
  const style=clean(choice.style),hair=clean(choice.hair),roots=clean(choice.roots)
  if(style!==''&&!hairStyles.includes(style))return fail('Choose a style from '+hairStyles.join(', ')+'.')
  const restore=hair==='natural'||hair==='default',dye=restore?castHair(who)?.hair:colour(hair)
  if(hair!==''&&!dye)return fail('Use a named hair colour or #RRGGBB.')
  if(roots!==''&&roots!=='default'&&!colour(roots))return fail('Use a named root colour, #RRGGBB or default.')
  const next={...look},changes=[]
  if(style&&style!==look.style){
    // Old custom residents inherit their body from the cut in bodies.js.
    // Pin that same body only when a different cut would change the fit.
    if(!look.body&&who!=='Leo'&&who!=='Nia'&&legacyBody(style)!==legacyBody(look.style))
      next.body=legacyBody(look.style)
    next.style=style
    changes.push('style '+style)
  }
  if(dye&&dye!==look.hair){
    next.hair=dye
    changes.push(restore?String(msg('hair natural')):'hair '+hair)
  }
  if(roots==='default'&&look.roots!=null){
    delete next.roots
    changes.push('root tint removed')
  }else if(roots&&roots!=='default'&&colour(roots)!==look.roots){
    next.roots=colour(roots)
    changes.push('roots '+roots)
  }
  if(!changes.length)return {ok:true,text:'Hair unchanged.',seconds:0,pending:false}
  const seconds=next.hair!==look.hair||next.roots!==look.roots?5:3
  return {pending:true,seconds,changes,next}
}

export function hairChoice(s,who,choice,{atMirror=false,elapsed=0}={}){
  const plan=planHair(s,who,choice)
  if(!plan.pending)return plan
  if(atMirror!==true)return fail('Go to the wardrobe mirror to change your hair.')
  const {seconds,changes,next}=plan
  if(!Number.isFinite(elapsed)||elapsed<0)return fail('Could not measure time at the mirror.')
  if(elapsed<seconds)return {ok:false,pending:true,seconds,text:'Stay at the mirror for '+Math.ceil(seconds-elapsed)+' more seconds.'}
  s.cast[who].look=next
  s.castRev=(s.castRev||0)+1
  const {cut,roots}=fixedHairLimits(who,next)
  const covered=cut||roots?' '+String(msg('Your own hair keeps its shape. Only the dye colour shows.')):
    next.headwear?' Your '+next.headwear+' covers some hair.':next.style==='bald'?' No scalp hair is visible.':''
  return {ok:true,pending:false,seconds,text:'At the mirror, saved '+changes.join(', ')+'.'+covered}
}

// The wardrobe owns the job. Keep its continuation in plain JSON so a
// cancelled, interrupted or restored step cannot affect the other resident.
export function hairAtMirror(s,who,choice,job,atMirror,dt){
  if(!job||typeof job!=='object')return fail('No active wardrobe step.')
  if(!atMirror||!Number.isFinite(dt)||dt<0){
    delete job.hairStep
    return fail('Hair unchanged. Stay at the wardrobe mirror to finish.')
  }
  if(!job.hairStep){
    const result=hairChoice(s,who,choice,{atMirror:true})
    if(result.pending)job.hairStep={who,choice:{...choice},elapsed:0}
    return result
  }
  const task=job.hairStep
  if(task.who!==who)return fail('This mirror step belongs to a different resident.')
  task.elapsed+=dt
  const result=hairChoice(s,who,task.choice,{atMirror:true,elapsed:task.elapsed})
  if(!result.pending)delete job.hairStep
  return result
}
