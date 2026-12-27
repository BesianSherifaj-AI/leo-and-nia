import json,sys
from PIL import Image,ImageDraw
W='work/w3b/'
for k in sys.argv[1:]:
    m=json.load(open(W+'film-'+k+'-manifest.json'))
    w,h=300,394;sheet=Image.new('RGB',(8*w,3*h),'#111');vals=[]
    for i,f in enumerate(m):
        im=Image.open(W+'film-%s-%02d.jpg'%(k,i)).convert('RGB').resize((w,h));d=ImageDraw.Draw(im)
        cloth=[q for q in f['metrics'] if q[0] in('Wear_tee','Wear_summer-dress')][0]
        s=cloth[4];hang=s[8:12];vals.append((f['spec']['step'],[round(v,2) for v in hang]))
        d.text((6,6),'%d  hang %.2f %.2f'%(f['spec']['step'],hang[2],hang[3]),fill='yellow')
        sheet.paste(im,((i%8)*w,(i//8)*h))
    sheet.save(W+'film-%s.jpg'%k,quality=86);print(k,vals)
