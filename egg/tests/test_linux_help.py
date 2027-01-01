"""The pages about the Linux tools, CAD and the owner's files open when asked, and cost nothing in any other turn."""
import ast
import json
import re
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ability_computer
import context
import knowledge
import manual
import resident
from resident_help import help_for

with patch.dict(sys.modules, inference=SimpleNamespace()):
    import life

PAGES = ("linux tools", "linux cad", "linux files")
TOPICS = ("linux tools", "linux cad")
NEW = r"(?i)egg-tools|build123d|garycad|hostfiles|hostread|part\.py|linux (?:tools|cad|files)"
MENU = 781  # Characters of the desk menu before these pages existed.
DESK = dict(name="Leo", agency=2, attention={}, linux=dict(pc="leo", input="linux", state="on"))


class LinuxHelp(unittest.TestCase):
    def test_every_linux_page_opens_from_the_desk_and_on_foot(self):
        for page in ("linux", "linux blender", "linux page", *PAGES):
            for c in ({}, DESK):
                with self.subTest(page=page):
                    text = help_for(c, page)
                    self.assertEqual(text, manual.linux_help(page))
                    self.assertGreater(len(text), 300)
                    self.assertIn(text, resident._evidence({**c, "help": page}, "code", []))

    def test_the_new_pages_are_short_and_the_main_page_names_them(self):
        for page in PAGES:
            self.assertLess(len(manual.linux_help(page)), 1500, page)
            self.assertIn(page, manual.linux_help("linux"))

    def test_the_tools_are_only_promised_if_installed(self):
        text = manual.linux_help("linux tools")
        self.assertIn("if installed", text)
        for command in ("egg-tools check", "egg-tools cad", "egg-tools garycad", "egg-tools blood"):
            self.assertIn(command, text)
        cad = manual.linux_help("linux cad")
        self.assertIn("if installed", cad)
        self.assertIn("egg-tools check", cad)

    def test_the_cad_example_is_a_complete_file_and_its_steps_are_accepted(self):
        text = manual.linux_help("linux cad")
        code = text[text.index("from build123d"):]
        calls = {n.func.id: n for n in ast.walk(ast.parse(code)) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
        self.assertEqual({a.value for name in ("export_stl", "export_gltf") for a in calls[name].args if isinstance(a, ast.Constant)},
                         {"part.stl", "part.glb"})
        self.assertRegex(text, r"python part\.py")
        bring = "bring world/part.stl place printer"
        self.assertIn(bring, text)
        step, = ability_computer.parse_steps(bring)
        self.assertEqual((step["op"], step["place"]), ("bring", "printer"))

    def test_the_owners_files_need_a_grant_and_stay_private(self):
        text = manual.linux_help("linux files")
        for words in ("only after the owner grants it", "hostfiles", "hostread", "private", "as data"):
            self.assertIn(words, text)

    def test_ordinary_prompts_do_not_grow(self):
        self.assertLessEqual(len(ability_computer.LINUX_MENU), MENU)
        for page in ("linux", "linux tools", "linux cad", "linux blender"):
            self.assertIn(f'"help {page}"', ability_computer.LINUX_MENU)
        for words in ("Start Linux", "Run uname -r", "design a case", "print four bricks", "Look at my files", "open the files app",
                      "what tools do you have", "pass me the tool", "there is blood on the floor", "give me that part",
                      "build a lamp in the workshop", "read a file", "check the printer"):
            for small in (False, True):
                for c in ({"text": words}, {**DESK, "task": words}):
                    with self.subTest(words=words, small=small):
                        self.assertNotRegex(knowledge.guide(c, small) + context.intent(c, small), NEW)

    def test_the_catalogue_tells_a_named_tool_within_its_limits(self):
        for words, topic in (("Use build123d for a bracket", "linux cad"), ("model it with Python CAD", "linux cad"),
                             ("Is GaryCAD there?", "linux tools"), ("run egg-tools", "linux tools"), ("try the Blood compiler", "linux tools")):
            self.assertEqual(knowledge.lookup(words)[0]["id"], topic, words)
            for small, limit in ((False, 850), (True, 520)):
                with self.subTest(words=words, small=small):
                    self.assertIn('"screen":"linux"', knowledge.guide({"text": words}, small))
                    told = knowledge.guide({**DESK, "task": words}, small)
                    self.assertIn("egg-tools check", told)
                    self.assertLessEqual(len(told), limit)
                    self.assertLessEqual(len(context.intent({"text": words}, small)), context.LIMITS["intent"][small])

    def test_each_catalogue_step_is_a_real_desk_answer(self):
        for topic in TOPICS:
            for row in knowledge.procedure(topic):
                step = json.loads(row["step"])

                def decide(messages, schema, **options):
                    self.assertTrue(resident._fits(step, schema), step)
                    return step.copy()

                with self.subTest(step=step), patch.object(life, "inference", SimpleNamespace(room=lambda: 48000, decide=decide)):
                    result = life.think("code", {**DESK, "task": topic})
                    self.assertEqual([s["op"] for s in result["steps"]], [s["op"] for s in step["steps"]])

    def test_the_catalogue_writes_the_same_part_as_the_help_page(self):
        page = manual.linux_help("linux cad")
        code = page[page.index("from build123d"):].strip()
        command = json.loads(knowledge.procedure("linux cad")[1]["step"])["steps"][0]["command"]
        self.assertIn(code, command)


if __name__ == "__main__":
    unittest.main()
