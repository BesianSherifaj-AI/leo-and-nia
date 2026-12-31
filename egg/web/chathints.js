// What the stream page tells viewers to type. The third word is the kind that
// egg/audience.py makes of it. test_chat_hints.py sends every line through the real filter.
import {msg} from './lang.js'

export const hints=[
  ['!draw a fox',msg('Suggest a drawing'),'draw'],
  ['!build a castle',msg('Suggest a build'),'build'],
  ['!play something calm',msg('Request music'),'music'],
  ['!ask how was your day',msg('Ask a question'),'ask'],
  ['!weather snow',msg('Change the sky'),'weather'],
  ['!plant tulips',msg('Suggest a flower'),'garden'],
  ['!dance',msg('Request a dance'),'dance'],
  ['!game',msg('Suggest a game'),'game']
]
