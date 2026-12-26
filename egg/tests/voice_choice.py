"""Optional loaded-model check. Run only through ../tools/slot.py model -- ..."""
from pathlib import Path
import json
import sys
from urllib.request import Request,urlopen
from urllib.error import URLError

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import express
from tts.plan import checked,plan
from tts.text import Lexicon

API="http://127.0.0.1:1234"


def main():
    try:
        with urlopen(API+"/api/v0/models",timeout=3) as response:
            available=json.load(response)["data"]
    except (URLError,TimeoutError):
        print("No local model endpoint. No request sent to a language model.")
        return
    model=next((m["id"] for m in available if m.get("state")=="loaded" and m.get("type") in ("llm","vlm")),None)
    if not model:
        print("No loaded language model. Skipped voice choice.")
        return
    payload={"model":model,"messages":[{"role":"system","content":express.RULES},
           {"role":"user","content":"An adult friend asks what the rain sounds like. Reply in one short line if you wish. You may use a voice cue, decline or stay silent."}],
           "max_tokens":100,"stream":False}
    request=Request(API+"/v1/chat/completions",json.dumps(payload).encode(),{"Content-Type":"application/json"})
    with urlopen(request,timeout=60) as response:
        text=json.load(response)["choices"][0]["message"]["content"]
    row=express.read(text)
    assert checked(row.tone)==list(row.tone)
    parts=plan(str(row),Lexicon(Path(__file__).resolve().parents[1]/"data"/"voice"/"misaki"),row.tone)
    print("Caption characters",len(row),"vocal cues",len(row.tone),"unknown cues",len(row.unknown),"parts",len(parts))


if __name__=="__main__":
    main()
