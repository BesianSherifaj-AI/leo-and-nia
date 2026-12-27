"""Face, eyes, hands and tone, written by a resident inside its own words.

    [left brow up] Really? [look at Mia, lips pressed 2s] I do not think so.

What stands in square brackets is what the body does, from the next word on. Nothing is guessed from the
words themselves: without brackets the face stays calm. The result is a checked list of cues for express.js."""
import re

RULES = """Choose a face movement or none. Breathing, blinking, small eye movements and lips with real sound happen naturally; nothing else is chosen for you. Use brackets before words or alone. Commas blend movements, brackets play in order, direct repeats count once. [relax] eases to rest. Whole faces have names: smile, genuine smile, grin, smirk, laugh, sadness, anger, fear, disgust, surprise, contempt, pride, shyness, boredom, tiredness, concentration, doubt, relief. Or combine concrete movements, for example [left brow up .6 + right eyes closed .25], [left mouth corner up .4 + right mouth corner down .3 + nose wrinkled .2], [jaw left .25 + tongue out .3 + tilt right 5 degrees].
Use left or right for paired brows, lids, cheeks and mouth corners. Other controls: lid closure, flare either nostril, pressed or rolled lips, chin, jaw, puff or suck cheeks, tongue, blush, pale skin, watery eyes, tears, head tilt. Strength is 0 to 1. Keep holds the slow base until changed. A timed face movement has a positive duration up to 30 seconds, eases in, holds, falls, and starts on its spoken word; at most three can overlap. Look up, down, away, at a name or at their eyes or mouth. Focus .5m to 100m; gaze auto, blink off/on, lids 0 to 1 or release lids.
Breath depth and speed use 0 to 1, with .5 at the usual pace; auto releases either control. Set either with breath depth .7 or breath speed .4. Voice controls include quieter, louder, slower, faster, higher, lower, whisper, shout, tremble 0 to 1 or steady voice, trail off, stress one word, pause .4s, laugh aloud, giggle, sigh, hm, gasp, cough, hum and hold/resume breath.
Turn or tilt the head, nod, shake head, chin up/down, or lean. Move either hand or both; name a place or a person to point at. Save a still pose with [save face NAME]. Record a sequence with [record face NAME] then [end face]. [use face NAME] recalls it; [share face NAME] shares it; [use face NAME from PERSON] uses theirs."""

# A clipped answer can end in a cue. Its words still belong to the body.
SPOKEN = re.compile(r"\[([^\[\]]*)(?:\]|(?=\[)|\Z)")
# Every movement is made of muscles. The names on the right are those of express.js.
FACE = {
    "inner brows up": {"inner brows up": 1}, "brows up": {"brows up": 1}, "brows down": {"brows down": 1}, "brow up": {"brows up": 1}, "brow down": {"brows down": 1},
    "eyes wide": {"eyes wide": 1}, "eye wide": {"eyes wide": 1}, "squint": {"squint": 1}, "eyes closed": {"eyes closed": 1}, "eye closed": {"eyes closed": 1},
    "wink": {"eyes closed": 1, "cheeks up": .57, "brows down": .28, "dimples": .56, "mouth corners up": .52, "nose wrinkled": .21}, "blink": {"eyes closed": 1}, "cheeks up": {"cheeks up": 1}, "cheek up": {"cheeks up": 1},
    "smile": {"mouth corners up": 1, "cheeks up": .4}, "grin": {"mouth corners up": .66, "cheeks up": .53, "upper lip up": .3, "mouth stretched": .45, "laughing cheeks": .39, "jaw open": .23},
    "smirk": {"mouth corners up": 1}, "mouth corners up": {"mouth corners up": 1}, "mouth corner up": {"mouth corners up": 1},
    "mouth corners down": {"mouth corners down": 1}, "mouth corner down": {"mouth corners down": 1}, "frown": {"brows down": .9, "mouth corners down": .5},
    "lips pushed forward": {"lips pushed out": 1}, "lips pressed": {"lips pressed": 1}, "lips pushed out": {"lips pushed out": 1}, "pout": {"lips pushed out": .83, "lips rounded": .17, "lower lip raised": .48, "mouth corners down": .78, "inner brows up": .51, "chin tightened": .48}, "kiss": {"lips pushed out": .7},
    "lips rounded": {"lips rounded": 1}, "jaw open": {"jaw open": .8}, "mouth open": {"jaw open": .6}, "jaw left": {"jaw left": 1}, "jaw right": {"jaw right": 1}, "jaw forward": {"jaw forward": 1},
    "jaw tight": {"lips pressed": .5, "jaw forward": .2}, "nose wrinkled": {"nose wrinkled": 1}, "sneer": {"nose wrinkled": .7, "upper lip up": .6}, "upper lip up": {"upper lip up": 1},
    "lower lip down": {"lower lip down": 1}, "cheeks puffed": {"cheeks puffed": 1}, "cheeks sucked": {"cheeks sucked": 1, "lips pushed out": .35}, "cheek sucked": {"cheeks sucked": 1, "lips pushed out": .35}, "tongue out": {"tongue out": 1, "jaw open": .35}, "bite lip": {"lower lip rolled in": .9}, "dimples": {"dimples": 1},
    "lips rolled in": {"upper lip rolled in": .8, "lower lip rolled in": .8}, "mouth stretched": {"mouth stretched": 1}, "mouth left": {"mouth left": 1}, "mouth right": {"mouth right": 1},
    "laugh": {"mouth corners up": .8, "cheeks up": .62, "jaw open": .54, "squint": .19, "upper lip up": .26, "eye corners tightened": .55, "lower lids up": .35, "laugh": 1},
    "yawn": {"jaw open": .79, "eyes closed": .96, "brows up": .38, "lips rounded": .28, "lower lip down": .22},
    "lower lids up": {"lower lids up": 1}, "lower lid up": {"lower lids up": 1},
    "eye corners tightened": {"eye corners tightened": 1}, "eye corner tightened": {"eye corners tightened": 1},
    "heavy lids": {"heavy lids": 1}, "heavy lid": {"heavy lids": 1}, "chin tightened": {"chin tightened": 1},
    "mouth corners tightened": {"mouth corners tightened": 1}, "mouth corner tightened": {"mouth corners tightened": 1},
    "inner brow up": {"inner brows up": 1}, "dimple": {"dimples": 1}, "mouth closed": {"mouth closed": 1},
    "upper lip rolled in": {"upper lip rolled in": 1}, "lower lip rolled in": {"lower lip rolled in": 1},
    "upper lip raised": {"upper lip raised": 1}, "lower lip raised": {"lower lip raised": 1},
}
# Legacy pose names remain readable in old answers; new knowledge uses muscles and combinations.
# They are invoked only by an explicit bracket and never reach the observer.
POSES = {
    "genuine smile": {"mouth corners up": 1, "cheeks up": .48, "lower lids up": .34, "eye corners tightened": .46, "laughing cheeks": .32, "upper lip up": .24, "lower lip down": .22},
    "polite smile": {"mouth corners up": .58, "mouth corners tightened": .18, "lips pressed": .12},
    "sadness": {"inner brows up": 1, "brows down": .32, "mouth corners down": .83, "lower lip raised": .18, "chin tightened": .35, "heavy lids": .34},
    "anger": {"brows down": 1, "brows knitted": .76, "heavy lids": .3, "lower lids up": .23, "lips pressed": .76, "mouth corners down": .6, "chin tightened": .18, "jaw forward": .1},
    "fear": {"inner brows up": .96, "brows up": .52, "brows down": .38, "brows knitted": .7, "eyes wide": .72, "lower lids up": .54, "mouth stretched": .68, "mouth corners down": .51, "upper lip up": .12, "jaw open": .24},
    "disgust": {"nose wrinkled": 1, "upper lip up": .84, "cheeks up": .23, "squint": .43, "lower lip raised": .31, "mouth corners down": .49, "brows down": .38, "nose creases": .9},
    "surprise": {"inner brows up": .82, "brows up": 1, "eyes wide": .13, "jaw open": .64, "lips rounded": .34, "mouth corners down": .16},
    "contempt": {"mouth corners tightened": .94, "mouth corners up": .37, "upper lip up": .32, "squint": .38, "brows up": .31},
    "pride": {"mouth corners up": .66, "dimples": .6, "lower lids up": .44, "heavy lids": .29, "brows up": .18, "mouth closed": .39, "nod": 13},
    "shyness": {"mouth corners up": .51, "cheeks up": .28, "eyes closed": .12, "lips pressed": .41, "lower lip rolled in": .24, "nod": -16, "tilt": 6},
    "boredom": {"heavy lids": .64, "mouth corners down": .53, "mouth stretched": .23, "lips pressed": .54, "tilt": -4, "brows up": .17},
    "tiredness": {"heavy lids": 1, "eyes closed": .17, "inner brows up": .25, "jaw open": .15, "mouth corners down": .41, "nod": -8},
    "concentration": {"brows down": .44, "brows knitted": .36, "squint": .27, "lips pushed out": .26, "mouth corners down": .41, "nod": -5},
    "doubt": {"brows up": 1, "inner brows up": .76, "eyes wide": .28, "dimples": .6, "mouth corners down": .55, "lips pressed": .48},
    "relief": {"inner brows up": .14, "eyes closed": .48, "cheeks up": .24, "mouth corners up": .32, "jaw open": .12, "nod": 4},
}
ALIASES = {
    "smile genuinely": "genuine smile", "smile politely": "polite smile", "sad": "sadness", "angry": "anger",
    "afraid": "fear", "scared": "fear", "fearful": "fear", "disgusted": "disgust", "surprised": "surprise",
    "proud": "pride", "shy": "shyness", "bored": "boredom", "tired": "tiredness", "sleepy": "tiredness",
    "concentrate": "concentration", "focused": "concentration", "doubtful": "doubt", "skeptical": "doubt",
    "sceptical": "doubt", "relieved": "relief",
    "joy": "genuine smile", "thinking": "concentration",
}
PAIRED = {"brows up": "brow up", "brows down": "brow down", "eyes wide": "eye wide", "squint": "squint", "eyes closed": "eye closed", "cheeks up": "cheek up", "cheeks sucked": "cheek sucked", "mouth corners up": "mouth corner up",
          "inner brows up": "inner brow up", "lower lids up": "lower lid up", "eye corners tightened": "eye corner tightened",
          "heavy lids": "heavy lid", "chin tightened": "chin tightened", "mouth corners tightened": "mouth corner tightened",
          "mouth corners down": "mouth corner down", "lips pressed": "lips pressed", "nose wrinkled": "nose wrinkled", "mouth stretched": "mouth stretched", "dimples": "dimple", "upper lip up": "upper lip up", "lower lip down": "lower lip down"}
for plural, singular in (
    ("inner brow lifts", "inner brow lift"), ("brows knitted", "brow knitted"),
    ("lower lids lifted", "lower lid lifted"), ("upper lids raised", "upper lid raised"),
    ("nose creases", "nose crease"), ("laughing cheeks", "laughing cheek"),
    ("corners tightened", "corner tightened"), ("corners drooped", "corner drooped"),
    ("chin lifts", "chin lift"),
):
    PAIRED[plural] = singular
    FACE[plural] = FACE[singular] = {plural: 1}
# Residents who speak Albanian sometimes write their movements in it too.
ALBANIAN = [(r"\bpo me kok[ëe]\b|\bpoho(?:j|n|jmë)\b", "nod"), (r"\bjo me kok[ëe]\b|\b(?:tund|tundi|tunde) kok[ëe]n\b", "shake head"),
            (r"\b(?:ngre|ngrej|ngren) (vetull(?:at|a|ën|en)|supet)\b", r"\1 lart"), (r"\bsupet lart\b", "shrug"), (r"\b(?:mbyll|mbylli) sy(?:të|te)\b|\bsy(?:të|te) (?:e )?mbyllur\b", "eyes closed"),
            (r"\bbuz[ëe]qesh(?:je|ja|i|in|ur)?\b", "smile"), (r"\bqesh(?:je|i|in|ur)?\b", "laugh"), (r"\bps?h?er[ëe]t(?:i|in|ij)\b", "sigh"), (r"\bp[ëe]shp[ëe]ri(?:t|s|ma)\b", "whisper"), (r"\bpauz[ëe]\b", "pause"),
            (r"\bfrym[ëe] (?:e |të |te )?thell[ëe]\b", "deep breath"), (r"\b(?:qet[ëe]sohem|qet[ëe]sohet|lirohem|i qet[ëe]|e qet[ëe])\b", "relax"), (r"\b(?:anohe[mt]|p[ëe]rkule[mt])\b", "lean"),
            (r"\b(?:po )?(?:shiko(?:j|n)?|v[ëe]shtro(?:j|n)?|kthehe[mt]|kthej|kthen(?:ca)?)(?: sy(?:të|te))?(?: (?:nga|te|tek|drejt|kah|n[ëe]))?\b", "look at"),
            (r"\bkok(?:a|ën|en|ë)\b", "head"), (r"\bsy(?:të|te|ve)\b", "eyes"), (r"\bvetull(?:at|a|ën|en)\b", "brows"), (r"\bbuz[ëe]t?\b", "lips"), (r"\bduart\b", "both hands"), (r"\bdor(?:a|ën|en|ë)\b", "hand"),
            (r"\b(?:(?:e|të|te|së|se) )?majt(?:as|ë|e|ën|en)\b", "left"), (r"\b(?:(?:e|të|te|së|se) )?djatht(?:as|ë|e|ën|en)\b", "right"), (r"\blart\b", "up"), (r"\bposht[ëe]\b", "down"),
            (r"\bp[ëe]rpara\b", "forward"), (r"\bm?brapa\b", "back"), (r"\banash\b", "to one side"), (r"\b(?:pak|leht[ëe])\b", "slightly"), (r"\bshum[ëe]\b", "strongly"), (r"\bngadal[ëe]\b", "slowly"),
            (r"\b(?:nj[ëe]|p[ëe]r nj[ëe]) (?:çast|cast|moment)\b", ""), (r"\b(?:at[ëe]|atij|asaj|ty|partner(?:in|en|it)?)\b", "partner"),
            (r"\bdritar(?:ja|en|e)\b", "window"), (r"\bder(?:a|ën|en)\b", "door"), (r"\btavolin(?:a|ën|en|ë)\b", "table"), (r"\bkub(?:i|in)\b", "cube"), (r"\bqiell(?:i|in)\b", "sky"),
            (r"\bdyshem(?:eja|en[ëe])\b", "floor"), (r"\btavan(?:i|in)\b", "ceiling"), (r"\btabel(?:a|ën|en)\b", "board"), (r"\bpiano(?:ja|n)\b", "piano"), (r"\bkompjuter(?:i|in)\b", "computer")]
SHQIP = re.compile(r"\b(?:kok[aëe]n?|sy(?:të|te)|vetull\w+|buz[ëe]\w*|dor(?:a|ën|en|ë)|duart|supet|frym[ëe]|shiko[jn]?|v[ëe]shtro[jn]?|kthe\w+|qesh\w*|poho[jn]|ps?h?er[ëe]t\w+|p[ëe]shp[ëe]r\w+|qet[ëe]\w*|lirohem|anohe[mt]|p[ëe]rkule[mt]|pauz[ëe])\b")
_FEEL = "|".join(sorted((*POSES, *ALIASES), key=len, reverse=True))
_ASIDE = r"(?:left|right|up|down|away|back|forward|around|one side|the side|side|partner's|his|her|their)\b"
# How a body says the same thing in other words.
SAME = [(r"(?<!inner )\b((?:eye ?)?brows?)( \w+)? (?:lift(?:s|ing|ed)?|lart|ris(?:e|es|ing)|rais(?:e|es|ing|ed)|arch(?:es|ing|ed)?)\b", r"\1 up\2"),
        (r"\b((?:eye ?)?brows?)( \w+)? (?:lower(?:s|ing|ed)?|drop(?:s|ping|ped)?|furrow(?:s|ing)?)\b", r"\1 down\2"),
        (r"\beyes( \w+)? narrow(?:s|ing)?\b|\beyes narrow(?:s|ing)?\b", r"squint\1"),
        (r"\bhead( \w+)? to (?:one|the) side\b", r"tilt\1"), (r"\bhead( (?!tilt|turn|sh|nod|lean)\w+)?(?: to)?(?: the)? (left|right)\b(?! hand)", r"turn \2\1"),
        (r"\b(?:head|face|eyes?|gaze|(?:turn(?:s|ing|ed)?)(?: (?:the |my |your )?(?:head|face|eyes|gaze|body))?)((?: (?:slightly|slight|a bit|a little|softly|gently|slowly|briefly|back|again))*) (?:to|towards?|at|on|onto) (?:the |my |your )?(?!" + _ASIDE + r")(?=[^\W\d])", " look at "),
        (r"\b(?:head|look) (?=(?:north|south|east|west|outside)\b)", "look at "), (r"^ ?(?:look )?back (?:to|at|on) (?:the )?(?=[^\W\d])|^ ?at (?=[^\W\d])", " look at "), (r"^ ?look back ?$", " look at partner "),
        (r"^ ?look (?!(?:at|to|towards?|into|over|slightly|slight|softly|gently|slowly|briefly|again|a|very|" + _FEEL + r")\b|" + _ASIDE + r")(?=[^\W\d])", " look at "),
        (r"\b(?:shift(?:s|ing|ed)? (?:the |my )?weight|weight shift(?:s|ing|ed)?|weight)(?: (?:on)?to (?:the |my |one )?(left|right)?)?(?: ?(?:foot|leg|side|hip))?", lambda m: "lean " + (m.group(1) or "right") + " slightly"),
        (r"^ ?(?:calm(?:s|ly|ing)?(?: down)?|settle[sd]?|settling|at ease|breath(?:ing)? (?:settles?|calms?|eases?)) ?$", " relax "), (r"^ ?soft(?:ly)? ?$", " quieter "),
        (r"\beye ?brow", "brow"), (r"\bmouth corners? lifted\b|\blips? curl(?:ed)? up\b|\bcorners? of (?:the |your |my )?mouth up\b", "mouth corners up"), (r"\bcorners? of (?:the |your |my )?mouth down\b", "mouth corners down"),
        (r"\b(?:raise[sd]?|lift(?:s|ed)?) (?:the |my |both )?((?:left |right )?lower (?:eye)?lids?)\b", r"\1 up"), (r"\blower eyelid", "lower lid"),
        (r"\btighten(?:s|ed)? (?:the |my |both )?((?:left |right )?eye corners?)\b|\b(eye corners?) tight\b", r"\1\2 tightened"),
        (r"\b(?:raise[sd]?|lift(?:s|ed)?|arch(?:es|ed)?) (?:an? |one |the |my |your |both )?((?:left |right )?(?:inner )?(?:brows?|cheeks?))\b", r"\1 up"), (r"\b(?:lower(?:s|ed)?|furrow(?:s|ed)?|knit) (?:the |my |your )?((?:left |right )?brows?)\b", r"\1 down"),
        (r"\bfurrowed brows?\b|\bbrows? (?:furrowed|knit|together)\b", "brows down"), (r"\bbrows? (?:raised|lifted|arched)\b", "brows up"), (r"\braised brows?\b", "brows up"),
        (r"\b(?:widen(?:s|ed)?) (?:the |my |your )?eyes\b|\bwide eyes\b|\beyes widen(?:ed)?\b", "eyes wide"), (r"\b(?:close[sd]?|shut)s? (?:the |my |your |both )?eyes\b|\beyes shut\b", "eyes closed"),
        (r"\b(?:narrow(?:s|ed)?) (?:the |my |your )?eyes\b|\beyes narrow(?:ed)?\b|\bsquint(?:s|ing|ed)?\b", "squint"), (r"\bsmil(?:es|ing|ed)\b", "smile"), (r"\bgrin(?:s|ning|ned)\b", "grin"), (r"\bsmirk(?:s|ing|ed)\b", "smirk"),
        (r"\blaugh(?:s|ing(?! cheeks?\b)|ed)\b|\bchuckles?\b|\bgiggles?\b", "laugh"), (r"\bfrown(?:s|ing|ed)\b", "frown"), (r"\bwink(?:s|ing|ed)\b", "wink"), (r"\bpout(?:s|ing|ed)\b", "pout"), (r"\byawn(?:s|ing|ed)\b", "yawn"),
        (r"\b(?:press|presses|purse|purses|pursed) (?:the |my |your )?lips\b|\blips tight\b", "lips pressed"), (r"\bwrinkles? (?:the |my |your )?nose\b", "nose wrinkled"), (r"\bpuffs? (?:out )?(?:the |my |your )?cheeks\b", "cheeks puffed"),
        (r"\b(?:sticks? (?:the |my |your )?)tongue out\b|\btongue\b(?! out)", "tongue out"), (r"\bbit(?:es|ing) (?:the |my |your )?(?:lower )?lip\b|\bbite (?:the |my |your )?(?:lower )?lip\b", "bite lip"), (r"\bjaw (?:drops?|dropped)\b|\bdrops? (?:the |my |your )?jaw\b|\bopen mouth\b", "jaw open"),
        (r"\bnod(?:s|ding|ded)\b", "nod"), (r"\bshak(?:es|ing) (?:the |my |your )?head\b|\bshake (?:the |my |your )head\b|\bhead ?shake\b", "shake head"), (r"\bshrug(?:s|ging|ged)\b", "shrug"),
        (r"^ ?focus (?:on |at )?(?!auto|manual|on\b|off\b|near|far|sideways|left|right|up\b|down|away|[\d.])(?=[a-z])", " look at "), (r"\b(?:looks|looking|gaze[sd]?|glance[sd]?|stares?|staring)\b", "look"), (r"\btilt(?:s|ing|ed)? (?:the |my |your )?head\b|\bhead (?:is )?tilt(?:ed|s|ing)?\b", "tilt"), (r"\b(?:turn(?:s|ing|ed)?|fac(?:e|es|ing)|head) (?:to|toward|towards) (?!the (?:left|right)\b|left\b|right\b)", "look at "), (r"\bturn(?:s|ing|ed)? (?:the |my |your )?head\b", "turn"),
        (r"\bshakes?\b(?! head| hands?)", "shake head"), (r"\b(?:cross(?:es|ed|ing)?|fold(?:s|ed|ing)?) (?:the |my |your )?arms\b|\barms (?:are )?(?:crossed|folded)\b", "hands crossed"), (r"\blean(?:s|ing|ed)\b", "lean"),
        (r"\b(?:scratch(?:es|ing)?|rubs?|strokes?) (?:the |my |your )?(chin|head|cheek|ear)\b", r"right hand \1"), (r"\b(?:covers?|covering) (?:the |my |your )?(mouth|eyes)\b", r"right hand \1"),
        (r"\bhead (?:up|back)\b", "chin up"), (r"\bhead (?:down|bowed|low)\b", "chin down"), (r"\bpalms (up|down|in|out|forward)\b", r"palm \1"), (r"\b(?:quiet|quietly|softer|softly|soft voice|whisper(?:s|ing|ed)?)\b", "quieter"),
        (r"\b(?:loud|loudly|shout(?:s|ing)?)\b", "louder"), (r"\b(?:slow|slowly)\b(?! nod| blink)", "slower"), (r"\b(?:fast|quick|quickly)\b", "faster"), (r"\b(?:deep breath|breathes? in|sigh(?:s|ing|ed)?|inhales?)\b", "deep breath")]
LOTS, LITTLE = r"\b(?:strongly|strong|very|big|wide|widely|broad|broadly|hard|fully|full|tight|tightly|really)\b", r"\b(?:slightly|slight|a bit|a little|little|small|soft|gentle|gently|barely|faint|faintly|half|tiny|light|lightly)\b"
# Where a right hand goes, in metres from the middle of the chest: right, up, forward. A left hand mirrors it.
SPOTS = {"chest": (.1, -.02, .26), "heart": (-.05, .02, .15), "chin": (.04, .22, .16), "cheek": (.1, .28, .13), "mouth": (.03, .27, .17), "head": (.13, .42, .06), "forehead": (.06, .4, .15), "ear": (.15, .32, .05), "hip": (.25, -.36, .08), "belly": (.04, -.22, .2),
         "out": (.42, -.05, .3), "side": (.5, -.05, .12), "up": (.26, .4, .24), "forward": (.14, .02, .5), "down": (.24, -.42, .1), "together": (.03, -.05, .28), "crossed": (-.13, -.04, .22), "eyes": (.04, .33, .14)}
INWARD = {"heart": "back", "chin": "back", "cheek": "in", "mouth": "back", "head": "down", "forehead": "down", "ear": "in", "hip": "in", "belly": "back", "chest": "in", "together": "in", "out": "up", "side": "forward", "up": "forward", "forward": "down", "down": "in", "crossed": "back", "eyes": "back"}
FINGERS = {"thumb up": (0, 1, 1, 1, 1), "thumbs up": (0, 1, 1, 1, 1), "peace": (.8, 0, 0, 1, 1), "point": (.7, 0, 1, 1, 1), "pointing": (.7, 0, 1, 1, 1), "finger": (.7, 0, 1, 1, 1), "fist": (.8, 1, 1, 1, 1), "pinch": (.45, .5, .3, .25, .2),
           "ok": (.45, .5, .1, .08, .05), "open": (0, 0, 0, 0, 0), "spread": (0, 0, 0, 0, 0), "flat": (.1, 0, 0, 0, 0), "relaxed": (.25, .3, .35, .4, .45)}
QUICK = {"wink": .28, "blink": .18}
NUMBER = r"(?:\d+(?:\.\d+)?|\.\d+)"
TIME = re.compile(r"(?<![\w.])(" + NUMBER + r")\s*s(?:ecs?|econds?)?\b", re.I)
STRENGTH = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?\s*%|\d*\.\d+|[01])(?![\w.])")
CHANGE = re.compile(r"\b(?:change|blend|fade|ease|shift|morph) (?:face )?(?:in)?to\b")
OVER = re.compile(r"\bover\s+" + TIME.pattern)
STORAGE = re.compile(r"^(save|record|end|use|recall|share) (?:my )?(?:face|expression)\b")
PARTS = re.compile(r"(&|\band\b|\bthen\b|\bwhile\b|(?<!eye contact )\bwith\b(?! palm))")
SLOW = re.compile(r"\b(?:slowly|gradually|slow)\b")
SUPPRESS = re.compile(r"\b(?:suppress(?:ed|ing)?|hold(?:ing)? back|restrained|stifled)\b")
AUTOMATIC = r"\b(?:auto|automatic|natural|normal)\b"
SKIN = {
    "blush": "blush", "blushing": "blush", "flush": "blush", "pale": "pale", "paleness": "pale", "go pale": "pale",
    "sweat": "sweat", "sweating": "sweat", "tears": "tears", "tear up": "tears", "cry": "tears",
    "watery": "watery", "watery eyes": "watery", "teary eyes": "watery", "eyes water": "watery", "pupil": "pupil", "pupils": "pupil",
    "pupil size": "pupil", "dilate pupils": "pupil", "constrict pupils": "pupil",
}
SWITCHES = {
    "blink off": ("blink", 0), "stop blinking": ("blink", 0), "blink on": ("blink", 1), "resume blinking": ("blink", 1),
    "steady gaze": ("steady", 1), "hold gaze": ("steady", 1), "steady eyes": ("steady", 1), "gaze auto": ("steady", 0),
    "resume breathing": ("breath", 1), "breathe normally": ("breath", 1), "release lids": ("release lids", 0),
    "release focus": ("focus", -1), "blink auto": ("blink", 1),
}
# What a vague word could have meant. The resident is told and can say it exactly the next time.
HINTS = [(re.compile(p), t) for p, t in (
    (r"\b(?:picks?|takes?|grabs?|puts?|places?|opens?|press|pulls?|push|walks?|go|goes|steps?|sits?|stands?|jumps?|merr|marr|vë)\b", "brackets move only your face, head and hands, own steps do the rest"),
    (r"\bhead\b", "say nod, shake head, tilt left or right, turn left or right, chin up or down"),
    (r"\b(?:eye ?)?brows?\b", "say brows up, brows down or left brow up"),
    (r"\b(?:eyes?|look|gaze|lids?)\b", "say look at a name, look up, down or away, squint, eyes wide or eyes closed"),
    (r"\b(?:mouth|lips?|face)\b", "say smile, frown, lips pressed, mouth corners up or down"),
    (r"\bbreath", "say deep breath, sigh or hold breath"), (r"\bvoice\b", "say quieter, louder, slower, faster, higher or lower"))]


def _lost(part):
    word = " ".join(re.sub(r"(?<![\w.])" + NUMBER + r" ?(?:s|%)?(?!\w)", " ", part).split())[:40] or part.strip()[:40]
    return word + next((" (" + hint + ")" for pattern, hint in HINTS if pattern.search(word)), "")


def _numbers(match):
    """[nod, 0.4, 2] is one movement with its strength and its seconds."""
    text = match.group(1)
    for raw in re.findall(NUMBER, match.group(2)):
        if float(raw) <= 1 and not STRENGTH.search(TIME.sub(" ", text)):
            text += " " + raw
        elif float(raw) > 5 and re.search(r"\b(?:turn|tilt|lean|nod|chin|head)", text):
            text += " " + raw + " degrees"
        elif not TIME.search(text):
            text += " " + raw + "s"
    return text


LONELY = re.compile(r"([^,;]*[^\W\d_][^,;]*)((?:[,;]\s*" + NUMBER + r"\s*(?=[,;]|$)){1,3})")
# Keep the old loose grammar for physical acts. Poses need an explicit name.
MUSCLES = [(key, re.compile(r"\b" + key.replace(" ", r"(?: \w+)? ") + r"\b"))
           for key in sorted(FACE, key=len, reverse=True)]
MUSCLE_NAMES = {part for pose in (*FACE.values(), *POSES.values()) for part in pose}
MUSCLE_NAMES.difference_update(("nod", "tilt"))  # Head controls are in degrees.
MUSCLE_NAMES.update(side + " " + one for one in PAIRED.values() for side in ("left", "right"))

# Keep single actions separate from the loose grammar. "Chin" and "lift"
# also occur in head gestures. Canonical names go through the same recorder.
ACTUATORS = {
    "frontalis inner": "lift inner brow", "frontalis outer": "lift outer brow",
    "corrugator": "draw brow inward", "procerus": "crease nose bridge",
    "orbicularis oculi lid": "shut eyelid", "orbicularis oculi ring": "squeeze eye ring",
    "levator palpebrae": "lift eyelid", "nasalis": "flare nostril",
    "levator labii": "lift upper lip", "zygomaticus major": "lift smile corner",
    "zygomaticus minor": "lift cheek pad", "risorius": "stretch corner",
    "orbicularis oris press": "press lip", "orbicularis oris pucker": "pucker lip",
    "orbicularis oris tighten": "tighten lip", "depressor anguli oris": "lower mouth corner",
    "depressor labii": "lower bottom lip", "mentalis": "raise chin pad",
    "masseter": "clench jaw", "temporalis": "brace temple", "platysma": "tense neck",
    "tongue": "extend tongue", "swallow": "swallow",
}
MOTOR = {word.replace(" ", ""): name for name, plain in ACTUATORS.items() for word in (plain, name)}
MOTOR.update({"innerfrontalis": "frontalis inner", "outerfrontalis": "frontalis outer",
              "orbicularisoculipalpebral": "orbicularis oculi lid", "orbicularisoculiorbital": "orbicularis oculi ring",
              "corrugatorsupercilii": "corrugator", "depressorlabiiinferioris": "depressor labii",
              "levatorlabiisuperioris": "levator labii", "levatorpalpebraesuperioris": "levator palpebrae"})
MUSCLE_NAMES.update(prefix + name for prefix in ("", "left ", "right ") for name in ACTUATORS)


def _motor(t, side, level, cue):
    clean = re.sub(r"\b(?:left|right|both|hold|keep|stay|strongly|slightly|muscle|my|the)\b", " ", t)
    name = MOTOR.get(re.sub(r"[\s_-]", "", clean))
    if not name:
        return None
    cue["moves"].append({"part": (side + " " + name).strip(), "amount": round(level, 3)})
    return .42 if name == "swallow" else True


def _words(text):
    return sum(any(ch.isalnum() for ch in span) for span in text.split())


class Line(str):
    """What is really said, with what the body does meanwhile."""
    express, tone, unknown = (), (), ()


def distinct_cues(text):
    """Collapse adjacent repeats before counting brackets or scheduling movements."""
    previous, end = None, 0

    def keep(match):
        nonlocal previous, end
        key = " ".join(match.group(1).casefold().split())
        repeated = key == previous and not text[end:match.start()].strip()
        previous, end = key, match.end()
        return "" if repeated else match.group()

    return SPOKEN.sub(keep, text)


def read(text):
    """Splits a line into the spoken words and the cues. Brackets nobody understands are reported, not guessed."""
    text, spoken, cues, tone, unknown, last, wait, before = str(text or ""), "", [], [], [], 0, 0, None
    if "[" not in text:
        return Line(text)
    text = distinct_cues(text)
    total = _words(SPOKEN.sub(" ", text))
    for m in SPOKEN.finditer(text):
        spoken += text[last:m.start()] + " "
        last = m.end()
        count = _words(spoken)
        rest = max(0, total - count)
        # After the last word there is nothing to wait for but its end.
        # Brackets in a row happen one after the other, like they are read.
        wait = 0 if before != count else wait
        end = .4 if count and count >= total else 0
        inner = m.group(1)[:200]
        begin = len(tone)
        _cue(inner, "start" if not count else min(count + 1, total), rest, cues, tone, unknown, round(end + wait, 2))
        for row in tone[begin:]:
            if count:
                row["at"] = count + 1
        if total and inner.strip().lower() in ("laugh", "laughs"):
            tone.append({"at": count + 1, "sound": "laugh"})
        own = TIME.search(inner)
        wait, before = wait + (min(6, float(own.group(1))) if own else 1.1), count
    line = Line(re.sub(r"\s+([,.!?;:])", r"\1", re.sub(r"\s+", " ", spoken + text[last:])).strip())
    if len(cues) > 32:
        unknown.append("movements after cue 32")
    if len(tone) > 6:
        unknown.append("voice changes after 6")
    line.express, line.tone, line.unknown = cues[:32], tone[:6], unknown[:4]
    return line


def _strength(match):
    raw = match.group(1)
    return min(1., float(raw.rstrip("% ")) / (100 if "%" in raw else 1))


def _stored(t, cue):
    match = STORAGE.match(t)
    verb = match.group(1)
    name = t[match.end():].strip()
    if verb == "end":
        cue["end"] = True
        return not name
    if verb in ("use", "recall"):
        verb = "use"
        strength = re.search(r"(?<=\s)" + STRENGTH.pattern + "$", name)
        if strength:
            cue["strength"] = _strength(strength)
            name = name[:strength.start()].strip()
        name, sep, author = name.partition(" from ")
        if sep:
            if not re.fullmatch(r"[\w'-][\w' .-]{0,47}", author):
                return False
            cue["by"] = author
    name = name.removeprefix("as ").removeprefix("called ")
    if name.startswith('"') and name.endswith('"'):
        name = name[1:-1]
    if not name[:1].isalnum() or not re.fullmatch(r"[\w' .-]{1,48}", name):
        return False
    cue[verb] = name
    return True


def _control(t, amount, cue):
    # Match a whole control so that "look at Nia's eyes" cannot become a skin or eyelid command.
    clean = re.sub(r"\b(?:keep|stay|for|slowly|gradually)\b", "", t)
    clean = " ".join(clean.split())
    auto = bool(re.search(AUTOMATIC, clean))
    key = re.sub(AUTOMATIC, "", clean).strip()
    if clean in SWITCHES:
        part, value = SWITCHES[clean]
    elif clean in ("release gaze", "release look"):
        part, value = "release gaze", 0
    elif key == "focus" and auto:
        part, value = "focus", -1
    elif match := re.fullmatch(r"focus (?:at )?(" + NUMBER + r") *(m|cm|metres?|meters?)", clean):
        part, value = "focus", float(match.group(1)) / (100 if match.group(2) == "cm" else 1)
        if not .15 <= value <= 100:
            return False
    elif key in ("lids", "eyelids") and (amount is not None or auto):
        part, value = ("release lids", 0) if auto else ("lids", amount)
    elif key in ("breath depth", "breath speed", "breath rate"):
        part = "breathDepth" if key == "breath depth" else "breathRate"
        value = -1 if auto else .5 if amount is None else amount
        if value >= 0 and not 0 <= value <= 1:
            return False
    else:
        key = re.sub(LOTS + "|" + LITTLE, "", key).strip()
        if key not in SKIN:
            return None
        part, value = SKIN[key], .65 if amount is None else amount
        if key == "dilate pupils":
            value = 1 if amount is None else amount
        elif key == "constrict pupils":
            value = 0 if amount is None else amount
        if auto:
            value = -1
    cue["moves"].append({"part": part, "amount": value})
    return True


def _combine(rows, cue, mix):
    # A saved pose must see preceding movements, even at the same timestamp.
    if rows:
        last = rows[-1]
        actions = ("save", "use", "record", "share", "end")
        if (not any(k in cue or k in last for k in actions) and not cue.get("replace")
                and all(last.get(k) == cue.get(k) for k in ("seconds", "after", "ease"))):
            moves = {m["part"]: m["amount"] for m in last["moves"]}
            for move in cue["moves"]:
                key, value = move["part"], move["amount"]
                if mix and key in moves and key in MUSCLE_NAMES:
                    value = round(min(1., value + moves[key]), 3)
                moves.pop(key, None)
                moves[key] = value
            last["moves"] = [{"part": k, "amount": v} for k, v in moves.items()]
            for key in ("look", "right", "left"):
                last[key] = cue[key] or last[key]
            if cue["look"]:
                last.pop("feature", None)
                if "feature" in cue:
                    last["feature"] = cue["feature"]
            return
    rows.append(cue)


def _parts(inner):
    for clause in re.split("([,;])", inner):
        # Names may contain ordinary words such as "and".
        if STORAGE.match(clause.strip()):
            yield clause
            continue
        if re.match(r"\s*mix(?:ed)?\b", clause):
            clause = re.sub(r"&|\b(?:and|with)\b", "+", clause)
        for phrase in PARTS.split(clause):
            if "+" not in phrase:
                yield phrase
                continue
            # A slow transition of a mixture moves all its muscles together.
            over = OVER.search(phrase)
            ease = over.group() if over else "over 1.2s" if SLOW.search(phrase) or CHANGE.search(phrase) else ""
            times = TIME.findall(OVER.sub("", phrase))
            duration = times[0] + "s" if len(times) == 1 else ""
            keep = "keep" if re.search(r"\bkeep\b", phrase) else ""
            for i, term in enumerate(phrase.split("+")):
                if i:
                    yield "+"
                if ease and not OVER.search(term):
                    term += " " + ease
                if duration and not TIME.search(OVER.sub("", term)):
                    term += " " + duration
                yield term + " " + keep


def _cue(inner, at, rest, cues, tone, unknown, after=0):
    # A movement without its own time relaxes a moment after the words it belongs to.
    usual = round(min(12, max(2.2, rest * .36 + 1.2)), 1)
    rows, looked, mix, denied = [], False, False, False
    inner = inner.lower().replace("’", "'")
    whole = bool(re.search(r",\s*(?:keep|hold)(?: it)?\s*$", inner))
    inner = re.sub(r",\s*(?:keep|hold)(?: it)?\s*$", "", inner)
    # A time on its own belongs to the movement before it.
    inner = re.sub(r"[,;]\s*(?:for )?(" + NUMBER + r") ?(s|sec|secs|seconds?)\b", r" \1\2", inner)
    if not STORAGE.match(inner.strip()):
        inner = LONELY.sub(_numbers, inner)
        if SHQIP.search(inner):
            for pattern, word in ALBANIAN:
                inner = re.sub(pattern, word, inner)
    for part in _parts(inner):
        if part == "then":
            after = round(after + .8, 2)
            mix = denied = False
            continue
        if part in (",", ";", "+", "&", "and", "while", "with"):
            mix = part == "+"
            if part in (",", ";"):
                denied = False
            continue
        if not part.strip():
            continue
        t = " ".join(part.split())
        command = STORAGE.match(t)
        if not command and re.match(r"^(?:save|record|share|recall|use)\b", t):
            unknown.append(part.strip()[:40])
            continue
        if denied or not command and re.search(r"\b(?:not|no|without|never|don t|don't|avoid|refuse|stop(?! blinking))\b", t):
            denied = True
            unknown.append(part.strip()[:40])
            continue
        # Only explicit vocal instructions affect the audio. A sad face alone stays visual.
        word_at = 1 if at == "start" else at
        vocal = {"laugh aloud":"laugh", "giggle":"giggle", "sigh":"sigh", "hm":"hm",
                 "gasp":"gasp", "breath":"breath", "cough":"cough", "hum":"hum", "humming":"hum"}
        style = {"whisper":"whisper", "whispers":"whisper", "whispering":"whisper", "excited voice":"excited",
                 "sad voice":"sad", "tired voice":"tired", "joking voice":"joking", "trail off":"trailing",
                 "trailing off":"trailing", "plain voice":"plain", "slow voice":"slow", "loud voice":"loud"}
        if t=="overlap" and word_at==1:
            tone.append({"overlap":1})
            continue
        tremble_text = re.sub(STRENGTH, " ", t).strip()
        if re.fullmatch(r"(?:voice )?(?:trembl(?:e|es|ed|ing)|quiver(?:s|ed|ing)|steady)(?: voice)?", tremble_text):
            amount = STRENGTH.search(t)
            value = 0 if tremble_text.startswith("steady") else (_strength(amount) if amount else .5)
            tone.append({"at":word_at,"tremble":value})
            continue
        if t in ("shout","shouting"):
            t="loud voice"
        if t in vocal or t in style or t in ("stress", "emphasize"):
            tone.append({"at":word_at, **({"sound":vocal[t]} if t in vocal else
                         {"style":style[t]} if t in style else {"stress":1})})
            continue
        cue = {"at": at, "moves": [], "look": [], "right": [], "left": []}
        if after:
            cue["after"] = after
        # Parse names before rewriting natural language. "My raised-eyebrow look" is a name.
        stored = command and command.group(1) not in ("use", "recall")
        if not stored and (over := OVER.search(t)):
            cue["ease"] = min(29.8, float(over.group(1)))
            t = t.replace(over.group(), " ")
        if not command and (CHANGE.search(t) or SLOW.search(t)):
            cue.setdefault("ease", 1.2)
            if CHANGE.search(t):
                cue["replace"] = True
                t = CHANGE.sub(" ", t)
            if t not in ("slow", "slowly") and "voice" not in t:
                t = SLOW.sub(" ", t).strip()
        time = None if stored else TIME.search(t)
        seconds = min(30.0, float(time.group(1))) if time else None
        if time:
            t = (t[:time.start()] + " " + t[time.end():]).strip()
            t = re.sub(r"\bfor\s*$", "", t).strip()
        keep = whole or bool(re.search(r"\bkeep\b|\bhold\b(?! breath| back)|\bstay\b", t))
        if command:
            if not stored:
                t = re.sub(r"\s+(?:keep|hold|stay)$", "", t)
            if not _stored(t, cue):
                unknown.append(part.strip()[:40])
                continue
            cue["seconds"] = 0 if stored or keep else seconds or max(usual, cue.get("ease", 0) + .2)
            if "use" in cue and not keep and not seconds:
                cue["natural"] = True  # A line's default hold must not retime a recording.
            rows.append(cue)
            continue
        t = " " + re.sub(r"[^\w\s.'%°-]", " ", t).strip() + " "
        # "look left, then right" goes on looking.
        if looked and re.fullmatch(r"\s*(?:to the )?(?:left|right|up|down|away|back)\s*", t):
            t = " look" + t
        turn = re.search(r"(\d+(?:\.\d+)?) ?(?:°|deg(?:rees)?\b)", t)
        t = t.replace(turn.group(0), " ") if turn else t
        much = None if t.startswith(" focus ") else STRENGTH.search(t)
        amount = None
        if much:
            amount = _strength(much)
            t = t.replace(much.group(0), " ")
        elif re.search(LOTS, t):
            amount = 1
        elif re.search(LITTLE, t):
            amount = .35
        level = .65 if amount is None else amount
        side = "left" if re.search(r"\bleft\b", t) else "right" if re.search(r"\bright\b", t) else ""
        extra = []
        done = _motor(t, side, level, cue)
        if done is None:
            done = _control(t, amount, cue)
        if done is None:
            for pattern, word in SAME:
                t = re.sub(pattern, word, t)
            t = re.sub(r"\s+", " ", t)
            if not side and t.startswith((" lean ", "lean ")) and (way := re.search(r"\b(left|right) slightly\b", t)):
                side, level = way.group(1), .1
            done = _part(t, side, level, amount, turn and min(75.0, float(turn.group(1))), at, seconds, keep, cue, extra, tone)
        elif done and (re.search(AUTOMATIC, t) or t.strip() in ("release lids", "release focus", "release gaze", "release look", "blink on", "resume breathing", "resume blinking", "breathe normally")):
            keep = seconds is None
        looked = bool(cue["look"])
        if not done:
            unknown.append(_lost(part))
            continue
        if cue["moves"] or cue["look"] or cue["right"] or cue["left"]:
            length = done if isinstance(done, float) else usual
            cue["seconds"] = 0 if keep else seconds or max(length, round(cue.get("ease", 0) + .2, 2))
            _combine(rows, cue, mix)
        for row in extra:
            if after:
                row["after"] = round(row.get("after", 0) + after, 2)
            if "ease" in cue:
                row["ease"] = cue["ease"]
            rows.append(row)
    # Split only after mixing so a large blend keeps every muscle and each
    # optional hand, target or transition is applied exactly once.
    for row in rows:
        moves = row["moves"]
        cues.append({**row, "moves": moves[:12]})
        for start in range(12, len(moves), 12):
            timing = {k: row[k] for k in ("at", "after", "seconds", "ease") if k in row}
            cues.append({**timing, "moves": moves[start:start + 12], "look": [], "right": [], "left": []})


def _name(text):
    return re.sub(r"\s+", " ", re.sub(LITTLE + "|" + LOTS + r"|\b(?:again|now|directly|briefly|for)\b", " ", text)).strip()[:40]


def span_of(degrees, usual):
    return round(min(40.0, degrees if degrees is not None else usual), 1)


def _target(cue, text):
    # cues.resolve follows names and rewrites look[0] to world coordinates.
    # The feature stays on the cue so we can still aim below the eye line.
    name = _name(text)
    if match := re.fullmatch(r"(?:(.+?)(?:'s|')? )?(eyes|mouth|lips)", name):
        name, feature = match.groups()
    elif match := re.fullmatch(r"(eyes|mouth|lips) of (?:the )?(.+)", name):
        feature, name = match.groups()
    else:
        feature = None
    if feature:
        cue["feature"] = "eyes" if feature == "eyes" else "mouth"
        name = {"his": "him", "their": "them", "your": "you"}.get(name, name or "partner")
    if not name:
        return False
    cue["look"] = [{"at": name}]
    return True


def _pose(t):
    words = re.sub(LOTS + "|" + LITTLE + r"|\b(?:left|right|side|on|only|for|keep|hold|stay|a|an|my|the|mixed|mix|show|look|face|expression)\b", " ", SUPPRESS.sub(" ", t))
    words = " ".join(words.split())
    return POSES.get(ALIASES.get(words, words))


def _part(t, side, level, amount, degrees, at, seconds, keep, cue, extra, tone):
    has = lambda pattern: re.search(r"\b(?:" + pattern + r")\b", t)
    if re.fullmatch(r"\s*(?:(?:the|my|your) )?(?:brows?|eyes?|gaze|jaw|mouth|lips|shoulders?|breath(?:ing)?|head|voice) (?:is |are |stays? )?(?:soft|steady|still|calm|even|easy|level)(?: again)?\s*", t):
        return True  # That is how it already is.
    if has("relax|neutral|let go|calm face|release") and not has("hand|hands|fingers"):
        extra.append({"at": at, "seconds": 0, "moves": [{"part": "relax", "amount": 0}], "look": [], "right": ["release"], "left": ["release"]})
        return True
    if has("hold breath|holds breath"):
        cue["moves"].append({"part": "breath", "amount": 0})
        return float(seconds or 4)
    if has("deep breath"):
        cue["moves"] += [{"part": "nod", "amount": 5}, {"part": "jaw open", "amount": .12}]
        return 1.4
    # Hands
    if has("hand|hands|arm|arms|palm|finger|fingers|fist|fists|thumbs?|shrug|points?|pointing"):
        aim = re.search(r"\bpoint(?:s|ing)?\b.*?\b(?:at|to|toward|towards) (?:the |my |your )?(.+?) *$", t)
        if aim:
            cue[side or "right"] = [{"point": _name(aim.group(1))}]
        else:
            _hand(t, side, cue)
        return True
    if has("lean|bow|bend"):
        size = span_of(degrees, 8 + 16 * level)
        cue["moves"].append({"part": "bend", "amount": size * (-1 if side == "left" else 1)} if side and not has("forward|back|toward|towards|in") else {"part": "lean", "amount": round(size * .7, 1) if has("back|away") else -size})
        toward = re.search(r"\b(?:to|toward|towards|over to) (?:the |my |your )?(.+?) *$", t)
        if toward:
            cue["look"] = [{"at": _name(toward.group(1))}]
        return True
    # Head and eyes
    span = degrees
    if has("nod") or has("shake head"):
        axis, size = ("nod", -(span or 13 * (.6 + level * .6))) if has("nod") else ("turn", span or 17 * (.6 + level * .6))
        # Down and up again, or left and right. A longer time makes a slower one.
        beat = max(.16, min(.6, (seconds or 1.0) / (4 if axis == "nod" else 5)))
        extra += [{"at": at, "after": round(i * beat * 1.15, 2), "seconds": round(beat, 2), "moves": [{"part": axis, "amount": round(v, 1)}], "look": [], "right": [], "left": []}
                  for i, v in enumerate((size, -size * .25, size * .8) if axis == "nod" else (-size, size, -size * .8, size * .5))]
        return True
    if has("chin up|chin down"):
        cue["moves"].append({"part": "nod", "amount": round((span or 8 + 14 * level) * (1 if has("chin up") else -1), 1)})
        return True
    if has("tilt"):
        cue["moves"].append({"part": "tilt", "amount": round((span or 6 + 12 * level) * (-1 if side == "left" else 1), 1)})
        return True
    if has("turn|turns") and not has("look"):
        cue["moves"].append({"part": "turn", "amount": round((span or 14 + 26 * level) * (-1 if side == "left" else 1), 1)})
        return True
    face, _, target = t.partition(" at ")
    pose = _pose(face)
    if not pose and re.search(r"\b(?:genuine|genuinely|polite|politely)\b", face) and "smile" in face:
        return False
    if not pose and (has("look|eyes on|eye contact") or has("eyes up|eyes down|eyes left|eyes right")):
        name = re.search(r"\b(?:look (?:back )?(?:at|to|toward|towards|into)|eyes on|eye contact with) (?:the |my )?(.+?) *$", t)
        if name and name.group(1).strip() not in ("up", "down", "left", "right", "away"):
            return _target(cue, name.group(1))
        elif has("eye contact"):
            return _target(cue, "partner's eyes")
        elif has("away"):
            cue["look"] = [{"turn": -.6 if side == "left" else .6, "pitch": -.12}]
        elif has("around"):
            extra += [{"at": at, "after": i * .8, "seconds": .8, "moves": [], "look": [{"turn": v, "pitch": 0}], "right": [], "left": []} for i, v in enumerate((-.7, .7))]
        elif has("up"):
            cue["look"] = [{"turn": 0, "pitch": .2 + .4 * level}]
        elif has("down"):
            cue["look"] = [{"turn": 0, "pitch": -.25 - .4 * level}]
        elif side:
            cue["look"] = [{"turn": (-1 if side == "left" else 1) * (.25 + .5 * level), "pitch": 0}]
        else:
            return False
        return True
    # The face: the longest name that fits, then its muscles
    plain = re.sub(r"(?<!jaw )(?<!mouth )\b(?:left|right) ", "", face)
    name = next((key for key, pattern in MUSCLES if pattern.search(plain)), "")
    if not name and not pose:
        # The voice
        if len(t.split()) > 4:
            return False
        for word, row in (("quieter", {"volume": 45 if level < 1 else 25}), ("louder", {"volume": 100}), ("slower", {"rate": -3 if level < 1 else -5}), ("faster", {"rate": 3 if level < 1 else 5}), ("higher", {"pitch": 4}), ("lower voice|deeper", {"pitch": -4})):
            if has(word):
                tone.append(row)
                return True
        if t.strip() == "lower":
            tone.append({"pitch": -4})
            return True
        if has("pause"):
            tone.append({"at": 1 if at == "start" else at, "ms": int(max(50, min(2000, (seconds or .6) * 1000)))})
            return True
        return False
    muscles = pose or FACE[name]
    if side and name in ("cheek sucked", "cheeks sucked"):
        muscles = {k: v for k, v in muscles.items() if k != "lips pushed out"}
    if name == "yawn" and not pose:
        cue.setdefault("ease", .48)
    if pose is POSES["genuine smile"] and not side:
        # A small gap reveals the incisors. An isolated corner has no jaw hinge.
        muscles = {**muscles, "jaw open": .22}
    if pose is POSES["doubt"] and not side:
        # The default has two contrasting brows. A chosen side moves only that side.
        muscles = {**muscles, "left brow down": .64, "left squint": .48}
        side = "right"
    if pose is POSES["contempt"] and not side:
        muscles = {**muscles, "left mouth corner down": .54, "left lips pressed": .34}
        side = "right"
    if name in ("smirk", "wink") and not side:
        side = "right"
    if name in QUICK or name in ("tongue out", "yawn", "eyes closed", "eye closed"):
        level = 1 if amount is None else level
    if target:
        _target(cue, target)
    if SUPPRESS.search(t):
        # A guarded mouth and a trace of the chosen movement. No full laugh pulse.
        muscles = {k: v * .32 for k, v in muscles.items() if k not in ("jaw open", "laugh")}
        muscles["lips pressed"] = .64
    for muscle, share in muscles.items():
        part = side + " " + PAIRED[muscle] if side and muscle in PAIRED else muscle
        if muscle == "tilt" and side == "left":
            share = -share
        cue["moves"].append({"part": part, "amount": round(level * share, 2)})
    if name in QUICK and not seconds and not keep:
        # A wink must not end a smile that stands in the same brackets.
        quick, cue["moves"] = cue["moves"], []
        extra.append({"at": at, "seconds": QUICK[name], "moves": quick, "look": [], "right": [], "left": []})
    return True


def _hand(t, side, cue):
    if re.search(r"\b(?:relax|down|release|rest|drop|lower)\b", t) and not re.search(r"\bpalm down\b", t):
        for s in [side] if side else ["right", "left"]:
            cue[s] = ["release"]
        return
    shrug = "shrug" in t
    sides = [side] if side else ["right", "left"] if shrug or re.search(r"\b(?:both|hands|arms|palms|fists)\b", t) else ["right"]
    palm = re.search(r"\bpalms? (?:facing )?(up|down|in|out|forward|back)\b", t)
    body = t.replace(palm.group(0), " ") if palm else t
    fingers = next((v for k, v in FINGERS.items() if re.search(r"\b" + k + r"s?\b", body)), FINGERS["relaxed"])
    spot = "out" if shrug else next((k for k in SPOTS if re.search(r"\b" + k + r"\b", body.replace("thumbs up", " ").replace("thumb up", " "))), "chest")
    facing = palm.group(1) if palm else "up" if shrug else INWARD[spot]
    for s in sides:
        x, y, z = SPOTS[spot]
        cue[s] = [{"at": [x if s == "right" else -x, y - (.08 if shrug else 0), z], "palm": facing, "fingers": list(FINGERS["open"] if shrug else fingers), "spread": .6 if re.search(r"\b(?:open|spread|wide)\b", body) or shrug else .25}]
