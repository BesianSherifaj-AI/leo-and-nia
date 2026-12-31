import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const directory = new URL('../../../docs/hud/bench/',import.meta.url)
const probe = () => readFileSync(new URL('probe.js',import.meta.url),'utf8')
export const conditions = {
  desktop: {viewport:[1440,900], scale:1, label:'1440 × 900 at DPR 1'},
  narrow: {viewport:[390,844], scale:1, label:'390 × 844 at DPR 1'},
  dpr2: {viewport:[1440,900], scale:2, label:'1440 × 900 at DPR 2'},
  zoom200: {viewport:[720,450], scale:2, label:'720 × 450 at DPR 2, 200% zoom proxy'}
}

export function shotLists(source = probe()) {
  return Object.fromEntries(Object.entries(conditions).map(([condition,{viewport,scale}]) => {
    const list = ['S1','S5','S4','S6'].flatMap(scenario => (['S1','S5'].includes(scenario) ? ['timing','evidence'] : ['evidence']).flatMap(phase => {
      const repeat = condition === 'desktop' && ['S1','S5'].includes(scenario)
      return (repeat ? ['A','B','B','A','A','B'] : ['A','B']).map((variant,index) => {
        const run = index+1, pair = Math.floor(index/2)+1
        const args = {scenario,variant,run,pair,condition,phase,warmup:10000,window:30000}
        const name = `observer-bench-1-${condition}-${scenario}-${phase}-${variant}-${run}`
        return {name,page:'studio',live:true,viewport,scale,prefs:{quality:'mid'},steps:[
          {wait_for:'.observer-master'},
          {eval:source+'\nreturn null'},
          {eval:`return await window.hudBench.run(${JSON.stringify(args)})`},
          {shot:name}
        ]}
      })
    }))
    return [condition+'.json',list]
  }))
}

export function writeShots(base = directory) {
  const output = new URL('shots/',base)
  mkdirSync(output,{recursive:true})
  mkdirSync(new URL('runs/',base),{recursive:true})
  for (const [name,list] of Object.entries(shotLists())) writeFileSync(new URL(name,output),JSON.stringify(list,null,2)+'\n')
  return fileURLToPath(output)
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) console.log(writeShots())
