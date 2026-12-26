# Shared surface layers

Import `{material, names, layer, loadMaterials, setMaterialQuality}` from `./materials.js` in a web module. Select the tier with `setMaterialQuality('high', gl)`. A call to `material('brass', {scale: .7, seed: 4, wear: .3})` immediately returns a pooled physical material. Clone before changing properties. Scale is the repeat distance in metres. A colour replaces the nominal albedo. The shared textures arrive asynchronously. Call `await loadMaterials()` when a lab needs them first.

For block batches, `layer('oak')` indexes the returned `base` and `normal` DataArrayTextures. Sample RGB as sRGB albedo and A as roughness. The other texture stores tangent-space normal XYZ, remapped to [0,1], with ambient occlusion in A. Unknown names map to plaster. The full arrays are 128 px on low, 256 px on medium and high and 512 px on cinema. High adds 512 px close views of layers 0 through 7. Cinema adds 1024 px oak and marble. The material helper selects the detail array automatically. Keep numeric layer IDs stable.

| Layer | Name | Layer | Name | Layer | Name |
|---:|---|---:|---|---:|---|
|0|oak|16|tile|32|leather|
|1|walnut|17|terrazzo|33|suede|
|2|pine|18|steel|34|paper|
|3|ash|19|aluminum|35|cardboard|
|4|teak|20|iron|36|plastic|
|5|plank|21|brass|37|vinyl|
|6|stone|22|copper|38|rubber|
|7|granite|23|gold|39|soil|
|8|marble|24|chrome|40|sand|
|9|limestone|25|rust|41|grass|
|10|slate|26|linen|42|snow|
|11|sandstone|27|cotton|43|ice|
|12|brick|28|wool|44|glass|
|13|whitebrick|29|velvet|45|frosted|
|14|plaster|30|canvas|46|smoked|
|15|concrete|31|denim|47|mirror|

Original procedural patterns except the original generated wood floor in `egg/tests/lab/materials/sources/plank.png`. Rebuild from the project root with `py -3.11 egg/tests/lab/materials/build.py [approved-source-folder]`. Files such as `oak.jpg`, `oak_roughness.png`, `oak_height.png` and `oak_ao.png` override defaults. Use `--only oak` for a single strip or `--check` to verify both seams after WebP compression. Serve .webp as image/webp. The browser needs WebGL2 and module workers.
