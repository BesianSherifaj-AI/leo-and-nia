"""Generate a synthetic corpus and train a compact CPU-only semantic encoder.

No chat logs, network access or language-model calls. Regenerates semantic.npz.
A second, ablated fit is for contrast only and is never loaded by the runtime.
"""
import os
for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"
os.environ["CUDA_VISIBLE_DEVICES"] = "-1"

from collections import Counter
from pathlib import Path
import random
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from semantic import COPY, HEADS, PEER, features

ITEMS = ("apple", "pen", "eraser", "ball", "spray")
ALIASES = dict(apple="apple|red apple|green apple|fruit|fresh apple",
               pen="pen|pen|marker|drawing pen|blue pen|whiteboard marker",
               eraser="eraser|eraser|board eraser|rubber|whiteboard eraser",
               ball="ball|ball|football|soccer ball|little ball",
               spray="spray|spray can|can of spray paint|spray paint|spray bottle|spraycan")
HUMAN = "come here|come to me|come over|come on over|walk here|come|move to me|come closer|head over here|walk to my side|come near me|stand beside me|walk toward me|get near me|approach me|walk up to me|come over to me|come stand next to me|join me|walk this way|come back|return to me|step over here|move closer|stand with me|get over here|meet me|come by me|go to the player|move towards the human|come where I am|come up here|walk over to me|come my way|stand by me|go over to me|come right here|step towards me|walk over here|move in my direction|go where I am standing|come stand here|come stand with me|walk to where I am|head to where I am|come where I am standing|go to where I'm standing|walk over to where I'm waiting|walk up to where I'm sitting|move close to where I'm standing|move close to me|step here beside me|join the player|go to my side|walk over my way|go to where I am now|move a bit closer to me|can you get here|come beside me|come stand over here|stand next to me"
FRIEND = "go to {p}|approach {p}|meet {p}|go near {p}|get close to {p}|come to {p}|stand beside {p}|visit {p}|go up to {p}|walk toward {p}|walk over to {p}|head to {p}|join {p}|move closer to {p}|walk up to {p}|stand next to {p}|move by {p}|go stand with {p}|get over to {p}|go see {p}|go stand near {p}|reach {p}|move towards {p}|go to your friend|approach the other resident|walk to your partner|head over to {p}|go over to {p}|move to {p}|go stand beside {p}|walk to {p}|move next to {p}|go over near {p}|come closer to {p}|go to where {p} is standing|come stand with {p}|walk to {p} now|visit your friend|head for {p}|go meet {p}|go to the spot where {p} is|join {p} there|stand close to {p}|go stand by {p}|hop over to {p}|get beside {p}|move in the direction of {p}|meet up with {p}|step over by {p}"
PICK = "pick up {x}|pick {x} up|go get {x}|get {x}|fetch {x}|collect {x}|grab {x}|take {x}|lift {x}|hold {x}|reach down and get {x}|bend and grab {x}|go grab {x}|go pick up {x}|grasp {x}|scoop up {x}|go and get {x}|find and pick up {x}|take hold of {x}|lift up {x}|go fetch {x}|pick {x} off the floor|go and collect {x}|go and pick {x} up|get your hands on {x}|reach for {x} and take it|pick up {x} off the ground|can you grab {x}|grab hold of {x}|go get me {x}|get hold of {x}|use your hand to grab {x}|take {x} in your hand|walk over and pick {x} up|take {x} from the floor"
GIVE = "give {p} {x}|give {x} to {p}|pass {x} to {p}|deliver {x} to {p}|bring {x} to {p}|bring {p} {x}|hand {x} to {p}|take {x} to {p}|pass {p} {x}|hand {p} {x}|offer {p} {x}|offer {x} to {p}|hand over {x} to {p}|give {x} over to {p}|let {p} have {x}|carry {x} to {p}|give {x} to your friend|pass {x} to your partner|give {x} to the other person|share {x} with {p}|bring {x} over to {p}|pass {x} over to {p}|hand {x} over to {p}|carry {x} over to {p}|take {x} over to {p}|deliver {p} {x}|give {x} to {p} please|get {x} for {p}|fetch {x} for {p}"
QUESTION = "where is {x}|do you see {x}|are you holding {x}|can you see {x}|did you pick up {x}|could you see {p}|are you coming here|are you near me|why are you here|what did I say|did you give {x} to {p}|why did you grab {x}|where is {p}|how do you feel|how are you|what's up|what are you doing|did I ask you to come here|what if I give {x} to {p}|can you tell me where {x} is|what do you see|where did you put {x}|what color is {x}|have you seen {x}|how close is {p}|is {x} yours|are you able to hold {x}|can you remember {x}|who gave {x} to {p}|what's in your hand|can you hear me|why didn't you come to me|how would you pick up {x}|who has {x}|can you describe {x}|what can you do|is {p} close to you|is there {x} here|is {x} on the ground|can you see {x} over here|is {p} holding {x}|can you see {x} over there|is {x} around here|did you drop {x}|are you still holding {x}|do you still have {x}|is that {x}|what is that|did you bring me {x}|what were you doing|can you look at {x} from there|how does {x} feel|do you think {x} is here|where have you put {x}|can you tell me if you hold {x}|did you already pick up {x}|can you see anything|can you see me now|do you have {x} in your hand|is {x} still in the room|are you still here|is that {x} in your hands|why is {x} there|where did you see {x}|where did {p} go|do you know {p}|will {p} give me {x}|what can you see from your position|have you given {x} to {p}|have you already passed {x} to {p}|have you taken {x}|do you want {x}|would you like {x}|how far is {x} from you|which hand has {x}|where exactly did {x} go|where is {x} now|where in the room is {x}|where do you think {x} is|who got {x}|what happened to {x}|do you like {x}|what's your favorite color|who's holding {x}|where can I find {x}|have you ever held {x}|have you given {p} anything|what are you carrying|what's that you have|what's going on|which one is {x}|can you find me|do you see me here"
NEGATIVE = "don't touch {x}|do not touch {x}|please leave {x} alone|leave {x} where it is|keep away from {p}|no touching {x}|avoid {x}|keep off {x}|stay away from me|hands off {x}|leave {p} alone|don't get any closer|never come here|no grabbing {x}|don't go near {p}|do not move closer|don't give anything to {p}|do not come over here|do not pick up anything|don't touch anything|leave it alone|don't touch|don't do that|do not take anything|don't go|no more touching {x}|please refrain from picking up {x}|stay away from {x}|I don't want you touching {x}"
CANCEL = "stop|wait|hold on|cancel|cancel it|never mind|never mind that|nevermind|nevermind that|cancel all of that|stop what you are doing|cancel the order|stop doing that|that's enough|stop trying|stop there|forget about that|stop all movement|cancel your current task|withdraw that request|forget it|cancel that|stop now|stop moving|halt|freeze|abort|abort that|stay still|wait there|wait a minute|hold still|cancel the task|stop what you're doing|drop the task|forget the request|stop everything|forget that|scratch that|I changed my mind|stay where you are|stop walking|pause|cancel the previous order|cancel my request|stop that|stop right there|cancel everything|let's stop|disregard that|call it off|stop your task|leave it|just stop|stop please|stand still|wait a second"
OTHER = """hello|hi|good morning|good evening|nice to see you|greetings|thanks|thank you|hey|cool|I like {x}|look at {x}|tell me a story about {x}|say hello to {p}|wave to {p}|wave at me|look at me|turn to {p}|look at your hands|talk to {p}|{p} has {x}|{x} is on the floor|{p} is my friend|{p} came over here|I am here|my name is John|that was good|remember that|remember my name|talk about {x}|you can keep {x}|{x} looks nice|eat {x}|touch {x}|point at {x}|show me {x}|drop {x}|put down {x}|put {x} away|put {x} in your pocket|throw {x}|kick {x}|roll {x}|draw on the board with {x}|draw a circle|take the pen and draw a house|go to the board|go to the red sphere|walk to the blue triangle|stand up|sit down|turn around|turn left|turn right|look down|walk three metres|lie down|walk forward|step back|make a fist|move your hand|wipe the board|erase the ink|grab your hand|take a seat|take one step|hold your hand up|take care|come up with a plan|come up with a story|go to sleep|give me an idea|give me a second|give me a smile|take a break|can you wave to {p}|think about {x}|I meant that as a joke|pick a color|wow|no|yes|perfect|you are doing fine|tell {p} a joke|I just came here|the light is beautiful today|I would like to talk about your friend|don't stop talking|you both look busy|I was going to give {x} to {p}|I picked {x} up|the player often comes here|I heard {p} say come here|read what I wrote|howdy|okay|thanks for giving {x} to {p}|nice work with {x}|{x}|{p}|tell {p} to come here|repeat after me|move your fingers|show me your hand|I need to go to {p}|I need to pick up {x}|take {x} out of your pocket|go to {x}|come look at {x}|go near {x}|wipe that off|see if you can find {x}|I am carrying {x}|{x} is mine|{x} isn't real|I was playing with {x}|{x} is here|that's {x}|he has {x}|{p} dropped {x}|you gave me {x}|let's talk about {x}|I see {x}|I have {x}|I need {x}|I want {x}|I think {x} looks good|I want to grab {x}|I love {x}|you like {x}|you have {x}|bring {x} to me|give it to me|bring me {x}|hand me {x}|give me {x}|give {x} to me|take it to me|show {x} to {p}|let {p} see {x}|say hi|hey buddy|good work|see you|hold my hand|take my hand|it's a wonderful morning|congratulations|look over here|walk by the wall|move to the door|return to the board|pick a number|name a color|drop it|run away|come on|come on now|take it easy|move over|look over at {p}|go over to the whiteboard|come here and draw a circle|give it back|go get it|bring the ball back|can you paint the wall|take {x} and paint the wall|pick up {x} and draw a circle|grab {x} and write something|tell me where it is|breakfast is ready|welcome back|pick up the phone|I hear you|{p} will give you {x}|we could talk about {x}|we can talk|hello there|you are doing great|thank you for your help|go touch {x}|put {x} down|stop talking|close your hand|pick up your hand|turn your head|go look at {x}|take a look at {x}|{p} is holding {x}|take your time|wait for me to give {x} to {p}|thanks for helping me|thanks for that|hey there my friend|thank you very much|thanks a lot for that|good afternoon|thanks for your time|have a great day|so nice to see you|nice to meet you|you're so helpful|cheers|what a day|I feel so much better now|what a beautiful place|I really like your friend|you look great|I saw {p} holding {x}|we like to play with {x}|you have lovely hands|I see you holding {x}|I think you have {x}|I said hello to {p}|I think you should relax|you can put down {x}|I saw you pick up {x}|I was looking at {x}|I'd like to hear about {x}|{p} is here with {x}|my friend asked me to get {x}|you're looking at {x}|there's {x} on the floor|I thought about getting {x}|please draw a picture of {x}|I didn't ask you anything|I can get it myself|I found {x}|do a dance|I heard about you|I am glad you're here|help me think of a name|look where I am|sit next to {p}|wave your hand|turn towards me|say something|hold on to your idea|this is a test|I really appreciate it|I think we're ready|everything is fine|great job|nice to see you here|I have a question|hey there|how nice"""


def examples():
    rng = random.Random(271828)
    def choose(s):
        return rng.choice(s.split("|"))
    rows = []
    def emit(kind, phrase, visit=None, item=None, recipient=None, correction=False):
        msg = choose("| | |{n}, |{n} |hey {n} |{n}, please |please |hey |OK {n}, |{n}! ").format(n=n) + phrase
        if kind == "task":
            msg += choose("|| please|| now| for me|| thanks| right now| when you can| please?|.")
        rows.append((msg.strip(), bool(correction or rng.randrange(3) == 0),
                     (kind, visit, item, recipient, correction)))
    for i in range(47000):
        n, p = ("Leo", "Nia") if i%2 else ("Nia", "Leo")
        item = rng.choice(ITEMS)
        noun = choose(ALIASES[item])
        x = choose("the |the |the |a |that |this ||my |that little |an |the red ") + noun
        if rng.randrange(6)==0:
            x += choose(" near you| next to you| on the ground| that's nearby| you see there| that's on the floor| over there| from the ground| in front of you| you can see| at your feet| on your left")
        pronoun = "her" if p=="Nia" else "him"
        person = rng.choice((p,p,p,pronoun))
        joint = choose(" and |, | then | and then | after that |, then | next | followed by | before you ")
        first = choose("|| first| first of all| before anything else")
        h = choose(HUMAN)
        f = choose(FRIEND).format(p=p)
        pick = choose(PICK).format(x=x)
        give = choose(GIVE).format(x=x,p=person)
        pass_it = choose(GIVE).format(x=choose("it|it|it|that|this|what you're holding|the thing in your hand|whatever you are holding|what you picked up|the item|the thing|whatever you have|what you are carrying"), p=person)
        v = rng.choice((None,None,"You",PEER))
        lead = "" if not v else (h if v=="You" else f) + first + joint
        intent = rng.randrange(100)
        if intent < 42:
            kind = rng.randrange(10)
            if kind < 3:
                v = rng.choice(("You",PEER))
                q, obj, target = (h if v=="You" else f), None, None
            elif kind < 6:
                q, obj, target = lead + pick, item, None
            elif kind < 8:
                q, obj, target = lead + pick + joint + pass_it, item, PEER
                if rng.randrange(4)==0:
                    q = lead + pick + " for " + person
            elif kind == 8:
                q, obj, target = lead + give, item, PEER
            else:
                q, obj, target = lead + pass_it, None, PEER
            if v and obj and kind in (3,4,5,6) and rng.randrange(5)==0:
                q = (h if v=="You" else f)+choose(" before you start | before | prior to |, followed by ")+choose("getting |taking |going for |picking up |grabbing |lifting |fetching |collecting ")+x
                if target:
                    q += joint + pass_it
            if not v and obj and not target and rng.randrange(7)==0:
                q = choose("would you mind |do you mind |could you try |please try ")+choose("taking |getting |picking up |collecting |grabbing |lifting ")+x
            emit("task", choose("|||please |would you |could you |can you |I need you to |I want you to |will you |just |when you can |I would like you to |come on and |go ahead and |please can you |if you can |could you please |can you please |please go ahead and |can you do me a favor and |would you be able to |") + q, v, obj, target)
        elif intent < 56:
            q = choose(NEGATIVE).format(x=x,p=p)
            if rng.randrange(3):
                q = choose("don't |do not |never |please don't |please do not |I said not to |I don't want you to |dont |can you not ") + rng.choice((h,f,pick,give,pick+joint+pass_it,h+joint+pick))
            emit("negative", q)
        elif intent < 69:
            q = choose(QUESTION).format(x=x, p=p)
            if rng.randrange(3)==0:
                q = choose("did you |why did you |how did you |did I ask you to |are you going to |have you tried to |what if you |do you want to |why would you |what made you |did you already |where would you |do you know how to ") + rng.choice((h,f,pick,give,pass_it))
            emit("question", q+choose("||?|?"))
        elif intent < 76:
            q = choose(CANCEL)
            if rng.randrange(4)==0:
                q = choose("stop trying to |cancel my request to |forget I asked you to |abort the plan to |stop attempting to |stop and don't |never mind, don't ") + rng.choice((h,f,pick,give))
            emit("cancel", q)
        elif intent < 89:
            q = choose(OTHER).format(x=x,p=p)
            if rng.randrange(6)==0:
                q = rng.choice((pick, give)) + choose(" and draw a star| and write my name| then paint the wall| and erase the board| then draw a picture| and store it in your pocket| and kick it")
            elif rng.randrange(5)==0:
                q = choose("say |repeat |tell {p} to |tell me how to |I heard you say |I said |you can say |my friend said |I wanted to |I'm going to |ask {p} to |I like to |imagine you |I think I heard |say the words |pretend to ").format(p=p) + rng.choice((h,f,pick,give))
            emit("other", q)
        else:
            opening = choose("no, |actually |I mean |no I meant |sorry I meant |no, I said |I said |no, actually |I meant to say |what I meant was  |correction, |I meant |no, I mean |wait, |oops |sorry, |no no |change that to |rather |instead |")
            correction = rng.randrange(8)
            if correction < 3:
                new = rng.choice(("You",PEER))
                who = choose("me|me here|my side|the player|the human|here") if new=="You" else choose("{p}|{p}|your partner|your friend").format(p=p)
                q = rng.choice((who+" first",who+" before that",who+" first please", (h if new=="You" else f)+" before anything", (h if new=="You" else f)+" before continuing",
                                (h if new=="You" else f)+" first", who+" before anything else"))
                emit("task", opening+q, new, COPY, COPY, True)
            elif correction < 7:
                old = rng.choice([z for z in ITEMS if z != item])
                q = rng.choice((x+" instead",x+" not the "+old,x+" instead of the "+old,x+" rather than the "+old,"not the "+old+" but "+x,
                                "use "+x+" instead",pick+" instead","switch to "+x,
                                x if opening else "I meant "+x,"make that "+x))
                emit("task", opening+q, COPY, item, COPY, True)
            else:
                emit("task", opening+pass_it+" instead", COPY, COPY, PEER, True)
    return rows


def fit(rows, vocab, output):
    import torch
    import numpy as np
    from torch import nn
    import torch.nn.functional as F
    torch.set_num_threads(1)
    torch.manual_seed(1907)
    keys, offsets, target = [], [], []
    for s, previous, y in rows:
        offsets.append(len(keys))
        keys.extend(vocab[f] for f in features(s, previous) if f in vocab)
        target.append([choices.index(val) if y[0]=="task" or key in ("kind", "correction") else -100
                       for (key, choices), val in zip(HEADS.items(), y)])
    embedding = nn.EmbeddingBag(len(vocab), 48, mode="sum", sparse=True)
    nn.init.normal_(embedding.weight, std=.04)
    hidden_bias = nn.Parameter(torch.zeros(48))
    out = nn.Linear(48, sum(map(len, HEADS.values())))
    opt = torch.optim.AdamW([hidden_bias, *out.parameters()], lr=.013)
    table = torch.optim.SparseAdam(embedding.parameters(), lr=.014)
    y = torch.tensor(target)
    keys, offsets = torch.tensor(keys), torch.tensor(offsets+[len(keys)])
    blocks = [(keys[offsets[i]:offsets[min(i+256,len(rows))]],
               offsets[i:i+min(256,len(rows)-i)]-offsets[i], y[i:i+256])
              for i in range(0,len(rows),256)]
    for epoch in range(6):
        hits = 0
        for i in torch.randperm(len(blocks)):
            words, ix, labels = blocks[i]
            hidden = F.dropout(F.relu(embedding(words, ix)+hidden_bias), .18, training=True)
            logits = out(hidden).split(list(map(len,HEADS.values())),dim=1)
            loss = sum(w*F.cross_entropy(head,values) for w,head,values in zip((2.5,1,1,1,1),logits,labels.T))
            opt.zero_grad()
            table.zero_grad()
            loss.backward()
            opt.step()
            table.step()
            hits += int(((torch.stack([head.argmax(1) for head in logits], 1)==labels) | (labels==-100)).all(1).sum())
        print(output.name, epoch + 1, hits, len(rows), flush=True)
    np.savez_compressed(output, features=np.array(list(vocab)),
                        embedding=embedding.weight.detach().numpy(),
                        hidden_bias=hidden_bias.detach().numpy(),
                        out=out.weight.detach().numpy().T, bias=out.bias.detach().numpy())


if __name__ == "__main__":
    t = time.perf_counter()
    samples = examples()
    counts = Counter(f for s,previous,_ in samples for f in features(s, previous))
    vocab = {s:i for i,s in enumerate(f for f,c in counts.items() if c>=4)}
    print("features",len(vocab), flush=True)
    fit(samples, vocab, ROOT/"semantic.npz")
    fit([row for row in samples if not row[2][-1]], vocab, ROOT/"training"/"semantic_base.npz")
    print("seconds",round(time.perf_counter()-t,2))
