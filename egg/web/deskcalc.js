import {calculator} from './code.js'
const units={mm:['length',.001],cm:['length',.01],m:['length',1],km:['length',1000],in:['length',.0254],ft:['length',.3048],g:['mass',.001],kg:['mass',1],lb:['mass',.45359237],s:['time',1],min:['time',60],h:['time',3600],w:['power',1],kw:['power',1000],c:['temp',1],f:['temp',5/9,-32],k:['temp',1,-273.15],deg:['angle',Math.PI/180],rad:['angle',1]}
export function calculate(input){
  const m=/^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+to\s+([a-z]+)$/i.exec(input.trim())
  if(m){
    const a=units[m[2].toLowerCase()],b=units[m[3].toLowerCase()]
    if(!Array.isArray(a)||!Array.isArray(b)||a[0]!==b[0]||!Number.isFinite(+m[1]))throw Error('Choose matching units, e.g. 20 C to F or 5 kg to g.')
    return {answer:+(((+m[1]+(a[2]||0))*a[1]/b[1])-(b[2]||0)).toPrecision(10)+' '+m[3]}
  }
  if(input.length>300||!/^[-+*/%()., 0-9a-zA-Z_]+$/.test(input)||/\b(range|list|set|dict|tuple|sorted|sum|zip|for)\b/.test(input))throw Error('Use a numeric expression in x, up to 300 characters.')
  return calculator(input)
}
