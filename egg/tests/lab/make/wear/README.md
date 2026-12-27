# Frozen wardrobe fitting and review

Run at the root of this working copy with Python 3.11, NumPy, SciPy, Node and the shared Blender wrapper. Rebuild both batches after an envelope, rig or pattern edit. The second makes alternate sleeve lengths. A normal run uses cached drapes. Pass individual IDs to repack a cut after a finish or trim edit.

~~~powershell
$env:OPENBLAS_NUM_THREADS=1
$env:OMP_NUM_THREADS=1
py -3.11 -B egg/tests/lab/make/wear/refit.py --reset
py -3.11 -B egg/tests/lab/make/wear/refit.py --reset --sleeves
py -3.11 -B egg/tests/lab/make/wear/refit.py tee jeans
~~~

The source of the form is `../share/person2/body2-{leo,nia}.glb`. The previous NPZ blocks are unused. `bind.mjs` measures the accepted skeleton in A and team 22's 16 poses. `patterns.py` makes individual surface patterns, pins, seam labels and posed collision meshes. `drape.py` splits panels and closes seams with springs. One Blender process at a time solves four separated poses for each cloth component using the same topology. The four fields in `work/w1` correspond to A, arms down, sitting and a step. Hard accessories and footwear use direct fitting. The contact shell under each panel is local. There is no whole layered outfit solve or dynamic seat collider.

`finish.py` and `sew.py` add trim, attach hardware, fit weights and store normal changes and signed offsets. Each compressed file in `egg/web/models/wear` has a little-endian uint32 JSON length, padded UTF-8 header and six meshes in Leo then Nia, near to far order. Two uint32 counts precede each vertex and uint16 index stream. Stride 36 stores 20 bytes of position, normal, dye, joints, weights, movement and trim plus four signed RGBA normal and distance fields. The vertex shader mixes these by joint angle. A closed outer substitutes the inner colour at its opening. The reference look and real nested layers still need work.

## Checks

~~~powershell
node egg/tests/wardrobe.test.mjs
node --test egg/tests/lab/make/wear/panel.test.mjs
node --max-old-space-size=780 egg/tests/lab/make/wear/matrix.mjs --locked
py -3.11 ../tools/slot.py browser -- py -3.11 -B -X utf8 egg/tests/lab/make/wear/gate/run.py --panel
~~~

The matrix tests individual skinned triangle projections from front and back at two scales, checks mid detail and estimates buffers. It cannot establish shader clearance or measured VRAM. The local proof maps the four frozen GLBs onto the original /live page and supplies an isolated world snapshot and controlled frame clock. It requires the generated reference `work/goal.png`. The 88 views, frame manifest and board go under `work/w1gate` and `work/gateW1.jpg`. Use `--smoke` for the defaults. The fixture `panel.html` exercises actual thumbnail rendering and draft controls via the shared shot service. No host state is read or written.

All fitted files here are review candidates. Only cuts individually rated at least 7/10 for the accepted fits should be included in a release. Check REPORT.md and STATUS.md before merging.

## Albanian clothing

These are stylized northern ensembles. The dark, rippled bell silhouette, wool and decorative bands draw on [UNESCO's xhubleta entry](https://ich.unesco.org/en/USL/xhubleta-skills-craftsmanship-and-forms-of-usage-01880) and the [Albanian national register](https://regjistritkj.al/en/punimi-artizanal-i-xhubletes/). For the pale wool trousers, dark edging, embroidered xhamadan and separately selectable white qeleshe, see the [Kosovo catalogue](https://ecmandryshe.org/repository/docs/Katallogu_English.pdf#page=75) and [tirq glossary](https://wordrobeshop.com/en/glossary/tirq/). The in-game geometry simplifies the construction and ornament. No web images or third-party garment meshes are included.
