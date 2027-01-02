export default {
  "patterns": {
    "uuid":"[0-9a-fA-F-]{36}", "clip":"[a-fA-F0-9]{8}-[0-9]+", "noteClip":"note-[0-9a-fA-F-]{36}", "photo":"data:image/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}", "color":"#[0-9a-fA-F]{6}",
    "timestamp":"[0-9]{1,16}(?:[.][0-9]+)?", "consoleId":"[A-Za-z0-9_-]{1,40}", "uiName":"[^\\u0000-\\u001f]{1,60}", "cameraReference":"(?:(person|item|thing):[^\\u0000-\\u001f]{1,96})?",
    "personName":"[^\\u0000-\\u001f<>{}|\\[\\]\\\\]{1,16}", "viewerName":"[^\\u0000-\\u001f<>{}|\\[\\]\\\\]{1,26}", "viewerWish":"[^\\u0000-\\u001f<>{}|\\[\\]\\\\]{1,110}",
    "gardenEvent":"(planted a|watered the|harvested a) (carrot|potato|tomato|onion|corn|basil|pumpkin|strawberry|sunflower|tulip|lavender)"
  },
  "A": {
    "full": true, "engineId": true, "closed": true, "snap": "scene",
    "blocks": ["geometry"], "forms": ["geometry"], "sheets": "ink", "inks": "ink", "inkTail": "ink"
  },
  "S": {"host": {
    "inside": true, "saved": "=Saved|Saving…|Save failed", "worldSpeed": true, "speechSlow": true, "seatPose":{"op":"=sit|stand","at":"number"},
    "phoneWaiting": true, "damaged": ["=Damaged entry"], "settings": {"speed": true},
    "hud": {"n": true, "clock": true, "near": [{"$": "name kind d x y z"}], "smell": [true], "touch": [true]}
  }},
  "P": {"host": {"saved": "=Loaded|Saved|Saving…|Save failed", "phone": {
    "names": [true], "owners":{"*":"uuid"}, "messages": [], "call": {"live": [true], "ringing": [true], "from": true, "at": true, "next": "number", "lines": []}
  }}},
  "M": {"ownerPhone": {"clip": "noteClip", "failed": "boolean", "reply": "uuid", "phone": {
    "names": [true], "owners":{"*":"uuid"}, "messages": [{"$": "id from text at clock voice", "to": [true], "read": {"*": "number"}, "picture": "photo"}],
    "call": {"live": [true], "ringing": [true], "from": true, "at": true, "next": "number", "lines": [{"$": "from text at clock"}]}
  }}},
  "H": {"error": "=The save failed, so the room stays open.|Not connected right now.|Message not sent. Check the text and recipient.|That did not work. See Director.", "note": "=Stop first.|This ride is off.|This step can no longer be undone.|This step can no longer be redone.|Undo only covers changes made since the world was opened|There is nothing to redo.|Leo is standing there.|Nia is standing there.|You are standing there.|The building has changed since it was stamped.|That building already exists.|This area is locked.|That cell is occupied.|Ask recorded in chat only. Mind is offline. Connect a model and send again for a reply.|Activity unavailable while offline. Use a built-in order or Stage.|Planning is offline. Use a built-in order or Stage.|Chat only. No residents are here.|Chat only. The recipient and the address disagree. Check both before sending an order.|Chat only. Try “walk two steps forward”, “turn right” or “jump”. Ask needs a connected model.|Order could not start. Check the resident panel.|Message not sent. Check the text and recipient.|Sounded the horn.|Signalling left.|Signalling right.|Indicators off.|Dents repaired.|No boot fitted.|No wipers fitted.|lights on.|lights off.|wipers on.|wipers off.|boot on.|boot off.", "receipt": "uuid", "ok": true},
  "preferences":{"layouts":[{"$":"crew side","name":"uiName","panel":"uiName","view":"uiName","follow":"uiName"}],"toured":"boolean","subpages":{"*":"uiName"},"crewWidth":"number","sideWidth":"number","crewState":"=closed|normal|full","sideState":"=closed|normal|full","graphics":{"base":"=low|mid|high","detail":"number","auto":"boolean","shadows":"=off|low|medium|high","effects":"=low|medium|high","surfaces":"=low|medium|high","size":"=low|medium|high","world":"=simple|full"},"quality":"=low|mid|high","$":"tags master voice piano effects music panel crew side speech sayNow liveMicDelay guiRepair"},
  "signal":{"kind":"=note|error","at":true,"text":"=That did not work. See Director.|Open Director first."},
  "ink": {"wall": "inkValue", "garden": "inkValue"},
  "inkValue":{"$":"id at by side part place paper width tool layer opacity color fill pattern","shape":[[["number"]]],"trace":["number"],"pressure":["number"],"contactStep":"boolean"},
  "artwork":{"+":"geometry","lines":"inkValue"},
  "scene": {
    "$": "time locked boxOpen scenery paused artShow drawSpeed materialRev roadRev noteRev deskLoad basket built",
    "people": {"*": "person"}, "items": {"*": {"$":"x y z hidden"}}, "gear": {"*":"gear"},
    "sky": {"$":"hour rate weather lights until sync seen seenHour lst rise set light","sun":"geometry","moon":"geometry","planets":[{"$":"name az alt mag"}]},
    "printer":{"$":"name by layers x y z done total more progress","@":"to next"},"pot":"geometry","scope":{"$":"by name at az alt fov ra dec"},"score":"geometry","spin":{"*":"geometry"},"darts":["geometry"],
    "arenaSite":"geometry","arena":"arena","fabrication":{"legacy":"job","queue":["job"],"tray":"job","spools":[true],"$":"reserve capacity"},"clothPanel":{"rev":true,"pos":[true],"broken":[true]},"consoleLeads":["consoleLead"],
    "caption":"caption","voiceCut":{"*":"number"},"madeSoundEvent":{"$":"id x y z at","asset":"asset"},"madeAssets":{"*":"asset"},
    "pcs":{"leo":"pc","nia":"pc"},"wildlife":{
      "enabled":true,"list":[{"$":"id kind name x y z yaw phase headYaw walk mode hunger sleep curiosity","learned":["=sit|down|stay|come|fetch|drop|paw|speak"],"trust":{"*":"number"}}],
      "food":[{"$":"id kind x y z available"}],"events":[{"$":"id kind animal x y z at food egg"}]
    },
    "featured":"artwork","printPiece":"piece","preview":"geometry","materials":{"*":"geometry"},"materialSample":{"by":true,"recipe":"geometry"},
    "phoneDisplays":{"*":{"$":"id color faceDown torch on battery charge silent time","buzz":"number","background":"=lagoon|dusk|sand",
      "app":"=Home|Guest|Lights|Games|Calculator|World|Map|Clock|Weather|Music|Radio|Timer|Alarm|Calendar|Torch|Silent|Case|Background|Settings|Charge","map":[{"$":"id x z"}]}},
    "types":{"*":{"$":"id name by version at parent form color material family dir solid weight hardness slick bouncy soft warm price use part glow litColor clear voxels ref","base":"surface","faces":{"*":"surface"},"sound":"geometry","rules":[{"$":"when seconds bounce","sound":"geometry"}],"assets":{"*":"geometry"}}},"blocks":{"*":"geometry"},"forms":["geometry"],"shots":["geometry"],"roads":["geometry"],"things":["thing"],
    "notes":{},"work":"work","deskPhotos":[],"deskQueue":["geometry"],"libraryIndex":[],"desk":"desk","fileIndex":[], "monitor":"monitor","screen":"screen",
    "cast":{"*":{"look":"look"}},
    "paint":["geometry"],"minds":{"*":{"residentId":"uuid","thinking":true,
      "icon":"=·|✎|▦|▩|⚙|⚽|➜|❧|♪|✦|◍|⌗|❀|❝|✋|⌨|♨|☾|▣|✐|●|☁|☀|↕|☺|◌|–|◉",
      "label":"=Free|Listening to the stream|Deciding what to do|On the way|Following|Walking in circles|Riding|Greeting|Kicking the ball|Moving|Looking|Drawing|Getting a pen|No pen is free|Putting something down|Paused|Waiting for the board|Walking to the board|Thinking about the next stroke|Positioning the pen|Finishing the drawing|Building|Building outside|Inventing|Playing football|Busy|Out for a walk|Making music|Dancing|Shooting hoops|Tic-tac-toe|Gardening|Talking|High five|At the computer|Cooking|At the telescope|In the gallery|Writing|Having a snack|Sleeping|Changing the lights|Stretching|Being themselves|Looking around|Doing nothing|Watching",
      "doing":{"$":"kind progress at","on":"number","make":"number","finished":"boolean"}}},
    "flag":"geometry","events":[{"$":"id at who kind lot","text":{"?kind":{"thanks":true,"game":"=won|finished a round. It is a draw","garden":"gardenEvent"}},"ask":{"?kind":{"thanks":true}}}],"garden":["geometry"],"hoops":{"*":"geometry"},"game":{"@":"cells pair last","$":"turn over","score":{"*":"number"}},
    "soccer":{"$":"red blue lost","@":"last goal","teams":{"*":"=red|blue"}},
    "requests":[{"$":"id kind label idea user who"}],"credits":[[true]],"poll":{"$":"id ends done winner","options":[{"$":"kind label votes"}]},
    "show":{"$":"title voice names bodies bubbles captions figures","chatLive":"boolean","goal":{"$":"label target mode now"},"production":{"$":"screen theme replay"},"streamCamera":{"mode":"=auto|follow|close|two|shoulder|gaze","primary":"cameraReference","secondary":"cameraReference","hold":"boolean","rack":"boolean","strength":"number"}},
    "engine":{"ready":true,"label":"=Scripted demo, no AI|Their minds are asleep|Local|Vast|Manual|Connected"},"stage":{"$":"active backdrop light beat bpm marks camera speed","people":{"*":{"$":"on keep frozen"}},
      "chat":{"enabled":"boolean","current":{"who":"=Leo|Nia|both","mode":"=ask|order","user":"viewerName","text":"viewerWish"},
        "poll":{"left":"voteSeconds","options":[{"who":"=Leo|Nia|both","text":"viewerWish","votes":"voteCount"}]},
        "thanks":{"user":"viewerName"},"refusal":{"text":"=Please keep stage wishes kind, safe and family-friendly."}}},
    "plot":"geometry","musicKeys":[{"$":"id at midi velocity instrument","source":"timestamp"}],"musicIndex":{"songs":[{"$":"title author version"}],"sounds":["geometry"],"rev":true},
    "instruments":{"*":"geometry"},"musicLevels":{"*":true},"tune":{"$":"id title author key bpm meter length at by over studio device radio","@":"notes bars chords credits players instruments","levels":{"*":"number"}},"world":["geometry"],"gallery":["artwork"],
    "notes2":[{"$":"id at by text x y z"}],"boardTitle":"artTitle","gardenTitle":"artTitle","felled":["geometry"],"makes":[{"$":"id name by at x y z w h d done undone open printed turn plan"}]
  },
  "consoleLead":{
    "devices":{"supply":"consoleId","console":"consoleId","tv":"consoleId","controller":"consoleId","powerLead1":"consoleId","powerLead2":"consoleId","controllerCable":"consoleId","videoCable":"consoleId"},
    "cables":{"lead1":["=supply.1|supply.2|console.power|tv.power"],"lead2":["=supply.1|supply.2|console.power|tv.power"],"controller":["=pad.out|console.pad"],"display":["=console.video|tv.video"]},
    "hidden":["consoleId"],"sockets":{"supply":"consoleSocket","console":"consoleSocket","tv":"consoleSocket","controller":"consoleSocket"}
  },
  "consoleSocket":{"yaw":"number","half":["number"]},
  "piece":{"thing":"thing","@":"lines cells forms","$":"kind name ref span layers support unit large block count model","assets":{"*":"geometry"}},
  "artTitle":{"$":"title by series"},
  "surface":{"$":"color material drawing","@":"paths rows lines","colors":{"*":"color"}},
  "job":{"$":"id name by kind count cost layers support remaining progress paused"},
  "asset":{"$":"hash kind bytes format triangles name by size style material width height duration volume surface sourceSize","bounds":[true]},
  "arena":{
    "league":{"$":"game closed","rows":[{"$":"name points played diff out"}]},
    "votes":{"*":"number"},"cheers":[true],
    "match":{"$":"id game phase left round rounds event note winner","@":"leg players score cue ball route rebound grid","gear":[{"$":"side blade tech"}]}
  },
  "gear":{
    "$":"x y z yaw v steer angle on rider passenger turned brake throttle signal lights wipers boot roll pitch bounce horn warning done massKg",
    "doors":{"$":"-1 1"},"belts":{"$":"-1 1"},"@":"trailer centreM",
    "damage":{"?number":true,"*":"boolean"},"physics":"=running|error|held|stored|loading",
    "readings":{"*":{"$":"contactN wet impactN radSec slipMps contact tiltRad distanceM angleRad loadNm travelM speedMps reactionN"}},
    "faults":[{"$":"part port code"}],
    "pose":{"*":{"$":"x y z qx qy qz qw angle"}},"smoke":{"*":"number"},"controls":{"*":"number"},"signals":{"*":{"$":"on phase lit lumens smoke plus minus amps powered radSec loadNm"}},
    "display":{"part":true,"frame":"monitor"}
  },
  "thing":{
    "$":"id name by at x y z yaw size big vehicle done on speed steer turned v tone ref body assembly bodyKg madeSize madePaint printSpan material appearance kg keep rider passenger",
    "what":"=ride as driver or passenger","@":"parts does chassis components half links wheels seat",
    "made":"asset","madeSound":"asset","printed":"piece"
  },
  "look":{
    "$":"skin hair shirt pants outfit style size tag roots headwear beard body","height":"lookHeight","build":"lookBuild",
    "face":{"[]":["number"],"$":"jaw cheeks nose lips eyes spacing brow chin age tone freckles beard"},
    "makeup":{"$":"lips cheeks lids"},
    "wear":{"ids":[true],"colours":{"*":{"$":"color pattern sleeve print","lines":"geometry","?string":"color"}}}
  },
  "desk":{
    "$":"rev by off at screen",
    "app":"=home|files|text|table|notes|calculator|code|terminal|calendar|paint|pictures|music|model|workshop|blocks|messages|camera|sky|map|wiki|diary|database|maker|games|slides|monitor|printer|settings",
    "ui":{"$":"theme max quiet off wh watts slide","position":"geometry"},
    "doc":{"by":true,"messages":[],"points":[{"$":"name x z kind"}]}
  },
  "monitor":{"$":"w h bg serial frames by running graphic visual ms","ops":[],"tones":[["number"]]},
  "screen":{"$":"id at by off"},
  "work":{"rev":true,"solids":{"draft":null,"*":"geometry"}},
  "pc":{"input":true,"screenChosen":true,"layout":"geometry","gesture":{"$":"by at until mouse rate count"},"desk":"desk","work":"work","monitor":"monitor","screen":"screen"},
  "caption":{"$":"id who text at until elapsed seconds stop clock audioDelay","key":"clip","words":[[true]],"word":[true],"part":"geometry","other":"caption"},
  "person":{
    "$":"x y z yaw pitch crouch poseCut walk held heldLeft belt pocket speaking away offer asleep seated sitProgress ground ride air vy deskPC handMode facing blink brace recline pointing flying edgeTilt",
    "joints":{"*":"number"},"@":"knees elbows lean fall teleportEffect lastTransfer posture pedals",
    "goals":{"@":"left right leftElbow rightElbow leftFoot rightFoot leftKnee rightKnee"},
    "face":{"$":"ease blink breath steady focus laugh pulse blush pale sweat watery tears","breathDepth":"number","breathRate":"number","@":"head lids skin","gaze":{"+":"geometry","peer":"personName"},"v":{"*":"number"},"pulls":{"*":"number"}},
    "action":{"$":"op at t duration elapsed span start end hand side target id index kind phase progress angle height speed turn begin on arrived nib seconds board amount color width bend joint yaw pitch thrown power arc aim az alt fov","muscleIndex":"number","muscleLevel":"number","bowed":"number","came":"boolean","run":"boolean","both":"boolean","standing":"boolean","riseFloor":"boolean","spoon":{"tip":"worldPoint","grip":"worldPoint"},"from":"geometry","to":"geometry","point":"geometry"},
    "hand":"geometry","left":"geometry","motor":"motorPose","feet":"geometry","pose":"geometry","lower":"geometry","gaze":"geometry","head":"geometry","seatContact":"geometry","sharedGrip":"geometry","grip":"geometry","expression":"geometry","gesture":"geometry","body":"geometry"
  },
  "motorPose":{"+":"geometry","left":"armPose","right":"armPose","approach":"approachPose","boarding":"number","boardWork":"number","boardHigh":"number","seatSway":{"x":"number","z":"number"}},
  "approachPose":{"x":"number","z":"number","yaw":"number","bend":"number","shift":"number","drop":"number","lean":"number","turn":"number","crouch":"number"},
  "worldPoint":{"x":"number","y":"number","z":"number"},
  "armPose":{"+":"geometry","axis":"poseAxis","keyed":"poseUnit","keyNormal":"poseAxis","gripAxis":"gripAxis","musicAim":"poseAxis","seatedKeys":"boolean","pads":"fingerPads","hover":"fingerPads",
    "nib":{"+":"geometry","pads":"fingerPads","upright":"boolean"},"stick":{"x":"number","y":"number","z":"number","instrument":"=drums|marimba"}},
  "gripAxis":{"x":"poseDirection","y":"poseDirection","z":"poseDirection","weight":"poseUnit"},
  "poseAxis":{"x":"poseDirection","y":"poseDirection","z":"poseDirection"},
  "fingerPads":{"thumb":"fingerPad","index":"fingerPad","middle":"fingerPad","ring":"fingerPad","pinky":"fingerPad"},
  "fingerPad":{"x":"poseCoordinate","y":"poseCoordinate","z":"poseCoordinate","weight":"poseUnit","pressWeight":"poseUnit","reachFloor":"poseUnit"},
  "ranges":{"poseUnit":[0,1],"poseDirection":[-1,1],"poseCoordinate":[-256,256],"lookHeight":[0.5,3],"lookBuild":[-1,1],"voteSeconds":[0,120],"voteCount":[0,8192]},
  "geometry":{"@":"x y z w h d r u v a b c i j k n x1 y1 z1 x2 y2 z2 yaw pitch roll id at by kind name title size color colour mat material shape type pos rot scale width height keep depth radius length count total value axis points vertices indices normals positions faces edges parts turn tilt moves spin speed angle phase start end time duration elapsed done undone printed progress open active enabled on off rev state next mode mark marks light camera screenChosen hidden blocked burst rest last target lot cells lines strokes paths path forms list tray legacy queue spools reserve capacity surface item big vehicle rider steer turned does driver passenger wheel wheels walk hunger sleep curiosity trust learned headYaw food goal red blue lost teams pair score shots made run az alt lit waxing level gain volume instrument key note keys octave beat bpm beats over played pitch pan velocity from to front back top bottom left right up down forward side center position direction offset anchor normal support contact slope pivot plant bend nib medium pigment pose stance weight lean relax reach advance stool cycle arm bank elbow nod twist drive close drop fall fallSide fallForward fallRoll shift curl thumb index middle ring pinky effort load busy part reachGap elbowError error clipped gripHeight pressing spread prepare returning follow legEffort legFatigue landing eyes lids brow brows mouth jaw smile cheeks lips look head neck chest torso waist shoulder shoulders hands fingers hips legs knee ankle foot feet body face gaze blink base tip grip rotation quaternion stretch flex lift push pull swing swingLeft swingRight step stride distance fraction t dt opacity alpha sizeX sizeY sizeZ texture rough metal transparent smooth seed layers columns rows row column grid board pieces blocks solids spool nozzle bed head progress fraction data samples rate channels wave loop track tracks events notes bars chords drums cell grown water slot series nx ny nz make role finish line ref helpers layer pressure trace tool fill pattern paper place until both reachGap skin blush pale sweat watery tears flow held ease pulse breath steady feature of who point byEyes headPitch eyeYaw eyePitch vx vy vz bounced age seat sound strength density north south east west f op nodes root params links model bounds lo hi min max center profile path bevel segments faces uv colors kg kW thrust hip paint half ratings grip density friction coat brush bumps floats family process group bar pedal patch studio detune attack release wave cutoff resonance sustain decay glow unit two single cabin palm press cx cy stroke stroke-width clear grain sheen scatter iris heat conductivity conducts slippery burns breaks ior wear"
  }
}
