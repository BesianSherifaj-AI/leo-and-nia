"""Measure completed paired chat requests per minute across isolated cloud rooms."""
import asyncio,argparse,json,time,subprocess
from pathlib import Path
from statistics import median
import aiohttp
from cloud_live import run

async def sample(count,folder,log):
    async with aiohttp.ClientSession() as client:
        async def stats(i):
            port=19200+i if i else 1234
            async with client.get(f'http://127.0.0.1:{port}/api/v0/models',timeout=2) as response:
                return await response.json()
        while True:
            portals=await asyncio.gather(*(stats(i) for i in range(count)),return_exceptions=True)
            if not any(isinstance(p,Exception) for p in portals):
                log.append(dict(t=time.monotonic(),active=sum(sum(p['active'].values()) for p in portals),
                                requests=[p['requests'] for p in portals]))
            await asyncio.sleep(.25)

async def main(args):
    folder=args.out
    folder.mkdir(parents=True,exist_ok=False)
    clock=time.monotonic
    log=[]
    monitor=asyncio.create_task(sample(args.rooms,folder,log))
    await asyncio.sleep(.4)
    assert log and all(len(p)==2 for p in log[0]['requests'])
    async def worker(i):
        config=argparse.Namespace(**vars(args))
        config.out=folder/f'room-{i}.jsonl'
        await run(18800+i,['Leo','Nia'],config)
        return round(clock()-start,2)
    with (folder/'gpu.csv').open('w') as dest:
        process=subprocess.Popen(['nvidia-smi','--query-gpu=index,memory.used,utilization.gpu,power.draw',
            '--format=csv,noheader,nounits','-lms','350'],stdout=dest)
        start=clock()
        try:
            durations=await asyncio.gather(*(worker(i) for i in range(args.rooms)))
        finally:
            elapsed=clock()-start
            process.terminate()
            process.wait(timeout=5)
            monitor.cancel()
            await asyncio.gather(monitor,return_exceptions=True)
            (folder/'requests.json').write_text(json.dumps(log))
    rows=[json.loads(line) for file in sorted(folder.glob('room-*.jsonl')) for line in file.read_text().splitlines()]
    assert len(rows)==2*args.rooms*len(args.cases.split(','))
    passed=sum(r['success'] for r in rows)
    times=[t for r in rows for t in r['latencies']]
    gpu=[list(map(float,row.split(','))) for row in (folder/'gpu.csv').read_text().splitlines() if row.count(',')==3]
    devices=[]
    for i in (0,1):
        records=[r for r in gpu if r[0]==i]
        devices.append(dict(peakMiB=max(r[1] for r in records),meanLoad=round(sum(r[2] for r in records)/len(records),1),
                            peakLoad=max(r[2] for r in records)))
    report=dict(rooms=args.rooms,cases=args.cases,seconds=round(elapsed,2),durationByRoom=durations,passed=passed,total=len(rows),
        passedPerMin=round(60*passed/elapsed,1),medianMs=median(times) if times else None,
        expired=sum(max(0,r['end']['expired']-r['before']['expired']) for r in rows),
        errors=sum(len(r['errors']) for r in rows),peakRequests=max(p['active'] for p in log),devices=devices)
    (folder/'metrics.json').write_text(json.dumps(report,indent=2))
    print(report,flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('rooms',type=int,choices=range(1,7))
    parser.add_argument('out',type=Path)
    parser.add_argument('--cases',default='salute+wave,jump+point,carry+drop')
    parser.set_defaults(speed=1,timeout=30,layout=2)
    asyncio.run(main(parser.parse_args()))
