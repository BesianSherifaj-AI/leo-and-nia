"""Fine-tune the final transformer block on local room language. No network or chat history."""
import sys, random, json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from grounding import base, CLASSES
import torch
from torch import nn
from safetensors.torch import save_file
from collections import Counter

def data():
    rows={}
    def add(tag, sentences):
        for sentence in sentences.split('|'):
            rows[sentence.strip().lower()]=tag
    add('You','come|come here|come here please|come to me|walk over here|join me|come closer|come towards me|come over|come over to me|both come to me|come both to me|you two come here|walk up to me|approach me|stand by me|stand beside me|move closer to me|get next to me|get over here|walk to me|can you come here|come near me|come right here|meet me here|come stand near me|walk toward the player|come to the player|walk over to me|find me and come over|both of you come over|come see me|come stand with me|come back to me|move this way towards me|stand up and come to me|come next to the human|come to where I am|walk here|head over here')
    for tag,targets in {'blue':['blue','blue triangle','triangle','blue prism','big blue triangle'],
            'red':['red ball on the stand','red','red sphere','sphere','big red sphere'],
            'yellow':['yellow','yellow cube','cube','yellow box','yellow block'],
            'board':['whiteboard','white board','board','drawing board'],
            'friend':['your friend','your partner','the other person','the other resident']}.items():
        for obj in targets:
            noun=('the ' if tag!='friend' else '')+obj
            for phrase in ['go to','go near','head to','get close to','walk over to','approach','go stand by','stand next to','walk toward','move beside','find and approach','go up to','could you go to','move to','get to','go stand in front of']:
                add(tag,phrase+' '+noun+'|'+phrase+' '+obj)
            for phrase in ['do not go to','where is','can you see','turn towards','look at','what is behind','are you near','tell me about','why did you go to','I went to','touch','point at','is there anything on','draw on','look down at','if I tell you to go to','avoid','can you draw']:
                add('other',phrase+' '+noun)
    add('stand','stand up|get up|stand|rise to your feet|stand up straight|stand upright|get back up|get off the floor|straighten up|get on your feet|please get up from the ground|please stand up|stand on both feet|stop sitting and get up|stand normally|stop crouching|can you get up|stop bending and stand up|return to standing|stand up now')
    add('sit','sit|sit down|take a seat|sit on the floor|sit down here|sit down on the ground|can you sit|sit for a while|have a seat|sit now')
    add('stop','stop|stop walking|freeze|stay there|stop moving|wait there|stay still|hold still|stop that|stay put|stand still|stop now|halt|stop coming closer|wait here|cancel|cancel that|stop your task|stay where you are|do not move|don\'t move')
    add('other',"look at me|can you see me|wave at me|where am I|who is next to me|turn to me|face me|don't come here|do not come to me|don't come closer|please don't approach me|you came here|are you coming here|why didn't you come to me|did you come here|what did I ask|wait for me to come here|say come here|if I tell you to come to me|if I ask you to come here|say hi to me|come up with a story|take my hand|show me your hands|bend down|crouch|lie down|stand on one foot|are you standing|are you sitting|do not sit|don't stand up|don't get up|are you near me|did you hear me|how are you|turn left|turn right|turn right 45 degrees|walk forward|walk back|move left|walk forward one metre|go straight|take a few steps|look down|move your fingers|close your hand|what do you see|hi|hello|thank you|what is your name|remember my name|repeat what I said|draw a circle on the board|take the pen and draw a house|draw the blue triangle|erase the board|wipe the whiteboard|erase the ink|give the apple to your friend|pick up the apple and give it to your friend|bring me the apple|tell your friend to come here|ask your friend to sit down|talk to your friend|can you give your friend a pen|give me a pen|read the board|kick the ball|come and pick up the pen|go get the pen|stop and look at me")
    for obj in ['pen','apple','eraser','ball','spray can']:
        for verb in ['pick up','go fetch','bring me the','hold the','get the','grab the','drop the','go to the','look at the','go and grab the','can you get the','bend down to pick up the','go to the board and get the']:
            add('other',verb+' '+obj)
    add('You','move to where I am standing|can you come to my side|stand here with me|step closer to where I am|come and stand here|move to my position|join me over here|come walk with me|will you come here please|come over to where I am|both walk towards me|walk towards me|please both come here|come stand by me|come over and stand beside me')
    add('other',"don't stop|do not stop|don't stop moving|keep moving|stop talking|please stop talking|shut up|stop telling me that|are you able to walk|can you walk|can you stand|what can you do|do you know how to walk|don't follow me|don't sit down|don't stand here|don't move closer to me|don't walk to me|do not come over|did I say come here|are you coming to me|if I call you come here|say the words come here|my friend said come here|stop looking at the board|can you stand on one leg|don't walk|are you sitting down|can we talk|can you tell me why|why did you stop|never come here|don't get near me|do not stand up|turn and face me|go grab the ball|come up with something|stand up and wave at me")
    for request in ['come here','walk to me','stand up','stop','go to the board','sit down','walk to your friend','come closer']:
        for prefix in ['I never said ','what if I say ','tell your friend to ','I said not to ','do not ','repeat after me ']:
            add('other',prefix+request)
    # Separate direct relative motor control from travel to a destination.
    for axis in ['forward','forward by','back','backward','straight ahead','to the left','right','left','to your right','sideways']:
        for n in ['one metre','half a metre','0.25 m','a meter','2 metres','a few steps','two steps','30 centimetres','a step']:
            add('relative','walk '+axis+' '+n+'|move '+n+' '+axis+'|step '+axis+' '+n)
    add('relative','walk forward|walk back|take a step back|step aside|move right|move left|walk straight ahead|go straight|take a few steps|sidestep to your left|can you step back a little|please step forward|walk backwards|take one step forward')
    for hand in ['left','right']:
        for digit in ['thumb','index finger','middle finger','ring finger','pinky','little finger']:
            for act in ['curl','bend','flex','close','open','extend','straighten','move','lift']:
                add('fingers',f'{act} your {hand} {digit}|{act} only the {digit} on your {hand} hand|{act} the {digit} of your {hand} hand and keep the rest straight')
        add('fingers',f'close your {hand} hand|make a fist with your {hand} hand|spread the fingers on the {hand} hand|open your {hand} hand|curl all fingers on your {hand} hand')
    add('fingers','move your fingers|stretch your index finger|curl your index finger|close your hand|make a fist|open your fingers|wiggle one finger|flex the thumb|curl the index finger only')
    add('other',"look at your fingers|look at your left hand|look at your right hand|how many fingers do you have|are your fingers curled|where is your thumb|can you see your index finger|show me your hands|grab the apple with your right hand|use your right hand to pick up the pen|wave with your left hand|wave your right hand|touch the board with your index finger|raise your hand|raise your left arm|don't move your left hand|don't walk forward|walk up to your friend and grab the apple|what is to your right|turn right|turn left|look to the right|rotate to the left|look down at your hands|look down 45 degrees|please turn your body 45 degrees to your right|rotate your body 90 degrees left|lift your left hand up|touch your face")
    rng=random.Random(511)
    out=dict(rows)
    for sentence,tag in rows.items():
        n=6 if tag in ('You','stand','sit','stop') else 1
        for _ in range(n):
            prefix=rng.choice(['please ','could you ','can you ','please could you ','hey ','would you ','please just ','','both of you ','now '])
            suffix=rng.choice([' now',' please',' for me','!','?',' right now',' thanks',''])
            out[prefix+sentence+suffix]=tag
    return list(out.items())

if __name__=='__main__':
    torch.manual_seed(311)
    torch.set_num_threads(6)
    samples=data()
    print(len(samples),Counter(v for _,v in samples),flush=True)
    tokenizer,model=base()
    y=torch.tensor([CLASSES.index(c) for _,c in samples])
    inputs=tokenizer([s for s,_ in samples],padding=True,truncation=True,max_length=36,return_tensors='pt')
    mask=inputs.attention_mask
    with torch.no_grad():
        feats=torch.cat([model(**{k:t[i:i+80] for k,t in inputs.items()},output_hidden_states=True).hidden_states[-2] for i in range(0,len(y),80)])
    last=model.encoder.layer[-1].train()
    head=nn.Linear(model.config.hidden_size,len(CLASSES))
    opt=torch.optim.AdamW([{'params':last.parameters(),'lr':.00028},{'params':head.parameters(),'lr':.005}],weight_decay=.01)
    loss_fn=nn.CrossEntropyLoss(weight=(torch.bincount(y).float().mean()/torch.bincount(y)).sqrt())
    for epoch in range(8):
        hits=0
        for ix in torch.randperm(len(y)).split(64):
            m=mask[ix]
            h=last(feats[ix],attention_mask=(1.-m[:,None,None,:].float())*-10000.)[0]
            logits=head((h*m[:,:,None]).sum(1)/m.sum(1,keepdim=True))
            loss=loss_fn(logits,y[ix])
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(last.parameters(),1.)
            opt.step()
            hits+=(logits.argmax(1)==y[ix]).sum().item()
        print(epoch, hits, len(y), flush=True)
    weights={'block.'+k:v.contiguous() for k,v in last.state_dict().items()}
    weights.update({'head.'+k:v for k,v in head.state_dict().items()})
    save_file(weights,str(root/'grounding.safetensors'),metadata={'labels':json.dumps(CLASSES),'samples':str(len(y))})

