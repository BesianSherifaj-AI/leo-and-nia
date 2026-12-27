"""W3 paired real /live exposures. Optionally point W3_WEB to a joined export."""
import os,sys,json
from pathlib import Path
import w2
live=w2.live
out=live.HERE=live.WORK/'w3'
out.mkdir(exist_ok=True)
live.WEB=Path(os.environ.get('W3_WEB',live.WEB)).resolve()
live.FILES={p:live.WEB/p[1:] for p in live.FILES}
# Review a control checkout against the same joined lighting and motion.
# The baseline may be an untouched copy of just the original wardrobe files.
if os.environ.get('W3_CONTROL'):
    root=Path(os.environ['W3_CONTROL']).resolve()
    class Control(live.Local):
        def translate_path(self,path):
            from urllib.parse import urlsplit
            key=urlsplit(path).path
            if key in ('/garmentFabric.js','/garmentFit.js','/garmentHang.js','/wardrobe.js','/wearMotion.js','/wearCoverage.js') or key.startswith('/models/wear/'):
                file=root/key[1:]
                if file.resolve().is_relative_to(root) and file.is_file():return str(file)
            return super().translate_path(path)
    live.Local=Control
looks={
    'tee':('Leo','tee jeans sneakers'), 'red':('Nia','knit-top slim-jeans boots'),
    'dress':('Nia','summer-dress boots'),'cream':('Nia','pullover slim-jeans sneakers'),
    'hoodie':('Leo','hoodie chinos sneakers'),'track':('Leo','training-shirt training-shorts sneakers')}
studies=[
    ('tee','arm','overhead'),('red','arm','overhead'),
    ('tee','knee','squat'),('red','knee','sitting'),('tee','knee','running'),
    ('dress','lap','sitting'),('dress','lap','walking'),('dress','lap','squat'),
    ('tee','cap',''),('red','back',''),('cream','back',''),('tee','neck',''),('red','neck','')]
def frame(index,view='front',hour=15):
    name,area,pose=studies[index]
    who,ids=looks[name]
    return dict(who=who,ids=ids.split(),area=area,distance=1.6,view=view,hour=hour,**({'pose':pose} if pose else {}))
def study():
    return [frame(i,v,t) for i in range(len(studies)) for t in (15,20.5) for v in live.VIEWS]
def extra():
    return [dict(frame(0,v,15),who=who,ids=ids.split()) for who,ids in [looks[k] for k in ('cream','hoodie','track')] for v in ('front','side')]+[
        dict(frame(11,v,20.5),who=who,ids=ids.split()) for who,ids in [looks[k] for k in ('cream','hoodie','track','dress')] for v in ('front','side','back')]
def sample():
    return [frame(i,v,t) for i,v,t in [(0,'front',15),(1,'side',15),(2,'front',15),(2,'side',15),(3,'side',15),
      (5,'front',15),(5,'side',15),(6,'front',15),(7,'side',15),(8,'front',15),(9,'back',20.5),(11,'front',20.5)]]
if __name__=='__main__':
    tag=sys.argv[1]
    mode=sys.argv[2] if len(sys.argv)>2 else tag
    if tag=='before' and (out/'before-manifest.json').exists(): raise ValueError('Control exists')
    shots={'before':study(),'after':study()+w2.cuts(),'extra':extra(),'sample':sample()}.get(mode)
    if shots is None: shots=json.loads((out/(mode+'.json')).read_text(encoding='utf-8-sig'))
    live.capture(shots,tag,size='808x1060',fixed=True)
