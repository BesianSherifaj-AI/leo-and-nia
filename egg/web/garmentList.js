// id, rack, cloth, dye, pattern block, name. A full cut includes its own trousers.
const cuts=`
tee top cotton 2d493e pocket Pocket T-shirt
knit-top top knit 902537 shortknit Short-sleeved knit
stripe-tee top cotton 233957 stripe Breton T-shirt
shirt top linen ddd8c7 collar Linen shirt
blouse top silk e0aec2 blouse Pearl blouse
polo top cotton 396654 polo Piqué polo
turtleneck top knit e6d6b9 roll Ribbed turtleneck
hoodie top cotton 243344 hood Loopback hoodie
pullover top knit e8daca knit Cream pullover
cardigan outer knit 845543 cardigan Shawl cardigan
blazer outer wool 354353 blazer Two-button blazer
leather-jacket outer leather 402d24 zip Biker jacket
winter-coat outer wool 9a5034 coat Double-faced overcoat
rain-jacket outer technical b57824 rain Hooded rain jacket
jeans bottom denim 222f45 denim Indigo jeans
slim-jeans bottom denim 222c41 denim Slim jeans
training-shirt top technical 225464 sport Training shirt
training-shorts bottom technical 233848 shorts Training shorts
chinos bottom cotton ac916b straight Cotton chinos
trousers bottom wool 2d394a crease Suit trousers
leggings bottom knit 312e3a slim Leggings with tunic
shorts bottom linen 9f855d shorts Walking shorts
skirt bottom linen 687b72 skirt Pleated midi skirt
summer-dress full linen 5e9488 summer Summer dress
evening-dress full silk 763046 gown Evening dress
suit full wool 303744 suit Tailored suit
dungarees full denim 3d5c79 bib Carpenter dungarees
overall full cotton 526655 work Work overall
lab-coat outer cotton dddfda lab Lab coat
apron outer linen 365968 apron Cross-back apron
tracksuit full technical 2d4955 track Track suit
football full technical 963439 kit Football kit
pyjamas full cotton 88949f pj Pyjamas
xhubleta full wool 242126 bell Northern Albanian xhubleta
tirq full wool e1d9c7 braid Tirq and xhamadan
sneakers shoes technical eceae3 trainer Canvas sneakers
boots shoes leather 59392a boot Ankle boots
leather-shoes shoes leather 493128 derby Leather lace-ups
elegant-shoes shoes leather 30242b loafer Dress loafers
sandals shoes leather 965f3d sandal Walking sandals
socks socks knit d2c9b5 sock Ribbed socks
hat head wool 775b46 brim Felt hat
cap head cotton 2f4555 cap Baseball cap
beanie head knit 913e34 beanie Watch cap
qeleshe head wool e2decf felt Qeleshe
scarf neck knit 26575a wrap Fringed scarf
gloves hands leather 4d382d glove Leather gloves
glasses eyes metal 483932 clear Reading glasses
sunglasses eyes metal 302f36 dark Sunglasses
watch wrist leather 5d3928 watch Field watch
belt waist leather 58382b belt Buckled belt
bag bag leather 905734 bag Shoulder satchel
helmet head technical 304563 helmet Arena helmet
arena-gloves hands technical 8d3234 guard Padded arena gloves
goggles eyes technical 37433e goggles Welding goggles
`
const zones={top:['shirt'],bottom:['pants'],outer:['shirt'],full:['shirt','pants'],shoes:['shoes'],hands:['hands']}
const long=new Set('collar blouse roll hood knit cardigan blazer zip coat rain suit work lab track pj bell braid'.split(' '))
// Keep the older blocks on disk for revision history. The same rack feeds
// the mirror, design commands, saved-look validation and the Studio.
const offered=new Set('tee hoodie jeans chinos sneakers knit-top pullover slim-jeans summer-dress boots training-shirt training-shorts'.split(' '))
export const catalogue=cuts.trim().split('\n').map(row=>{
  const [id,slot,fabric,dye,cut,...title]=row.split(' ')
  return {id,name:title.join(' '),kinds:[slot],cut,fabric,style:long.has(cut)?'long':'short',
    layer:({socks:1,top:2,bottom:2,full:2,outer:3,shoes:3,waist:4,neck:4})[slot]||5,
    hides:zones[slot]||[],colours:['#'+dye,'#e5dccc','#263544','#804531','#46726a'],sizes:['leo','nia']}
}).filter(g=>offered.has(g.id))
export const byId=new Map(catalogue.map(g=>[g.id,g]))
