"""The engine is restarted when it is stuck or gone, never because one step was slow."""
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runtime


class Page:
    """Answers like the hidden page: each entry is a step number, a word or an error."""

    def __init__(self, me, answers):
        self.me, self.answers, self.asked, self.freed = me, list(answers), [], 0

    def wait_for_function(self, script, arg, polling, timeout):
        self.asked.append((arg, timeout))
        value = self.answers.pop(0)
        if not self.answers:
            self.me.closed.stop = True
        if isinstance(value, Exception):
            raise value
        page = self

        class Handle:
            def json_value(self):
                return value

            def dispose(self):
                page.freed += 1
        return Handle()


class Closed:
    stop = False

    def wait(self, _=None):
        return self.stop


def bare():
    me = runtime.Runtime.__new__(runtime.Runtime)
    me.closed, me.restarts, me.trouble = Closed(), 2, ""
    return me


class Watch(unittest.TestCase):
    def test_a_slow_step_is_waited_for(self):
        me = bare()
        page = Page(me, [1, 2, 900])
        me.watch(page)
        self.assertEqual([a for a, _ in page.asked], [None, 1, 2])
        self.assertTrue(all(limit >= 60_000 for _, limit in page.asked), "a full graphics card needs its time")
        self.assertEqual(page.freed, 3, "every answer is let go, also after days")

    def test_a_lost_line_and_a_hang_end_the_watch(self):
        me = bare()
        with self.assertRaisesRegex(RuntimeError, "lost its line"):
            me.watch(Page(me, [5, "lost", 6]))
        me = bare()
        with self.assertRaises(TimeoutError):
            me.watch(Page(me, [5, TimeoutError("stuck"), 6]))

    def test_closing_is_no_fault(self):
        me = bare()
        me.watch(Page(me, [5, "closing", "closing"]))

    def test_it_never_gives_up(self):
        text = Path(runtime.__file__).read_text(encoding="utf8")
        self.assertNotIn("Giving up", text)
        self.assertNotIn("restarts >=", text)


if __name__ == "__main__":
    unittest.main()
