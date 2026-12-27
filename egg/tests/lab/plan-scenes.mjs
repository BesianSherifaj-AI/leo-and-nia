import {placeCommand} from '../../web/plans.js'
import {printStep} from '../../web/store.js'
export const trials={
  shed:'foundation 0 0 4.28 3.28 .045 granite;level .045;floor 0 0 4 3 .1 walnut;level .145;room 0 0 4 3 2.5 oak;door -1.05 1.42 1.06 2.1;window .65 1.42 1.65 1.3 .8;level 2.44;box 0 -1.35 3.78 .105 .21 walnut;repeat 3 0 1.29;level 2.645;gable 0 0 4 3 .85 oak',
  bridge:'bridge -5.5 0 5.5 0 2 teak',
  tower:'tower 0 0 5 6 5.4 limestone;door 0 2.92 1 2.15;stairs -1 0 1.2 4 2.7 oak;level 2.6;floor 0 -2.36 4.8 .95 .1;level 2.7;stairs 1 0 1.2 4 2.7 180 oak;level 5.4;pyramid 0 0 5.3 6.3 1.5 slate',
  street:'street -7 0 7 0 4;lights -6 2.8 6 2.8 5;hedge -7 -3 7 -3 1.2'
}
export function scene(s,name='shed',preview=false){
  const r=placeCommand(s,'Leo',{op:preview?'preview':'build',source:trials[name],name,...(name==='bridge'?{x:17,z:8}:{})})
  if(!r.ok)throw Error(r.text)
  if(preview)return r
  while(s.prints?.length)printStep(s,.1)
  return s.printed.at(-1)
}
export default function(s,{query,report}){
  report.plan=scene(s,query.get('example')||'shed',query.has('preview'))
}
