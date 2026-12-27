"""Paired review of the same joined /live subjects in a synthetic local world."""
import run as live
from pathlib import Path
import sys,json
from PIL import Image,ImageFont,ImageDraw

live.HERE=out=live.WORK/'w2'
out.mkdir(exist_ok=True)
live.FILES={p:live.WEB/p[1:] for p in live.FILES}
def defaults():
    return [dict(who=n,distance=d,view=v,hour=h)
            for n in ('Nia','Leo') for h in (15,20.5) for d in (3,1.2) for v in live.VIEWS]
# Each of the twelve entries has its own 2 m frame. The selected item
# is listed first even when another garment covers a different slot.
def cuts():
    looks=[
        ('Leo','tee jeans sneakers'), ('Leo','hoodie chinos sneakers'),
        ('Leo','jeans tee sneakers'),('Leo','chinos hoodie sneakers'),
        ('Leo','sneakers tee chinos'),('Nia','knit-top slim-jeans boots'),
        ('Nia','pullover slim-jeans boots'),('Nia','slim-jeans pullover sneakers'),
        ('Nia','summer-dress sneakers'),('Nia','boots summer-dress'),
        ('Leo','training-shirt training-shorts sneakers'),('Nia','training-shorts training-shirt sneakers')]
    return [dict(who=who,ids=ids.split(),distance=2,hour=15,
                 view='three' if j in (1,2,4,6,7,9,11) else 'front') for j,(who,ids) in enumerate(looks)]

def actions():
    return [dict(who=n,distance=2,pose=p,hour=15)
            for n in ('Nia','Leo') for p in ('sitting','squat','overhead','running')]

def stress():
    # Pose the non-default cuts as complete outfits as well.
    looks=[('Nia','summer-dress boots'),('Nia','pullover slim-jeans sneakers'),
           ('Leo','hoodie chinos sneakers'),('Leo','training-shirt training-shorts sneakers')]
    return [dict(who=who,ids=ids.split(),hour=15,distance=2,pose=pose)
            for who,ids in looks for pose in ('sitting','squat','overhead','running')]

def main():
    stage=sys.argv[1]
    shots=defaults()
    if stage=='old' and (out/'old-manifest.json').exists():
        raise ValueError('Old control already recorded')
    if stage=='new':shots+=cuts()+actions()
    elif stage=='looks':shots=cuts()
    elif stage=='motion':shots=actions()
    elif stage=='stress':shots=stress()
    elif stage!='old':
        shots=json.loads((out/(stage+'.json')).read_text('utf-8-sig'))
    for garment in (out/stage).glob('*.bin'):
        live.FILES['/models/wear/'+garment.name]=garment
    live.capture(shots,stage)
if __name__=='__main__':main()
