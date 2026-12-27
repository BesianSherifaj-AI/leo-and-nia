"""Matched W2, W3 and current wardrobe studies on the joined live page."""
import json,sys
from w3 import live,looks

out=live.HERE=live.WORK/'w3b'
out.mkdir(exist_ok=True,parents=True)
looks['kit']=('Nia',looks['track'][1])
studies=[
    ('tee','cap',''),('red','cap',''),('track','cap',''),('kit','cap',''),
    ('dress','cap',''),('tee','cap','squat'),('tee','waist','running'),
    ('red','waist','sitting'),('dress','lap','walking')]
def shot(index,view,hour):
    look,area,pose=studies[index]
    who,ids=looks[look]
    return dict(who=who,ids=ids.split(),area=area,distance=1.6,view=view,hour=hour,
                **({'pose':pose} if pose else {}))
def frames():
    cases=[shot(i,v,t) for i in range(len(studies)) for t in (15,20.5) for v in live.VIEWS]
    cases.extend([dict(shot(8,'front',15),pose='squat'),
                  dict(shot(8,'side',15),pose='sitting'),
                  dict(shot(0,'front',15),pose='overhead',area='arm')])
    return cases
if __name__=='__main__':
    tag=sys.argv[1]
    if tag in ['w2','w3'] and (out/(tag+'-manifest.json')).exists():
        raise FileExistsError('Keep the original control')
    picks=frames()
    if len(sys.argv)>2:picks=[picks[int(i)] for i in sys.argv[2].split(',')]
    live.capture(picks,tag,size='808x1060',fixed=True)
