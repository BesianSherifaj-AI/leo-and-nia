"""Run one Python test file like `python file` and write its counts and names as JSON."""
import ast
import json
import os
import runpy
import sys
import traceback
import unittest
from pathlib import Path

out, file = sys.argv[1:]
sys.argv = [file]
sys.path[0] = str(Path(file).parent)
ran, failed, skipped, broken = [], [], [], set()


def name_of(test):
    return test.id().replace('__main__.', '')


def reason_of(error):
    return f'{type(error).__name__}: {error}'.split('\n', 1)[0][:300]


def text_of(error):
    rows = [f'{type(error).__name__}: {error}']
    tree = Path(os.environ.get('TEST_ALL_TREE', '')).resolve()
    for frame in traceback.extract_tb(error.__traceback__):
        file = Path(frame.filename).resolve()
        try:
            relative = file.relative_to(tree)
        except ValueError:
            continue
        if relative.parts[:2] == ('tools', 'test-all'):
            continue
        rows.append(f'    at [tree]/{relative.as_posix()}:{frame.lineno}:0')
    return '\n'.join(rows)[:20000]


class Result(unittest.TextTestResult):
    def fail(self, test, reason, part='', error=None):
        broken.add(name_of(test))
        failed.append({'name': name_of(test) + part, 'reason': reason, 'text': text_of(error) if error else reason})

    def startTest(self, test):
        ran.append(name_of(test))
        super().startTest(test)

    def addFailure(self, test, err):
        self.fail(test, reason_of(err[1]), error=err[1])
        super().addFailure(test, err)

    def addError(self, test, err):
        self.fail(test, reason_of(err[1]), error=err[1])
        super().addError(test, err)

    def addSubTest(self, test, subtest, err):
        if err is not None:
            self.fail(test, reason_of(err[1]), ' ' + subtest._subDescription(), err[1])
        super().addSubTest(test, subtest, err)

    def addUnexpectedSuccess(self, test):
        self.fail(test, 'passed although a failure was expected')
        super().addUnexpectedSuccess(test)

    def addSkip(self, test, reason):
        skipped.append({'name': name_of(test), 'reason': str(reason)})
        super().addSkip(test, reason)


def does_nothing():
    # Only text, imports and definitions: nothing in the file was ever checked.
    idle = (ast.Import, ast.ImportFrom, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Pass)
    return all(isinstance(part, idle) or isinstance(part, ast.Expr) and isinstance(part.value, ast.Constant)
               for part in ast.parse(Path(file).read_bytes()).body)


def run():
    module = runpy.run_path(file, run_name='__main__')
    if ran or skipped or failed:
        return 0
    cases = [value for value in module.values() if isinstance(value, type) and issubclass(value, unittest.TestCase)
             and value.__module__ == '__main__']
    if not cases:
        # A plain script made of asserts. An idle file counts no test, and the runner calls that a failure.
        if not does_nothing():
            ran.append('script')
        return 0
    # Three files define tests but do not start them.
    suite = unittest.TestSuite(map(unittest.defaultTestLoader.loadTestsFromTestCase, cases))
    return int(not unittest.TextTestRunner().run(suite).wasSuccessful())


unittest.TextTestRunner.resultclass = Result
code = 0
try:
    code = run()
except SystemExit as stop:
    code = stop.code if isinstance(stop.code, int) else int(stop.code is not None)
    if not ran and not skipped and not failed:
        ran.append('script')
        if code:
            failed.append({'name': 'script', 'reason': str(stop.code)[:300], 'text': str(stop.code)[:20000]})
            broken.add('script')
except BaseException as error:
    traceback.print_exc()
    failed.append({'name': 'script', 'reason': reason_of(error), 'text': text_of(error)})
    broken.add('script')
    ran.append('script')
    code = 1
good = [name for name in ran if name not in broken and all(name != item['name'] for item in skipped)]
Path(out).write_text(json.dumps({'tests': len(ran), 'pass': len(good), 'failed': failed, 'skipped': skipped,
                                 'summary': True}), encoding='utf-8')
sys.exit(code)
