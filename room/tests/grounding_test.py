"""Regression coverage with a separate exact-match exclusion count."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from grounding import classify

cases={
'You':['Leo and Nia come here','Nia and Leo, please both walk towards me','Leo come to me','come both to me','hey Leo, get over here please','would you come and stand next to me?', 'come a little closer','can you come over here to me','Leo, move over here','come stand next to me','please stand up and come over here','both of you walk to me now','can you two come here','walk up here to me','come to my side'],
'blue':['Leo go to blue triangle','go stand next to the blue triangle please','walk to that triangle','would you move over to the blue shape'],
'red':['please approach that red sphere','go over to the big red ball','head for the red sphere'],
'yellow':['move next to the yellow cube','can you walk to that yellow box','go stand beside the cube'],
'board':['step closer to the board','go over by the whiteboard'],
'friend':['go to Nia','please walk up to Nia','walk over next to Nia'],
'stand':['get back on your feet','rise up please','Leo stand up now','could you get up off the floor'],
'sit':['please sit down beside me','take a seat please'],
'stop':['stop moving please','Leo, cancel that','please stay right there'],
'relative':['walk forward half a metre','please walk forward by thirty centimeters','can you take one step backwards','step to your right by 0.4 metres','move 0.6 meters straight ahead'],
'fingers':['stretch your index finger','curl just the index finger of your right hand and leave the others open','straighten the little finger on your left hand','make a fist with the right hand please','flex your left thumb only'],
'other':["don't stop","please stop talking","are you able to walk?", "don't come over here",'Leo do not walk towards me','I never asked you to come here','can you tell Nia to come to me','why are you next to the blue triangle?','who is near the whiteboard?','please look at the cube','can you see the red ball?','draw me a blue triangle','go to the board and draw a circle','go get that apple for Nia','turn to face me','can you show me your hand','are you still sitting down','can you pick up the eraser','get the pen off the floor','what did I just ask you to do','wave to Nia','tell me your name','look at me now','give Nia the apple','erase that blue circle','how are you doing','did I say come here','stop talking about the board','Nia is over here','do not approach the red sphere','if you see me, would you come here','go grab the pen from the floor and hold it','pick up the eraser','go grab the apple and give it to Nia']}
if __name__=='__main__':
    from training.ground import data
    from grounding import normalize
    from unittest.mock import patch
    import intelligence as ai
    seen={q.lower().rstrip(' ?!.') for q,_ in data()}
    count=hits=new=novel_hits=0
    for label,rows in cases.items():
        for line in rows:
            got,prob=classify(line,'Leo')
            count+=1
            if normalize(line,'Leo').lower().rstrip(' ?!.') not in seen:
                new+=1
                novel_hits+=int(got==label)
            if got!=label:print(label,got,prob,line)
            else:hits+=1
    print('Correct',hits,'of',count,'including',novel_hits,'of',new,'absent after normalization')
    assert count==hits
    with patch.object(ai,'_infer',return_value='{"decision":"decline","reply":"Maybe later."}') as answer:
        state=dict(message='Leo, come here',mode='room')
        assert ai.read_request(None,'Nia','Leo',state,{}, {},None)['reply']==''
        assert not answer.called
        assert ai.read_request(None,'Leo','Nia',state,{}, {},None)['action']=={'type':'wait'}
        assert answer.call_count==1
    assert ai._addressed_elsewhere('hey, Leo, come here','Leo','Nia')
    assert ai._addressed_elsewhere('come here Leo','Leo','Nia')
    assert not ai._addressed_elsewhere('Nia and Leo walk to me','Nia','Leo')
    assert ai._unpack('{"voice":"quiet","reply":"My plan","action":{"type":"wait"}}',{})['reply']==''
    print('Addressing, speech and refusal passed')

    def choices(pose, exploring):
        schema=ai._body_schema({},None,{'posture':pose},exploring=exploring)
        return {o['properties']['type']['enum'][0]:o['properties']
                for o in schema['properties']['action']['anyOf']}
    def edge(fields,idx):
        return {k:(v['enum'][idx] if 'enum' in v else edge(v['properties'],idx))
                for k,v in fields.items()}
    opts=choices('stand',True)
    for kind in ('walk','look','turn_body','move_hand','position_grip','hands'):
        for idx in (0,-1):
            assert ai.action(edge(opts[kind],idx),{})
    assert -79 not in opts['walk']['right']['enum']
    assert 28.64 not in opts['move_hand']['yaw']['enum']
    assert 'enum' not in choices('stand',False)['walk']['right']
    for pose in ('sit','lie'):
        assert not {'walk','kick'}.intersection(choices(pose,True))
    print('Exploration limits, continuous direct control and resting postures passed')

