"""Create a read-only, offline comparison from six-room cloud evidence."""
from html import escape as esc
import argparse, json
from pathlib import Path
from statistics import median
from collections import Counter
from social_metrics import load, language, transfers, inventory

CSS="""*{box-sizing:border-box}body{margin:0;background:#0f1b1b;color:#f3f2e8;font:16px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}main{width:min(1080px,92%);margin:auto;padding:28px 0 60px}header,footer,summary,.key{display:flex;justify-content:space-between;align-items:center;gap:1em}header,section,footer{border-top:1px solid #35514f;padding:26px 0}header{border:0;padding:0 0 32px}a{color:#9ee4cc;text-underline-offset:4px}h1,h2,strong{letter-spacing:-.035em;margin:0;line-height:1.1}h1{font:500 clamp(38px,6vw,72px)/1.05 Georgia,serif;max-width:860px}h2{font-size:clamp(24px,3vw,34px)}.cap,small,th{font:600 12px/1.5 system-ui;letter-spacing:.07em;text-transform:uppercase;color:#a8c3bf}.cap{color:#91edd2}p{margin:12px 0;color:#c4d1ce;max-width:76ch}.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:36px 0}.tile,article{background:#192e2b;border:1px solid #34514b;border-radius:16px;padding:20px}.tile strong{display:block;font-size:clamp(36px,5vw,64px);font-weight:520;color:#9ff1cd;margin:15px 0 6px}.tile span{color:#f1cc92}.tile p{margin-bottom:0;font-size:14px}details{margin-top:14px;border:1px solid #38504e;border-radius:10px;padding:14px}summary{cursor:pointer;font-weight:600}summary::after{content:"+";color:#91edd2}details[open]>summary::after{content:"−"}summary:focus-visible,a:focus-visible{outline:2px solid #f1cc92;outline-offset:4px}table{width:100%;border-collapse:collapse;margin:18px 0;text-align:left;table-layout:fixed}td,th{padding:10px 4px;border-bottom:1px solid #34514b;vertical-align:top;overflow-wrap:anywhere}td:last-child{color:#a4efd1}th:first-child{width:40%}.meter{display:block;height:4px;margin-top:7px;background:#36514c;border-radius:12px}.meter i{display:block;height:4px;background:#9ee4cc;border-radius:12px}td:nth-child(2) i{background:#efc068}.transcript{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:16px}article{min-width:0;overflow-wrap:anywhere}article p{font-size:15px}b{color:#f1cc92}footer{color:#aac3bf;font-size:14px}.note{font-size:14px} @media(max-width:680px){.tiles,.transcript{grid-template-columns:1fr}.tiles{gap:8px;margin:22px 0}.tile{padding:14px}.tile strong{font-size:36px;display:inline-block;margin:4px 10px 4px 0}.tile small{display:block}main{padding-top:16px}th{font-size:10px;letter-spacing:0}td,header{font-size:13px}footer{display:block}article{padding:14px}details{padding:10px}td{padding:8px 3px}}"""

def relay(root,run):
    rows=sum((load(root/run/f'round{i}.json') for i in (0,1)),[])
    assert len(rows)==12 and not any(r['errors'] for r in rows)
    assert len(set((r['room'],r['sender']) for r in rows))==12
    return rows

def summarize(root,number,hand,dialog,relay_run):
    trials=transfers(root,hand)
    a=language(root,'logic'+number,'holdout'+number)
    b=language(root,'novel'+number)
    turns=a['dialogue']+b['dialogue']
    gaps=[x['latency'] for x in turns if x['latency'] is not None]
    relayed=relay(root,relay_run)
    return dict(answers=a['answered']+b['answered'],exact=a['exact']+b['exact'],target=a['target']+b['target'],
                rounds=[a,b],pairs=sum(bool(r['answer']) for r in turns),turns=turns,
                peerDelay=median(gaps) if gaps else None,
                spoken=sum(bool(t['said']) for t in turns),
                hand=trials,delivered=trials['outcomes']['Delivered'],info=inventory(root,dialog),
                relay=relayed,passed=sum(r['success'] for r in relayed))

def table(names,rows):
    head='<tr>'+''.join(f'<th scope="col">{esc(name)}</th>' for name in names)+'</tr>'
    body=''.join('<tr>'+''.join(f'<td>{v}</td>' for v in row)+'</tr>' for row in rows)
    return '<table><thead>'+head+'</thead><tbody>'+body+'</tbody></table>'

def panel(title,body):
    return f'<details><summary>{esc(title)}</summary>{body}</details>'

def bar(n,total):
    return f'{n} / {total}<span class="meter"><i style="width:{100*n/total:.1f}%"></i></span>'

def card(label,before,after,total,description):
    return f'<div class="tile"><small>{label}</small><strong>{after}/{total}</strong><span>from {before}/{total}</span><p>{description}</p></div>'

def transcripts(turns):
    tags=[]
    for row in turns:
        one,two=(row.get(k) for k in (('speaker','listener') if 'speaker' in row else ('sender','receiver')))
        question=row.get('question')
        result='Verified' if row.get('success') else 'Unverified'
        caption=f'Room {row["room"]+1} · {result if question else "Conversation"}'
        text=f'<p>Player · {esc(row["prompt"])}</p><p><b>{one}</b> · {esc(row["said"] or "No matched line")}</p>'
        if question:text+=f'<p>Player · {esc(question)}</p>'
        text+=f'<p><b>{two}</b> · {esc(row["answer"] or "No matched reply")}</p>'
        if row.get('latency') is not None:text+=f'<small>Reply after {row["latency"]:.1f} s</small>'
        tags.append(f'<article><small>{caption}</small>{text}</article>')
    return '<div class="transcript">'+''.join(tags)+'</div>'

def questions(root,versions,names):
    groups=[]
    for run,title in [('logic','First set'),('holdout','Reshuffled facts'),('novel','New topics')]:
        rows=[]
        for i in range(6):
            rooms=[load(root/(run+version)/f'room{i}.json') for version in versions]
            assert all(room['room']==i and len(room['answers'])==12 for room in rooms)
            for trials in zip(*(r['answers'] for r in rooms)):
                trial=trials[0]
                assert all(len({a[key] for a in trials})==1 for key in ('msg','name','expected'))
                rows.append([f"{i+1} · {esc(trial['name'])}<br>{esc(trial['msg'])}<br><b>Expected · {esc(trial['expected'])}</b>",
                             *[esc(a.get('reply') or 'No matched reply') for a in trials]])
        groups.append(panel(title+' · 72 questions',table(['Room and question',*names],rows)))
    return ''.join(groups)

def continuity(root,version):
    scores={}
    log=[]
    for i in range(6):
        case=load(root/('continuity'+version)/f'room{i}.json')
        assert case['room']==i and not case['errors'] and len(case['answers'])==12
        for a in case['answers']:
            key=a['kind']
            scores[key]=scores.get(key,0)+int(a['ok'])
            expected=a['expected'] or ('One choice' if key=='choice' else 'No initial choice')
            log.append([f"{i+1} · {esc(a['name'])}<br>{esc(a['msg'])}",esc(expected),esc(a['reply'] or 'No matched reply')])
    return scores,table(['Room and question','Expected','Reply'],log)

def observe(root,version):
    rooms=[load(root/('free'+version)/f'room{i}.json') for i in range(6)]
    rows=[]
    types=Counter()
    for i,trial in enumerate(rooms):
        assert trial['room']==i and 90<=trial['wall']<100
        items=[]
        for name in ('Leo','Nia'):
            moves=[m['action']['type'] for m in trial['actions'][name] if m['action']]
            types.update(moves)
            items.append(esc(', '.join(moves) or 'None recorded'))
        lines='<br>'.join(esc(e['name']+' · '+e['text']) for e in trial['public'])
        rows.append([f"Room {i+1} · {trial['simulated']:.0f} s",*items,lines or 'No public speech'])
    lines=[e for r in rooms for e in r['public']]
    return dict(attempts=sum(types.values()),types=types,lines=len(lines),
                replies=sum(e['reply'] for e in lines),
                pairs=sum(any(e['reply'] for e in r['public']) for r in rooms),
                errors=sum(len(r['errors']) for r in rooms)),table(['Simulated time','Leo','Nia','Public speech'],rows)

def placement(root,version):
    runs=('logic'+version,'holdout'+version,'novel'+version)
    scores=language(root,*runs)
    by_name=Counter(q['name'] for run in runs for f in (root/run).glob('room*.json')
                    for q in load(f)['answers'] if q.get('reply'))
    return dict(exact=scores['exact'],target=scores['target'],answered=scores['answered'],
                Leo=by_name['Leo'],Nia=by_name['Nia'],paired=scores['paired'],
                given=sum(t['success'] for t in relay(root,'relay'+version)),
                chosen=sum(t['success'] for t in relay(root,'choice'+version)))

def main(args):
    root=args.root
    before=summarize(root,args.control,'baseline','dialog0','relay'+args.control)
    small=summarize(root,args.revised,args.small_hand,args.small_dialog,'relay'+args.revised)
    final=summarize(root,str(args.version),args.hand,args.dialog,args.relay)
    for group,version in ((small,args.revised),(final,args.version)):
        selected=relay(root,'choice'+version)
        group['choices']=selected
        group['chosen']=sum(bool(r['place']) for r in selected)
        group['repeated']=sum(r['success'] for r in selected)
        group['continuity'],history=continuity(root,version)
        group['reshuffled'],reshuffled=continuity(root,'New'+version)
    recall_labels=[('choice','One clear choice'),('immediate','Immediate recall'),('record','Initial booking'),
                   ('correct','Corrected booking'),('prior','Original after correction'),('delayed','Recall after a topic change')]
    recall_rows=[[label,*[bar(g['continuity'][key],12) for g in (small,final)]] for key,label in recall_labels]
    recall_rows.append(['Delayed recall with fresh options',*[bar(g['reshuffled']['delayed'],12) for g in (small,final)]])
    checks=load(root/args.suite/'summary.json')
    speed=load(root/args.speed/'metrics.json')
    small_speed=load(root/args.small_speed/'metrics.json')
    groups=[before,small,final]
    names=['Measure','Original 2B','Revised 2B',args.model]
    free_details=[]
    for group,version,title in zip(groups,(args.control,args.small_free or args.revised,args.version),names[1:]):
        group['free'],log=observe(root,version)
        free_details.append(panel('Unprompted activity · '+title,log))
    hardware=''
    if args.placement:
        regular=placement(root,args.version)
        trial=final['placementTrial']=placement(root,args.placement)
        trial['free'],transcript=observe(root,args.placement)
        rows=[[label,bar(regular[key],n),bar(trial[key],n)] for key,label,n in (
          ('Leo','Leo replied',108),('Nia','Nia replied',108),('exact','Exact answers',216),
          ('target','Target word',216),('paired','Peer response',18),
          ('given','Given place relayed',12),('chosen','Chosen place relayed',12))]
        rows.extend([[label,final['free'][key],trial['free'][key]] for key,label in (
            ('lines','Unprompted public lines'),('replies','Unprompted replies'),('errors','Errors in free play'))])
        hardware=f"""<section><h2>Does sharing a GPU slow down a conversation?</h2>
        <p>The first split run put Leo’s models and all six 3D renderers on one card and Nia’s models on the second.
        In a separate run both speech models shared the second card with one vision server. The first card ran five vision servers and the renderers.
        We repeated the same questions, time limits and relay exercises. Each run is one sample. The rest of this report uses the first placement.</p>
        {table(['Measure','One GPU per person','Speech on one GPU'],rows)}
        <p>In free play the app records a communication error if a resident loses contact with the model server or waits too long for a reply. The deadline for a model request is five seconds. Both setups used the rented machine for inference.</p>
        {panel('Unprompted activity · Speech on one GPU',transcript)}</section>"""
    free_rows=[[title,*[g['free'][key] for g in groups]] for title,key in
               [('Action selections','attempts'),('Public lines','lines'),('Matched replies','replies'),
                ('Rooms with replies','pairs'),('Recorded errors','errors')]]
    if args.exploratory:
        extra,log=observe(root,args.exploratory)
        intro=(f'<p>One extra 90-second run used the split setup and a different prompt. It separated private observations from words meant for a housemate. '
               f'They could choose silence. In six rooms we recorded {extra["lines"]} public lines, {extra["replies"]} matched replies and {extra["errors"]} errors. '
               'This exploratory run is excluded from the scores above.</p>')
        free_details.append(panel('Extra trial · Choosing what to share',intro+log))
    score_rows=[]
    for title,key,n in [('Exact answer','exact',216),('Target word','target',216),('Any answer','answers',216),
                        ('Speaker replied','spoken',18),('Peer response','pairs',18),
                        ('Message relayed','passed',12),('Handoff delivered','delivered',24)]:
        score_rows.append([title,*[bar(g[key],n) for g in groups]])
    score_rows.append(['Median peer delay',*[f"{g['peerDelay']:.1f} s" if g['peerDelay'] is not None else '—' for g in groups]])
    for who in ('Leo','Nia'):
        score_rows.append([who+' · exact',*[bar(sum(r['exactByResident'][who] for r in g['rounds']),108) for g in groups]])
    types=dict(binding='Initial fact',recall='Recall',revision='Change',followup='After a change',order='Sequence',deduction='Sequence follow-up')
    by_kind=[[name,*[bar(sum(a['exactByKind'].get(key,0) for a in g['rounds']),36) for g in groups]] for key,name in types.items()]
    by_kind.append(['New topics only',*[bar(g['rounds'][1]['exact'],72) for g in groups]])
    by_trial=[[t.replace('-',' · '),*[bar(g['hand']['completed'].get(t,0),6) for g in groups]] for t in ('Leo-pen','Leo-apple','Nia-pen','Nia-apple')]
    def outcomes(g):
        counts=g['hand']['outcomes']
        return [counts['Delivered'],counts['Declined'],counts['Withdrawn'],
                24-sum(counts[k] for k in ('Delivered','Declined','Withdrawn'))]
    outcome_rows=[[title,*counts] for title,*counts in zip(
        ('Delivered','Declined','Withdrawn','Other or unresolved'),*(outcomes(g) for g in groups))]
    outcome_rows.append(['Delivered after acceptance',*[bar(g['delivered'],g['hand']['accepted'])
                         if g['hand']['accepted'] else '—' for g in groups]])
    details=table(['Room and giver','Outcome','Time'],[[f'{r["room"]+1} · {r["trial"]}',esc(r['outcome']),f'{r["seconds"]:.1f} s'] for r in final['hand']['trials']])
    info=final['info']
    words=table(['Resident','Grip','Reply'],[[f'{w["room"]+1} · {w["name"]}',', '.join(w['held']) or 'Empty',esc(w['text']) or 'No reply'] for w in info['words']])
    tiles=''.join(card(name,before[key],final[key],n,description) for name,key,n,description in (
        ('Reasoning','exact',216,'The requested word alone, ignoring case and punctuation.'),
        ('Conversation','pairs',18,'A matched reply to a housemate within the time limit.'),
        ('Cooperation','delivered',24,'An accepted handoff with the object in the receiving hand.')))
    gpu=' and '.join(f"{int(d['peakMiB']):,} MiB" for d in speed['devices'])
    passed=sum(c['code']==0 for c in checks)
    report=f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Leo &amp; Nia · Six-room study</title><style>{CSS}</style></head><body><main>
    <header><span class="cap">Leo &amp; Nia / Room lab</span><a href="../">Movement tests ↗</a></header>
    <small>Six parallel rooms · two RTX 4090s · Recorded results</small>
    <h1>What changed when they talked to each other?</h1>
    <p>Each resident keeps a separate conversation history. For follow-up questions, they can update their account of what happened. During a handoff, both residents can sense progress, and either can withdraw.</p>
    <div class="tiles">{tiles}</div>
    <section><h2>Three runs, the same tests</h2><p>{esc(args.note)}</p>
    {table(names,score_rows)}
    <p class="note">The target-word measure accepts extra words if no other candidate appears. A peer response means the other person heard the speaker and replied within the 16-second observation window that starts with the player’s request. Delay measures the time between matched lines only. Review the transcripts for relevance and clarity.</p></section>
    <section><h2>Where reasoning breaks down</h2>
    <p>Each resident received different facts. Two runs changed badge meanings and arrival order. A third used drinks, trades and a journey. Each row counts exact answers. Every set started with fresh memories, with earlier messages available within that set.</p>
    {table(['Question',*names[1:]],by_kind)}
    <p>These are small, synthetic exercises. They measure the entire interaction, including missed replies and formatting. Scores can vary between runs. Compare the replies to each question below.</p>
    {questions(root,(args.control,args.revised,args.version),names[1:])}</section>
    <section><h2>Do they remember their own choices?</h2>
    <p>Each resident privately chose a kite color. We asked for it again immediately and after a conversation about changing a party reservation. Their first answer defined the correct color. Each score requires a clear answer. If a resident skipped the choice, neither recall question earned a point.</p>
    {table(['Step','Revised 2B',args.model],recall_rows)}
    <p>When an earlier topic returns, they can look up a similar question and their own spoken reply in the same channel. The lookup can miss a paraphrase. We repeated the test with fresh options to check whether the result depended on particular colors and locations.</p>
    {panel('Inspect the first 72 answers',history)}
    {panel('Inspect 72 answers with fresh options',reshuffled)}</section>
    <section><h2>What actually got through</h2>
    <p>A relay counts when the speaker says the right meeting place, the listener’s memory contains that message, and the listener reports the place back. The player names the place in the public request to the first speaker.</p>
    {panel("Read the 12 relay trials",transcripts(final['relay']))}
    <h3>What if they choose where to meet?</h3>
    <p>In this extra test the player names three options and leaves the decision to the first speaker. The listener has to report the same choice. A missing, ambiguous or unheard answer fails the trial.</p>
    {table(['Step','Revised 2B',args.model],[[title,bar(small[key],12),bar(final[key],12)] for title,key in [('One clear choice','chosen'),('Correctly relayed','repeated')]])}
    {panel("Read their own choices",transcripts(final['choices']))}
    {panel("Read the 18 conversations",transcripts(final['turns']))}</section>
    <section><h2>What happens without a request?</h2>
    <p>Six fresh pairs had 90 seconds of real time each. The observer sent no instructions or questions. A matched reply requires a recorded turn in response to the other person’s words. The counts include pauses and repeated actions. An action selection records an attempt, which can fail. Each room’s clock can run at a different speed.</p>
    {table(names,free_rows)}
    {''.join(free_details)}</section>
    <section><h2>From one hand to another</h2>
    <p>Only the giver received an instruction. The receiver could accept, decline or defer. The observer checked both hands for up to 54 seconds. The same pair tried four handoffs in sequence, keeping their memories between attempts. The last row counts only trials where the receiver chose to accept at least once.</p>
    {table(['Outcome',*names[1:]],outcome_rows)}
    {table(['Giver and item',*names[1:]],by_trial)}
    {panel("Inspect all 24 handoffs",details)}
    <p>In separate grip tests, the pair made {info['pickups']}/12 pickups and {info['releases']}/{info['eligible']} eligible releases. An object already out of hand cannot count as a release. The app checks inventory claims against hand sensors and can correct the spoken wording. The observer matched {info['matched']}/24 replies and logged {info['errors']} errors.</p>
    {panel("Compare 24 replies with measured grips",words)}</section>
    {hardware}
    <section><h2>Checks under load</h2>
    <p>{speed['passed']}/{speed['total']} paired movement commands passed across {speed['rooms']} rooms with {esc(args.model)}. The gateways recorded up to {speed['peakRequests']} concurrent requests. Peak device memory reached {gpu}. There were {speed['expired']} expired views and {speed['errors']} reported errors. The revised 2B setup passed {small_speed['passed']}/{small_speed['total']} movement commands with {small_speed['expired']} expired views and {small_speed['errors']} reported errors.</p>
    {panel(f"Review the regression suite · {passed}/{len(checks)} passed",table(['Check','Result','Time'],[[esc(c['test']),'Pass' if not c['code'] else 'Failed',str(c['seconds'])+' s'] for c in checks]))}
    </section><footer>Isolated copy · Qwen3.5 · No weight updates<a href="../">Previous study ↗</a></footer></main></body></html>"""
    folder=root/'report'
    folder.mkdir(exist_ok=True)
    (folder/'index.html').write_text(report,encoding="utf8")
    (folder/'metrics.json').write_text(json.dumps(groups,indent=2),encoding="utf8")

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--root',type=Path,default=Path('results'))
    p.add_argument('--version',required=True)
    p.add_argument('--control',default='C0')
    p.add_argument('--revised',default='C2')
    p.add_argument('--small-hand',default='default')
    p.add_argument('--small-dialog',default='dialogDefault')
    p.add_argument('--small-speed',default='speedDefault')
    p.add_argument('--small-free')
    p.add_argument('--suite',default='socialFinal')
    p.add_argument('--exploratory')
    p.add_argument('--placement')
    p.add_argument('--model',required=True)
    p.add_argument('--note',required=True)
    p.add_argument('--hand',default='final')
    p.add_argument('--dialog',default='dialogFinal')
    p.add_argument('--relay',default='relayFinal')
    p.add_argument('--speed',default='speed')
    main(p.parse_args())
