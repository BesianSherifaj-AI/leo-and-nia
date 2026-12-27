"""One whole step in motion. Sleeves and hems may not change length from picture to picture."""
import json,sys
from w3b import live,looks,out
STEPS=range(34,100,3)
def frames(look,area,view):
    who,ids=looks[look]
    return [dict(who=who,ids=ids.split(),area=area,distance=1.6,view=view,hour=15,pose='walking',step=n) for n in STEPS]
if __name__=='__main__':
    look,area,view=sys.argv[1:4]
    live.capture(frames(look,area,view),'film-'+look+'-'+view,size='404x530',fixed=True)
