"""One machine: finds its sessions, says what each is doing, and carries out what you ask for."""

import asyncio
import base64
import glob
import hashlib
import json
import os
import re
import shlex
import signal
import subprocess
import sys
import tempfile
import time
import uuid

from . import claude as claude_, profiles, screen, search
from . import text as T
from .claude import Sessions
from .code import Code, picture
from .codex import Codex
from .desk import ONLY, Desk, reads
from .ends import Ends
from .mux import Mux, Pasted, Refused
from .shell import Shell
from .trail import Trail

MODES = {"ask": "manual", "edits": "acceptEdits", "plan": "plan", "auto": "auto", "look": "dontAsk"}      # "all" needs its own switch
KNOWN = ("manual", "acceptEdits", "plan", "auto", "dontAsk")
OURS = dict({v: k for k, v in MODES.items()}, default="ask", bypassPermissions="all")
SPINNER = re.compile(r"^\s*[^\w\s❯⎿⏺│─>]\s+(\S.*…\s*(?:\(.*\))?)\s*$")
SIGN_IN = "sign-in"


def boot():
    """What is different after every start of this machine, or "" when it cannot be told."""
    try:
        if sys.platform == "darwin":
            return subprocess.run(["/usr/sbin/sysctl", "-n", "kern.bootsessionuuid"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5).stdout.decode().strip()
        with open("/proc/sys/kernel/random/boot_id") as f:
            return f.read().strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def options(args):
    """What was said to Claude before its name. An agent may have chosen the name, and in this line nothing shows where that ends, so we put it last."""
    return re.split(r"\s(?:--name|-n)[\s=]", args, maxsplit=1)[0]


def flag(args, name):
    m = re.search(r"\s--%s[ =](\S+)" % name, options(args))
    return m.group(1) if m else ""


def tight(text):
    return re.sub(r"[\s│]+", "", str(text or ""))                    # Claude draws a line beside a command


def loose(text):
    return re.sub(r"[^A-Za-z0-9]+", "", str(text or ""))


def wants(given):
    """What counts when two notes are compared, and what the screen does not say."""
    return {k: v for k, v in given.items() if k != "timeout" and v is not False and v is not None} if isinstance(given, dict) else {}


def odd(given):
    """Whether a terminal could show something else than its words: such characters can vanish, or write over what stands there."""
    return not isinstance(given, dict) or not all(isinstance(x, str) and re.sub(r"[\n\t\xa0]", "", x).isprintable() for x in (given.get("command"), given.get("description") or ""))


def alike(parts, given):
    """Whether a note has anything to do with the screen, whatever the screen may have lost: only letters and digits count."""
    return loose(given.get("description")) + loose(given.get("command")) != "" and (loose(given.get("description")) + loose(given.get("command"))).endswith(loose("".join(parts)))


def fits(ask, parts, tool, given):
    """Whether a note of our hook can be the question on the screen, as far as the screen shows. It wraps lines, so spaces and new lines do not count."""
    if tool != "Bash" or not isinstance(given, dict) or not tight(given.get("command")):
        return False
    command, about = tight(given["command"]), tight(given.get("description"))
    if any("…" in x for x in parts):                                # perhaps not all of it is shown
        return False
    if ask["cut"]:                                                  # its beginning is not there: the end of the command, below the first dashed line or not
        shown = [tight(x) for x in parts]
        return len("".join(shown)) > 60 and shown[-1] == "" and (len(shown) == 2 and command.endswith(shown[0]) or len(shown) == 3 and command == shown[1] and about.endswith(shown[0]))
    return bool(re.match(r"Bash command( · from the .+)?\Z", ask["title"])) and ask["question"].startswith("Do you want to proceed") and [tight(x) for x in parts] == [about, command, ""]


def exact(ask, parts, asked, used=(), gone=(), cwd=""):
    """What an agent really wants, as its program told our hook: the screen wraps a command, may cut it, and does not show everything.

    `asked` are all notes of the session, `used` those that belong to earlier questions, `gone` those that surely wait no more. A note has to fit the
    screen, and no other may come near it: when a second one that wants something else looks alike, or cannot be compared, the question is yours.
    "note" gives each question a name of its own, "fits" is what it uses up."""
    found = [n for n in asked if fits(ask, parts, n[0], n[1])]
    if not found:
        for tool, given, at, folder in asked:
            for q in (given.get("questions") or [] if tool == "AskUserQuestion" and isinstance(given, dict) else []):
                if isinstance(q, dict) and tight(q.get("question")) and tight(q["question"]) in (tight(ask["question"]), tight(ask["body"]), tight(ask["body"]) + tight(ask["question"])):
                    return {"what": "question", "fits": []}
        return {"fits": []}
    out, new = {"fits": [n[2] for n in found]}, [n for n in found if n[2] not in used]
    if not new:
        return out
    given, folder = wants(new[0][1]), new[0][3]
    waiting = [n for n in asked if n[0] == "Bash" and n[2] not in gone]
    if any(wants(n[1]) != given for n in found) or any(n[3] != folder for n in new) or any(odd(n[1]) or alike(parts, n[1]) and wants(n[1]) != given for n in waiting):
        return out
    out["note"] = new[0][2]
    if ask["cut"]:
        out.update(whole=True, body="\n".join(x for x in (given.get("description"), given["command"]) if x))
    elif not set(given) - {"command", "description"}:               # it may go on in the background, or outside a sandbox: the screen does not say so
        inside = os.path.relpath(os.path.realpath(folder), os.path.realpath(cwd)) if cwd and folder else ""
        if not inside.startswith(".."):
            out.update(what="command", command=given["command"], into=os.path.normpath(os.path.join(cwd, inside)) if cwd else "")
    return out


class Notes:
    """Which notes of our hook belong to the question on a screen."""
    RIPE, LATE = .7, 3                                          # seconds

    def __init__(self, desk):
        self.desk, self.used, self.gone, self.last, self.quiet = desk, {}, {}, {}, {}

    @staticmethod
    def key(pane):
        return pane["name"], pane["id"]                         # a session that is opened again has the same name

    @staticmethod
    def note(ask):
        return [int(x) for x in ask["id"].split(".")[1:]]

    def read(self, pane, ask, cwd, now):
        """Adds to a question what the notes say, and gives it a name of its own. Changes nothing else.

        The note of a question comes with it. One that is new has to wait for the next look, in case that of the question is still being written, and
        one that comes much later belongs to another."""
        parts, key = ask.pop("parts"), self.key(pane)
        notes, last = self.desk.asked(pane["name"]) if pane["own"] else None, self.last.get(key)
        if last and last["before"] and last["before"]["end"] == ask["end"]:
            last = last["before"]
        ask["fits"] = []
        if notes and key in self.used:                          # the first look since we started: nobody knows what belongs to it
            got = exact(ask, parts, notes, self.used[key], self.gone[key], cwd)
            at = last["fits"].get(got.get("note")) if last and last["end"] == ask["end"] else None
            if at is None or now - at < self.RIPE or at - last["since"] > self.LATE:
                got = {k: v for k, v in got.items() if k == "fits" or got.get("what") == "question"}
            ask.update(got)
            if "note" in ask:
                ask["id"] = "%s.%d" % (ask["end"], ask.pop("note"))
        return ask

    def seen(self, pane, ask, now, waiting=False):
        """After each look: the note of a question is used up when it is gone, and so are those that nobody asked about.
        A screen that is being drawn may show nothing for a moment, so a question has to be away for a while. One that waits behind another screen is not gone."""
        key, last = self.key(pane), self.last.get(self.key(pane))
        if key not in self.used:
            notes = self.desk.asked(pane["name"])
            if notes is not None:
                self.used[key], self.gone[key] = {n[2] for n in notes}, set()
        if ask:
            mine, note, before = {n: now for n in ask.pop("fits")}, self.note(ask), last and last["before"]
            if before and before["end"] == ask["end"]:
                last = before                                   # its window was small for a moment
            if last and last["end"] == ask["end"]:
                self.last[key] = dict(last, fits={**mine, **last["fits"]}, note=note or last["note"], at=now)
            else:
                if last and ask["cut"]:
                    before = before or dict(last)               # perhaps it is the same one, and only its end is there now
                elif last:
                    self.over(key, last, mine, False)           # the same one can look different after the window changed its size
                    before = None
                self.last[key] = {"end": ask["end"], "since": now, "fits": mine, "note": note, "at": now, "before": before}
            self.quiet.pop(key, None)
        elif waiting:
            pass
        elif last:
            if now - last["at"] >= 2:
                self.over(key, last)
                del self.last[key]
        elif key in self.used and (key not in self.quiet or now - self.quiet[key][0] >= 5):
            old = self.quiet.get(key, (0, ()))[1]
            self.used[key].update(old)
            self.gone[key].update(old)
            self.quiet[key] = (now, [n[2] for n in self.desk.asked(pane["name"]) or ()])

    def over(self, key, last, still=(), sure=True):
        if key in self.used:                                    # others may ask the same, so only its own note, if that is known
            self.used[key].update(set(last["note"] or last["fits"]) - set(still))
            if sure:
                self.gone[key].update(last["note"])
        if last.get("before"):
            self.over(key, last["before"], still, False)

    def spend(self, pane, ask):
        self.over(self.key(pane), {"fits": ask["fits"], "note": self.note(ask)})
        self.last.pop(self.key(pane), None)

    def keep(self, panes):
        there = {self.key(x) for x in panes}
        for d in (self.used, self.gone, self.last, self.quiet):
            for k in [k for k in d if k not in there]:
                del d[k]


class Waiting(dict):
    """First messages that could not be sent yet: id -> text. Kept in a private file, so that a restart does not lose them."""

    def __init__(self, desk):
        super().__init__({k: v for k, v in T.load(desk.waiting_file).items() if isinstance(v, str)})
        self.desk = desk

    def keep(self):
        try:
            self.desk.private()
            self.desk.write(self.desk.waiting_file, json.dumps(self))
        except OSError:
            pass                            # a full disk must not stop the message itself

    def __setitem__(self, k, v):
        super().__setitem__(k, v)
        self.keep()

    def pop(self, k, *other):
        there = k in self
        v = super().pop(k, *other)
        if there:
            self.keep()
        return v


class Machine:
    def __init__(self, mux=None, claude=None, codex=None, hub="0", send=lambda m: None):
        self.mux, self.claude = mux or Mux(), claude or Sessions()
        self.wake = asyncio.Event()
        self.home = self.claude.home
        self.desk, self.code = Desk(self.home, hub, send), Code(self.mux.env)
        self.shell, self.notes, self.ends, self.trail = Shell(self.home), Notes(self.desk), Ends(self.home), Trail()
        self.codex = codex or Codex(changed=self.wake.set, left=self.desk.closed_file)
        self.codexes = {"": self.codex}     # profile -> its service
        self.codex.extra = self.extra
        self.jobs = {}                      # profile -> what keeps us connected to it
        self.procs, self.panes, self.watched = {}, [], set()
        self.sessions = {}                  # id -> what the hub is told
        self.started = {}                   # id -> how it was started, until Claude lists it
        self.first = Waiting(self.desk)     # id -> the first message, sent as soon as there is a composer
        self.unsent = {}                    # id -> why the first message is still in the composer
        self.sending = {}                   # id -> a lock: one thing at a time for each session
        self.opening = asyncio.Lock()       # sessions are opened again one at a time
        self.since, self.asking, self.live = {}, {}, {}
        self.tools, self.boot = {}, boot()

    # ---- looking ----

    def processes(self):
        out = subprocess.run(["ps", "-axo", "pid=,ppid=,tty=,args="], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=10).stdout.decode("utf-8", "replace")
        self.procs = {}
        for row in out.splitlines():
            v = row.split(None, 3)
            if len(v) == 4 and re.search(r"claude|codex", v[3][:400]):
                self.procs[int(v[0])] = {"ppid": int(v[1]), "tty": v[2].replace("/dev/", ""), "args": v[3]}

    def is_claude(self, pid):
        p = self.procs.get(pid)
        return bool(p) and "claude" in p["args"][:400]

    def pane(self, sid):
        """The tmux window a session is in, or None."""
        s = self.sessions.get(sid) or {}
        p = self.procs.get(s.get("pid"))
        for x in self.panes:
            if p and x["tty"] == p["tty"] or x["own"] and x["name"] == s.get("window"):
                return x
        return None

    async def capture(self, sid):
        pane = self.pane(sid)
        return await self.mux.capture(pane, True) if pane else ""

    def codex_may(self):
        """What the settings of Codex let its commands do: write in more folders, and reach the network."""
        try:
            with open(os.path.join(self.home, ".codex", "config.toml"), encoding="utf-8", errors="replace") as f:
                text = re.sub(r"(?m)^\s*#.*$", "", f.read())
        except OSError:
            text = ""
        part = re.search(r"(?ms)^\[sandbox_workspace_write\]\s*$(.*?)(?=^\[|\Z)", text)
        part = part.group(1) if part else ""
        roots = re.search(r"(?s)writable_roots\s*=\s*\[(.*?)\]", part)
        return {"roots": re.findall(r"[\"']([^\"']+)[\"']", roots.group(1)) if roots else [], "network": bool(re.search(r"(?m)^\s*network_access\s*=\s*true", part))}

    # ---- profiles ----

    def service(self, sid):
        """The Codex service that has a thread open; otherwise the usual one."""
        return next((c for c in self.codexes.values() if sid in c.threads), self.codex)

    def named(self, tool, name):
        name = str(name or "")
        if name not in profiles.found(self.home, tool):
            raise Refused("There is no profile named %s on this machine." % name)
        return name

    def refresh(self):
        """Notices profiles that were added, also by hand."""
        self.claude.profiles()
        for name in profiles.found(self.home, "codex"):
            if name not in self.codexes:
                path = os.path.join(profiles.folder(self.home, "codex", name), "app-server-control", "app-server-control.sock")
                c = self.codexes[name] = Codex(path, self.wake.set, name, self.desk.closed_file)
                c.extra = self.extra
                self.jobs[name] = asyncio.ensure_future(self.serve(c))

    async def serve(self, c):
        # The usual service is yours to start. A profile's only purpose is to be used from here, so its service is started for it.
        if os.path.exists(os.path.join(profiles.folder(self.home, "codex", c.profile), "auth.json")):
            try:
                await self.serving(c)
            except Refused:
                pass
        await c.run()

    async def serving(self, c):
        """Makes sure that a profile's Codex service runs."""
        if c.on or not c.profile:
            return c
        program = self.which("codex")
        if not program:
            raise Refused("Codex is not installed on this machine.")
        p = await asyncio.create_subprocess_exec(program, "app-server", "daemon", "start", env=dict(self.mux.env, **profiles.variables(self.home, "codex", c.profile)),
                                                 stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
        try:
            await asyncio.wait_for(p.wait(), 60)
        except asyncio.TimeoutError:
            p.kill()
        return c

    async def ready(self, name):
        """The service of a profile, connected."""
        c = await self.serving(self.codexes[self.named("codex", name)])
        for i in range(200):
            if c.settled or c.on and not c.profile:
                return c
            if not c.profile:
                break
            if i % 10 == 0 and not c.on:
                c.poke.set()
            await asyncio.sleep(.1)
        raise Refused("Codex is not running on this machine." if not c.profile else "Codex did not start for the profile %s." % c.profile)

    def extra(self, tid):
        """The settings a Codex thread needs whenever it is opened, and whether it may only read."""
        name, d = self.desk.of(tid)
        return self.desk.codex(name) if name else None, reads(d.get("how"))

    async def add_profile(self, tool, name):
        if tool not in ("claude", "codex"):
            raise Refused("Choose Claude or Codex.")
        if not self.which(tool):
            raise Refused("%s is not installed on this machine." % ("Claude Code" if tool == "claude" else "Codex"))
        name = str(name or "").strip().lower()
        profiles.create(self.home, tool, name)
        self.refresh()
        if tool == "codex":
            await self.ready(name)
        self.wake.set()
        return {"profile": name, "shell": profiles.shell(self.home, tool, name)}

    async def look(self):
        """Finds out how everything stands now."""
        self.refresh()
        self.processes()
        self.panes = await self.mux.panes()
        for x in self.panes:
            try:
                await self.mux.roomy(x)
            except Refused:
                pass                                    # it closed just now
        self.notes.keep(self.panes)
        now, out = time.time(), {}
        registry = self.claude.registry(self.is_claude)
        for sid, d in registry.items():
            out[sid] = await self.claude_state(sid, d, now)
        for sid, how in list(self.started.items()):
            pane = next((x for x in self.panes if x["own"] and x["name"] == how["window"]), None)
            if sid in registry or not pane:
                if sid in registry or now - how["at"] > 20:
                    del self.started[sid]
                continue
            out[sid] = await self.starting(sid, how, pane, now)
        for c, tid, t in [(c, tid, t) for c in self.codexes.values() for tid, t in c.threads.items()]:
            if not t.helper:
                out[tid] = self.codex_state(tid, t, c)
        for s in out.values():
            old = self.since.get(s["id"])
            if not old or old[0] != s["state"]:
                self.since[s["id"]] = old = (s["state"], now if old else s.get("since") or now)
            s["since"] = old[1]
        for s in out.values():
            q = s.get("ask") or {}
            if q.get("what") == "command" and T.pretends(q.get("into") or s["cwd"], q.get("command") or ""):
                q["odd"] = True
        self.sessions = out
        self.trail.keep(set(out))
        self.claude.forget(set(registry) | {h["id"] for s in out.values() for h in s["helpers"]} | self.watched)
        for sid, words in list(self.unsent.items()):
            if sid not in out or out[sid]["state"] != "turn" or screen.composer(await self.capture(sid)) == "empty":
                self.unsent.pop(sid)                    # you took care of it
            else:
                out[sid]["note"] = words
        for sid in list(self.first):
            if sid in out:
                asyncio.ensure_future(self.deliver(sid))
        return out

    async def claude_state(self, sid, d, now):
        t = self.claude.transcript(sid)
        if t:
            t.follow()
            if sid not in self.watched:
                t.fresh = {}
        r = t.reader if t else None
        p = self.procs[d["pid"]]
        pane = next((x for x in self.panes if x["tty"] == p["tty"]), None)
        cwd = d.get("cwd") or (r and r.cwd) or ""
        status = d.get("status")
        doing = list(r.pending.values())[-1][0] if r and r.pending else ""
        s = {"id": sid, "tool": "claude", "pid": d["pid"], "title": d.get("name") or (r and r.title) or "New session", "cwd": cwd, "folder": T.short(cwd), "repo": T.repo(cwd),
             "branch": r.branch if r else "", "model": r.model if r else "", "context": r.context if r else 0, "say": T.line(r.said, 220) if r else "", "doing": doing,
             "last": max(T.ms(d.get("statusUpdatedAt")), r.last_at if r else 0), "since": T.ms(d.get("statusUpdatedAt")), "ask": None, "live": "",
             "state": {"busy": "working", "shell": "command", "waiting": "asks"}.get(status, "turn"),
             "where": "tmux" if pane else "terminal", "write": bool(pane), "window": pane["name"] if pane and pane["own"] else "", "asks_you": bool(r) and T.asks(r.said),
             "attach": self.attach(pane), "helpers": self.claude.helpers(sid, now), "account": r.account if r else "", "profile": d.get("profile", ""),
             "mode": self.rules(p["args"], r), "asked_model": flag(p["args"], "model"), "kept": bool(r and r.last_at), "touched": self.touched(r.touched if r else {}, now)}
        if t:
            s["trail"] = self.trail.of(sid, t.recent, "", (s["state"], r.last_at, len(r.order), len(r.pending)), now)
        if pane and (status == "waiting" or sid in self.watched):
            text = await self.mux.capture(pane)
            s["ask"] = screen.parse(text)
            if status == "busy":
                s["live"] = next((m.group(1) for m in (SPINNER.match(x) for x in reversed(text.splitlines()[-25:])) if m), "")
            if s["ask"]:
                s["state"] = "asks"
                self.notes.read(pane, s["ask"], cwd, now)
        if pane and pane["own"]:
            self.notes.seen(pane, s["ask"], now, status == "waiting")
        elif s["ask"]:
            s["ask"].pop("fits")
        if status == "waiting" and not s["ask"]:
            what = str(d.get("waitingFor") or "")
            s["ask"] = {"id": "", "title": "", "body": "", "options": [], "at": None, "ready": False,
                        "question": "It needs your permission." if "permission" in what else "It asks you something." if "input" in what else "A screen is open in its terminal.",
                        "hint": "" if pane else "This session runs in a plain terminal. Answer there, or take it over."}
        return s

    async def starting(self, sid, how, pane, now):
        text = await self.mux.capture(pane)
        ask = screen.parse(text)
        if ask:
            ask.pop("parts")
        s = {"id": sid, "tool": "claude", "pid": 0, "title": how["title"], "cwd": how["cwd"], "folder": T.short(how["cwd"]), "repo": T.repo(how["cwd"]), "branch": "",
             "model": "", "context": 0, "say": "", "doing": "Starting", "last": how["at"], "since": how["at"], "ask": ask, "live": "", "state": "asks" if ask else "working",
             "where": "tmux", "write": True, "window": pane["name"], "asks_you": False, "attach": self.attach(pane), "helpers": [], "account": "", "profile": how["profile"]}
        if pane["dead"]:
            said = [x.strip() for x in screen.plain(text).splitlines() if x.strip() and not x.startswith("Pane is dead")]
            s.update(state="failed", doing="", say=T.line(" ".join(said[-4:]), 300) or "It ended right after the start.")
        return s

    def codex_state(self, tid, t, c):
        i, asked = t.info, c.question(t)
        flags = t.status.get("activeFlags") or []
        state = "asks" if asked or flags else "working" if t.status.get("type") == "active" or t.turn else "failed" if t.error or t.status.get("type") == "systemError" else "turn"
        last = [t.entries[x] for x in t.order[-30:]]
        said = next((e["text"] for e in reversed(last) if e["kind"] == "say"), "")
        running = next((e for e in reversed(last) if e.get("state") == "running"), None)
        ask = {k: v for k, v in asked[0].items() if k != "choices"} if asked else None
        window = next((x for x in self.panes if x["own"] and x["name"] == "codex-" + tid[-12:]), None)
        helpers = [{"id": h, "name": x.info.get("agentNickname") or "Helper", "doing": T.line(next((x.entries[e].get("title") or "" for e in reversed(x.order) if x.entries[e]["kind"] == "tool"), "Thinking"), 80), "at": x.last}
                   for h, x in c.threads.items() if x.helper and x.status.get("type") == "active" and tid in (x.info.get("parentThreadId"), x.info.get("sessionId"))]
        found = self.trail.of(tid, lambda: [t.entries[x] for x in t.order[-200:]], t.error if state == "failed" else "", (state, t.last, t.error), time.time())
        return {"id": tid, "tool": "codex", "pid": 0, "title": T.line(i.get("name") or i.get("preview"), 90) or "New session", "cwd": i["cwd"], "folder": T.short(i["cwd"]), "repo": T.repo(i["cwd"]),
                "branch": (i.get("gitInfo") or {}).get("branch") or "", "model": i.get("model") or "", "effort": i.get("reasoningEffort") or "", "context": t.context, "window_size": t.window,
                "say": T.line(said or t.error, 220), "doing": running["title"] if running and state == "working" else "", "last": t.last, "since": c.asked(t), "ask": ask, "live": "", "state": state,
                "where": "codex", "write": True, "window": window["name"] if window else "", "asks_you": T.asks(said), "attach": profiles.shell(self.home, "codex", c.profile, "resume " + tid), "helpers": helpers, "account": "", "profile": c.profile,
                "mode": t.rules(), "asked_model": "", "kept": bool(t.order), "touched": self.touched(t.touched, time.time()), "trail": found}

    @staticmethod
    def rules(args, r):
        """What a Claude may do without asking, in our words: what its transcript says, or how it was started. "" when that is not known."""
        return OURS.get(r.mode, "") if r and r.mode else "all" if "--dangerously-skip-permissions" in options(args).split() else OURS.get(flag(args, "permission-mode"), "")

    @staticmethod
    def touched(files, now):
        """The files a session changed in the last two hours, so that two sessions in the same files can be noticed."""
        return sorted(([f, int(at)] for f, at in files.items() if now - at < 7200), key=lambda x: -x[1])[:60]

    def attach(self, pane):
        """What to type in a shell on this machine to open the same session."""
        if not pane:
            return ""
        return "tmux %sattach -t %s" % ("-L %s " % self.mux.server if pane["own"] else "", shlex.quote(self.target(pane)))

    @staticmethod
    def target(pane):
        return "=" + pane["name"] if pane["own"] else pane["id"]        # your own tmux may show another window at the moment

    def links(self):
        """Who wrote to whom, between sessions of this machine and their helpers."""
        by_pid = {s["pid"]: s["id"] for s in self.sessions.values() if s["pid"]}
        by_name = {s["title"].lower(): s["id"] for s in self.sessions.values()}
        out = []
        for sid, s in self.sessions.items():
            t = self.claude.held.get(sid) if s["tool"] == "claude" else None
            for talk in (t.reader.talks[-30:] if t else []):
                if talk.get("helper"):
                    continue
                if "to" in talk:
                    to = str(talk["to"])
                    other = by_name.get(to.lower()) or (to if to in self.sessions else None) or by_pid.get(int((re.search(r"/(\d+)\.sock$", to) or [0, 0])[1]))
                    if other and other != sid:
                        out.append({"from": sid, "to": other, "at": talk["at"], "text": talk["text"]})
                else:
                    other = by_pid.get(talk.get("pid")) or by_name.get(str(talk["from"]).lower())
                    if other and other != sid:
                        out.append({"from": other, "to": sid, "at": talk["at"], "text": talk["text"]})
        seen = {}
        for x in sorted(out, key=lambda x: x["at"]):                # the sender and the receiver both have it
            seen[x["from"], x["to"], x["text"][:40]] = x
        return list(seen.values())[-60:]

    def state(self):
        accounts = [self.claude.account(n) for n in self.claude.roots]
        for name, c in self.codexes.items():
            a = c.state()
            if a or name:
                accounts.append(a or {"tool": "codex", "id": "", "name": "", "windows": [], "profile": name})
        up = 0
        try:
            load = os.getloadavg()[0] / (os.cpu_count() or 1)
        except OSError:
            load = 0
        return {"sessions": list(self.sessions.values()), "links": self.links(), "accounts": accounts, "load": round(load, 2), "up": up, "home": T.HOME, "boot": self.boot, "server": self.mux.running,
                "tmux": bool(self.mux.tmux), "codex": self.codex.on, "claude": bool(self.which("claude")), "models": self.codex.models}

    def which(self, name):
        if name not in self.tools:
            path = self.mux.env["PATH"]
            self.tools[name] = next((os.path.join(d, name) for d in path.split(":") if os.access(os.path.join(d, name), os.X_OK)), "") \
                or next((p for p in self.found_by_shell(name) if os.path.exists(p)), "")
        return self.tools[name]

    def found_by_shell(self, name):
        try:
            out = subprocess.run([self.mux.env.get("SHELL") or "/bin/bash", "-ilc", "command -v " + name], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                 timeout=10, env=self.mux.env).stdout.decode("utf-8", "replace")
            return [x.strip() for x in out.splitlines() if x.startswith("/")]
        except (OSError, subprocess.TimeoutExpired):
            return []

    # ---- conversations ----

    def kind(self, sid):
        """'claude' or 'codex', for an open or a closed session."""
        if any(sid in c.threads for c in self.codexes.values()):
            return "codex"
        return "claude" if sid in self.started or sid in self.sessions or self.claude.path(sid) else "codex"

    async def watch(self, sid):
        """The latest entries of a session; from now on changes to it are reported."""
        new = sid not in self.watched           # somebody else who watches must still get what has not been sent yet
        self.watched.add(sid)
        if self.kind(sid) == "codex":
            t = self.service(sid).threads.get(sid)
            if not t:
                found, cursor = await (await self.keeper(sid)).page(sid)
                return {"entries": found, "more": bool(cursor), "closed": True}
            if new:
                t.dirty = set()
            return {"entries": [t.entries[i] for i in t.order[-200:]], "more": len(t.order) > 200 or bool(t.cursor)}
        t = self.claude.transcript(sid)
        if not t:
            return {"entries": [], "more": False}               # just started: nothing is written yet
        if new:
            t.news()
        else:
            t.follow()
        return {"entries": t.recent(), "more": bool(t.start) or len(t.reader.order) > 200}

    async def older(self, sid, before, start=None):
        if self.kind(sid) == "codex":
            found, more = await (await self.keeper(sid)).older(sid, before)
            return {"entries": found, "more": more, "start": None}
        t = self.claude.transcript(sid)
        if not t:
            return {"entries": [], "more": False, "start": None}
        found, start, more = t.older(before, start)
        return {"entries": found, "start": start, "more": more}

    def news(self):
        """What changed in the watched conversations: [(id, entries)]."""
        out = []
        for sid in list(self.watched):
            t = self.service(sid).threads.get(sid)
            if t:
                if t.dirty:
                    out.append((sid, [t.entries[i] for i in t.order if i in t.dirty]))
                    t.dirty = set()
                continue
            if sid not in self.claude.held and not self.claude.path(sid):
                continue
            t = self.claude.transcript(sid)
            changed = t.news() if t else []
            if changed:
                out.append((sid, changed))
        return out

    # ---- doing ----

    def lock(self, sid):
        return self.sending.setdefault(sid, asyncio.Lock())

    def mine(self, sid):
        """The tmux window of a Claude session, for writing to it."""
        s = self.sessions.get(sid)
        if not s:
            raise Refused("This session is closed. Open it again to continue.")
        pane = self.pane(sid)
        if not pane:
            raise Refused("This session runs in a plain terminal. Take it over to write to it from here.")
        return pane

    async def send(self, sid, words, pictures=()):
        pictures = [self.pasted(p) for p in pictures]
        async with self.lock(sid):
            if self.kind(sid) == "codex":
                await (await self.keeper(sid)).send(sid, words, pictures)
            else:
                await self.mux.send(self.mine(sid), words, pictures)
        self.wake.set()

    # ---- pictures you paste ----

    def paste(self, data):
        """Keeps a picture where the session can read it. Returns its path."""
        data = base64.b64decode(data)
        kind = picture(data)
        if not kind:
            raise Refused("Only PNG, JPEG, GIF and WebP pictures can be sent.")
        folder = self.desk.private("pictures")
        for old in glob.glob(os.path.join(folder, "*")):
            if time.time() - os.path.getmtime(old) > 30 * 86400:
                os.unlink(old)
        path = os.path.join(folder, hashlib.sha256(data).hexdigest()[:20] + "." + kind)
        with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
            f.write(data)
        return path

    def pasted(self, name):
        path = os.path.join(self.desk.private("pictures"), os.path.basename(str(name)))
        if not os.path.isfile(path):
            raise Refused("The picture is gone. Add it again.")
        return path

    # ---- finding what was said ----

    async def search(self, words, seconds=15, most=30, before=0, wide=False):
        files, seen = [], set()
        for root in self.claude.projects:
            files += [(p, os.path.basename(p)[:-6], "claude") for p in glob.glob(os.path.join(root, "*", "*.jsonl"))]
        for name in self.codexes:
            root = profiles.folder(self.home, "codex", name)
            files += [(p, p[-42:-6], "codex") for p in glob.glob(os.path.join(root, "sessions", "**", "rollout-*.jsonl"), recursive=True)]
        files = sorted(((p, s, t) for p, s, t in files if not (s in seen or seen.add(s)) and os.path.exists(p) and (not before or os.path.getmtime(p) < before)), key=lambda x: -os.path.getmtime(x[0]))
        p = await asyncio.create_subprocess_exec(sys.executable, "-c", search.SOURCE, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            out, _ = await asyncio.wait_for(p.communicate(json.dumps({"words": words, "files": files, "seconds": seconds, "most": most, "wide": wide}).encode()), seconds + 15)
            got = json.loads(out)
        except (asyncio.TimeoutError, ValueError):
            raise Refused("The search did not finish.")
        finally:
            if p.returncode is None:
                p.kill()
        found = []
        for x in got["found"]:
            s = self.sessions.get(x["id"]) or await self.about(x["id"], x["tool"])
            if s:
                found.append(dict({k: s.get(k, "") for k in ("title", "cwd", "folder", "repo", "branch", "profile")}, **x))
        return dict(got, found=found)

    # ---- what was left behind ----

    async def loose(self):
        """What sessions left in the folders where they worked: see ends.py."""
        got = await self.ends.look(list(self.claude.projects), [os.path.join(profiles.folder(self.home, "codex", n), "sessions") for n in self.codexes], self.sessions, self.claude.path)
        for w in [w for r in got["repos"] for w in r["who"] if not w["title"]]:
            try:
                w["title"] = (await self.about(w["id"], w["tool"]) or {}).get("title", "")
            except Refused:
                pass
        return got

    async def about(self, sid, tool):
        """Title and folder of a closed session."""
        if tool == "claude":
            return claude_.glance(self.claude.path(sid))
        for c in self.codexes.values():
            try:
                i = (await c.ask("thread/read", {"threadId": sid, "includeTurns": False}))["thread"]
            except (Refused, KeyError):
                continue
            if i.get("parentThreadId"):
                return None
            return {"title": T.line(i.get("name") or i.get("preview"), 90) or "Untitled", "cwd": i["cwd"], "folder": T.short(i["cwd"]), "repo": T.repo(i["cwd"]), "profile": c.profile}
        return None

    # ---- going back ----

    async def fork(self, sid, ident, copy="", mode="", profile=""):
        """A new session that knows the conversation before the message `ident`. With `copy`, in a copy of the code as it was then."""
        ident, kept = str(ident).split(":")[0] if self.kind(sid) == "claude" else str(ident), self.desk.of(sid)[1]
        limited = reads(kept.get("how"))                # what may only read has no copy that may do more
        if self.kind(sid) == "codex":
            c = await self.keeper(sid)
            cwd = (self.sessions.get(sid) or await self.about(sid, "codex") or {}).get("cwd") or "~"
            if copy:
                raise Refused("A copy of the code is only possible for Claude sessions.")
            ticket = self.desk.ticket(kept["tools"], kept["how"]) if limited else None
            new, said, at = await c.branch(sid, ident, self.desk.codex(ticket) if ticket else None)
            if ticket and new:
                self.desk.bind(ticket, new)
            if limited and not new:
                raise Refused("There is nothing before that message.")
            return {"session": new or await c.start(cwd, mode=mode), "text": T.pictures(said)[0]}
        path = self.claude.path(sid)
        if not path:
            raise Refused("This conversation is not on this machine anymore.")
        t = self.claude.transcript(sid)
        t.follow()
        cwd, title, new = t.reader.cwd, t.reader.title, str(uuid.uuid4())
        got = await asyncio.get_running_loop().run_in_executor(None, claude_.branch, path, ident, new)
        if not got:
            raise Refused("That message cannot be found anymore.")
        said, at, some = got
        if copy:
            base = await self.code.then(cwd, at)
            if not base:
                raise Refused("There was no commit yet at that time.")
            cwd = (await self.code.copy(cwd, "back-" + new[:8], "pandemonium/back-" + new[:8], base))["path"]
        file = os.path.join(os.path.dirname(path), new + ".jsonl")
        title = T.line(title, 60) + " (from an earlier point)"
        if some:
            with open(file, "a") as f:
                f.write(json.dumps({"type": "custom-title", "customTitle": title, "sessionId": new}, separators=(",", ":")) + "\n")
        return {"session": await self.start("claude", cwd, mode=mode, title=title, resume=new if some else "", profile=profile, file=file if some else "", **({"tools": kept["tools"], "how": kept["how"]} if limited else {})), "text": "" if T.passed_on(said) else T.pictures(said)[0]}

    async def deliver(self, sid):
        """Sends the first message of a new session as soon as it can take one."""
        s = self.sessions.get(sid)
        if self.lock(sid).locked() or not s or s["state"] == "failed":
            return
        async with self.lock(sid):
            pane = self.pane(sid)
            if pane and sid in self.first and screen.composer(await self.mux.capture(pane, True)) == "empty":
                words = self.first.pop(sid)
                try:
                    await self.mux.send(pane, words)
                except Pasted as e:                         # sending it again could send it twice
                    self.unsent[sid] = str(e)
                except Refused:
                    self.first[sid] = words

    async def judge(self, system, words, schema, model="haiku"):
        """Asks a small model that has no tools, for the first officer. Nothing of it is saved."""
        program = self.which("claude")
        if not program:
            raise Refused("Claude Code is not installed on this machine.")
        p = await asyncio.create_subprocess_exec(program, "-p", "--model", model, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence",
                                                 "--system-prompt", system, "--json-schema", json.dumps(schema), "--output-format", "json", cwd=self.desk.private("judge"), env=self.mux.env,
                                                 stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            out, _ = await asyncio.wait_for(p.communicate(words.encode()), 60)
            d = json.loads(out)
            got = d.get("structured_output") or json.loads(d["result"])
            if d.get("is_error") or not isinstance(got, dict):
                raise ValueError
            return got
        except asyncio.TimeoutError:
            raise Refused("The small model did not answer in time.")
        except (ValueError, KeyError, TypeError):
            raise Refused("The small model gave no usable answer.")
        finally:
            if p.returncode is None:
                p.kill()

    async def answer(self, sid, ident, index, words=""):
        async with self.lock(sid):
            if self.kind(sid) == "codex":
                await self.service(sid).answer(sid, ident, index, words)
            else:
                pane, cwd = self.mine(sid), self.sessions[sid].get("cwd") or ""
                seen = screen.parse(await self.mux.capture(pane))
                q = self.notes.read(pane, dict(seen), cwd, time.time()) if seen else None
                if not q or ident != q["id"] and (q["cut"] or ident != q["id"].split(".")[0]):      # its note may have come after you saw it
                    raise Refused("The question has changed. Nothing was answered.")
                await self.mux.answer(pane, q["id"].split(".")[0], index, lambda fresh: self.notes.read(pane, dict(fresh), cwd, time.time())["id"] == q["id"])
                self.notes.spend(pane, q)
                self.sessions[sid]["ask"] = None
        self.wake.set()

    async def key(self, sid, key):
        if self.kind(sid) == "codex":
            if key != "escape":
                raise Refused("That key cannot be sent to Codex.")
            await self.service(sid).interrupt(sid)
        else:
            await self.mux.press(self.mine(sid), key)
        self.wake.set()

    async def start(self, tool, cwd, words="", model="", mode="", title="", resume="", extra=(), profile="", tools=None, how=None, file=""):
        """Starts a session, or opens a closed one again. Returns its id."""
        if mode and mode != "all" and mode not in MODES and mode not in KNOWN or model and not re.match(r"^\w[\w.:/@\[\]-]*\Z", str(model)):
            raise Refused("There are no such rules for a session, or no such model.")
        cwd = os.path.expanduser(cwd or "~")
        if tool == "codex":
            c = await self.ready(profile)
            ticket = self.desk.ticket(tools, how) if tools else None
            only = reads(how)
            sid = await c.start(cwd, model, "look" if only else mode, self.desk.codex(ticket) if ticket else None, only)
            if ticket:
                self.desk.bind(ticket, sid)
            if title:
                await c.ask("thread/name/set", {"threadId": sid, "name": title})
            if words.strip():
                await c.send(sid, words)
            return sid
        profile = self.named("claude", profile)
        program = self.which("claude")
        if not program:
            raise Refused("Claude Code is not installed on this machine.")
        sid = resume or str(uuid.uuid4())
        if resume and resume in self.sessions:
            raise Refused("This session is open already.")
        ticket, kept = self.desk.of(resume) if resume else (None, {})
        if ticket:                                      # it had tools before: the same ones, with the same limits
            tools, how = kept["tools"], kept["how"]
        elif tools:
            ticket = self.desk.ticket(tools, how)
            self.desk.bind(ticket, sid)
        only = reads(how)
        mode = "look" if only else mode                 # also when you open it again: its limits stay
        command = [program] + (["--resume", file or resume] if resume else ["--session-id", sid]) + (ONLY if only else [])
        if model:
            command += ["--model", model]
        if mode == "all":
            command += ["--dangerously-skip-permissions"]
        elif mode:
            command += ["--permission-mode", MODES.get(mode, mode)]
        if ticket:
            command += self.desk.claude(ticket, tools) + list((how or {}).get("allow") or [])
        if (how or {}).get("deny"):
            command += ["--disallowedTools"] + list(how["deny"]) + (self.claude.denied(profile, cwd) if only else [])
        window = "claude-" + sid[:8]
        command += self.desk.listen(window, only)
        for p in await self.mux.panes():
            if p["own"] and p["name"] == window:        # left over from a start that failed
                await self.close_window(p)
        await self.mux.start(window, cwd, profiles.command(self.home, "claude", profile, command + list(extra) + (["--name", title] if title and (file or not resume) else [])))
        self.started[sid] = {"window": window, "profile": profile, "cwd": cwd, "at": time.time(), "title": title or T.line(words, 60) or "New session"}
        if words.strip():
            self.first[sid] = words
        self.wake.set()
        return sid

    async def keeper(self, sid):
        """The Codex service to ask about a thread, open or closed. Threads stay with the profile they were started in."""
        for c in self.codexes.values():
            if sid in c.threads:
                return c
        for name in self.codexes:
            if name and glob.glob(os.path.join(profiles.folder(self.home, "codex", name), "sessions", "**", "*%s*" % glob.escape(sid)), recursive=True):
                return await self.ready(name)
        return await self.ready("")

    async def reopen(self, sid, model="", mode="", words="", profile="", tools=None, tool=""):
        async with self.opening:
            if tool == "claude" and self.kind(sid) != "claude":
                raise Refused("This conversation is not on this machine anymore.")
            if self.kind(sid) == "claude":
                running = self.sessions.get(sid, {}).get("pid")
                if running:
                    self.processes()
                    if self.is_claude(running):
                        raise Refused("This session is open already.")
                    self.sessions.pop(sid)              # it has just ended; the list did not know yet
                how = self.started.get(sid)
                if how and any(p["own"] and p["name"] == how["window"] and not p["dead"] for p in await self.mux.panes()):
                    if words.strip():                   # opened a moment ago: this comes after what is waiting already
                        self.first[sid] = "\n\n".join(x for x in (self.first.get(sid), words) if x)
                    return sid
            return await self.open_again(sid, model, mode, words, profile, tools)

    async def open_again(self, sid, model, mode, words, profile, tools=None):
        if tools and not self.desk.of(sid)[0]:          # one that had tools before keeps those
            self.desk.bind(self.desk.ticket(tools), sid)
        if self.kind(sid) == "codex":
            c = await self.keeper(sid)
            await c.open(sid, mode)
            if words.strip():
                await c.send(sid, words)
            return sid
        t = self.claude.transcript(sid)
        if not t:
            raise Refused("This conversation is not on this machine anymore.")
        t.follow()
        self.shared(self.named("claude", profile), sid)
        return await self.start("claude", t.reader.home(t.path), words=words, model=model, mode=mode, resume=sid, title=t.reader.title, profile=profile)

    def shared(self, profile, sid):
        if not self.claude.has(profile, sid):
            raise Refused("That account keeps conversations of its own, so it cannot open this one.")

    async def end(self, pid):
        """Ends a Claude process the polite way and waits until it is gone."""
        self.processes()
        if not self.is_claude(pid):
            raise Refused("The process is not there anymore.")
        os.kill(pid, signal.SIGTERM)
        for _ in range(100):
            try:
                os.kill(pid, 0)
            except OSError:
                return
            await asyncio.sleep(.1)
        raise Refused("It did not end. It is still open where it was.")

    async def takeover(self, sid, sure=False, profile=None):
        """Moves a session from a plain terminal into tmux, or to another account: ends the process, continues the conversation."""
        s = self.sessions.get(sid)
        if not s or s["tool"] != "claude":
            raise Refused("This session is not open." if not s else "Codex keeps a conversation with the account it was started with.")
        move = profile is not None and profile != s["profile"]
        if move:
            self.shared(self.named("claude", profile), sid)
        elif self.pane(sid):
            raise Refused("This session can be written to already.")
        if not s["pid"]:
            raise Refused("It is still starting. Try again in a moment.")
        if s["state"] in ("working", "command") and not sure:
            raise Refused("It is working. This stops what it is doing now.")
        if not self.mux.tmux:
            raise Refused("tmux is not installed on this machine.")
        async with self.lock(sid):
            args = self.procs.get(s["pid"], {}).get("args", "")
            mode = s.get("mode") or ""                      # the rules it has now
            cwd = s["cwd"]
            await self.end(s["pid"])
            self.sessions.pop(sid, None)
            return await self.start("claude", cwd, model=flag(args, "model"), mode=mode, resume=sid, title=s["title"], profile=profile if move else s["profile"])

    async def stop(self, sid):
        """Closes a session. The conversation stays and can be opened again."""
        s = self.sessions.get(sid)
        if not s:
            raise Refused("This session is closed already.")
        self.first.pop(sid, None)
        if s["tool"] == "codex":
            await self.service(sid).close(sid)
            for p in await self.mux.panes():
                if p["own"] and p["name"] == "codex-" + sid[-12:]:
                    await self.close_window(p)
        else:
            pane = self.pane(sid)
            if s["pid"]:
                await self.end(s["pid"])
            if pane and pane["own"]:
                await self.close_window(pane)
            self.started.pop(sid, None)
        self.wake.set()

    async def close_window(self, pane):
        try:
            await self.mux.kill(pane)
        except Refused:
            pass                                        # it ended together with Claude

    async def rename(self, sid, title):
        title = T.line(title, 80)
        if self.kind(sid) == "codex":
            await (await self.keeper(sid)).ask("thread/name/set", {"threadId": sid, "name": title})
        else:
            await self.send(sid, "/rename " + title)

    async def terminal(self, sid):
        """The tmux command that shows this session's terminal, as a list for the hub to run."""
        s = self.sessions.get(sid)
        if not s:
            raise Refused("This session is closed.")
        if s["tool"] == "codex":
            window = "codex-" + sid[-12:]
            old = next((x for x in await self.mux.panes() if x["own"] and x["name"] == window), None)
            if old and old["dead"]:
                await self.close_window(old)
            if not old or old["dead"]:
                if not self.service(sid).threads[sid].order:
                    raise Refused("Codex can show a session in a terminal once it has a first message. Write one in the conversation.")
                program = self.which("codex")
                if not program:
                    raise Refused("Codex is not installed on this machine.")
                await self.mux.start(window, s["cwd"], profiles.command(self.home, "codex", s["profile"], [program, "resume", sid]))
            return [self.mux.tmux, "-L", self.mux.server, "attach", "-t", "=" + window]
        pane = self.pane(sid)
        if not pane:
            raise Refused("This session runs in a plain terminal, which cannot be shown here. Take it over first.")
        return [self.mux.tmux] + (["-L", self.mux.server] if pane["own"] else []) + ["attach", "-t", self.target(pane)]

    async def closed(self):
        live = set(self.sessions)
        found = await asyncio.get_running_loop().run_in_executor(None, self.claude.closed, live)
        for c in self.codexes.values():
            try:
                found += await c.closed()
            except Refused:
                pass
        return sorted(found, key=lambda x: -x["last"])

    def folders(self, start):
        """Folders that begin with what was typed, for the start dialog."""
        path = os.path.expanduser(start or "~/")
        found = []
        for p in sorted(glob.glob(glob.escape(path) + "*")):
            if os.path.isdir(p) and not os.path.basename(p).startswith("."):
                found.append({"path": T.short(p), "git": os.path.exists(os.path.join(p, ".git"))})
            if len(found) == 40:
                break
        return found

    # ---- accounts ----

    async def sign_in(self, tool, profile=""):
        """Starts the tool's own sign-in. Returns the address to open, and for Codex the code to type there."""
        if tool == "codex":
            return await (await self.ready(profile)).sign_in()
        profile = self.named("claude", profile)
        program = self.which("claude")
        if not program:
            raise Refused("Claude Code is not installed on this machine.")
        await self.cancel_sign_in(tool)
        # It would open a browser on this machine, which may be a server. The page belongs on the computer you sit at.
        shim = tempfile.mkdtemp(prefix="pandemonium-")
        for name in ("open", "xdg-open", "www-browser", "sensible-browser"):
            path = os.path.join(shim, name)
            with open(path, "w") as f:
                f.write("#!/bin/sh\nexit 0\n")
            os.chmod(path, 0o755)
        await self.mux.start(SIGN_IN, "~", ["env"] + ["%s=%s" % x for x in profiles.variables(self.home, "claude", profile).items()] + ["BROWSER=" + os.path.join(shim, "open"), "PATH=%s:%s" % (shim, self.mux.env["PATH"]), program, "auth", "login"])
        for _ in range(150):
            pane = await self.signing_in()
            if not pane:
                break
            text = await self.mux.run("capture-pane", "-p", "-J", "-t", pane["id"])
            m = re.search(r"https://\S*oauth\S*", text)
            if m and re.search(r"paste|code", text[m.end():], re.I):
                return {"url": m.group(0), "code": "", "paste": True}
            if pane["dead"]:
                raise Refused(T.line(text, 300) or "The sign-in did not start.")
            await asyncio.sleep(.1)
        raise Refused("The sign-in did not start.")

    async def signing_in(self):
        return next((p for p in await self.mux.panes() if p["own"] and p["name"] == SIGN_IN), None)

    async def sign_in_code(self, code, profile=""):
        profile = self.named("claude", profile)
        pane = await self.signing_in()
        if not pane or pane["dead"]:
            raise Refused("The sign-in is not open anymore. Start it again.")
        code = "".join(code.split())
        if not re.match(r"^[\w#.~/+=-]{6,2000}$", code):
            raise Refused("That does not look like the code from the sign-in page.")
        before = self.claude.account(profile)
        await self.mux.paste(pane, code)
        await asyncio.sleep(.2)
        await self.mux.keys(pane, "Enter")
        for _ in range(250):
            await asyncio.sleep(.1)
            pane = await self.signing_in()
            if not pane:                                        # it ended without an error
                self.wake.set()
                return {"account": self.claude.account(profile), "before": before}
            if pane["dead"]:
                rows = [x.strip() for x in screen.plain(await self.mux.capture(pane)).splitlines() if x.strip()]
                said = T.line(" ".join(x for x in rows[-4:] if not re.search(r"^Pane is dead|https://|^Paste code", x)), 300)
                await self.cancel_sign_in("claude")
                raise Refused(said or "The sign-in failed.")
        raise Refused("No answer to the code yet.")

    async def cancel_sign_in(self, tool):
        if tool == "claude":
            pane = await self.signing_in()
            if pane:
                await self.mux.kill(pane)

    async def sign_out(self, tool, profile=""):
        if tool == "codex":
            await (await self.ready(profile)).sign_out()
            return
        more = profiles.variables(self.home, "claude", self.named("claude", profile))
        p = await asyncio.create_subprocess_exec(self.which("claude") or "claude", "auth", "logout", env=dict(self.mux.env, **more), stdin=asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(p.communicate(), 30)
        if p.returncode:
            raise Refused(T.line(out.decode("utf-8", "replace"), 300) or "Signing out failed.")
        self.wake.set()
