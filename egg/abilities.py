"""One list of the added abilities. A new ability_<name>.py with SUMMARY and HELP appears here by itself.

A roomy model reads one line per ability. A small one reads only the names, so new abilities never push
its memories out of the prompt. The full text is always one question away with wait "help NAME"."""
from functools import lru_cache
from importlib import import_module
from pathlib import Path

NAMES = {"place": "plans", "muscle": "muscles", "material": "materials", "model": "models", "wear": "clothes", "drive": "driving"}


@lru_cache(None)
def _all():
    # Built at first use. Ability files import the shared forms, so a list made while loading could miss one.
    found = {}
    for path in sorted(Path(__file__).parent.glob("ability_*.py")):
        module = import_module(path.stem)
        if str(getattr(module, "SUMMARY", "")).strip():
            key = path.stem[len("ability_"):]
            found[NAMES.get(key, key)] = module
    return found


def __getattr__(name):
    if name == "ABILITIES":
        return _all()
    raise AttributeError(name)


def summary(small=False):
    listed = _all()
    if not listed:
        return ""
    if small:
        return 'More abilities, read one with wait "help NAME": ' + ", ".join(listed) + "."
    return "\n".join(name + " · " + " ".join(module.SUMMARY.split())[:160] for name, module in listed.items())


def help_for(name):
    module = _all().get(str(name or "").strip().lower())
    if module is None:
        return ""
    text = module.help_text() if callable(getattr(module, "help_text", None)) else getattr(module, "HELP", "")
    return (module.SUMMARY.strip() + "\n" + str(text).strip()).strip()
