import test from 'node:test'
import {execFileSync} from 'node:child_process'

test('move prompt and free square answers through the resident decoder',()=>{
  const script=`
import sys,json
sys.path.insert(0,'egg')
import resident,express,repair
def move(answer):
    c=dict(agency=2,name='Nia',peer='Leo',grid='O 2 3 / 4 5 6 / 7 8 9',free=list(range(2,10)))
    def ask(system,text,schema,**kw):
        assert 'Your turn' in text and '{"cell":N}' in text
        return repair.read(json.dumps(answer),schema)
    return resident.turn('move',c,'',ask,express.read).get('cell')
result=[move(a) for a in [
    dict(cell=9),dict(cell='center'),dict(cell='middle square'),dict(say='Center.'),
    dict(say='top right'),dict(cell='top left'),dict(say='1'),dict(say='Center or right?'),
    dict(say='Center. Point to the middle square.'),dict(wait='pass',say='Center'),dict(think='Center')]]
assert result==[9,5,5,5,3,None,None,None,None,None,None],result
`
  const win=process.platform==='win32'
  execFileSync(win?'py':'python3',[...(win?['-3.11']:[]),'-B','-X','utf8','-c',script],{stdio:'inherit',windowsHide:true})
})
