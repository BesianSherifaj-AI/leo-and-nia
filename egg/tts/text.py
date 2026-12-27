"""Small, offline pronunciation front end. Keep each caption word's UTF-16 span."""
from dataclasses import dataclass
import json
import re
import unicodedata
import zipfile

DIGITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split()
LETTERS = "ay bee see dee ee eff gee aitch eye jay kay el em en oh pee cue are ess tee you vee double-you ex why zee".split()
UNITS = {"ms":"millisecond", "s":"second", "min":"minute", "h":"hour", "kg":"kilogram", "g":"gram",
         "km":"kilometer", "m":"meter", "cm":"centimeter", "mm":"millimeter", "hz":"hertz", "khz":"kilohertz",
         "mb":"megabyte", "gb":"gigabyte", "px":"pixel", "%":"percent", "°c":"degree Celsius", "°f":"degree Fahrenheit",
         "l":"liter", "ml":"milliliter", "w":"watt", "kw":"kilowatt", "v":"volt", "mph":"miles per hour","rpm":"revolutions per minute"}
ABBR = {"mr":"mister", "mrs":"missus", "dr":"doctor", "prof":"professor", "vs":"versus", "etc":"et cetera",
        "e.g":"for example", "i.e":"that is", "a.m":"ay em", "p.m":"pee em", "js":"jay ess", "py":"pie",
        "json":"jay son", "png":"pee en gee", "html":"aitch tee em el"}
OPS = {"==":"equals equals", "!=":"not equal to", ">=":"greater than or equal to", "<=":"less than or equal to",
       "=":"equals", "+":"plus", "-":"minus", "*":"times", "/":"slash", "_":"underscore", "@":"at", "&":"and",
       "#":"hash", "<":"less than", ">":"greater than", "%":"percent", ".":"dot", ":":"colon", "^":"caret"}
SQ = set("pershendetje përshëndetje faleminderit mirëmëngjes mirëdita mirëmbrëma mirupafshim mirë mire ditën natën sot nesër ju lutem shqip shqipëri jam jemi je jeni si po çfarë dua unë nuk një për edhe dhe këtë shumë bukur gëzuar gjithçka botë flasim këtu erdhe mirësevjen shkruaj lexoj flas dëgjon thanë ndihmë punë shtëpi ke bëjmë jeta ti është jote shkojmë".split())
EN = set("the this that and was where my yours now she can for you with are we hello hi thank thanks good morning how let's let please welcome speak say wait yes here it is i am in on a to there me will do have time what why today".split())
TOKEN = re.compile(r"\d{1,2}:\d\d|(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:st|nd|rd|th)?|(?:[a-z]\.){2,}|[^\W\d_]+(?:['’][^\W\d_]+)*|°[cf]|[=<>!]=|[^\s]",re.I)
SQ_NUM = "zero një dy tre katër pesë gjashtë shtatë tetë nëntë dhjetë".split()
SQ.update("ora tani shkollë kam mund kemi duhet më ishte ditë vonë atje prit eja shpejt pastaj gati hajde dritë drita çel derën tim nisim shkoj shiko koha këndoj kjo ajo se nga përshendetje falemnderit mirëmbrama bashkë unë makinë jemi neser makina shtëpia fillojmë quhesh shkon".split())
EN.update("it's i'm you're look listen switch lights come go see after tomorrow before stop next from turn right left back again ready meet set door start open close car no then like love great okay outside".split())
SQ_UNITS = dict(zip("ms s min h kg g km m cm mm hz khz mb gb px % °c °f".split(),
                    "milisekonda sekonda minuta orë kilogramë gramë kilometra metra centimetra milimetra herc kiloherc megabajt gigabajt pikselë përqind".split()+["gradë celsius","gradë fahrenheit"]))
SQ_ABBR = {"dr":"doktor","prof":"profesor","z":"zotëri","znj":"zonjë","p.sh":"për shembull",
           "etj":"e të tjera","shba":"shë bë a","tv":"te ve","pc":"pe ce","cpu":"ce pe u","km/h":"kilometra në orë"}
SQ_UNITS.update({"l":"litra","ml":"mililitra","v":"volt","w":"vat","kw":"kilovat","rpm":"rrotullime në minutë"})


def sq_number(s):
    if "." in s or "," in s:
        a,b=re.split("[.,]",s,maxsplit=1)
        return sq_number(a)+" presje "+" ".join(SQ_NUM[int(d)] for d in b if d.isdigit())
    if len(s)>12 or len(s)>1 and s.startswith("0"):
        return " ".join(SQ_NUM[int(d)] for d in s)
    n=int(s)
    if n<=10:
        return SQ_NUM[n]
    if n<20:
        return SQ_NUM[n%10]+"mbëdhjetë"
    if n<100:
        return ("njëzet" if n<30 else "tridhjetë" if n<40 else "dyzet" if n<50 else SQ_NUM[n//10]+"dhjetë")+(" e "+SQ_NUM[n%10] if n%10 else "")
    for size,unit in ((10**9,"miliard"),(10**6,"milion"),(1000,"mijë"),(100,"qind")):
        if n>=size:
            a,b=divmod(n,size)
            return sq_number(str(a))+("" if size==100 else " ")+unit+("ë" if size>=10**6 and a>1 else "")+(" e "+sq_number(str(b)) if b else "")


def sq_expand(s,previous):
    if s.lower() in SQ_ABBR:
        return SQ_ABBR[s.lower()]
    out=[]
    for raw in re.findall(r"\d{1,2}:\d\d|\d+(?:[.,]\d+)?|°[cf]|km/h|[^\W\d_]+|[%+−=-]",s,re.I):
        k=raw.lower()
        if ":" in k:
            h,m=map(int,k.split(":"))
            out.append(sq_number(str(h))+(" e "+sq_number(str(m)) if m else " fiks"))
        elif k[0].isdigit():
            out.append(sq_number(k))
        elif k in SQ_UNITS and previous and previous[-1].isdigit():
            unit=SQ_UNITS[k]
            if previous=="1":
                unit={"sekonda":"sekondë","milisekonda":"milisekondë","minuta":"minutë","kilogramë":"kilogram",
                      "gramë":"gram","metra":"metër","kilometra":"kilometër","centimetra":"centimetër","milimetra":"milimetër"}.get(unit,unit)
            out.append(unit)
        elif k in SQ_ABBR:
            out.append(SQ_ABBR[k])
        elif raw.isupper() and 1<len(raw)<=5 and raw.isascii():
            out.extend(dict(zip("abcdefghijklmnopqrstuvwxyz","a bë cë dë e fë gë hë i jë kë lë më në o pë që rë së të u vë dopiovë xë y zë".split()))[c] for c in k)
        else:
            out.append({"%":"përqind","-":"minus","−":"minus","+":"plus","=":"baras"}.get(k,k))
        previous=raw
    return " ".join(out)


def number(value):
    s = str(value).replace(",", "")
    if "." in s:
        a,b = s.split(".",1)
        return number(a)+" point "+" ".join(DIGITS[int(d)] for d in b)
    if len(s)>12 or len(s)>1 and s[0]=="0":
        return " ".join(DIGITS[int(d)] for d in s)
    n = int(s)
    if n < 20:
        return DIGITS[n]
    if n < 100:
        return TENS[n//10]+(" "+DIGITS[n%10] if n%10 else "")
    for size, word in ((10**9,"billion"),(10**6,"million"),(1000,"thousand"),(100,"hundred")):
        if n >= size:
            a,b = divmod(n,size)
            return number(a)+" "+word+(" "+number(b) if b else "")


def expand(token, lang="en", previous=""):
    """Normalise inside one original word. Punctuation is handled at the clause boundary."""
    s = token.replace("’","'").strip('“”"()[]{}?!,;…')
    speed=re.fullmatch(r"(\d+(?:[.,]\d+)?)?(km/h|m/s)\.?",s,re.I)
    if speed:
        value=speed[1]
        unit=speed[2].lower()
        if lang=="sq":
            return ((sq_number(value)+" ") if value else "")+("kilometra në orë" if unit=="km/h" else "metra në sekondë")
        return ((number(value)+" ") if value else "")+("kilometers per hour" if unit=="km/h" else "meters per second")
    if lang=="sq":
        return sq_expand(s.rstrip(".:"),previous)
    if s.casefold().rstrip(".") in ABBR:
        return ABBR[s.casefold().rstrip(".")]
    s = s.rstrip(".:")
    if re.fullmatch(r"\$\d+\.\d\d",s):
        dollars,cents=map(int,s[1:].split("."))
        return number(dollars)+(" dollar" if dollars==1 else " dollars")+(" and "+number(cents)+(" cent" if cents==1 else " cents") if cents else "")
    money = s.startswith("$")
    parts = TOKEN.findall(s.lstrip("$"))
    out = []
    for i,raw in enumerate(parts):
        low = raw.lower()
        prior = parts[i-1] if i else previous
        if ":" in raw and raw[0].isdigit():
            h,m = map(int,raw.split(":"))
            out.append(number(h)+" "+("o'clock" if not m else ("oh " if m<10 else "")+number(m)))
        elif raw[0].isdigit():
            val = re.sub(r"(st|nd|rd|th)$","",raw,flags=re.I)
            words = number(val)
            if val!=raw:
                stem = words.split()[-1]
                tail = {"one":"first","two":"second","three":"third","five":"fifth","eight":"eighth","nine":"ninth","twelve":"twelfth"}.get(stem)
                words=words[:-len(stem)]+(tail or (stem[:-1]+"ieth" if stem.endswith("y") else stem+"th"))
            out.append(words)
            if money:
                out.append("dollar" if val=="1" else "dollars")
        elif low in UNITS and prior and prior[-1].isdigit():
            unit=UNITS[low]
            if prior!="1" and unit not in ("percent","hertz","kilohertz") and " per " not in unit:
                unit=unit.replace("degree ","degrees ") if unit.startswith("degree ") else unit+"s"
            out.append(unit)
        elif low in OPS:
            if low!="-" or not i or prior[-1].isdigit():
                out.append(OPS[low])
        elif low.rstrip(".") in ABBR:
            out.append(ABBR[low.rstrip(".")])
        elif raw.isalpha() or "'" in raw or "." in raw:
            for w in re.split(r"(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])",raw):
                name=w.replace(".","")
                if name.isascii() and name.isalpha() and (name.isupper() and 1<len(name)<=6 or len(name)==1 and name.lower() not in ("a","i")):
                    out.extend(LETTERS[ord(c.lower())-97] for c in name)
                else:
                    out.append(name.lower())
    return " ".join(out).replace("double-you","double you")


@dataclass(frozen=True)
class Word:
    n: int
    start: int
    size: int
    text: str
    lang: str
    mark: str
    pause: float


def language(word):
    w = word.casefold().strip(".,!?…:;\"“”'()")
    if w in SQ or "ë" in w or "ç" in w:
        return "sq"
    if w in EN:
        return "en"
    return ""


def words(text,lexicon=None,fixed=""):
    spans = list(re.finditer(r"\S+",text))
    raw = [m[0] for m in spans]
    langs = list(map(language,raw))
    # Shared spellings borrow their clause. Do not pronounce English "jam" as jam (I am).
    ambiguous={"jam","si","po","me","a","do","i","in","he","ti","no","or","je","e"}
    for i,item in enumerate(raw):
        w=item.casefold().strip(".,!?…:;‘’'\"“”()")
        if w in ambiguous:
            langs[i]=""
        elif not langs[i] and w.isalpha() and len(w)>2 and w not in ("leo","nia") and w in getattr(lexicon,"entries",{}):
            langs[i]="en"
    for i,item in enumerate(raw):
        if item.casefold().strip(".,!?")=="si" and i+1<len(raw) and raw[i+1].casefold().strip(".,!?") in ("je","jeni","ishte","quhesh","shkon"):
            langs[i]="sq"
        if item.casefold().strip(".,!?")=="jam" and (i==0 or langs[i-1]=="sq") and (i+1==len(raw) or langs[i+1]!="en"):
            langs[i]="sq"
    n = 0
    previous = ""
    for i,m in enumerate(spans):
        item=m[0]
        if any(c.isalnum() for c in item):
            n+=1
        end = item.rstrip('”")’')
        punct = re.search(r"(\.{3}|[.,:;!?…—])$",end)
        mark = punct[0] if punct and not (end.endswith(".") and end.lower()[:-1] in (ABBR.keys()|SQ_ABBR.keys())) else ""
        gap = text[m.end():spans[i+1].start()] if i+1<len(spans) else ""
        pause = .46 if "\n" in gap else {",":.105,";":.17,":":.16,"—":.18,".":.22,"?":.24,"!":.23,"…":.36,"...":.36}.get(mark,0)
        # A name between two languages stays with its clause.
        if not langs[i] and not previous:
            for j in range(i,len(raw)):
                if langs[j]:
                    previous=langs[j]
                    break
                if re.search(r"[,.!?;:]$",raw[j]):
                    break
        lang=fixed if fixed in ("en","sq") else langs[i] or previous or "en"
        previous="" if mark in (".","?","!","...","…") else lang
        spoken=expand(item,lang,raw[i-1] if i else "")
        if spoken or mark:
            start=len(text[:m.start()].encode("utf-16-le"))//2
            yield Word(max(1,n),start,len(item.encode("utf-16-le"))//2,spoken,lang,mark,pause)


SPECIAL = {"leo":"lˈiO","nia":"nˈiə","egg":"ˈɛɡ","the":"ðə","a":"ə","i":"ˈI","you":"ju","to":"tə",
           "of":"əv","one":"wˈʌn","two":"tˈu","are":"ɑɹ","what":"wʌt","is":"ɪz","it":"ɪt",
           "hello":"həlˈO","world":"wˈɜɹld","zero":"zˈiɹO","okay":"OkˈA","python":"pˈIθɑn"}
RULES = {"tion":"ʃən","sion":"ʒən","tch":"ʧ","igh":"I","dge":"ʤ","ough":"ʌf","sh":"ʃ","th":"θ","ch":"ʧ",
         "ph":"f","wh":"w","qu":"kw","ng":"ŋ","ck":"k","ee":"i","ea":"i","oo":"u","ow":"W","ou":"W",
         "oi":"Y","oy":"Y","ai":"A","ay":"A","oa":"O","au":"ɔ","er":"əɹ","ir":"ɜɹ","ur":"ɜɹ","ar":"ɑɹ","or":"ɔɹ"}
BASIC = dict(zip("abcdefghijklmnopqrstuvwxyz","æbkdɛfɡhɪʤklmnɑpkɹstʌvwxjz"))
BASIC["x"]="ks"
VOWELS="æɑɪʊəiɛɔuʌɜAIOWY"
# Match the Edon training inventory. Its metadata includes r, tɕ and dʑ, but no ɾ, c or ɟ.
SQ_IPA={"dh":"ð","gj":"dʑ","ll":"ɫ","nj":"ɲ","rr":"r","sh":"ʃ","th":"θ","xh":"dʒ","zh":"ʒ","c":"ts","ç":"tʃ",
        "ë":"ə","g":"ɡ","j":"j","q":"tɕ","r":"r","x":"dz","y":"y","a":"a","e":"ɛ","i":"i","o":"ɔ","u":"u"}
SQ_FIXED={"leo":"lˈeɔ","nia":"nˈia","përshëndetje":"pərʃəndˈɛtje","faleminderit":"falemindˈɛrit",
          "mirëmëngjes":"mirəməndʑˈes","mirupafshim":"mirupˈafʃim","shqipëri":"ʃtɕipʌrˈi",
          "është":"ˈʌʃt","ora":"ˈɔrɑ","vetëm":"vˈɛtʌm","dhe":"ðɛ","e":"ɛ","të":"tʌ","në":"nʌ","me":"mɛ",
          "je":"jˈe","mirëdita":"mirədˈita","një":"ɲˈɪ","kemi":"kˈɛmi","shumë":"ʃˈumə",
          "dymbëdhjetë":"dˈymbəðjet","tridhjetë":"triðjˈet","njëzet":"ɲɪzˈɛt","pesë":"pˈɛs",
          "katër":"kˈatər","gjashtë":"dʑˈaʃt","tetë":"tˈɛt","nëntë":"nˈʌnt","dhjetë":"ðjˈet"}


def albanian(w):
    if w in SQ_FIXED:
        return SQ_FIXED[w]
    phones=[]
    while w:
        part=w[:2] if w[:2] in SQ_IPA else w[0]
        if w=="ë" and len(phones)>=2 and phones[-2] in "aeɛiɔuyʌə":
            break
        phones.append("e" if part=="e" and phones and phones[-1] in ("j","l","ʃ","ɲ","c") else SQ_IPA.get(part,part))
        w=w[len(part):]
    vowels=[i for i,p in enumerate(phones) if p in "aeɛiɔuyəʌ"]
    if vowels:
        phones.insert(vowels[-2 if len(vowels)>1 and phones[vowels[-1]] in ("ʌ","ə") else -1],"ˈ")
    return "".join(phones)


class Lexicon:
    def __init__(self,folder):
        self.entries={}
        # Packaged dictionaries are data only. Never import or install the wheel.
        archive=next(folder.glob("misaki-*.whl"),None)
        for name in ("us_silver.json","us_gold.json"):
            path=folder/name
            if path.is_file():
                with path.open(encoding="utf-8-sig") as f:
                    self.entries.update(json.load(f))
            elif archive:
                with zipfile.ZipFile(archive) as z:
                    info=z.getinfo("misaki/data/"+name)
                    if info.file_size>16_000_000:
                        raise ValueError("Oversized pronunciation dictionary")
                    self.entries.update(json.loads(z.read(info)))

    def __call__(self,w):
        if w in ("leo","nia","a","the","to","of"):
            return SPECIAL[w]
        entry=self.entries.get(w)
        if isinstance(entry,dict):
            entry=entry.get("DEFAULT") or entry.get("NN") or next((p for p in entry.values() if isinstance(p,str)),None)
        if isinstance(entry,str) and entry:
            return entry
        if w in SPECIAL:
            return SPECIAL[w]
        for ending,phone in (("'s","z"),("n't","nt"),("'ll","əl"),("'re","əɹ"),("'ve","əv"),("'m","m"),("ing","ɪŋ"),("ed","d"),("s","z")):
            if w.endswith(ending) and w[:-len(ending)] in self.entries:
                stem=self(w[:-len(ending)])
                if phone in ("z","d") and stem:
                    if phone=="z":
                        phone="ɪz" if stem[-1] in "szʃʒʧʤ" else "s" if stem[-1] in "ptkfθ" else "z"
                    else:
                        phone="ɪd" if stem[-1] in "td" else "t" if stem[-1] in "pkfsʃʧθ" else "d"
                return stem+phone
        w=unicodedata.normalize("NFKD",w).encode("ascii","ignore").decode().lower()
        result=""
        while w:
            rule=next((p for p in RULES if w.startswith(p)),None)
            if rule:
                result+=RULES[rule]
                w=w[len(rule):]
                continue
            c=w[0]
            if len(w)==3 and w[-1]=="e" and w[1] not in "aeiou" and c in "aeiou":
                result+=dict(zip("aeiou",["A","i","I","O","ju"]))[c]
            elif c=="e" and len(w)==1 and result:
                break
            elif len(w)>1 and w[1] in "iey" and c in "cg":
                result+="s" if c=="c" else "ʤ"
            else:
                result+=BASIC.get(c,"")
            w=w[2:] if len(w)>1 and w[0]==w[1] else w[1:]
        return re.sub("(["+VOWELS+"])","ˈ"+r"\1",result,count=1)
