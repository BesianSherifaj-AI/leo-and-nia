import test from 'node:test'
import assert from 'node:assert/strict'
import {createPlaybackEcho} from '../web/micecho.js'

test('phone voice WAV playback is audible until it pauses or fails to play',async()=>{
  let now=40,refuse=false
  class Media extends EventTarget{
    constructor(src){super();this.src=src;this.currentSrc=src}
    play(){return refuse?Promise.reject(Error('blocked')):Promise.resolve()}
  }
  const env={HTMLMediaElement:{prototype:Media.prototype},performance:{now:()=>now},location:{href:'http://game.test/'}}
  const echo=createPlaybackEcho(env),voice=new Media('/voice/x.wav?k=3'),other=new Media('/music/x.wav')
  await voice.play();await other.play()
  assert.deepEqual(echo.voices(),[[40,Infinity]])
  now=90;voice.dispatchEvent(new Event('ended'))
  assert.deepEqual(echo.voices(),[[40,90]])
  refuse=true
  await new Media('/voice/y.wav').play().catch(()=>{})
  assert.deepEqual(echo.voices().at(-1),[90,90])
  echo.close()
})
