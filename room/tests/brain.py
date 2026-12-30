"""Standalone local adapter checks. Never contact an inference server."""
from base64 import b64encode
from io import BytesIO
import json
from pathlib import Path
import sys
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import intelligence as ai


def reject(expected, fn, *args):
    try:
        fn(*args)
    except expected:
        return
    raise AssertionError(f"Unexpected acceptance by {fn.__name__}")


visible = {"pen": {"point": [0.2, 1, 0.3]}}
assert ai.action({"type":"position_grip","side":"right","pitch":1.2},visible)==dict(type="hand",side="right",pitch=1.2)
assert ai.action({"type":"wait"}, visible) == {"type":"wait"}
assert ai.action({"type":"turn_body","direction":"left","degrees":45}, visible)["yaw"] == -45
assert ai.action({"type":"reach_object","target":"pen","grip":True,"side":"left"}, visible)["type"] == "reach"
f = dict.fromkeys(ai.DIGITS, 0)
f["pinky"] = 1
assert ai.action({"type":"flex_fingers","fingers":f,"side":"left"}, visible)["fingers"] == [0,0,0,0,1]
for cmd in [
    {"type":"reach","target":"apple","grip":True,"side":"left"},
    {"type":"hand","side":"right","fingers":[0]*6},
    {"type":"hand","side":"left","fingers":[0,1,1,1,2]},
    {"type":"look","yaw":175},
    {"type":"stroke","side":"left","points":[[0,1,0.2]]},
    {"type":"turn","yaw":float("nan")},
    {"type":"walk","right":float("inf")},
    {"type":"walk","forward":True},
    {"type":"teleport"},
]:
    reject(ValueError, ai.action, cmd, visible)
reject(RuntimeError, ai._unpack, "<think>hidden</think>{}", visible)
reject(RuntimeError, ai._unpack, "go left", visible)
eye = BytesIO()
Image.new('RGB',(16,24)).save(eye,'JPEG')
state = {"mode":"room","message":"Turn right!", "senses":{"visible":visible},
         "image":"data:image/jpeg;base64,"+b64encode(eye.getvalue()).decode()}
for name,other_model in [("Leo","evolution-nia"),("Nia","evolution-leo")]:
    state["name"] = name
    with patch.dict("os.environ",{"SIM_MODEL":""}), \
            patch.object(ai,"available_models",return_value={}) as discover, \
            patch.object(ai,"_infer",return_value='{"action":{"type":"wait"},"reply":"No."}') as call:
        result = ai.think(state)
        assert call.call_args.args[0] == "egg-awareness"
        assert f"You are {name}" in call.call_args.args[1]
        assert result["action"] == {"type":"wait"} and result["reply"] == "No."
        assert call.call_count == 1
        discover.assert_not_called()
        call.reset_mock()
        for field in ("thinking","vision"):
            try:
                ai.think(dict(state,profile={field:other_model}))
            except RuntimeError as e:
                assert str(e)=="Dedicated model belongs to another resident", (name,field,e)
            else:
                raise AssertionError(f"{name} accepted {other_model} for {field}")
            discover.assert_not_called()
            call.assert_not_called()
reject(ValueError, ai.think, dict(state,name="unknown"))
reject(ValueError, ai.think, dict(state,image="bad"))
reject(ValueError, ai.think, dict(state,senses={"visible":[]}))
print("Motor constraints, sight checks, resident routing and independent refusal passed")


both=ai.action({"type":"hands","left":{"x":.2,"fingers":[0,0,1,0,0]},"right":{"x":-.2,"fingers":[1,0,0,0,0]}},visible)
assert both['left']['fingers'][2]==1 and both['right']['fingers'][0]==1
for skill in ("draw_circle","erase_ink"):
    for decision,expected in (("accept",skill),("decline","wait")):
        assert ai._unpack('{"decision":"'+decision+'"}',{},skill)["action"]=={"type":expected}
    assert ai._unpack('{"action":{"type":"draw_circle"}}',{},skill)["action"] is None
print("Board invitation consent and missing decision checks passed")

# A private utterance uses the resident's motor menu. Only a lab invitation uses accept/decline.
for who in ('Leo','Nia'):
    trained=dict(state,name=who,mode='private',message='Fetch the pen.',
                 senses={'visible':{},'skill':{'exchange':True,'board':'draw_circle' if who=='Leo' else 'erase_ink'}})
    for answer,expected in [('pickup pen',{'type':'pickup','target':'pen'}),('wait',{'type':'wait'})]:
        with patch.object(ai,'_infer',return_value=json.dumps({'action':answer})) as call:
            assert ai.think(trained)['action']==expected
            assert 'pickup pen' in call.call_args.kwargs['schema']['properties']['action']['enum']
            frame=json.loads(call.call_args.args[2])
            assert frame['newSpeech']=='Fetch the pen.' and frame['current']['visible']=={}
    with patch.object(ai,'_infer',return_value='{"action":"pickup pen"}') as call:
        busy={**trained,'senses':{**trained['senses'],'right':{'grip':True,'holding':'eraser'}}}
        assert ai.think(busy)['action'] is None
        assert 'pickup pen' not in call.call_args.kwargs['schema']['properties']['action']['enum']
for item in ['apple','pen','eraser','ball','spray']:
    assert ai.action({'type':'pickup','target':item},{})['target']==item
reject(ValueError,ai.action,{'type':'pickup','target':'board'},{})
print('Pickup consent, occupied hand and portable target checks passed')
