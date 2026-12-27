"""One list of the added abilities. A new ability_<name>.py with SUMMARY and HELP appears here by itself.

A roomy model reads one line per ability. A small one reads only the names, so new abilities never push
its memories out of the prompt. The full text is always one question away with wait "help NAME"."""
from importlib import import_module
from pathlib import Path

NAMES = {"place": "plans", "muscle": "muscles", "material": "materials", "model": "models", "wear": "clothes", "drive": "driving"}


def _load():
    found = {}
    for path in sorted(Path(__file__).parent.glob("ability_*.py")):
        module = import_module(path.stem)
        if str(getattr(module, "SUMMARY", "")).strip():
            key = path.stem[len("ability_"):]
            found[NAMES.get(key, key)] = module
    return found


ABILITIES = _load()


def summary(small=False):
    if not ABILITIES:
        return ""
    if small:
        return 'More abilities, read one with wait "help NAME": ' + ", ".join(ABILITIES) + "."
    return "\n".join(name + " · " + " ".join(module.SUMMARY.split())[:160] for name, module in ABILITIES.items())


def help_for(name):
    module = ABILITIES.get(str(name or "").strip().lower())
    if module is None:
        return ""
    text = module.help_text() if callable(getattr(module, "help_text", None)) else getattr(module, "HELP", "")
    return (module.SUMMARY.strip() + "\n" + str(text).strip()).strip()
