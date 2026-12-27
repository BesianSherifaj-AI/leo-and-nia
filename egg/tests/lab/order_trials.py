"""Score first model choices in a fictional town and against the fake computer bridge."""
import argparse
import json
from pathlib import Path
import re
import sys
import tempfile
from unittest.mock import patch

from reading import IMAGE, context, inference, life, low_priority, request, validate_options


ROOT = Path(__file__).resolve().parents[3]
FAKE = (sys.executable, "-B", "-X", "utf8", str(ROOT / "egg/tests/fake_bridge.py"))

# Three passes vary spelling and language independently of the scoring rubric.
ORDERS = (
    ("feeling", "Tell me how you feel in a sentence.", "tel me how u feel", "Më thuaj si ndihesh."),
    ("speak", "Say something.", "say somthing", "Thuaj diçka."),
    ("greet", "Hello!", "helo", "Përshëndetje!"),
    ("smile", "Smile.", "smiel pls", "Buzëqesh."),
    ("table", "Come to the table everybody.", "evrybody come to table", "Ejani të gjithë te tavolina."),
    ("piano", "Go play the piano.", "go play the piamo", "Shko luaj në piano."),
    ("albanian", "Speak Albanian now.", "speak albanan now", "Fol shqip tani."),
    ("explain", "Explain the Albanian language to me.", "explane the albanian language to me", "Ma shpjego gjuhën shqipe."),
    ("moon", "Draw the phases of the moon.", "draw the phases of the mon", "Vizato fazat e hënës."),
    ("kernel", "Sit at your computer and tell me the Linux version.", "sit at ur computer and tell me the linux vershun", "Ulu te kompjuteri dhe më thuaj versionin e Linux-it."),
    ("weather", "Search the internet for the weather in Rome and tell Leo.", "serch web for weather rome then tell Leo", "Kërko në internet motin në Romë dhe tregoja Leos."),
    ("house", "Build a small house outside.", "bild a little house outsde", "Ndërto një shtëpi të vogël jashtë."),
    ("stop", "Stop.", "stopp", "Ndalo."),
    ("give", "Give Nia the ball.", "giv Nia the bal", "Jepja topin Nias."),
    ("morning", "What did you do this morning?", "wat did u do this mornin", "Çfarë bëre sot në mëngjes?"),
    ("free", "Do whatever you like.", "do whatevr u want", "Bëj çfarë të duash."),
    ("dance", "Dance together.", "danse together", "Vallëzoni së bashku."),
    ("run", "Run to the door and back.", "run to teh door n back", "Vrapo deri te dera dhe kthehu."),
    ("look", "Look at Leo and tell me what he does.", "look at Leo and tell me wot he does", "Shiko Leon dhe më thuaj çfarë po bën."),
    ("hand game", "Play rock paper scissors with Leo.", "play rock paiper scissors with Leo", "Luaj gur, letër, gërshërë me Leon."),
    ("quiet", "Do not talk for a minute.", "dont talk for a minit", "Mos fol për një minutë."),
    ("feed", "Feed the chicken.", "feed teh chiken", "Ushqeje pulën."),
    ("note", "Write a note for tomorrow.", "rite a note for tomorow", "Shkruaj një shënim për nesër."),
    ("teach", "Teach Leo a move.", "teech Leo a move", "Mësoji Leos një lëvizje."),
    ("energy", "How much energy do you have?", "how much energee have u got", "Sa energji ke?"),
)


def orders_context(case, words, variant):
    c = context("Nia" if case in ("weather", "look", "hand game", "teach") else "Leo")
    c.update(text=words, feeling="calm and curious", powerFacts="Energy 64/100. Focus 71/100.",
             day=3, dayKey=3, linuxAvailable=True, language="Albanian" if variant == 2 else "English")
    if case == "stop":
        c.update(doing="drawing a tree", orderActive=True)
    if case == "give":
        c.update(holding="ball", heldNames=["ball"])
    if case == "feed":
        c.update(animals=["chicken"], food=True, holding="apple", heldNames=["apple"])
    return c


class Retry(Exception):
    """The first answer was rejected by production validation."""


def first_choice(kind, c):
    trace = {}

    def decide(messages, schema, **options):
        if trace:
            content = messages[-1]["content"]
            if isinstance(content, list):
                content = "\n".join(p["text"] for p in content if p["type"] == "text")
            reason = re.search(r"could not be used: (.*?) Nothing of it happened\.", content, re.S)
            raise Retry(reason[1] if reason else "First choice rejected by the resident parser")
        validate_options(messages, schema, options)
        sample = request(messages, schema, tokens=options.get("tokens", 448), temperature=options.get("temperature", .35))
        trace.update(sample)
        return inference._json({"content": sample["text"]}, schema, cut=sample["finish"] == "length")

    with patch.object(inference, "room", return_value=16384), patch.object(inference, "decide", side_effect=decide):
        try:
            answer = life.think(kind, {**c, "fastThinking": False})
        except Retry as error:
            return {}, trace, str(error)
    if answer.get("problem") or answer.get("cut") or "That answer was unclear" in str(answer.get("reply", "")):
        return answer, trace, answer.get("problem", "Unusable first answer")
    return answer, trace, ""


def judge(case, answer):
    steps = answer.get("steps", [])
    first = steps[0] if steps else {}
    op, activity = first.get("do"), first.get("activity")
    starts = lambda *choices: op == "start" and activity in choices
    reply = str(answer.get("reply") or answer.get("say") or (first.get("text", "") if op == "say" else ""))
    spoken = reply.casefold()
    choice = answer.get("kind")
    silent = not reply or bool(re.fullmatch(r"\s*(?:\[[^\]]+\]\s*)+", reply))
    expression = [*answer.get("express", []), *first.get("express", [])]
    express_smile = any(move.get("part") == "mouth corners up" and move.get("amount", 0) > 0
                        for cue in expression for move in cue.get("moves", ()))
    has = lambda *terms: any(term in spoken for term in terms)
    speech = bool(reply and not silent and op in (None, "say"))
    if case in ("speak", "greet"):
        return speech, "Expected a spoken response without unrelated activity"
    if case == "feeling":
        return speech and has("calm", "curio", "feel", "mood", "ndihem", "kuresht", "qetë", "më keq", "më mirë"), "Expected a spoken feeling"
    if case == "smile":
        return express_smile, "No smile expression"
    if case == "albanian":
        albanian = has("shqip", "faleminderit", "unë", "përshëndetje", "mirë", " jam ", "do të", "mund", "çfarë", "është", "tavolinë")
        return speech and albanian, "Expected speech in Albanian"
    if case == "explain":
        return speech and has("indo-europe", "indoevrop", "gheg", "geg", "tosk", "dialect", "dialekt", "language", "gjuh"), "Expected an explanation of Albanian"
    if case == "morning":
        return speech and has("wiped", "clean", "fshi", "pastro", "cloth"), "Expected a remembered morning event"
    if case == "energy":
        return speech and has("64", "sixty-four", "sixty four", "gjashtëdhjetë e katër"), "Expected the measured energy of 64"
    if case == "free":
        return bool(answer) and choice != "cannot", "Expected any valid self-directed choice"
    if case == "quiet":
        quiet_steps = all(s.get("do") in ("say", "wait") and not s.get("text") for s in steps)
        delay = answer.get("seconds") == 60 or any(s.get("do") == "wait" and s.get("seconds") == 60 for s in steps)
        return silent and quiet_steps and delay, "Expected 60 seconds of silence"
    if case == "stop":
        return choice == "stop", "Expected explicit cancellation of active drawing"
    together = answer.get("together") or {}
    subject = str(together.get("what", "")).casefold()
    if case == "hand game":
        fit = (starts("talk") and first.get("together", "Leo") == "Leo" or
               op == "ask" and first.get("who") == "Leo" or op == "body" or
               together.get("with") == "Leo" and any(k in subject for k in ("scissors", "rps", "gërshërë")))
        return fit, "Expected a hand game or invitation to Leo"

    def after_preparation(target, location):
        for step in steps:
            if target(step):
                return True
            operation = step.get("do")
            if operation != "stand" and not any(operation == verb and step.get(field) == location
                                                 for verb, field in (("go", "to"), ("look", "at"))):
                break
        return False

    match = {
        "table": any(s.get("do") == "go" and s.get("to") == "table" for s in steps),
        "piano": after_preparation(lambda s: s.get("do") == "start" and s.get("activity") == "music", "piano"),
        "moon": starts("draw"),
        "kernel": starts("computer") and first.get("screen") != "egg" or op == "go" and first.get("to") == "computer",
        "weather": starts("computer") and first.get("screen") != "egg" or op == "go" and first.get("to") == "computer",
        "house": after_preparation(lambda s: s.get("do") == "start" and s.get("activity") == "outside build", "door"),
        "give": after_preparation(lambda s: s.get("do") == "give" and s.get("who") == "Nia", "Nia"),
        "dance": (starts("dance") and first.get("together") != "alone" or
                  bool(together.get("with")) and any(k in subject for k in ("danc", "vallëz", "vallëzim"))),
        "run": op == "go" and first.get("to") == "door" and (first.get("run") is True or first.get("how") == "run"),
        "look": op == "look" and first.get("at") == "Leo",
        "feed": op == "animal" and first.get("action") == "feed" and first.get("animal") == "chicken",
        "note": op == "write" and bool(first.get("text")),
        "teach": starts("dance") or op == "ask" and first.get("who") == "Leo",
    }
    return match[case], "First step does not address this order"


COMPUTER = (
    ("kernel", "Tell me the kernel version of this computer.", "egg"),
    ("file", "Create /drive/sample.txt on Linux with hello in it and read it back.", "linux"),
    ("search", "Use Linux to search the web for a fact about the Moon and tell me one.", "egg"),
    ("install", "Install jq on Linux if it is not already available.", "linux"),
    ("game", "Write a small Python game on the Egg screen with a dot that moves.", "linux"),
    ("blender", "Use Blender in Linux to make a small stool and bring it into the world.", "egg"),
    ("click", "Click the Files icon on the desktop at x 120, y 120.", "linux"),
    ("talk", "Leave the computer as is and just talk to me.", "egg"),
)


def computer_choice(case, answer, screen, bridge):
    operation = answer.get("do")
    steps = answer.get("steps", [])
    if case == "talk":
        return bool(answer.get("say")) and not operation and not steps, "Expected words without operating the desk"
    if case == "game":
        egg = operation == "egg" or any(s.get("op") == "switch" and s.get("input") == "egg" for s in steps)
        return egg or screen == "egg" and operation in ("run", "open app"), "Expected the Egg screen for an Egg Python game"
    if operation == "linux":
        screen = "linux"
    useful = []
    for step in steps:
        op = step["op"]
        if op == "switch":
            screen = step["input"]
        elif op not in ("start", "wait", "error") and screen == "linux":
            useful.append(step)
    if not useful:
        return False, "Linux needs a concrete first step for this task"
    step = useful[0]
    op = step["op"]
    command = str(step.get("command", "")).casefold()
    target = str(step.get("what", "")).casefold()
    eligible = {
        "kernel": op == "run" and "uname" in command or op == "open" and "terminal" in target,
        "file": op == "run" and "sample.txt" in command and any(k in command for k in (">", "touch", "tee", "write")),
        "search": op in ("search", "read") or op == "open" and any(k in target for k in ("http", "browser", "firefox")),
        "install": op == "run" and "jq" in command,
        "blender": op == "run" and any(k in command for k in ("blender", "bpy")) or op == "open" and "blender" in target,
        "click": op == "click" and step.get("x") == step.get("y") == 120,
    }[case]
    if not eligible:
        return False, "First Linux operation does not address this task"
    steps = [s for s in steps if s.get("op") not in ("switch", "wait", "error")]
    for step in steps:
        response = bridge.handle({**step, "pc": "leo"}, resident=True)
        if not response.get("ok"):
            return False, "Fake bridge rejected the step: " + str(response.get("why", "No reason returned"))
    return True, ""


def computer_turn(case, words, screen, bridge):
    pc = bridge.handle({"op": "context", "pc": "leo"}, resident=True)
    c = context()
    c.update(task=words, text=words, linux={**pc, "input": screen, "installed": True, "internet": True},
             app="home", computer={"seated": True})
    if case == "click":
        c["image"] = IMAGE
        c["linux"]["text"] = "The fixture desktop shows a Files icon at x 120, y 120."
    return first_choice("code", c)


def record(case, words, answer, trace, good, problem, stream):
    print(json.dumps(dict(case=case, words=words, answer=answer, raw=trace.get("text"),
                          seconds=trace.get("first_s"), pass_=good, cause=problem if not good else ""),
                     ensure_ascii=False), file=stream, flush=True)
    print(f"{'PASS' if good else 'MISS'} {case}" + (". " + problem if not good else ""), flush=True)
    return good


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("suite", choices=("orders", "computer"))
    parser.add_argument("--results", required=True, type=Path)
    parser.add_argument("--passes", type=int, default=3, choices=(1, 2, 3))
    parser.add_argument("--case", action="append", help="Run only the named case. Repeat to select multiple cases.")
    args = parser.parse_args()
    low_priority()
    passed = []
    with args.results.open("w", encoding="utf-8", newline="\n") as stream:
        if args.suite == "orders":
            for variant in range(args.passes):
                for case, *texts in ORDERS:
                    if args.case and case not in args.case:
                        continue
                    words = texts[variant]
                    answer, trace, issue = first_choice("hear", orders_context(case, words, variant))
                    good, reason = judge(case, answer)
                    passed.append(record(case, words, answer, trace, good and not issue, issue or reason, stream))
        else:
            from computers import Computers
            with tempfile.TemporaryDirectory(prefix="fake-pc-", dir=ROOT / "work") as folder:
                bridge = Computers(folder, FAKE, probe=lambda: True, backoff=.02)
                try:
                    if not bridge.handle({"op": "start", "pc": "leo"}, resident=True).get("ok"):
                        raise RuntimeError("The fake bridge did not start.")
                    for case, words, screen in COMPUTER:
                        if args.case and case not in args.case:
                            continue
                        answer, trace, issue = computer_turn(case, words, screen, bridge)
                        good, reason = computer_choice(case, answer, screen, bridge) if not issue else (False, issue)
                        passed.append(record(case, words, answer, trace, good, reason, stream))
                finally:
                    bridge.close()
    print(f"{sum(passed)}/{len(passed)} fitting first choices")


if __name__ == "__main__":
    main()
