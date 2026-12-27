"""The web service: signs people in with their token, takes questions, and shows the results.

It listens only on this machine; Caddy in front of it has the certificate. It cannot read the projects: only the runner can.
"""

import asyncio
import base64
import html
import json
import logging
import re
import shutil
import time
from pathlib import Path
from urllib.parse import quote

from aiohttp import web

from . import config
from .people import No, People, Sessions
from .shelf import TYPES, Full, Shelf, ending

log = logging.getLogger("aipm.web")
HERE = Path(__file__).resolve().parent / "web"
SHARED = {x: Path(__file__).resolve().parent.parent / "web" / "js" / x for x in ("util.js", "markdown.js")}          # the same as in the console at home
COOKIE = "__Host-aipm"
HEADERS = {
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Resource-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000", "Cache-Control": "no-cache", "Permissions-Policy": "camera=(), microphone=(), geolocation=()", "X-Robots-Tag": "noindex",
}
# A page that Claude wrote is shown in a box without an origin, and nothing in it runs. It cannot load or send anything. With scripts it could: there is
# a way out of a browser (WebRTC) that no policy closes, and a sentence hidden in a repository could have put such a script in the page.
INSIDE = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'"
BOX = "sandbox; %s; frame-ancestors 'self'" % INSIDE
# The same box for a page that somebody downloads and opens from their disk, where there is no policy of ours.
CASE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="%s"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title>
<style>:root{color-scheme:light dark}html,body{margin:0;height:100%%}iframe{display:block;border:0;width:100%%;height:100vh;height:100dvh}</style></head>
<body><iframe sandbox title="%s" srcdoc="%s"></iframe></body></html>
"""
WANT = {"pdf": "Make the result a PDF.", "slides": "Make the result a slide deck: a .pptx, and the same deck as a PDF.", "document": "Make the result a Word document (.docx).",
        "page": "Make the result a page to browse: one self-contained .html file."}
LONGEST = 20000
STREAMS = 20                                # pages that one person can have open
ROOM = 2 << 30                              # what has to be free on the disk with the results and the list of people


class Site:
    def __init__(self, c, clock=time.time):
        self.c, self.clock = c, clock
        root = c["data"] / "web"
        self.people = People(root / "people.json", clock)
        self.sessions = Sessions(root / "sessions.json", self.people, c["days"], clock)
        self.shelf = Shelf(root / "shelf", clock)
        self.host = c["address"].split("//", 1)[1]
        self.listeners, self.jobs, self.asked, self.lines, self.halted = {}, {}, {}, {}, {}

    # ---- who is there ----

    @web.middleware
    async def middle(self, request, handler):
        try:
            if request.host.lower() != self.host:
                raise web.HTTPForbidden(text="Not here.")
            if request.method not in ("GET", "HEAD") and request.headers.get("Origin") != self.c["address"]:
                raise web.HTTPForbidden(text="Not from this page.")
            response = await handler(request)
        except web.HTTPException as e:
            e.headers.update(HEADERS)
            raise
        except No as e:
            return web.json_response({"error": str(e)}, status=409, headers=HEADERS)
        if not response.prepared:
            for k, v in HEADERS.items():
                response.headers.setdefault(k, v)
        return response

    def who(self, request):
        x = self.sessions.who(request.cookies.get(COOKIE, ""))
        if not x:
            raise web.HTTPUnauthorized(text="Sign in first.")
        return x

    @staticmethod
    async def body(request):
        try:
            d = await request.json()
        except ValueError:
            d = None
        if not isinstance(d, dict):
            raise web.HTTPBadRequest(text="Send a JSON object.")
        return d

    async def enter(self, request):
        d, address = await self.body(request), request.headers.get("X-Forwarded-For", request.remote or "").split(",")[-1].strip()[:60]
        session = self.sessions.enter(str(d.get("token") or "").strip(), address)
        if not session:
            await asyncio.sleep(.5)
            return web.json_response({"error": "This token does not open AI-PM. Ask for a new one."}, status=401)
        log.info("%s signed in", self.sessions.who(session)["id"])
        r = web.json_response({"ok": True})
        r.set_cookie(COOKIE, session, max_age=int(self.sessions.life), path="/", secure=True, httponly=True, samesite="Lax")
        return r

    async def leave(self, request):
        self.sessions.leave(request.cookies.get(COOKIE, ""))
        r = web.json_response({"ok": True})
        r.del_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="Lax")
        return r

    # ---- what there is ----

    def index(self):
        try:
            return json.loads(config.index(self.c).read_text())["projects"]
        except (OSError, ValueError, KeyError, TypeError):
            return []

    def projects(self, x):
        """The projects of a person. About the others there is not a word, not even that they exist."""
        return [{k: p.get(k) for k in ("name", "about", "group", "when", "checked", "files")} for p in self.index() if p["name"] in x["projects"] and p.get("commit")]

    @staticmethod
    def brief(t):
        return {k: t.get(k) for k in ("id", "title", "since", "last")}

    def limit(self, x):
        return float(x.get("day_usd") or self.c["day_usd"])

    def used(self, x):
        """The part of the day's money that is gone, without what is only held back for questions that are being answered."""
        return max(0, min(1, (self.shelf.spent(x["id"]) - sum(a["budget"] for (p, _), a in self.asked.items() if p == x["id"])) / self.limit(x)))

    async def me(self, request):
        x = self.who(request)
        return web.json_response({"name": x["name"], "projects": self.projects(x), "talks": [dict(self.brief(t), busy=(x["id"], t["id"]) in self.jobs) for t in self.shelf.talks(x["id"])], "files": self.shelf.files(x["id"]),
                                  "used": self.used(x), "model": self.c["model"]})

    async def talk(self, request):
        x = self.who(request)
        t = self.shelf.talk(x["id"], request.match_info["talk"])
        if not t:
            raise web.HTTPNotFound(text="There is no such conversation.")
        return web.json_response(dict(self.brief(t), entries=t["entries"], busy=(x["id"], t["id"]) in self.jobs))

    async def rename(self, request):
        x, d = self.who(request), await self.body(request)
        t = self.shelf.talk(x["id"], request.match_info["talk"])
        title = " ".join(str(d.get("title") or "").split())[:120]
        if not t or not title:
            raise No("That did not work.")
        t["title"] = title
        self.shelf.save(x["id"], t)
        self.tell(x["id"], {"talk": self.brief(t)})
        return web.json_response({"ok": True})

    async def drop(self, request):
        x, ident = self.who(request), request.match_info["talk"]
        if not self.shelf.talk(x["id"], ident):
            raise web.HTTPNotFound(text="There is no such conversation.")
        await self.halt(x["id"], ident)
        self.shelf.drop(x["id"], ident)
        self.tell(x["id"], {"dropped": ident})
        try:
            await self.runner({"do": "forget", "person": x["id"], "talk": ident})
        except OSError:
            log.warning("The runner could not be told to forget a conversation")
        return web.json_response({"ok": True})

    # ---- questions ----

    async def ask(self, request):
        x, d = self.who(request), await self.body(request)
        text = str(d.get("text") or "").strip()
        if not text or len(text) > LONGEST:
            raise No("Write a question first." if not text else "That is too long. Keep it under %d letters." % LONGEST)
        mine = {p["name"] for p in self.projects(x)}
        if not mine:
            raise No("None of your projects has arrived here yet.")
        if shutil.disk_usage(self.c["data"]).free < ROOM:
            raise No("There is no room here for new results. Tell whoever runs this.")
        left = self.limit(x) - self.shelf.spent(x["id"])
        if left < .05:
            raise No("You have used what you have for today. It starts again at midnight UTC.")
        t = self.shelf.talk(x["id"], d["talk"]) if d.get("talk") else None
        if d.get("talk") and not t:
            raise No("That conversation is gone.")
        if t and (x["id"], t["id"]) in self.jobs:
            raise No("It is still busy with your last question.")
        if sum(p == x["id"] for p, _ in self.jobs) >= max(1, int(self.c["at_once"]) - 1):
            raise No("Your other questions are still being answered. Wait for one of them.")
        if t and not set(t["projects"]) <= set(x["projects"]):
            raise No("This conversation is about a project that you no longer have. Start a new one.")
        t = t or self.shelf.begin(x["id"], (text[:77].rsplit(" ", 1)[0] + "…") if len(text) > 80 else " ".join(text.split()))
        focus, want = [p for p in d.get("focus") or [] if p in mine][:20] if isinstance(d.get("focus"), list) else [], str(d.get("want") or "")
        t["projects"] = sorted(mine | set(t["projects"]))
        t["entries"].append(dict({"kind": "you", "text": text, "at": int(self.clock())}, **({"focus": focus} if focus else {}), **({"want": want} if want in WANT else {})))
        t["last"] = int(self.clock())
        self.shelf.save(x["id"], t)
        whole = "\n\n".join([text] + (["Look mainly at: %s." % ", ".join(focus)] if focus else []) + ([WANT[want]] if want in WANT else []))
        key, budget = (x["id"], t["id"]), min(left, float(self.c["question_usd"]))
        # All that it may cost counts from now on, and the rest is given back at the end. So nothing is lost when this service is stopped in between.
        self.asked[key] = {"budget": budget, "day": self.shelf.day(), "turned": x["turned"], "projects": mine}
        self.shelf.spent(x["id"], budget)
        self.jobs[key] = asyncio.ensure_future(self.work(x, t, {"do": "turn", "person": x["id"], "talk": t["id"], "session": t["session"], "projects": sorted(mine), "text": whole, "budget": budget}))
        self.tell(x["id"], {"talk": dict(self.brief(t), busy=True), "entry": t["entries"][-1], "at": len(t["entries"]) - 1})
        return web.json_response({"talk": t["id"]})

    async def runner(self, d, each=None, key=None):
        """Asks the runner, and hands over its answers one by one."""
        reader, writer = await asyncio.wait_for(asyncio.open_unix_connection(str(self.c["run"] / "aipm-run" / "run.sock"), limit=300 << 20), 10)
        try:
            writer.write(json.dumps(d).encode() + b"\n")
            if key:
                self.lines[key] = writer
            await writer.drain()
            while True:
                line = await reader.readline()
                if not line:
                    return
                if each:
                    each(json.loads(line))
        finally:
            writer.close()

    async def work(self, x, t, d):
        """Follows one question until its answer is there. This goes on when the browser is closed."""
        person, entries, key = x["id"], t["entries"], (x["id"], t["id"])
        end = {"usd": d["budget"], "error": "It was interrupted. Ask again."}          # when nobody tells us what it has cost, it has cost everything
        fresh = {"entry": True}                     # whether the next piece of text begins a new entry
        saved = time.monotonic()

        def new(e):
            entries.append(dict(e, at=int(self.clock())))
            self.tell(person, {"talk": {"id": t["id"]}, "entry": dict(entries[-1]), "at": len(entries) - 1})       # a copy: the entry may grow before this is sent

        def more(kind, text):
            if fresh["entry"] or not entries or entries[-1]["kind"] != kind:
                fresh["entry"] = False
                return new({"kind": kind, "text": text})
            entries[-1]["text"] += text
            self.tell(person, {"talk": {"id": t["id"]}, "more": text, "at": len(entries) - 1})

        def each(m):
            nonlocal saved
            if "begin" in m:
                fresh["entry"] = True
            elif "say" in m:
                more("say", m["say"])
            elif "think" in m:
                more("think", m["think"])
            elif "step" in m:
                new(dict(m["step"], kind="step"))
            elif "wait" in m:
                new({"kind": "note", "text": "Others are asking too. You are next in line."})
            elif "file" in m:
                f = m["file"]
                try:
                    about = self.shelf.put(person, t["id"], f["name"], base64.b64decode(f["data"]), base64.b64decode(f["thumb"]) if f.get("thumb") else None)
                except Full:
                    return new({"kind": "error", "text": "There is no room for %s: your results are at their limit. Remove conversations that you no longer need." % f["name"]})
                new({"kind": "file", "file": about})
                self.tell(person, {"file": about})
            elif "done" in m:
                end.clear()
                end.update(m["done"])
            if time.monotonic() - saved > 5:
                self.shelf.save(person, t)
                saved = time.monotonic()
        try:
            await self.runner(d, each, key)
        except asyncio.CancelledError:
            pass
        except (OSError, asyncio.TimeoutError, ValueError) as e:
            log.warning("The runner did not answer: %s", type(e).__name__)
            end["error"] = "The part that answers is not running. Tell whoever runs this."
        except Exception:
            log.exception("A question failed")
        finally:
            why, asked = self.halted.pop(key, None), self.asked.pop(key)
            if key not in self.lines and "seconds" not in end:
                end["usd"] = 0                      # it never got there
            self.lines.pop(key, None)
            self.jobs.pop(key, None)
            cost = float(end.get("usd") or 0)
            if why or end.get("error"):
                new({"kind": "error", "text": why or str(end["error"])[:300]})
            t["last"], t["usd"] = int(self.clock()), round(t.get("usd", 0) + cost, 4)
            self.shelf.spent(person, cost - asked["budget"], asked["day"])
            if key in self.shelf.open:
                self.shelf.save(person, t)
            self.tell(person, {"talk": dict(self.brief(t), busy=False), "used": self.used(x)})

    async def halt(self, person, ident, why="You stopped it."):
        """Ends the work on a question. The runner is asked to, so that it can still tell what it has cost."""
        job, line = self.jobs.get((person, ident)), self.lines.get((person, ident))
        if job and not job.done():
            self.halted.setdefault((person, ident), why)
            if line:
                line.write(b"\n")
                await asyncio.wait([job], timeout=30)
            if not job.done():
                job.cancel()
                await asyncio.wait([job], timeout=10)

    async def stop(self, request):
        await self.halt(self.who(request)["id"], request.match_info["talk"])
        return web.json_response({"ok": True})

    # ---- news ----

    def tell(self, person, what):
        for q in self.listeners.get(person, ()):
            q.put_nowait(what)

    async def events(self, request):
        """Everything new for this person, for as long as the page is open and the sign-in counts."""
        x, cookie = self.who(request), request.cookies.get(COOKIE, "")
        r = web.StreamResponse(headers=dict(HEADERS, **{"Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no"}))
        await r.prepare(request)
        q, mine = asyncio.Queue(), self.listeners.setdefault(x["id"], [])
        if len(mine) >= STREAMS:
            mine.pop(0).put_nowait(None)            # the oldest makes room
        mine.append(q)
        try:
            await r.write(b"data: {\"hello\":true}\n\n")
            while True:
                try:
                    m = await asyncio.wait_for(q.get(), 15)
                except asyncio.TimeoutError:
                    m = ""
                if m is None or q.qsize() > 5000:
                    return r
                if not self.sessions.who(cookie):   # looked at each time: whoever is out gets not one word more
                    await r.write(b"data: {\"out\":true}\n\n")
                    return r
                await r.write(b"data: " + json.dumps(m, ensure_ascii=False, separators=(",", ":")).encode("utf-8", "replace") + b"\n\n" if m else b": still here\n\n")
        except ConnectionError:
            return r
        finally:
            q in mine and mine.remove(q)

    async def watch(self):
        """Whoever was removed, has a new token or lost a project is cut off, also in the middle of an answer."""
        while True:
            await asyncio.sleep(1)
            there = self.people.read()
            for key, a in list(self.asked.items()):
                x = there.get(key[0])
                if key not in self.halted and (not x or x["turned"] != a["turned"] or not a["projects"] <= set(x["projects"])):
                    asyncio.ensure_future(self.halt(*key, why="It was stopped, because your access has changed."))

    async def sweep(self):
        """What removed people have asked and got goes as well."""
        while True:
            for person in self.people.gone():
                if person not in self.people.read() and not any(p == person for p, _ in self.jobs):
                    try:
                        await self.runner({"do": "forget", "person": person})
                        await asyncio.get_running_loop().run_in_executor(None, self.shelf.forget, person)
                        self.people.gone(person)
                    except (OSError, asyncio.TimeoutError):
                        log.warning("What a removed person left behind could not be removed yet")
            await asyncio.sleep(20)

    # ---- files ----

    def file(self, request):
        x = self.who(request)
        got = self.shelf.file(x["id"], request.match_info["file"])
        if not got:
            raise web.HTTPNotFound(text="There is no such file.")
        return got

    async def show(self, request):
        """A result to look at. A page or a drawing only opens inside ours, because alone in a window it could lead somewhere else."""
        about, folder = self.file(request)
        end = ending(about["name"])
        if end in (".html", ".svg") and request.headers.get("Sec-Fetch-Dest", "iframe") not in ("iframe", "image"):
            raise web.HTTPFound("/#file=" + about["id"])
        if end not in (".html", ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".md", ".txt", ".csv", ".json"):
            raise web.HTTPNotFound(text="This kind of file can only be downloaded.")
        policy = "frame-ancestors 'self'" if end == ".pdf" else BOX
        return web.FileResponse(folder / "data", headers={"Content-Type": TYPES[end], "Content-Security-Policy": policy, "Content-Disposition": "inline"})

    async def load(self, request):
        about, folder = self.file(request)
        headers = {"Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename*=UTF-8''" + quote(about["name"], safe="")}
        if ending(about["name"]) == ".html":
            def cased():
                title = html.escape(about["title"])
                return (CASE % (INSIDE, title, title, html.escape((folder / "data").read_text("utf-8", "replace")))).encode()
            return web.Response(body=await asyncio.get_running_loop().run_in_executor(None, cased), headers=headers)
        return web.FileResponse(folder / "data", headers=headers)

    async def thumb(self, request):
        _, folder = self.file(request)
        if not (folder / "thumb").exists():
            raise web.HTTPNotFound(text="There is no picture.")
        return web.FileResponse(folder / "thumb", headers={"Content-Type": "image/png", "Content-Security-Policy": "default-src 'none'"})

    async def page(self, request):
        return web.FileResponse(HERE / "index.html")

    async def asset(self, request):
        name = request.match_info["name"]
        path = SHARED.get(name, HERE / name)
        if not re.match(r"[a-z0-9-]+\.(js|css|svg|woff2)\Z", name) or not path.is_file():
            raise web.HTTPNotFound(text="Not here.")
        kind = {"js": "text/javascript", "css": "text/css", "svg": "image/svg+xml", "woff2": "font/woff2"}[name.rsplit(".", 1)[1]]
        return web.FileResponse(path, headers={"Content-Type": kind})

    def app(self):
        a = web.Application(middlewares=[self.middle], client_max_size=200 << 10)
        for method, path, handler in (("GET", "/", self.page), ("GET", "/ui/{name}", self.asset), ("POST", "/api/enter", self.enter), ("POST", "/api/leave", self.leave), ("GET", "/api/me", self.me), ("GET", "/api/events", self.events),
                                      ("POST", "/api/ask", self.ask), ("GET", "/api/talk/{talk}", self.talk), ("POST", "/api/talk/{talk}", self.rename), ("DELETE", "/api/talk/{talk}", self.drop), ("POST", "/api/talk/{talk}/stop", self.stop),
                                      ("GET", "/show/{file}", self.show), ("GET", "/load/{file}", self.load), ("GET", "/thumb/{file}", self.thumb)):
            a.router.add_route(method, path, handler)

        async def life(_):
            always = [asyncio.ensure_future(self.watch()), asyncio.ensure_future(self.sweep())]
            yield
            for j in always:
                j.cancel()
            await asyncio.gather(*always, *(self.halt(*key, why="It was interrupted. Ask again.") for key in list(self.jobs)), return_exceptions=True)
        a.cleanup_ctx.append(life)
        return a
