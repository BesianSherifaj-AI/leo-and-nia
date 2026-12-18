"""Check observed contact and pixel evidence. Never connect to a room."""
import json
import sys
from pathlib import Path


def check(score,events):
    def action(name,choice,status):
        return next((e for e in events if e['name']==name and e['status']==status
                     and e['action']==choice and e['contact'] and e['grip']),None)
    pen=action('Leo','draw_circle','Drawing')
    eraser=action('Nia','erase_ink','Wiping ink')
    assert pen and eraser and pen['at']<eraser['at'], 'Both grips and ordered contacts required'
    assert score['before']>1000 and score['after']==0 and score['wipes']>0, 'Board did not go from ink to clean'
    assert score['coverage']==36 and score['rms_mm']<5 and score['gap_mm']<10, 'Shape failed'
    assert 70<score['radius_mm']<125, 'Outside the target size range'
    print('Verified circle, both grips, contact order and complete blue ink removal')


if __name__=='__main__':
    data=json.loads(Path(sys.argv[1]).read_text('utf8'))
    check(data['evaluation'],data['events'])
