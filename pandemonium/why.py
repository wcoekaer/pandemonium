"""Why agents keep asking: which questions come again and again, where that comes from, and what would end it.

It reads and advises. It changes no settings and answers nothing: what to do about it is yours.
"""

import json
import re
import time

from .diary import Diary
from .harmless import No, harmless
from .hub import Trouble
from .kinds import env, pieces, start, wrapped
from .parts import Part, keep, load

DAYS, OFTEN, HIDE = 7, 4, 14            # days it looks back; how often is often; days a piece of advice stays away
TMP = ("/tmp", "/private/tmp", "/var/tmp", "/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty")
WRITES = re.compile(r"\b[A-Z_]*(?:TMP|TEMP|CACHE|DIR|OUT|HOME)[A-Z_]*=[\"']?(/[\w./@+-]+)|(?<![0-9&])>{1,2}\s*[\"']?(/[\w./@+-]+)|\bmkdir\s+(?:-\w+\s+)*[\"']?(/[\w./@+-]+)|\bmktemp\s+(?:-\w+\s+)*[\"']?(/[\w./@+-]+)|\btee\s+(?:-a\s+)?(/[\w./@+-]+)")
NET = re.compile(r"(?:^|[\s;&|(])(curl|wget|ssh|scp|rsync|dig|nslookup|host|ping|gh|git\s+(?:fetch|pull|push|clone|ls-remote)|npm\s+(?:i|install|ci)|pnpm\s+(?:i|install)|pip3?\s+install|go\s+(?:get|mod\s+download|install)|brew|docker\s+(?:pull|push))\b")
LIVE = re.compile(r"\bsystemctl\s+(?:show|status|is-active)|/health\w*|/readyz|/livez|\bjournalctl\b|\blaunchctl\s+(?:print|list)")
SHAPE = re.compile(r"\$\(|`|<<|\bfor\s+\w+\s+in\b|\bwhile\b|\n")


def root(path):
    """The folder a permission would name: /data/tmp for /data/tmp/x/y."""
    return "/" + "/".join(path.strip("/").split("/")[:2])


def outside(command, folder):
    """The folders outside its own that a command seems to write to."""
    out = []
    for m in WRITES.finditer(command):
        path = next(g for g in m.groups() if g)
        if not folder and not m.group(1):                   # nobody knows where it worked: only a setting such as TMPDIR tells enough
            continue
        if folder and (path + "/").startswith(folder.rstrip("/") + "/"):
            continue
        if not any(path == t or path.startswith(t + "/") for t in TMP) and root(path) not in out:
            out.append(root(path))
    return out


def head(command, folder=""):
    """What a command starts, in a few words: go test, node tools/check.js, curl."""
    try:
        for _, words in pieces(command, folder or "/"):
            try:
                return " ".join(start(wrapped(env(words)[1])))
            except No:
                continue
    except No:
        pass
    words = [w for w in re.split(r"[\s;|&()]+", command) if w and w != "env" and not re.match(r"^[A-Za-z_]\w*=|^-|^set$|^export$", w)]
    return " ".join(words[:2] if words[:1] and words[0] in ("git", "docker", "kubectl", "systemctl", "npm", "go") else words[:1])[:60]


class Why(Part):
    EVERY = 2.0

    def __init__(self, hub, path, officer=None, services=None):
        self.hub, self.path, self.officer, self.services = hub, path, officer, services
        self.diary = Diary(hub.config["data"] / "asks", 30)
        self.hidden = load(path, {})
        self.seen, self.may, self.found, self.looked = {}, {}, [], 0
        if not self.diary.folder.exists():
            self.remember()

    def remember(self):
        """The first time: what the log still knows of the last days. It keeps only the beginning of a question."""
        self.diary.folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        for n in self.hub.log.read(time.time() - DAYS * 86400, most=20000):
            m = re.match(r"(?s)(Run this command\?|Do you want to proceed\?)\s*(.*): [^:]*\Z", n.get("note") or "") if n.get("do") == "answer" and not n.get("error") else None
            if m:
                s = self.hub.known.get("%s/%s" % (n.get("machine"), n.get("session")))
                self.diary.clock = lambda at=n["at"]: at
                self.write(n.get("machine"), n.get("session"), n.get("title") or "", s[2] if s else "", "codex" if m.group(1).startswith("Run") else "claude", m.group(2), "")
        self.diary.clock = time.time

    def write(self, machine, sid, title, project, tool, command, cwd, question=""):
        whole, command = len(command) <= 4000, command[:4000]                   # an agent may ask for something endless
        self.diary.put(m=machine, s=sid, t=title[:90], p=project, o=tool, c=command[:200], h=head(command, cwd) if command else "", out=outside(command, cwd) or None, net=bool(NET.search(command)) or None,
                       live=bool(LIVE.search(command)) or None, shape=bool(SHAPE.search(command)) or None, ok=whole and harmless(command, cwd)[0] or None if command else None, q=question[:80])

    async def step(self):
        state = self.hub.state()
        for s in state["sessions"]:
            q, key = s.get("ask") or {}, s["machine"] + "/" + s["id"]
            if s["state"] == "asks" and q.get("id") and self.seen.get(key) != q["id"]:
                self.seen[key] = q["id"]
                command = q.get("command") or (q.get("body") or "" if re.search(r"(?i)command", q.get("title") or "") else "")
                self.write(s["machine"], s["id"], s["title"], s["project"], s["tool"], command, s["cwd"], q.get("question") or "")
                self.looked = 0
        self.seen = {k: v for k, v in self.seen.items() if any(k == s["machine"] + "/" + s["id"] for s in state["sessions"])} if all(m["up"] for m in state["machines"]) else self.seen
        if time.time() - self.looked > 900:
            self.looked = time.time()
            await self.permissions()
            found = self.find()
            if found != self.found:
                self.found = found
                self.hub.changed()

    async def permissions(self):
        """What Codex may do already, so that nobody gets advice that was taken."""
        for x in self.hub.links.values():
            if x.up and x.state.get("codex"):
                try:
                    self.may[x.id] = await x.ask("codex_may", 15)
                except Trouble:
                    pass

    def state(self):
        return {"why": [f for f in self.found if self.hidden.get(f["id"], 0) < time.time()]}

    def hide(self, ident):
        if any(f["id"] == ident for f in self.found):
            self.hidden = {k: v for k, v in self.hidden.items() if v > time.time()}
            self.hidden[ident] = time.time() + HIDE * 86400
            keep(self.path, self.hidden)
            self.hub.changed()
        return {}

    def find(self, now=None):
        now = now or time.time()
        notes, groups = self.diary.read(now - DAYS * 86400, most=20000), {}
        name = {x.id: x.name for x in self.hub.links.values()}
        on, projects = (self.officer.set["on"], self.officer.set["projects"]) if self.officer else (False, [])

        def put(ident, n, **more):
            g = groups.setdefault(ident, dict(more, id=ident, count=0, last=0, titles=[]))
            g["count"] += 1
            g["last"] = max(g["last"], n["at"])
            if n.get("t") and n["t"] not in g["titles"]:
                g["titles"].append(n["t"])
        for n in notes:                                     # each question counts for one cause: the first that fits
            m, h = n.get("m"), n.get("h") or ""
            may = self.may.get(m) or {}
            if n.get("o") == "codex" and n.get("out"):
                folder = n["out"][0]
                put("codex-folder|%s|%s" % (m, folder), n, kind="folder", folder=folder, machine=m, set=any((folder + "/").startswith(r.rstrip("/") + "/") for r in may.get("roots") or []))
            elif n.get("live") and not (self.services and self.services.list):
                put("live|%s" % m, n, kind="live", machine=m)
            elif n.get("o") == "codex" and n.get("net") and not may.get("network"):
                put("codex-network|%s" % m, n, kind="network", machine=m)
            elif n.get("ok") and not (on and (not projects or n.get("p") in projects)):
                put("officer", n, kind="officer", on=on)
            elif n.get("o") == "claude" and n.get("shape"):
                put("shape|%s|%s" % (m, n.get("p")), n, kind="shape", machine=m, project=n.get("p"))
            elif h:
                put("same|%s|%s|%s" % (m, n.get("s"), h), n, kind="same", machine=m, head=h, session=n.get("s"), tool=n.get("o"))
        out = []
        for g in groups.values():
            if g["count"] >= OFTEN and not (g["kind"] == "folder" and g["set"] and now - g["last"] > 86400):
                said = self.advice(g, name.get(g.get("machine"), ""))
                if said:
                    out.append(dict(said, id=g["id"], kind=g["kind"], count=g["count"], last=g["last"], sessions=g["titles"][:4], machine=g.get("machine")))
        taken = [n for n in self.hub.log.read(now - DAYS * 86400, most=20000) if n.get("do") == "takeover" and not n.get("error")]
        if len(taken) >= 2:
            out.append({"id": "plain", "kind": "plain", "count": len(taken), "last": taken[-1]["at"], "sessions": sorted({n.get("title") or "" for n in taken} - {""})[:4], "machine": None, "title": "You had to take sessions over",
                        "text": "They were started in a plain terminal, where Pandemonium can only look.", "fix": "Let claude, typed in any shell, start in Pandemonium from the beginning.", "act": "shell"})
        return sorted(out, key=lambda f: -f["count"])

    @staticmethod
    def advice(g, where):
        if g["kind"] == "folder" and not re.match(r"^[\w./@+-]+\Z", g["folder"]):
            return None
        if g["kind"] == "folder":
            if g["set"]:
                return {"title": "Codex keeps asking to write to %s" % g["folder"], "text": "Its settings on %s allow this already, but a session that was open before keeps its old rules." % where,
                        "fix": "Close that session and open it again. If it goes on asking, the Codex service there has to start again."}
            return {"title": "Codex keeps asking to write to %s" % g["folder"], "text": "Its commands may only write in the folder of the session and in /tmp. These write to %s, so each one has to ask." % g["folder"],
                    "fix": "Allow that folder in ~/.codex/config.toml on %s. It counts for sessions that start after that." % where, "copy": '[sandbox_workspace_write]\nwritable_roots = ["%s"]' % g["folder"]}
        if g["kind"] == "network":
            return {"title": "Codex keeps asking to reach the network", "text": "Its commands on %s run without a network, so each download and each look at a web address has to ask." % where,
                    "fix": "You can switch the network on in ~/.codex/config.toml. Then every command may reach any address, so asking is the safer way.", "copy": "[sandbox_workspace_write]\nnetwork_access = true"}
        if g["kind"] == "live":
            return {"title": "Agents ask to look at your live services", "text": "They look by hand whether a service on %s runs, and which version it is." % where,
                    "fix": "Name these services under services: in config.yaml. Pandemonium then looks by itself and shows it to everyone.", "act": "services"}
        if g["kind"] == "officer":
            return {"title": "Many questions are about harmless commands", "text": "They only read, build or test.", "act": "officer",
                    "fix": "The first officer is on, but not for these projects." if g["on"] else "The first officer can say yes to them by your rules."}
        if g["kind"] == "shape":
            return {"title": "Claude keeps asking about long command lines", "text": "A line with loops, several rows or a result put into another command cannot be allowed once for all, so Claude asks about each one.",
                    "fix": "Tell it to put such work in a script in the project. Then you allow that script, and only once.", "copy": "Put longer shell work into a script in this repository, under tools/, and run that script instead of a long command line. Then I only have to allow it once."}
        try:
            start(g["head"].split())
        except No:
            return None                                     # sudo, a push, a live system: that it asks each time is right
        if not re.match(r"^[\w./:@ -]+\Z", g["head"]):
            return None                                     # nothing that an agent made up may stand in a line that you copy
        more = {"copy": json.dumps({"permissions": {"allow": ["Bash(%s:*)" % g["head"]]}})} if g["tool"] == "claude" else {}
        return dict({"title": "The same question again and again: %s" % g["head"], "text": "Each one is a little different, so a yes to one does not count for the next.",
                     "fix": "When it asks again and “Yes to this kind for an hour” stands there, choose that." + (" To allow it for good in this project, add this to .claude/settings.local.json there." if more else "")}, **more)
