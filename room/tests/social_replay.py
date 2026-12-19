"""Compare short dialogue formats on a recorded set with the resident gateways idle."""
import asyncio, json, argparse, re, time
from pathlib import Path
from collections import Counter
import aiohttp

def prompts(thread, question, name, style):
    cue="\n".join(thread)
    now=question
    if style=="direct":
        return [dict(role='system',content="Answer the latest question concisely. Earlier user messages for context:\n"+cue),
                dict(role='user',content=now)]
    if style=="history":
        return [dict(role='system',content=f"You are {name}. Earlier messages are context. Follow the latest request precisely."),
                dict(role='user',content=(f"Earlier:\n{cue}\n\n" if cue else "")+now)]
    if style=="check":
        return [dict(role='system',content="Solve the latest question carefully. Respond with the requested answer only."),
                dict(role='user',content=("Previously, in order:\n"+cue+"\n\n" if cue else "")+"New question: "+now)]
    if style=="body":
        return [dict(role="system",content=f"You are {name} responding to the current speaker. The earlier turns and physical reading are background information. Honor the format requested."),
                dict(role="user",content="Current observation: standing, no items held. Visible: desk, board, pen, apple.\n"+
                     ("Earlier conversation:\n"+cue+"\n\n" if cue else "")+now)]
    raise ValueError(style)

async def compare(c,url,model,thread,question,name,style):
    """Compare an independent evidence note against plain context, using the same observations."""
    context="\n".join(thread)
    cue=("Earlier messages in order:\n"+context+"\n\n" if context else "")+"Latest message: "+question
    async def ask(system,body,keys):
        fields={k:dict(type="string",maxLength=120) for k in keys}
        schema=dict(type='object',properties=fields,required=list(fields),additionalProperties=False)
        payload=dict(model=model,max_tokens=190,temperature=0,
                     messages=[dict(role='system',content=system),dict(role='user',content=body)],
                     response_format=dict(type="json_schema",json_schema=dict(name="replay",strict=True,schema=schema)))
        async with c.post(url,json=payload) as res:
            res.raise_for_status()
            raw=(await res.json())['choices'][0]['message']['content']
            try:return json.loads(raw)[keys[-1]]
            except (ValueError,KeyError):return ''
    system=f"You are {name}. Answer the latest message concisely in reply. Follow the requested format exactly."
    if style=="plain":
        return await ask(system,cue,['reply'])
    if style=="update":
        return await ask(system+" Summarize the evidence and resulting situation before giving your reply.",cue,['evidence','result','reply'])
    if style=="facts":
        note=await ask("Write a short record of the relevant facts, using names and simple relationships. Apply changes in order. Leave out questions.",cue,['note'])
    elif style=="verify":
        note=await ask("Solve the most recent question using the evidence. Identify relevant facts, then derive the updated state. The note should state the result.",cue,['facts','note'])
    return await ask(system,cue+"\nSuggested interpretation to check: "+note,['reply'])

async def main(args):
    args.out.mkdir(exist_ok=False,parents=True)
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as c:
        async def room(i):
            records=json.loads((args.src/f"room{i}.json").read_text())["answers"]
            async def resident(name,style):
                out=[]
                thread=[]
                for turn in [r for r in records if r["name"]==name]:
                    if args.compare:
                        text=await compare(c,f'http://127.0.0.1:{19200+i if i else 1234}/v1/chat/completions',
                                           "evolution-"+name.lower(),thread,turn['msg'],name,style)
                        words=re.findall('[a-z]+',text.lower())
                        hits=set(words)&set(turn['choices'])
                        out.append(dict(name=name,style=style,kind=turn['kind'],reply=text,exact=words==[turn['expected']],
                                        match=hits=={turn['expected']}))
                        thread=(thread+[turn['msg']])[-4:]
                        continue
                    prompt=prompts(thread,turn["msg"],name,style)
                    payload=dict(model="evolution-"+name.lower(),messages=prompt,max_tokens=80,temperature=0)
                    if style=="check":
                        fields={k:dict(type="string",maxLength=75) for k in ('evidence','answer')}
                        schema=dict(type='object',properties=fields,required=list(fields),additionalProperties=False)
                        payload.update(response_format=dict(type="json_schema",json_schema=dict(name="replay",strict=True,schema=schema)))
                    async with c.post(f'http://127.0.0.1:{19200+i if i else 1234}/v1/chat/completions',json=payload) as res:
                        res.raise_for_status()
                        text=(await res.json())['choices'][0]['message']['content']
                    if style=='check':
                        try:text=json.loads(text)['answer']
                        except (ValueError,KeyError):text=''
                    words=re.findall('[a-z]+',text.lower())
                    hits=set(words)&set(turn['choices'])
                    out.append(dict(name=name,style=style,kind=turn['kind'],reply=text,exact=words==[turn['expected']],
                                    match=hits=={turn['expected']}))
                    thread.append(turn['msg'])
                    thread=thread[-4:]
                return out
            styles=('plain','update','facts','verify') if args.compare else ('direct','history','check','body')
            items=await asyncio.gather(*(resident(name,style) for name in ('Leo','Nia') for style in styles))
            results=sum(items,[])
            (args.out/f'room{i}.json').write_text(json.dumps(results,indent=2))
            return results
        rows=sum(await asyncio.gather(*(room(i) for i in range(6))),[])
        for k in ('match','exact'):
            print(k,Counter(r['style'] for r in rows if r[k]),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument("src",type=Path)
    p.add_argument("out",type=Path)
    p.add_argument("--compare",action='store_true')
    asyncio.run(main(p.parse_args()))
