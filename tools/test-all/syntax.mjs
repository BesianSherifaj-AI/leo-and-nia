// Parse every script without running it.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {fileURLToPath} from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const failures = []
function visit(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) visit(file)
    else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) {
      try {
        const source = fs.readFileSync(file, 'utf8')
        if (file.endsWith('.cjs')) new vm.Script(source, {filename: file})
        else new vm.SourceTextModule(source, {identifier: file})
      } catch (error) { failures.push(`${path.relative(root, file)}: ${error.message}`) }
    }
  }
}
for (const dir of ['egg', 'room', 'tools']) visit(path.join(root, dir))
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
}
