"""A small filter for text that will be shown or spoken on a live stream.

It is a safety net, not a moderator. Keep the platform's own moderation on, and use the
approval switch in the studio for a stricter show. The word roots are stored rotated so
that nobody has to read them in the source."""
import codecs
import re
import unicodedata

_ROOTS = codecs.decode(
    "avttre avttn snttbg xvxr fcvp puvax genaal qlxr ergneq juber fyhg phag shpx fuvg crahf intvan chffl cbea "
    "uragnv encr encvfg zbyrfg crqbcuvyr anmv uvgyre xxx wvuna greebevfg fhvpvqr xvyylbhefrys xlf "
    "oybjwbo unaqwbo phz obare gvgf qvpx pbpx nahf betl ahqr anxrq frkhny frk snccvat jrgonpx pbba genaavrf orurnqvat "
    "zbgureshpxre nffubyr ovgpu onfgneq qvyqb betnfz znfgheong", "rot13").split()
# Short roots match whole words only. Longer ones also match inside a word.
_WHOLE = {r for r in _ROOTS if len(r) <= 4}
_INSIDE = [r for r in _ROOTS if len(r) > 4]
# These also start longer forms, so any word that begins with one is out.
_STEMS = tuple(codecs.decode("shpx fuvg phag jnax snttb", "rot13").split())
_LEET = str.maketrans("013457@$!|", "oieastasii")
_LINK = re.compile(r"(?:https?://|www\.|\b[\w-]+\.(?:com|net|org|gg|tv|io|ru|xyz|link|shop|me|co)\b)", re.I)
_PERSONAL = re.compile(r"\b[\w.+-]+@[\w-]+\.\w+\b|(?:\+?\d[\s().-]?){9,}")


def tidy(text, limit=160):
    """Printable, single-line text without stacked combining marks."""
    text = unicodedata.normalize("NFKC", str(text or ""))
    text = "".join(c for c in text if c.isprintable() and unicodedata.category(c) not in ("Mn", "Me", "Cf", "Co"))
    text = re.sub(r"(.)\1{4,}", r"\1\1\1", re.sub(r"\s+", " ", text)).strip()
    return text[:limit]


def allowed(text):
    text = tidy(text, 600).lower()
    if _LINK.search(text) or _PERSONAL.search(text):
        return False
    plain = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).translate(_LEET)
    words = re.findall(r"[a-z]+", plain)
    squeezed = [re.sub(r"(.)\1+", r"\1", w) for w in words]
    for word in (*words, *squeezed):
        if word.startswith(_STEMS) or word in _WHOLE or word.endswith("s") and word[:-1] in _WHOLE or any(r in word for r in _INSIDE):
            return False
    # Spelled-out words such as "b a d".
    joined = "".join(re.findall(r"(?:\b[a-z]\b[\s._*-]*){3,}", plain))
    return not any(r in re.sub(r"[^a-z]", "", joined) for r in _ROOTS)


def speech(text, limit=240):
    """Model output for the stream, or an empty string when it should not be said."""
    text = re.sub(r"[*_#`<>\[\]{}|]", "", str(text or ""))
    # The voice would read pictures out loud.
    text = re.sub("[\u2190-\u2bff\ufe0f\U0001f000-\U0001faff]", "", text)
    # Now and then a model slips one Chinese word into an English sentence.
    if re.search("[A-Za-z]{3}", text):
        text = re.sub("[\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]+", "", text)
    text = tidy(text, limit)
    return text if text and allowed(text) else ""
