"""Private adapter for two llama-server instances, one per CUDA device."""
import asyncio, json, time
from aiohttp import ClientSession, ClientTimeout, web

from cloud_replica import gateway_port, model_port, split_speech, duet

BACKENDS = {alias:f"http://127.0.0.1:{model_port(i)}" for i,alias in
            enumerate(('evolution-leo','evolution-nia'))}
seats = {k: asyncio.Semaphore(4) for k in BACKENDS}
SPEECH={name:f"http://127.0.0.1:{model_port(i,speech=True)}" for i,name in enumerate(BACKENDS)}
active = dict.fromkeys(BACKENDS,0)
totals = dict.fromkeys(BACKENDS,0)
peak = 0

async def resources(app):
    async with ClientSession(timeout=ClientTimeout(total=8),trust_env=False) as client:
        app['client']=client
        yield

async def models(request):
    data=[]
    for name,url in BACKENDS.items():
        async with request.app['client'].get(url+'/v1/models') as res:
            if res.status == 200 and name in [m['id'] for m in (await res.json())['data']]:
                data.append({'id':name,'state':'loaded','type':'vlm'})
    return web.json_response({'data':data,'active':active,'peak':peak,'requests':totals})

async def completion(request):
    global peak
    if request.headers.get('Origin') or request.content_type!='application/json':
        raise web.HTTPForbidden()
    payload=await request.json()
    key=payload.get('model')
    if key not in BACKENDS or payload.get('stream'):
        raise web.HTTPBadRequest()
    payload.pop('store',None)
    payload.pop('reasoning_effort',None)
    if split_speech():payload['cache_prompt']=False
    payload['chat_template_kwargs']={'enable_thinking':False}
    schema=payload.get('response_format',{}).get('json_schema',{})
    speech=split_speech() and schema.get('name') in ('speech','focus')
    if schema.get('name')=='dialogue':
        if not duet():raise web.HTTPServiceUnavailable()
        speech=True
    backend=(SPEECH if speech else BACKENDS)[key]
    # Prevent a small model from exhausting a whole turn on one repeated string.
    for keyname,field in schema.get('schema',{}).get('properties',{}).items():
        if field.get('type')=='string' and 'enum' not in field:
            field.setdefault('maxLength',64 if keyname=='note' else 92)
    if not 0 < payload.get('max_tokens',0) <= 1536:
        raise web.HTTPBadRequest()
    async with seats[key]:
        active[key]+=1
        peak=max(peak,sum(active.values()))
        totals[key]+=1
        started=time.monotonic()
        try:
            async with request.app['client'].post(backend+'/v1/chat/completions',json=payload) as res:
                result=await res.json(content_type=None)
                if res.status!=200:
                    print(key,res.status,str(result.get('error',{}).get('type','error'))[:70],flush=True)
                elif result.get('model')!=key:
                    raise web.HTTPBadGateway()
                else:
                    usage=result.get('usage',{})
                    print(json.dumps([key,schema.get('name','vision'),result['choices'][0].get('finish_reason'),
                                      round((time.monotonic()-started)*1000),usage.get('prompt_tokens'),
                                      usage.get('completion_tokens'),sum(active.values())]),flush=True)
                return web.json_response(result,status=res.status)
        finally:
            active[key]-=1

if __name__=='__main__':
    app=web.Application(client_max_size=2000000)
    app.cleanup_ctx.append(resources)
    app.add_routes([web.get('/api/v0/models',models),web.post('/v1/chat/completions',completion)])
    web.run_app(app,host='127.0.0.1',port=gateway_port(),access_log=None)
