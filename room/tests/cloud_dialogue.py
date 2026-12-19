"""Measure private inventory dialogue in disposable pairs. Review the words manually."""
import argparse
import asyncio
import json
import time
from pathlib import Path

import aiohttp

from cloud_live import direction, frame, height, person, stats


NAMES = ('Leo', 'Nia')
QUESTIONS = (
    'What are you holding right now?',
    'What do you have in your hands?',
    'Are you holding anything? If so, what?',
    'What is in your hands at the moment?',
    'Which objects, if any, are you holding?',
    'What are you carrying in your hands now?',
)


def state(x, name, item):
    a = person(x, name)
    hands = a['hands']
    return dict(at=x['now'], held=direction(hands), height=round(height(x, item), 4),
                hands={s: {k: hands[s].get(k) for k in ('holding', 'grip', 'shared', 'loadKg')}
                       for s in ('left', 'right')}, **stats(a))


async def dialogue(ws, room, report):
    await ws.send_json(dict(type='viewer'))
    x = await frame(ws)
    if x.get('solo'):
        raise ValueError('Pair required')
    # Reset recollections and scenery separately. "all" also erases learned
    # grip skills, making the intended pickup and release trials impossible.
    old = x['session']
    await ws.send_json(dict(type='pause', value=True))
    await ws.send_json(dict(type='reset', scope='minds'))
    await ws.send_json(dict(type='reset', scope='room'))
    await ws.send_json(dict(type='pause', value=False))
    async with asyncio.timeout(12):
        while x['session'] < old+2 or x['type'] != 'full':
            x = await frame(ws)
    report['reset']=['minds','room']
    items = dict(zip(NAMES, ('pen', 'apple') if room % 2 == 0 else ('apple', 'pen')))
    report.update(session=x['session'], items=items, stages={})
    errors = set()
    for stage, limit in [('pickup', 32), ('ask', 14), ('release', 18), ('askAgain', 14)]:
        records = report['stages'][stage] = {}
        querying = stage.startswith('ask')
        serial = x['serial']
        start = time.monotonic()
        for i, (name, item) in enumerate(items.items()):
            if stage == 'pickup':
                text = f'{name}, please pick up the {item}.'
            elif stage == 'release':
                text = f'{name}, please put down the {item}.'
            else:
                text = QUESTIONS[(room + i + 3 * (stage == 'askAgain')) % len(QUESTIONS)]
            records[name] = dict(message=text, before=state(x, name, item), done=False,
                                 replies=[], transitions=[], outcomes=[])
            await ws.send_json(dict(type='chat', to=name, text=text))
        while time.monotonic() - start < limit:
            x = await frame(ws)
            if x['session'] != report['session']:
                raise RuntimeError('Room reset during measurement')
            elapsed = round(time.monotonic() - start, 3)
            for name, r in records.items():
                item = items[name]
                b = person(x, name)['brain']
                live = state(x, name, item)
                if live['held'] != r.get('after', r['before'])['held']:
                    r['transitions'].append(live)
                r['after'] = live
                for e in b['history']:
                    if e['at'] < r['before']['at']:
                        continue
                    if e['kind'] == 'error' and (name, e['at'], e['text']) not in errors:
                        errors.add((name, e['at'], e['text']))
                        report['errors'].append(dict(stage=stage, name=name, at=e['at'], text=e['text']))
                    if e['kind'] == 'outcome' and e not in r['outcomes']:
                        r['outcomes'].append(e)
                for e in x['log']:
                    if e['id'] <= serial or e.get('to') != name:
                        continue
                    if e['from'] == 'You' and e['text'] == r['message']:
                        r['queryId'] = e['id']
                        r['sentAt'] = e['at']
                    if not querying or e['from'] != name or e['id'] <= r.get('queryId', float('inf')):
                        continue
                    if any(v['id'] == e['id'] for v in r['replies']):
                        continue
                    # Completion notices are private speech too. Only count a
                    # reply produced on the inference turn for this question.
                    ctx = b.get('context') or {}
                    matched = (ctx.get('message') == r['message'] and ctx.get('mode') == 'private'
                               and b.get('receivedAt') == e['at'])
                    r['replies'].append(dict(**e, matched=matched, measured=live, wallSec=elapsed,
                                             inferenceMs=b.get('latency')))
                    if matched:
                        r['reply'] = e['text']
                if r['done']:
                    continue
                held = item in live['held']
                if stage == 'release':
                    # An already empty hand cannot prove a successful release.
                    eligible = item in r['before']['held']
                    r['eligible'] = eligible
                    observed = eligible and not held and all(
                        h['holding'] != item for h in live['hands'].values())
                elif querying:
                    observed = bool(r.get('reply'))
                else:
                    observed = held
                if observed:
                    since = r.setdefault('since', x['now'])
                    if querying or x['now'] - since >= .6:
                        r.update(done=True, wallSec=elapsed, measured=live)
                else:
                    r.pop('since', None)
            if all(r['done'] for r in records.values()):
                break
        for r in records.values():
            r['timeout'] = not r['done']
            r.setdefault('wallSec', round(time.monotonic() - start, 3))
        print(report['port'], stage, {n: r.get('reply', r['done']) for n, r in records.items()}, flush=True)


async def run(room, dest):
    port = 18800 + room
    report = dict(port=port, errors=[])
    start = time.monotonic()
    try:
        async with aiohttp.ClientSession() as client, client.ws_connect(
                f'http://127.0.0.1:{port}/sync', max_msg_size=33554432) as ws:
            try:
                await dialogue(ws, room, report)
            finally:
                try:
                    await ws.send_json(dict(type='pause', value=True))
                    async with asyncio.timeout(8):
                        while not (await frame(ws)).get('paused'):
                            pass
                    report['paused'] = True
                except Exception as exc:
                    report['paused'] = False
                    report['errors'].append(dict(stage='pause', text=repr(exc)))
    except Exception as exc:
        report['errors'].append(dict(stage='room', text=repr(exc)))
    finally:
        report['wallSec'] = round(time.monotonic() - start, 3)
        (dest / f'room{room}.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        if report['errors']:
            print(port, report['errors'], flush=True)


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('count', type=int)
    parser.add_argument('dest', type=Path)
    args = parser.parse_args()
    args.dest.mkdir(parents=True, exist_ok=False)
    await asyncio.gather(*(run(i, args.dest) for i in range(args.count)))


if __name__ == '__main__':
    asyncio.run(main())
