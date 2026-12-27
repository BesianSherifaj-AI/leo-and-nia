# Locked sports bodies

Run these commands from the project root with the shared MPFB data installed.
The builder starts with the dressed archive, adds exposed lower limbs and
keeps the opaque jersey and shorts sewn to the skin. All distances are metres.
The optional --output flag accepts a separate experiment folder.

```powershell
py -3.11 -X utf8 egg/tests/lab/make/body2.py both
py -3.11 -X utf8 egg/tests/lab/make/check_body.py
node egg/tests/lab/make/body-volume.mjs
node egg/tests/body.test.mjs
node egg/tests/muscles.test.mjs
```

The validator checks the ring and welded topology in all three tiers.
The pose test reports signed volume for the near envelope and two 220 mm
elbow and knee bands per person. It mirrors the two GPU displacement fields
before skinning. Overlapping folds count algebraically. See work/volume.json.
Add --joined to test all 48 posed seam points against both shared head GLBs in ../share/person2.
Use poses.html?sheet=1 for the 36-view sheet. The extra six isolated joint
tests run in the volume probe. Use review.html?cam=sleeve&tense=biceps
for a sustained contraction. The joined=1 lab option accepts temporary
joined-leo.glb and joined-nia.glb copies beside the lab page.

## Archived first-generation workflow

The following commands describe the old outfits. Running them writes the
earlier models over the current files.

Run from the working copy in PowerShell. The first pass samples real engine poses and emits sewn garment surfaces. Blender runs offline under the shared CPU slot. The last pass bakes the fitted meshes, both levels of detail, all three garment patterns, joint correctives and neutral texture maps into the body GLBs.

```powershell
$env:OPENBLAS_NUM_THREADS = '1'
$env:OMP_NUM_THREADS = '1'
py -3.11 egg/tests/lab/make/body.py both --prepare
py -3.11 ../tools/bl.py egg/tests/lab/make/fall.py work/drape/leo.npz work/drape/nia.npz
py -3.11 egg/tests/lab/make/body.py both
py -3.11 egg/tests/lab/make/check_body.py
py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py
node egg/tests/hair.test.mjs
node egg/tests/body.test.mjs
node egg/tests/lab/make/cloth-check.mjs
```

The body scene's `extras.fit` stores displacements in metres, a bind-space head pivot and a dimensionless head scale. The original inverse binds belong to the shared head and throat. Apply `fitStature` once before recording rest lengths. The overhead sample uses those lengths to smooth the lifted sleeves. The hair baker reads the same fitting when it brings the collar into the skull frame. Rebuild the groom after a change to the skull, fit or upper shirt.

The source is the archived fully dressed MPFB draft in this folder, using the CC0 base mesh and targets. The old dressed GLBs supply the exact fallback throat seam and hair guide pivots. The head and hair geometry is separate. No hidden skin, unclothed intermediate, third-party image, downloaded asset or runtime simulation is required.

The hands use an original generated reference. The small grayscale `pore-field.png` stores only high-pass contrast for reproducible baking without the source photo. To replace it, set `EGG_HANDS_SOURCE` to a square flat-lit image with the forearm vertical and fingers down, back of hand on the left, palm on the right. Adjust the registration in `forearms.py` for a different layout. Shoes and cloth maps are procedural. All remain tintable. Defaults use pine and red jersey, host-specified colours are preserved.

The joined head GLBs provide the contact surfaces for `neckband.py`. It samples the portrait in each cut, fits the 18 mm binding with a turned 2.5 mm lip, and transfers neck weights and pose changes. Only an archived head needs the separate CollarSkin strip. Rebuild both bodies against the final heads before publishing. A change confined to the portrait needs only the last build pass if the simulation files are still available.

`panels.py` splits the fitted three-dimensional blocks at the seam allowances. The shirt has front, back, two sleeves and a neckband. The trousers have four leg panels and a yoke. Blender sews the edges over an inset dressed collision form. Each shirt uses nine simulations and each trouser uses seven, including the standing form of each cut. Sport and evening each use their own settled displacement and share the changes in tension sampled on casual. The normal component of the drape goes into shape and high-frequency relief. Joint angles blend the pressure and tension shapes, including separate hand extensor relief.

Each resident has a private skinning palette. An elbow can swivel around the shoulder and wrist when the sleeve presses into the chest. Similarly, a raised trouser leg can turn inward by up to 0.18 radians around the hip and ankle. If nearly horizontal legs cross at the knees while the ankles stay apart, the thigh and shin swing separately to clear one another. The endpoints stay fixed. The near shirt compresses at the ribs and chest. The fallback collar follows the clavicle. The solver reads pose matrices and never writes to the engine.

For visual tests use `tests/lab/make/review.html` with `who=leo|nia`, `pose=engine`, `cam=catalogue|feet|chest`, `light=day|warm|night`, `outfit=casual|sporty|evening` and optional `film=1` with team 1's picture modules. For an unobstructed 40 cm hand inspection use `pose=bind&cam=palm` or `pose=bind&cam=nails`.

`tests/lab/make/poses.html?page=0` through `page=8` exercises 36 fixtures on both people from four sides. Add `cloth=1` for CPU triangle crossings and inspect `window.lab.info()`. Cross-body reach and key contact supply explicit targets only to the lab. Use `single=6&angle=39&cloth=1` for a full-size angled squat or select 9, 20, 32 and 35 for bench, overhead, desk and lying. Furniture and keyboard are simplified test surfaces. Contact errors cover the whole motion. Triangle crossings are measured on the final frame of each pose.


The fitted shoulder, sleeves, elbow taper and slacks are applied by `silhouette.py` after cloth settling. A raised arm releases the standing offset on both sides of its sewn edge. The body files contain no replacement head. A supplied portrait owns its neck and chest.

For the silhouette pass use `cam=catalogue&angle=0&pose=engine&mask=1` at 560 by 1440 per person. Remove `mask` for the lit frame. `window.lab.profile()` projects the hair crown, under-chin region and soles. On a lit engine pose, `await window.lab.programs()` compares material programs after both soft controllers have installed their shader hooks.

The CPU contact check uses the same 36 fixture entries as the WebGL sheets, including the repeated bench control. It checks both residents in the three outfits and measures the closest point on the posed neck for each of the 51 UV samples around the binding. Its report uses millimetres. Hair and image decoding are omitted. For room photos, add `setup=outfit-review.mjs&who=Leo&cut=casual&fit=piano` to `tests/lab/room.html`. Options for `fit` include stand, walk, desk, typing, up, turn, squat, lie and bend. The keys use a silent two-key contact exercise and the two-arm view mirrors the raised hand target. For a full-length silhouette use `make/review.html?who=nia&pose=engine&cam=catalogue&ticks=63&angle=35&mask=1`. The mask uses the scalp so the rectangular hair guides do not change the outline.
