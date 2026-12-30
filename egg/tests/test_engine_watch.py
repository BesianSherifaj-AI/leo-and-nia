"""The engine is restarted when it is stuck or gone, never because one step was slow."""
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runtime


class Page:
    """Answers like the hidden page: each entry is a step number, a word or an error."""

    def __init__(self, me, answers):
        self.me, self.answers, self.asked, self.freed = me, list(answers), [], 0
        self.pumped, self.current = [], []

    def wait_for_timeout(self, milliseconds):
        # Only driver waits give the routed socket a chance to dispatch.
        self.current.append(milliseconds)

    def wait_for_function(self, script, arg, polling, timeout):
        self.asked.append((arg, timeout))
        self.pumped.append(self.current)
        self.current = []
        value = self.answers.pop(0)
        if not self.answers:
            self.me.closed.set()
        if isinstance(value, Exception):
            raise value
        page = self

        class Handle:
            def json_value(self):
                return value

            def dispose(self):
                page.freed += 1
        return Handle()


def bare():
    me = runtime.Runtime.__new__(runtime.Runtime)
    me.closed, me.restarts, me.trouble = threading.Event(), 2, ""
    return me


class Watch(unittest.TestCase):
    def test_dispatch_during_every_heartbeat_interval(self):
        me = bare()
        page = Page(me, [1, 2, "closing"])
        with patch.object(me.closed, "wait", side_effect=AssertionError("blocking the dispatcher")):
            me.watch(page)
        self.assertEqual(len(page.pumped), 3)
        for waits in page.pumped:
            self.assertEqual(sum(waits), 500, "the driver must service the entire wait")
            self.assertTrue(all(0 < ms <= 50 for ms in waits), "check shutdown between short waits")

    def test_close_during_dispatch_skips_the_next_heartbeat(self):
        me = bare()
        page = Page(me, [AssertionError("unexpected heartbeat after close")])
        calls = []

        def close_during_wait(milliseconds):
            calls.append(milliseconds)
            me.closed.set()

        page.wait_for_timeout = close_during_wait
        me.watch(page)
        self.assertEqual(len(calls), 1)
        self.assertFalse(page.asked)
        me.watch(page)
        self.assertEqual(len(calls), 1, "a closed room must not touch the driver")

    def test_a_driver_error_during_dispatch_ends_the_watch(self):
        me = bare()
        page = Page(me, [AssertionError("unexpected heartbeat on a broken page")])

        def broken(_):
            raise RuntimeError("page crashed")

        page.wait_for_timeout = broken
        with self.assertRaisesRegex(RuntimeError, "page crashed"):
            me.watch(page)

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
