"""Assemble the recorded /live frames in manifest order, without retouching."""
import json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from w2 import out,live,defaults,cuts,actions

def make():
    frames={tag:json.loads((out/(tag+'-manifest.json')).read_text()) for tag in ['old','new']}
    assert [r['spec'] for r in frames['old']]==defaults()
    assert [r['spec'] for r in frames['new']]==defaults()+cuts()+actions()
    width=2984
    gap=12
    tile=482
    h=round(1040*tile/784)
    tall=round(1040*729/784)
    height=138+8*(h+69)+84+2*(h+63)+86+2*(tall+68)+42
    sheet=Image.new('RGB',(width,height),'#161b20')
    draw=ImageDraw.Draw(sheet)
    mint='#97dac8'
    paper='#eff1ec'
    smoke='#a4b0b8'
    def title(x,y,label,size=27,colour=paper):
        draw.text((x,y),label,font=ImageFont.load_default(size=size),fill=colour,anchor='lt')
    def photo(tag,k,x,y,w=tile):
        path=out/f'{tag}-{k:02d}.jpg'
        with Image.open(path) as im:
            target=(w,round(w*im.height/im.width))
            assert im.size==(784,1040)
            sheet.paste(im.resize(target,Image.Resampling.LANCZOS),(x,y))
    title(20,18,'W2    /    Wardrobe fitting',48)
    title(20,80,'Frozen bodies     /     Local live camera     /     Same pose, distance, view and light in each pair',29,smoke)
    title(2532,33,'01     DEFAULT OUTFITS',33,mint)
    y=130
    for row in range(8):
        spec=frames['old'][row*3]['spec']
        hour='15:00' if spec['hour']==15 else '20:30'
        title(20,y+8,f"{spec['who']}     /     {hour}     /     {spec['distance']} m",29)
        for j,view in enumerate(('Front','Side','Back')):
            for side,tag in enumerate(('old','new')):
                x=16+(j*2+side)*(tile+gap)
                title(x+tile-207,y+10,view+'     /     '+tag.upper(),24,mint if side else smoke)
                photo(tag,row*3+j,x,y+46)
        y+=h+69
    title(20,y+19,'02     The twelve candidates     /     2 m',36,mint)
    y+=84
    names=['Green crew tee','Dark hoodie','Straight jeans','Cotton chinos','White sneakers','Fitted red knit',
           'Cream pullover','Slim jeans','Summer dress','Ankle boots','Training shirt','Training shorts']
    for i,name in enumerate(names):
        x=16+(i%6)*(tile+gap)
        title(x+2,y,name,26)
        photo('new',24+i,x,y+36)
        if i%6==5:y+=h+63
    title(20,y+19,'03     Movement     /     Default outfits',36,mint)
    y+=86
    for i,spec in enumerate(actions()):
        x=16+(i%4)*(729+gap)
        action={'overhead':'Arms up','sitting':'Sitting','squat':'Squat','running':'Running'}[spec['pose']]
        title(x+2,y,spec['who']+'     /     '+action,27)
        photo('new',36+i,x,y+38,729)
        if i%4==3:y+=tall+68
    sheet.save(live.WORK/'gateW2.jpg',quality=95,subsampling=0)
    print('Gate',sheet.size,'24 pairs, 12 looks, 8 actions')
if __name__=='__main__':make()
