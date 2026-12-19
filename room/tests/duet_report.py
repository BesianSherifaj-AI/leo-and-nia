"""Build a read-only review from exported observations. No model or server calls."""
from argparse import ArgumentParser
from collections import Counter
from html import escape
from pathlib import Path
from statistics import median
import re

from social_metrics import inventory, language, load, transfers
from social_report import CSS, panel, relay, table

def observation(root, folder, duration):
    """Trace replies to other speakers, never to a consecutive line by timestamp alone."""
    totals=Counter()
    delays=[]
    real=[]
    speakers=set()
    transcripts=[]
    for i in range(6):
        row=load(root/folder/f'room{i}.json')
        assert row['room']==i and duration<=row['wall']<duration+10
        lines=row['public']
        totals.update(lines=len(lines),errors=len(row['errors']))
        totals['rooms']+=any(t['reply'] for t in lines)
        history=[]
        depth={}
        rendered=[]
        for number,e in enumerate(lines):
            parent=None
            if e['reply']:
                parent=next(k for k in reversed(range(number)) if history[k]['name']!=e['name']
                            and history[k]['text']==e['heard'] and
                            ('parent' not in e or history[k]['id']==e['parent']))
                delays.append(e['at']-history[parent]['at'])
                if 'wall' in e:real.append(e['wall']-history[parent]['wall'])
                speakers.add((i,e['name']))
                totals['answers']+=1
                totals['later']+=int(history[parent]['reply'])
                totals['withoutQuestion']+=not any(ch in history[parent]['text'] for ch in '?？')
            elif 'turns' in row and not e.get('heard') and any(
                    t['name']==e['name'] and t['mode']=='self' and t['finished']==e['at']
                    and t['spoke'] for t in row['turns']):
                totals[e['name']+'Starts']+=1
            depth[number]=1 if parent is None else depth[parent]+1
            history.append(e)
            who=escape(e['name'])
            mark='↳' if parent is not None else '•'
            rendered.append(f'<div class="line {who}"><time>{e["at"]:.1f}s</time>'
                            f'<b>{mark} {who}</b><span>{escape(e["text"])}</span></div>')
        totals['actions']+=sum(len(a) for a in row['actions'].values())
        totals['repeats']+=len(lines)-len(set(e['text'].casefold().strip() for e in lines))
        title=f'Room {i+1} · {len(lines)} lines · longest exchange {max(depth.values(),default=0)}'
        transcripts.append(panel(title,''.join(rendered) or '<p>Neither spoke.</p>'))
    totals['delay']=f'{median(delays):.2f} s' if delays else '—'
    totals['elapsed']=f'{median(real):.2f} s' if real else '—'
    totals['speakers']=len(speakers)
    return totals,''.join(transcripts)

def recap(root, extended):
    folder=root/('recap'+extended)
    if not folder.is_dir():return ''
    rows=[]
    for i in range(6):
        r=load(folder/f'room{i}.json')
        assert r['room']==i
        previous=load(root/('long'+extended)/f'room{i}.json')['public']
        peer=[escape(e['text']) for e in previous if e['name']==r['peer']]
        rows.append([f"{i+1} · {escape(r['speaker'])}",'<br>'.join(peer[-3:]) or '—',escape(r['answer'] or '—')])
    return panel('What they remembered from their own conversation',
        '<p>After three minutes, the test asked one person in each room for a detail their partner mentioned. The question gave no topic hint. Each person could use their own recent conversation history, including up to eight public lines with speaker names. Compare the answer with the last three partner lines or read the full exchange above.</p>'+
        table(['Room and respondent','Partner’s recent words','Answer'],rows))

def memory(root, run):
    rows=[load(root/run/f'room{i}.json') for i in range(6)]
    assert all(not r['errors'] and len(r['answers'])==12 for r in rows)
    return Counter(a['kind'] for r in rows for a in r['answers'] if a['ok'])

def speech(root,label):
    return language(root,*[prefix+label for prefix in ('logic','holdout','novel')])

def misses(root,label):
    rows=[]
    for prefix in ('logic','holdout','novel'):
        for i in range(6):
            r=load(root/(prefix+label)/f'room{i}.json')
            for a in r['answers']:
                if a['correct'] and re.findall(r'\w+',a['reply'].lower())==[a['expected']]:continue
                rows.append([escape(f"{i+1} · {a['name']} · {a['kind']}"),escape(a['msg']),
                             escape(a['expected']),escape(a.get('reply') or '—')])
    return table(['Room and speaker','Question','Expected','What they said'],rows) if rows else '<p>All exact.</p>'

def build(root, prior, tag, extended):
    base=speech(prior,'C4')
    split=speech(prior,'C12')
    now=speech(root,tag)
    fresh=language(root,'fresh'+tag)
    old,_=observation(prior,'freeC12',90)
    small,_=observation(prior,'freeC3',90)
    test,first=observation(root,'free'+tag,90)
    repeat,second=observation(root,'again'+tag,90)
    long,third=observation(root,'long'+extended,180)
    detail=(f'<p>{long["speakers"]} of 12 people replied. Of {long["answers"]} linked replies, '
            f'{long["withoutQuestion"]} followed a line without a question mark. '
            f'The median gap was {long["elapsed"]} in real time. The rooms logged {long["errors"]} errors.</p>')
    rows=[]
    for k,label in [('exact','Exact answers / 216'),('target','Correct choice mentioned / 216'),
                    ('answered','Any answer / 216'),('medianReplySeconds','Median time for a reply'),
                    ('paired','Partner replies within test / 18')]:
        rows.append([label,*[f'{x[k]:.2f} s' if k=='medianReplySeconds' else x[k] for x in (base,split,now)]])
    for kind in ('binding','recall','revision','followup','order','deduction'):
        rows.append([kind.capitalize()+' / 36',*[x['exactByKind'][kind] for x in (base,split,now)]])
    answers=table(['Measured outcome','2B','Prior split','New split'],rows)
    rows=[[label,*[x[k] for x in (small,old,test,repeat)]] for k,label in (
        ('lines','Public lines'),('answers','Direct replies'),('later','Third turn or later'),
        ('withoutQuestion','Replies to a line without a question mark'),
        ('rooms','Rooms with replies'),('speakers','People replying / 12'),('delay','Median gap in room time'),
        ('elapsed','Median gap in real time'),('repeats','Repeated lines'),
        ('actions','Recorded actions'),('errors','Logged errors'))]
    free=table(['90 seconds','2B','Prior split','Run A','Run B'],rows)
    mem=memory(root,'continuity'+tag)+memory(root,'delayed'+tag)
    relay_pass=sum(r['success'] for r in relay(root,'relay'+tag))
    choices=sum(r['success'] for r in relay(root,'choice'+tag))
    info=inventory(root,'inventory'+tag)
    grip=table(['Room and speaker','Hand sensors','Answer'],[
        [f"{v['room']+1} · {escape(v['name'])}",
         escape(', '.join(map(str,v['held'])) or 'Empty') if v['text'] else '—',
         escape(v['text'] or '—')] for v in info['words']])
    hands=transfers(root,'hand'+tag)
    physical=load(root/('speed'+tag)/'metrics.json')
    suite=load(root/('regress'+tag)/'summary.json')
    more=table(['Check','Observed'],[
        ['Second set of new names and settings',f"{fresh['exact']} / {fresh['total']} exact"],
        ['Earlier personal choice after other questions',f"{mem['delayed']} / 24 recalled"],
        ['Updated plans and original plans',f"{mem['correct']} / 24 updated · {mem['prior']} / 24 original"],
        ['Passing a meeting place',f'{relay_pass} / 12 assigned · {choices} / 12 chosen by the speaker'],
        ['Movement',f"{physical['passed']} / {physical['total']} completed · {physical['passedPerMin']} per minute"],
        ['Live inventory questions',f"{info['matched']} / 24 received a reply on the question turn"],
        ['Handing over objects',f"{hands['outcomes']['Delivered']} / 24 delivered · {hands['accepted']} accepted"],
        ['Room regression tests',f"{sum(t['code']==0 for t in suite)} / {len(suite)} passed"]])
    social=table(['Speaker','First line','Partner response'],
                 [[escape(t['speaker']),escape(t['said'] or '—'),escape(t['answer'] or '—')] for t in now['dialogue']])
    title='Leo &amp; Nia'
    styles=CSS+"""
    .line{display:grid;grid-template-columns:54px 64px 1fr;gap:8px;padding:11px 0;border-top:1px solid #31514b}
    .line:first-of-type{margin-top:16px}.line span{overflow-wrap:anywhere}.Nia b{color:#96efd2}
    time{font-size:12px;color:#b8c9c3;padding-top:4px}summary{overflow-wrap:anywhere}
    h1 em{color:#9ee4cc}h3{margin:26px 0 6px}td{hyphens:auto}
    .answers th:first-child{width:30%}.answers th:nth-child(2){width:35%}
    @media(max-width:650px){.line{grid-template-columns:56px 1fr;gap:5px}.line span{grid-column:1/-1}
    .key{flex-wrap:wrap}th:first-child{width:30%}header{flex-wrap:wrap}}
    """
    return f"""<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · Six rooms</title>
    <style>{styles}</style><main><header><span class="cap">The Egg · Six rooms</span>
    <small>Cloud test · Two RTX 4090s · Recorded</small></header>
    <h1>{title}<br><em>In their own words</em></h1>
    <p>Six independent pairs shared a room in each run. Qwen3.5 9B handled language while 2B worked on vision, touch and movement. No player spoke during the open observations.</p>
    <div class="tiles">
    <div class="tile"><small>Direct replies in 90 s</small><strong>{test['answers']}</strong><span>{repeat['answers']} on repeat</span><p>Across all six rooms</p></div>
    <div class="tile"><small>Exact answers</small><strong>{now['exact']}/216</strong><span>{split['exact']} with the previous split</span><p>Three sets of private questions</p></div>
    <div class="tile"><small>Median answer time</small><strong>{now['medianReplySeconds']:.2f} s</strong><span>{split['medianReplySeconds']:.2f} s with the previous split</span><p>Only questions that got a reply</p></div></div>
    <section><div class="key"><h2>Listen in</h2><small>Unprompted · Run A</small></div>
    <p>Open any room to read the whole exchange. An arrow links a reply to a line the speaker heard. A dot means no link was confirmed. Times follow the room clock.</p>
    {first}{panel('Run B · Another 90 seconds in all six rooms',second)}
    {panel(f'Longer observation · {long["answers"]} replies in three minutes',detail+third)}
    {recap(root,extended)}</section>
    <section><h2>How the conversations changed</h2>{free}
    <p>Across the two short observations, Leo spoke {test['LeoStarts']+repeat['LeoStarts']} times on his own initiative and Nia did so {test['NiaStarts']+repeat['NiaStarts']} times. These count public lines from a decision with no incoming speech. They can include a new thought on the same subject.</p>
    <p>Each run lasted 90 seconds of wall time. A third turn is a reply to a reply. A link shows that someone responded. Read the transcripts to judge relevance. Longer conversations can still repeat ideas or invent details. The earlier runs used text matching. The new runs also check when each line was heard and record real time.</p></section>
    <section><h2>Reasoning and timing</h2>{answers}
    <p>Exact scoring requires the requested word alone, ignoring case and punctuation. A correct choice can include extra words. Missing answers count against accuracy. For the partner test a player asked one person to talk to the other. Both lines had to arrive within 16 seconds.</p>
    {panel('Read the 18 prompted exchanges',social)}
    {panel('Review every missed exact answer','<div class="answers">'+misses(root,tag)+'</div>')}</section>
    <section><h2>Memory and cooperation</h2>{more}
    {panel('Compare inventory answers with the hands at that moment',grip)}
    <p>Delivery requires acceptance and a measured transfer. People can decline, withdraw or leave an offer open. These are small tests of this room. The models kept their original weights.</p></section>
    <footer><span>Read-only export · {escape(tag)}</span><a href="../social/">Previous study</a></footer></main></html>"""

if __name__=='__main__':
    p=ArgumentParser()
    for name in ('root','prior','out'):p.add_argument(name,type=Path)
    p.add_argument('--tag',default='Final')
    p.add_argument('--extended',default='Long')
    a=p.parse_args()
    page=build(a.root,a.prior,a.tag,a.extended)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    a.out.write_text(page,encoding='utf8')
