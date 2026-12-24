"""Talks to Codex's own background service: threads, turns, approvals, questions, accounts.

Codex terminals use the same service, so a session that is open in a terminal can be read and written here at the same time.
"""

import asyncio
import json
import os
import re
import shlex
import time

from . import text as T
from .mux import Refused
from .wire import Closed, Socket

SOCKET = "~/.codex/app-server-control/app-server-control.sock"
QUIET = ["item/reasoning/summaryTextDelta", "item/reasoning/summaryPartAdded", "item/reasoning/textDelta", "item/fileChange/outputDelta",
         "item/plan/delta", "turn/diff/updated", "thread/sample/textDelta"]
STATES = {"inProgress": "running", "completed": "done", "failed": "failed", "declined": "failed"}
KEEP, OUTPUT = 600, 6000
SHELLS = {folder + name for folder in ("", "/bin/", "/usr/bin/") for name in ("bash", "zsh", "sh")}
# What a question about a plain command may say. With anything else in it, it is more than that command: more rights, another machine, or typing into a program that runs.
USUAL = {"kind": ("command",), "environmentId": ("local",)}
KNOWN = {"threadId", "turnId", "itemId", "approvalId", "startedAtMs", "command", "cwd", "commandActions", "reason", "availableDecisions", "proposedExecpolicyAmendment", "proposedNetworkPolicyAmendments", *USUAL}


def bare(command):
    """The command itself, without the shell that Codex wraps around it."""
    try:
        words = shlex.split(command)
        if len(words) == 3 and words[1] in ("-lc", "-c") and words[0] in SHELLS:
            return words[2]
    except ValueError:
        pass
    return command


def usual(p):
    """Whether a question is about running one command here, and nothing more."""
    return bool(p.get("command")) and all(k in KNOWN for k, v in p.items() if v is not None) and all(p.get(k) is None or p[k] in fine for k, fine in USUAL.items())


def entry(item, at):
    """A Codex item as an entry (docs/entries.md), or None when there is nothing to show."""
    kind, e = item.get("type"), {"id": item.get("id"), "at": at}
    state = STATES.get(item.get("status"), "done")
    if kind == "userMessage":
        said = "\n".join(c.get("text") or "[%s]" % c.get("type", "attachment") for c in item.get("content") or [] if isinstance(c, dict)).strip()
        other = T.passed_on(said)
        return dict(e, kind="from", who=other[0], text=other[1]) if other else dict(e, kind="you", text=T.pictures(said)[0], pictures=T.pictures(said)[1]) if said else None
    if kind in ("agentMessage", "plan"):
        return dict(e, kind="say", text=item["text"]) if str(item.get("text") or "").strip() else None
    if kind == "commandExecution":
        command = bare(str(item.get("command") or ""))
        e.update(kind="tool", name="Command", title=T.line(command.strip().split("\n")[0], 140), detail=T.cut(command, OUTPUT), state=state)
        if item.get("aggregatedOutput"):
            e["output"] = T.cut(item["aggregatedOutput"], OUTPUT)
        return e
    if kind == "fileChange":
        changes = [c for c in item.get("changes") or [] if isinstance(c, dict)]
        names = [os.path.basename(str(c.get("path"))) for c in changes]
        title = "Edited " + (", ".join(names[:3]) + (" and %d more" % (len(names) - 3) if len(names) > 3 else "") or "files")
        return dict(e, kind="tool", name="Edit", title=title, detail="", state=state,
                    diff=[{"file": T.short(str(c.get("path"))), "lines": diff_lines(c)} for c in changes[:12]])
    if kind == "mcpToolCall":
        given, error = item.get("arguments"), item.get("error") or {}
        out = error.get("message") or "\n".join(c.get("text") or "" for c in (item.get("result") or {}).get("content") or [] if isinstance(c, dict))
        return dict(e, kind="tool", name="Tool", title="%s: %s" % (item.get("server"), item.get("tool")), state=state, output=T.cut(out, OUTPUT),
                    detail=json.dumps(given, ensure_ascii=False, indent=1)[:2000] if given else "")
    if kind == "webSearch":
        return dict(e, kind="tool", name="WebSearch", title="Searched the web for " + T.line(item.get("query"), 120), detail="", state="done")
    if kind == "collabAgentToolCall":
        if item.get("tool") in ("sendInput", "sendMessage", "followupTask"):
            return dict(e, kind="to", who="Helper", text=str(item.get("prompt") or ""))
        if item.get("tool") == "spawnAgent":
            return dict(e, kind="helper", title=T.line(item.get("prompt") or "Helper", 100), detail=T.cut(item.get("prompt"), OUTPUT), state=state)
        return None
    if kind == "contextCompaction":
        return dict(e, kind="note", text="Codex summarized the conversation up to here.")
    if kind in ("enteredReviewMode", "exitedReviewMode"):
        return dict(e, kind="note", text=T.line(item.get("review"), 400) or "Review")
    return None


def diff_lines(change):
    text, kind = str(change.get("diff") or ""), (change.get("kind") or {}).get("type")
    lines = text.split("\n")[:400]
    if kind in ("add", "delete") and not text.startswith("@@"):         # the whole file, not a diff
        return [("+" if kind == "add" else "-") + x for x in lines]
    return [x for x in lines if not x.startswith(("--- ", "+++ "))]


class Thread:
    def __init__(self, info):
        self.entries, self.order, self.dirty = {}, [], set()
        self.turn = self.cursor = None
        self.joined = self.filled = False
        self.asks = {}                              # request id -> [method, params, answers so far]
        self.context = self.window = 0
        self.error, self.touched = "", {}
        self.update(info)

    def update(self, info):
        self.info = info
        self.status = info.get("status") or {}
        self.last = info.get("updatedAt") or 0

    def settings(self, got):
        self.info.update({k: got[k] for k in ("model", "reasoningEffort", "approvalPolicy") if got.get(k)})
        box = got.get("sandboxPolicy") or got.get("sandbox")
        if box:
            self.info["sandbox"] = str(box.get("type") if isinstance(box, dict) else box).lower().replace("-", "")

    def rules(self):
        """What it may do without asking, in our words, or "" when it is none of them."""
        have = (self.info.get("approvalPolicy"), self.info.get("sandbox"))
        return next((k for k, m in MODES.items() if have == (m["approvalPolicy"], m["sandbox"].replace("-", ""))), "")

    def put(self, e, first=False):
        if e["id"] not in self.entries:
            if first:
                self.order.insert(0, e["id"])
            else:
                self.order.append(e["id"])
        self.entries[e["id"]] = e
        self.dirty.add(e["id"])
        for d in e.get("diff") or []:
            self.touched[d["file"]] = max(e["at"] or 0, self.touched.get(d["file"], 0))

    @property
    def helper(self):
        return bool(self.info.get("parentThreadId")) or isinstance(self.info.get("source"), dict) and "subAgent" in self.info["source"]


class Left:
    """Threads you have closed. Codex keeps them loaded for a while, so this must outlast a restart, and every console on this machine shares it."""
    def __init__(self, path=""):
        self.path, self.at, self.seen = path, {}, None

    def load(self):
        try:
            mark = os.stat(self.path).st_mtime_ns if self.path else None
        except OSError:
            mark = None
        if mark != self.seen:
            self.seen = mark
            self.at = {str(k): v for k, v in T.load(self.path).items() if isinstance(v, (int, float)) and time.time() - v < 30 * 86400}
        return self.at

    def change(self, tid, at=None):
        if tid not in self.load() and at is None:
            return
        self.at.pop(tid, None)
        if at is not None:
            self.at[tid] = at
        if self.path:
            os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
            with open(os.open(self.path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                json.dump(self.at, f)
            os.replace(self.path + ".new", self.path)
            self.seen = os.stat(self.path).st_mtime_ns


class Codex:
    def __init__(self, path=SOCKET, changed=lambda: None, profile="", left=""):
        self.profile = profile
        self.path, self.changed = os.path.expanduser(path), changed
        self.socket, self.waiting, self.count = None, {}, 0
        self.threads, self.left, self.checked = {}, Left(left), set()       # left: closed by you, not opened again until it works again
        self.who, self.limits, self.limits_at, self.login = {}, {}, 0, None
        self.models = []
        self.settled = False                        # connected, and we know who is signed in
        self.poke = asyncio.Event()                 # its service was just started: do not wait
        self.extra = lambda tid: (None, False)      # settings a thread needs whenever it is opened, such as its tools

    @property
    def on(self):
        return self.socket is not None

    async def run(self):
        """Stays connected for as long as the service is there."""
        while True:
            if os.path.exists(self.path):
                try:
                    await self.session()
                except (Closed, OSError, asyncio.TimeoutError, Refused):
                    pass
                finally:
                    self.lost()
            try:
                await asyncio.wait_for(self.poke.wait(), 5)
                self.poke.clear()
            except asyncio.TimeoutError:
                pass

    def lost(self):
        if self.socket:
            self.socket.close()
        self.socket, self.threads, self.settled = None, {}, False
        for f in self.waiting.values():
            if not f.done():
                f.set_exception(Refused("The connection to Codex was lost."))
        self.waiting = {}
        self.changed()

    async def session(self):
        self.socket = await Socket.connect(self.path)
        reader = asyncio.ensure_future(self.read())
        try:
            await self.ask("initialize", {"clientInfo": {"name": "pandemonium", "title": "Pandemonium", "version": "0.1"},
                                          "capabilities": {"experimentalApi": True, "optOutNotificationMethods": QUIET}})
            await self.socket.send('{"method":"initialized"}')
            await self.account()
            try:
                self.models = [{"id": m.get("id"), "name": m.get("displayName") or m.get("id"), "default": bool(m.get("isDefault"))}
                               for m in (await self.ask("model/list", {})).get("data") or [] if not m.get("hidden")]
            except Refused:
                pass                                # nobody is signed in yet, for example
            self.settled = True
            while not reader.done():
                await self.sync()
                await asyncio.wait([reader], timeout=4)
        finally:
            reader.cancel()
            await asyncio.gather(reader, return_exceptions=True)

    async def read(self):
        while True:
            d = json.loads(await self.socket.receive())
            if "method" not in d:
                f = self.waiting.pop(d.get("id"), None)
                if f and not f.done():
                    if d.get("error"):
                        f.set_exception(Refused("Codex: " + str(d["error"].get("message") or "error")))
                    else:
                        f.set_result(d.get("result") or {})
            else:
                try:
                    self.take(d["method"], d.get("params") or {}, d.get("id"))
                except (KeyError, TypeError, AttributeError, ValueError):
                    pass                            # a message of a kind this version does not know

    async def ask(self, method, params, seconds=30):
        if not self.socket:
            raise Refused("Codex is not running on this machine.")
        self.count += 1
        f = self.waiting[self.count] = asyncio.get_running_loop().create_future()
        await self.socket.send(json.dumps({"id": self.count, "method": method, "params": params}))
        try:
            return await asyncio.wait_for(f, seconds)
        except asyncio.TimeoutError:
            raise Refused("Codex does not answer.")

    async def sync(self):
        """Joins every thread that is open in the service."""
        loaded = (await self.ask("thread/loaded/list", {})).get("data") or []
        left = self.left.load()
        for tid in [x for x, t in self.threads.items() if x in left and not t.turn and left[x] >= t.last]:      # closed in another console
            self.threads.pop(tid)
            await self.ask("thread/unsubscribe", {"threadId": tid})
        for tid in loaded:
            t = self.threads.get(tid)
            if t and t.joined or tid in left and tid in self.checked:
                continue
            try:
                if not t:
                    t = Thread((await self.ask("thread/read", {"threadId": tid, "includeTurns": False}))["thread"])
                    if tid in left:                 # has it been used again since, in a terminal?
                        if t.last <= left[tid] + 2:
                            self.checked.add(tid)
                            continue
                        self.left.change(tid)
                    self.threads[tid] = t
                # Joining changes nothing about the thread: no settings are passed.
                got = await self.ask("thread/resume", {"threadId": tid, "excludeTurns": True})
                t.settings(got)
                t.joined = True
                await self.fill(t)
            except Refused:
                continue
        for tid in [x for x in self.threads if x not in loaded and self.threads[x].joined]:
            del self.threads[tid]
        for t in list(self.threads.values()):
            if len(t.order) > KEEP and t.filled:
                await self.shorten(t)
        if time.time() - self.limits_at > 300:
            await self.account()
        self.changed()

    async def shorten(self, t):
        """Lets go of old entries. The place to read on from must fit the oldest one that stays, so both come from the service."""
        try:
            found, cursor = await self.page(t.info["id"])
        except Refused:
            return
        first = next((e["id"] for e in found if e["id"] in t.entries), None)
        if first and cursor:
            at = t.order.index(first)
            for x in t.order[:at]:
                t.entries.pop(x, None)
            t.order, t.cursor = t.order[at:], cursor

    async def fill(self, t, want=60):
        """The last entries of a thread, or the ones before what we have. A turn can have thousands of items, so they come in pages."""
        if not t.filled:
            turn = ((await self.ask("thread/turns/list", {"threadId": t.info["id"], "limit": 1, "sortDirection": "desc", "itemsView": "notLoaded"})).get("data") or [{}])[0]
            if turn.get("status") == "inProgress":
                t.turn = turn["id"]
            t.error = (turn.get("error") or {}).get("message") or ""
        found, t.cursor = await self.page(t.info["id"], t.cursor, want, t.entries)
        for e in reversed(found):
            t.put(e, True)
        t.filled = True
        return found

    async def page(self, tid, cursor=None, want=60, have=()):
        """Returns (at least `want` entries before the cursor, oldest first; the next cursor)."""
        found = []
        while len(found) < want:
            got = await self.ask("thread/items/list", dict({"threadId": tid, "limit": 100, "sortDirection": "desc"}, **({"cursor": cursor} if cursor else {})), 60)
            for x in got.get("data") or []:                         # the newest first
                e = entry(x["item"], T.ms(x.get("startedAtMs") or x.get("completedAtMs")))
                if e and e["id"] not in have:
                    found.insert(0, e)
            cursor = got.get("nextCursor")
            if not cursor:
                break
        return found, cursor

    def take(self, method, p, rid):
        if method == "account/rateLimits/updated":
            self.rates(p)
        elif method == "account/login/completed":
            self.login = {"done": bool(p.get("success")), "error": p.get("error") or ""}
            self.limits_at = 0
        elif method == "account/updated":
            self.limits_at = 0
        t = self.threads.get(p.get("threadId"))
        if method == "thread/status/changed" and not t and p["status"].get("type") == "active":
            self.left.change(p["threadId"])                         # work has started again in a terminal
        if not t:
            return
        now = time.time()
        if rid is not None:
            t.asks[rid] = [method, p, {}]
        elif method == "serverRequest/resolved":
            t.asks.pop(p.get("requestId"), None)
        elif method == "thread/status/changed":
            t.status = p["status"]
        elif method == "thread/name/updated":
            t.info["name"] = p.get("threadName") or p.get("name")
        elif method == "thread/settings/updated":
            s = p.get("threadSettings") or p.get("settings") or p
            t.settings(s)
        elif method == "thread/closed":
            t.joined = False
        elif method == "turn/started":
            t.turn, t.error = p["turn"]["id"], ""
        elif method == "turn/completed":
            t.turn, t.asks = None, {}
            t.error = (p["turn"].get("error") or {}).get("message") or ""
            if t.error:
                t.put({"id": p["turn"]["id"] + ":error", "at": now, "kind": "note", "text": T.line(t.error, 400)})
            elif p["turn"].get("status") == "interrupted":
                t.put({"id": p["turn"]["id"] + ":stop", "at": now, "kind": "note", "text": "Interrupted."})
        elif method in ("item/started", "item/completed"):
            e = entry(p["item"], (p.get("startedAtMs") or p.get("completedAtMs") or now * 1000) / 1000)
            if e:
                old = t.entries.get(e["id"])
                t.put(dict(e, at=old["at"]) if old else e)
        elif method == "item/agentMessage/delta":
            old = t.entries.get(p["itemId"]) or {"id": p["itemId"], "at": now, "kind": "say", "text": ""}
            t.put(dict(old, text=old["text"] + p["delta"], partial=True))
        elif method == "item/commandExecution/outputDelta":
            old = t.entries.get(p["itemId"])
            if old:
                t.put(dict(old, output=T.cut((old.get("output") or "") + str(p.get("delta") or ""), OUTPUT)))
        elif method == "thread/tokenUsage/updated":
            u = p["tokenUsage"]
            t.context, t.window = (u.get("last") or {}).get("totalTokens") or t.context, u.get("modelContextWindow") or t.window
        if not method.startswith("thread/tokenUsage"):
            t.last = now
        self.changed()

    def question(self, t):
        """What the thread wants to know, in the shape that screen.parse uses."""
        for rid, (method, p, answers) in t.asks.items():
            q = {"id": "x%s" % rid, "title": "", "body": str(p.get("reason") or ""), "question": "", "at": 0, "ready": True, "hint": "", "options": []}
            if method == "item/commandExecution/requestApproval":
                body = "\n".join(x for x in (bare(str(p.get("command") or "")), q["body"]) if x)
                network = p.get("networkApprovalContext") or {}
                q.update(title="Network access" if network else "Command", body=body, question="Allow the connection to %s?" % network["host"] if network.get("host") else "Run this command?")
                if usual(p) and str(p.get("cwd") or t.info.get("cwd")) == str(t.info.get("cwd")):
                    q.update(what="command", command=bare(str(p["command"])))
                else:
                    more = {k: v for k, v in p.items() if v is not None and k != "networkApprovalContext" and (k not in KNOWN or k in USUAL and v not in USUAL[k])}
                    q["body"] += "\n" + json.dumps(more, indent=1) if more else ""
                q["choices"] = [(CHOICES[d], {"decision": d}) for d in p.get("availableDecisions") or ("accept", "acceptForSession", "decline") if isinstance(d, str) and d in CHOICES]
            elif method == "item/fileChange/requestApproval":
                e = t.entries.get(p.get("itemId")) or {}
                q.update(title=e.get("title") or "Edit files", question="Make these changes?", choices=[(CHOICES[d], {"decision": d}) for d in ("accept", "acceptForSession", "decline")])
            elif method == "item/permissions/requestApproval":
                want = {k: v for k, v in (p.get("permissions") or {}).items() if v}
                q.update(title="More permissions", body="\n".join(x for x in (q["body"], json.dumps(want, indent=1)) if x), question="Give these permissions?",
                         choices=[("Yes, this time", {"permissions": want, "scope": "turn"}), ("Yes, for this session", {"permissions": want, "scope": "session"}), ("No", {"permissions": {}})])
            elif method == "item/tool/requestUserInput":
                open_ = [x for x in p.get("questions") or [] if x["id"] not in answers]
                if not open_:
                    continue
                x = open_[0]
                q.update(id="x%s:%s" % (rid, x["id"]), what="question", title=x.get("header") or "", question=x.get("question") or "", free=bool(x.get("isOther") or not x.get("options")))
                q["options"] = [{"label": o.get("label"), "detail": o.get("description") or "", "checked": None} for o in x.get("options") or []]
                return q, rid, x["id"]
            elif method == "mcpServer/elicitation/request":
                form = ((p.get("requestedSchema") or {}).get("properties") or {}) if isinstance(p.get("requestedSchema"), dict) else {}
                q.update(what="tool", title="A tool asks", question=str(p.get("message") or ""), body=str(p.get("url") or ""))
                q["choices"] = ([] if form else [("Yes", {"action": "accept", "content": {}})]) + [("No", {"action": "decline"})]
                q["hint"] = "It wants a form filled in. Open the terminal for that." if form else ""
            else:
                continue
            q["options"] = [{"label": label, "detail": "", "checked": None} for label, _ in q["choices"]]
            return q, rid, None
        return None

    def asked(self, t):
        """Since when the question in front is open. Codex tells it again to everyone who joins, so when it was heard says little."""
        found = self.question(t)
        if not found:
            return t.last
        p = t.asks[found[1]][1]
        at = T.ms(p.get("startedAtMs")) or (t.entries.get(p.get("itemId")) or {}).get("at") or t.last
        return min(at, t.last)

    async def answer(self, tid, ident, index, words=""):
        t = self.threads.get(tid)
        found = self.question(t) if t else None
        if not found or found[0]["id"] != ident:
            raise Refused("The question has changed. Nothing was answered.")
        q, rid, part = found
        if not (words and part) and not 0 <= index < len(q["options"]):
            raise Refused("There is no such answer.")
        if part:
            method, p, answers = t.asks[rid]
            answers[part] = {"answers": [words or q["options"][index]["label"]]}
            if len(answers) < len(p["questions"]):
                self.changed()
                return
            result = {"answers": answers}
        else:
            result = q["choices"][index][1]
        t.asks.pop(rid, None)
        await self.socket.send(json.dumps({"id": rid, "result": result}))
        self.changed()

    async def send(self, tid, words, pictures=()):
        t = await self.open(tid)
        given = [{"type": "text", "text": words}] if words.strip() else []
        given += [{"type": "localImage", "path": p} for p in pictures]
        if t.turn:
            try:
                await self.ask("turn/steer", {"threadId": tid, "expectedTurnId": t.turn, "input": given})
                return
            except Refused:
                if t.turn:
                    raise
        t.turn = (await self.ask("turn/start", {"threadId": tid, "input": given}))["turn"]["id"]

    async def open(self, tid, mode=""):
        """Makes sure a thread is open in the service, also when it was closed before. `mode` counts only when this opens it."""
        self.left.change(tid)
        if tid not in self.threads:
            config, only = self.extra(tid)
            got = await self.ask("thread/resume", dict({"threadId": tid, "excludeTurns": True}, **await self.limits_of(mode, config, only, tid=tid)), 60)
            t = Thread(got["thread"])
            t.settings(got)
            t.joined = True
            self.threads[tid] = t
            await self.fill(t)
        return self.threads[tid]

    async def limits_of(self, mode, config, only, cwd="", tid=""):
        """Rules and settings for a thread. One that may only read gets no other tools than ours: neither your own servers nor apps and plugins, which know nothing of the sandbox."""
        if only:
            try:
                # Servers of the repository are only named when Codex knows the folder.
                cwd = cwd or (await self.ask("thread/read", {"threadId": tid, "includeTurns": False}))["thread"]["cwd"]
                others = (await self.ask("config/read", {"includeLayers": False, "cwd": cwd}))["config"].get("mcp_servers") or {}
            except (KeyError, AttributeError, TypeError):
                raise Refused("Codex does not say which tools it has, so it cannot be kept from using them.")
            ours = (config or {}).get("mcp_servers") or {}
            if set(ours) & set(others):         # Codex would mix the two
                raise Refused("There is a tool server with the name of ours in Codex's settings or in this project, so it cannot be kept from using it.")
            mode, config = "look", dict(config or {}, mcp_servers=dict({n: {"enabled": False} for n in others if n not in ours}, **ours), features={"apps": False, "plugins": False})
        return dict(MODES.get(mode or "", {}), **({"config": config} if config else {}))

    async def start(self, cwd, model=None, mode=None, config=None, only=False):
        cwd = os.path.expanduser(cwd)
        if not os.path.isdir(cwd):
            raise Refused("The folder %s does not exist." % cwd)
        p = dict({"cwd": cwd}, **await self.limits_of(mode, config, only, cwd))
        if model:
            p["model"] = model
        return self.add(await self.ask("thread/start", p, 60))

    async def branch(self, tid, ident, config=None):
        """A new thread with everything before the turn of the item `ident`. Returns (its id, what was said, when), without an id when nothing came before."""
        cursor = found = None
        while not found:
            got = await self.ask("thread/items/list", dict({"threadId": tid, "limit": 100, "sortDirection": "desc"}, **({"cursor": cursor} if cursor else {})), 60)
            found, cursor = next((x for x in got.get("data") or [] if x["item"].get("id") == ident), None), got.get("nextCursor")
            if not cursor and not found:
                raise Refused("That message cannot be found anymore.")
        cursor, seen, before = None, False, None
        while not before:
            got = await self.ask("thread/turns/list", dict({"threadId": tid, "limit": 100, "sortDirection": "desc", "itemsView": "notLoaded"}, **({"cursor": cursor} if cursor else {})), 60)
            for x in got.get("data") or []:
                if seen:
                    before = x["id"]
                    break
                seen = x["id"] == found["turnId"]
            cursor = got.get("nextCursor")
            if not cursor:
                break
        e = entry(found["item"], T.ms(found.get("startedAtMs") or found.get("completedAtMs"))) or {}
        new = self.add(await self.ask("thread/fork", dict({"threadId": tid, "lastTurnId": before, "excludeTurns": True}, **(await self.limits_of("look", config, True, tid=tid) if config else {})), 60), False) if before else None
        if new:
            await self.fill(self.threads[new])
        return new, e.get("text") or "", e.get("at") or 0

    def add(self, got, filled=True):
        t = Thread(got["thread"])
        t.settings(got)
        t.joined, t.filled = True, filled
        self.threads[t.info["id"]] = t
        self.changed()
        return t.info["id"]

    async def interrupt(self, tid):
        t = self.threads.get(tid)
        if not t or not t.turn:
            raise Refused("It is not working on anything.")
        await self.ask("turn/interrupt", {"threadId": tid, "turnId": t.turn})

    async def close(self, tid):
        t = self.threads.get(tid)
        if t and t.turn:
            await self.interrupt(tid)
        await self.ask("thread/unsubscribe", {"threadId": tid})
        self.left.change(tid, time.time())
        self.checked.add(tid)
        self.threads.pop(tid, None)
        self.changed()

    async def older(self, tid, before):
        """Returns (entries before the one named, whether there is more)."""
        t = await self.open(tid)
        for _ in range(40):
            if not t.cursor or before in t.entries and t.order.index(before) > 0:
                break
            await self.fill(t)
        if before not in t.entries:
            raise Refused("The older part cannot be found from here. Open the session again and scroll back.")
        at = t.order.index(before) if before in t.entries else 0
        return [t.entries[i] for i in t.order[max(0, at - 200):at]], at > 200 or bool(t.cursor)

    async def closed(self, limit=60):
        if not self.on:
            return []
        got = await self.ask("thread/list", {"limit": limit, "sortKey": "updated_at", "archived": False})
        return [{"id": x["id"], "tool": "codex", "title": T.line(x.get("name") or x.get("preview"), 90) or "Untitled", "cwd": x["cwd"], "folder": T.short(x["cwd"]),
                 "repo": T.repo(x["cwd"]), "profile": self.profile, "say": T.line(x.get("preview"), 200) if x.get("name") else "", "last": x.get("updatedAt") or 0, "branch": (x.get("gitInfo") or {}).get("branch") or ""}
                for x in got.get("data") or [] if x["id"] not in self.threads and not x.get("ephemeral")]

    async def account(self):
        me = (await self.ask("account/read", {})).get("account") or {}
        if me != self.who:
            self.limits = {}
        self.who, self.limits_at = me, time.time()
        if me:
            try:
                self.rates(await self.ask("account/rateLimits/read", {}))
            except Refused:
                pass

    def rates(self, p):
        r = p.get("rateLimits") or {}
        if r.get("limitId") in (None, "codex"):
            self.limits = dict(self.limits, **{k: v for k, v in r.items() if v is not None})

    def state(self):
        if not self.on:
            return None
        windows = []
        for w in (self.limits.get("primary"), self.limits.get("secondary")):
            if isinstance(w, dict) and w.get("usedPercent") is not None:
                minutes = w.get("windowDurationMins") or 0
                windows.append({"used": w["usedPercent"], "resets": w.get("resetsAt") or 0,
                                "label": "week" if minutes == 10080 else "%d hours" % round(minutes / 60) if minutes < 2880 else "%d days" % round(minutes / 1440)})
        name = self.who.get("email") or self.who.get("type") or ""
        return {"tool": "codex", "profile": self.profile, "id": name, "name": name, "plan": self.who.get("planType") or "", "windows": windows, "at": self.limits_at}

    async def sign_in(self):
        self.login = None
        got = await self.ask("account/login/start", {"type": "chatgptDeviceCode"})
        return {"url": got["verificationUrl"], "code": got["userCode"], "login": got["loginId"]}

    async def sign_out(self):
        await self.ask("account/logout", {})
        await self.account()
        self.changed()


CHOICES = {"accept": "Yes", "acceptForSession": "Yes, for this session", "decline": "No", "cancel": "No, and stop"}
MODES = {"ask": {"approvalPolicy": "untrusted", "sandbox": "read-only"}, "edits": {"approvalPolicy": "on-request", "sandbox": "workspace-write"},
         "look": {"approvalPolicy": "never", "sandbox": "read-only"}, "all": {"approvalPolicy": "never", "sandbox": "danger-full-access"}}
