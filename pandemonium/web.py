"""The web server: sign-in, pages, one WebSocket for everything, and one for each terminal."""

import asyncio
import base64
import json
import logging
import os
import re
import time
import weakref
from pathlib import Path

from aiohttp import WSMsgType, web

from . import __version__, modules, terminal
from .auth import HOURS, LEVELS, Slow
from .agent.text import sound
from .hub import Trouble
from .outside import No, public
from .parts import said

log = logging.getLogger("pandemonium")


class Few(logging.Filter):
    """Strangers must not fill the disk with their mistakes: so many lines a minute, then only how many were left out."""

    def __init__(self, most=30, clock=time.monotonic):
        super().__init__()
        self.most, self.clock, self.since, self.count = most, clock, clock(), 0

    def filter(self, record):
        if self.clock() - self.since >= 60:
            if self.count > self.most:
                record.msg, record.args = "(%d lines like this were left out) %s" % (self.count - self.most, record.getMessage()), ()
            self.since, self.count = self.clock(), 0
        self.count += 1
        return self.count <= self.most


strangers = logging.getLogger("pandemonium.outside")
strangers.addFilter(Few())

WEB = Path(__file__).resolve().parent.parent / "web"
COOKIE = "__Host-pandemonium"
DOOR = web.AppKey("door", str)              # "" at home, "outside" for visitors from the internet
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin", "Strict-Transport-Security": "max-age=31536000", "Cache-Control": "no-cache",
}
# What a browser may ask of a machine, and how long that may take.
MACHINE = {"older": 45, "fork": 120, "send": 45, "answer": 30, "key": 20, "start": 90, "reopen": 90, "takeover": 90, "stop": 45, "rename": 30, "folders": 20,
           "sign_in": 45, "sign_in_code": 60, "sign_in_state": 20, "sign_in_cancel": 20, "sign_out": 60, "add_profile": 90}


# What a key may do. Not even one for everything can change who has access, or an account.
LOOK = {"ping", "state", "closed", "older", "search", "brief", "history", "log", "read", "watch", "leave", "mission_get", "mission_patch", "place", "officer", "replay", "last_words", "night", "services", "services_now", "effort", "evening", "ends", "ends_now", "lessons",
        "patrol", "path_get"}
WORK = LOOK | {"start", "send", "key", "reopen", "stop", "rename", "folders", "fork", "pass_on", "pass_stop", "patrol_nudge", "path_send", "path_show", "path_away"}
YOURS = {"pass_list", "pass_invite", "pass_remove", "pass_open", "devices", "sign_off", "add_key", "sign_in", "sign_in_code", "sign_in_state", "sign_in_cancel", "sign_out", "add_profile", "remember", "officer_set", "night_set", "night_probe", "night_now", "night_thanks", "here", "push", "push_on", "push_off", "push_try",
         "shell", "shell_set", "standing_new", "standing_end", "why_hide", "evening_make", "evening_thanks", "door_shut", "revive_open", "revive_drop", "handover_write", "handover_get", "lessons_set", "lesson_drop",
         "patrol_hush", "patrol_set", "path_set", "path_change"}
# What is written down, because it changes something.
NOTED = {"pass_invite", "pass_remove", "pass_open", "answer", "send", "key", "start", "reopen", "takeover", "stop", "rename", "fork", "sign_in_code", "sign_out", "add_profile", "sign_off", "add_key", "officer_set", "pass_on", "night_set", "night_now", "push_on", "push_off",
         "mission_new", "mission_approve", "mission_pick", "mission_tell", "mission_skip", "mission_deliver", "mission_change", "mission_retry", "mission_stop", "mission_discard",
         "shell_set", "standing_new", "standing_end", "door_shut", "handover_write", "lessons_set", "lesson_drop",
         "patrol_nudge", "patrol_hush", "patrol_set", "path_send", "path_change", "path_show", "path_away", "path_set"}


# What needs you at home: a thief who has an open page outside must not get a way in that lasts.
HOME = {"add_key", "pass_invite", "door_shut"}
# What takes something away.
TAKES = {"pass_remove", "sign_off"}
OWN = frozenset(YOURS | WORK | NOTED | HOME | TAKES | set(MACHINE))      # as it is before any module: none of them can answer one of these


def takes(d):
    """Whether a request takes something away: that counts at once, also when the disk is full. Opening the door does not."""
    return str(d.get("do")) in TAKES or d.get("do") == "door_shut" and bool(d.get("shut")) or d.get("do") == "pass_open" and not d.get("on")



# A key that opens one address and nothing else. Nothing else opens that of the house either.
ONLY = {"brief": "/api/brief", "house": "/api/house"}
SHELL = re.compile(r"[\s\x00-\x1f\x7f-\x9f\u200b-\u200f\u2060\ufeff]*[!\uff01]")
MODES = ("", "ask", "edits", "plan", "auto", "look")


def allowed(device, d):
    """Whether this computer or key may ask for this."""
    what = d.get("do")
    if device["kind"] != "key":
        return True
    may = device.get("may", "look")
    if may in ONLY:
        return may == what == "brief"
    if what in YOURS or may == "all":
        return what not in YOURS
    # Whoever may not say yes to commands may not get around the question either: by a session that never asks, by pressing Return in
    # one that does, or by "!", with which Claude Code runs the rest of a message as a command.
    return (what in (WORK if may == "work" else LOOK) and (d.get("mode") or "") in MODES and not d.get("direct") and (what != "key" or d.get("key") == "escape")
            and not SHELL.match(str(d.get("text") or "")))


class Memory:
    """What the console itself remembers: where you were, unsent text, what you have seen."""

    def __init__(self, path):
        self.path = path
        try:
            self.data = json.loads(path.read_text())
        except (OSError, ValueError):
            self.data = {}

    def put(self, key, value, most=300):
        if value in (None, ""):
            self.data.pop(key, None)
        else:
            self.data[key] = value
        about = [k for k in self.data if ":" in k]          # about one session, such as draft:… and seen:…
        for k in about[:max(0, len(about) - most)]:
            del self.data[k]
        new = self.path.with_suffix(".new")
        with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            json.dump(self.data, f)
        os.replace(new, self.path)


class Console:
    def __init__(self, hub, gate, memory, names, authority=None, app=None):
        self.hub, self.gate, self.memory, self.names, self.authority, self.app_zip = hub, gate, memory, {n.lower() for n in names}, authority, app
        self.open = {}                          # device id -> its open sockets
        self.missions = self.officer = self.team = self.relay = self.night = self.push = self.outside = None
        self.standing = self.services = self.effort = self.why = self.evening = self.house = self.ends = self.revive = self.handover = self.lessons = self.patrol = self.pathfinder = None
        self.modules, self.asks = {}, {}        # the optional parts by name, and which of them answers a request
        self.warnings = set()
        self.byes = weakref.WeakKeyDictionary() # sockets that are being closed from here
        self.wires = weakref.WeakKeyDictionary()

    # ---- who is there ----

    def add(self, name, module):
        """Takes in an optional part. What it may be asked is for you alone, at home, and written down, unless it says otherwise."""
        for what, how in module.asks.items():
            if what in OWN or what in self.asks:
                raise ValueError("The module %s cannot answer %s: that is taken." % (name, what))
            if set(how) - modules.RIGHTS or bool(how.get("says")) == bool(how.get("reads")):
                raise ValueError("The module %s has to say in words what %s does, or that it only reads." % (name, what))
        for what, how in module.asks.items():
            YOURS.add(what)
            for right, group in ((not how.get("reads"), NOTED), (not how.get("outside"), HOME), (how.get("takes"), TAKES)):
                (group.add if right else group.discard)(what)
            self.asks[what] = module
        self.modules[name] = module

    @staticmethod
    def address(request):
        """Where a visitor comes from. Outside, the web server in front says so; what a visitor claims is not passed on."""
        return request.headers.get("X-Forwarded-For", "").split(",")[-1].strip() if request.app[DOOR] else request.remote or ""

    def guard(self, request):
        """Only for the names we go by, and only from our own page: another site must not reach us through your browser."""
        if request.app[DOOR]:
            if request.host.lower() != self.outside.host:
                raise web.HTTPForbidden(text="Not here.")
            if self.outside.closed:
                raise web.HTTPServiceUnavailable(text="Closed.")
        elif public(request.remote):
            raise web.HTTPForbidden(text="Not from the internet.")
        host = request.host.rsplit(":", 1)[0].strip("[]").lower() if request.host.count(":") == 1 else request.host.strip("[]").lower()
        if host not in self.names and not request.app[DOOR]:
            raise web.HTTPForbidden(text="This console does not answer to the name %s. Add it under names: in config.yaml." % host[:100])
        origin = request.headers.get("Origin")
        if origin is not None and origin != "https://" + request.host:
            raise web.HTTPForbidden(text="Not from this page.")
        if origin is None and request.method == "GET" and request.headers.get("Upgrade") and not request.headers.get("Authorization"):
            raise web.HTTPForbidden(text="Not from this page.")

    def device(self, request):
        given = request.headers.get("Authorization", "")
        token = given[7:] if given.startswith("Bearer ") else request.cookies.get(COOKIE, "")
        d = self.gate.who(token, self.address(request), request.app[DOOR]) if token.isascii() else None
        if d and request.app[DOOR] and not self.outside.has(d.get("pass")):
            d = None
        if not d or given and (d["kind"] != "key" or request.app[DOOR]):
            raise web.HTTPUnauthorized(text="Sign in first.")
        only = ONLY.get(d.get("may")) if d["kind"] == "key" else None
        if only and request.path != only:                   # it lies in a Shortcut or on a shelf, so it opens nothing else
            raise web.HTTPForbidden(text="This key may only ask what needs you, at %s." % only)
        if request.path == ONLY["house"] and only != ONLY["house"]:
            raise web.HTTPForbidden(text="This address is for a key of the house. Make one in Settings.")
        return d

    @web.middleware
    async def middle(self, request, handler):
        try:
            self.guard(request)
            response = await handler(request)
        except web.HTTPException as e:
            e.headers.update(HEADERS)
            raise
        except Exception as e:
            if not request.app[DOOR]:
                raise
            strangers.warning("From outside, a request failed: %s", type(e).__name__)
            raise web.HTTPInternalServerError(text="That did not work.", headers=HEADERS)
        if not response.prepared:
            response.headers.update(HEADERS)
        return response

    async def login(self, request):
        try:
            d = await request.json()
            user, password, device = str(d["user"]), str(d["password"]), str(d.get("device") or "")
        except (ValueError, KeyError, TypeError):
            raise web.HTTPBadRequest(text="Name and password are needed.")
        if request.headers.get("Origin") is None:
            raise web.HTTPForbidden(text="Not from this page.")
        try:
            token = await self.gate.enter(user.strip(), password, device, request.remote or "")
        except Slow as e:
            log.warning("Sign-in from %s has to wait after too many wrong tries", request.remote)
            return web.json_response({"error": str(e), "wait": round(e.seconds)}, status=429)
        if not token:
            log.warning("Sign-in from %s refused: wrong name or password", request.remote)
            return web.json_response({"error": "That name and password do not match."}, status=401)
        log.info("Signed in from %s", request.remote)
        r = web.json_response({"ok": True})
        r.set_cookie(COOKIE, token, max_age=self.gate.life, path="/", secure=True, httponly=True, samesite="Strict")
        return r

    # ---- from outside, with a passkey ----

    async def passkey(self, request, work):
        """`work` gets what the page sent. Whoever is refused does not hear why."""
        if request.headers.get("Origin") is None:
            raise web.HTTPForbidden(text="Not from this page.")
        if not 0 < (request.content_length or 0) <= 20000:
            raise web.HTTPRequestEntityTooLarge(max_size=20000, actual_size=0)
        address, body, d = self.address(request), await request.read(), {}
        self.guard(request)                                         # the door may have been shut while this came in, slowly
        try:
            d = self.outside.careful(lambda: json.loads(body), address, wait=False)
            return work(d if isinstance(d, dict) else {}, address)
        except Slow as e:
            return web.json_response({"error": str(e), "wait": round(e.seconds)}, status=429)
        except No as e:
            strangers.warning("From outside, %s was refused: %s", address, str(e)[:120])
            invited = isinstance(d, dict) and "invitation" in d
            return web.json_response({"error": "That did not work. The link is too old or was used already: make a new one at home." if invited else "This passkey does not open Pandemonium."}, status=401)

    async def pass_options(self, request):
        def work(d, address):
            token = d.get("invitation")
            return web.json_response(self.outside.careful(lambda: self.outside.options(token, self.gate.user), address) if token is not None else self.outside.options())
        return await self.passkey(request, work)

    async def pass_add(self, request):
        def work(d, address):
            x = self.outside.add(d, address)
            self.tell("%s has a passkey for Pandemonium now" % x["name"], do="pass_add", who=x["name"], note="from " + address)
            return self.come_in(request, x, d, address)
        return await self.passkey(request, work)

    async def pass_enter(self, request):
        return await self.passkey(request, lambda d, address: self.come_in(request, self.outside.enter(d, address), d, address))

    def come_in(self, request, passkey, d, address):
        token, new = self.gate.prove(passkey, str(d.get("name") or ""), address, request.cookies.get(COOKIE, ""))
        log.info("Signed in from outside, %s, with the passkey %s", address, passkey["name"])
        if not new:                                                 # what is still open began with the sign-in before
            self.cut(self.gate.devices[self.gate.digest(token)]["id"], 1012, b"signed in again")
        if new:
            self.tell("New sign-in from outside: %s" % new["name"], do="came_in", who=new["name"], note="from %s, with the passkey %s" % (address, passkey["name"]))
        r = web.json_response({"ok": True})
        r.set_cookie(COOKIE, token, max_age=self.gate.life, path="/", secure=True, httponly=True, samesite="Strict")
        return r

    def lock(self, shut, who="you"):
        """Shuts the door to the outside, or lifts that. Whatever happens to the file, whoever is inside goes out."""
        try:
            self.outside.lock(shut, who)
        finally:
            if self.outside.closed:
                self.all_out()
            self.hub.changed()

    def all_out(self):
        """Everyone from outside is cut off, and needs a passkey again."""
        for x in [x["id"] for x in self.gate.devices.values() if x.get("door")]:
            self.cut(x, 4401, b"closed")
        self.gate.expire()

    def tell(self, words, by="you", **about):
        """Written down, and sent to every device that gets notifications."""
        self.hub.log.put(by=by, **about)
        if self.push:
            job = asyncio.ensure_future(self.push.warn(words))
            self.warnings.add(job)
            job.add_done_callback(self.warnings.discard)

    async def me(self, request):
        d = self.device(request)
        return web.json_response({"user": self.gate.user, "device": d["id"], "version": __version__})

    async def logout(self, request):
        await self.sign_off(self.device(request)["id"])
        r = web.json_response({"ok": True})
        r.del_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="Strict")
        return r

    async def sign_off(self, ident):
        try:
            return self.gate.remove(ident)
        finally:                                    # also when that cannot be written down
            self.cut(ident, 4401, b"signed out")

    def cut(self, ident, code, message):
        """Closes what a device has open."""
        for ws in list(self.open.get(ident, ())):
            if ws not in self.byes:
                self.byes[ws] = asyncio.ensure_future(self.end(ws, code, message))

    async def end(self, ws, code, message):
        """At once, also when the other side has stopped reading."""
        try:
            await asyncio.wait_for(ws.close(code=code, message=message, drain=False), 2)
        except (asyncio.TimeoutError, RuntimeError):
            pass
        finally:
            wire = self.wires.get(ws)
            wire and wire.abort()

    def welcome(self, ws, device, request):
        """Keeps track of an open connection, and closes it when the sign-in ends. Returns the timer."""
        self.open.setdefault(device["id"], set()).add(ws)
        self.wires[ws] = request.transport

        def check():
            left = self.gate.left(device)
            if left > 0:
                timer[0] = loop.call_later(min(left + 1, 3600), check)
            elif ws not in self.byes:
                self.byes[ws] = asyncio.ensure_future(self.end(ws, 4401, b"signed out"))
        loop, timer = asyncio.get_running_loop(), [None]
        check()
        return timer

    async def farewell(self, ws):
        """Waits until the reason for closing is on its way; the connection ends when the handler returns."""
        if ws in self.byes:
            await asyncio.wait([self.byes[ws]], timeout=3)

    # ---- requests ----

    async def do(self, d, device):
        """One request, from the WebSocket or from a script. Returns the answer or raises Trouble."""
        what = str(d.get("do"))
        if device.get("door") and self.outside.closed:          # on its way out
            raise Trouble("The door is closed.")
        if not allowed(device, d):
            raise Trouble("This key may not do that.")
        if any(d.get(k) is not None and (not isinstance(d[k], str) or len(d[k]) > 300) for k in ("machine", "session", "ask", "day", "mission", "path")):
            raise Trouble("There is no such thing.")
        if what not in NOTED:
            return await self.carry_out(d, device)
        if what == "pass_on" and isinstance(d.get("a"), dict) and isinstance(d.get("b"), dict):
            s = dict(self.hub.session(d["b"].get("machine"), d["b"].get("session")) or {}, giver=(self.hub.session(d["a"].get("machine"), d["a"].get("session")) or {}).get("title"))
        else:
            s = self.route(d) or self.hub.session(d.get("machine"), d.get("session")) or (self.missions.all.get(d.get("mission")) if self.missions and what.startswith("mission_") else None) or {}
        about = {"by": "key" if device["kind"] == "key" else "you", "who": device["name"], "do": what, "machine": d.get("machine") or s.get("machine"), "session": d.get("session") or s.get("id") if what == "pass_on" else d.get("session") or s.get("session") if what.startswith("path_") else d.get("session"),
                 "title": str(s.get("title") or d.get("title") or d.get("name") or "")[:200] or None, "note": self.asks[what].note(d) if what in self.asks else self.detail(d, s)}
        try:
            got = await self.carry_out(d, device)
        except Trouble as e:
            self.hub.log.put(**about, error=str(e)[:300])
            raise
        self.hub.log.put(**dict(about, session=about["session"] or (got or {}).get("session")))
        return got

    def route(self, d):
        """The route that a request is about, for the log."""
        return self.pathfinder.all.get(d["path"]) if self.pathfinder and d["do"].startswith("path_") and isinstance(d.get("path"), str) else None

    @staticmethod
    def detail(d, s):
        """What the log says about a request. Never what you wrote: that is in the conversation."""
        if d["do"].startswith("mission_"):
            return " ".join(str(x) for x in (d.get("goal", "")[:200], d.get("task"), d.get("run")) if x)
        if d["do"] == "answer" and s.get("ask"):
            q, i = s["ask"], d.get("option", -1)
            said = q["options"][i]["label"] if isinstance(i, int) and 0 <= i < len(q["options"]) else "your own words"
            return "%s: %s" % (" ".join(x for x in (q["question"], q["body"][:200]) if x), said)
        if d["do"] in ("start", "reopen", "fork"):
            return ", ".join([str(d[k]) for k in ("tool", "cwd", "mode", "profile") if d.get(k)] + (["may direct agents"] if d.get("direct") else []))
        if d["do"] == "pass_on":
            return "from %s, %s" % (s.get("giver"), "once" if d.get("rounds", 1) == 1 else "%s messages back and forth" % d.get("rounds"))
        if d["do"] == "night_set":
            return ("on, " if d.get("on") else "off, ") + "%d rules" % len(d.get("rules") or [])
        if d["do"] == "pass_open":
            return "open" if d.get("on") is True else "closed"
        if d["do"] == "handover_write":
            return "for " + {"claude": "Claude", "codex": "Codex"}.get(str(d.get("to")), "another tool")
        if d["do"] == "lessons_set":
            return "on" if d.get("on") is True else "off"
        if d["do"] == "door_shut":
            return "shut" if d.get("shut") is True else "no longer shut"
        if d["do"] == "shell_set":
            return "on" if d.get("on") is True else "off"
        if d["do"] == "standing_new":
            return " ".join(str((s.get("ask") or {}).get("command") or "").split())[:300]
        if d["do"] == "officer_set":
            return "on" if d.get("on") else "off"
        if d["do"] == "patrol_hush":
            return "%s%s" % ("shown again: " if d.get("on") is False else "", str(d.get("kind"))[:20])
        if d["do"] == "patrol_set":
            return "on" if d.get("nudge") is True else "off"
        if d["do"] == "path_set":
            return "on" if d.get("send") is True else "off"
        return str(d.get("tool") or "") + (" " + str(d["profile"]) if d.get("profile") else "") if d["do"].startswith(("sign", "add")) else ""

    async def carry_out(self, d, device):
        what = str(d.get("do"))
        if what in HOME and device.get("door"):
            raise Trouble("Only at home, or over your VPN.")
        if what in MACHINE:
            more = {k: v for k, v in d.items() if k not in ("id", "do", "machine", "seconds", "tools", "how", "with")}      # tools and limits are given out here, not asked for
            if what == "start" and d.get("direct"):
                return await self.team.start(dict(more, machine=d.get("machine")))
            if what in ("start", "reopen") and self.lessons and self.lessons.tools() and not (what == "reopen" and self.team and self.team.works(d.get("machine"), d.get("session"))):
                more["tools"] = self.lessons.tools()
            got = await self.hub.link(d.get("machine")).ask(what, MACHINE[what], **more)
            if what == "reopen" and self.team:
                self.team.came_back(d.get("machine"), d.get("session"), d.get("mode"))
            return got
        if what == "ping":
            return {}
        if what == "state":
            return self.hub.state()
        if what == "closed":
            return {"sessions": await self.hub.closed()}
        if what == "search":
            return await self.hub.search(d.get("text") or "", d.get("machine"), float(d.get("before") or 0))
        if what == "brief":
            return self.hub.brief()
        if what in ("history", "log"):
            most = min(int(d.get("most") or 4000), 20000)
            return {"notes": getattr(self.hub, what).read(float(d.get("since") or 0), float(d.get("until") or "inf"), most)}
        if what == "add_key":
            name = str(d.get("name") or "").strip()
            if not name or d.get("may") not in LEVELS:
                raise Trouble("Say what the key is for, and what it may do.")
            return {"key": self.gate.add(name, kind="key", may=d["may"])}
        if what == "mission_new":                                   # what a pathfinder said comes from here, not from the page
            d = dict(d, route=self.pathfinder.for_mission(d) if d.get("path") else "")
            got = await self.missions.do("new", d)
            if d.get("path"):
                self.pathfinder.went(d)
            return got
        if what.startswith("mission_"):
            return await self.missions.do(what[8:], d)
        if what == "patrol":
            return self.patrol.get()
        if what == "patrol_nudge":
            return await self.patrol.nudge(d)
        if what == "patrol_hush":
            return self.patrol.hush(d)
        if what == "patrol_set":
            return self.patrol.change(d)
        if what == "path_send":
            return self.pathfinder.send(d)
        if what == "path_get":
            return self.pathfinder.get(d)
        if what == "path_change":
            return self.pathfinder.change(d)
        if what == "path_show":
            return await self.pathfinder.show(d, device.get("kind") != "key")
        if what == "path_away":
            return await self.pathfinder.away(d)
        if what == "path_set":
            return self.pathfinder.set(d)
        if what == "replay":
            return self.hub.replay(d.get("since") or time.time() - 3600, d.get("until"))
        if what == "last_words":
            return {"text": await said(self.hub.link(d.get("machine")), str(d.get("session")))}
        if what == "pass_on":
            return await self.relay.pass_on(d)
        if what == "pass_stop":
            return self.relay.stop(d.get("talk"))
        if what == "night":
            return self.night.get()
        if what == "night_set":
            return self.night.change(d)
        if what == "night_probe":
            return await self.night.probe(d)
        if what == "night_now":
            return await self.night.now(d.get("rule"))
        if what == "night_thanks":
            return self.night.thanks()
        if what == "here":
            self.push.here = time.time()
            return {}
        if what == "push":
            return dict(self.push.public(), **self.push.mine(device["id"]))
        if what == "push_on":
            return self.push.turn_on(d, device["id"])
        if what == "push_off":
            return self.push.turn_off(device["id"])
        if what == "push_try":
            return await self.push.trial(device["id"])
        if what == "officer":
            return self.officer.set
        if what == "officer_set":
            return self.officer.change(d)
        if what == "standing_new":
            return self.standing.begin(d)
        if what == "standing_end":
            if not self.standing.end("%s/%s" % (d.get("machine"), d.get("session")))["gone"]:
                raise Trouble("It has ended already.")
            return {}
        if what == "shell":
            return await self.hub.link(d.get("machine")).ask("shell", 20)
        if what == "shell_set":
            return await self.hub.link(d.get("machine")).ask("shell", 20, on=d.get("on") is True)
        if what == "why_hide":
            return self.why.hide(str(d.get("advice")))
        if what == "services":
            return self.services.all()
        if what == "services_now":
            return await self.services.now()
        if what == "ends":
            return self.ends.all()
        if what == "ends_now":
            return await self.ends.now()
        if what == "handover_write":
            return self.handover.write(d)
        if what == "handover_get":
            return self.handover.get(d)
        if what == "lessons":
            return self.lessons.get()
        if what == "lessons_set":
            return self.lessons.turn(d.get("on"))
        if what == "lesson_drop":
            return self.lessons.drop(d.get("lesson"))
        if what == "revive_open":
            return self.revive.open(d, device["name"])
        if what == "revive_drop":
            return self.revive.drop(d)
        if what == "effort":
            return self.effort.get(d.get("days", 7))
        if what == "evening":
            return self.evening.get(d.get("day"))
        if what == "evening_make":
            await self.evening.make()
            return self.evening.get()
        if what == "evening_thanks":
            return self.evening.thanks()
        if what == "place":
            return await self.hub.link(d.get("machine")).ask("code_look", 30, **{"with": [d.get("folder")]})
        if what == "devices":
            return {"devices": self.gate.list(), "this": device["id"]}
        if what == "sign_off":
            return {"gone": await self.sign_off(str(d.get("device")))}
        if what.startswith("pass_") and not self.outside:
            raise Trouble("There is no door to the outside. Set outside: in config.yaml first.")
        if what == "pass_list":
            return dict(self.outside.get(), hours=HOURS)
        if what == "pass_invite":
            self.outside.save()
            return self.outside.invite()
        if what == "pass_remove":
            theirs, lost = [x["id"] for x in self.gate.devices.values() if x.get("pass") == d.get("passkey")], None
            for work in [lambda: self.outside.remove(d.get("passkey"))] + [lambda x=x: self.gate.remove(x) for x in theirs]:
                try:
                    work()
                except OSError as e:
                    lost = e
            for x in theirs:
                self.cut(x, 4401, b"signed out")
            if lost:
                raise lost
            return {}
        if what == "pass_open":
            if d.get("on") is True and device.get("door"):
                raise Trouble("Only at home, or over your VPN.")
            try:
                self.outside.turn(d.get("on") is True)
            finally:
                if self.outside.closed:
                    self.all_out()
                self.hub.changed()
            return {}
        if what == "door_shut":
            if not self.outside:
                raise Trouble("There is no door to the outside.")
            if not isinstance(d.get("shut"), bool):
                raise Trouble("Say whether it should be shut.")
            self.lock(d["shut"])
            return {}
        if what == "remember":
            key, value = str(d.get("key"))[:200], d.get("value")
            if len(json.dumps(value)) > 200000:
                raise Trouble("That is too much to remember.")
            self.memory.put(key, value)
            return {}
        if what in self.asks:
            return await self.asks[what].do(what, d)
        raise Trouble("There is no such request.")

    async def script(self, request):
        device = self.device(request)
        try:
            d = await request.json()
            if d.get("do") == "read":           # a conversation, once, without following it
                x = self.hub.link(d.get("machine"))

                def nobody(*_, **__):
                    pass
                try:
                    return web.json_response({"ok": await x.watch(str(d.get("session")), nobody)})
                finally:
                    await x.leave(str(d.get("session")), nobody)
            return web.json_response({"ok": await self.do(d, device)})
        except Trouble as e:
            return web.json_response({"error": str(e)}, status=409)
        except (ValueError, AttributeError):
            raise web.HTTPBadRequest(text="Send a JSON object with a do.")

    async def brief(self, request):
        """What needs you, as plain text to be read aloud."""
        self.device(request)
        return web.Response(text=self.hub.brief()["text"])

    async def house_get(self, request):
        """For a home assistant: what needs you, the question that waits longest, and the door."""
        return web.json_response(self.house.get(self.device(request)["id"]))

    async def house_do(self, request):
        """A spoken answer, or the door. A refusal is a sentence as well, so that it can be read aloud."""
        device = self.device(request)
        if not 0 < (request.content_length or 0) <= 4000:
            raise web.HTTPRequestEntityTooLarge(max_size=4000, actual_size=0)
        try:
            d = await request.json()
        except ValueError:
            d = None
        if not isinstance(d, dict):
            raise web.HTTPBadRequest(text="Send a JSON object with a do.")
        try:
            return web.json_response(await self.house.do(d, device))
        except Trouble as e:
            return web.json_response({"ok": False, "text": str(e)})

    async def paste(self, request):
        """A picture for a message, kept on the machine of the session."""
        device = self.device(request)
        if not allowed(device, {"do": "send"}):
            raise web.HTTPForbidden(text="This key may not do that.")
        data = await request.read()
        self.guard(request)                         # the door may have been shut while this came in
        try:
            return web.json_response({"ok": await self.hub.link(request.query.get("machine")).ask("paste", 60, data=base64.b64encode(data).decode())})
        except Trouble as e:
            return web.json_response({"error": str(e)}, status=409)

    async def socket(self, request):
        device = self.device(request)
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=4 << 20, compress=True)
        await ws.prepare(request)
        timer = self.welcome(ws, device, request)
        queue, watching, latest = asyncio.Queue(), {}, {}

        def state(s):
            if "state" not in latest:
                queue.put_nowait("state")
            latest["state"] = s                 # a slow connection gets the newest state, not all of them

        def news(machine, sid, entries, again=None):
            if queue.qsize() > 2000:            # it does not keep up; it will connect again and start fresh
                asyncio.ensure_future(ws.close(code=1013))
                return
            queue.put_nowait({"news": sid, "machine": machine, "entries": entries, **({"again": True, "more": again.get("more")} if again else {})})

        async def out():
            while True:
                m = await queue.get()
                if m == "state":
                    m = {"state": latest.pop("state"), "now": time.time()}
                await ws.send_str(sound(json.dumps(m, ensure_ascii=False, separators=(",", ":"))))

        async def handle(d):
            try:
                what, key = d.get("do"), (str(d.get("machine")), str(d.get("session")))
                if what == "watch":
                    watching[key] = self.hub.link(key[0])
                    try:
                        answer = await watching[key].watch(key[1], news)
                    except Trouble:
                        if watching[key].up:
                            watching.pop(key, None)
                        raise
                elif what == "leave":
                    x = watching.pop(key, None)
                    answer = x and await x.leave(key[1], news)
                else:
                    answer = await self.do(d, device)
                queue.put_nowait({"re": d.get("id"), "ok": answer or {}})
            except Trouble as e:
                queue.put_nowait({"re": d.get("id"), "error": str(e)})
            except OSError as e:
                queue.put_nowait({"re": d.get("id"), "error": "It counts for now, but it could not be written down (%s)." % (e.strerror or "the file cannot be used") if takes(d) else
                                  "That could not be written down (%s)." % (e.strerror or "the file cannot be used")})
            except (KeyError, TypeError, ValueError):
                queue.put_nowait({"re": d.get("id"), "error": "The request was not complete."})
        self.hub.listeners.add(state)
        jobs = {asyncio.ensure_future(out())}
        queue.put_nowait({"hello": {"user": self.gate.user, "device": device["id"], "version": __version__, "memory": self.memory.data, "app": bool(self.app_zip and self.app_zip.exists()) and not request.app[DOOR],
                                    "door": request.app[DOOR], "outside": bool(self.outside),
                                    "modules": [{"title": m.title, "script": "/modules/%s.js" % name, "says": {a: how["says"] for a, how in m.asks.items() if how.get("says")}} for name, m in self.modules.items()]}})
        state(self.hub.state())
        try:
            async for m in ws:
                if device.get("door") and self.outside.closed:      # it is being closed: nothing more is taken from there
                    break
                if m.type != WSMsgType.TEXT:
                    continue
                try:
                    d = json.loads(m.data if "\\ud" not in m.data.lower() else sound(json.dumps(json.loads(m.data), ensure_ascii=False)))      # no half characters
                except ValueError:
                    continue
                if isinstance(d, dict):
                    job = asyncio.ensure_future(handle(d))
                    jobs.add(job)
                    job.add_done_callback(jobs.discard)
        finally:
            timer[0] and timer[0].cancel()
            self.hub.listeners.discard(state)
            self.open.get(device["id"], set()).discard(ws)
            for j in list(jobs):
                j.cancel()
            await self.farewell(ws)
            for (_, sid), x in list(watching.items()):
                await x.leave(sid, news)
        return ws

    async def terminal(self, request):
        device, q = self.device(request), request.query
        if device["kind"] == "key" and device.get("may") != "all":
            raise web.HTTPForbidden(text="This key may not do that.")
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=4 << 20)
        await ws.prepare(request)
        timer = self.welcome(ws, device, request)
        try:
            got = await self.hub.link(q.get("machine")).ask("terminal", 30, session=q.get("session", ""))
            await terminal.serve(ws, self.hub.terminal(q.get("machine"), got["command"]), int(q.get("cols") or 120), int(q.get("rows") or 40))
            await ws.close(code=4000, message=b"ended")
        except Trouble as e:
            await ws.close(code=4001, message=str(e).encode()[:120])
        except ValueError:
            await ws.close(code=4002, message=b"bad request")
        finally:
            timer[0] and timer[0].cancel()
            await self.farewell(ws)
            self.open.get(device["id"], set()).discard(ws)
        return ws

    # ---- files ----

    async def page(self, request):
        if request.app[DOOR]:
            return web.Response(text=(WEB / "index.html").read_text().replace("<body", '<body data-door="outside"', 1), content_type="text/html")
        return web.FileResponse(WEB / "index.html")

    async def worker(self, request):
        """It receives notifications, and may only do so for the whole page when it lies at the top."""
        return web.FileResponse(WEB / "sw.js", headers={"Content-Type": "text/javascript"})

    async def module(self, request):
        """The page of an optional part. It lies in the folder of that part, so not under /web/, and only you get it."""
        self.device(request)
        name = request.match_info["name"]
        if name not in self.modules:
            raise web.HTTPNotFound(text="There is no such module.")
        return web.FileResponse(modules.script(name), headers={"Content-Type": "text/javascript"})

    async def certificate(self, request):
        return web.Response(body=self.authority.read_bytes(), content_type="application/x-x509-ca-cert", headers={"Content-Disposition": 'attachment; filename="pandemonium.crt"'})

    async def download(self, request):
        self.device(request)
        if not self.app_zip or not self.app_zip.exists():
            raise web.HTTPNotFound(text="The Mac app has not been built. Run mac/build.sh.")
        return web.FileResponse(self.app_zip, headers={"Content-Disposition": 'attachment; filename="Pandemonium.zip"'})

    def app(self, outside=False):
        a = web.Application(middlewares=[self.middle], client_max_size=12 << 20)
        a[DOOR] = "outside" if outside else ""
        a.router.add_get("/", self.page)
        a.router.add_get("/sw.js", self.worker)
        a.router.add_post("/api/logout", self.logout)
        a.router.add_get("/api/me", self.me)
        a.router.add_post("/api/paste", self.paste)
        a.router.add_get("/ws", self.socket)
        a.router.add_get("/ws/terminal", self.terminal)
        a.router.add_get("/modules/{name}.js", self.module)
        if outside:                             # no password, no keys for scripts, nothing to download
            a.router.add_post("/api/pass/options", self.pass_options)
            a.router.add_post("/api/pass/add", self.pass_add)
            a.router.add_post("/api/pass/enter", self.pass_enter)
        else:
            a.router.add_post("/api/login", self.login)
            a.router.add_post("/api/do", self.script)
            a.router.add_get("/api/brief", self.brief)
            a.router.add_get(ONLY["house"], self.house_get)
            a.router.add_post(ONLY["house"], self.house_do)
            a.router.add_get("/app.zip", self.download)
            if self.authority:
                a.router.add_get("/pandemonium.crt", self.certificate)
            a.router.add_static("/web/", WEB)   # outside, the web server in front does that
        return a
