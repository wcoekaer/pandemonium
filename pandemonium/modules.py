"""Optional parts of the console. Each is a folder next to this package, and exists only when config.yaml has a setting with the name of that folder.

Without that setting nothing of it is loaded, and without the folder nothing is missing. Such a folder has a console.py with

    setting(value)      checks what config.yaml says and returns it, or raises ValueError with words for whoever wrote it
    module(setting)     makes the module, an object with
        title           its name on the button in Settings
        asks            what it may be asked: {"name": rights}
        do(what, d)     answers one of these, or raises Trouble
        note(d)         what is written down about it besides who and when; never a secret

and a console.js with show(), which opens its page. A request is for you alone, so never for a key; it works only at home, and it is written
down. Its rights say what is different:

    says="…"            the words for it in "What happened". Each request has these, or
    reads=True          it changes nothing, so it is not written down
    outside=True        it also works through the door to the internet
    takes=True          it takes something away, so it counts at once, also when it cannot be written down
"""

import importlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME = re.compile(r"^[a-z][a-z0-9_]*$")
RIGHTS = {"says", "reads", "outside", "takes"}


def wanted(c):
    """The modules that are here and have a setting."""
    return [n for n in sorted(p.parent.name for p in ROOT.glob("*/console.py")) if NAME.match(n) and c.get(n)]


def part(name):
    return importlib.import_module(name + ".console")


def check(c):
    """Puts the checked settings of the modules in the configuration."""
    for name in wanted(c):
        c[name] = part(name).setting(c[name])


def load(c):
    return {name: part(name).module(c[name]) for name in wanted(c)}


def script(name):
    return ROOT / name / "console.js"
