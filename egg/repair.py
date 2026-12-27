"""Careful recovery of small-model answers against the current decision schema."""
import ast
import json
import math
import re
import unicodedata


class Answer(dict):
    def __init__(self, value=(), *, cut=None, problem=""):
        super().__init__(value)
        self.cut = cut
        self.problem = problem


class _Incomplete(Exception):
    pass


class _Invalid(Exception):
    pass


class _OpenDict(dict):
    pass


class _OpenList(list):
    pass


def _fold(value):
    value = unicodedata.normalize("NFKD", str(value)).casefold()
    return "".join(c for c in value if not unicodedata.combining(c) and c.isalnum())


_FIELD_GROUPS = {
    "do": "action operation verb comando accion aktion operacion operation operatione operazione ação acao действие действие 行动 行動",
    "steps": "step actions commands pasos acciones schritte etapes étapes passi passaggi passos etapas шаги действия 步骤 步驟 行動",
    "kind": "type tipo art sorte tipo rodzaju вид 类型 種類",
    "then": "finish ending result status danach luego ensuite depois dopo luego итог 之后 結果",
    "finished": "complete completed done finish terminado fertig fini finito concluido concluído завершено 完成",
    "reply": "response answer respuesta antwort reponse réponse risposta resposta ответ 答案",
    "say": "speak speech words utterance decir sprechen parler parlare falar сказать 说 話す",
    "what": "object thing item objeto ding objet cosa objeto предмет 物体 物品",
    "at": "target place location targete destino cible luogo lugar место 地点 位置",
    "to": "destination recipient destino ziel destination destinazione destino назначение 目的地",
    "seconds": "duration time secs segundos sekunden secondes secondi segundos секунд 秒",
    "minutes": "minutos minuten minutes minuti minutos минут 分钟",
    "name": "nombre nombre nom nome имя 名称",
    "focus": "attention enfoque aufmerksamkeit attention attenzione foco внимание 注意",
    "cell": "square field casilla feld case casella casa клетка 格",
    "yes": "sí si ja oui sim да 是 はい",
    "no": "nein non não nao нет 否 いいえ",
    "true": "yes sí si ja oui sim да 是 はい",
    "false": "no nein non não nao нет 否 いいえ",
    "look": "observe observar mirar sehen regarder guardare olhar смотреть 看",
    "take": "pick up grab coger tomar prendre nehmen prendere pegar взять 拿",
    "walk": "caminar marchieren marcher camminare andar идти 走",
    "draw": "dibujar zeichnen dessiner disegnare desenhar рисовать 画",
    "build": "construct construir bauen construire costruire строить 建造",
    "leave": "exit quit salir gehen quitter uscire sair выйти 离开",
    "keep going": "continue continuar weiter continuer continua продол继续 继续",
    "nothing": "do nothing nada nichts rien niente ничего 什么都不做",
}

_ALIASES = {}
for _canonical, _aliases in _FIELD_GROUPS.items():
    for _name in (_canonical, *_aliases.split()):
        _ALIASES.setdefault(_fold(_name), set()).add(_canonical)


_NUMBERS = {
    "zero": 0, "oh": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30,
    "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    "hundred": 100, "thousand": 1000,
    "uno": 1, "una": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5,
    "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10,
    "eins": 1, "zwei": 2, "drei": 3, "vier": 4, "fuenf": 5, "funf": 5,
    "sechs": 6, "sieben": 7, "acht": 8, "neun": 9, "zehn": 10,
    "un": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6,
    "sept": 7, "huit": 8, "neuf": 9, "dix": 10,
    "uno": 1, "due": 2, "tre": 3, "quattro": 4, "cinque": 5,
    "um": 1, "dois": 2, "três": 3, "quatro": 4, "cinco": 5,
}


def _number_words(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value
    if not isinstance(value, str):
        return None
    text = value.strip().casefold()
    if re.fullmatch(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)", text):
        number = float(text)
        return int(number) if number.is_integer() else number
    if "," in text:
        return None
    text = text.replace("-", " ")
    negative = text.startswith(("minus ", "negative "))
    if negative:
        text = text.split(" ", 1)[1]
    pieces = [_fold(piece) for piece in re.split(r"\s+", text) if piece]
    if not pieces or any(p not in _NUMBERS and p not in ("and", "point") for p in pieces):
        return None
    if "point" in pieces:
        at = pieces.index("point")
        whole = _under_thousand(pieces[:at])
        digits = [_NUMBERS[p] for p in pieces[at + 1:] if p in _NUMBERS and _NUMBERS[p] < 10]
        if whole is None or not digits or len(digits) != len(pieces[at + 1:]):
            return None
        result = float(str(whole) + "." + "".join(map(str, digits)))
    else:
        result = _under_thousand(pieces)
        if result is None:
            return None
    return -result if negative else result


def _under_thousand(pieces):
    total = current = 0
    previous = ""
    for word in pieces:
        if word == "and":
            if previous not in ("hundred", "thousand"):
                return None
            previous = word
            continue
        value = _NUMBERS[word]
        if value == 1000:
            if current >= 1000 or previous in ("and", "thousand"):
                return None
            total += max(1, current) * 1000
            current = 0
            previous = "thousand"
        elif value == 100:
            if current >= 10 or previous in ("hundred", "and"):
                return None
            current = max(1, current) * 100
            previous = "hundred"
        elif value < 20:
            remainder = current % 100
            if remainder and not (20 <= remainder < 100 and remainder % 10 == 0 and value < 10):
                return None
            current += value
            previous = "unit"
        else:
            if current % 100:
                return None
            current += value
            previous = "tens"
    result = total + current
    return result if result <= 999999 else None


class _Parser:
    def __init__(self, text, start):
        self.text = text
        self.i = start
        self.cut = False

    def space(self):
        while self.i < len(self.text) and self.text[self.i].isspace():
            self.i += 1

    def string(self):
        quote = self.text[self.i]
        start = self.i
        self.i += 1
        escaped = False
        while self.i < len(self.text):
            ch = self.text[self.i]
            self.i += 1
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == quote:
                token = self.text[start:self.i]
                try:
                    return json.loads(token) if quote == '"' else ast.literal_eval(token)
                except (ValueError, SyntaxError):
                    return token[1:-1]
        raise _Incomplete

    def atom(self, key=False):
        start = self.i
        stops = ":,}]" if key else ",}]"
        while self.i < len(self.text) and self.text[self.i] not in stops:
            self.i += 1
        value = self.text[start:self.i].strip()
        if not value:
            raise _Incomplete
        if key:
            return value
        low = value.casefold()
        if low in ("true", "false", "null", "none"):
            return {"true": True, "false": False, "null": None, "none": None}[low]
        if re.fullmatch(r"[+-]?\d+", value):
            return int(value)
        if re.fullmatch(r"[+-]?(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?", value):
            return float(value)
        return value

    def value(self):
        self.space()
        if self.i >= len(self.text):
            raise _Incomplete
        ch = self.text[self.i]
        if ch in "\"'":
            return self.string()
        if ch == "{":
            return self.object()
        if ch == "[":
            return self.array()
        return self.atom()

    def object(self):
        out = {}
        self.i += 1
        while True:
            self.space()
            if self.i >= len(self.text):
                self.cut = True
                return _OpenDict(out)
            if self.text[self.i] == "}":
                self.i += 1
                return out
            try:
                key = self.string() if self.text[self.i] in "\"'" else self.atom(key=True)
            except _Incomplete:
                self.cut = True
                return _OpenDict(out)
            self.space()
            if self.i >= len(self.text):
                self.cut = True
                return _OpenDict(out)
            if self.text[self.i] != ":":
                raise _Invalid
            self.i += 1
            try:
                value = self.value()
            except _Incomplete:
                self.cut = True
                return _OpenDict(out)
            if key in out and out[key] != value:
                raise _Invalid
            out[key] = value
            self.space()
            if self.i >= len(self.text):
                self.cut = True
                return _OpenDict(out)
            if self.text[self.i] == ",":
                self.i += 1
                continue
            if self.text[self.i] == "}":
                self.i += 1
                return out
            if self.text[self.i] == "]":
                self.cut = True
                return _OpenDict(out)
            raise _Invalid

    def array(self):
        out = []
        self.i += 1
        while True:
            self.space()
            if self.i >= len(self.text):
                self.cut = True
                return _OpenList(out)
            if self.text[self.i] == "]":
                self.i += 1
                return out
            try:
                value = self.value()
                if not isinstance(value, (_OpenDict, _OpenList)):
                    out.append(value)
                else:
                    return _OpenList(out)
            except _Incomplete:
                self.cut = True
                return _OpenList(out)
            self.space()
            if self.i >= len(self.text):
                self.cut = True
                return _OpenList(out)
            if self.text[self.i] == ",":
                self.i += 1
                continue
            if self.text[self.i] == "]":
                self.i += 1
                return out
            if self.text[self.i] == "}":
                self.cut = True
                return _OpenList(out)
            raise _Invalid


def _variants(rule, value):
    branches = rule.get("anyOf", ())
    if not branches:
        return [rule]
    if isinstance(value, dict) and "do" in value:
        match = [b for b in branches if value["do"] in b.get("properties", {}).get("do", {}).get("enum", ())]
        if len(match) == 1:
            return match
    return list(branches)


def _targets(key, properties):
    exact = {_fold(name): name for name in properties}
    if _fold(key) in exact:
        return [exact[_fold(key)]]
    names = _ALIASES.get(_fold(key), ())
    return [name for name in properties if _fold(name) in names]


def _enum_value(value, rule):
    choices = rule.get("enum")
    if not choices or not isinstance(value, str):
        return value
    same = [item for item in choices if isinstance(item, str) and _fold(item) == _fold(value)]
    if len(same) == 1:
        return same[0]
    aliases = _ALIASES.get(_fold(value), set())
    mapped = [item for item in choices if isinstance(item, str) and _fold(item) in aliases]
    return mapped[0] if len(mapped) == 1 else value


def _normalize_value(value, rule, partial):
    if rule.get("anyOf"):
        results = []
        for branch in _variants(rule, value):
            try:
                candidate = _normalize_value(value, branch, partial)
                if _fits(candidate, branch, partial):
                    results.append(candidate)
            except _Problem:
                continue
        return _unique(results, "nested value has two possible meanings")
    kind = rule.get("type")
    if kind == "object":
        return _normalize_object(value, rule, partial)
    if kind == "array":
        if isinstance(value, dict) and rule.get("minItems", 0) <= 1:
            value = [value]
        if not isinstance(value, list):
            raise _Problem("expected a list")
        return [_normalize_value(row, rule["items"], partial) for row in value]
    if kind in ("integer", "number") and isinstance(value, str):
        value = _number_words(value)
    elif kind == "integer" and isinstance(value, float) and value.is_integer():
        value = int(value)
    elif kind == "boolean" and isinstance(value, str):
        folded = _fold(value)
        true_words = {"true", "yes"} | {word for word, targets in _ALIASES.items() if targets & {"true", "yes"}}
        false_words = {"false", "no"} | {word for word, targets in _ALIASES.items() if targets & {"false", "no"}}
        if folded in true_words:
            value = True
        elif folded in false_words:
            value = False
    value = _enum_value(value, rule)
    if not _fits(value, rule, partial):
        raise _Problem("field value does not match its listed choices")
    return value


def _normalize_object(value, schema, partial):
    if not isinstance(value, dict):
        raise _Problem("expected an object")
    results = []
    problems = []
    for branch in _variants(schema, value):
        try:
            results.append(_normalize_object_branch(value, branch, partial))
        except _Problem as problem:
            problems.append(str(problem))
    if results:
        return _unique(results, "fields could map to more than one available form")
    if len(value) == 1:
        nested = next(iter(value.values()))
        if isinstance(nested, dict):
            try:
                return _normalize_object(nested, schema, partial)
            except _Problem:
                pass
    raise _Problem(problems[0] if problems else "no available object form matched")


def _normalize_object_branch(value, schema, partial):
    props = schema.get("properties", {})
    if not props:
        raise _Problem("no fields are available")
    mapped, unknown = {}, []
    for key, child in value.items():
        targets = _targets(key, props)
        if len(targets) > 1:
            raise _Problem("field " + str(key) + " has two possible meanings")
        if not targets:
            unknown.append((key, child))
            continue
        name = targets[0]
        if name in mapped and mapped[name] != child:
            raise _Problem("two fields give different values for " + name)
        mapped[name] = child
    for key, child in unknown:
        found = []
        for name, current in mapped.items():
            inserted = _insert_nested(current, props[name], key, child, partial)
            found.extend((name, updated) for updated in inserted)
        if len(found) == 1:
            name, mapped[name] = found[0]
            continue
        raise _Problem("field " + str(key) + " is unclear or out of place")
    out = {name: _normalize_value(child, props[name], partial) for name, child in mapped.items()}
    if not _fits(out, schema, partial):
        raise _Problem("required fields are missing or a value is unavailable")
    return out


def _insert_nested(value, rule, key, child, partial):
    found = []
    for branch in _variants(rule, value):
        kind = branch.get("type")
        if kind == "object" and isinstance(value, dict):
            props = branch.get("properties", {})
            targets = _targets(key, props)
            if len(targets) == 1 and targets[0] not in value:
                try:
                    updated = dict(value)
                    updated[targets[0]] = _normalize_value(child, props[targets[0]], partial)
                    found.append(updated)
                except _Problem:
                    pass
            elif not targets:
                for name, nested_rule in props.items():
                    if name not in value:
                        continue
                    for updated in _insert_nested(value[name], nested_rule, key, child, partial):
                        copy = dict(value)
                        copy[name] = updated
                        found.append(copy)
        elif kind == "array" and isinstance(value, list):
            for index, row in enumerate(value):
                for updated in _insert_nested(row, branch["items"], key, child, partial):
                    copy = list(value)
                    copy[index] = updated
                    found.append(copy)
    return _dedupe(found)


class _Problem(Exception):
    pass


def _unique(values, message):
    values = _dedupe(values)
    if len(values) != 1:
        raise _Problem(message)
    return values[0]


def _dedupe(values):
    out, seen = [], set()
    for value in values:
        try:
            marker = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        except (TypeError, ValueError):
            marker = repr(value)
        if marker not in seen:
            seen.add(marker)
            out.append(value)
    return out


def _fits(value, rule, partial=False):
    if "anyOf" in rule:
        return any(_fits(value, row, partial) for row in rule["anyOf"])
    kind = rule.get("type")
    if kind == "object":
        props = rule.get("properties", {})
        required = set() if partial else set(rule.get("required", ()))
        return (isinstance(value, dict) and value.keys() <= props.keys() and value.keys() >= required
                and all(_fits(child, props[name], partial) for name, child in value.items()))
    if kind == "array":
        return (isinstance(value, list) and (partial or rule.get("minItems", 0) <= len(value))
                and len(value) <= rule.get("maxItems", 100000)
                and all(_fits(child, rule["items"], partial) for child in value))
    if "enum" in rule and value not in rule["enum"]:
        return False
    if kind == "string":
        return isinstance(value, str) and rule.get("minLength", 0) <= len(value) <= rule.get("maxLength", 100000)
    if kind == "boolean":
        return type(value) is bool
    if kind == "integer":
        return type(value) is int and rule.get("minimum", -math.inf) <= value <= rule.get("maximum", math.inf)
    if kind == "number":
        return (type(value) in (int, float) and math.isfinite(value)
                and rule.get("minimum", -math.inf) <= value <= rule.get("maximum", math.inf))
    return True


def _parse_candidates(raw, forced_cut=False):
    if isinstance(raw, dict):
        return [(dict(raw), forced_cut or bool(getattr(raw, "cut", None))) ]
    if not isinstance(raw, str):
        return []
    found, covered = [], -1
    for start, ch in enumerate(raw):
        if ch != "{" or start < covered:
            continue
        parser = _Parser(raw, start)
        try:
            value = parser.value()
        except (_Incomplete, _Invalid, ValueError, SyntaxError):
            continue
        if isinstance(value, dict):
            found.append((value, forced_cut or parser.cut))
            covered = max(covered, parser.i)
    return found


def read(raw, schema, *, cut=False):
    """Return a schema-safe answer; uncertain readings become a harmless no-action result."""
    if isinstance(raw, Answer):
        if raw.problem:
            return raw
        cut = cut or bool(raw.cut)
    candidates = _parse_candidates(raw, cut)
    if not candidates:
        return Answer(cut="truncated" if cut else None, problem="I could not read a complete decision.")
    results = []
    issues = []
    for value, partial in candidates:
        try:
            normalized = _normalize_object(value, schema, partial)
            results.append((normalized, partial))
        except _Problem as issue:
            issues.append(str(issue))
    if not results:
        return Answer(cut="truncated" if any(partial for _, partial in candidates) else None,
                      problem="I could not tell which available fields were meant: " + (issues[0] if issues else "no valid form") + ".")
    values = _dedupe([value for value, _ in results])
    if len(values) != 1:
        return Answer(problem="I found two different possible decisions; nothing was chosen.")
    complete = any(not partial for _, partial in results)
    return Answer(values[0], cut=None if complete else "truncated")


def small_abilities():
    import abilities

    all_names = list(abilities.ABILITIES)
    popular = ("plans", "materials", "clothes", "driving", "phone", "arena", "muscles", "models")
    ordered = [name for name in popular if name in all_names]
    ordered.extend(name for name in all_names if name not in ordered)
    common = "Move, handle things, talk, teach, write, draw, build, make music, garden and cook."
    return common + ' For details use wait "help NAME": ' + ", ".join(ordered) + "."
