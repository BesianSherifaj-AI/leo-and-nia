# Finished clothing sources for wrap.py

Only geometry was used from these MakeHuman Community packs. The source archive manifests and individual OBJ headers were checked. The body, skeleton and skin weights come from the joined, sports-covered body files. The importer triangulates the garments, adapts their shape and computes new weights. The shirts are also subdivided. No third-party texture, model of a person or executable is used in this process.

## Shirts and ankle boots

The [Shirts 01 manifest](https://static.makehumancommunity.org/assets/assetpacks/shirts01.html) and [Shoes 01 manifest](https://static.makehumancommunity.org/assets/assetpacks/shoes01.html) list these four items under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

- Nia wears the [female T-shirt](https://www.makehumancommunity.org/node/894) by Joel Palmius, from `joepal_crude_t-shirt_female/crudefemaletshirt.obj`.
- Leo wears the [male T-shirt](https://www.makehumancommunity.org/node/1416) by MakeHuman, edited by Elvaerwyn, from `elvs_crude_t-shirt_male/crude_male_shirt.obj`.
- MargaretToigo (MRT) created the [female ankle boots](https://www.makehumancommunity.org/node/1738) and [male ankle boots](https://www.makehumancommunity.org/node/1743), from `toigo_ankle_boots_female/boots_ankle.obj` and `toigo_ankle_boots_male/boots_ankle_male.obj`.

## Rejected jeans trial

[Elv's Jeans Straight Leg](https://www.makehumancommunity.org/node/1802) by Elvaerwyn, from `elvs_jeans_straight_leg/mens_elv_jeans2slf.obj`, was retargeted and reshaped for Leo. The [Pants 02 manifest](https://static.makehumancommunity.org/assets/assetpacks/pants02.html) lists this item as CC BY. The [pack FAQ](https://static.makehumancommunity.org/assets/assetpacks/faq.html) links to [CC BY 2.5 Sweden](https://creativecommons.org/licenses/by/2.5/se/deed.en). The individual file omits a version. This fit was rejected and is excluded from the selected wardrobe. Preserve the author, source, license and change notice with any redistribution of the trial.

## Reproduction

From the project root use the approved downloader for any missing packs. It extracts the data under `../share/dl/24`. The last download is needed only for the rejected trial.

~~~powershell
py -3.11 ../tools/get.py https://files1.makehumancommunity.org/asset_packs/shirts01/shirts01_cc0.zip 24/shirts01_cc0.zip "CC0" "Joel Palmius, MargaretToigo, Elvaerwyn, namuhekam and skalldyrssuppe" "short sleeve shirt comparison"
py -3.11 ../tools/get.py https://files1.makehumancommunity.org/asset_packs/shoes01/shoes01_cc0.zip 24/shoes01_cc0.zip "CC0" "Cortu, culturalibre, grinsegold, scailman, MargaretToigo" "ankle boots fitting"
py -3.11 ../tools/get.py https://files1.makehumancommunity.org/asset_packs/pants02/pants02_ccby.zip 24/pants02_ccby.zip "CC-BY" "Elvaerwyn, Mindfront, punkduck" "classic and straight leg jeans fit"
~~~

Generate the current rig snapshots with `node egg/tests/lab/make/wear/bind.mjs`, then run the selected fits below. Output in `work/w2/wrap` uses metres in body bind space, triangle indices and 101 dense weights in the frozen joint order. Pass `leo-jeans` separately to repeat the rejected trial.

~~~powershell
py -3.11 -B egg/tests/lab/make/wear/wrap.py nia-red leo-red nia-boots leo-boots
~~~
