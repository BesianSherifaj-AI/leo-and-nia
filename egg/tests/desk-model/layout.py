from pathlib import Path
import json

# Label, width in units. Actual centre of a key in the local Y-up desk.
rows = [
    ['Esc',*'1234567890-=',('Backspace',2),'Del'],
    [('Tab',1.5),*'qwertyuiop[]',('\\',1.5),'Home'],
    [('Caps',1.75),*"asdfghjkl;'",('Enter',2.25),'PgUp'],
    [('Shift',2.25),*'zxcvbnm,./',('ShiftR',1.75),'Up','PgDn'],
    [('Ctrl',1.25),('Fn',1.25),('Alt',1.25),('Space',6.25),'AltR','Menu','CtrlR','Left','Down','Right']
]
keys=[]
for j,row in enumerate(rows):
    start=-8
    for k in row:
        label,width=k if isinstance(k,tuple) else (k,1)
        keys.append(dict(key=label,x=round((start+width/2)*.019,6),y=.791,z=round(.168+j*.019,6),width=width))
        start+=width
    assert start==8
Path(__file__).with_name('keys.json').write_text('[\n'+',\n'.join(json.dumps(k) for k in keys)+'\n]\n')
print(len(keys),'keys')
