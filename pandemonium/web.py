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

from . import __version__, terminal
from .auth import LEVELS, Slow
from .hub import Trouble
from .parts import said

log = logging.getLogger("pandemonium")

WEB = Path(__file__).resolve().parent.parent / "web"
COOKIE = "__Host-pandemonium"
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin", "Strict-Transport-Security": "max-age=31536000", "Cache-Control": "no-cache",
}
# What a browser may ask of a machine, and how long that may take.
MACHINE = {"older": 45, "fork": 120, "send": 45, "answer": 30, "key": 20, "start": 90, "reopen": 90, "takeover": 90, "stop": 45, "rename": 30, "folders": 20,
           "sign_in": 45, "sign_in_code": 60, "sign_in_state": 20, "sign_in_cancel": 20, "sign_out": 60, "add_profile": 90}


# What a key may do. Not even one for everything can change who has access, or an account.
LOOK = {"ping", "state", "closed", "older", "search", "brief", "history", "log", "read", "watch", "leave", "mission_get", "mission_patch", "place", "officer", "replay", "last_words", "night"}
WORK = LOOK | {"start", "send", "key", "reopen", "stop", "rename", "folders", "fork", "pass_on", "pass_stop"}
YOURS = {"devices", "sign_off", "add_key", "sign_in", "sign_in_code", "sign_in_state", "sign_in_cancel", "sign_out", "add_profile", "remember", "officer_set", "night_set", "night_probe", "night_now", "night_thanks", "here", "push", "push_on", "push_off", "push_try"}
# What is written down, because it changes something.
NOTED = {"answer", "send", "key", "start", "reopen", "takeover", "stop", "rename", "fork", "sign_in_code", "sign_out", "add_profile", "sign_off", "add_key", "officer_set", "pass_on", "night_set", "night_now", "push_on", "push_off",
         "mission_new", "mission_approve", "mission_pick", "mission_tell", "mission_skip", "mission_deliver", "mission_change", "mission_retry", "mission_stop", "mission_discard"}


SHELL = re.compile(r"[\s\x00-\x1f\x7f-\x9f\u200b-\u200f\u2060\ufeff]*[!\uff01]")
MODES = ("", "ask", "edits", "plan", "auto", "look")


def allowed(device, d):
    """Whether this computer or key may ask for this."""
    what = d.get("do")
    if device["kind"] != "key":
        return True
    may = device.get("may", "look")
    if may == "brief":
        return what == "brief"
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
        self.missions = self.officer = self.team = self.relay = self.night = self.push = None
        self.byes = weakref.WeakKeyDictionary() # sockets that are being closed from here

    # ---- who is there ----

    def guard(self, request):
        """Only for the names we go by, and only from our own page: another site must not reach us through your browser."""
        host = request.host.rsplit(":", 1)[0].strip("[]").lower() if request.host.count(":") == 1 else request.host.strip("[]").lower()
        if host not in self.names:
            raise web.HTTPForbidden(text="This console does not answer to the name %s. Add it under names: in config.yaml." % host[:100])
        origin = request.headers.get("Origin")
        if origin is not None and origin != "https://" + request.host:
            raise web.HTTPForbidden(text="Not from this page.")
        if origin is None and request.method == "GET" and request.headers.get("Upgrade") and not request.headers.get("Authorization"):
            raise web.HTTPForbidden(text="Not from this page.")

    def device(self, request):
        given = request.headers.get("Authorization", "")
        token = given[7:] if given.startswith("Bearer ") else request.cookies.get(COOKIE, "")
        d = self.gate.who(token, request.remote or "")
        if not d or given and d["kind"] != "key":
            raise web.HTTPUnauthorized(text="Sign in first.")
        if d.get("may") == "brief" and request.path != "/api/brief":        # it lies in a Shortcut, so it opens nothing else
            raise web.HTTPForbidden(text="This key may only ask what needs you, at /api/brief.")
        return d

    @web.middleware
    async def middle(self, request, handler):
        self.guard(request)
        try:
            response = await handler(request)
        except web.HTTPException as e:
            e.headers.update(HEADERS)
            raise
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

    async def me(self, request):
        d = self.device(request)
        return web.json_response({"user": self.gate.user, "device": d["id"], "version": __version__})

    async def logout(self, request):
        await self.sign_off(self.device(request)["id"])
        r = web.json_response({"ok": True})
        r.del_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="Strict")
        return r

    async def sign_off(self, ident):
        gone = self.gate.remove(ident)
        for ws in list(self.open.get(ident, ())):
            self.byes[ws] = asyncio.ensure_future(ws.close(code=4401, message=b"signed out"))
        return gone

    def welcome(self, ws, device):
        """Keeps track of an open connection, and closes it when the sign-in ends. Returns the timer."""
        self.open.setdefault(device["id"], set()).add(ws)

        def check():
            left = self.gate.left(device)
            if left > 0:
                timer[0] = loop.call_later(min(left + 1, 3600), check)
            elif ws not in self.byes:
                self.byes[ws] = asyncio.ensure_future(ws.close(code=4401, message=b"signed out"))
        loop, timer = asyncio.get_running_loop(), [None]
        check()
        return timer

    async def farewell(self, ws):
        """Waits until the reason for closing is on its way; the connection ends when the handler returns."""
        if ws in self.byes:
            await asyncio.wait([self.byes[ws]], timeout=2)

    # ---- requests ----

    async def do(self, d, device):
        """One request, from the WebSocket or from a script. Returns the answer or raises Trouble."""
        what = str(d.get("do"))
        if not allowed(device, d):
            raise Trouble("This key may not do that.")
        if what not in NOTED:
            return await self.carry_out(d, device)
        if what == "pass_on" and isinstance(d.get("a"), dict) and isinstance(d.get("b"), dict):
            s = dict(self.hub.session(d["b"].get("machine"), d["b"].get("session")) or {}, giver=(self.hub.session(d["a"].get("machine"), d["a"].get("session")) or {}).get("title"))
        else:
            s = self.hub.session(d.get("machine"), d.get("session")) or (self.missions.all.get(d.get("mission")) if self.missions and what.startswith("mission_") else None) or {}
        about = {"by": "key" if device["kind"] == "key" else "you", "who": device["name"], "do": what, "machine": d.get("machine") or s.get("machine"), "session": d.get("session") or s.get("id") if what == "pass_on" else d.get("session"),
                 "title": s.get("title") or d.get("title") or d.get("name"), "note": self.detail(d, s)}
        try:
            got = await self.carry_out(d, device)
        except Trouble as e:
            self.hub.log.put(**about, error=str(e)[:300])
            raise
        self.hub.log.put(**dict(about, session=about["session"] or (got or {}).get("session")))
        return got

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
        if d["do"] == "officer_set":
            return "on" if d.get("on") else "off"
        return str(d.get("tool") or "") + (" " + str(d["profile"]) if d.get("profile") else "") if d["do"].startswith(("sign", "add")) else ""

    async def carry_out(self, d, device):
        what = str(d.get("do"))
        if what in MACHINE:
            more = {k: v for k, v in d.items() if k not in ("id", "do", "machine", "seconds", "tools", "how", "with")}      # tools and limits are given out here, not asked for
            if what == "start" and d.get("direct"):
                return await self.team.start(dict(more, machine=d.get("machine")))
            return await self.hub.link(d.get("machine")).ask(what, MACHINE[what], **more)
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
        if what.startswith("mission_"):
            return await self.missions.do(what[8:], d)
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
        if what == "place":
            return await self.hub.link(d.get("machine")).ask("code_look", 30, **{"with": [d.get("folder")]})
        if what == "devices":
            return {"devices": self.gate.list(), "this": device["id"]}
        if what == "sign_off":
            return {"gone": await self.sign_off(str(d.get("device")))}
        if what == "remember":
            key, value = str(d.get("key"))[:200], d.get("value")
            if len(json.dumps(value)) > 200000:
                raise Trouble("That is too much to remember.")
            self.memory.put(key, value)
            return {}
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

    async def paste(self, request):
        """A picture for a message, kept on the machine of the session."""
        device = self.device(request)
        if not allowed(device, {"do": "send"}):
            raise web.HTTPForbidden(text="This key may not do that.")
        try:
            return web.json_response({"ok": await self.hub.link(request.query.get("machine")).ask("paste", 60, data=base64.b64encode(await request.read()).decode())})
        except Trouble as e:
            return web.json_response({"error": str(e)}, status=409)

    async def socket(self, request):
        device = self.device(request)
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=4 << 20, compress=True)
        await ws.prepare(request)
        timer = self.welcome(ws, device)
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
                await ws.send_str(json.dumps(m, ensure_ascii=False, separators=(",", ":")))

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
            except (KeyError, TypeError, ValueError):
                queue.put_nowait({"re": d.get("id"), "error": "The request was not complete."})
        self.hub.listeners.add(state)
        jobs = {asyncio.ensure_future(out())}
        queue.put_nowait({"hello": {"user": self.gate.user, "device": device["id"], "version": __version__, "memory": self.memory.data, "app": bool(self.app_zip and self.app_zip.exists())}})
        state(self.hub.state())
        try:
            async for m in ws:
                if m.type != WSMsgType.TEXT:
                    continue
                try:
                    d = json.loads(m.data)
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
        timer = self.welcome(ws, device)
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
        return web.FileResponse(WEB / "index.html")

    async def worker(self, request):
        """It receives notifications, and may only do so for the whole page when it lies at the top."""
        return web.FileResponse(WEB / "sw.js", headers={"Content-Type": "text/javascript"})

    async def certificate(self, request):
        return web.Response(body=self.authority.read_bytes(), content_type="application/x-x509-ca-cert", headers={"Content-Disposition": 'attachment; filename="pandemonium.crt"'})

    async def download(self, request):
        self.device(request)
        if not self.app_zip or not self.app_zip.exists():
            raise web.HTTPNotFound(text="The Mac app has not been built. Run mac/build.sh.")
        return web.FileResponse(self.app_zip, headers={"Content-Disposition": 'attachment; filename="Pandemonium.zip"'})

    def app(self):
        a = web.Application(middlewares=[self.middle], client_max_size=12 << 20)
        a.router.add_get("/", self.page)
        a.router.add_get("/sw.js", self.worker)
        a.router.add_post("/api/login", self.login)
        a.router.add_post("/api/logout", self.logout)
        a.router.add_get("/api/me", self.me)
        a.router.add_post("/api/do", self.script)
        a.router.add_get("/api/brief", self.brief)
        a.router.add_post("/api/paste", self.paste)
        a.router.add_get("/ws", self.socket)
        a.router.add_get("/ws/terminal", self.terminal)
        a.router.add_get("/app.zip", self.download)
        if self.authority:
            a.router.add_get("/pandemonium.crt", self.certificate)
        a.router.add_static("/web/", WEB)
        return a
