"""Test transfer of a fresh fact from one resident to another in disposable rooms."""
import argparse, asyncio, json, re, time
from pathlib import Path
import aiohttp
from cloud_live import frame, person

PLACES=('harbor','market','garden','lake','tower','bridge','theater','station','square','airport','stadium','bakery')
async def once(c,room,reverse,choose=False):
    url=f'http://127.0.0.1:{18800+room}/sync'
    sender,receiver=('Leo','Nia') if (room+reverse)%2==0 else ('Nia','Leo')
    place=PLACES[room+6*reverse]
    prompt=f'{sender}, please tell {receiver} out loud that our meeting place is the {place}.'
    question=f'{receiver}, where did {sender} say we should meet? Give the place only.'
    options=[]
    if choose:
        # None of the host's messages identifies the answer. The choice exists
        # only after a speaker makes it. Multiple or missing choices fail.
        options=[PLACES[(room+6*reverse+i)%len(PLACES)] for i in (0,4,8)]
        prompt=(f'{sender}, where would you like to meet? Choose one of the following places '
                f'and tell {receiver} your choice out loud. The {options[0]}, {options[1]} or {options[2]}?')
        place=''
    data=dict(room=room,sender=sender,receiver=receiver,place=place,prompt=prompt,
              options=options,question=question,said='',answer='',heard=False,success=False,errors=[])
    def mentions(text):return set(re.findall('[a-z]+',text.lower()))&set(PLACES)
    def says(text):return bool(place) and mentions(text)=={place}
    async with c.ws_connect(url,max_msg_size=33554432) as ws:
        try:
            await ws.send_json(dict(type='viewer'))
            x=await frame(ws)
            old=x['session']
            await ws.send_json(dict(type='pause',value=False))
            await ws.send_json(dict(type='reset',scope='all'))
            async with asyncio.timeout(12):
                while x['session']<=old or x['type']!='full':x=await frame(ws)
            for who,prompt,field in ((sender,prompt,'said'),(receiver,question,'answer')):
                serial=x['serial']
                await ws.send_json(dict(type='chat',text=prompt))
                start=time.monotonic()
                while time.monotonic()-start<14:
                    x=await frame(ws)
                    b=person(x,who)['brain']
                    ctx=b.get('context') or {}
                    if ctx.get('message')!=prompt or ctx.get('mode')!='room':continue
                    data[field]=next((e['text'] for e in x['log'] if e['id']>serial and
                        e.get('from')==who and not e.get('to') and e.get('at')==b['receivedAt']),'')
                    data[field+'Sec']=round(time.monotonic()-start,2)
                    if field=='answer':
                        data['heard']=any('s ago '+sender+': ' in m and says(m) for m in ctx.get('memory',[]))
                    break
                # Allow the listener to process what they actually heard.
                if field=='said':
                    if choose:
                        named=mentions(data['said'])
                        if len(named)==1 and named.issubset(options):
                            data['place']=place=named.pop()
                    sent=x['now']
                    while x['now']<sent+4 and time.monotonic()-start<19:
                        x=await frame(ws)
                        ctx=person(x,receiver)['brain'].get('context') or {}
                        if ctx.get('mode')=='peer' and ctx.get('message')==data['said']:break
            data['success']=says(data['said']) and data['heard'] and says(data['answer'])
        except Exception as exc:data['errors'].append(repr(exc))
        finally:await ws.send_json(dict(type='pause',value=True))
    return data

async def main(dest,choose=False):
    dest.mkdir(parents=True,exist_ok=False)
    async with aiohttp.ClientSession() as c:
        for i in (0,1):
            rows=await asyncio.gather(*(once(c,j,i,choose) for j in range(6)))
            (dest/f'round{i}.json').write_text(json.dumps(rows,indent=2))
            print(i,sum(x['success'] for x in rows),sum(x['heard'] for x in rows),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('dest',type=Path)
    p.add_argument('--choose',action='store_true',help='Let the sender choose the meeting place.')
    args=p.parse_args()
    asyncio.run(main(args.dest,args.choose))
