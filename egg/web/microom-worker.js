import {compare} from './microom.js'
onmessage=({data})=>postMessage(compare(data.ref,data.mic))
