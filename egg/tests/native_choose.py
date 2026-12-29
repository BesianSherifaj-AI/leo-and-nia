"""Synthetic turns. Import run_pair(room) only in an isolated, already supervised
test Egg with a host present and autonomous play off. No launcher or selection.
Only aggregate categories leave the sink. No answer is applied to a body.
"""
import base64
import json
from pathlib import Path
import time

import inference
import life
import providers


def context(name):
    peer = {"Leo": "Nia", "Nia": "Leo"}[name]
    labels = dict(draw="drawing or painting", talk="talk", task="own steps",
                  computer="computer (programs, games and machine workshop)",
                  dance="dance or practise body movements", music="music", rest="nothing")
    image = Path(__file__).with_name("choose-" + name + ".jpg").read_bytes()
    return dict(name=name, peer=peer, people=[peer, "You"], cast=[peer], crew=2,
                agency=2, source="self", channel="Room", explicitPause=True,
                available=list(labels), options=list(labels.values()), activityNames=labels,
                targetsByActivity=dict(draw=["board:a"], computer=["desk"], rest=["bench"]),
                attention=dict(targets=[dict(id="person:" + peer, label=peer)]),
                clock=time.strftime("%H:%M:%S"), vision=True, fastThinking=False,
                image="data:image/jpeg;base64," + base64.b64encode(image).decode(),
                _eyeCapturedAt=int(time.time()*1000))


def run_pair(room):
    router = room.providers
    server = inference._server
    if (not isinstance(server, providers.Borrowed) or server.room is not room
            or server.choice.provider != "vast" or router.turns or not room.runtime.provider_live()):
        raise RuntimeError("Need an idle isolated Egg with supervised Vast selected.")
    generation = router.generation
    results = []
    for number, name in enumerate(("Leo", "Nia"), 1):
        turn = router.turn_class()
        if turn.server is not server or generation != router.generation:
            raise RuntimeError("Selection changed.")
        replies = []
        class Sink:
            def send(self, packet):
                replies.append(json.loads(packet))
        start = time.monotonic()
        packet = json.dumps([number, "choose", context(name), generation])
        turn.run(router.think, Sink(), packet, life.think)
        if not replies:
            raise RuntimeError("Turn cancelled or selection lost.")
        _, _, result, error = replies[0]
        kind = error or result.get("mode") or next(
            (k for k in ("wish", "do", "together", "timed", "deepThink") if k in result), "other")
        results.append((name, kind, round(time.monotonic()-start, 3)))
    return results
