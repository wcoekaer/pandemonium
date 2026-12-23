"""Reads config.yaml and fills in what is left out."""

import fnmatch
import getpass
import os
import re
from pathlib import Path

import yaml

DATA = Path(os.path.expanduser("~/Library/Application Support/Pandemonium" if os.uname().sysname == "Darwin" else "~/.local/share/pandemonium"))


class Problem(Exception):
    pass


def load(path):
    try:
        with open(path) as f:
            c = yaml.safe_load(f) or {}
    except FileNotFoundError:
        raise Problem("%s does not exist. Copy config.example.yaml and edit it." % path)
    except yaml.YAMLError as e:
        raise Problem("%s cannot be read: %s" % (path, e))
    return complete(c)


def complete(c):
    if not isinstance(c, dict):
        raise Problem("The configuration must be a list of settings.")
    c = dict({"listen": "0.0.0.0", "port": 8796, "names": [], "days": 30, "machines": [{"id": "here", "name": "This Mac"}], "projects": [], "folders": {}, "quiet": "22:00-07:00", "outside": "", "outside_port": 8443}, **c)
    c["user"] = c.get("user") or getpass.getuser()
    c["data"] = Path(os.path.expanduser(str(c.get("data") or DATA)))
    if c["quiet"] and not isinstance(c["quiet"], list):
        hours = re.match(r"^((?:[01]\d|2[0-3]):[0-5]\d)\s*-\s*((?:[01]\d|2[0-3]):[0-5]\d)$", str(c["quiet"]))
        if not hours:
            raise Problem("quiet needs hours such as 22:00-07:00, in quotes, or nothing for no quiet hours.")
        c["quiet"] = list(hours.groups())
    if c["outside"]:
        c["outside"] = str(c["outside"]).strip().rstrip("/").lower()
        if not re.match(r"^https://([a-z0-9-]+\.)+[a-z][a-z0-9-]*$", c["outside"]):
            raise Problem("outside needs the address you will type outside, such as https://console.example.org: a name, and no port.")
        if not isinstance(c["outside_port"], int) or not 1024 <= c["outside_port"] <= 65535 or c["outside_port"] == c["port"]:
            raise Problem("outside_port needs a free port of this Mac between 1024 and 65535.")
        if len(str(door(c)).encode()) > 100:
            raise Problem("The data folder has too long a name for the door to the outside.")
    seen = set()
    for m in c["machines"]:
        if not isinstance(m, dict) or not re.match(r"^[a-z0-9][a-z0-9-]*$", str(m.get("id") or "")):
            raise Problem("Every machine needs an id of small letters, digits and dashes.")
        if m["id"] in seen:
            raise Problem("The machine id %s is used twice." % m["id"])
        seen.add(m["id"])
        m.setdefault("name", m["id"])
        if str(m.get("ssh") or "").startswith("-"):
            raise Problem("The ssh name of %s must not start with a dash." % m["id"])
        m["options"] = [os.path.expanduser(str(o)) for o in m.get("options") or []]
    return c


def door(c):
    """The socket on which the web server in front brings the visitors from outside."""
    return c["data"] / "door" / "outside.sock"


def project(projects, repo, folder):
    """The project a session belongs to."""
    for p in projects:
        for want in p.get("match") or []:
            want = str(want)
            if want.startswith(("~", "/")):
                if folder == want.rstrip("/") or folder.startswith(want.rstrip("/") + "/"):
                    return p["name"]
            elif fnmatch.fnmatch(repo.lower(), want.lower()):
                return p["name"]
    return repo or "Other"
