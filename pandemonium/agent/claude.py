"""Reads what Claude Code keeps on disk: its list of open sessions, and the transcript of each.

None of this is documented by Claude Code, so everything unknown is skipped and nothing is ever written.
A transcript becomes a list of entries, the same shape for Claude and Codex (see docs/entries.md).
"""

import glob
import json
import os
import re
import time

from . import profiles
from . import text as T

TAIL = 1500000              # bytes read from the end when a session is first looked at
PIECE = 600000              # bytes read for each step back into the history
KEEP = 600                  # entries kept in memory for each session
OUTPUT = 6000               # characters of a tool's output that are passed on
TOOLS = {"Read": "Read %s", "Edit": "Edited %s", "MultiEdit": "Edited %s", "Write": "Wrote %s", "NotebookEdit": "Edited %s"}
FROM = re.compile(r"<(cross-session-message|agent-message|teammate-message)([^>]*)>(.*?)(?:</\1>|$)", re.S)


def attr(attrs, name):
    m = re.search(r'\b%s="([^"]*)"' % name, attrs)
    return m.group(1) if m else ""


def words(content):
    if isinstance(content, str):
        return content
    return "\n".join(b.get("text") or ("[image]" if b.get("type") == "image" else "") for b in content or [] if isinstance(b, dict)).strip()


def headline(name, given):
    """What a tool call is, in one line, and the command or text that belongs to it."""
    given = given if isinstance(given, dict) else {}
    path = given.get("file_path") or given.get("notebook_path") or given.get("path") or ""
    if name == "Bash":
        return T.line(given.get("description") or given.get("command"), 140), str(given.get("command") or "")
    if name in TOOLS:
        return TOOLS[name] % (os.path.basename(path) or "a file"), T.short(path)
    if name in ("Grep", "Glob"):
        return "Searched for %s" % T.line(given.get("pattern"), 100), T.short(path)
    if name in ("WebSearch", "WebFetch"):
        return ("Searched the web for %s" if name == "WebSearch" else "Read %s") % T.line(given.get("query") or given.get("url"), 120), ""
    if name == "Skill":
        return "Used the skill %s" % given.get("skill"), str(given.get("args") or "")
    if name.startswith("mcp__"):
        where = name.split("__")
        return "%s: %s" % (where[1].replace("_", " "), where[-1].replace("_", " ")), json.dumps(given, ensure_ascii=False, indent=1)[:2000] if given else ""
    said = given.get("description") or given.get("subject") or given.get("prompt") or given.get("query") or ""
    return "%s%s" % (name, ": " + T.line(said, 120) if said else ""), ""


def patches(result, depth=0):
    """The changes in a tool's result, as [{file, lines}], wherever this version puts them."""
    out = []
    if isinstance(result, dict):
        hunks = result.get("structuredPatch")
        if isinstance(hunks, list) and hunks:
            lines = []
            for h in hunks[:20]:
                if isinstance(h, dict):
                    lines += ["@@ %s" % h.get("newStart", "")] + [str(x) for x in (h.get("lines") or [])[:200]]
            if lines:
                out.append({"file": T.short(str(result.get("filePath") or result.get("path") or "")), "lines": lines[:400]})
        elif depth < 3:
            for v in result.values():
                if isinstance(v, (dict, list)):
                    out += patches(v, depth + 1)
    elif isinstance(result, list) and depth < 3:
        for v in result[:20]:
            out += patches(v, depth + 1)
    return out


class Reader:
    """Turns transcript lines into entries. Feed it lines; it returns the entries that are new or changed."""

    def __init__(self, helper=False):
        self.helper = helper
        self.entries, self.order = {}, []
        self.title = self.said = self.model = self.effort = self.cwd = self.branch = self.account = ""
        self.context = self.last_at = self.prompt_at = 0
        self.pending = {}                   # calls without a result yet: id -> [title, since]
        self.talks = []                     # messages from and to other agents
        self.touched = {}                   # file -> when it was changed last
        self.mode = ""                      # what it may do without asking, in Claude's words

    def home(self, path):
        """The folder where the conversation began. Claude keeps it under the name of that folder and finds it only from there, wherever the agent went since."""
        at = self.cwd
        while at.strip("/"):
            if re.sub(r"[^A-Za-z0-9]", "-", at) == os.path.basename(os.path.dirname(path)):
                return at
            at = os.path.dirname(at)
        return self.cwd

    def put(self, entry):
        if entry["id"] not in self.entries:
            self.order.append(entry["id"])
            if len(self.order) > KEEP:
                self.entries.pop(self.order.pop(0), None)
        self.entries[entry["id"]] = entry
        return entry

    def feed(self, raw):
        if len(raw) < 3:
            return []
        head = raw[:4000]
        # Most lines are records of requests, large and of no interest; do not parse those.
        if not any(k in raw for k in (b'"type":"user"', b'"type":"assistant"', b'"type":"system"', b'-title"', b'"permission-mode"', b'"session-owner"', b'"queued_command"')) \
                or b'"type":"api-request' in head or b'"type":"data-flow' in head:
            return []
        try:
            d = json.loads(raw)
            return self.take(d) if isinstance(d, dict) else []
        except (ValueError, TypeError, AttributeError, KeyError):
            return []

    def take(self, d):
        kind, at, uid = d.get("type"), T.stamp(d.get("timestamp")), str(d.get("uuid") or "")
        if kind == "session-owner":
            self.account = d.get("accountUuid") or self.account
            return []
        if kind == "permission-mode":
            self.mode = str(d.get("permissionMode") or self.mode)
            return []
        if kind in ("ai-title", "custom-title"):
            self.title = T.line(d.get("customTitle") or d.get("aiTitle"), 90) or self.title
            return []
        if d.get("isSidechain") and not self.helper:
            return []
        self.last_at = max(self.last_at, at)
        self.cwd, self.branch = d.get("cwd") or self.cwd, d.get("gitBranch") or self.branch
        if kind == "user" and isinstance(d.get("permissionMode"), str):
            self.mode = d["permissionMode"]
        if kind == "assistant":
            return self.answer(d, at, uid)
        if kind == "user":
            return self.user(d, at, uid)
        if kind == "attachment":
            a = d.get("attachment") or {}
            if a.get("type") == "queued_command":
                return self.words(words(a.get("prompt")), a.get("origin") or {}, at, uid)
        if kind == "system" and d.get("subtype") == "turn_duration":
            self.pending = {}
        elif kind == "system" and d.get("subtype") == "compact_boundary":
            return [self.put({"id": uid, "at": at, "kind": "note", "text": "Claude summarized the conversation up to here."})]
        elif kind == "system" and d.get("subtype") in ("informational", "local_command", "api_error") and d.get("content"):
            said = T.line(re.sub(r"</?[\w-]+>", " ", str(d["content"])), 400)
            return [self.put({"id": uid, "at": at, "kind": "note", "text": said})] if said else []
        return []

    def answer(self, d, at, uid):
        out, m = [], d.get("message") or {}
        u, model = m.get("usage") or {}, str(m.get("model") or "")
        if model and not model.startswith("<"):
            self.model = model
        self.context = sum(u.get(k) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")) or self.context
        for n, b in enumerate(m.get("content") or []):
            if not isinstance(b, dict):
                continue
            if b.get("type") == "text" and str(b.get("text") or "").strip():
                self.said = b["text"]
                out.append(self.put(dict({"id": "%s:%d" % (uid, n), "at": at, "kind": "say", "text": b["text"]}, **({"wrong": str(d.get("error") or "error")[:60]} if d.get("isApiErrorMessage") else {}))))
            elif b.get("type") == "tool_use":
                out.append(self.put(self.call(str(b.get("id")), str(b.get("name")), b.get("input") or {}, at)))
        return out

    def call(self, ident, name, given, at):
        if name == "SendMessage":
            to = str(given.get("to") or given.get("recipient") or "")
            self.talks.append({"id": ident, "to": to, "at": at, "text": T.line(given.get("summary") or given.get("message") or given.get("content"), 140)})
            return {"id": ident, "at": at, "kind": "to", "who": to, "text": str(given.get("message") or given.get("content") or "")}
        title, detail = headline(name, given)
        e = {"id": ident, "at": at, "kind": "tool", "name": name, "title": title, "detail": T.cut(detail, OUTPUT), "state": "running"}
        if name in ("Agent", "Task"):
            e.update(kind="helper", title=T.line(given.get("description") or "Helper", 100), detail=T.cut(given.get("prompt"), OUTPUT))
        elif name == "AskUserQuestion":
            asked = [q for q in given.get("questions") or [] if isinstance(q, dict)]
            e.update(kind="asked", title=T.line(" ".join(str(q.get("question") or "") for q in asked), 300) or "Asked you something", detail="")
        elif name in ("Edit", "MultiEdit", "Write") and given.get("file_path"):
            self.touched[T.short(str(given["file_path"]))] = at
        self.pending[ident] = [e["title"], at]
        return e

    def user(self, d, at, uid):
        content, out = (d.get("message") or {}).get("content"), []
        results = [b for b in content if isinstance(b, dict) and b.get("type") == "tool_result"] if isinstance(content, list) else []
        for b in results:
            ident = str(b.get("tool_use_id"))
            self.pending.pop(ident, None)
            e = self.entries.get(ident)
            if not e:                       # the call lies before the part that was read
                continue
            result = d.get("toolUseResult")
            e = dict(e, state="failed" if b.get("is_error") else "done")
            if e["kind"] == "asked":
                m = re.findall(r'="((?:[^"\\]|\\.)*)"', words(b.get("content")))
                e["answer"] = ", ".join(m) or T.line(words(b.get("content")), 200)
            elif e["kind"] != "to":
                changed = patches(result)
                if changed:
                    e["diff"] = changed[:12]
                if e.get("name") not in ("Edit", "MultiEdit", "Write") or b.get("is_error"):
                    e["output"] = T.cut(words(b.get("content")), OUTPUT)
            out.append(self.put(e))
        if results or d.get("isMeta"):
            return out
        if d.get("isCompactSummary"):
            return [self.put({"id": uid, "at": at, "kind": "note", "text": "Summary of the conversation so far", "more": T.cut(words(content), OUTPUT)})]
        return self.words(words(content), d.get("origin") or {}, at, uid)

    def words(self, said, origin, at, uid):
        """What came in as a message: from you, from another agent, or a notice."""
        said = T.unpacked(said)
        m = re.match(r"\s*<bash-input>(.*?)</bash-input>", said, re.S)
        said = "! " + m.group(1).strip() if m else said
        m = FROM.search(said)
        if m:
            who = attr(m.group(2), "from-name") or origin.get("name") or attr(m.group(2), "from") or "Another agent"
            body = str(origin.get("body") or m.group(3)).strip()
            self.talks.append({"id": uid, "from": who, "pid": origin.get("verifiedPeerPid"), "at": at, "text": T.line(body, 140),
                               "helper": m.group(1) == "agent-message"})
            return [self.put({"id": uid, "at": at, "kind": "from", "who": who, "text": body})]
        if said.lstrip().startswith("<task-notification>"):
            m = re.search(r"<summary>(.*?)</summary>", said, re.S)
            return [self.put({"id": uid, "at": at, "kind": "note", "text": T.line(m.group(1) if m else "A background task reported back.", 300)})]
        m = re.search(r"<command-name>(.*?)</command-name>", said, re.S)
        if m:
            args = re.search(r"<command-args>(.*?)</command-args>", said, re.S)
            said = (m.group(1).strip() + " " + (args.group(1).strip() if args else "")).strip()
        elif re.match(r"\s*<(local-command|bash)-(stdout|stderr|caveat)>", said):
            said = re.sub(r"</?(?:local-command|bash)-[\w-]+>", "", said).strip()
            return [self.put({"id": uid, "at": at, "kind": "note", "text": T.line(plain(said), 600)})] if said and "caveat" not in said[:40].lower() else []
        said = re.sub(r"<system-reminder>.*?(</system-reminder>|$)", "", said, flags=re.S).strip()
        if not said:
            return []
        self.pending, self.prompt_at = {}, at
        other = T.passed_on(said)
        if other:
            return [self.put({"id": uid, "at": at, "kind": "from", "who": other[0], "text": other[1]})]
        said, n = T.pictures(said)
        return [self.put(dict({"id": uid, "at": at, "kind": "you", "text": said}, **({"pictures": n} if n else {})))]


def plain(said):
    return re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", said)


class Transcript:
    """One session file, followed as it grows."""

    def __init__(self, path, helper=False):
        self.path, self.reader = path, Reader(helper)
        self.pos = self.start = None            # where following goes on; where what we hold begins
        self.mtime = 0.0
        self.fresh = {}                         # entries not yet passed on to who watches; several readers call follow()

    def news(self):
        """The entries that are new or changed since the last call."""
        self.follow()
        out, self.fresh = list(self.fresh.values()), {}
        return out

    def follow(self):
        """Reads what was added. Returns the entries that are new or changed."""
        try:
            s = os.stat(self.path)
        except OSError:
            return []
        self.mtime = s.st_mtime
        out = []
        with open(self.path, "rb") as f:
            if self.pos is None or s.st_size < self.pos:        # the first time, or the file was written anew
                self.reader = Reader(self.reader.helper)
                self.start = self.pos = line_start(f, s.st_size - TAIL)
            f.seek(self.pos)
            while self.pos < s.st_size:
                data = f.read(8 << 20)
                end = data.rfind(b"\n") + 1
                if not end:                                     # a line that is still being written, or longer than a piece
                    if len(data) < 8 << 20:
                        break
                    data += f.readline()
                    if not data.endswith(b"\n"):
                        break
                    end = len(data)
                for raw in data[:end].split(b"\n"):
                    out += self.reader.feed(raw)
                self.pos += end
                f.seek(self.pos)
        latest = {e["id"]: e for e in out}
        self.fresh.update(latest)
        return list(latest.values())

    def recent(self, most=200):
        r = self.reader
        ids = r.order[-most:]
        return [r.entries[i] for i in ids]

    def older(self, before, start=None, most=200):
        """The entries just before the entry `before`, from memory or from the file.
        `start` is where the page already reaches back to in the file. Returns (entries, start, whether there is more)."""
        r = self.reader
        if start is None and before in r.entries and r.order.index(before) > 0:
            i = r.order.index(before)
            return [r.entries[x] for x in r.order[max(0, i - most):i]], None, True
        at = self.start if start is None else start
        if len(r.order) >= KEEP and start is None:              # memory was trimmed: find the entry in the file again
            at = self.find(before) or at
        found = []
        with open(self.path, "rb") as f:
            while at and not found:
                begin = line_start(f, at - PIECE)
                if begin >= at:
                    begin = line_start(f, max(0, at - 8 * PIECE))
                    if begin >= at:
                        begin = 0
                f.seek(begin)
                old = Reader(r.helper)
                for raw in f.read(at - begin).split(b"\n"):
                    old.feed(raw)
                found, at = [old.entries[i] for i in old.order], begin
        return found, at, bool(at)

    def find(self, ident):
        """Where in the file an entry is."""
        key = ident.split(":")[0].encode()
        with open(self.path, "rb") as f:
            at = 0
            for raw in f:
                if key in raw:
                    return at
                at += len(raw)
        return None


def line_start(f, at):
    """The start of the first whole line at or after `at`."""
    if at <= 0:
        return 0
    f.seek(at - 1)
    return at - 1 + len(f.readline())


class Sessions:
    """The Claude Code sessions of this machine."""

    def __init__(self, home=T.HOME):
        self.home = home
        self.roots, self.projects = {}, {}      # profile -> its folder; folder with conversations -> the profile it belongs to
        self.profiles()
        self.files = {}                         # session id -> path
        self.held = {}                          # session id -> Transcript
        self.plans = {}                         # profile -> (when the file changed, what it says)

    def profiles(self):
        self.roots = {n: profiles.folder(self.home, "claude", n) for n in profiles.found(self.home, "claude")}
        self.projects = {}
        for name, root in self.roots.items():
            self.projects.setdefault(os.path.realpath(os.path.join(root, "projects")), name)

    def denied(self, name, cwd):
        """What your settings forbid. A session that starts without them has to keep to that all the same."""
        at, out = os.path.realpath(os.path.expanduser(cwd)), []
        folders = [self.roots.get(name) or os.path.join(self.home, ".claude")]
        while at.strip("/") and at != self.home:
            folders.append(os.path.join(at, ".claude"))
            at = os.path.dirname(at)
        for path in (os.path.join(f, n) for f in folders for n in ("settings.json", "settings.local.json")):
            rules = T.load(path).get("permissions")
            out += [r for r in (rules.get("deny") if isinstance(rules, dict) and isinstance(rules.get("deny"), list) else ()) if isinstance(r, str) and r and not r.startswith("-")]
        return list(dict.fromkeys(out))

    def has(self, name, sid):
        """Can this profile open that conversation? They usually share them."""
        path = self.path(sid)
        return bool(path) and name in self.roots and os.path.realpath(path).startswith(os.path.realpath(os.path.join(self.roots[name], "projects")) + os.sep)

    def path(self, sid):
        """A session's transcript. An id with a slash is a helper: 'session/agent-…'."""
        if not re.match(r"^[\w-]+(/agent-[\w-]+)?$", sid):
            return None
        known = self.files.get(sid)
        if known and os.path.exists(known):
            return known
        main, _, helper = sid.partition("/")
        found = []
        for root in self.projects:
            found += glob.glob(os.path.join(root, "*", main, "subagents", "**", helper + ".jsonl"), recursive=True) if helper else glob.glob(os.path.join(root, "*", main + ".jsonl"))
        if found:
            self.files[sid] = max(found, key=os.path.getmtime)
        return self.files.get(sid)

    def transcript(self, sid):
        if sid not in self.held:
            path = self.path(sid)
            if not path:
                return None
            self.held[sid] = Transcript(path, "/" in sid)
        return self.held[sid]

    def forget(self, keep):
        for sid in [s for s in self.held if s not in keep]:
            del self.held[sid]

    def registry(self, alive):
        """The open sessions as Claude Code lists them: id -> record. `alive(pid)` says whether a process is a Claude."""
        out = {}
        for name, path in [(n, p) for n, root in self.roots.items() for p in glob.glob(os.path.join(root, "sessions", "*.json"))]:
            d = dict(T.load(path), profile=name)
            if d.get("sessionId") and isinstance(d.get("pid"), int) and alive(d["pid"]):
                old = out.get(d["sessionId"])
                if not old or (d.get("updatedAt") or 0) > (old.get("updatedAt") or 0):
                    out[d["sessionId"]] = d
        return out

    def helpers(self, sid, now):
        """The helpers of a session that are at work now."""
        out = []
        path = self.path(sid)
        if not path:
            return out
        for p in glob.glob(os.path.join(path[:-6], "subagents", "**", "agent-*.jsonl"), recursive=True):
            try:
                if now - os.path.getmtime(p) > 900:
                    continue
            except OSError:
                continue
            note = T.load(p[:-6] + ".meta.json")
            if note.get("finished") or note.get("stopped"):
                continue
            ident = sid + "/" + os.path.basename(p)[:-6]
            self.files[ident] = p
            t = self.transcript(ident)
            t.follow()
            doing = list(t.reader.pending.values())
            out.append({"id": ident, "name": T.line(note.get("description") or note.get("agentType") or "Helper", 60),
                        "doing": doing[-1][0] if doing else "Thinking", "at": t.reader.last_at})
        return out

    def closed(self, live, limit=60, days=30):
        """Sessions that can be opened again, the newest first."""
        found = []
        for name, p in [(n, p) for root, n in self.projects.items() for p in glob.glob(os.path.join(root, "*", "*.jsonl"))]:
            sid = os.path.basename(p)[:-6]
            if sid not in live:
                try:
                    found.append((os.path.getmtime(p), sid, p, name))
                except OSError:
                    pass
        out = []
        for mtime, sid, p, name in sorted(found, reverse=True):
            if len(out) >= limit or time.time() - mtime > days * 86400:
                break
            d = glance(p)
            if d:
                self.files[sid] = p
                out.append(dict(d, id=sid, tool="claude", last=mtime, profile=name))
        return out

    def account(self, name=""):
        """Who is signed in, and how much of the budget is used, as Claude Code last wrote it down."""
        path = os.path.join(self.roots[name] if name else self.home, ".claude.json")
        try:
            at = os.stat(path).st_mtime
            if at != self.plans.get(name, (0,))[0]:
                self.plans[name] = at, T.load(path)
        except OSError:
            pass
        plan = self.plans.get(name, (0, {}))[1]
        me, used = plan.get("oauthAccount") or {}, plan.get("cachedUsageUtilization") or {}
        if not me.get("accountUuid"):
            return {"tool": "claude", "id": "", "name": "", "windows": [], "profile": name}
        limits = (used.get("utilization") or {}) if used.get("accountUuid") == me["accountUuid"] else {}
        windows = [{"used": w.get("utilization"), "resets": T.stamp(w.get("resets_at")), "label": label}
                   for w, label in ((limits.get("five_hour"), "5 hours"), (limits.get("seven_day"), "week")) if isinstance(w, dict) and w.get("utilization") is not None]
        return {"tool": "claude", "profile": name, "id": me["accountUuid"], "name": me.get("emailAddress") or "", "plan": me.get("planDisplayName") or "",
                "windows": windows, "at": T.ms(used.get("fetchedAtMs")) if limits else 0}


def branch(path, ident, new):
    """Writes the conversation up to the message `ident`, without it, as a new one. Returns (that message, when, whether anything came before)."""
    target, wanted, some = os.path.join(os.path.dirname(path), new + ".jsonl"), ('"uuid":"%s"' % ident).encode(), False
    try:
        with open(path, "rb") as f, open(os.open(target + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as out:
            for raw in f:
                if not raw.endswith(b"\n"):
                    break                               # still being written
                if wanted in raw and json.loads(raw).get("uuid") == ident:
                    d = json.loads(raw)
                    said = words((d.get("message") or {}).get("content") or (d.get("attachment") or {}).get("prompt"))
                    if some:
                        os.replace(target + ".new", target)
                    return said, T.stamp(d.get("timestamp")), some
                some = some or b'"type":"assistant"' in raw
                if b'"sessionId":"' in raw:
                    d = json.loads(raw)
                    if d.get("sessionId"):
                        d["sessionId"] = new
                    raw = json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode() + b"\n"
                out.write(raw)
    except ValueError:
        pass
    finally:
        if os.path.exists(target + ".new"):
            os.unlink(target + ".new")
    return None


def glance(path):
    """Title, folder and last words of a closed session, from the end of its file. None when you never wrote in it."""
    r = Reader()
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            f.seek(line_start(f, size - 200000))
            for raw in f.read().split(b"\n"):
                r.feed(raw)
            if not r.cwd or not r.title:
                f.seek(0)
                first = Reader()
                for raw in f.read(200000).split(b"\n"):
                    first.feed(raw)
                r.cwd, r.title = r.cwd or first.cwd, r.title or first.title or next((T.line(e["text"], 80) for e in first.entries.values() if e["kind"] == "you"), "")
    except OSError:
        return None
    if not r.cwd or not r.title:
        return None
    return {"title": r.title, "cwd": r.cwd, "folder": T.short(r.cwd), "repo": T.repo(r.cwd), "say": T.line(r.said, 200), "branch": r.branch}
