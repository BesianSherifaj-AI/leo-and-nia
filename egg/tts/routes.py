"""Keep the original caption, UTF-16 offsets and resident cues across languages."""
import re
from .plan import checked, delivery, profile
from .text import language

LANGS = set("sq en fr es de it pt nl el sv da no fi pl cs sk hu ro bg ru uk tr ar he ka zh ja ko vi id ms th tl hi bn ta te mr gu kn ml pa or ur".split())
SCRIPTS = (
    ("ja","ぁ-ヿ"), ("ko","가-힣ㄱ-ㆎ"), ("zh","㐀-鿿"), ("el","Ͱ-Ͽ"), ("he","א-ת"), ("ka","ა-ჿ"),
    ("uk","іїєґ"), ("ru","Ѐ-ӿ"), ("ur","ٹڈڑںھہگک"), ("ar","؀-ۿ"), ("th","ก-๛"),
    ("hi","ऀ-ॿ"), ("bn","ঀ-৿"), ("pa","਀-੿"), ("gu","઀-૿"), ("or","଀-୿"),
    ("ta","஀-௿"), ("te","ఀ-౿"), ("kn","ಀ-೿"), ("ml","ഀ-ൿ")
)
LATIN = {lang: frozenset(words.split()) for lang, words in {
    "fr":"bonjour salut merci française français je suis une vous les est dans",
    "es":"hola buenos gracias dónde español cómo mañana está",
    "it":"ciao buongiorno grazie oggi finestra giorno questo sono aperta",
    "de":"hallo guten danke ist die das der und ich schön",
    "pt":"olá obrigado obrigada janela você não",
    "tr":"merhaba açık için teşekkür bugün",
    "nl":"goedemorgen bedankt het een vandaag",
    "pl":"cześć dzień dobry dziękuję proszę dzisiaj jestem okno",
    "ro":"bună dimineața mulțumesc astăzi fereastra sunt bunăziua",
    "id":"selamat terima kasih hari jendela silakan sudah dengan",
    "vi":"xin chào cảm ơn hôm nay chúng tôi cửa sổ",
}.items()}


def detect(text):
    folded = text.casefold()
    for code, chars in SCRIPTS:
        if re.search("[" + chars + "]", folded):
            return code
    tokens = re.findall(r"[^\W\d_]+", folded)
    votes = {lang: sum(w in group for w in tokens) for lang, group in LATIN.items()}
    votes["sq"] = sum(language(w) == "sq" for w in tokens if w not in ("a","do","i","me","e","si","ti","je","po"))
    votes["en"] = sum(language(w) == "en" for w in tokens)
    if re.search(r"\bsi (je|jeni|ishte|quhesh|shkon)\b", folded):
        return "sq"
    if not any(votes.values()):
        return "en"
    return max(votes, key=lambda lang: (votes[lang], lang == "en"))


def clauses(text, fixed, tone):
    words = [m for m in re.finditer(r"\S+", text) if any(c.isalnum() for c in m[0])]
    cues = {}
    boundaries = {0, len(text)}
    for row in checked(tone):
        n = row.get("at", 1) - 1
        if n <= len(words):
            pos = words[n].start() if n < len(words) else len(text)
            cues.setdefault(pos, []).append(row)
            boundaries.add(pos)
            if "stress" in row and n + 1 < len(words):
                boundaries.add(words[n + 1].start())
    sentences = {}
    previous = 0
    for m in re.finditer(r"(?<=[.!?…])\s+|(?<=[。！？؟।])|\n+|\Z", text):
        end = m.end()
        if end > previous:
            sentence = text[previous:end]
            sentences[previous] = fixed if fixed in LANGS else detect(sentence)
            # Keep short phrases intact. A one-word prefix often runs on in ZONOS.
            for pause in re.finditer(r"(?<=[,;:])\s+|(?<=[、；])", sentence):
                if pause.end() >= 32 and len(sentence)-pause.end() >= 18:
                    boundaries.add(previous+pause.end())
            boundaries.add(end)
            previous = end
    settings = {}
    ordered = sorted(boundaries)
    lang = "en"
    for i, start in enumerate(ordered):
        lang = sentences.get(start,lang)
        stress = False
        for row in cues.get(start, ()):
            if "sound" in row or "ms" in row:
                yield "", "", 0, [dict(row, at=1)]
            elif "stress" in row:
                stress = True
            else:
                settings.update({k:v for k,v in row.items() if k != "at"})
        if i + 1 == len(ordered):
            break
        raw = text[start:ordered[i + 1]]
        pos = start + len(raw) - len(raw.lstrip())
        raw = raw.strip()
        while raw:
            cut = len(raw)
            if cut > 140:
                cut = raw.rfind(" ",55,140) if " " in raw[55:140] else 140
            part = raw[:cut]
            if any(c.isalnum() for c in part):
                rows = [{k:v} for k,v in settings.items()] + ([{"stress":1}] if stress else [])
                yield part, lang, len(text[:pos].encode("utf-16-le"))//2, rows
            rest = raw[cut:].lstrip()
            pos += len(raw) - len(rest)
            raw = rest


def routed(engine,who,text,name,rate,pitch,tone,age,size,language,choice="new"):
    """New voices for every clause. With the choice "auto" English stays with Kokoro while it is installed:
    in the same 40 readings it had 10 wrong words of 224 and ZONOS3-Mini 24, and it starts sooner."""
    from .shqip import Shqip
    from .zonos import Zonos
    jobs = list(clauses(text,language,tone))
    if not jobs:
        raise ValueError("No speech requested")
    speaker = who
    if who not in ("Leo","Nia"):
        # Additional cast members use the matching register from their existing Kokoro profile.
        names,_,_ = profile(who,engine.styles,name,age,size)
        speaker = "Nia" if names and names[0][1]=="f" else "Leo"
    for i,(part,lang,offset,rows) in enumerate(jobs):
        model = "shqip" if lang == "sq" else "zonos"
        later = i < len(jobs)-1
        clearer = choice == "auto" and lang == "en" and engine.models.get("en")
        if part and engine.installed[model] and not clearer:
            settings = {k:v for row in rows for k,v in row.items()}
            act = delivery(settings,rate,pitch,bool(settings.get("stress")))
            sent = False
            try:
                if lang == "sq":
                    if engine.shqip is None:
                        engine.shqip = Shqip(engine.packs,engine.styles)
                    clips = list(engine.shqip.render(part,act,speaker,offset=offset))
                    packets = ((data,line,j+1<len(clips)) for j,(data,line) in enumerate(clips))
                else:
                    if engine.zonos is None:
                        engine.zonos = Zonos(engine.packs)
                    clips = engine.zonos.clips(speaker,part,lang,act,settings.get("style"),offset,engine.stream_voice)
                    packets = ((data,line,line["joinOut"]) for data,line in clips)
                for data,line,more in packets:
                    sent = True
                    yield data,dict(line,model=model),later or more
                if not sent:
                    raise ValueError("No audio")
                continue
            except Exception as exc:
                engine.last_failure = model + ": " + type(exc).__name__
                # Never play the beginning twice after a partially published failed stream.
                if sent:
                    raise
        for data,line,more in engine.legacy(who,part,name,rate,pitch,rows,age,size,lang):
            for key in ("words","spoken"):
                if offset and key in line:
                    line[key] = [[t,x+offset,*other] for t,x,*other in line[key]]
            yield data,line,more or later
