"""Matched consecutive exposures from the isolated local live page."""
from w3b import looks,live
import sys
out=live.HERE=live.WORK/'w3c'
out.mkdir(exist_ok=True,parents=True)
def series(look,area,view,action,steps):
    n,pieces=looks[look]
    return [dict(who=n,ids=pieces.split(),area=area,distance=1.6,view=view,hour=15,film=action,
                 step=i) for i in steps]
def reels(mode):
    f=[]
    if mode=='audit':
        for look in ['tee','red','dress','hoodie','jeans']:
            for action,end in [('walk',145),('sit',150),('squat',110),('raise',165),('turn',96),('run',130)]:
                area={'jeans':'knee','dress':'lap'}.get(look,'arm')
                view='front' if action in ('turn','squat','raise') else 'side'
                f+=series('tee' if look=='jeans' else look,area,view,action,range(1,end,12))
    if mode=='start':
        f+=series('dress','lap','front','walk',range(1,24))
    if mode=='check':
        f+=series('red','cap','front','walk',[28,30,31,32,33,82,83,84,85,86])
        f+=series('tee','arm','front','raise',[17,18,19,20,21,95,96,97,98,99])
        for view in ('front','side'):
            f+=series('dress','lap',view,'walk',range(1,116,3))
            f+=series('dress','lap',view,'run',range(13,80,3))
    if mode in ('all','walk'):
        for look,area in [('tee','cap'),('dress','lap')]:
            for view in ('front','side'):
                f+=series(look,area,view,'walk',range(1,134,3))
    if mode in ('all','extra'):
        for look,area,view,action,end in [
            ('dress','lap','side','sit',145),('dress','lap','front','squat',109),
            ('tee','arm','front','raise',163),('red','arm','side','raise',163),
            ('hoodie','arm','front','turn',91),('tee','knee','side','run',127),
            ('red','cap','front','walk',133),('hoodie','cap','side','run',127),
            ('dress','lap','side','run',127)]:
            f+=series(look,area,view,action,range(1,end,6))
    return f
if __name__=='__main__':
    tag=sys.argv[1]
    live.capture(reels(sys.argv[2] if len(sys.argv)>2 else 'all'),tag,size='404x530',fixed=True)
