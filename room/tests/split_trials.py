"""Replay a recorded stereo image and measured senses in a disposable benchmark."""
import sys,os,requests,time,json,statistics,concurrent.futures
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import intelligence as ai
model,port,eye,eyeport,workers=sys.argv[1:6]
def request(name,port,prompt,system,schema=None):
    packet=dict(model=name,messages=[dict(role="system",content=system),dict(role='user',content=prompt)],reasoning_effort='none',temperature=.08,max_tokens=120 if schema else 36)
    if schema:packet['response_format']={'type':'json_schema','json_schema':dict(name='choice',strict=True,schema=schema)}
    r=requests.post('http://127.0.0.1:'+port+'/v1/chat/completions',json=packet,timeout=9)
    if not r.ok:raise ValueError('HTTP '+str(r.status_code))
    return r.json()['choices'][0]['message']['content']
def decide(_model,system,text,image,autonomous,*,schema):
    schema['properties']['values']=ai._array({'type':'number'},0,36)
    schema['required'].append('values')
    frame=json.loads(text)
    if eye!='none':
        seen=request(eye,eyeport,[dict(type='image_url',image_url={'url':image}),dict(type='text',text='What can you see? Identify objects and colors in ten words.')],"Describe only visible objects.")
        frame['visual']=seen[:140]
        if os.getenv('EYE_AUDIT'):print('eye',seen[:95])
    prompt=frame.pop('newSpeech')
    name=system.split(' ')[2].rstrip('.')
    scene=frame['current']
    body={x:scene[x] for x in ('visible','posture','blocked','left','right') if x in scene}
    options=frame.get('available',[])
    instruction='You are '+name+' in a physical room. Player is the human speaking to you. Choose your own next action from the menu. Answer questions without acting using wait. You can refuse. No completed actions yet. The values field is [] unless walk [forward,right] in meters, look [pitch down negative,yaw], turn_body [degrees positive], or hand coordinates. Give a short goal and optional reply.'
    user=json.dumps(dict(observed=body,vision=frame.get('visual'),menu=options),separators=(',',':'))+'\nPlayer says: '+prompt+'\nYour response as '+name
    return request(model,port,user,instruction,schema)
ai._infer=decide
sys.argv=sys.argv[:1]+['../state/egg-v1.json']
src=Path(__file__).with_name('model_trials.py').read_text()
if workers=='4':
    src=src.replace('max_workers=2','max_workers=4').replace('len(tests),2','len(tests),4').replace('[k,k+1]','range(k,k+4)').replace('d=ai.think(args);','''v=ai._sight(args["senses"]);ch=ai._actions(who,args["senses"],v);d=ai._unpack(decide("","You are "+who,ai._context(args,args["senses"],v,ch),args["image"],False,schema=ai._schema(ch)),v,choices=ch);''')
exec(compile(src,'model_trials.py','exec'))
