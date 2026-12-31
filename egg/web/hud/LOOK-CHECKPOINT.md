# Studio HUD look pass

## LOOK-5 checkpoint

- Objective — Give the default Studio dock a usable edge slot and enlarge the compact band.
- Decisions — Reuse the wide edge placement helper. Show the inspector handle while the middle-width dock is open. Honor the 45% cap when a short world cannot fit 240 px.
- Changed files — `index.js`, `instruments.js`, `dock-style.js` and the look, dock and mutation fixtures.
- Verification — Default dock 364 × 542 in the 854 × 703 world. Existing wide dock 364 × 595. Compact heights 212, 299 and 122 px. All requested per-file tests passed. Each of the ten direct mutation cases produced one test failure.
- Open — Browser text wrapping and rendered geometry still need a visual check. The 122 px band cannot show three 40 px result rows alongside its header within the 45% cap.

Goal — readable telemetry in the owner’s Studio on day0/hud-look at 591f428.
Scope — HUD style, spatial labels, instruments, evidence, readings, inspector, diagnostics, two integration files and three tests. No dock or catalogue edits.
Decisions — no extra capture because Studio lacks a 256 × 144 eye-only render. Missing world tick stays unmeasured. Stale after 2.5 s without a publication.
Verification — 75 named tests passed, one proof comparison failed and the separate catalogue script failed. Both checks passed with their Markdown inputs normalized to LF in memory. Checkout documents are CRLF.
Next — judge actual rendering, text flow, control clearance and focus in the isolated Studio. This task permitted only Node fixtures.

<details>
<summary>Every integration change against 591f428, with old and new line numbers</summary>

```diff
diff --git a/egg/web/app.js b/egg/web/app.js
index 4743ea1..5f245b2 100644
--- a/egg/web/app.js
+++ b/egg/web/app.js
@@ -1010 +1010 @@
-  if(!prefs.tags&&s.show)s={...s,show:{...s.show,names:false}}
+  if(observerDraw||!prefs.tags&&s.show)s={...s,show:{...s.show,names:false}} // look
diff --git a/egg/web/hud/index.js b/egg/web/hud/index.js
index 459f2c6..13d3d33 100644
--- a/egg/web/hud/index.js
+++ b/egg/web/hud/index.js
@@ -3 +3,3 @@
-import {labelDetail, placeLabels, projectHead} from './spatial.js'
+import {labelDetail, placeLabels, projectHead, protect, tagSize} from './spatial.js' // look
+import {instruments, panelSlots, sheetSlot} from './instruments.js' // look
+import {disclosures} from './readings.js' // look
@@ -7 +9 @@
-import {processing, publicActivityLabel, record, residentId} from './signals.js'
+import {pendingRequest, record, residentId} from './signals.js' // look
@@ -10 +12 @@
-const layers = {labels: 'Labels', inspector: 'Inspector', dock: 'Operator dock', diagnostics: 'Diagnostics'}
+const layers = {labels: msg('Labels'), inspector: msg('Inspector'), dock: msg('Operator dock'), diagnostics: msg('Diagnostics')} // look
@@ -91 +93 @@
-      for (const {target,contentRect} of entries) if (target === ui.diagnostics.bar &&
+      for (const {target,contentRect,borderBoxSize} of entries) if (target === ui.diagnostics.bar && // look
@@ -93 +95 @@
-        diagnosticHeight = Math.max(24,Math.ceil(contentRect.height))
+        diagnosticHeight = Math.max(24,Math.ceil(borderBoxSize?.[0]?.blockSize ?? contentRect.height)) // look
@@ -152 +154 @@
-    const identity = h('div.observer-identity', {id: 'observer-identity'}, roster, optionsButton)
+    const identity = h('div.observer-identity', {id: 'observer-identity'}, roster) // look
@@ -153,0 +156 @@
+      if (!ui.open) fold() // look
@@ -160,2 +163,2 @@
-      const region = regions[key] = h('section.observer-'+key, {id: 'observer-'+key, 'aria-label': msg(label)})
-      switches[key] = button(msg(label), owned(() => set(key, !settings[key])), '', {'aria-controls': region.id})
+      const region = regions[key] = h('section.observer-'+key, {id: 'observer-'+key, 'aria-label': label}) // look
+      switches[key] = button(label, owned(() => set(key, !settings[key])), '', {'aria-controls': region.id}) // look
@@ -163,0 +167,2 @@
+    const status = instruments(options,owned), disclose = disclosures(owned) // look
+    identity.append(status.clock,optionsButton) // look
@@ -165 +170 @@
-      if (inspector.expanded) diagnostics.close(false)
+      if (inspector.expanded) fold('inspector') // look
@@ -167 +172 @@
-    }, owned)
+    }, owned, disclose) // look
@@ -169 +174 @@
-      if (diagnostics.expanded) inspector.close(false)
+      if (diagnostics.expanded) fold('diagnostics') // look
@@ -171 +176 @@
-    }, renderer, owned)
+    }, renderer, owned, disclose) // look
@@ -174 +179,10 @@
-    ui = {identity, edge, roster, options, optionsButton, switches, regions, inspector, diagnostics, dock, rosterKey: null} // dock
+    ui = {status, identity, edge, roster, options, optionsButton, switches, regions, inspector, diagnostics, dock, rosterKey: null} // look
+  } // look
+  function fold(except) { // look
+    if (except === 'layers') ui.layersFrom = document.activeElement // look
+    else if (except !== 'dock') ui.returnTo = document.activeElement // look
+    if (!ui.narrow) return // look
+    if (except !== 'inspector') ui.inspector.close(false) // look
+    if (except !== 'diagnostics') ui.diagnostics.close(false) // look
+    if (except !== 'dock') ui.dock.close(false) // look
+    if (except !== 'layers' && (ui.open || !ui.options.hidden)) { ui.open = false; showOptions(false) } // look
@@ -177,0 +192 @@
+    if (on) fold('layers') // look
@@ -178,0 +194 @@
+    if (on && ui.narrow && document.activeElement === ui.optionsButton) ui.switches.labels.focus() // look
@@ -198,0 +215 @@
+        ui.status.receive(performance.now()) // look
@@ -232,0 +250 @@
+        ui.status.receive(active ? performance.now() : undefined) // look
@@ -251,0 +270 @@
+    if (active) ui.status.receive(performance.now()) // look
@@ -281,2 +300,2 @@
-      const activity = previous?.mind === mind ? previous.activity : publicActivityLabel(mind)
-      const speaking = evidence.body(s,name,id)?.speaking === true, pending = processing(mind) === true
+      const speaking = evidence.body(s,name,id)?.speaking === true // look
+      const pending = settings.labels && pendingRequest(evidence.matchedOwner(connection(),name,id)) // look
@@ -284,2 +303 @@
-      row.mind = mind
-      if (row.name !== name || row.activity !== activity || row.speaking !== speaking || row.pending !== pending) {
+      if (row.name !== name || row.speaking !== speaking || row.pending !== pending) { // look
@@ -287 +305 @@
-        Object.assign(row, {name, activity, speaking, pending})
+        Object.assign(row, {name, speaking, pending}) // look
@@ -335 +353,9 @@
-    if (fromHud) canvas.focus()
+    if (fromHud) { // look
+      const control = ui?.optionsButton.getAttribute('aria-expanded') === 'true' ? ui.optionsButton : // look
+        ui?.open ? ui.edge : ui?.inspector.expanded ? ui.inspector.handle : ui?.diagnostics.expanded ? ui.diagnostics.handle : null // look
+      if (control && control === (control === ui.optionsButton ? ui.layersFrom : ui.returnTo)) { // look
+        if (control === ui.optionsButton) hide(ui.identity,false) // look
+        control.focus() // look
+      } // look
+      else canvas.focus() // look
+    } // look
@@ -358 +384,2 @@
-      if (style?.visibility === 'hidden' || style?.display === 'none' || style?.opacity === '0') return []
+      const fixed = node.id === 'newScreen' || node.matches('.layout-edge') // look
+      if (style?.display === 'none' || !fixed && (style?.visibility === 'hidden' || style?.opacity === '0')) return [] // look
@@ -406,2 +433,4 @@
-    const identityWidth = Math.max(252, Math.min(420, 100 + ui.buttons.size*60))
-    const inline = slot(bands,identityWidth,34)
+    const identityWidth = Math.max(328, Math.min(448, 208 + ui.buttons.size*60)) // look
+    ui.narrow = width <= 860 || height <= 405 // look
+    if (ui.narrow && ui.dock.open && (ui.open || ui.inspector.expanded || ui.diagnostics.expanded || !ui.options.hidden)) fold('dock') // look
+    const inline = !ui.narrow && slot(bands,identityWidth,32) // look
@@ -413 +442,2 @@
-      identity = slot(bands,Math.min(identityWidth, stage.right-stage.left),34) ||
+      identity = sheetSlot(slot,stage,bands,sides,panelWidth,rtl) || // look
+        slot(bands,Math.min(identityWidth,stage.right-stage.left),32) || // look
@@ -417 +447 @@
-    ui.identity.classList.toggle('compact',Boolean(identity && !inline && identity.right-identity.left < 200))
+    ui.identity.classList.toggle('compact',Boolean(identity && !inline)) // look
@@ -421,2 +451,2 @@
-      const optionBox = identity && (slot(bands,Math.min(identityWidth,252),62,rtl,false,true) ||
-        slot(sides,panelWidth,56,rtl,false,true))
+      if (ui.narrow && identity) { exclusions.pop(); hide(ui.identity,true) } // look
+      const optionBox = identity && (ui.narrow ? identity : sheetSlot(slot,stage,bands,sides,panelWidth,rtl)) // look
@@ -430,0 +461 @@
+        if (!dockBox && ui.narrow) dockBox = sheetSlot(slot,stage,bands,sides,panelWidth,rtl) // look
@@ -436,16 +467 @@
-    if (settings.inspector) {
-      const narrow = panelWidth < 148
-      const full = slot([...sides].reverse(),panelWidth,80,!rtl,false,true)
-      ui.inspector.layout(narrow,Boolean(full))
-      place(ui.regions.inspector, narrow && !ui.inspector.expanded ?
-        slot([...sides].reverse(),26,26,!rtl) : full)
-    }
-    if (settings.diagnostics) {
-      const open = ui.diagnostics.expanded
-      const height = open ? diagnosticHeight+52 : diagnosticHeight
-      const wide = (open || panelWidth >= 148) &&
-        slot(bands,open ? Math.min(850,stage.right-stage.left) : 252,height,rtl,false,open)
-      const compact = !open && !wide
-      ui.diagnostics.compact(compact)
-      place(ui.regions.diagnostics,wide || slot(sides,open ? panelWidth : 26,open ? height : 24,rtl,false,open))
-    }
+    panelSlots({ui,settings,slot,place,stage,bands,sides,panelWidth,rtl,narrow:ui.narrow,diagnosticHeight}) // look
@@ -463 +479 @@
-      const {name, activity, speaking, pending} = row
+      const {name} = row // look
@@ -466 +482 @@
-      if (point) anchors.push({id, ...point})
+      protect(anchors,point,evidence.body(state(),name,id),observed,viewport) // look
@@ -472,21 +488 @@
-      if (!row.beacon) {
-        row.lead = h('i.observer-leader')
-        row.nameNode = h('b')
-        row.stateNode = h('small')
-        row.beacon = h('div.observer-beacon', {'aria-hidden': 'true'}, row.lead,
-          h('div.observer-tag', null, h('i.observer-mark'), row.nameNode, row.stateNode))
-        ui.regions.labels.append(row.beacon)
-      }
-      const stateWord = row.detail === 'state' ? (speaking ? 'Speaking' : activity) : ''
-      if (row.stateWord !== stateWord) {
-        text(row.stateNode, stateWord ? msg(stateWord) : '')
-        row.stateWord = stateWord
-      }
-      text(row.nameNode, msg('{name}', {name}))
-      row.nameNode.hidden = row.detail === 'tick'
-      row.stateNode.hidden = !stateWord
-      row.beacon.classList.toggle('chosen', id === selected)
-      row.beacon.classList.toggle('tick', row.detail === 'tick')
-      row.beacon.classList.toggle('pending', pending)
-      row.beacon.hidden = false
-      tags.push({id, ...point})
+      tags.push({id, ...point, ...tagSize(row,ui.regions.labels,id === selected,ui.status.stale)}) // look
@@ -494,5 +490 @@
-    const measured = tags.map(tag => {
-      const node = residents.get(tag.id).beacon
-      return {...tag, width: node.offsetWidth, height: node.offsetHeight}
-    })
-    const placements = placeLabels(measured, selected, viewport, exclusions, anchors)
+    const placements = placeLabels(tags,selected,viewport,exclusions,anchors) // look
@@ -502,0 +495 @@
+      hide(beacon,false) // look
@@ -541,0 +535 @@
+    ui.status.sample(now,connection(),settings.inspector && ui.inspector.frozen) // look
```

</details>
