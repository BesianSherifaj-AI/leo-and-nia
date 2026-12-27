# W2 fitting and review

Work at the root of this checkout. The joined bodies in `egg/web/models` are the sole target. The twelve candidates are selected by `garmentList.js`. Retired files are retained for saved work and research. For the release assessment see `REPORT.md` and the per-round marks in `STATUS.md`.

## Build

Use the four approved MakeHuman OBJ files listed in [SOURCES.md](SOURCES.md) from the shared `../share/dl/24` packs. Only data is read. Python 3.11, NumPy, SciPy, Node, Pillow and the shared Blender wrapper are required.

~~~powershell
node egg/tests/lab/make/wear/bind.mjs
py -3.11 -B egg/tests/lab/make/wear/wrap.py
py -3.11 -B egg/tests/lab/make/wear/buildw2.py
py -3.11 -B egg/tests/lab/make/wear/buildw2.py --sleeves
~~~

Pass a base ID such as `tee` to rebuild a single cut. Use `--stand` to stop after fitting the standing form, `--poses` to keep that solve and renew the four actions, or `--pack` to reuse both sets of solves for trim edits. Repeat with `--sleeves` for the five alternate lengths. The cache, including the subject-specific skeleton samples, lives under `work/w2`. Run all four commands after replacing a body. Earlier W1 scripts use a different cache and should not be used to rebuild the active rack.

* `bind.mjs` records the A pose and 16 joined poses. `draft.py` defines the flat trouser panels and sewing pairs. `wrap.py` transfers finished garments using anatomical landmarks and local surface samples. `blocks.py` refits the resulting shirt blocks and extends individual sleeves and skirt panels.
* `stitch.py` uses Blender cloth with 3 mm collision distance and no pressure. Flat blocks have loose sewing edges. The wrapped tops already have joined seams. The 180-step standing solve is followed by 65 steps per action. Each action has its own posed collision mesh. Pairs of actions share one scene with a 3.5 m offset.
* `posecloth.py` transfers displacement back to the bind mesh. `darts.py` adds pressed folds. `atelier.py`, `finish.py` and `last.py` make the LODs, trim and footwear. The tape sample uses the covered body at high hip, waist and chest. The rib takes up additional slack after the fit. Footwear uses the foot's local axes.
* The deflated file has a little-endian uint32 header size, padded JSON and six meshes in Leo then Nia, near-to-far order. Each row starts with uint32 vertex and index counts. Each vertex has 20 bytes of bind data and four signed RGBA normal and displacement fields for sitting, squat, reach and running. Indices are uint16. Four high trim bits encode indirect occlusion.
* Materials are shared by cut, fit height and pattern. Dyes are per vertex. Drawings stay private to the material instance. The high byte of the GPU seam attribute addresses one row of the pose texture. Row zero is the stationary preview. The skirt uses joint proxies and a seat plane. These estimates cannot guarantee separation for arbitrary poses.

## Review

~~~powershell
node --test --test-isolation=none egg/tests/wardrobe.test.mjs egg/tests/wardrobe-motion.test.mjs egg/tests/body-atlas.test.mjs egg/tests/sports-hem.test.mjs egg/tests/lab/make/wear/coverage.test.mjs egg/tests/lab/make/wear/panel.test.mjs
py -3.11 -B egg/tests/lab/make/wear/checklast.py
node --max-old-space-size=780 egg/tests/lab/make/wear/matrix.mjs --locked
py -3.11 ../tools/slot.py browser -- py -3.11 -B egg/tests/lab/make/wear/gate/w2.py new
py -3.11 -B egg/tests/lab/make/wear/gate/sheet.py
~~~

The CPU matrix projects the 12 garments on both bodies from both sides, near and far, for 16 poses. It checks finite geometry, loading and buffer sizes. It cannot detect shader clipping. The review harness serves the local live page with synthetic state on an ephemeral port. Capture `w2.py old` on the joined control before replacing assets. Existing controls are protected against overwrite. The 44 new shots and 24 controls produce `work/gateW2.jpg`. Use the `stress` capture mode for the four extra sets of motion tests. The release list applies only to the pieces that passed visual review.

## Archived Albanian clothing


These are stylized northern ensembles. The dark, rippled bell silhouette, wool and decorative bands draw on [UNESCO's xhubleta entry](https://ich.unesco.org/en/USL/xhubleta-skills-craftsmanship-and-forms-of-usage-01880) and the [Albanian national register](https://regjistritkj.al/en/punimi-artizanal-i-xhubletes/). For the pale wool trousers, dark edging, embroidered xhamadan and separately selectable white qeleshe, see the [Kosovo catalogue](https://ecmandryshe.org/repository/docs/Katallogu_English.pdf#page=75) and [tirq glossary](https://wordrobeshop.com/en/glossary/tirq/). The in-game geometry simplifies the construction and ornament. Those two archived designs contain no web images or third-party garment meshes.
