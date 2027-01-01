"""The queue for the model: thinking for oneself gets its turn, orders stay first, long thoughts run one at a time."""
import sys
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import inference


class Lanes(unittest.TestCase):
    def gate(self, rotate=.15):
        gate = inference._Gate()
        gate.ROTATE = rotate
        return gate

    def waiter(self, gate, name, rank, slots, order, long=False, hold=0):
        def work():
            gate.enter(rank, slots, 5, long=long)
            order.append(name)
            time.sleep(hold)
            gate.leave(rank, long=long)
        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        time.sleep(.02)
        return thread

    def fill(self, gate, slots, rank=2):
        """Take every place ordinary work may have. At four places one more stays free for the host."""
        for _ in range(slots - 1 if slots >= 3 else slots):
            gate.enter(rank, slots, 1)

    def test_background_that_waited_goes_before_the_next_step_of_work(self):
        gate, order = self.gate(), []
        self.fill(gate, 4)
        threads = [self.waiter(gate, "plan", 6, 4, order)]
        time.sleep(.2)                                   # the plan has now waited its time
        threads.append(self.waiter(gate, "work", 2, 4, order))
        gate.leave(2)
        for t in threads:
            t.join(1)
        # One place was free: it went to the plan, though the work step ranks higher.
        self.assertEqual(order, ["plan", "work"])

    def test_background_that_has_not_waited_stays_behind_work(self):
        gate, order = self.gate(rotate=5), []
        self.fill(gate, 4)
        threads = [self.waiter(gate, "plan", 6, 4, order), self.waiter(gate, "work", 2, 4, order)]
        gate.leave(2)
        for t in threads:
            t.join(1)
        self.assertEqual(order, ["work", "plan"])

    def test_an_order_and_conversation_still_go_first(self):
        for rank, name in ((-3, "order"), (0, "talk")):
            gate, order = self.gate(), []
            self.fill(gate, 4)
            threads = [self.waiter(gate, "plan", 6, 4, order)]
            time.sleep(.2)
            # The plan has waited its time, and still it does not take the host's place.
            self.assertEqual(order, [])
            threads.append(self.waiter(gate, name, rank, 4, order))
            time.sleep(.1)
            self.assertEqual(order, [name])
            gate.leave(2)
            for t in threads:
                t.join(1)
            self.assertEqual(order, [name, "plan"])

    def test_due_deep_step_waits_for_queued_order_or_talk(self):
        for rank in (-3, 0):
            with self.subTest(rank=rank):
                gate = self.gate(rotate=0)
                gate.enter(9, 4, 1, long=True)
                for other in (2, 2, 0):
                    gate.enter(other, 4, 1)
                queued, started = threading.Event(), threading.Event()

                def urgent():
                    with gate.ready:
                        queued.set()
                        gate.enter(rank, 4, 5)
                    started.set()
                    gate.leave(rank)

                thread = threading.Thread(target=urgent, daemon=True)
                thread.start()
                self.assertTrue(queued.wait(1))
                # Hold the lock so the next step tries before the notified waiter can wake.
                with gate.ready:
                    self.assertEqual(len(gate.line), 1)
                    gate.leave(9, long=True)
                    with self.assertRaises(RuntimeError):
                        gate.enter(9, 4, 0, long=True)
                thread.join(1)
                self.assertTrue(started.is_set())
                self.assertEqual((gate.busy, gate.urgent, gate.long, gate.line), (3, 1, 0, []))

    def test_one_background_turn_per_rotation(self):
        gate, order = self.gate(rotate=.3), []
        self.fill(gate, 4)
        threads = [self.waiter(gate, "plan 1", 6, 4, order, hold=.5), self.waiter(gate, "plan 2", 6, 4, order, hold=.5)]
        time.sleep(.35)
        threads.append(self.waiter(gate, "work", 2, 4, order))
        gate.leave(2)
        time.sleep(.05)
        gate.leave(2)
        time.sleep(.1)
        # The first plan took its turn; the second place went to work, not to a second plan at once.
        self.assertEqual(order[:2], ["plan 1", "work"])
        gate.leave(2)
        gate.leave(2)
        for t in threads:
            t.join(2)

    def test_long_thoughts_run_one_at_a_time(self):
        gate, order = self.gate(), []
        first = self.waiter(gate, "deep 1", 9, 4, order, long=True, hold=.3)
        second = self.waiter(gate, "deep 2", 9, 4, order, long=True, hold=.05)
        time.sleep(.1)
        self.assertEqual(order, ["deep 1"])              # three places are free, yet the second waits
        self.assertEqual(gate.busy, 1)
        first.join(1)
        second.join(1)
        self.assertEqual(order, ["deep 1", "deep 2"])
        self.assertEqual((gate.busy, gate.long), (0, 0))

    def test_two_places_keep_the_old_rules(self):
        gate, order = self.gate(), []
        first = self.waiter(gate, "deep 1", 9, 2, order, long=True, hold=.2)
        second = self.waiter(gate, "deep 2", 9, 2, order, long=True, hold=.05)
        time.sleep(.1)
        self.assertEqual(sorted(order), ["deep 1", "deep 2"])
        first.join(1)
        second.join(1)

    def test_a_question_that_gives_up_leaves_nothing_behind(self):
        gate = self.gate()
        self.fill(gate, 4)
        with self.assertRaises(RuntimeError):
            gate.enter(6, 4, .05, long=True)
        self.assertEqual((gate.line, gate.since, gate.longs, gate.long, gate.busy), ([], {}, set(), 0, 3))


if __name__ == "__main__":
    unittest.main()
