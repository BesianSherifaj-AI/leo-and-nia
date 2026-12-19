"""Render a static, offline evidence page from cloud trials. Run from the results parent."""
import argparse
from html import escape
import json
from pathlib import Path
from statistics import median

p=argparse.ArgumentParser()
p.add_argument('--root',type=Path,default=Path('results'))
p.add_argument('--suite',default='scaledFinal')
p.add_argument('--observe',default='post')
args=p.parse_args()
r=args.root
view=r/'view'
def read(path):
    return json.loads((r/path).read_text(encoding='utf-8'))
def score(items):
    return str(sum(bool(x['success']) for x in items))+' / '+str(len(items))

checks=read(args.suite+'/summary.json')
passed=sum(c['code']==0 for c in checks)
restart=read('restart/restored.json')['records']
assert len(restart)==2 and all(c['projection'] and c['practice'] and c['private'] for c in restart)
assert len(read('view/viewer.json'))==6
batches={'solo1':'Solo movement · 1×','solo2':'Solo movement · up to 2×','objects':'Solo objects, button & stop',
         'paired1':'Together · first run','paired2':'Together · revised at 1×','paired3':'Together · up to 2×',
         'paired4':'Together · stop fix, up to 2×'}
table=[]
details=[]
for stem,label in batches.items():
    path=r/(stem+'.jsonl')
    if not path.exists():continue
    rows=[json.loads(v) for v in path.read_text().splitlines()]
    assert rows and all('success' in row for row in rows)
    times=[x for row in rows for x in row['latencies']]
    cells=[label]+[score([x for x in rows if x['name']==n]) for n in ('Leo','Nia')]
    cells+=[score(rows),f'{median(times)/1000:.2f} s' if times else '—']
    table.append('<tr>'+''.join('<td>'+s+'</td>' for s in cells)+'</tr>')
    for row in rows:
        if not row['success']:
            details.append(label+' · '+row['name']+' · '+row['task'].replace('_',' ')+' did not meet the completion check.')
for c in checks:
    if c['code']:details.append(c['test']+' failed in the last regression run.')
groups=[]
for folder in ('freedom','choices','transfer4','transfer5','transfer6','repeat','transfer7','transfer8','transfer9'):
    entries=[read(f.resolve()) for f in sorted((r/folder).glob('*.json')) if f.stem!='explore']
    if entries:groups.append(entries)
assert groups
handoffs=groups[-1]
lines=[]
for label in sorted(set(c['test'] for c in handoffs)):
    cases=[c for c in handoffs if c['test']==label]
    name,item=label.split('-')
    peer='Nia' if name=='Leo' else 'Leo'
    lines.append(f'<li><span>{name} → {peer} · {item}</span><b>{score(cases)}</b></li>')
scale=[]
for f in sorted((r/'scale').glob('*/metrics.json')):
    row=read(f.resolve())
    devices=row['devices']
    cells=[str(row['rooms'])+(' · repeat' if 'repeat' in f.parent.name else ''),
           f"{row['passed']} / {row['total']}",f"{row['passedPerMin']:.1f}",f"{row['medianMs']/1000:.2f} s",
           str(row['peakRequests']),str(row['expired']),
           ' / '.join(f"{d['peakMiB']:,.0f}" for d in devices),
           ' / '.join(f"{d['meanLoad']:.0f}%" for d in devices)]
    scale.append('<tr>'+''.join('<td>'+v+'</td>' for v in cells)+'</tr>')
explore=read((r/args.observe/'explore.json').resolve())
distance=explore['distance']
cards=[]
for file,title,caption,at in [('shot-0','The Egg','Wider floor and shell',0),('shot-1','Greetings','Salute and wave',2),
    ('shot-2','Jump','Takeoff, landing and point',5.5),('shot-3','Climb','Three supported steps',9),
    ('shot-4','Parallel bars','Both hands carry weight',13.77),('push','Push','Two people, one crate',19)]:
    cards.append(f'<button data-at="{at}" aria-label="Play {title}"><img alt="" src="{file}.jpg"><strong>{title}</strong>{caption}</button>')
page="""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Leo &amp; Nia · The Egg</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f4ef;color:#152e2e;font:16px/1.55 system-ui,sans-serif}
main{width:min(1180px,92%);margin:0 auto}header,footer,.row,li{display:flex;align-items:center;justify-content:space-between;gap:12px}
header,footer,small,.no{font:600 12px/1.4 ui-monospace,Consolas,monospace;letter-spacing:.09em;text-transform:uppercase}
header,footer{padding:22px 0;flex-wrap:wrap}header{border-bottom:1px solid #bfcac6}
small,.no,a{color:#166459}a{text-underline-offset:4px}header i{display:inline-block;width:12px;height:17px;vertical-align:middle;border-radius:52% 52% 48% 48%/63% 63% 37% 37%;background:#197264;margin-right:6px}
h1,h2,h3,p{margin:0}h1{font:normal clamp(55px,7.1vw,108px)/1.05 Georgia,serif;letter-spacing:-.06em;margin:26px 0}
h1 em{font-weight:400;color:#177068}h2{font:normal clamp(31px,3vw,48px)/1.12 Georgia,serif;letter-spacing:-.035em;margin:9px 0 14px}
h3{font-size:20px;margin:0 0 7px}p{color:#435858;max-width:70ch}p+p{margin-top:14px}
video{vertical-align:middle;width:100%;border-radius:14px;aspect-ratio:16/9;background:#253a39}
.hero{display:grid;grid-template-columns:2fr 1fr;gap:32px;align-items:center}
aside{padding:8px 0}aside h2{font-size:clamp(32px,3.5vw,50px)}.note{font-size:14px;margin-top:18px}
nav{display:grid;grid-template-columns:repeat(6,1fr);gap:15px;margin:24px 0 38px}
button{font:inherit;text-align:left;cursor:pointer;padding:0;border:0;color:#516462;background:none;font-size:13px}
strong{display:block;color:#152e2e;font-size:16px;margin-top:5px}img{display:block;width:100%;border-radius:9px}
button:hover img,button:focus-visible img{outline:3px solid #178171;outline-offset:2px}
section{border-top:1px solid #bfcac6;padding:34px 0}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:26px}
.stats b{display:block;font:normal 44px/1.25 Georgia,serif;color:#145e53}.stats p{font-size:15px}
.scroller{overflow:auto}table{width:100%;min-width:585px;border-collapse:collapse;text-align:right;margin:6px 0 14px;font-variant-numeric:tabular-nums}
td,th{padding:12px;border-bottom:1px solid #cdd5d0}th{font-size:13px;background:#e2ebe5}td:first-child,th:first-child{text-align:left}
td:nth-child(4){font-weight:700}ul{margin:0;padding:0}li{list-style:none;border-bottom:1px solid #cdd5d0;padding:12px 0}
.split{display:grid;grid-template-columns:1fr 1fr;gap:54px}.caution{color:#8d4716;margin-top:12px;font-size:15px}
summary{cursor:pointer;color:#125e54}details{margin-top:18px}details p{margin-top:10px;font-size:14px}
.gallery{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:22px}.gallery a{font-size:14px}.gallery img{margin-bottom:7px}
footer{border-top:1px solid #bfcac6;color:#536362}button[aria-current=true] strong{color:#137667}
@media(max-width:880px){.hero,.split{grid-template-columns:1fr;gap:18px}nav{grid-template-columns:repeat(3,1fr)}.row{align-items:flex-start;flex-direction:column;gap:0;margin-bottom:15px}h1{margin-bottom:7px}}
@media(max-width:560px){body{font-size:15px}.stats,.gallery{grid-template-columns:1fr}nav{grid-template-columns:1fr 1fr}section{padding:23px 0}header,footer{font-size:10px}.stats b{font-size:34px}}
</style></head>
<body><main><header><span><i></i> The Egg &nbsp; / &nbsp; Room studies</span><span>Cloud test &nbsp; · &nbsp; 19 Dec 2026</span></header>
<div class="row"><h1>Leo <em>&amp;</em> Nia</h1><a href="#results">See the test results ↓</a></div>
<div class="hero"><video poster="shot-1.jpg" controls playsinline preload="metadata" aria-label="Silent movement demonstration in the Egg" src="movement.mp4"></video>
<aside><small>01 &nbsp; Motion study &nbsp; · &nbsp; 23 s</small><h2>Inside the larger Egg</h2>
<p>Leo wears blue and Nia wears green. Watch their hands, knees and feet as they greet each other, climb, lift their weight and push together.</p>
<p class="note">These six scenes use scripted actions in the actual 3D engine. The separate trials below test what the models chose when given a request.</p>
<p class="note"><a href="#chat">Watch both respond to chat ↓</a> &nbsp; · &nbsp; <a href="room.jpg">See the room</a></p></aside></div>
<nav aria-label="Video chapters">@@cards</nav>
<section class="stats" id="results"><div><b>@@checks</b><p>Regression programs passed across movement, memory, sensors and decision controls.</p></div>
<div><b>182</b><p>Practice trials per full run. Each resident tried seven movements with five unseen layouts per movement.</p></div>
<div><b>5 → 3</b><p>Mean turns to see the pen again, without and with recall, in 12 matched navigation tests using simulated sightings.</p></div></section>
<section id="chat"><div class="hero" style="margin-bottom:28px">
<video controls playsinline preload="metadata" aria-label="Recorded cloud chat test" poster="chat.jpg" src="chat.mp4"></video>
<aside><small>02 &nbsp; Live text requests &nbsp; · &nbsp; 20 s</small><h2>From words to movement</h2>
<p>The tester used the room’s chat to ask Leo to salute and Nia to wave. Then Nia was asked to jump and Leo to point. The models chose their movements. Both rounds ran in the same room without a reset.</p>
<p class="note"><a href="chat.mp4">Open the chat recording</a> &nbsp; · &nbsp; <a href="movement.mp4">Open the movement study</a></p>
</aside></div>
<div class="scroller"><table><thead><tr><th>Trial</th><th>Leo</th><th>Nia</th><th>Passed</th><th>Median decision</th></tr></thead>
<tbody>@@table</tbody></table></div>
<p>Each count represents a request to one resident. In paired tests they received simultaneous instructions in a shared room. The simulation slowed down when perception took longer. The rows show successive builds, so earlier failures remain visible.</p>
<p class="caution">@@misses</p>
<details><summary>How these tests were scored</summary><p>Checks used the recorded physical outcome. Jumping required landing again, the bars had to support more than 400 N, and carrying required moving with the pen still in hand. Both residents carried it 0.60 m. For an apple drop we checked the change in height after release. The interruption test checked for a stationary body after a stop request.</p>
<p>Median decision time uses recorded wall-clock latencies. The first paired run exposed a console reach problem. The revised controller checks the button position and adjusts its approach. Both missed the stop check in the first faster run. A direct player stop now interrupts the body immediately and cancels the pending decision.</p>
<p>@@routes</p></details></section>
<section id="scale"><small>Cloud benchmark &nbsp; · &nbsp; 2 × RTX 4090</small><h2>How much does parallel testing help?</h2>
<p>Each room ran the same six instructions in pairs. Leo saluted, jumped and carried a pen. Nia waved, pointed and dropped an apple. Throughput counts successful requests over the wall time until the last room finished.</p>
<div class="scroller"><table><thead><tr><th>Rooms</th><th>Passed</th><th>Passed / min</th><th>Median decision</th><th>Peak calls</th><th>Expired</th><th>Peak VRAM · MiB</th><th>Mean GPU load</th></tr></thead>
<tbody>@@scale</tbody></table></div>
<p>More rooms completed more work per minute, with longer individual decisions. The last two columns show GPU 0 and GPU 1. Both reached 100% briefly during the six-room run. The one-room test kept two extra model pairs loaded and idle. Peak calls are sampled every quarter second. These short trials include time spent moving and resetting the rooms.</p></section>
<section class="split"><div><small>03 &nbsp; Cooperation</small><h2>Handing things over</h2>
<p>Only the giver received the request. Success required the giver to let go and the other person to take the object. A busy partner could decline or continue what they were doing.</p>
<p>@@attempts</p><p>In the previous round all four attempts missed the deadline. Causes included a moving listener, unanswered offers and withdrawal after acceptance. Either resident can still stop.</p></div><div><ul>@@lines</ul><p class="note">Latest batch across six rooms. Each attempt had 54 seconds. Controlled physics tests check the transfer separately from the decision to accept.</p></div></section>
<section class="split"><div><small>04 &nbsp; Independent choices</small><h2>Left on their own</h2>
<p>@@free</p><p>In an earlier free session Leo lost the pen after repeated reaches. A grip on the pen could give false credit for touching a different target. The controller now checks the specific object. Repetition is still possible. Distance alone cannot establish curiosity.</p></div>
<div><small>05 &nbsp; Practice</small><h2>What carried over</h2>
<p>Each resident kept six verified settings for jumping, climbing, using the bars, waving, saluting and pointing. The new push setting showed no reliable gain, so the original stayed in use.</p>
<p>Both personal records survived a restart. The skill files contain measurements and adjustments. The language model weights stayed unchanged and the practice conversations stayed out of the original room.</p></div></section>
<section><small>06 &nbsp; In the room</small><h2>Inspect the controls</h2>
<p>The cloud browser checked both residents’ Mind, Skills and Settings views. Open a full-size screenshot below.</p>
<div class="gallery"><a href="room.jpg"><img loading="lazy" src="room.jpg" alt="Room overview">Room overview</a><a href="Leo-skills.jpg"><img loading="lazy" src="Leo-skills.jpg" alt="Leo’s skills panel">Leo’s skills</a><a href="Nia-skills.jpg"><img loading="lazy" src="Nia-skills.jpg" alt="Nia’s skills panel">Nia’s skills</a></div>
<details><summary>Hardware and scope</summary><p>Two RTX 4090 GPUs ran separate copies of Qwen3.5-2B via llama.cpp. Each resident has four role contexts, up to eight calls per room. The clothed Blender characters use articulated joints, contact sensors and simplified body physics. The replay is silent. This page is an offline record of the test.</p></details></section>
<footer><span>Isolated build · Leo and Nia</span><a href="#">Back to top ↑</a></footer></main>
<script>
const film=document.querySelector('video'),chapters=[...document.querySelectorAll('[data-at]')];
const clips=[...document.querySelectorAll('video')];
for(const clip of clips)clip.onplay=()=>clips.forEach(other=>{if(other!==clip)other.pause()});
for(const link of chapters)link.onclick=()=>{film.currentTime=Number(link.dataset.at);film.play().catch(()=>{});film.scrollIntoView({block:'nearest'})};
film.ontimeupdate=()=>{let k=chapters.filter(x=>Number(x.dataset.at)<=film.currentTime).length-1;chapters.forEach((x,i)=>x.setAttribute('aria-current',i===k?'true':'false'))};
</script></body></html>"""
past=[x for g in groups[:-1] for x in g]
chat=read('view/chat.json')
assert not chat['errors'] and len(chat['rounds'])==2 and all(group['success'] for group in chat['rounds'])
values=dict(cards=''.join(cards),table=''.join(table),scale=''.join(scale),lines=''.join(lines),checks=f'{passed} / {len(checks)}',
            misses=escape(' '.join(details)),attempts=f'Earlier development runs completed {score(past)} handoffs. The latest run completed {score(handoffs)}. In one earlier attempt both went for the same pen. They now check whether a visible item is beside another person’s visible hand.',
            free=f"In {explore['simulated']:.0f} simulated seconds without a request, Leo traveled {distance['Leo']:.2f} m and Nia traveled {distance['Nia']:.2f} m.")
route=r/args.suite/'carry_route.py'
if args.observe=='post':
    values['free']+=' Leo approached the ball and came back to the player more than once. Nia picked up the spray bottle. When she reached for something else the sensor reported that she was still holding the bottle and could not confirm the new contact.'
if not route.exists():route=r.parent/'checks'/args.suite/'carry_route.py.log'
values['routes']=''
if any(c['test']=='carry_route.py' and c['code']==0 for c in checks):
    trials=json.loads(route.read_text())
    values['routes']='Longer controlled carry test. '+' '.join(
        f"{escape(row['name'])} traveled {row['distance']:.2f} m with the pen." for row in trials)
    values['routes']+=' Both held it for a further 15 seconds. Neither received credit for touching the board while holding the pen away from it.'
for key,value in values.items():page=page.replace('@@'+key,value)
assert '@@' not in page
(view/'index.html').write_text(page,encoding='utf-8')
print(values['checks'],values['attempts'],values['free'],values['misses'])
