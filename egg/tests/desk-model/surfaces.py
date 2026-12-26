"""Original oak grain, woven cloth, keyboard, notepaper and perforation textures.
Run with py -3.11 egg/tests/desk-model/surfaces.py from the project root.
"""
from pathlib import Path
import json
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont

rng = np.random.default_rng(709)
out=Path('work/model')
out.mkdir(exist_ok=True,parents=True)
keys=json.loads(Path(__file__).with_name('keys.json').read_text())

def noise(w,h,n,m):
    return np.asarray(Image.fromarray(rng.standard_normal((m,n),dtype=np.float32)).resize((w,h),Image.Resampling.BICUBIC))

def rgb(pixels):
    return Image.fromarray(np.clip(pixels,0,255).astype('uint8'))

def oak():
    # Parallel-sawn boards with cathedral grain where the cut grazes an annual ring.
    w,h=2048,1024
    b=np.zeros((h,w,3),dtype=np.float32)
    for j,(a,z) in enumerate(zip([0,146,319,470,652,835],[146,319,470,652,835,h])):
        m=z-a
        y,x=np.indices((m,w),dtype=np.float32)
        v=y+noise(w,m,7,2)*3.7+noise(w,m,25,4)*.9
        radial=np.sqrt((v-m*rng.uniform(-.2,1.3))**2+((x-rng.uniform(-500,2400))*.067)**2+150)
        phase=radial*.96+noise(w,m,6,12)*.44+noise(w,m,38,35)*.17
        early=(.5+.5*np.cos(phase))**5
        fiber=noise(w,m,82,m)+noise(w,m,260,m)*.72
        fleck=noise(w,m,74,m)
        grain=(noise(w,m,4,7)*3.6+noise(w,m,11,44)*2+fiber*3.9+
               np.sin(phase)*1.9-early*9.3-early*np.maximum(fiber,0)*10+
               np.maximum(fleck-1.15,0)*13+noise(w,m,w,m)*2)
        grain[0]-=10
        b[a:z]=np.array([187,143,99])+rng.normal(0,3)+grain[:,:,None]*np.array([1,.93,.78])
    # Contact darkening on the slab is stable even if room shadows are off.
    z,x=np.mgrid[-.37:.37:h*1j,-.86:.86:w*1j].astype(np.float32)
    for cx,cz,rx,rz,s,amount,ang in [
        (0,-.218,.121,.071,.016,.53,0),(-.554,-.173,.081,.069,.014,.54,.32),
        (.66,-.081,.087,.167,.031,.60,.33),(.039,.2,.263,.105,.007,.50,0),
        (-.734,.197,.055,.055,.011,.63,0),(.767,.244,.066,.066,.011,.57,0),
        (-.731,-.01,.062,.033,.02,.5,0),(.437,.228,.092,.071,.008,.48,.097)]:
        u,v=(x-cx)*math.cos(ang)-(z-cz)*math.sin(ang),(x-cx)*math.sin(ang)+(z-cz)*math.cos(ang)
        radius=min(rx,rz) if rx==rz else .014
        dist=np.hypot(np.maximum(abs(u)-rx+radius,0),np.maximum(abs(v)-rz+radius,0))
        ao=np.exp(-np.maximum(dist-radius,0)/s)
        b*=1-amount*ao[:,:,None]
    rgb(b).save(out/'oak.jpg',quality=91,subsampling=0)

def atlas():
    # The atlas is in image pixel coordinates. Its top half is a woven textile.
    im=Image.new('RGB',(1024,1024),(33,35,36))
    y,x=np.indices((512,512))
    f=noise(512,512,512,512)*4+noise(512,512,87,10)*1.8+noise(512,512,6,6)*2.3
    f+=np.sin((x+y)*2.18)*3+np.sin((x-y)*2.18)*3
    im.paste(rgb(np.array([68,76,73])+f[:,:,None]),(0,0))
    g=f*.6
    yy,xx=np.mgrid[-1:1:512j,-1:1:512j]
    g-=36*np.exp(-np.hypot(np.maximum(abs(xx+.15)-.575,0),np.maximum(abs(yy-.03)-.46,0))/.06)
    g-=32*np.exp(-((xx-.727)**2/.022+(yy-.16)**2/.23))
    im.paste(rgb(np.array([59,59,57])+g[:,:,None]),(512,0))
    pen=ImageDraw.Draw(im)
    for i,item in enumerate(keys):
        label=item['key']
        px,py=64*(i%16),512+64*(i//16)
        def color(a,b,c):return (a,b,c)
        bg=(195,195,181) if len(label)==1 else (100,112,111)
        if label in ('Esc','Enter'): bg=(201,105,57)
        if label=='Space':bg=(182,189,178)
        ink=(31,36,35) if len(label)==1 else (241,239,220)
        pen.rectangle((px,py,px+63,py+63),fill=bg)
        label=dict(Backspace='Back',ShiftR='Shift',AltR='Alt',CtrlR='Ctrl',Space='',Caps='Lock').get(label,label)
        if label in ('Left','Right','Up','Down'):
            a=['Right','Down','Left','Up'].index(label)*math.pi/2
            points=[(px+32+x*math.cos(a)-y*math.sin(a),py+32+x*math.sin(a)+y*math.cos(a)) for x,y in [(-7,-10),(4,0),(-7,10)]]
            pen.line(points,fill=ink,width=4,joint='curve')
        else:
            size=27 if len(label)==1 else (14 if len(label)>3 else 16)
            pen.text((px+30,py+30),label.upper() if len(label)==1 else label,font=ImageFont.load_default(size=size),fill=ink,anchor='mm')
    # Ruled task book and loose diagrams. No authored document content.
    pen.rectangle((0,832,330,1023),fill='#ede4c9')
    for x in range(6,329,9):
        for y in range(837,1022,9):pen.point((x,y),fill='#8d8879')
    pen.line((164,832,164,1024),fill='#b1a58a',width=3)
    pen.line((170,832,170,1024),fill='#fff6db',width=3)
    for x,y,r in [(53,891,26),(99,891,15),(99,958,32),(224,936,34),(292,936,18)]:
        for k in [r,r-4,4]:
            pen.ellipse((x-k,y-k,x+k,y+k),outline='#50647a',width=1)
        pen.line((x-r-7,y,x+r+7,y),fill='#a8785c')
        pen.line((x,y-r-7,x,y+r+7),fill='#a8785c')
    pen.line((36,928,56,965,99,958,99,891),fill='#50647a',width=2)
    pen.line((224,902,292,918,292,954,224,970),fill='#50647a',width=2)
    pen.rectangle((190,858,262,874),outline='#66767b')
    pen.rectangle((340,839,1023,1023),fill='#303235')
    for j in range(18):
        for i in range(67):
            x,y=345+10*i+5*(j%2),846+10*j
            pen.ellipse((x-3,y-3,x+3,y+3),fill='#101317')
            pen.arc((x-3,y-3,x+3,y+3),15,155,fill='#56585a')
    im.save(out/'atlas.png',compress_level=4)

if __name__=='__main__':
    oak()
    atlas()

