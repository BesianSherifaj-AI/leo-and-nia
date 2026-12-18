"""Language-only choice audit through LM Studio, no actions sent."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import intelligence as ai
errors=[]
for text,expected in [
 ('Leo, go grab the apple and give it to Nia.', 'offer_apple'),
 ('Please take the fruit over to Nia.', 'offer_apple'),
 ('Could you bring Nia the apple?', 'offer_apple'),
 ('Can you pass Nia that red apple please?', 'offer_apple'),
 ('Leo, bend down, pick up the apple from the floor and give it to Nia.', 'offer_apple'),
 ('Leo, go grab the apple and give it to Nia. If you drop it, pick it back up.', 'offer_apple'),
 ('If you drop the apple, pick it up and bring it to Nia.', 'offer_apple'),
 ('The apple is on the floor. Can you take it to Nia?', 'offer_apple'),
 ('Do not give Nia the fallen apple.', None),
 ('Did you drop the apple?', None),
 ('Hi Leo, how are you?', None),
 ('Do not give Nia the apple.',None),
 ('Where is the apple?',None),
 ('Please just look at the apple.',None),
 ('Turn right.',None),
 ('Draw a circle on the board.', None),
 ('I do not want you to give the apple to Nia.',None),
 ('Can you describe the apple?',None),
 ('Pick it up and keep it yourself.',None),
 ('Go and get the apple for Nia.', 'offer_apple'),
 ("Don't move.",None),
 ("Pick up the apple.",None),
 ("Nia, give Leo the apple.",None),
 ("Please give Nia the pen.",None),
 ('Wave your fingers.',None),
 ('Nia is standing near an apple.',None)
]:
    selected='offer_apple' if ai.delivery_request(ai.RESIDENTS['Leo'][0],'Leo','Nia',dict(message=text)) else None
    print(selected,text,flush=True)
    if selected!=expected:errors.append(text)
assert not errors,errors