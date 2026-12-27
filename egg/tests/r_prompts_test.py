"""Capture 12 dispatcher prompts using synthetic facts and an offline model reply."""
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

EGG = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(EGG))
import life
from streaming import Partial


SMALL = 4096
FULL = 48000
SECRET = "fixture-only-secret-8f4a"
CHOICE = dict(do="nothing", minutes=0)
LEAVE = dict(do="leave")


def capture(kind, room=FULL, name="Leo", replies=(LEAVE,), first=None, **facts):
    prompts = []
    replies = iter(replies)

    def answer(messages, schema, **options):
        prompts.append((messages, schema))
        return next(replies)

    c = dict(name=name, agency=2, attention={}, source="self", channel="Room",
             cast=["Nia" if name == "Leo" else "Leo"], **facts)
    with patch.object(life, "inference", SimpleNamespace(room=lambda: room, decide=answer)):
        result = life.think(kind, c, first)
    return prompts, result


def linux(pc="leo", **detail):
    return {"pc": pc, "input": "linux", "user": pc, "state": "on", "freeDisk": 25000,
            "installed": True, "internet": False, **detail}


def text(messages):
    return "\n".join(m["content"] if isinstance(m["content"], str) else
                     "\n".join(part["text"] for part in m["content"] if part["type"] == "text")
                     for m in messages)


def cases():
    return (
        ("No available desk", dict(kind="choose", replies=(CHOICE,), available=["rest"], options=["nothing"],
                                  where="You are standing by the south door.")),
        ("One reachable desk", dict(kind="choose", name="Nia", replies=(CHOICE,),
                                   available=["computer", "rest"], options=["computer", "nothing"],
                                   targetsByActivity={"computer": ["leo computer"]})),
        ("Egg Python editor", dict(kind="code", app="code", computer={"seated": True},
                                  linux=linux(input="egg", text="Monitor input egg."),
                                  program="print(2 + 3)", monitor="5", task="Check the sum")),
        ("Egg table", dict(kind="code", name="Nia", app="table", computer={"seated": True},
                           linux=linux("nia", input="egg"), typed=["A1 12"], monitor="A1 12")),
        ("Linux owner with saved credential", dict(kind="code", linux=linux(hasPassword=True))),
        ("Linux owner with unchanged screen", dict(kind="code", name="Nia",
                                                 linux=linux("nia", unchanged=True, internet=True))),
        ("Guest on Nia's Linux", dict(kind="code", linux=linux("nia"))),
        ("Guest outside a private screen", dict(kind="code", name="Nia",
                                               linux=linux(privateScreen=True, text="The owner has a private screen."))),
        ("Command finished", dict(kind="code", linux=linux(text="Terminal exit code 0\nhello from the Egg\n"),
                                 feedback="Old work feedback", done=["Old Egg result"])),
        ("Linux absent", dict(kind="code", name="Nia",
                             linux=dict(pc="nia", input="linux", installed=False, text="Linux is not installed."))),
        ("Small model with long command result", dict(kind="code", room=SMALL,
            linux=linux(text="Terminal exit code 0\n" + "message from fixture\n" * 300 + "Last result line"),
            where="You sit at Leo's desk.", book=["I saved the file earlier."],
            story=["An earlier terminal result."], task="Read the command output")),
        ("Small model reading Linux help", dict(kind="code", room=SMALL, name="Nia",
                                               linux=linux("nia"), help="linux")),
    )


class PromptBoundary(unittest.TestCase):
    def test_owner_sees_private_typing_ability_without_the_password(self):
        calls, _ = capture("code", linux=linux(hasPassword=True, password=SECRET),
                           history=[f"A previous test contained {SECRET}."])
        prompt = text(calls[0][0])
        self.assertNotIn(SECRET, prompt)
        self.assertIn('"op":"credential"', prompt)
        calls, _ = capture("code", linux=linux("nia", hasPassword=True))
        self.assertNotIn('"op":"credential"', text(calls[0][0]))
        self.assertNotIn('"credential"', json.dumps(calls[0][1]))

    def test_private_screen_is_never_an_image_attachment(self):
        synthetic_image = "data:image/jpeg;base64,AA=="
        for name in ("Leo", "Nia"):
            calls, _ = capture("code", name=name, linux=linux(privateScreen=True), image=synthetic_image)
            self.assertNotIn(synthetic_image, json.dumps(calls[0][0]))

    def test_no_live_internet_claim_before_checking_desk(self):
        facts = cases()[1][1]
        prompt = text(capture(**facts)[0][0][0])
        self.assertIn("leo computer", prompt)
        self.assertNotIn("Either computer", prompt)
        self.assertNotIn("real internet", prompt)

    def test_private_screen_and_absent_linux_skip_unusable_tool_catalog(self):
        for _, fixture in (cases()[7], cases()[9]):
            with self.subTest(fixture=fixture):
                prompt = text(capture(**fixture)[0][0][0])
                self.assertNotIn("Desktop tools:", prompt)
                self.assertNotIn("sudo pacman", prompt)
        private = text(capture(**cases()[7][1])[0][0][0])
        self.assertEqual(private.count("owner has a private screen"), 1)
        self.assertNotIn("terminal/windows/window", private)

    def test_missing_linux_is_reported_once_without_host_setup_instructions(self):
        for reason in ("Linux is not installed.", "Linux is not installed. Run py -3.11 egg/linux/setup.py."):
            context = dict(pc="nia", input="linux", installed=False, text="Monitor input linux.\n" + reason)
            prompt = text(capture("code", name="Nia", linux=context)[0][0][0])
            self.assertNotIn("setup.py", prompt)
            self.assertNotIn("setup required", prompt)
            self.assertEqual(prompt.count("Linux is not installed."), 1)
            self.assertIn("Monitor input linux.", prompt)

    def test_cut_near_valid_pc_answer_never_runs_even_singular_uppercase(self):
        cut = Partial({"do": "PC", "step": {"op": "start"}}, "steps", 1)
        _, answer = capture("code", linux=linux(), replies=(cut,))
        self.assertEqual(answer.get("mode"), "attend")
        self.assertNotIn("steps", answer)

    def test_conflicting_egg_window_guidance_is_gone(self):
        for fixture in (cases()[2][1], cases()[3][1]):
            prompt = text(capture(**fixture)[0][0][0])
            self.assertEqual(prompt.count("Opening a window runs no code."), 0)
            self.assertEqual(prompt.count("Monitor input egg."), 0)
            self.assertEqual(prompt.count("Current window:"), 1)
            self.assertIn('"input":"linux"', prompt)

    def test_egg_editor_stays_within_budget_with_large_saved_source(self):
        for room, limit in ((SMALL, 7000), (FULL, 10500)):
            with self.subTest(room=room):
                calls, _ = capture("code", room=room, app="code", computer={"seated": True},
                                   linux=linux(input="egg"), program="print(1)\n" * 650,
                                   monitor="Current measurement " + "x" * 570, typed=["a" * 90] * 3,
                                   task="Check this program", story=["Earlier observation " * 250])
                prompt = text(calls[0][0])
                self.assertLess(len(prompt), limit)
                self.assertIn("Check this program", prompt)
                self.assertIn("Current measurement", prompt)
                self.assertIn("[partial view]", prompt)

    def test_small_workshop_prompt_keeps_measured_draft_and_manual_route(self):
        for kind in ("assembly", "solid", None):
            with self.subTest(kind=kind):
                facts = dict(app="workshop", linux=linux(input="egg"),
                             workshop=dict(rev=1, kind=kind, summary="Latest stand reading: 2 A"))
                prompt = text(capture("code", room=SMALL, **facts)[0][0][0])
                self.assertLess(len(prompt), 7000)
                self.assertIn("Latest stand reading: 2 A", prompt)
                self.assertIn('help workshop machine', prompt)
                for topic, example in (("workshop machine", "mount FRAME_ID"), ("workshop solid", "turn ID R,Y"),
                                       ("workshop parts", "List a kind to see its sockets")):
                    manual = text(capture("code", room=SMALL, help=topic, **facts)[0][0][0])
                    self.assertLess(len(manual), 7000)
                    self.assertIn(example, manual)

    def test_captured_prompts_meet_limits(self):
        for label, fixture in cases():
            with self.subTest(situation=label):
                calls, _ = capture(**fixture)
                self.assertEqual(len(calls), 1)
                self.assertLess(len(text(calls[0][0])), 7000 if fixture.get("room") == SMALL else 10500)


def write_prompts():
    lines = ["12 actual dispatcher prompts from synthetic contexts. The model response was stubbed."]
    for i, (label, fixture) in enumerate(cases(), 1):
        (messages, _), = capture(**fixture)[0]
        lines.append(f"\n=== {i:02d}. {fixture.get('name', 'Leo')} — {label} ({len(text(messages)):,} characters) ===")
        for message in messages:
            lines.extend((f"--- {message['role']} ---", message["content"]))
    path = EGG.parent / "work" / "prompts.txt"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    if sys.argv[1:] == ["--write-prompts"]:
        write_prompts()
    else:
        unittest.main()
