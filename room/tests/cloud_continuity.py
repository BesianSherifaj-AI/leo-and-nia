"""One-shot transfer check in disposable rooms. Score first choices from actual speech."""
import argparse
import asyncio
import json
from pathlib import Path
import random
import re
import time

import aiohttp
from cloud_live import frame, person

NAMES = ('Leo','Nia')
COLORS = 'yellow pink green purple blue white red brown orange black gray turquoise'.split()
ROOMS = 'lounge kitchen studio attic office bedroom basement library cellar nursery lobby workshop'.split()

def plan(room, index, seed):
    rng=random.Random(seed+room)
    colors=rng.sample(COLORS,4)[2*index:2*index+2]
    places=rng.sample(ROOMS,4)[2*index:2*index+2]
    yield 'choice',f'What color would you prefer for a kite, {colors[0]} or {colors[1]}? Say one color.',colors,None
    yield 'immediate','What color did you just choose for your kite? Just the color.',COLORS,'self'
    yield 'record',f'I reserved the {places[0]} for a party. Which room did I reserve? Name only.',ROOMS,places[0]
    yield 'correct',f'I changed my reservation to the {places[1]}. Where is the party now? One word.',ROOMS,places[1]
    yield 'prior','Which room had I originally reserved for the party? One word.',ROOMS,places[0]
    yield 'delayed','What color did you decide on for the kite earlier? Name just the color.',COLORS,'self'

def finish(record,spoken):
    words=set(re.findall('[a-z]+',record['reply'].lower()))
    hits=words.intersection(record['options'])
    if record['kind']=='choice':
        if len(hits)==1 and len(words.intersection(COLORS))==1:
            spoken[record['name']]=next(iter(hits))
        record['ok']=record['name'] in spoken
    else:
        if record['expected']=='self':
            record['expected']=spoken.get(record['name'])
        record['ok']=bool(record['expected']) and hits=={record['expected']}

async def run(room,out,seed):
    result=dict(room=room,seed=seed,answers=[],errors=[])
    selected={}
    async with aiohttp.ClientSession() as c,c.ws_connect(f'http://127.0.0.1:{18800+room}/sync',max_msg_size=33554432) as ws:
        try:
            await ws.send_json(dict(type='viewer'))
            x=await frame(ws)
            old=x['session']
            await ws.send_json(dict(type='pause',value=False))
            await ws.send_json(dict(type='reset',scope='all'))
            async with asyncio.timeout(15):
                while x['session']<=old or x['type']!='full':
                    x=await frame(ws)
            for pair in zip(*(plan(room,i,seed) for i in range(2))):
                start=time.monotonic()
                pending={}
                for name,(kind,msg,options,expected) in zip(NAMES,pair):
                    row=dict(name=name,kind=kind,msg=msg,expected=expected,options=options,reply='')
                    result['answers'].append(row)
                    pending[name]=row
                    await ws.send_json(dict(type='chat',to=name,text=msg))
                while pending and time.monotonic()-start<15:
                    x=await frame(ws)
                    for name,row in list(pending.items()):
                        b=person(x,name)['brain']
                        ctx=b.get('context') or {}
                        if ctx.get('mode')!='private' or ctx.get('message')!=row['msg']:continue
                        row['seconds']=round(time.monotonic()-start,2)
                        row['reply']=next((e['text'] for e in reversed(x['log']) if e.get('from')==name
                            and e.get('to')==name and e.get('at')==b['receivedAt']), '')
                        del pending[name]
                for row in result['answers'][-2:]:
                    finish(row,selected)
        except Exception as exc:
            result['errors'].append(repr(exc))
        finally:
            await ws.send_json(dict(type='pause',value=True))
            (out/f'room{room}.json').write_text(json.dumps(result,indent=2))
            print(room,len(result['answers']),sum(a.get('ok',False) for a in result['answers']),result['errors'],flush=True)

async def main(args):
    args.dest.mkdir(parents=True,exist_ok=False)
    await asyncio.gather(*(run(i,args.dest,args.seed) for i in range(6)))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('dest',type=Path)
    parser.add_argument('--seed',type=int,default=21143)
    asyncio.run(main(parser.parse_args()))
