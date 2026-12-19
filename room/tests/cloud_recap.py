"""Ask about a completed, unprompted conversation without giving away a topic."""
import argparse
import asyncio
import json
from pathlib import Path
import time

import aiohttp
from cloud_live import frame, person

async def ask(i,client,source,dest):
    path=source/f'room{i}.json'
    transcript=json.loads(path.read_text())['public']
    name,peer=('Leo','Nia')[::1 if i%2==0 else -1]
    question=f'{name}, what were you and {peer} just talking about? Tell me one specific thing {peer} said.'
    data=dict(room=i,speaker=name,peer=peer,question=question,answer='',source=path.as_posix(),errors=[])
    async with client.ws_connect(f'http://127.0.0.1:{18800+i}/sync',max_msg_size=33554432) as ws:
        resumed=False
        try:
            await ws.send_json(dict(type='viewer'))
            x=await frame(ws)
            serial=x['serial']
            logged={e['id']:e['text'] for e in x['log']}
            if not (x['paused'] and transcript and logged.get(transcript[-1]['id'])==transcript[-1]['text']):
                raise ValueError('The paused room must match the recorded conversation')
            await ws.send_json(dict(type='pause',value=False))
            resumed=True
            await ws.send_json(dict(type='chat',text=question))
            start=time.monotonic()
            async with asyncio.timeout(22):
                while True:
                    x=await frame(ws)
                    b=person(x,name)['brain']
                    ctx=b.get('context') or {}
                    if ctx.get('mode')!='room' or ctx.get('message')!=question:continue
                    data['answer']=next((e['text'] for e in x['log'] if e['id']>serial and e.get('from')==name
                                         and not e.get('to') and e['at']==b.get('receivedAt')),'')
                    data['wall']=round(time.monotonic()-start,2)
                    break
        except Exception as exc:
            data['errors'].append(repr(exc))
        finally:
            if resumed:await ws.send_json(dict(type='pause',value=True))
            (dest/path.name).write_text(json.dumps(data,indent=2))
            print(i,name,data['answer'],data['errors'],flush=True)
    return not data['errors']

async def main(args):
    args.dest.mkdir(parents=True,exist_ok=False)
    async with aiohttp.ClientSession() as client:
        ok=await asyncio.gather(*(ask(i,client,args.source,args.dest) for i in range(6)))
    if not all(ok):raise SystemExit(1)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('source',type=Path)
    p.add_argument('dest',type=Path)
    asyncio.run(main(p.parse_args()))
