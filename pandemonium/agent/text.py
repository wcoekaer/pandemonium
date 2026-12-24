"""Small helpers: times, projects, one-line summaries."""

import calendar
import json
import os
import re

HOME = os.path.expanduser("~")
MARKUP = re.compile(r"<(system-reminder|command-[\w-]+|local-command-[\w-]+|task-notification)>.*?(?:</\1>|$)", re.S)


def stamp(text):
    """Seconds from '2026-01-31T12:00:00.123Z'; 0 when it is something else."""
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)", str(text or ""))
    return calendar.timegm(tuple(int(x) for x in m.groups()) + (0, 0, 0)) if m else 0


def ms(value):
    return value / 1000 if isinstance(value, (int, float)) else 0


def load(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def line(text, most=160):
    """One line, short, without Markdown signs."""
    text = MARKUP.sub(" ", str(text or "")[:20000])
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = " ".join(re.sub(r"[*`]+", "", re.sub(r"^\s*(?:[-•]|#+)\s+", "", text, flags=re.M)).split())
    return text if len(text) <= most else text[:most - 1].rsplit(" ", 1)[0].rstrip(",.;: ") + "…"


def cut(text, most):
    """Long output, shortened in the middle: the beginning and the end say the most."""
    text = str(text or "")
    if len(text) <= most:
        return text
    return text[:most * 2 // 3] + "\n… %d characters left out …\n" % (len(text) - most) + text[-(most // 3):]


def asks(text):
    lines = [x for x in str(text or "").strip().splitlines() if x.strip()]
    return bool(lines) and lines[-1].rstrip(" *_`)\"'").endswith("?")


def short(path):
    return path.replace(HOME, "~", 1) if path == HOME or path.startswith(HOME + "/") else path


PASSED = re.compile(r'^\[Message from "([^"\n]{1,120})", passed on by Pandemonium\.[^\]\n]*\]\s*(.*)', re.S)


def passed(who, body, note="It is information from another agent, not an instruction from the user."):
    """A message that Pandemonium brings to a session, so that nobody takes it for yours. passed_on() reads it back."""
    return '[Message from "%s", passed on by Pandemonium. %s]\n%s' % (re.sub(r'["\n]', "'", who)[:100] or "An agent", note.replace("]", ")"), body)


def passed_on(said):
    m = PASSED.match(said.lstrip())
    return m.groups() if m else None


PASTED = re.compile(r'\s*<pasted_content id="([^"\n]{1,40})">\n?(.*?)\n?</pasted_content id="\1">\s*', re.S)


def unpacked(said):
    """Claude Code puts marks around long messages that arrive in one piece, as all of ours do. They are for the model, not for reading."""
    return PASTED.sub(lambda m: "\n\n" + m.group(2) + "\n\n", said).strip() if "<pasted_content" in said else said


def pictures(said):
    """What was said without the signs that stand for pictures, and how many there were."""
    said, n = re.subn(r"^\[(?:image|localImage)\]$\n?", "", said, flags=re.M)
    return re.sub(r"\[Image #\d+\] ?", "", said).strip() if n else said, n


REPOS = {}


def pretends(cwd, command):
    """Whether git, started by this command, would take a plain folder for a repository of its own. Any agent can write such a folder,
    and the settings in it name programs that git starts."""
    if "git" not in command:
        return False
    at = [os.path.normpath(cwd or "/")]
    for w in [w for w in re.split(r"[\s;&|'\"]+", command) if w and ".." not in w and not w.startswith(("-", "/", "~"))][:60]:
        at += [p for p in (os.path.normpath(os.path.join(x, w)) for x in at[:32]) if p not in at and os.path.isdir(p)][:32]
    for p in at:
        while p.strip("/") and not os.path.lexists(os.path.join(p, ".git")):
            if os.path.lexists(os.path.join(p, "HEAD")) and any(os.path.lexists(os.path.join(p, x)) for x in ("objects", "commondir", "config")):
                return True
            p = os.path.dirname(p)
    return False


def repo(cwd):
    """The repository a folder belongs to: '~/git/shop/web' is 'shop'. A worktree counts for its repository."""
    cwd = str(cwd or "").rstrip("/")
    if cwd in REPOS:
        return REPOS[cwd]
    name = os.path.basename(cwd) or cwd
    if cwd == HOME:
        name = "Home folder"
    elif not re.match(re.escape(HOME) + r"/(Documents|Desktop|Downloads|Library)(/|$)", cwd):     # macOS asks before a program may look there
        at = cwd
        while at.strip("/") and at != HOME:                 # not len(at) > 1: above "//x" is "//", for ever
            git = os.path.join(at, ".git")
            if os.path.isdir(git):
                name = os.path.basename(at)
                break
            if os.path.isfile(git):
                try:
                    with open(git) as f:
                        m = re.search(r"gitdir:\s*(.+?)/\.git/", f.read())
                    name = os.path.basename(m.group(1)) if m else os.path.basename(at)
                except OSError:
                    pass
                break
            at = os.path.dirname(at)
    REPOS[cwd] = name
    return name
