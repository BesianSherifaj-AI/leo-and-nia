"""Local Egg action schema, model context and validation. No network routes."""
import copy
import json
import inference
import sketch

PRACTICE_OPS = "pose gaze turn tilt walk sidestep crouch jump wave raise salute hold rest".split()
PRACTICE_JOINTS = ["headYaw", "headPitch", "eyeYaw", "eyePitch", "torsoYaw", "torsoPitch"] + [
    side + joint for side in ("left", "right") for joint in
    "Shoulder ShoulderOut Elbow Wrist Hand Thumb Index Middle Ring Pinky Hip Knee Ankle".split()]
OPS = PRACTICE_OPS + "approach look search sit stand take drop place throw push give accept stow retrieve swap draw sketch erase wipe spray".split()
TARGETS = "apple orange block pen eraser spray ball cube board tray bench table door wall floor piano garden game lamp telescope hoop gallery rug Leo Nia You left right belt pocket".split()
GRASPABLE = "apple orange block pen eraser spray ball".split()
SIDES = ("right", "left")
POINTS = {"type":"array", "minItems":1, "maxItems":36, "items":{
    "type":"array", "items":{"type":"number", "minimum":0, "maximum":1}, "minItems":2, "maxItems":2}}
ACTION = {"type":"object", "properties":{
    "op":{"type":"string","enum":OPS},
    "target":{"type":"string","enum":TARGETS},
    "hand":{"type":"string","enum":list(SIDES)},
    "amount":{"type":"number"},
    "joint":{"type":"string","enum":PRACTICE_JOINTS},
    "subject":{"type":"string"},
    "points":POINTS,
    "color":{"type":"string"}},
    "required":["op"], "additionalProperties":False}
DECISION = {"type":"object","properties":{
    "actions":{"type":"array","items":ACTION,"maxItems":12},
    "reply":{"type":"string"}, "intent":{"type":"string"},
    "checkAgain":{"type":"boolean"}},
    "required":["actions","reply","intent","checkAgain"],"additionalProperties":False}

RULES = """You are {name} in the Egg with {peer} and a human host called You. Stations in the room: piano, garden, game table, lamp, telescope, basketball hoop, gallery and building rug. Speak in first person on channel {channel}. Return one JSON decision. Give intent as a brief public activity, never private reasoning. Never expose personal guidance. Prioritize the current request. Let others act when addressed. Otherwise explore or rest independently. Questions or stop requests need actions []. For motion, execute actions now with an empty reply. Use checkAgain to inspect measured outcomes before continuing. Never announce unverified success.
self and practice are body evidence. For sight use only visibleNow in this eye frame. A hidden item is unknown. lastSeen and navigation estimates are history, never proof. Use supportedBy and carriedBy only where measured. Do not assume scenery or default placements. You means the human.
Choose tools in order. Set target by exact name and numbers in amount. look faces a target. search scans for it when unseen. approach navigates toward it. After blockage reorient, search or sidestep before retrying. sit targets bench and requires seat contact. stand gets up. crouch adjusts height only.
Choose body, eyes and hands independently. pose sets joint to absolute degrees within jointLimits. gaze sets relative horizontal gaze. turn rotates body, tilt changes pitch in degrees. Positive right or up. walk metres forward, sidestep metres right, negative reverses. jump, crouch 0–0.8 m, wave, salute, raise hand to 0.6–1.95 m, hold seconds, rest. Choose left or right for gestures.
For take specify target (item) and hand (left or right). Approach the item first. Reaching pickup range does not confirm grip. For drop specify hand only. Check self.left and self.right, honor the requested side and preserve the other grip. Never discard or swap another item to improvise a free hand. After a hand change wait for feedback and a new decision. Drop releases only. Only confirmed settled support establishes a destination. For precise placement use place on a free bench, tray, table or floor. Swap exchanges hands. Place, stow, retrieve, give, accept, throw and board tools use the right hand. Stow and retrieve target belt or pocket. Orange is fruit and block a wooden toy. Give searches for and approaches the named person, then holds out the item. End that plan with give. Only self.offeringTo confirms an active offer. The other person decides whether to accept with an empty right hand. Accept names the giver.
Use the right tool, then approach board. wipe clears the whole board with eraser. erase does a partial stroke with nonempty points. draw or sketch requires pen. spray on reachable surfaces, or with points on board. Each path uses normalized [x,y] pairs from top left, x .05–.95 and y .30–.91. Separate disconnected strokes. Use sketch with a short subject for your own design."""

def grip_options(body, goal):
    # Each decision gets a snapshot. Never offer a right-hand action as a
    # substitute for an explicitly requested left-hand action or vice versa.
    options={"take":[k for k in SIDES if not body.get(k)],
             "drop":[k for k in SIDES if body.get(k)]}
    kind=goal.get("kind")
    if kind=="place" and goal.get("allowDrop"):
        kind="drop"
    if kind in options:
        if goal.get("side"):
            options[kind]=[k for k in options[kind] if k==goal["side"]]
        if kind=="drop" and goal.get("item"):
            options[kind]=[k for k in options[kind] if body.get(k)==goal["item"]]
        if kind=="drop" and not goal.get("item") and not goal.get("side") and len(options[kind])>1:
            options[kind]=[]
    return options


def action_schema(available,goal=None,grips=None):
    """Remove unavailable actions and make motor-specific arguments mandatory."""
    branches=[]
    def add(names, required=(), optional=(), targets=None):
        exposed=[k for k in names.split() if k in available]
        if not exposed:
            return
        props={"op":{"type":"string","enum":exposed}}
        for key in (*required,*optional):
            props[key]=ACTION["properties"][key]
        if targets:
            props["target"]={"type":"string","enum":targets}
        branches.append({"type":"object","properties":props,"required":["op",*required],"additionalProperties":False})
    add("pose", ("joint","amount"))
    add("turn tilt walk sidestep crouch hold", ("amount",))
    lift=goal if goal and goal.get("kind")=="raise" else {}
    arm=lift.get("side")
    add("raise", ("target","amount"), (), [arm] if arm in ("left","right") else ["left","right"])
    if "raise" in available:
        branches[-1]["properties"]["amount"]={"type":"number","minimum":1.90 if lift.get("overhead") else 0.6,"maximum":1.97}
    add("wave salute", (), ("target",), ["left","right"])
    add("gaze", ("amount",))
    add("gaze", ("target",))
    add("sit", (), ("target",), ["bench"])
    add("place", ("target",), (), ["bench","tray","table","floor"])
    if "build" in available:
        add("build", ("target","amount"), (), ["block","orange"])
        branches[-1]["properties"]["amount"]={"type":"integer","enum":[1,2,3,4,5,6]}
    locations=[t for t in TARGETS if t not in ("left","right","belt","pocket")]
    add("search look", ("target",), (), locations)
    add("approach", ("target",), (), locations+["center"])
    add("give accept", ("target",), (), ["Leo","Nia","You"])
    add("push", ("target",), (), GRASPABLE+["cube"])
    for op in ("take","drop"):
        if op not in available:
            continue
        sides=grips[op] if grips is not None else list(SIDES)
        if not sides:
            continue
        if op=="take":
            item=(goal or {}).get("item") if (goal or {}).get("kind")=="take" else None
            add("take", ("target","hand"), (), [item] if item in GRASPABLE else GRASPABLE)
        else:
            add("drop", ("hand",))
        branches[-1]["properties"]["hand"]={"type":"string","enum":sides}
    add("retrieve stow", ("target",), (), ["belt","pocket"])
    add("throw", (), ("amount",))
    add("jump stand rest swap")
    add("sketch", ("subject",), ("color","target"), ["board"])
    add("wipe", (), ("target",), ["board"])
    add("draw erase", ("points",), ("target","color"), ["board"])
    add("spray", ("target","points"), ("color",), ["board"])
    add("spray", ("target",), ("color",), [t for t in TARGETS if t not in ("board","left","right","belt","pocket","door","You","Leo","Nia")])
    return {"anyOf":branches}


def check_actions(result, available, goal=None, grips=None):
    """Enforce constraints even on runtimes that only honor part of JSON Schema."""
    import math
    def reject(message):
        # Keep the raw output in the Inspector, and keep the entire batch off the motor queue.
        return {**result, "issue":message}
    def numeric(v):
        return type(v) in (int,float) and math.isfinite(v)
    actions=result.get("actions")
    if not isinstance(actions,list) or len(actions)>12:
        return reject("Supply an array with at most 12 actions.")
    for index,a in enumerate(actions):
        if not isinstance(a,dict) or not isinstance(a.get("op"),str):
            return reject("Every action must include a valid op.")
        op=a["op"]
        if op=="erase" and a.get("points") in (None,[]) and (goal or {}).get("stage")=="clear":
            op=a["op"]="wipe"
        if op not in available:
            return reject("Unavailable operation "+op+". Follow current goal, equipment and feedback.")
        if op in ("take","drop"):
            if index!=len(actions)-1 or any(previous["op"] in
                    ("swap","give","accept","place","throw","stow","retrieve","take","drop")
                    for previous in actions[:index]):
                return reject("Use one grip change at a time. End with "+op+" and wait for measured hand feedback.")
            # Older outputs without a side are right-handed. Never reinterpret
            # an invalid field or silently choose the opposite hand.
            side=a.get("hand","right")
            if side not in SIDES or grips is not None and side not in grips[op]:
                return reject("Check the requested hand and measured grips before "+op+".")
            if op=="take" and a.get("target") not in GRASPABLE:
                return reject("Take needs a named graspable item.")
            if op=="take" and (goal or {}).get("kind")=="take" and a["target"]!=goal.get("item"):
                return reject("Take only the requested item.")
            if op=="drop" and "target" in a:
                return reject("Drop uses hand only. For a specific surface use place.")
        elif "hand" in a:
            return reject("Only take and drop use hand. Gestures use target.")
        if op=="place" and a.get("target") not in ("table","tray","bench","floor"):
            return reject("Choose the requested destination for place. Use table, tray, bench or floor.")
        if op in ("give","accept") and a.get("target") not in ("Leo","Nia","You"):
            return reject("Specify the other person by name.")
        if op in ("search","look","approach") and a.get("target") not in TARGETS and not (op=="approach" and a.get("target")=="center"):
            return reject("Search for the intended target by name, even without a recent location.")
        if op in ("pose","turn","tilt","walk","sidestep","raise","hold","crouch") or op=="gaze" and not a.get("target"):
            if not numeric(a.get("amount")):
                return reject("A numeric amount is required for "+op+".")
        if op=="raise":
            if a.get("target") not in ("left","right"):
                return reject("Raise needs an explicit anatomical target, left or right. Never infer a default arm.")
            if not 0.6<=a["amount"]<=1.97:
                return reject("Choose a raise height between 0.60 and 1.97 metres.")
        if op in ("walk","sidestep","turn") and a["amount"]==0:
            return reject("Choose a nonzero distance or angle.")
        if op=="pose" and a.get("joint") not in PRACTICE_JOINTS:
            return reject("Specify an exact joint from jointLimits.")
        if op=="build" and (a.get("target") not in ("block","orange") or
                           type(a.get("amount")) is not int or not 1<=a["amount"]<=6):
            return reject("Build requires a loose block or orange and an integer table cell from 1 to 6.")
        if op in ("draw","erase") or op=="spray" and a.get("target")=="board":
            a["target"]="board"
            points=a.get("points")
            if not (type(points) is list and 1<=len(points)<=36 and all(
                type(p) is list and len(p)==2 and all(numeric(v) and 0<=v<=1 for v in p) for p in points)):
                return reject("Supply normalized stroke points like [[0.2,0.4],[0.7,0.6]] or use wipe for a full clear.")
        if op=="wipe":
            a["target"]="board"
        if op=="sit":
            a["target"]="bench"
    return result


def decide(data):
    c=data["context"]
    if c.get("practiceRoom"):
        raise ValueError("This stage is for the two-resident Egg only.")
    n=c["name"]
    if n not in ("Leo","Nia") or c["channel"] not in ("Room",n):
        raise ValueError("Invalid resident or channel.")
    system=RULES.format(name=n,peer="Nia" if n=="Leo" else "Leo",channel=c["channel"])
    parts=[]
    if data.get("eye"):
        parts.append({"type":"image_url","image_url":{"url":data["eye"]}})
    request=c.get("request") or {}
    goal=request.get("goal") or {}
    stage=goal.get("stage")
    hand=c["self"].get("right")
    left=c["self"].get("left")
    grips=grip_options(c["self"],goal)
    missing=set()
    hint=["Grip snapshot. Right "+str(hand or "empty")+", left "+str(left or "empty")+".",
          "Allowed take hands "+str(grips["take"])+". Allowed drop hands "+str(grips["drop"])+"."]
    if not grips["take"]: missing.add("take")
    if not grips["drop"]: missing.add("drop")
    if not data.get("eye") or c.get("visibleNow") is None:
        hint.append("No confirmed visual labels. Be explicit about uncertainty.")
    if hand:
        missing.update(("accept","retrieve"))
        hint.append("Right hand holds "+hand+". Keep it when using a free left hand.")
    else:
        missing.update(("throw","give","place","stow"))
    if not c.get("offers"):
        missing.add("accept")
    elif not hand and goal.get("kind") not in ("take","drop"):
        if goal.get("kind")=="accept": missing.add("take")
        hint.append("Choose accept with giver as target for a pending offer.")
    if goal.get("kind") in ("take","drop"):
        op=goal["kind"]
        allowed={"stand","approach","look","search","walk","sidestep","turn","tilt","gaze","hold","rest",op}
        missing.update(k for k in OPS if k not in allowed)
        if not grips[op]:
            hint.append("Requested grip unavailable or ambiguous. Stop with actions [] and preserve all items.")
    if c["self"].get("offeringTo"): missing.add("give")
    if goal.get("kind") in ("offer","place"):
        item=goal.get("item")
        if item and hand==item:
            missing.update(("throw","stow","swap"))
            if not goal.get("allowDrop"): missing.add("drop")
        elif item and left==item:
            hint.append("The requested item is in your left hand. For give or place, swap first and check again. A specifically requested left drop needs no swap.")
        elif item and c["self"].get("pocket")==item:
            hint.append("The requested item is in your pocket. Free your right hand if necessary, then retrieve from pocket.")
        elif item and c["self"].get("belt")==item:
            hint.append("Retrieve the requested item from your belt after freeing your right hand.")
        if goal["kind"]=="offer":
            missing.update(("place","drop","throw"))
            hint.append("Use give with the named recipient as target. This includes a bounded search and approach, even if the recipient is out of view. Avoid repeated look. An offer is not a transfer.")
        else:
            missing.add("give")
            hint.append("Use place with target "+str(goal.get("target"))+". No stowing the requested item. For floor placement choose clear ground away from the tray. Wait for measured support.")
    if goal.get("kind")=="locate":
        hint.append("Search for "+str(goal.get("target"))+" by name. This scans at person height without needing a location. A remembered location is not proof of sight.")
    if goal.get("kind")=="raise":
        hint.append("Use raise with target "+str(goal.get("side") or "left or right")+" on your own body. Respect the requested side and free-hand constraint. Keep existing grips. For overhead use 1.94 metres. The hand comes back down after the gesture.")
    if goal.get("kind")=="center":
        hint.append("Use approach with target center. The middle is x=0, z=0 within 0.40 m on the floor. Do not switch to objects. Report a blockage if occupied.")
        missing.update(k for k in OPS if k not in ("stand","approach","turn","walk","sidestep"))
    if not c["self"].get("pocket") and not c["self"].get("belt"): missing.add("retrieve")
    for op,required in (("draw","pen"),("sketch","pen"),("erase","eraser"),("wipe","eraser"),("spray","spray")):
        if hand!=required: missing.add(op)
    if stage=="clear":
        missing.update(("draw","sketch","erase","spray"))
        hint.append("FIRST clear the whole board. Acquire eraser and approach board. Use wipe and await verified clearance before drawing.")
    elif stage=="draw":
        missing.update(("erase","wipe"))
        hint.append("Drawing stage. Preserve existing progress. Get pen in right hand, approach board, then sketch or draw.")
    elif stage=="erase":
        missing.add("wipe")
        hint.append("Partial erase. Supply a precise normalized stroke. Preserve the rest of the board.")
    elif goal.get("kind")=="sit":
        missing.update(("place","crouch","throw","drop"))
        hint.append("Use sit with target bench to seat your body. Keep your grip.")
    if request.get("turn"):
        hint.append("Use request.outcomes and feedback. Never repeat a completed step. After failure change conditions or correct parameters.")
    available=[k for k in OPS if k not in missing]
    if c.get("creative") is True and goal.get("kind") not in ("center","take","drop"):
        available.append("build")
        hint.append("Optional simulated build transfers one existing loose block or orange to a free table cell. Use target block or orange, amount 1–3 back or 4–6 front. Stay within 2 m of table. No duplication, held materials or occupied cells.")
    schema=copy.deepcopy(DECISION)
    schema["properties"]["actions"]["items"]=action_schema(available,goal=goal,grips=grips)
    hint.append("Available now: "+", ".join(available)+". When preparation is needed set checkAgain true.")
    parts.append({"type":"text","text":json.dumps(c,ensure_ascii=False,separators=(",",":"))+"\n"+"\n".join(hint)})
    proposal=inference.decide([{"role":"system","content":system},
        {"role":"user","content":parts}],schema)
    result=check_actions(copy.deepcopy(proposal),available,goal,grips)
    # Populated by the adapter only. Preserve proposals before any correction,
    # including rejections, separately from the actions offered to the motor.
    result["_adapter"]={
        "gripSchema":[branch for branch in schema["properties"]["actions"]["items"]["anyOf"]
                      if "hand" in branch["properties"]],
        "proposedActions":proposal.get("actions"),
        "legacyDefault":"right",
    }
    if "issue" not in result:
        for a in result["actions"]:
            if a["op"]=="sketch":
                subject=a.get("subject") or result.get("intent")
                if not subject: raise ValueError("The model omitted its sketch subject.")
                a["parts"]=sketch.design(subject)
    return result
