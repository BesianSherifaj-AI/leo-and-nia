from pathlib import Path
import json,sys,subprocess,shutil
root=Path(__file__).resolve().parents[3]
folder=root/'work'/'music'/'mind'
folder.mkdir(exist_ok=True,parents=True)
todo={}
for arg in sys.argv[1:]:
 target=root/'work'/arg
 for line in (target/'results.jsonl').read_text('utf8').splitlines():
  row=json.loads(line)
  if score:=row['artifact'].get('score'):
   out=target/(row['id']+'.wav')
   if out.exists(): continue
   src=folder/('-'.join([*target.parts[-2:],row['id']])+'.json')
   src.write_text(json.dumps(score),'utf8')
   out.with_suffix('.json').write_text(json.dumps(score,indent=1),'utf8')
   todo[src]=out
if todo:
 py=[sys.executable,'-B','-X','utf8']
 subprocess.run([*py,'../tools/slot.py','browser','--',*py,'egg/tests/audio_render.py',*map(str,todo)],cwd=root,check=True)
 for src,out in todo.items():
  shutil.copyfile(src.with_suffix('.wav'),out)
