// What a resident is doing, in the language of whoever is looking. The simulation keeps
// these names in English, because residents read them in their own records. Screens pass
// them through here. Free text (an idea, a title, a wish) comes back as it was written.
import {getLanguage,msg,statusLabel,t} from './lang.js'

// The activities of the catalog, the states between them and the choices of a chat vote.
export const activityLabels=['Drawing','Building','Building outside','Inventing','Playing football','Busy','Out for a walk','Making music','Dancing',
  'Shooting hoops','Tic-tac-toe','Gardening','Talking','High five','At the computer','Cooking','At the telescope','In the gallery','Writing',
  'Having a snack','Sleeping','Changing the lights','Stretching','Being themselves','Looking around','Doing nothing','Watching',
  'Listening to you','Listening to the stream','Busy for you','Deciding what to do','On the way','Following','Walking in circles','Riding','Greeting','Kicking the ball','Moving','Looking','Free',
  'Finishing the drawing','Getting a pen','Positioning the pen','Walking to the board','Waiting for the board','Thinking about the next stroke','Paused','Putting something down','No pen is free',
  'Question','Build something big','Draw a picture','Play the piano','Tic-tac-toe match','Hoops contest','Dance party','Work in the garden']
// The dictionary already uses these two words for something else: a house, and a page somebody follows.
export const activityKeys={Building:'Building (activity)',Following:'Following (on foot)'}
const fixed=new Set(activityLabels)

// While somebody draws, the label may also name the person they wait for.
export const drawingText=label=>{const waits=statusLabel(label);return waits===label?activityText(label):waits}
export function activityText(label){
  if(!fixed.has(label))return label
  const key=activityKeys[label]
  if(!key)return msg(label)
  const message=msg(key)
  message.toString=()=>getLanguage()==='en'?label:t(key)
  return message
}
