"""Exercise the residents' real request interpretation without sending actions."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import intelligence as ai
errors=[]
for name,other in [('Leo','Nia'),('Nia','Leo')]:
    for msg,expected in [
        (f'{name}, please pick up the pen from the floor and hold it. You can use your pickup skill.','pen'),
        (f'{name}, pick up the eraser.','eraser'),
        ('Go grab the spray can off the ground.','spray'),
        ('Bend down and get the apple.','apple'),
        ('Can you retrieve the ball for me?','ball'),
        ('Hi, how are you?',None),
        ('Do not pick up the pen.',None),
        ('What did you do with the eraser?',None),
        ('Look at the apple.',None),
        (f'{other}, grab the ball.',None),
        ('Get the pen and draw a circle on the board.',None),
        ('Use the eraser to wipe the ink.',None),
        ('Open your fingers and drop the spray can.',None),
        ('Where is the pen?',None),
        ('If you drop the eraser pick it up.',None),
        ('Turn left.',None)
    ]:
        got=ai.pickup_request(ai.RESIDENTS[name][0],name,other,dict(message=msg))
        if got!=expected:errors.append((name,msg,got,expected))
assert not errors,errors
print('32 pickup language checks passed')
