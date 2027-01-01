import assert from 'node:assert/strict'
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {stepPreference} from '../../egg/web/step-camera.js'
import {faceMuscles} from '../../egg/web/facemuscle.js'
import {adapterIds} from '../../egg/web/hud/adapters.js'



const impacts = {
  'world.paused': 'Pausing can interrupt current work and clear movement input.',
  'world.speed': 'Work and decisions can advance before you change the speed back.',
  'sky.hour sky.rate sky.sync': 'The clock can advance to a different point and affect activity that has already happened.',
  'sky.weather sky.stay': 'Changing weather or its duration restarts the weather timer.',
  'settings.auto settings.manner settings.chatty settings.gather': 'Decisions and actions made under this setting cannot be taken back here.',
  'settings.powers.* settings.freeEnergy': 'An action can stop, start or spend energy before you change the setting back.',
  'settings.powers.read settings.powers.search settings.powers.thought': 'Operations already started may use a service or incur cost.',
  'settings.book': 'Condensing a notebook can replace its original pages.',
  'settings.memory settings.heat settings.language': 'Requests already made can use a different context, processing budget or language.',
  'settings.motion.*': 'Pictures already captured and processing already spent cannot be taken back.',
  'settings.voice': 'Speech already dispatched can be heard or use a configured service.',
  'settings.hidePlace settings.thoughts': 'Information already shown or transmitted cannot be recalled.',
  'settings.approve settings.poll': 'Held requests, votes and active polls keep their own lifecycle.',
  'settings.goal.*': 'Progress already shown to viewers cannot be recalled.',
  'settings.printer': 'Construction already completed at this rate remains in the world.',
  'settings.bodies settings.bubbles settings.captions settings.figures settings.names settings.title sky.lights': 'Pictures or text already shown to viewers cannot be recalled.',
  'graphics.step prefs.quality': 'Changing the preset replaces individual picture settings. The dock can restore the previous bundle.',
  'prefs.sayNow prefs.liveMicDelay': 'Words already submitted by the microphone cannot be recalled.'
}
const impactById = new Map(Object.entries(impacts).flatMap(([ids, impact]) => ids.split(' ').map(id => [id, impact])))
const patch = {
  'physics.gravity': {label: 'Gravity', unit: 'm/s²'},
  'board.speed': {unit: '×'},
  'brush.data': {unit: null},
  'block.design.bouncy': {label: 'Bounciness'},
  'block.design.seeThrough': {label: 'See-through block'},
  'plan.argument.deltaX': {label: 'ΔX'},
  'plan.argument.deltaZ': {label: 'ΔZ'},
  'world.speed': {label: 'World speed', translation_key: 'World speed', studio_labels: ['Time', 'Speed of everything', 'Speed of time', 'Normal time', 'Three times as fast', 'Ten times as fast']},
  'world.paused': {studio_labels: ['Pause or resume time (Space)']},
  'sky.hour': {max_exclusive: true},
  'settings.poll': {type: 'number', min: 0, max: 60, step: 1, unit: 'minutes (0 turns polls off)', choices: null},
  'settings.motion.width': {type: 'number', min: 128, max: 512, step: 1, unit: 'px', choices: null},
  'settings.powers.carry': {note: 'Behaviour proven: yes. Leo and You both lifted 26 kg with Heavy carrying on and neither lifted it with the power off. Leo’s one-second energy reading was 49.85 on and 50.25 off from 50. A held load was set down safely in both actor tests.'},
  'settings.powers.run': {note: 'Behaviour proven: yes. The same Shift+W input in Step in moved You 0.46 m in 100 ms with Running on and 0.21 m off, the walking distance.'},
  'settings.powers.teleport': {note: 'The privileged owner teleport command can still move the player with ordinary teleport disabled.'},
  'settings.approve': {note: 'Behaviour proven: yes. Two weather requests and one ordinary request stayed held after switching off. Allowing snow produced one weather event and a 240 world-second duration. The held arena vote went from zero votes to one after Allow. A Stage wish already in flight produced zero resident calls automatically and two after Play.'},
  'settings.chatty': {effect: 'Changes the frequency of unsolicited demo reactions and canned comments. Normal model-generated commentary was unverified.'},
  'settings.auto': {effect: 'Allows eligible idle residents to start independent activities. Switching it off leaves existing activities in progress.'},
  'world.scenery': {kind: 'option', scope: 'world', category: 'World', label: 'Show the landscape', type: 'toggle',
    menu_path: 'Studio > World > Land', route: 'command:scenery', apply: 'read-only', message_types: ['scenery'],
    effect: 'The legacy World panel sends scenery and reads the scenery flag. Current landscape rendering does not use that flag.'},
  'mind.pinned': {label: 'Remember this model', type: 'toggle', menu_path: 'Studio > Mind > Model',
    route: 'command:/api/pin', message_types: ['/api/pin'], apply: 'read-only',
    note: 'The Studio reads pinned status from the model service. The original toggle calls /api/pin.',
    effect: 'Remembers the selected model in the model service. Use Load this model separately to load it.'},
  'prefs.stepCameraStudio': {kind: 'option', label: 'Step in camera', scope: 'window', category: 'View', type: 'choice',
    menu_path: 'Studio > Step in > Camera', route: 'none', apply: 'read-only',
    choices: ['First person', 'Third person'], storage_keys: [stepPreference('studio')],
    studio_labels: ['First person (N)', 'Third person (N)'],
    effect: 'The Studio Step in button or N chooses a camera and remembers it in this window.',
    sources: ['egg/web/app.js:toggleStepView', 'egg/web/step-camera.js:stepPreference']},
  'prefs.stepCameraScreen': {kind: 'option', label: 'New screen Step in camera', scope: 'window', category: 'View', type: 'choice',
    menu_path: 'New screen > Step in > Camera', route: 'none', apply: 'read-only',
    choices: ['First person', 'Third person'], storage_keys: [stepPreference('screen')],
    effect: 'The New screen Step in button or N chooses a camera and remembers it independently of Studio.',
    sources: ['egg/web/screen-app.js:toggleStepView', 'egg/web/step-camera.js:stepPreference']},
  'internal.closeEditorClient': {kind: 'internal', label: 'Release a departing editor?s draft', category: 'Editor',
    reason: 'The relay owns editor identity and releases its draft when the private editor disconnects.',
    message_types: ['closeEditorClient'], sources: ['egg/web/worker.js:closeEditorClient']},
  'internal.mindStore': {kind: 'internal', label: 'Residents? memory store', category: 'Memory',
    reason: 'The engine writes and recalls task notes, learned sequences and promises for a resident here. It is not an owner control.',
    message_types: ['/api/mind'], sources: ['egg/server.py:mind']},
  'internal.hostFiles': {kind: 'internal', label: 'Open folder of the owner', category: 'Computers',
    reason: 'The server tells the engine which resident may read which folder name, and for how long. The owner controls it under Files for residents, and the server checks every step again.',
    message_types: ['hostFiles'], sources: ['egg/web/worker.js:hostFiles']},
  'library.place': {kind: 'command', label: 'Place a library model', scope: 'world', category: 'Library',
    menu_path: 'Studio > Library', permission: 'owner only', route: 'message:libraryPlace', risk: 'consequential',
    effect: 'Places one model of the shipped library in the world, under the existing limits of eight objects and 90,000 triangles.',
    message_types: ['libraryPlace'], sources: ['egg/web/worker.js:libraryPlace']},
  'internal.directorMemory': {kind: 'internal', label: 'Saved Director layouts, open subpages and the finished tour', category: 'View',
    reason: 'The Director keeps its saved layouts, the subpage last opened and whether the tour was finished in this browser. They are remembered state, not controls of their own.',
    storage_keys: ['egg.layouts', 'egg.subpages', 'egg.toured'], sources: ['egg/web/public-schema.js']},
  'hostFiles.share': {kind: 'command', label: 'Share my files', scope: 'world', category: 'Computers',
    menu_path: 'Director > Computers > Files for residents', permission: 'owner only', route: 'command:/api/computer', risk: 'consequential',
    effect: 'Turns reading of the listed folders on or off. It starts off. Turning it off also ends an open grant at once.',
    message_types: ['/api/computer'], sources: ['egg/pc_routes.py:owner_files', 'egg/web/hostfilespanel.js:hostFilesPanel']},
  'hostFiles.folder': {kind: 'command', label: 'Add or remove a shared folder', scope: 'world', category: 'Computers',
    menu_path: 'Director > Computers > Files for residents', permission: 'owner only', route: 'command:/api/computer', risk: 'consequential',
    effect: 'Changes the list of folders that can be opened for a resident. The list starts empty. Secret places, links and network folders are refused.',
    message_types: ['/api/computer'], sources: ['egg/pc_routes.py:owner_files', 'egg/web/hostfilespanel.js:hostFilesPanel']},
  'hostFiles.allow': {kind: 'command', label: 'Allow a resident to read a folder', scope: 'world', category: 'Computers',
    menu_path: 'Director > Computers > Files for residents', permission: 'owner only', route: 'command:/api/computer', risk: 'consequential',
    effect: 'Lets one resident list and read text files of one listed folder for 10 minutes. The answer stays private.',
    message_types: ['/api/computer'], sources: ['egg/pc_routes.py:owner_files', 'egg/web/hostfilespanel.js:hostFilesPanel']},
  'hostFiles.stop': {kind: 'command', label: 'Stop reading my files', scope: 'world', category: 'Computers',
    menu_path: 'Director > Computers > Files for residents', permission: 'owner only', route: 'command:/api/computer', risk: 'reversible',
    effect: 'Ends the open grant at once.',
    message_types: ['/api/computer'], sources: ['egg/pc_routes.py:owner_files', 'egg/web/hostfilespanel.js:hostFilesPanel']},
  'graphics.detail': {type: 'number'},
  'graphics.step': {note: 'The picture changes here. Any world detail change is staged under 3D world detail for the next reload.'},
  'prefs.quality': {type: 'choice'},
  'prefs.speech': {studio_labels: ['My language']},
  'interface.language': {menu_path: 'Studio > Top bar > Language', default: null}
}

export function decorateOption(row, route) {
  const local = adapterIds.includes(row.id)
  const impact = impactById.get(row.id) ?? impactById.get(row.id.replace(/\.[^.]+$/, '.*'))
  const fields = {...patch[row.id]}
  if (route.startsWith('settings.apply:') && /entire powers object/i.test(row.note ?? '') && !fields.note) {
    fields.note = 'Only the selected power is patched, with the current world revision checked by the owner.'
  }
  if (local) Object.assign(fields, {risk: impact ? 'consequential' : 'view',
    apply: row.id === 'graphics.world' ? 'reload' : 'live'})
  if (impact) Object.assign(fields, {risk: 'consequential', impact})
  if (route.startsWith('settings.apply:') && !impact && /^(toggle|choice|number|text)$/.test(row.type)) {
    throw Error('Missing risk decision for ' + row.id)
  }
  return fields
}

export const extraRecords = [
  ...Object.entries(faceMuscles).map(([key, muscle]) => ({
    id: 'resident.face.test.'+key, kind: 'option', label: muscle.plain, aliases: [key], category: 'Face',
    menu_path: 'Studio > Resident > Face', scope: 'window', type: 'number', min: 0, max: 100, step: 1,
    unit: '%', default: 0, permission: 'owner only', route: 'none', apply: 'read-only', risk: 'view',
    effect: 'Previews this muscle on a supported body in this window.',
    sources: ['egg/web/residentpanel.js:118', 'egg/web/facemuscle.js:9']
  })),
  ...[
    ['frame-face', 'Frame face', 'Studio > Resident > Face', 'egg/web/residentpanel.js:147', 'view', 'Frames the selected face in the Studio camera.'],
    ['frame-body', 'Frame body', 'Studio > Resident > Joints', 'egg/web/residentpanel.js:147', 'view', 'Frames the selected body in the Studio camera.'],
    ['journal-start', 'Start journal', 'Studio > Return > Journal', 'egg/web/return.js:152', 'view', 'Enables the local journal.'],
    ['journal-erase', 'Erase & stop', 'Studio > Return > Journal', 'egg/web/return.js:159', 'consequential', 'Erases the local journal and switches it off.'],
    ['journal-mark', 'Mark now', 'Studio > Return > Journal', 'egg/web/return.js:248', 'view', 'Adds a moment to the local journal.'],
    ['journal-export', 'Export JSON', 'Studio > Return > Journal', 'egg/web/return.js:250', 'view', 'Downloads the local journal as JSON.'],
    ['unfollow', 'Unfollow', 'Studio > Return', 'egg/web/return.js:320', 'view', 'Clears the followed subject in this window.'],
    ['bench-back', 'Back to draft', 'Studio > Bench', 'egg/web/benchpanel.js:108', 'consequential', 'Returns the bench design to a draft.'],
    ['bench-replace', 'Replace selected part', 'Studio > Bench', 'egg/web/benchpanel.js:114', 'consequential', 'Requests replacement of the selected part.'],
    ['take-tray', 'Take tray to chest', 'Studio > Blocks', 'egg/web/blockstudio.js:51', 'consequential', 'Moves the printer tray contents to the chest.'],
    ['spoken-retry', 'Send again', 'Studio > Talk', 'egg/web/spokenline.js:63', 'consequential', 'Retries the previously submitted spoken words.'],
    ['handshake', 'Shake hands', 'Game > Resident menu', 'egg/web/screen-app.js:276', 'consequential', 'Offers the selected resident a handshake in Step in.'],
    ['high-five', 'High five', 'Game > Resident menu', 'egg/web/screen-app.js:276', 'consequential', 'Offers the selected resident a high five in Step in.']
  ].map(([id, label, menu_path, source, risk, effect]) => ({
    id: 'original.'+id, kind: 'command', label, menu_path, category: menu_path.split(' > ')[1],
    scope: ['bench-back', 'bench-replace', 'take-tray', 'spoken-retry', 'handshake', 'high-five'].includes(id) ? 'world' : 'window',
    permission: /^(handshake|high-five)$/.test(id) ? 'Game controls' : 'owner only',
    route: 'none', risk, effect, sources: [source]
  })),
  {id: 'original.computer-controls', kind: 'option', label: 'Computer controls', scope: 'window',
    category: 'Computer', type: 'choice', menu_path: 'Studio > Computer', permission: 'owner only',
    route: 'none', apply: 'read-only', risk: 'view', effect: 'Chooses the computer shown by these controls.',
    sources: ['egg/web/computerview.js:93']},
  ...Object.entries({enabled: ['HUD', false], labels: ['Labels', true], inspector: ['Inspector', true],
    dock: ['Operator dock', true], diagnostics: ['Diagnostics', false]}).map(([key, [label, value]]) => ({
    id: 'observer.'+key, kind: 'option', label, scope: 'window', category: 'View', type: 'toggle',
    aliases: ['egg.observer', key === 'enabled' ? 'Observer HUD' : 'HUD '+label],
    menu_path: key === 'enabled' ? 'Studio > HUD' : 'Studio > HUD > Layers',
    default: value, route: 'none', apply: 'read-only', risk: 'view', storage_keys: ['egg.observer'],
    effect: key === 'enabled' ? 'Shows or hides the Studio HUD.' : 'Shows or hides this layer of the Studio HUD.',
    sources: ['egg/web/hud/index.js:defaults', 'egg/web/hud/index.js:readSettings', 'egg/web/hud/index.js:set']
  })),
  ...[
    ['diagnose', 'Rule based diagnosis', 'Refresh', 'Reads the last hour of recorder events and evaluates diagnosis rules.', 'none'],
    ['timeline', 'Recorder timeline', 'Refresh', 'Reads the last hour of recorder events for the timeline.', 'none'],
    ['report', 'Save report', 'Save report', 'Writes a report from the last 24 hours of recorder events.', 'consequential']
  ].map(([task, label, button, effect, risk]) => ({
    id: 'http.blackbox-'+task, kind: 'command', label, scope: 'window', category: 'Recorder', risk,
    menu_path: 'Studio > Recorder', aliases: ['blackbox-'+task], studio_labels: [button], permission: 'owner only',
    route: 'command:/api/blackbox-'+task, message_types: ['/api/blackbox-'+task], effect,
    handler: 'egg/server.py:blackbox_'+task, sources: ['egg/web/recorderpanel.js:recorderPanel', 'egg/server.py:HOST_API']
  })),
  {id: 'physics.collider', label: 'Collision and friction', aliases: ['collision', 'friction', 'CCD', 'collider', 'restitution'],
    effect: 'In egg/web/physics.js, dynamic bodies enable continuous collision detection by default. Collider friction defaults to 0.7. Restitution uses the material or defaults to 0.06. The solver advances in steps of 1/60 s.',
    sources: ['egg/web/physics.js:7', 'egg/web/physics.js:26', 'egg/web/physics.js:40']},
  {id: 'physics.objectMass', label: 'Object mass and density', aliases: ['mass', 'weight', 'density'],
    effect: 'In egg/web/weight.js, object mass uses explicit kg, material density and volume, or a known item weight. Wood is 650 kg/m³, a table is 24 kg, and the fallback is 0.3 kg.',
    sources: ['egg/web/weight.js:7', 'egg/web/weight.js:16', 'egg/web/weight.js:56']}
].map(row => row.kind ? row : ({...row, kind: 'read-only', scope: 'world', category: 'Physics', menu_path: 'Engine constants'}))

export const legacyRecords = Object.entries(patch).filter(([, fields]) => fields.kind).map(([id, fields]) => ({id, ...fields}))


const studioSources = {
  'panels.js': '', 'app.js': '', 'control-app.js': '', 'studiopanel.js': '', 'layout.js': '',
  'graphicspanel.js': 'graphics', 'stagepanel.js': 'stage', 'recorder.js': 'recorder',
  'animalpanel.js': 'animals', 'voicepanel.js': 'voices', 'studio-bindings.js': '',
  'inspectorpanel.js': '', 'residentpanel.js': 'person', 'recorderpanel.js': 'recorder',
  'deskpanel.js': 'code', 'materialpanel.js': 'build', 'benchpanel.js': 'bench',
  'phonepanel.js': 'phone', 'wearpanel.js': '', 'cloth-panel.js': '', 'arenaPanel.js': ''
}
const literal = String.raw`(['"])((?:\\.|(?!\1)[^\\\n])*)\1`
const controls = new RegExp(String.raw`\b(?:button|toggle|pick|slider|field|group|chip|volume|sure)\(\s*(?:(?:msg|localeMessage)\(\s*)?` + literal, 'g')
const wrapped = new RegExp(String.raw`\b(?:title|placeholder|label|'aria-label'|"aria-label")\s*:\s*(?:(?:msg|localeMessage)\(\s*)?` + literal, 'g')
const actions = new RegExp(String.raw`\b(?:button|sure)\(\s*(?:msg\(\s*)?` + literal, 'g')
const inlineControls = new RegExp(String.raw`\bh\(['"](?:button|label|option)[^'"]*['"]\s*,\s*(?:null|\{[^\n]*?\})\s*,\s*(?:msg\(\s*)?` + literal, 'g')
const labelArgument = new RegExp(String.raw`^(?:msg\(\s*)?` + literal + String.raw`\s*\)?$`)
const decode = word => word.replace(/\\(['"\\])/g, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim()
const actionKey = (page, label) => page + '\n' + label

function controlArguments(text, start) {
  const args = [], tokens = /(['"`])(?:\\.|(?!\1)[^\\])*\1|[()[\]{},]/gy
  let depth = 0, at = start
  for (let i = start; i < text.length; i++) {
    tokens.lastIndex = i
    const token = tokens.exec(text)?.[0]
    if (!token) continue
    if (token === ')' && depth === 0) return [...args, text.slice(at, i).trim()]
    if (token === ',' && depth === 0) { args.push(text.slice(at, i).trim()); at = i+1 }
    if (token.length === 1 && '([{'.includes(token)) depth++
    if (token.length === 1 && ')]}'.includes(token)) depth--
    i = tokens.lastIndex-1
  }
  return []
}

export function studioLabels(root) {
  const sites = [], actionCount = new Map()
  function found(text, path, index, word, data = {}) {
    const label = decode(word)
    if (!label) return
    const line = text.slice(0, index).split('\n').length
    sites.push({label, at: path + ':' + line, ...data})
  }
  for (const [file, standalone] of Object.entries(studioSources)) {
    const path = 'egg/web/' + file, text = readFileSync(new URL(path, root), 'utf8')
    const starts = [...text.matchAll(/\b(?:panels\.)?make\.(\w+)\s*=/g)]
    const pageAt = at => starts.findLast(match => match.index < at)?.[1] ?? standalone
    for (const pattern of [controls, wrapped, inlineControls]) {
      for (const match of text.matchAll(pattern)) {
        found(text, path, match.index, match[2], {page: pageAt(match.index), alternate: file === 'control-app.js'})
      }
    }
    for (const call of text.matchAll(/\b(small|segments)\(/g)) {
      const args = controlArguments(text, call.index+call[0].length)
      const data = {page: pageAt(call.index), alternate: file === 'control-app.js'}
      const title = labelArgument.exec(args[call[1] === 'small' ? 2 : 3] ?? '')?.[2]
      if (title) found(text, path, call.index, title, data)
      if (call[1] === 'segments' && args[0]?.startsWith('[')) {
        const choices = args[0].trim().slice(1, -1)
        for (const choice of choices.matchAll(/\[\s*['"][^'"\n]*['"]\s*,\s*([^\]\n]*)\]/g)) {
          const label = labelArgument.exec(choice[1].trim())?.[2]
          if (label) found(text, path, call.index, label, data)
        }
      }
    }
    if (file === 'panels.js' || standalone) for (const match of text.matchAll(actions)) {
      const page = pageAt(match.index)
      if (!page) continue
      const key = actionKey(page, decode(match[2]))
      actionCount.set(key, (actionCount.get(key) ?? 0)+1)
    }
    // Static object labels and direct menu descriptors never pass a literal to msg().
    for (const match of text.matchAll(new RegExp(String.raw`\b(?:run|jump|highJump|fly|teleport|carry|thought|search|read)\s*:\s*` + literal, 'g'))) {
      found(text, path, match.index, match[2], {page: pageAt(match.index), alternate: file === 'control-app.js'})
    }
  }
  for (const file of ['index.html', 'control.html', 'worldeditor.js']) {
    const path = 'egg/web/' + file, text = readFileSync(new URL(path, root), 'utf8')
    const page = file === 'worldeditor.js' ? 'editor' : undefined
    for (const match of text.matchAll(/<(button|option|label|select|input|summary|textarea)\b([^>]*)(?:>([^<]*))?/g)) {
      const id = /\bid="([^"]+)"/.exec(match[2])?.[1]
      const data = {id, page, alternate: file === 'control.html'}
      for (const attribute of match[2].matchAll(/\b(?:aria-label|title|placeholder)="([^"]+)"/g)) found(text, path, match.index, attribute[1], data)
      if (match[3]) found(text, path, match.index, match[3], data)
    }
    for (const match of text.matchAll(/<(?:div|span|a)\b([^>]*\bdata-i18n="[^"]*"[^>]*)>([^<]*)/g)) {
      const data = {page, alternate: file === 'control.html'}
      for (const attribute of match[1].matchAll(/\b(?:aria-label|title)="([^"]+)"/g)) found(text, path, match.index, attribute[1], data)
      if (/\bdata-i18n="[^"]*\btext\b/.test(match[1])) found(text, path, match.index, match[2], data)
    }
  }
  return {sites, actionCount}
}

const normalized = value => value.toLowerCase().trim()
export function reconcileStudioLabels(catalogue, audit) {
  const top = {'cmd.quit': 'quit', 'cmd.stop': 'toolbarStop', 'cmd.free': 'freeAll', 'studio.find': 'find'}
  // The World editor is mounted under its own ShadowRoot. These are the IDs of its real buttons.
  const editor = {alignX: 'ax', alignZ: 'az', append: 'append', apply: 'apply', arena: 'arena', check: 'check',
    copy: 'copy', fit: 'fit', group: 'group', hide: 'hide', open: 'load', preview: 'preview', redo: 'redo',
    remove: 'remove', removeLast: 'back', restore: 'restore', save: 'save', scale: 'scale', sendToPrinter: 'build',
    share: 'share', turn: 'turn', undo: 'undo', ungroup: 'ungroup', unlockArea: 'release', world: 'all'}
  for (const row of catalogue.commands) {
    if (row.id === 'resident.voice.preview') {
      row.menu_path = 'Studio > Voices'
      row.place = {page: 'voices', control: 'voice-preview'}
      continue
    }
    if (row.id.startsWith('build.editor.')) {
      const id = editor[row.id.slice('build.editor.'.length)]
      if (id && audit.sites.some(site => site.page === 'editor' && site.id === id)) row.place = {page: 'editor', id, shadow: true}
      continue
    }
    if (row.id === 'studio.find') row.risk = 'none'
    const id = top[row.id]
    if (id && audit.sites.some(site => !site.alternate && !site.page && site.id === id)) {
      row.place = {id}
      continue
    }
    const parts = row.menu_path?.split(/\s*>\s*/) ?? []
    if (!['Studio', 'Studio / Private Director'].includes(parts[0])) continue
    const page = parts[1]?.toLowerCase()
    const label = row.id === 'stream.copyLink' ? 'Copy link' : row.label
    if (row.id === 'broadcast.replay') { row.place = {page: 'stream', label}; continue }
    if (audit.actionCount.get(actionKey(page, label)) === 1) row.place = {page, label}
  }
  return {sites: audit.sites.length, labels: new Set(audit.sites.map(site => normalized(site.label))).size}
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const checkOnly = process.argv.includes('--check')
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const sorted = values => [...new Set(values)].sort(compare)
const unknown = 'unknown'
const failures = []
const source = new Map()
const read = path => {
  if (!source.has(path)) source.set(path, readFileSync(join(root, path), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'))
  return source.get(path)
}
const files = (path, pattern, recursive = false) => readdirSync(join(root, path), {withFileTypes: true})
  .flatMap(entry => entry.isDirectory() && recursive ? files(path + '/' + entry.name, pattern, true)
    : entry.isFile() && pattern.test(entry.name) ? [path + '/' + entry.name] : []).sort(compare)
const jsonl = path => read(path).split('\n').flatMap((line, index) => {
  if (!line.trim()) return []
  try { return [JSON.parse(line)] } catch (error) { failures.push(path + ':' + (index + 1) + ' ' + error.message); return [] }
})
const work = (pattern) => files('docs/hud/work', pattern).flatMap(jsonl)
const fill = (row, keys) => Object.fromEntries(keys.split(' ').map(key => [key, row[key] ?? unknown]))
const optionFields = 'id label category menu_path scope type unit min max step choices default default_source owner validator readers writer message persist apply effect_probe reset undo depends_on conflicts_with permission confidence note route risk'
const commandFields = 'id label category trigger message handler arguments effect undo permission risk confidence note'
const schema = {options: optionFields, commands: commandFields, readouts: optionFields, excluded: 'id label category kind reason'}
const order = ['options', 'commands', 'readouts', 'excluded']
const scopes = new Set(['world', 'resident', 'window', 'stream', 'stage', 'device'])
const risks = new Set(['none', 'view', 'reversible', 'consequential', 'destructive'])
const applyValues = new Set(['live', 'next tick', 'restart', 'reload', 'read-only'])
const gov = 'egg/web/god.js'
const worker = 'egg/web/worker.js'
const runtime = 'egg/runtime.py'
const server = 'egg/server.py'
const graphics = 'egg/web/graphics.js'

function lineAt(path, offset) {
  return read(path).slice(0, offset).split('\n').length
}

// Tokenize the source shapes used by the inventory. A whole string, comment, regex,
// or template is one token, so punctuation inside it never terminates an argument.
function tokens(path, start = 0, end = read(path).length) {
  const result = []
  const pattern = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`|\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\n\\])+\/[dgimsuvy]*|\.\.\.|\?\.|=>|[\w$]+|[^\s]/g
  pattern.lastIndex = start
  for (let match; (match = pattern.exec(read(path))) && match.index < end;) {
    const value = match[0]
    if (value.startsWith('//') || value.startsWith('/*') || (path.endsWith('.py') && value.startsWith('#'))) continue
    // A slash following a value is division. Retokenize its apparent regex body.
    if (value.startsWith('/') && value.length > 1 && /^(?:[\w$]+|[)\]])$/.test(result.at(-1)?.value ?? '') &&
        !['return', 'case', 'throw', 'yield'].includes(result.at(-1)?.value)) {
      result.push({value: '/', at: match.index})
      pattern.lastIndex = match.index + 1
    } else result.push({value, at: match.index})
  }
  return result
}
const unquote = value => /^(['"])[\s\S]*\1$/.test(value ?? '') ? value.slice(1, -1) : null
const closeFor = {'(': ')', '{': '}', '[': ']'}
function parts(list, start) {
  const closing = closeFor[list[start]?.value]
  assert(closing, 'Expected opening bracket')
  const stack = [closing], args = [[]]
  for (let index = start + 1; index < list.length; index++) {
    const item = list[index], value = item.value
    if (value === stack.at(-1)) {
      stack.pop()
      if (!stack.length) return {args, end: index}
    } else if (closeFor[value]) stack.push(closeFor[value])
    if (value === ',' && stack.length === 1) args.push([])
    else args.at(-1).push(item)
  }
  throw Error('Unclosed source group near offset ' + list[start].at)
}
function table(path, marker) {
  const start = read(path).indexOf(marker)
  assert(start >= 0, path + ' missing ' + marker)
  const list = tokens(path, start + marker.length - 1)
  return parts(list, 0).args.filter(arg => arg.length).map(([first, second, ...rest]) => {
    if (first.value === 'async' && rest[0]?.value === '(') return {key: second.value, first, value: rest}
    const key = unquote(first.value) ?? first.value
    assert([':', '(', '='].includes(second?.value), path + ' unexpected table key ' + key)
    return {key, first, value: rest}
  })
}
const settingKeys = sorted(table(gov, 'export const settings={').map(row => row.key))
const workerKeys = sorted(table(worker, 'const doors={').map(row => row.key))

const records = work(/^[VG]\d\d[a-z]?\.jsonl$/)
const additions = work(/^A\d\d\.jsonl$/)
const firstJudge = work(/^C\d\d\.jsonl$/)
const commandAudit = new Map(work(/^audit-c\d?\.jsonl$/).map(row => [row.id, row]))
const decisions = new Map(additions.filter(row => row.reconcile).map(row => [row.id, row]))
const aliases = new Map(additions.flatMap(row => (row.merge_ids ?? []).map(id => [id, row.id])))
const canonical = id => aliases.get(id) ?? id
const exclusions = {
  'not-an-option': 'The source does not expose this as an option.',
  'fixture-only': 'Available only to a test fixture.',
  'not-found': 'The audit could not locate a matching implementation.',
  'resident-action': 'The resident selects this action through its own controller.',
  'viewer-command': 'This action belongs to the viewer or audience.',
  internal: 'This is internal implementation or transport plumbing.'
}
const groupOf = kind => kind === 'option' ? 'options' : kind === 'read-only' ? 'readouts'
  : ['command', 'owner-command'].includes(kind) ? 'commands' : 'excluded'

const defaultScopes = {server: 'device', browser: 'window', 'paired game screen': 'stage',
  'panel instance': 'window', 'saved sound': 'world', room: 'world', 'world initialization': 'world',
  'score part or performance': 'world', 'block design': 'world', 'desktop profile': 'device',
  'built device part': 'device', 'score voice': 'world', 'desktop profile and app': 'device', 'selected Linux computer': 'device'}
function timing(value) {
  if (applyValues.has(value)) return value
  if (/restart|initialization|on (open|startup)|created|on world creation/i.test(value ?? '')) return 'restart'
  if (/reload/i.test(value ?? '')) return 'reload'
  if (/next|subsequent|when .*tick/i.test(value ?? '')) return 'next tick'
  if (/\blive\b|immediately/i.test(value ?? '')) return 'live'
  return unknown
}

function refPath(path) {
  if (existsSync(join(root, path))) return path
  if (existsSync(join(root, 'egg', path))) return 'egg/' + path
  if (existsSync(join(root, 'egg/web', path))) return 'egg/web/' + path
  return path
}
const referencePattern = /(?<![\w/.-])((?:(?:[\w.-]+)\/)*[\w.-]+\.(?:js|mjs|py|json|html|css|md|cmd|ps1)):(\d+(?:[-–?]\d+)?|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/gi
const normalizeRefs = value => typeof value === 'string' ? value.replace(referencePattern, (_, path, symbol) =>
  refPath(path) + ':' + symbol.replace(/(?<=\d)[–?](?=\d)/, '-'))
  : Array.isArray(value) ? value.map(normalizeRefs)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeRefs(item)])) : value

function messageNames(value) {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? [value[0]] : []
  if (value && typeof value === 'object') return typeof value.type === 'string' ? [value.type] : []
  if (typeof value !== 'string') return []
  const apis = [...value.matchAll(/\/api\/[\w-]+/g)].map(match => match[0])
  const prefixed = value.replace(/^.*?→\s*(Stage|Studio|Director)\s+/, '')
  const primary = /^(?:Paired (?:Control|path): |Director sends )?(?:\[\s*["']|["'])?([A-Za-z][\w.-]*)(?=["']|\s*[,(\[{]|\s|$)/.exec(prefixed)?.[1]
  return sorted([...apis, ...(primary && primary !== unknown ? [primary] : [])])
}
function riskFor(row, group, route) {
  if (row.risk) return row.risk
  if (group === 'readouts' || group === 'options' && route === 'none') return 'none'
  const effect = [row.id, row.label, row.effect].join(' ')
  if (group === 'commands' && /\b(delete|erase|reset|drop|overwrite|clear|remove|discard)\b/i.test(effect) &&
      !/undoable|reversible/i.test(String(row.undo).replace(/not undoable|irreversible/gi, '')) &&
      !/camera|release|drop (the |an? )?held|drop request|flag/i.test(effect)) return 'destructive'
  if (/^(reversible|undoable|restore (the )?previous)\b/i.test(row.undo ?? '')) return 'reversible'
  if (group === 'commands' && /\b(read|inspect|show|preview|view|list|open|copy|focus|zoom|look)\b/i.test(row.label ?? '')) return 'none'
  return 'consequential'
}
function merge(left, right) {
  const merged = {...left}
  for (const [key, value] of Object.entries(right)) {
    if (value !== null && value !== undefined && (value !== unknown || merged[key] == null)) merged[key] = value
  }
  for (const key of ['aliases', 'sources', 'storage_keys', 'message_types']) {
    merged[key] = sorted([...(left[key] ?? []), ...(right[key] ?? [])])
  }
  return merged
}
const collected = new Map()
const primaryIds = new Set()
function add(raw) {
  if (!raw.id || raw.covered_by) return
  const id = canonical(raw.id)
  const existing = collected.get(id) ?? {}
  const row = {...raw, id, aliases: sorted([...(raw.aliases ?? []), ...(raw.id !== id ? [raw.id] : []),
    ...(raw.old_id && raw.old_id !== id ? [raw.old_id] : [])])}
  // Alias records contribute evidence and fill gaps. The record for the chosen
  // ID takes precedence over labels, wire data and operations from its aliases.
  if (raw.id === id) primaryIds.add(id)
  const merged = raw.id !== id && primaryIds.has(id) ? merge(row, existing) : merge(existing, row)
  collected.set(id, merged)
}
for (const row of records) add(row)
for (const row of firstJudge) {
  const audit = commandAudit.get(row.id)
  const decision = decisions.get(row.id)
  if (!audit) failures.push('Missing second command verdict for ' + row.id)
  if (audit && audit.kind !== row.kind && !decision) failures.push('Unresolved command kind disagreement for ' + row.id)
  const kind = decision?.kind ?? audit?.kind ?? row.kind
  add({...row, kind, handler: audit?.handler ?? row.handler, permission: audit?.who_may ?? row.permission,
    undo: audit?.undo ?? row.undo, arguments: audit?.arguments ?? row.arguments,
    reason: audit?.reason, sources: row.sources ?? []})
}
for (const row of additions) add(row)
for (const row of [...legacyRecords, ...extraRecords]) add(row)
for (const [id, audit] of commandAudit) {
  const row = collected.get(canonical(id))
  if (!row) continue
  const {handler, who_may: permission, undo, arguments: args, reason} = audit
  row.command_verdicts ??= {}
  row.command_verdicts[id] = {handler, permission, undo, arguments: args, reason}
  if (row.id === id) Object.assign(row, {handler, permission, undo, arguments: args})
}

const catalog = Object.fromEntries(order.map(group => [group, []]))
const routeScope = key => key === 'speed' ? 'world.sim' : 'world.settings'
const noHudWrite = /resident('s own| choice| only| action| decides)|fixture.only|not exposed|no (owner|host|hud) (control|writer|setting)|resident authority/i
for (const row of [...collected.values()].sort((a, b) => compare(a.id, b.id))) {
  const kind = row.kind === 'command' && noHudWrite.test(String(row.permission)) ? 'resident-action' : row.kind
  const group = groupOf(kind)
  const setting = row.setting_key ?? /^settings\.([^.]+)/.exec(row.id)?.[1]
  const allowlisted = settingKeys.includes(setting)
  const messageTypes = sorted([...messageNames(row.message), ...(row.message_types ?? [])])
  const scope = scopes.has(row.scope) ? row.scope : defaultScopes[row.scope] ?? unknown
  const messageRoute = messageTypes.find(name => workerKeys.includes(name) || name.startsWith('/api/'))
  const pageOwner = row.page_owner ?? (scope === 'window' && row.owner && row.owner !== unknown
    ? row.owner.split(':')[0].split('/').at(-1).replace(/\.js$/, '') : null)
  const route = group !== 'options' ? row.route ?? 'none' : row.route ?? (
    setting === 'wishes' || noHudWrite.test(String(row.permission)) ? 'none'
      : allowlisted ? 'settings.apply:' + routeScope(setting)
        : row.id.startsWith('sky.') ? 'settings.apply:world.sky'
          : ['world.paused', 'world.pause'].includes(row.id) ? 'settings.apply:world.sim'
            : messageRoute ? 'command:' + messageRoute : pageOwner ? 'page:' + pageOwner : 'none')
  const effect = row.effect ?? unknown
  const aliasesForRow = sorted((row.aliases ?? []).filter(alias => alias !== row.id))
  const metadata = group === 'options' ? decorateOption(row, route) : {...patch[row.id]}
  const risk = riskFor({...row, ...metadata}, group, route)
  const common = {...row, kind, aliases: aliasesForRow, scope, effect, risk, route,
    sources: sorted([...(row.sources ?? []), ...(row.at ? [row.at] : [])]),
    message_types: messageTypes.filter(type => workerKeys.includes(type) || type.startsWith('/')), ...metadata}
  if (group === 'options' || group === 'readouts') {
    common.apply = group === 'readouts' ? 'read-only' : timing(metadata.apply ?? row.apply)
    if (row.apply && row.apply !== common.apply) common.apply_detail = row.apply
    if (allowlisted) common.setting_key = setting
  }
  if (group === 'commands') {
    common.handler = row.handler ?? row.owner
    common.trigger = row.trigger ?? row.menu_path
  }
  if (group === 'excluded') common.reason = row.reason ?? (kind !== row.kind ? exclusions[kind] : row.note) ?? exclusions[kind] ?? unknown
  const entry = fill(common, schema[group])
  for (const key of ['aliases', 'sources', 'effect', 'scope', 'menu_path', 'storage_keys', 'message_types',
    'setting_key', 'transaction_key', 'apply_detail', 'dynamic', 'command_verdicts', 'impact', 'note', 'translation_key', 'studio_labels', 'max_exclusive']) {
    if (!Object.hasOwn(entry, key) && common[key] !== undefined && (!Array.isArray(common[key]) || common[key].length || key === 'aliases')) {
      entry[key] = common[key]
    }
  }
  if (group === 'excluded' && row.message) entry.message = row.message
  catalog[group].push(normalizeRefs(entry))
}

const labelAudit = reconcileStudioLabels(catalog, studioLabels(new URL('../../', import.meta.url)))
catalog.readouts = catalog.readouts.map(row => ({...fill(row, schema.readouts), ...row}))

const entryById = new Map()
for (const group of order) {
  for (const entry of catalog[group]) {
    if (entryById.has(entry.id)) failures.push('Duplicate id ' + entry.id)
    entryById.set(entry.id, {entry, group})
    for (const field of schema[group].split(' ')) if (entry[field] === undefined) failures.push(entry.id + ' missing ' + field)
    if (group === 'excluded' && (!entry.reason || entry.reason === unknown)) failures.push(entry.id + ' missing exclusion reason')
    if (group !== 'excluded' && !risks.has(entry.risk)) failures.push(entry.id + ' invalid risk ' + entry.risk)
    if (group === 'options' && !scopes.has(entry.scope)) failures.push(entry.id + ' invalid option scope ' + entry.scope)
    if (group === 'options' && !/^(?:none|(?:page|command|settings\.apply):\S+)$/.test(entry.route)) failures.push(entry.id + ' invalid write route ' + entry.route)
    if (group === 'options' && entry.route.startsWith('command:') && !entry.message_types?.includes(entry.route.slice(8))) {
      failures.push(entry.id + ' command route does not match its message')
    }
    if (group === 'options' && entry.route.startsWith('settings.apply:')) {
      const route = entry.route.slice('settings.apply:'.length)
      const permitted = route === 'world.sky' ? ['hour', 'rate', 'sync', 'weather', 'stay', 'lights'].includes(entry.transaction_key)
        : route === 'world.sim' && entry.transaction_key === 'paused' || settingKeys.includes(entry.setting_key) && route === routeScope(entry.setting_key)
      if (!permitted) failures.push(entry.id + ' invalid settings.apply route for ' + (entry.setting_key ?? entry.transaction_key ?? unknown))
    }
  }
}
for (const row of records.filter(row => row.covered_by)) {
  if (!entryById.has(canonical(row.covered_by))) failures.push('Dangling covered_by ' + row.covered_by + ' at ' + row.at)
}

function referenceExists(path, target) {
  if (!existsSync(join(root, path))) return false
  const content = read(path)
  if (/^\d/.test(target)) {
    const first = Number(target.split('-')[0]), last = Number(target.split('-').at(-1))
    return 0 < first && first <= last && last <= content.split('\n').length - Number(content.endsWith('\n'))
  }
  return target.split('.').every(part => new RegExp('(?<![\\w$])' + part.replace(/\$/g, '\\$') + '(?![\\w$])').test(content))
}
function references(value) {
  if (typeof value === 'string') return [...value.matchAll(referencePattern)].map(([, path, target]) => path + ':' + target)
  if (Array.isArray(value)) return value.flatMap(references)
  if (value && typeof value === 'object') return Object.values(value).flatMap(references)
  return []
}

const sourcePlaces = files('docs/hud/reconcile', /^shard-\d\d\.jsonl$/).flatMap(jsonl)
const placeKey = row => [row.family, row.ordinal, row.at, row.token].join('|')
const sourceAudit = new Map(work(/^audit-[1-5]\.jsonl$/).map(row => [placeKey(row), row]))
const placesByKey = new Map(sourcePlaces.map(row => [placeKey(row), row]))
if (sourcePlaces.length !== 1637 || placesByKey.size !== sourcePlaces.length) failures.push('Expected 1,637 unique source places')
for (const key of sourceAudit.keys()) if (!placesByKey.has(key)) failures.push('Source audit has no corresponding place ' + key)
const placeBuckets = {'option': 0, 'command': 0, 'resident action': 0, 'constant': 0, 'ordinary code': 0, 'developer-only': 0}
const residentEvidence = new Set(catalog.excluded.filter(row => row.kind === 'resident-action').flatMap(row => [
  ...row.sources ?? [], ...references(row.message)
]))
for (const place of sourcePlaces) {
  const judge = sourceAudit.get(placeKey(place)) ?? place
  if (place.kind === 'plain' && judge === place) failures.push('Ordinary source place was not audited ' + placeKey(place))
  const linked = entryById.get(canonical(place.id))
  const location = normalizeRefs(place.at)
  const resident = linked?.entry.kind === 'resident-action' || residentEvidence.has(location)
    || /\bresident(?:'s|’s)? (?:computer|action|ability|decision|turn|command|program|move)/i.test(judge.reason ?? '')
  const bucket = {plain: 'ordinary code', dev: 'developer-only', constant: 'constant',
    option: 'option', 'new-option': 'option', existing: 'option', command: resident ? 'resident action' : 'command'}[judge.kind]
  if (bucket) placeBuckets[bucket]++
  else failures.push('Unrecognized source verdict ' + judge.kind + ' at ' + placeKey(place))
}

const checks = []
function coverage(name, universe, accounted) {
  const items = sorted(universe)
  const missing = items.filter(item => !accounted(item))
  checks.push({name, covered: items.length - missing.length, total: items.length, missing})
  failures.push(...missing.map(item => name + ' missing ' + item))
}

const refList = catalogEntries().flatMap(entry => references(entry).map(ref => [entry.id, ref]))
coverage('Source references', refList.map(([, ref]) => ref), ref => {
  const [path, target] = ref.split(':')
  return referenceExists(path, target)
})
const allowedOptions = new Set(catalog.options.filter(entry => entry.id === 'settings.' + entry.setting_key ||
  entry.aliases.includes('settings.' + entry.setting_key)).map(entry => entry.setting_key))
coverage('God settings allowlist', settingKeys, key => allowedOptions.has(key))

function storageInventory() {
  const discovered = new Set()
  const sites = new Map()
  const record = (key, at) => {
    discovered.add(key)
    if (!sites.has(key)) sites.set(key, new Set())
    sites.get(key).add(at)
  }
  const pages = files('egg/web', /\.(?:html|js)$/, true).filter(path => !path.includes('/vendor/'))
  for (const path of pages) {
    const content = read(path)
    if (!/\b(?:local|session)Storage\b/.test(content)) continue
    const storageAliases = ['localStorage', 'sessionStorage', ...[...content.matchAll(/\b(\w+)\s*\?\?=\s*globalThis\.localStorage/g)].map(match => match[1])]
    const aliasesPattern = storageAliases.join('|')
    const pattern = new RegExp('(?:\\b(?:box|\\$box)\\(\\s*(?:local|session)Storage\\s*,\\s*|\\b(?:' + aliasesPattern + ')(?:\\?\\.)?\\.?(?:getItem|setItem|removeItem)\\(\\s*)(stepPreference\\(\\s*["\x27][^"\x27]+["\x27]\\s*\\)|["\x27][^"\x27]+["\x27]|[\\w$]+)', 'g')
    for (const match of content.matchAll(pattern)) {
      const expression = match[1], at = path + ':' + lineAt(path, match.index)
      const windowName = /^stepPreference\(\s*(['"])(studio|screen)\1\s*\)$/.exec(expression)?.[2]
      const key = windowName ? stepPreference(windowName) : unquote(expression) ?? [...content.matchAll(new RegExp('\\b' + expression + '\\s*=\\s*([\x27"][^\x27"]+[\x27"])', 'g'))].map(m => unquote(m[1]))[0]
      record(key ?? 'unresolved:' + at + ':' + expression, at)
    }
  }
  const schemaSource = 'egg/web/public-schema.js'
  const match = /^\s*"preferences":(\{[^\n]+\}),?$/m.exec(read(schemaSource))
  assert(match, 'Missing public preferences schema')
  const prefs = JSON.parse(match[1])
  for (const key of [...Object.keys(prefs).filter(key => key !== '$'), ...prefs.$.split(' ')]) record('egg.' + key, schemaSource)
  for (const field of Object.keys(prefs.graphics)) record('egg.graphics.' + field, schemaSource)
  for (const row of table(graphics, 'const fields={')) record('egg.graphics.' + row.key, graphics)
  const control = 'egg/web/control-app.js'
  for (const [, key] of read(control).matchAll(/\b(draft|prefs|texts|place|seen):/g)) record('egg-control.' + key, control)
  const controlVolumes = literalArray(control, /const volumeKeys=(\[[^\n]+\])/)
  const controlFilter = literalArray(control, /\.filter\(\(\[k\]\)=>!(\[[^\]]+\])\.includes\(k\)\)/)
  for (const {key} of table(control, 'const defaults={')) {
    if (![...controlVolumes, ...controlFilter].includes(key)) record('egg-control.prefs.' + key, control)
  }
  return {discovered, sites}
}
const storage = storageInventory()
const storageEntries = new Set([...catalog.options, ...catalog.excluded].flatMap(entry => entry.storage_keys ?? []))
coverage('Browser storage and preference keys', storage.discovered, key => storageEntries.has(key))

const dynamic = new Map()
function dynamicSite(path, at, subject, expression) {
  const loc = path + ':' + lineAt(path, at)
  const description = loc + ' ' + subject + ' ' + expression
  const key = dynamic.has(description)
    ? description + ' (column ' + (at - read(path).lastIndexOf('\n', at - 1)) + ')'
    : description
  dynamic.set(key, {key, loc, subject, expression})
}
function sentTypes() {
  const out = new Set()
  const pageNames = /^(?:app|control-app|screen-app|panels|.*panel)\.js$/i
  for (const path of files('egg/web', pageNames)) {
    const list = tokens(path)
    const content = read(path)
    for (let index = 0; index < list.length - 2; index++) {
      const token = list[index]
      if (token.value !== 'send' || list[index + 1].value !== '(') continue
      const before = list[index - 1]?.value, receiver = list[index - 2]?.value
      if ((before === '.' || before === '?.') && !['room', 'gate'].includes(receiver)) continue
      if (before === 'function') continue
      const {args, end} = parts(list, index + 1)
      if (['=>', '{'].includes(list[end + 1]?.value)) continue
      if (!args[0].length) continue
      const first = args[0][0], last = args[0].at(-1)
      const value = unquote(first.value)
      // These panel-local helpers accept an operation, not a wire message.
      const helper = before !== '.' && before !== '?.' && ['animalpanel.js', 'stagepanel.js', 'arenaPanel.js', 'director-panel.js'].some(name => path.endsWith('/' + name))
      if (value && args[0].length === 1 && !helper) out.add(value)
      else if (value && args[0].length === 1) continue
      else dynamicSite(path, first.at, 'send', content.slice(first.at, last.at + last.value.length))
      if (value === 'setting' && args[1]?.length && !unquote(args[1][0].value)) {
        const key = args[1][0], tail = args[1].at(-1)
        dynamicSite(path, key.at, 'setting key', content.slice(key.at, tail.at + tail.value.length))
      }
    }
  }
  return out
}
const pageSendTypes = sentTypes()
const ownerTypes = new Set(pageSendTypes)
const httpTables = new Map()
function pythonRoutes() {
  const routes = new Set()
  const code = read(server)
  for (const marker of ['\nAPI = {', '\nHOST_API = {']) {
    const start = code.indexOf(marker)
    assert(start >= 0, 'Missing Python route table ' + marker.trim())
    const end = code.indexOf('}', start)
    const keys = [...code.slice(start, end).matchAll(/["']([\w-]+)["']\s*:/g)].map(([, key]) => '/api/' + key)
    httpTables.set(marker.trim().split(' ')[0], sorted(keys))
    for (const key of keys) routes.add(key)
  }
  for (const [match] of code.matchAll(/['"]\/(?:api\/[\w-]+|voice\/|pc\/|made\/|push|__ln_\{who\}\.glb)['"]/g)) routes.add(match.slice(1, -1))
  for (const [, name] of code.matchAll(/\bname\s*==\s*["']([\w-]+)["']/g)) routes.add('/api/' + name)
  for (const [, kind] of read(runtime).matchAll(/\b(?:push\(|command\[0\]\s*==\s*|\[)["'](model|deliver|attach|detach|releaseControls|sentence|thought)["']/g)) routes.add(kind)
  return routes
}
for (const route of pythonRoutes()) ownerTypes.add(route)
const messageEntries = new Set([...catalog.options, ...catalog.commands, ...catalog.excluded].flatMap(entry => entry.message_types ?? []))
coverage('Owner sends and Python routes', ownerTypes, type => messageEntries.has(type))
coverage('Worker message handlers', workerKeys, type => messageEntries.has(type))

function scanComputedDispatch() {
  const patterns = [
    [gov, /\b(?:s\.settings|settings)\[([A-Za-z_$]\w*)\]/g, 'setting key'],
    [worker, /\bdoors\[([A-Za-z_$]\w*)\]/g, 'worker dispatch'],
    ['egg/web/remote.js', /(?<!function )\b(?:transmit|socket\.send)\((args|JSON\.stringify\(args\))\)/g, 'transport dispatch'],
    ['egg/web/remote.js', /\bfetch\('\/api\/'\+(path)(?=[,+])/g, 'HTTP route'],
    ['egg/web/remote.js', /\b(?:deliver|deliverWithId)\((?:crypto\.randomUUID\(\),)?(\.\.\.args)\)/g, 'receipt dispatch'],
    ['egg/web/screen-gate.js', /\broom\.send\((kind)/g, 'transport dispatch'],
    ['egg/web/screen-gate.js', /\broom\.api\((path),/g, 'HTTP route'],
    ['egg/web/app.js', /\boriginalSend\((\.\.\.args)/g, 'transport dispatch'],
    ['egg/web/app.js', /\broom\.api\((\.\.\.a)\)/g, 'HTTP route'],
    ['egg/web/control-app.js', /\bask\((type),(?!data=)/g, 'paired message'],
    ['egg/web/control-talk.js', /\br\.(?:send|deliver|deliverWithId)\((?:receipts\[channel\],)?(\.\.\.args)/g, 'spoken delivery'],
    ['egg/web/control-talk.js', /\b(?:original\.apply\(room,(args|command)|room\.deliver\((\.\.\.command))/g, 'order dispatch'],
    ['egg/web/control-talk.js', /\broom\(\)\.api\((\.\.\.args)\)/g, 'HTTP route'],
    ['egg/web/screen-link.js', /\bon\[(m\.type)\]/g, 'paired receive'],
    ['egg/web/screen-link.js', /\bchannel\.postMessage\((m|\{v:1,from:side,id,type,data\})\)/g, 'paired transport'],
    ['egg/web/worker.js', /\bsocket\.send\((audience\+[^\n;]+)\)/g, 'audience dispatch'],
    ['egg/web/stagepanel.js', /\broom\.send\('stage',\s*([\w$]+)/g, 'stage operation'],
    ['egg/web/stagepanel.js', /\bcommand\(((?:'save'|'delete')\+type|type\.toLowerCase\(\)|op),/g, 'stage operation'],
    ['egg/web/stagepanel.js', /\bcommand\('set',\{\[([a-z]+)\]/g, 'stage settings key'],
    ['egg/web/stagepanel.js', /\broom\.api\('stage',\{(op),/g, 'server stage operation'],
    ['egg/web/workshop.js', /\broom\.send\((\.\.\.args)\)/g, 'transport dispatch'],
    ['egg/web/animalpanel.js', /\broom\.send\('animals',\{(action)(?=[,}])/g, 'animal operation'],
    ['egg/web/arenaPanel.js', /\broom\.send\('arena',\{(op)(?=[,}])/g, 'arena operation'],
    ['egg/web/benchpanel.js', /\b(op:'set',id:selected\(\),key:param\.value)/g, 'workshop settings key'],
    ['egg/web/panels.js', /\b(?:p\[([\w$]+)\]\s*=|send\('resident',\s*([\w$]+))/g, 'panel key'],
    ['egg/web/panels.js', /\broom\.deliver\((\.\.\.args)/g, 'transport dispatch'],
    ['egg/web/panels.js', /\broom\.api\('limits',\{[^\n]+,\[([a-z]+)\]/g, 'limit setting key'],
    ['egg/web/graphics.js', /\bprefs\.graphics\s*=.*?\[([\w$]+)\]/g, 'graphics key'],
    ['egg/web/screen-app.js', /\bprefs\[([\w$]+)\]\s*=/g, 'preference key'],
    ['egg/web/control-app.js', /\b(?:store\.prefs|prefs)\[([\w$]+)\]\s*=/g, 'preference key'],
    [runtime, /\b(?:worker|conn)\.send\((packet)\)|audience, body = (packet\[:1\])/g, 'relay dispatch'],
    [server, /\b(API|HOST_API)\.get\(name\)|\bHOST_API\[name\]/g, 'HTTP dispatch']
  ]
  for (const [path, pattern, subject] of patterns) {
    for (const match of read(path).matchAll(pattern)) dynamicSite(path, match.index, subject, match[1] ?? match[2] ?? match[0])
  }
}
scanComputedDispatch()
const dynamicNotes = new Map(additions.flatMap(row => (row.dynamic ?? []).map(site => [site.site, site])))
// A site stays the same site when only its line moved (a merge, a new line above it): notes are matched to the
// discovered sites by file, subject and expression, in file order. A changed count is a real change and stays a failure.
const siteParts = key => {
  const match = /^(.+?):(\d+) (.*?)(?: \(column (\d+)\))?$/s.exec(key)
  return match && {group: match[1] + ' ' + match[3], line: +match[2], column: +(match[4] ?? 0)}
}
const siteName = key => { const parts = siteParts(key); return parts ? parts.group : key }
// Lines compare as numbers: as text, 1000 comes before 999 and a moved line would reorder the report.
const inFile = (a, b) => a.line - b.line || a.column - b.column
{
  const groups = new Map(), moved = new Map()
  const put = (key, side) => {
    const parts = siteParts(key)
    if (!parts) return
    if (!groups.has(parts.group)) groups.set(parts.group, {found: [], noted: []})
    groups.get(parts.group)[side].push({key, ...parts})
  }
  for (const key of dynamic.keys()) put(key, 'found')
  for (const key of dynamicNotes.keys()) put(key, 'noted')
  for (const group of groups.values()) {
    if (group.found.length !== group.noted.length) continue
    group.found.sort(inFile); group.noted.sort(inFile)
    group.noted.forEach((note, index) => { if (note.key !== group.found[index].key) moved.set(note.key, group.found[index].key) })
  }
  const aligned = [...dynamicNotes].map(([key, site]) => moved.has(key) ? [moved.get(key), {...site, site: moved.get(key)}] : [key, site])
  dynamicNotes.clear()
  for (const [key, site] of aligned) dynamicNotes.set(key, site)
}
function literalArray(path, expression) {
  const match = expression.exec(read(path))
  assert(match, 'Missing source domain ' + expression + ' at ' + path)
  return sorted([...match[1].matchAll(/['"]([\w.-]+)['"]/g)].map(([, value]) => value))
}
const windowDenied = literalArray(runtime, /command\[0\] in (\([^)\n]+\))/)
const workshop = 'egg/web/workshop.js'
const dynamicValues = {
  worker: workerKeys,
  settings: settingKeys,
  owner: workerKeys.filter(kind => !windowDenied.includes(kind)),
  stage: literalArray('egg/web/screen-gate.js', /const kinds=(\[[^\n]+\])/),
  delivery: literalArray(worker, /if\(!(\['chat','stop','phone'[^\]]+\])\.includes\(kind\)\)/),
  panelSettings: sorted([...read('egg/web/panels.js').matchAll(/\bset\('(\w+)',/g)].map(([, key]) => key)),
  panel: sorted([...read('egg/web/panels.js').matchAll(/\bsend\('(\w+)'(?:,|\))/g)].map(([, key]) => key)
    .filter(key => workerKeys.includes(key)).concat(['direct', 'task'])),
  panelHttp: sorted(files('egg/web', /\.js$/).filter(path => path !== worker)
    .flatMap(path => [...read(path).matchAll(/\b(?:(?:app\.)?room|r|c)\??\.api\('([\w-]+)'/g)].map(([, key]) => '/api/' + key))
    .concat(['/api/listen', '/api/listening', '/api/blackbox-view'])),
  controlVolumes: literalArray('egg/web/control-app.js', /const volumeKeys=(\[[^\n]+\])/),
  screenVolumes: literalArray('egg/web/screen-app.js', /const volumes=(\[[^\n]+\])/),
  paired: table('egg/web/screen-link.js', 'const dirs={').map(row => row.key).sort(compare),
  pairedRequest: literalArray('egg/web/screen-link.js', /const askTypes=(\[[^\n]+\])/),
  graphicsKeys: table(graphics, 'const fields={').map(row => row.key).concat(['auto', 'detail']).sort(compare),
  graphicsPresets: table(graphics, 'export const steps={').map(row => row.key).sort(compare),
  workshopKeys: table('egg/web/machineKit.js', 'export const settings={').map(row => row.key).sort(compare),
  workshopOps: sorted(['sheet', 'profile', ...['common', 'noActions', 'effects', 'shapeOps', 'assemblyOps', 'transform']
    .flatMap(name => literalArray(workshop, new RegExp('const ' + name + '=(\\[[^\\n]+\\])')))]),
  ...Object.fromEntries(httpTables)
}
for (const type of dynamicValues.stage) {
  if (!messageEntries.has(type)) failures.push('Stage message missing ' + type)
}
for (const key of dynamicValues.panelSettings) {
  if (!allowedOptions.has(key)) failures.push('Panel setting missing ' + key)
}
const valuesAt = site => Array.isArray(site?.values) ? site.values : dynamicValues[site?.values]
coverage('Dynamic message and setting dispatch', dynamic.keys(), key => {
  const site = dynamicNotes.get(key)
  return valuesAt(site)?.length > 0 && typeof site.reason === 'string' && site.reason.length > 0
})
for (const key of dynamicNotes.keys()) if (!dynamic.has(key)) failures.push('Stale dynamic dispatch inventory ' + key)

function catalogEntries() {
  return order.flatMap(group => catalog[group])
}
function counts(entries, key) {
  const totals = new Map()
  for (const entry of entries) {
    const value = entry[key] ?? unknown
    totals.set(value, (totals.get(value) ?? 0) + 1)
  }
  return [...totals].sort(([a], [b]) => compare(a, b)).map(([value, count]) => '- ' + value + ' — ' + count)
}
function unknownFields() {
  const fields = new Map()
  function visit(id, value, key) {
    if (value === unknown) {
      if (!fields.has(key)) fields.set(key, new Set())
      fields.get(key).add(id)
    } else if (Array.isArray(value)) {
      value.forEach(child => visit(id, child, key + '[]'))
    } else if (value && typeof value === 'object') {
      for (const [part, child] of Object.entries(value)) visit(id, child, key ? key + '.' + part : part)
    }
  }
  for (const row of catalogEntries()) visit(row.id, row, '')
  return [...fields].sort(([a], [b]) => compare(a, b)).flatMap(([field, ids]) =>
    ['### ' + field + ' (' + ids.size + ')', '', [...ids].sort(compare).map(id => '`' + id + '`').join(', '), ''])
}
function report() {
  const highRisk = catalog.commands.filter(entry => ['consequential', 'destructive'].includes(entry.risk))
  const writable = catalog.options.filter(entry => entry.route !== 'none').length
  return ['# HUD catalogue coverage', '', 'Generated by `tools/hud/build-catalog.mjs`.', '',
    ...checks.flatMap(({name, covered, total, missing}) => [
      '- **' + name + '** — covered ' + covered + ' of ' + total + '.',
      ...(missing.length ? missing.map(item => '  - Missing `' + item + '`') : ['  - Missing entries: none.'])
    ]),
    '- **Studio control labels** — ' + labelAudit.labels + ' labels at ' + labelAudit.sites +
      ' source sites inspected.', '',
    '## Source places', '', ...Object.entries(placeBuckets).map(([kind, count]) => '- ' + kind + ' — ' + count),
    '- Total — ' + Object.values(placeBuckets).reduce((sum, count) => sum + count, 0), '',
    '## Catalogue totals', '', ...order.map(group => '- ' + group + ' — ' + catalog[group].length),
    '- Options with a declared write route — ' + writable + ' of ' + catalog.options.length,
    '- Source coverage and listed effect probes are static evidence. Effect probes were not executed by this builder.', '',
    '## Categories', '', ...counts(catalogEntries(), 'category'), '',
    '## Routes', '', ...counts([...catalog.options, ...catalog.readouts], 'route'), '',
    '## Risk', '', ...counts([...catalog.options, ...catalog.commands, ...catalog.readouts], 'risk'), '',
    '## Consequential and destructive commands', '', ...highRisk.map(entry => '- `' + entry.id + '` — ' + entry.risk + ' — ' + entry.effect), '',
    '## Dynamic dispatch domains', '', ...[...dynamic.keys()].sort((a, b) => compare(siteName(a), siteName(b)) ||
      (siteParts(a) && siteParts(b) ? inFile(siteParts(a), siteParts(b)) : compare(a, b))).flatMap(key => {
      const site = dynamicNotes.get(key) // written without the line, so the file does not go stale when a line moves
      return site ? ['- `' + siteName(key) + '` — ' + site.reason, '  - Values: ' + valuesAt(site)?.join(', ')] : []
    }), '',
    '## Unknown fields', '', ...unknownFields()].join('\n') + '\n'
}

const runtimeFields = 'id label category menu_path aliases scope type unit min max step choices default route risk apply permission effect'
const hud = Object.fromEntries(order.slice(0, 3).map(group => [group, catalog[group].map(row => {
  const fields = fill({...row, route: row.route ?? (row.message_types?.length === 1 ? 'command:' + row.message_types[0] : 'none')}, runtimeFields)
  if (!Array.isArray(fields.aliases)) fields.aliases = []
  for (const key of ['category', 'menu_path', 'effect', 'unit', 'min', 'max', 'step', 'choices', 'default', 'apply']) {
    if (fields[key] === unknown) fields[key] = null
  }
  for (const key of ['impact', 'note', 'translation_key', 'studio_labels', 'max_exclusive', 'place']) {
    if (Object.hasOwn(row, key) && row[key] !== unknown) fields[key] = row[key]
  }
  return fields
})]))
const pretty = data => JSON.stringify(data, null, 2) + '\n'
const outputs = {
  'docs/hud/catalog.json': pretty(catalog),
  'docs/hud/COVERAGE.md': report(),
  'egg/web/hud/catalog.json': JSON.stringify(hud) + '\n'
}
for (const [path, output] of Object.entries(outputs)) {
  if (!checkOnly) writeFileSync(join(root, path), output)
  else if (!existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n') !== output) failures.push(path + ' is out of date')
}
export const result = {checks, counts: Object.fromEntries(order.map(group => [group, catalog[group].length])),
  settingKeys, failures: sorted(failures)}
for (const check of checks) console.log(check.name + ': covered ' + check.covered + ' of ' + check.total)
console.log('Studio control labels: ' + labelAudit.labels + ' at ' + labelAudit.sites + ' source sites inspected')
if (process.argv.includes('--json')) console.log(JSON.stringify(result))
if (failures.length) {
  for (const failure of sorted(failures)) console.error(failure)
  process.exitCode = 1
}

