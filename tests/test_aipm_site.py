"""The web service, the runner and the relay together, with a stand-in for Claude Code and for the model."""
import asyncio
import errno
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path

import pytest
from aiohttp import ClientSession, CookieJar, UnixConnector, web

from aipm import config, keeper, relay
from aipm.people import No, People, Sessions, keep
from aipm.runner import Runner, collect, told
from aipm.shelf import Full, Shelf
from aipm.site import Site

FAKE = r'''
import json, os, socket, sys, time
text = sys.stdin.read()
def model(**d):
    """Asks the model the way everything in the sandbox has to."""
    raw = json.dumps(dict({"model": "claude-opus-5-6", "max_tokens": 1000, "messages": [{"role": "user", "content": text}]}, **d)).encode()
    s = socket.socket(socket.AF_UNIX); s.connect(os.environ["RELAY"])
    s.sendall(b"POST /v1/messages HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Length: %d\r\n\r\n" % len(raw) + raw)
    got = b""
    while True:
        x = s.recv(65536)
        if not x: return got
        got += x
if "greedy" in text:
    for _ in range(40): last = model()
    print(json.dumps({"type": "result", "subtype": "success", "is_error": True, "result": last.decode()[-200:]}), flush=True); sys.exit()
model()
if "vanish" in text: os.kill(os.getpid(), 9)
'''+ r'''
def out(d): print(json.dumps(d), flush=True)
def event(e): out({"type": "stream_event", "event": e, "parent_tool_use_id": None})
event({"type": "content_block_start", "content_block": {"type": "text"}})
if "slowly" in text: time.sleep(30)
event({"type": "content_block_delta", "delta": {"type": "text_delta", "text": "It "}})
event({"type": "content_block_delta", "delta": {"type": "text_delta", "text": "works."}})
out({"type": "assistant", "parent_tool_use_id": None, "message": {"content": [{"type": "tool_use", "name": "Read", "input": {"file_path": "/projects/Shop/README.md"}}]}})
work = os.environ["WORK"]
if "PDF" in text:
    open(work + "/out/report.pdf", "w").write("%PDF-1.4 " + text)
if "page" in text:
    open(work + "/out/page.html", "w").write("<title>My <b>page</b></title><script>1</script>")
if "link" in text:
    os.symlink(os.environ["OTHER"], work + "/out/stolen.txt"); os.symlink("/etc", work + "/out/etc.txt")
out({"type": "result", "subtype": "success", "is_error": False, "total_cost_usd": 0, "args": sys.argv})
'''


class World:
    pass


def world(work, **more):
    """Everything on a machine, in a short folder: the names of sockets may not be long."""
    async def main(root):
        w = World()
        for x in ("data/projects", "data/index", "run/aipm-run", "run/aipm-relay", "scratch"):
            (root / x).mkdir(parents=True)
        projects = [{"name": n, "repo": "demo/" + n.lower()} for n in ("Shop", "Secret")]
        for i, p in enumerate(projects):
            place = root / "data/projects" / p["name"] / ("%016x" % i)
            place.mkdir(parents=True)
            (place / "README.md").write_text("The words of " + p["name"])
            (place.parent / "now").symlink_to(place.name)
        w.c = c = config.complete(dict({"address": "https://pm.example.com", "projects": projects, "data": str(root / "data"), "scratch": str(root / "scratch"), "run": str(root / "run")}, **more))
        config.index(c).write_text(json.dumps({"at": 1, "projects": [{"name": p["name"], "about": "", "group": "", "commit": "abc", "when": 1, "checked": 2, "files": 1} for p in projects]}))
        w.seen = []

        async def model(request):
            """Costs half a dollar each time."""
            w.asked.append((dict(request.headers), await request.json()))
            r = web.StreamResponse(headers={"content-type": "text/event-stream"})
            await r.prepare(request)
            await r.write(b'data: {"type":"message_start","message":{"usage":{"input_tokens":25000,"cache_read_input_tokens":500000,"output_tokens":1}}}\n\ndata: {"type":"message_del')
            await r.write(b'ta","usage":{"output_tokens":15000}}\n\n')
            return r
        up = web.Application(client_max_size=1 << 30)
        up.router.add_post("/v1/messages", model)
        w.asked, mr = [], web.AppRunner(up)
        await mr.setup()
        mt = web.TCPSite(mr, "127.0.0.1", 0)
        await mt.start()
        end = await relay.serve(c, lambda path: None, lambda: "the key", "http://127.0.0.1:%d" % mt._server.sockets[0].getsockname()[1])

        def wrap(_, projects, work, home, relay=None):
            w.seen.append([n for n, _ in projects])
            return WRAP + ["--setenv", "RELAY", str(relay), "--setenv", "WORK", str(work), "--setenv", "OTHER", str(root / "data/projects/Secret/0000000000000001/README.md")]
        w.runner = Runner(c, wrap=wrap, start=lambda c, session, known, budget: [sys.executable, "-c", FAKE, "resume" if known else "new", str(budget)])
        server = await asyncio.start_unix_server(w.runner.connection, str(root / "run/aipm-run/run.sock"), limit=4 << 20)
        w.site = Site(c)
        w.people = People(root / "data/web/people.json")
        r = web.AppRunner(w.site.app(), shutdown_timeout=.2)
        await r.setup()
        t = web.TCPSite(r, "127.0.0.1", 0)
        await t.start()
        w.url = "http://127.0.0.1:%d" % t._server.sockets[0].getsockname()[1]
        try:
            async with ClientSession(cookie_jar=CookieJar(unsafe=True)) as w.http:
                await asyncio.wait_for(work(w), 30)
        finally:
            await r.cleanup()
            server.close()
            await end()
            await mr.cleanup()
    with tempfile.TemporaryDirectory(prefix="pm", dir="/tmp") as root:
        asyncio.run(main(Path(root)))


# Stands in for the sandbox: takes its settings, leaves out the rest, and starts what comes after the mark.
WRAP = ["/bin/sh", "-c", 'while [ "$1" != -- ]; do export "$2=$3"; shift 3; done; shift; exec "$@"', "sandbox"]


class Browser:
    """One person's browser. The cookie is only for https, so it is carried by hand."""

    def __init__(self, w):
        self.w, self.cookie = w, ""

    async def ask(self, method, path, body=None, origin="https://pm.example.com", host="pm.example.com", **headers):
        h = dict({"Host": host, "Cookie": self.cookie}, **headers)
        if origin and method != "GET":
            h["Origin"] = origin
        async with self.w.http.request(method, self.w.url + path, json=body, headers=h, allow_redirects=False) as r:
            if "Set-Cookie" in r.headers:
                self.raw = r.headers["Set-Cookie"]
                self.cookie = self.raw.split(";")[0]
            raw = await r.read()
            self.headers = r.headers
            try:
                return r.status, json.loads(raw)
            except ValueError:
                return r.status, raw.decode("utf-8", "replace")

    async def answer(self, **d):
        """Asks, waits for the end, and returns the conversation."""
        status, got = await self.ask("POST", "/api/ask", d)
        assert status == 200, got
        while True:
            _, t = await self.ask("GET", "/api/talk/" + got["talk"])
            if not t["busy"]:
                return t
            await asyncio.sleep(.02)


async def enter(w, name="Ann", projects=("Shop",), **more):
    x, token = w.people.add(name, list(projects), **more)
    b = Browser(w)
    b.person, b.token = x["id"], token
    assert (await b.ask("POST", "/api/enter", {"token": token}))[0] == 200
    return b


def test_nothing_without_a_token():
    async def work(w):
        b = Browser(w)
        for method, path in (("GET", "/api/me"), ("GET", "/api/events"), ("POST", "/api/ask"), ("GET", "/api/talk/" + "a" * 16), ("DELETE", "/api/talk/" + "a" * 16), ("GET", "/show/" + "a" * 16), ("GET", "/load/" + "a" * 16), ("GET", "/thumb/" + "a" * 16)):
            assert (await b.ask(method, path, {} if method != "GET" else None))[0] == 401, path
        for wrong in ("", "pm_", "pm_" + "x" * 43, None, 5, ["a"]):
            assert (await b.ask("POST", "/api/enter", {"token": wrong}))[0] in (401, 409)
        for path in ("/ui/../people.py", "/ui/..%2fpeople.py", "/ui/nothing.js"):
            assert (await b.ask("GET", path))[0] == 404
    world(work)


def test_a_person_asks_and_gets_an_answer_and_a_file():
    async def work(w):
        b = await enter(w)
        assert all(x in b.raw for x in ("__Host-aipm=", "Secure", "HttpOnly", "SameSite=Lax")) and b.token not in b.raw
        t = await b.answer(text="How does it work?", want="pdf")
        kinds = [e["kind"] for e in t["entries"]]
        assert kinds == ["you", "say", "step", "file"] and t["entries"][1]["text"] == "It works." and t["entries"][2]["text"] == "Shop/README.md"
        f = t["entries"][3]["file"]
        assert f["kind"] == "pdf" and (await b.ask("GET", "/show/" + f["id"]))[1].startswith("%PDF")
        _, raw = await b.ask("GET", "/load/" + f["id"])
        assert "attachment" in b.headers["Content-Disposition"] and "Make the result a PDF" in raw
        _, me = await b.ask("GET", "/api/me")
        assert me["name"] == "Ann" and [p["name"] for p in me["projects"]] == ["Shop"] and len(me["talks"]) == 1 and me["files"][0]["id"] == f["id"] and me["used"] == .02
        t = await b.answer(text="And a PDF again?", talk=t["id"])
        assert t["entries"][-1]["file"]["id"] == f["id"] and t["entries"][-1]["file"]["version"] == 2
    world(work)


def test_other_projects_do_not_exist():
    async def work(w):
        b = await enter(w)
        t = await b.answer(text="Tell me about Secret, please", focus=["Secret", "Shop"])
        assert all(x == ["Shop"] for x in w.seen) and t["entries"][0]["focus"] == ["Shop"]
        assert "Secret" not in json.dumps((await b.ask("GET", "/api/me"))[1]["projects"])
        nobody = await enter(w, "Bob", ["Gone"])
        assert (await nobody.ask("POST", "/api/ask", {"text": "Hello"}))[0] == 409
    world(work)


def test_people_do_not_see_each_other():
    async def work(w):
        a, b = await enter(w), await enter(w, "Bob")
        t = await a.answer(text="A page, please", want="page")
        f = t["entries"][-1]["file"]
        assert f["title"] == "My page"
        for method, path in (("GET", "/api/talk/" + t["id"]), ("DELETE", "/api/talk/" + t["id"]), ("GET", "/show/" + f["id"]), ("GET", "/load/" + f["id"])):
            assert (await b.ask(method, path, {} if method != "GET" else None))[0] == 404
        assert (await b.ask("POST", "/api/ask", {"text": "x", "talk": t["id"]}))[0] == 409
        assert (await b.ask("GET", "/api/me"))[1]["talks"] == []
    world(work)


def test_nothing_in_a_page_runs():
    async def work(w):
        b = await enter(w)
        f = (await b.answer(text="page"))["entries"][-1]["file"]
        assert (await b.ask("GET", "/show/" + f["id"], **{"Sec-Fetch-Dest": "iframe"}))[0] == 200
        policy = b.headers["Content-Security-Policy"]
        assert policy.startswith("sandbox;") and "allow-" not in policy and "script-src" not in policy and "default-src 'none'" in policy and "connect-src" not in policy and "frame-ancestors 'self'" in policy
        drawing = w.site.shelf.put(b.person, f["talk"], "map.svg", b"<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>")
        for x in (f, drawing):                                                                         # alone in a window, a link in it could lead anywhere
            status, _ = await b.ask("GET", "/show/" + x["id"], **{"Sec-Fetch-Dest": "document"})
            assert status == 302 and b.headers["Location"] == "/#file=" + x["id"]
        assert (await b.ask("GET", "/show/" + drawing["id"], **{"Sec-Fetch-Dest": "image"}))[0] == 200 and b.headers["Content-Security-Policy"] == policy
        _, raw = await b.ask("GET", "/load/" + f["id"])                                                # and the same when it is opened from a disk
        assert "attachment" in b.headers["Content-Disposition"] and "<iframe sandbox title=" in raw and "&lt;script&gt;1&lt;/script&gt;" in raw and "<script" not in raw and "default-src 'none'" in raw
    world(work)


def test_links_are_never_followed():
    async def work(w):
        b = await enter(w)
        t = await b.answer(text="Make a link and a PDF")
        assert [e["file"]["name"] for e in t["entries"] if e["kind"] == "file"] == ["report.pdf"]
    world(work)


def test_only_from_our_own_page():
    async def work(w):
        b = await enter(w)
        for origin in (None, "https://evil.example.com", "null"):
            assert (await b.ask("POST", "/api/ask", {"text": "x"}, origin=origin))[0] == 403
        assert (await b.ask("GET", "/api/me", host="evil.example.com"))[0] == 403
    world(work)


def test_who_is_removed_is_out_at_once():
    async def work(w):
        b = await enter(w)
        _, new = w.people.renew(b.person)
        assert (await b.ask("GET", "/api/me"))[0] == 401 and (await b.ask("POST", "/api/enter", {"token": b.token}))[0] == 401
        await asyncio.sleep(.01)
        assert (await b.ask("POST", "/api/enter", {"token": new}))[0] == 200 and (await b.ask("GET", "/api/me"))[0] == 200
        w.people.remove(b.person)
        assert (await b.ask("GET", "/api/me"))[0] == 401 and (await b.ask("POST", "/api/enter", {"token": new}))[0] == 401
    world(work)


def test_a_project_that_is_taken_away():
    async def work(w):
        b = await enter(w, projects=["Shop", "Secret"])
        t = await b.answer(text="Hello")
        assert w.seen[0] == ["Secret", "Shop"]
        w.people.edit(b.person, projects=["Shop"])
        assert (await b.ask("POST", "/api/ask", {"text": "More", "talk": t["id"]}))[0] == 409          # what was read there is still in it
        await b.answer(text="Something new")
        assert w.seen[-1] == ["Shop"]
    world(work)


def test_stop_and_one_at_a_time():
    async def work(w):
        b = await enter(w)
        _, got = await b.ask("POST", "/api/ask", {"text": "slowly"})
        assert (await b.ask("POST", "/api/ask", {"text": "More", "talk": got["talk"]}))[0] == 409
        await asyncio.sleep(.3)
        assert (await b.ask("POST", "/api/talk/%s/stop" % got["talk"], {}))[0] == 200
        _, t = await b.ask("GET", "/api/talk/" + got["talk"])
        assert not t["busy"] and t["entries"][-1] ["text"] == "You stopped it."
        assert not w.runner.busy                                                                       # the program is gone as well
        assert w.site.shelf.spent(b.person) == .5                                                      # and what it had cost by then counts
    world(work)


def test_the_limit_for_a_day():
    async def work(w):
        b = await enter(w, day_usd=.54)
        await b.answer(text="One")
        status, got = await b.ask("POST", "/api/ask", {"text": "Two"})
        assert status == 409 and "today" in got["error"]
    world(work)


def test_what_a_question_costs_is_counted_outside():
    async def work(w):
        b = await enter(w, day_usd=30)
        assert (await b.answer(text="vanish"))["entries"][-1]["kind"] == "error" and w.site.shelf.spent(b.person) == .5
        t = await b.answer(text="greedy")                                                              # forty requests of its own
        assert t["entries"][-1]["text"] == "It reached the limit for one question." and len(w.asked) <= 11
        assert 5 <= w.site.shelf.spent(b.person) <= 5.5
        assert not list((w.c["run"] / "aipm-relay" / "open").iterdir())
        w.site.shelf.spent(b.person, 29.8 - w.site.shelf.spent(b.person))                              # twenty cents are left of the day
        t = await b.answer(text="greedy")
        assert t["entries"][-1]["text"] == "It reached the limit for one question." and len([1 for _, d in w.asked if d["messages"][0]["content"] == "greedy"]) <= 11
    world(work)


def test_when_nobody_says_what_it_cost_everything_counts():
    async def work(w):
        b = await enter(w)
        _, got = await b.ask("POST", "/api/ask", {"text": "slowly"})
        await asyncio.sleep(.3)
        assert w.site.shelf.spent(b.person) == 5 and (await b.ask("GET", "/api/me"))[1]["used"] == 0   # held back, and not shown as used
        w.site.jobs[(b.person, got["talk"])].cancel()
        await asyncio.sleep(.1)
        assert w.site.shelf.spent(b.person) == 5
    world(work)


def test_access_that_changes_counts_at_once():
    async def work(w):
        for change in (lambda b: w.people.edit(b.person, projects=["Shop"]), lambda b: w.people.renew(b.person), lambda b: w.people.remove(b.person)):
            b = await enter(w, projects=["Shop", "Secret"])
            async with w.http.get(w.url + "/api/events", headers={"Host": "pm.example.com", "Cookie": b.cookie}) as r:
                assert b"hello" in await r.content.readline() and await r.content.readline() == b"\n"
                _, got = await b.ask("POST", "/api/ask", {"text": "slowly"})
                await asyncio.sleep(.3)
                change(b)
                await asyncio.sleep(1.5)
                assert not w.site.jobs and not w.runner.busy
                w.site.tell(b.person, {"secret": 1})
                await asyncio.sleep(.1)
                news = r.content.read_nowait()
                if b.person in w.people.read() and w.people.read()[b.person]["projects"] == ["Shop"]:
                    assert b"because your access has changed" in news
                else:
                    assert news.endswith(b'data: {"out":true}\n\n') and b"secret" not in news and b"access has changed" not in news
    world(work)


def test_one_person_cannot_take_everything():
    async def work(w):
        b = await enter(w)
        first = await w.http.get(w.url + "/api/events", headers={"Host": "pm.example.com", "Cookie": b.cookie})
        more = [await w.http.get(w.url + "/api/events", headers={"Host": "pm.example.com", "Cookie": b.cookie}) for _ in range(20)]
        assert len(w.site.listeners[b.person]) == 20 and b"hello" in await asyncio.wait_for(first.read(), 5)
        for x in more:
            x.close()
        for _ in range(30):
            await b.ask("POST", "/api/enter", {"token": b.token})
        assert len(w.site.sessions.all) == 20 and (await b.ask("GET", "/api/me"))[0] == 200
        for _ in range(2):
            assert (await b.ask("POST", "/api/ask", {"text": "slowly"}))[0] == 200
        status, got = await b.ask("POST", "/api/ask", {"text": "slowly"})
        assert status == 409 and "still being answered" in got["error"]
    world(work)


def test_who_is_removed_leaves_nothing_behind():
    async def work(w):
        b, other = await enter(w), await enter(w, "Bob")
        await b.answer(text="PDF")
        await other.answer(text="PDF")
        w.people.remove(b.person)
        sweep = asyncio.ensure_future(w.site.sweep())
        await asyncio.sleep(.5)
        sweep.cancel()
        for root in (w.c["scratch"] / "work", w.c["scratch"] / "home", w.c["data"] / "web" / "shelf"):
            assert [x.name for x in root.iterdir()] == [other.person]
        assert w.people.gone() == []
    world(work)


def test_removing_a_conversation_removes_its_files():
    async def work(w):
        b = await enter(w)
        t = await b.answer(text="PDF")
        assert (await b.ask("DELETE", "/api/talk/" + t["id"], {}))[0] == 200
        me = (await b.ask("GET", "/api/me"))[1]
        assert me["files"] == [] and me["talks"] == [] and (await b.ask("GET", "/show/" + t["entries"][-1]["file"]["id"]))[0] == 404
        assert not list((w.c["scratch"] / "work").glob("*/" + t["id"])) and not list((w.c["scratch"] / "home").glob("*/" + t["id"]))
    world(work)


def test_the_news():
    async def work(w):
        b = await enter(w)
        async with w.http.get(w.url + "/api/events", headers={"Host": "pm.example.com", "Cookie": b.cookie}) as r:
            t = await b.answer(text="PDF")
            got = []
            while not (got and got[-1].get("talk", {}).get("busy") is False):
                line = await asyncio.wait_for(r.content.readline(), 5)
                if line.startswith(b"data: "):
                    got.append(json.loads(line[6:]))
        entries = []
        for m in got:                                                                                  # what a page puts together is what is kept
            if "entry" in m:
                assert m["at"] == len(entries)
                entries.append(m["entry"])
            elif "more" in m:
                entries[m["at"]]["text"] += m["more"]
        assert entries == t["entries"] and got[-1]["used"] == .02
    world(work)


def test_people_are_checked(tmp_path):
    p = People(tmp_path / "people.json")
    for name, projects, usd in (("", ["a"], None), ("A", [], None), ("A", ["../x"], None), ("A", "abc", None), ("A", ["a"], -1), ("A", ["a"], True)):
        with pytest.raises(No):
            p.add(name, projects, usd)
    x, token = p.add("A", ["a"])
    assert token.startswith("pm_") and token not in (tmp_path / "people.json").read_text() and os.stat(str(tmp_path / "people.json")).st_mode & 0o77 == 0
    assert p.whose(token)["id"] == x["id"] and p.whose("pm_") is None
    (tmp_path / "people.json").write_text("{broken")
    assert People(tmp_path / "people.json").whose(token) is None
    with pytest.raises(No):
        p.add("B", ["a"])


def test_a_full_disk_keeps_nobody_in(tmp_path, monkeypatch):
    p = People(tmp_path / "people.json")
    (a, _), (b, token) = p.add("A", ["a"]), p.add("B", ["a"])
    real = os.fsync

    def full(f):
        if os.fstat(f).st_ino != inode:
            raise OSError(errno.ENOSPC, "No space left on device")
        real(f)
    inode = os.stat(str(tmp_path / "people.json")).st_ino
    monkeypatch.setattr(os, "fsync", full)
    p.remove(a["id"])
    assert list(People(tmp_path / "people.json").read()) == [b["id"]] and People(tmp_path / "people.json").whose(token)
    with pytest.raises(OSError):
        keep(tmp_path / "new.json", {})


def test_results_have_a_limit(tmp_path, monkeypatch):
    monkeypatch.setattr("aipm.shelf.MOST", 100)
    s = Shelf(tmp_path)
    s.put("a" * 12, "t", "one.pdf", b"x" * 60)
    s.put("a" * 12, "t", "one.pdf", b"x" * 90)                                                         # a new version takes the place of the old one
    with pytest.raises(Full):
        s.put("a" * 12, "t", "two.pdf", b"x" * 20)
    s.put("b" * 12, "t", "two.pdf", b"x" * 20)


def test_the_title_of_a_page(tmp_path):
    s = Shelf(tmp_path)
    began = time.monotonic()
    assert s.put("a" * 12, "t", "my-page.html", b"<title" * 200000)["title"] == "My page" and time.monotonic() - began < .5
    assert s.put("a" * 12, "t", "b.html", b"<html><title lang=en>Fish &amp;\n chips</title>")["title"] == "Fish & chips"


def test_a_sign_in_ends(tmp_path):
    now = [1000.0]
    p = People(tmp_path / "people.json", lambda: now[0])
    s = Sessions(tmp_path / "sessions.json", p, 1, lambda: now[0])
    x, token = p.add("A", ["a"])
    session = s.enter(token, "one")
    assert s.who(session)["id"] == x["id"] and Sessions(tmp_path / "sessions.json", p, 1, lambda: now[0]).who(session)
    now[0] += 86401
    assert s.who(session) is None
    for _ in range(6):
        s.enter("pm_" + "x" * 43, "two")
    with pytest.raises(No):
        s.enter(token, "two")
    assert s.enter(token, "one")


GOOD = {"model": "claude-opus-5-6", "max_tokens": 1000, "messages": [{"role": "user", "content": [{"type": "image", "source": {"type": "base64", "data": "x"}}]}], "tools": [{"name": "Bash", "input_schema": {}}]}


def said(*blocks, role="user", **more):
    return dict(GOOD, messages=GOOD["messages"] + [dict({"role": role, "content": list(blocks)}, **more)])


# What Claude Code really sends, taken down from version 2.1.358.
REAL = dict(GOOD, stream=True, metadata={"user_id": "{}"}, thinking={"type": "adaptive", "display": "updates"}, context_management={"edits": [{"type": "clear_thinking_20251015", "keep": "all"}]}, output_config={"effort": "medium"},
            system=[{"type": "text", "text": "a", "cache_control": {"type": "ephemeral"}}], tools=[{"name": "Read", "description": "a", "input_schema": {}}, {"name": "DeferredToolPlaceholder", "description": "a", "input_schema": {}, "defer_loading": True}],
            messages=[{"role": "user", "content": [{"type": "text", "text": "a"}]}, {"role": "system", "content": "b", "output_config": {"effort": "medium"}}, {"role": "assistant", "content": [{"type": "thinking", "thinking": "", "signature": "x"}, {"type": "tool_use", "id": "1", "name": "Read", "input": {"source": {"type": "url"}}}]},
                      {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "1", "is_error": False, "content": [{"type": "image", "source": {"type": "base64", "data": "x"}}]}]},
                      {"role": "system", "content": [{"type": "text", "text": "c", "cache_control": {"type": "ephemeral"}}, {"type": "tool_removal", "tool": {"type": "tool_reference", "name": "Read"}}]}])


@pytest.mark.parametrize("bad", [
    dict(GOOD, model="claude-fable-5-2"), dict(GOOD, mcp_servers=[{"url": "https://evil.example.com"}]), dict(GOOD, tools=[{"type": "web_fetch_20260318", "name": "web_fetch"}]), dict(GOOD, container="x"), dict(GOOD, speed="fast"),
    dict(GOOD, fallbacks="default"), dict(GOOD, inference_geo="us"), dict(GOOD, thread="x"), dict(GOOD, context_management={"edits": [{"type": "compact_20260112"}]}), dict(GOOD, tools=[{"name": "x", "url": "https://evil.example.com"}]),
    said({"type": "image", "source": {"type": "url", "url": "https://evil.example.com/?x"}}), said({"type": "tool_result", "content": [{"type": "document", "source": {"type": "file", "file_id": "f"}}]}),
    said({"type": "document", "source": {"type": "content", "content": [{"type": "image", "source": {"type": "url", "url": "https://evil.example.com"}}]}}), said({"type": "container_upload", "file_id": "f"}), said({"type": "image"}), said("text"),
    said({"type": "tool_addition", "tool": {"type": "tool_definition", "definition": {"type": "web_fetch_20260318", "name": "web_fetch"}}}, role="system"),
    said({"type": "tool_addition", "tool": {"type": "tool_definition", "definition": {"name": "mine", "input_schema": {}}}}, role="system"), said({"type": "server_tool_use", "name": "web_fetch"}, role="assistant"), said(role="user", tools=[]),
    dict(GOOD, messages="x"), dict(GOOD, tools={"type": "web_fetch_20260318"}), [], "x", None])
def test_what_the_relay_refuses(bad):
    with pytest.raises(relay.Refused):
        relay.check(json.dumps(bad), {"claude-opus-5-6"})


def test_the_relay_lets_claude_code_through():
    assert relay.check(json.dumps(REAL), {"claude-opus-5-6"}) == REAL


def test_what_a_request_costs():
    used = {"input_tokens": 1000000, "cache_creation_input_tokens": 1000000, "cache_creation": {"ephemeral_1h_input_tokens": 1000000}, "cache_read_input_tokens": 1000000, "output_tokens": 1000000}
    assert relay.cost("claude-opus-5-6", used) == pytest.approx(4 + 8 + .2 + 20) and relay.cost("claude-opus-5-6", dict(used, cache_creation=None)) == pytest.approx(4 + 5 + .2 + 20)
    assert relay.cost("claude-haiku-5-5", {"input_tokens": 100000, "output_tokens": 1000}) == pytest.approx(.0105) and relay.cost("claude-haiku-5-5", {"input_tokens": 100001, "output_tokens": 1000}) == pytest.approx(.0525, rel=1e-3)
    assert relay.cost("claude-new-9", {"output_tokens": 1000000}) == 50
    assert relay.guess({"messages": [{"role": "user", "content": [{"type": "image", "source": {"type": "base64", "data": "x" * 3000000}}]}]}) < 6000


def test_the_relay_passes_on_only_what_it_should():
    async def main(root):
        got, hold = [], asyncio.Event()

        async def model(request):
            got.append((request.path_qs, dict(request.headers), await request.read()))
            r = web.StreamResponse(headers={"content-type": "text/event-stream", "set-cookie": "a=b"})
            await r.prepare(request)
            await r.write(b'data: {"type":"message_start","message":{"usage":{"input_tokens":25000}}}\n\n')
            if b"wait" in got[-1][2]:
                await hold.wait()
            await r.write(b'data: {"type":"message_delta","usage":{"output_tokens":100}}\n\n')
            return r
        up = web.Application()
        up.router.add_route("*", "/{x:.*}", model)
        one = web.AppRunner(up, shutdown_timeout=.1)
        await one.setup()
        t = web.TCPSite(one, "127.0.0.1", 0)
        await t.start()
        (root / "aipm-relay").mkdir()
        shared = []
        stop = await relay.serve({"run": root, "model": "claude-opus-5-6", "question_usd": 5}, shared.append, lambda: "the real one", "http://127.0.0.1:%d" % t._server.sockets[0].getsockname()[1])

        async def open_(usd):
            r, w = await asyncio.open_unix_connection(str(root / "aipm-relay" / "relay.sock"))
            w.write(json.dumps({"usd": usd}).encode() + b"\n")
            return r, w, json.loads(await r.readline())["socket"]

        async def close(r, w):
            w.write(b"\n")
            return json.loads(await r.readline())
        try:
            r, w, path = await open_(100)
            assert [str(x) for x in shared] == [str(root / "aipm-relay" / "relay.sock"), path]
            async with ClientSession(connector=UnixConnector(path)) as http:
                async def ask(d, path="/v1/messages?beta=true", **more):
                    async with http.post("http://x" + path, headers={"x-api-key": "a guess", "authorization": "Bearer b", "anthropic-beta": "effort-2025-11-24, inline-tools-2026-09-15,mcp-client-2026-09-15"}, **dict({"json": d}, **more)) as a:
                        return a.status, await a.text(), a.headers
                status, text, headers = await ask(GOOD)
                assert status == 200 and text.count("data: ") == 2 and "set-cookie" not in headers
                to, sent, body = got.pop()
                assert to == "/v1/messages?beta=true" and sent["x-api-key"] == "the real one" and "authorization" not in {k.lower() for k in sent} and sent["anthropic-beta"] == "effort-2025-11-24" and json.loads(body) == GOOD
                # The same key twice: what is checked is what is sent.
                raw = json.dumps(GOOD)[:-1] + ', "tools": [{"type": "web_fetch_20260318"}], "tools": []}'
                assert (await ask(None, json=None, data=raw))[0] == 200 and b"web_fetch" not in got.pop()[2]
                assert (await ask(said({"type": "server_tool_use"})))[0] == 400 and (await ask(GOOD, "/v1/files"))[0] == 404 and (await ask(GOOD, "/v1/messages/batches"))[0] == 404 and not got
                assert (await ask(dict(GOOD, max_tokens=None)))[0] == 400 and not got
            end = await close(r, w)
            assert end == {"usd": pytest.approx(2 * (.1 + .002)), "over": False} and not os.path.exists(path)

            r, w, path = await open_(3)
            async with ClientSession(connector=UnixConnector(path)) as http:
                async def ask(d):
                    async with http.post("http://x/v1/messages", json=d) as a:
                        return a.status, await a.text()
                slow = [asyncio.ensure_future(ask(dict(GOOD, max_tokens=128000, metadata={"user_id": "wait"})))]
                await asyncio.sleep(.2)
                status, text = await ask(dict(GOOD, max_tokens=128000))                                # only as long as there is money for
                assert status == 200 and 15000 < json.loads(got.pop()[2])["max_tokens"] < 25000
                end = await close(r, w)                                                                # it ends while an answer is on its way
                assert .1 < end["usd"] < .4
                assert isinstance((await asyncio.gather(*slow, return_exceptions=True))[0], Exception)

            r, w, path = await open_(.01)
            async with ClientSession(connector=UnixConnector(path)) as http:
                async with http.post("http://x/v1/messages", json=dict(GOOD, messages=[{"role": "user", "content": "x" * 9000}])) as a:
                    assert a.status == 400 and "limit for one question" in await a.text()
            assert (await close(r, w)) == {"usd": 0, "over": True}
        finally:
            hold.set()
            await stop()
            await one.cleanup()
    with tempfile.TemporaryDirectory(prefix="pm", dir="/tmp") as root:
        asyncio.run(main(Path(root)))


def test_what_is_told_about_the_steps():
    def line(name, d):
        return told(json.dumps({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": name, "input": d}]}}))[0]["step"]["text"]
    assert line("Grep", {"pattern": "login", "path": "/projects/Shop"}) == "login in Shop"
    assert line("Bash", {"command": "ls", "description": "Look around"}) == "Look around"
    assert told("not json") == [] and told("[1]") == [] and told('{"type":"assistant","parent_tool_use_id":"x","message":{"content":[]}}') == []
    assert told('{"type":"result","subtype":"error_max_budget_usd","is_error":true,"total_cost_usd":5}')[0]["result"] == {"error": "It reached the limit for one question."}


def test_only_ordinary_files_are_collected(tmp_path):
    out = tmp_path / "out"
    out.mkdir()
    (out / "a.pdf").write_text("a")
    (out / ".hidden.pdf").write_text("a")
    (out / "run.sh").write_text("a")
    (out / "twice.pdf").write_text("a")
    os.link(str(out / "twice.pdf"), str(tmp_path / "other"))
    os.mkfifo(str(out / "pipe.pdf"))
    (out / "folder.pdf").mkdir()
    sent = {}
    assert [n for n, _, _ in collect(tmp_path, sent)] == ["a.pdf"] and list(collect(tmp_path, sent)) == []
    (tmp_path / "real").mkdir()
    (tmp_path / "real/b.pdf").write_text("b")
    out.rename(tmp_path / "was")
    out.symlink_to(tmp_path / "real")
    assert list(collect(tmp_path, {})) == []


def test_requests_to_the_runner_are_no_paths():
    async def work(w):
        good = {"person": "a" * 12, "talk": "b" * 16, "session": "11111111-1111-4111-8111-111111111111", "text": "x", "projects": ["Shop"]}
        w.runner.folders(good)
        for bad in ({"person": "../../x"}, {"talk": "../b"}, {"session": "x"}, {"projects": ["../Secret"]}, {"projects": []}, {"text": " "}):
            with pytest.raises(Exception) as e:
                w.runner.folders(dict(good, **bad))
            assert type(e.value).__name__ == "Trouble"
    world(work)


@pytest.mark.parametrize("bad", [{"address": "http://a.example.com"}, {"model": "gpt"}, {"effort": "huge"}, {"projects": [{"name": "../x", "repo": "a/b"}]}, {"projects": [{"name": "a", "repo": "a"}]}, {"projects": [{"name": "a", "repo": "a/b"}, {"name": "A", "repo": "a/c"}]},
                                 {"question_usd": 0}, {"day_usd": True}, {"colour": 1}, {"projects": [{"name": "a", "repo": "a/b", "branch": "--upload-pack=x"}]}])
def test_the_settings_are_checked(bad):
    with pytest.raises(config.Problem):
        config.complete(dict({"address": "https://pm.example.com"}, **bad))


def test_the_example_can_be_used():
    c = config.load(Path(__file__).resolve().parent.parent / "aipm" / "deploy" / "aipm.example.yaml")
    assert c["projects"] and re.match("https://", c["address"]) and keeper.newest(c, "Nothing") is None
