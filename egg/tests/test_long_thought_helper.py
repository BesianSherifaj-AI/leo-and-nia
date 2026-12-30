"""Exercise the real one-shot helper through a fake in-process SDK."""
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import inference as inf
import loaded_session
import providers
import test_long_thought as shared


SCRIPT = r'''const {main} = require(%s);
const listChanged = %s;
main(() => {
  const handle = {identifier:'local-id', modelKey:'local-key', instanceReference:'ref', vision:false, contextLength:16384,
    specifier:{type:'instanceReference', instanceReference:'ref'}};
  const modeOf = chat => {
    const row = chat.rows[chat.rows.length - 1].content;
    const text = typeof row === 'string' ? row : row.map(x => x.text || '').join(' ');
    return text.match(/word (good|limit|empty|crash|hang|changed)/)?.[1] || 'good';
  };
  const model = { ...handle, async respond(chat) {
    const mode = modeOf(chat);
    if (mode === 'crash') process.exit(1);
    if (mode === 'hang') return new Promise(() => {});
    return {modelInfo:mode === 'changed' ? {...handle, instanceReference:'other'} : handle,
      stats:{stopReason:mode === 'limit' ? 'maxPredictedTokensReached' : 'eosFound', predictedTokensCount:1, promptTokensCount:1},
      nonReasoningContent:mode === 'empty' ? '  ' : mode === 'limit' ? 'partial text' : 'A clear answer.'};
  }};
  return {LMStudioClient: class { constructor() { this.llm = {listLoaded: async () => [listChanged ? {...model,
    instanceReference:'other', specifier:{type:'instanceReference', instanceReference:'other'}} : model]}; } },
    Chat: class { static empty() { return new this(); } append(row) { this.rows ??= []; this.rows.push(row); } }};
});''';


class HelperPath(shared.Local):
    use_mock_exchange = False

    def setUp(self):
        super().setUp()
        self.children = []
        self.addCleanup(self.close_child_pipes)

    def close_child_pipes(self):
        for child in self.children:
            for pipe in (child.stdin, child.stdout, child.stderr):
                if pipe is not None and not pipe.closed:
                    pipe.close()

    def run_mode(self, name, mode, *, list_changed=False, timeout=60):
        helper = Path(loaded_session.__file__).with_suffix(".cjs")
        script = SCRIPT % (json.dumps(str(helper)), "true" if list_changed else "false")

        def start():
            child = subprocess.Popen([shutil.which("node"), "--no-warnings", "-e", script],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            self.children.append(child)
            return child

        with patch.object(loaded_session, "_start", start):
            return self.run_turn(name, actual=True, timeout=timeout,
                                 question="Please answer with the word " + mode)

    def test_real_helper_recoverable_turns_and_changed_identity(self):
        for i in range(50):
            mode = ("limit", "crash", "hang", "empty")[i % 4]
            before = len(self.children)
            _, sent = self.run_mode(("Leo", "Nia")[i // 4 % 2], mode, timeout=1 if mode == "hang" else 60)
            self.assertEqual(len(self.children) - before, 1)
            self.assertIsNotNone(sent)
            self.assertEqual(sent[3], providers.FAILURES["timeout" if mode == "hang" else mode][1])
            if mode == "hang":
                self.assertIsNotNone(self.children[-1].poll())
            self.assertIs(inf._server, self.server)
            before = len(self.children)
            _, good = self.run_mode(("Nia", "Leo")[i // 4 % 2], "good")
            self.assertEqual(len(self.children) - before, 1)
            self.assertEqual(good[2]["answer"], "A clear answer.")
            self.assertIsNone(good[3])
        for index in range(5):
            self.select()
            before = len(self.children)
            _, sent = self.run_mode("Leo", "changed", list_changed=index % 2 == 0)
            self.assertEqual(len(self.children) - before, 1)
            self.assertIsNone(inf._server)
            self.assertEqual(self.router.status()["provider"], "manual")
            self.assertIsNone(sent)
            self.room.notify_model.assert_called_once()
            self.assertEqual(self.router.detail, "The chosen model was unloaded or changed. Manual controls. Choose a model in Mind.")


if __name__ == "__main__":
    unittest.main()
