"""Reads aipm.yaml. All four services read the same file, so there is no secret in it."""

import re
from pathlib import Path

import yaml

NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}\Z")
REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}\Z")
MODEL = re.compile(r"claude-[a-z0-9-]{1,60}\Z")
USUAL = {"address": "", "listen": "127.0.0.1", "port": 8008, "model": "claude-opus-5-6", "effort": "medium", "question_usd": 5, "day_usd": 25, "at_once": 3, "minutes": 30,
         "days": 30, "every": 300, "data": "/data", "scratch": "/scratch", "run": "/run", "home": "/opt/aipm", "source": "https://github.com/%s.git", "projects": []}


class Problem(Exception):
    pass


def load(path):
    try:
        with open(path) as f:
            c = yaml.safe_load(f) or {}
    except (OSError, yaml.YAMLError) as e:
        raise Problem("%s cannot be read: %s" % (path, e))
    return complete(c)


def complete(c):
    if not isinstance(c, dict):
        raise Problem("The configuration must be a list of settings.")
    odd = [k for k in c if k not in USUAL]
    if odd:
        raise Problem("There is a setting that I do not know: %s." % odd[0])
    c = dict(USUAL, **c)
    if not re.match(r"https://[a-z0-9.-]+(:\d+)?\Z", str(c["address"])):
        raise Problem("address needs what people type, such as https://pm.example.org")
    if not MODEL.match(str(c["model"])) or c["effort"] not in ("low", "medium", "high", "xhigh", "max"):
        raise Problem("model needs the full name of a Claude model, and effort one of low, medium, high, xhigh, max.")
    for k in ("question_usd", "day_usd", "at_once", "minutes", "days", "every", "port"):
        if isinstance(c[k], bool) or not isinstance(c[k], (int, float)) or c[k] <= 0:
            raise Problem("%s needs a number." % k)
    for k in ("data", "scratch", "run", "home"):
        c[k] = Path(c[k])
    seen, projects = set(), []
    for p in c["projects"] or []:
        if not isinstance(p, dict) or not NAME.match(str(p.get("name") or "")) or not REPO.match(str(p.get("repo") or "")):
            raise Problem("Every project needs a name, and a repo such as owner/name.")
        if p["name"].lower() in seen:
            raise Problem("There are two projects with the name %s." % p["name"])
        seen.add(p["name"].lower())
        if p.get("branch") and not re.match(r"[A-Za-z0-9_][A-Za-z0-9_./-]*\Z", str(p["branch"])):
            raise Problem("The branch of %s has an odd name." % p["name"])
        projects.append({"name": p["name"], "repo": p["repo"], "branch": str(p.get("branch") or ""), "about": " ".join(str(p.get("about") or "").split())[:200], "group": str(p.get("group") or "Other")[:40]})
    c["projects"] = projects
    return c


# Where things are. The keeper's own folder and the finished copies are apart, so that being able to read one says nothing about the other.
def mirrors(c):
    return c["data"] / "keeper"


def copies(c):
    return c["data"] / "projects"


def index(c):
    return c["data"] / "index" / "projects.json"
