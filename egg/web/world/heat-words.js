import {create,read} from './heat.js'

// One set of words for the warmth of a dish, for the hand, the contact sense and the tongue.
// Exclusive upper limits in °C, the same bands as the held objects of senses.js.
const bandsC=[[10,'cold'],[25,'cool'],[40,'warm'],[Infinity,'hot']]

// The word for the real temperature of a dish. A dish without a heat body, or in a damaged
// network, has its timer only: hot, or null for nothing known.
export function dishHeat(s,id,food){
  let tempC
  if(s.thermal?.bodies?.length)try{tempC=read(create(s.thermal),id)?.tempC}
  catch(e){if(!(e instanceof TypeError||e instanceof RangeError))throw e}
  return Number.isFinite(tempC)?bandsC.find(([limit])=>tempC<limit)[1]:food.hot>s.time?'hot':null
}

// The taste was written when the dish came from the fire, so its texture may say warm or hot.
export const heatPhrase={hot:'still hot',warm:'still warm',cool:'cool by now',cold:'cold by now'}
export function tasteOfHeat(text,word){
  if(!word)return text
  const named=/\b(?:warm|hot)\b/
  return word!=='hot'&&named.test(text)?text.replace(named,word):text+', '+heatPhrase[word]
}
