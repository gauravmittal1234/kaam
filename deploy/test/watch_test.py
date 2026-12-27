"""python3 deploy/test/watch_test.py: what the watcher says, and when."""
import importlib.machinery, importlib.util, os, unittest

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../server/bin/watch')
loader = importlib.machinery.SourceFileLoader('watch', path)
watch = importlib.util.module_from_spec(importlib.util.spec_from_loader('watch', loader))
loader.exec_module(watch)

START = 1_800_000_000


def run(*looks, every=120):
    """Each look's wrong things. Returns what was told at each: (bad, good)."""
    state, told, now = {}, [], START
    for wrong in looks:
        state, bad, good = watch.decide(state, set(wrong), now)
        told.append((len(bad), len(good)))
        now += every
    return told


class Decide(unittest.TestCase):
    def test_a_restart_is_not_told(self):
        self.assertEqual(run(['app'], ['app'], []), [(0, 0)] * 3)

    def test_an_outage_is_told_once_and_so_is_its_end(self):
        self.assertEqual(run(*[['app']] * 4, [], []), [(0, 0), (0, 0), (1, 0), (0, 0), (0, 1), (0, 0)])

    def test_a_failed_backup_is_told_at_once(self):
        self.assertEqual(run(['backup'], ['backup'], []), [(1, 0), (0, 0), (0, 1)])

    def test_it_is_told_again_after_a_day(self):
        self.assertEqual(sum(bad for bad, _ in run(*[['disk']] * 1441)), 3)

    def test_a_second_problem_is_told_beside_the_first(self):
        self.assertEqual(run(['disk'], ['disk', 'backup']), [(1, 0), (1, 0)])

    def test_the_machine_was_off(self):
        self.assertEqual(run([], [], every=3600), [(0, 0), (0, 1)])

    def test_times_are_in_india(self):
        self.assertEqual(watch.clock(0), '1 Jan, 05:30 in India')


unittest.main()
