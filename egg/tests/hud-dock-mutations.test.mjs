import assert from 'node:assert/strict'
import test from 'node:test'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

// Each numbered case of hud-dock-mutation-case.mjs breaks one line of the dock or of the settings controls
// and then runs the checked-in dock tests. A case that still passes means those tests cannot see the fault.
const harness = fileURLToPath(new URL('./hud-dock-mutation-case.mjs', import.meta.url))

for (let id = 1; id <= 10; id++) test('dock mutation '+id+' is caught by the dock tests', () => {
  const run = spawnSync(process.execPath, [harness], {
    env: {...process.env, DOCK_MUTATION: String(id), NODE_TEST_CONTEXT: ''}, encoding: 'utf8', timeout: 120000
  })
  if (run.error) throw run.error
  const output = String(run.stdout)+String(run.stderr)
  assert.match(output, new RegExp('Installed dock mutation '+id+' in '), 'the mutation was not installed')
  assert.notEqual(run.status, 0, 'the mutated code passed every dock test')
  // Without a terminal, Node 22 reports in TAP (# fail 1) and Node 23 and later in spec (\u2139 fail 1).
  const failed = Number(/^(?:\u2139|#) fail (\d+)$/m.exec(output)?.[1])
  assert.ok(failed >= 1, 'no dock test failed for this mutation')
})
