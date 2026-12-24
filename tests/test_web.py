import asyncio
import fcntl
import json
import os
import re
import ssl
import sys
import threading
import time
from pathlib import Path

import pytest
from aiohttp import ClientSession, CookieJar, TCPConnector, WSMsgType, WSServerHandshakeError, web

from pandemonium import config, hub, tls
from pandemonium.auth import Gate, Slow
from pandemonium.diary import Diary
from pandemonium.parts import Part
from pandemonium.web import Console, Memory
from tests.test_hub import FAKE, until

RIGHT = "the right one"


class Site:
    pass


def site(tmp_path, work):
    async def main():
        s = Site()
        c = config.complete({"machines": [{"id": "a"}], "data": str(tmp_path)})
        s.hub = hub.Hub(c)
        for x in s.hub.links.values():
            x.command = lambda size: [sys.executable, "-c", FAKE % size]
        s.gate = Gate(tmp_path / "devices.json", "demo", 30, lambda user, password: user == "demo" and password == RIGHT)
        crt, key, authority = tls.ensure(tmp_path / "tls")
        s.console = Console(s.hub, s.gate, Memory(tmp_path / "state.json"), {"localhost", "127.0.0.1"}, authority)
        runner = web.AppRunner(s.console.app(), shutdown_timeout=.2)
        await runner.setup()
        t = web.TCPSite(runner, "127.0.0.1", 0, ssl_context=tls.context(crt, key))
        await t.start()
        port = t._server.sockets[0].getsockname()[1]
        s.url = "https://localhost:%d" % port
        s.origin = {"Origin": s.url}
        s.hub.start()
        trust = ssl.create_default_context(cafile=str(authority))          # the certificate is checked for real
        try:
            async with ClientSession(connector=TCPConnector(ssl=trust), cookie_jar=CookieJar()) as s.http:
                await until(lambda: s.hub.links["a"].up)
                await asyncio.wait_for(work(s), 20)
        finally:
            await s.hub.stop()
            await runner.cleanup()
    asyncio.run(main())


async def enter(s, password=RIGHT, user="demo", **more):
    async with s.http.post(s.url + "/api/login", json={"user": user, "password": password, "device": "Laptop"}, headers=dict(s.origin, **more)) as r:
        return r.status, r.headers.get("Set-Cookie", ""), await r.text()


def test_nothing_without_signing_in(tmp_path):
    async def work(s):
        for method, path in (("GET", "/api/me"), ("POST", "/api/do"), ("POST", "/api/logout"), ("GET", "/app.zip")):
            async with s.http.request(method, s.url + path, headers=s.origin, json={"do": "state"}) as r:
                assert r.status == 401, path
        for path in ("/ws", "/ws/terminal?machine=a&session=s1"):
            with pytest.raises(WSServerHandshakeError) as e:
                await s.http.ws_connect(s.url + path, headers=s.origin)
            assert e.value.status == 401
        async with s.http.get(s.url + "/web/../config.example.yaml") as r:
            assert r.status == 404
    site(tmp_path, work)


def test_sign_in_work_and_sign_out(tmp_path):
    async def work(s):
        assert (await enter(s, "wrong"))[0] == 401 and (await enter(s, user="root"))[0] == 401
        status, cookie, _ = await enter(s)
        assert status == 200 and all(x in cookie for x in ("HttpOnly", "Secure", "SameSite=Strict", "__Host-"))
        assert RIGHT not in (tmp_path / "devices.json").read_text()
        ws = await s.http.ws_connect(s.url + "/ws", headers=s.origin)
        hello = await ws.receive_json()
        state = await ws.receive_json()
        assert hello["hello"]["user"] == "demo" and state["state"]["sessions"][0]["id"] == "s1"
        await ws.send_json({"id": 1, "do": "watch", "machine": "a", "session": "s1"})
        await ws.send_json({"id": 2, "do": "remember", "key": "draft:s1", "value": "half a thought"})
        await ws.send_json({"id": 3, "do": "send", "machine": "nowhere", "session": "s1", "text": "x"})
        await ws.send_json({"id": 4, "do": "die"})
        got = {}
        while len(got) < 4:
            m = await ws.receive_json()
            if "re" in m:
                got[m["re"]] = m
        assert got[1]["ok"]["entries"][0]["text"] == "watch" and "no such machine" in got[3]["error"] and "no such request" in got[4]["error"]
        assert json.loads((tmp_path / "state.json").read_text()) == {"draft:s1": "half a thought"}
        async with s.http.post(s.url + "/api/logout", headers=s.origin) as r:
            assert r.status == 200
        while True:
            m = await asyncio.wait_for(ws.receive(), 6)
            if m.type != WSMsgType.TEXT:
                break
        assert (m.type, m.data) == (WSMsgType.CLOSE, 4401)
    site(tmp_path, work)


def test_other_sites_are_kept_out(tmp_path):
    async def work(s):
        await enter(s)
        evil = {"Origin": "https://evil.example.com"}
        async with s.http.post(s.url + "/api/do", headers=evil, json={"do": "state"}) as r:
            assert r.status == 403
        for headers in (evil, {}):
            with pytest.raises(WSServerHandshakeError) as e:
                await s.http.ws_connect(s.url + "/ws", headers=headers)
            assert e.value.status == 403
        async with s.http.get(s.url + "/", headers={"Host": "evil.example.com"}) as r:
            assert r.status == 403
        async with s.http.get(s.url + "/") as r:
            assert "script-src" not in r.headers["Content-Security-Policy"] and r.headers["X-Frame-Options"] == "DENY"
    site(tmp_path, work)


def test_a_key_for_scripts(tmp_path):
    async def work(s):
        key = {"Authorization": "Bearer " + s.gate.add("backup", kind="key")}
        async with s.http.post(s.url + "/api/do", headers=key, json={"do": "read", "machine": "a", "session": "s1"}) as r:
            assert (await r.json())["ok"]["entries"]
        async with s.http.post(s.url + "/api/do", headers=key, json={"do": "stop", "machine": "zzz"}) as r:
            assert r.status == 409
        token = await s.gate.enter("demo", RIGHT, "x", "192.0.2.1")
        async with s.http.post(s.url + "/api/do", headers={"Authorization": "Bearer " + token}, json={"do": "state"}) as r:
            assert r.status == 401, "a browser's token is good only as a cookie"
    site(tmp_path, work)


def test_wrong_passwords_slow_down(tmp_path):
    now, asked = [1000.0], []

    async def main():
        g = Gate(tmp_path / "d.json", "demo", 30, lambda u, p: asked.append(p) or p == RIGHT, lambda: now[0])
        for _ in range(4):
            assert await g.enter("demo", "wrong", "", "192.0.2.1") is None
        with pytest.raises(Slow):
            await g.enter("demo", RIGHT, "", "192.0.2.1")
        assert len(asked) == 4 and await g.enter("demo", RIGHT, "", "192.0.2.2"), "another computer is not held up"
        now[0] += 3
        token = await g.enter("demo", RIGHT, "", "192.0.2.1")
        assert g.who(token) and not g.who(token + "x") and not g.who("")
        now[0] += 31 * 86400
        assert not g.who(token) and not g.list()
        for i in range(21):
            await g.enter("demo", "wrong", "", "198.51.100.%d" % i)
        with pytest.raises(Slow):
            await g.enter("demo", RIGHT, "", "198.51.100.3")
        assert await g.enter("demo", RIGHT, "", "192.0.2.77"), "nobody can lock you out from another computer"
    asyncio.run(main())


def test_a_key_made_while_the_console_runs(tmp_path):
    running, now = Gate(tmp_path / "d.json", "demo"), []
    laptop = running.add("laptop")
    key = Gate(tmp_path / "d.json", "demo").add("backup", kind="key")
    assert running.who(key)["name"] == "backup"
    other = Gate(tmp_path / "d.json", "demo").add("another", kind="key")
    os.utime(tmp_path / "d.json", ns=(1, 1))
    running.save()
    assert Gate(tmp_path / "d.json", "demo").who(other), "saving must not erase it"
    assert running.remove(running.who(laptop)["id"]) and not running.who(laptop) and not Gate(tmp_path / "d.json", "demo").who(laptop)


def test_an_open_connection_ends_with_the_sign_in(tmp_path):
    async def work(s):
        token = s.gate.add("laptop")
        device = s.gate.who(token)
        device["since"] = time.time() - 30 * 86400 + 1.2
        async with s.http.ws_connect(s.url + "/ws", headers={"Origin": s.url, "Cookie": "__Host-pandemonium=" + token}) as ws:
            while True:
                m = await asyncio.wait_for(ws.receive(), 6)
                if m.type != WSMsgType.TEXT:
                    break
            assert (m.type, m.data) == (WSMsgType.CLOSE, 4401)       # ws.close_code may say 1006 when the line closes before our reply
    site(tmp_path, work)


def test_the_certificate_stays_and_grows(tmp_path):
    crt, key, authority = tls.ensure(tmp_path, ["console.example.com"])
    first, ca = crt.read_bytes(), authority.read_bytes()
    tls.ensure(tmp_path, ["console.example.com"])
    assert crt.read_bytes() == first and (key.stat().st_mode & 0o777) == 0o600
    tls.ensure(tmp_path, ["console.example.com", "192.168." + "9.9"])
    assert crt.read_bytes() != first and authority.read_bytes() == ca, "a new private address keeps the authority"
    tls.ensure(tmp_path, ["other.example.net"])
    assert authority.read_bytes() != ca


def test_a_real_wrong_password():
    from pandemonium.auth import check_password
    started = time.time()
    assert check_password("nobody-by-this-name", "wrong") is False and time.time() - started < 15


def test_the_password_is_handed_over_before_the_check(monkeypatch):
    """The checkpw service never asks for it, so a console that waits to be asked refuses everybody."""
    from pandemonium import auth

    class Pam:
        def __init__(self):
            self.item = None
            for name in ("pam_start", "pam_acct_mgmt", "pam_end"):
                setattr(self, name, self.fine())
            self.pam_set_item, self.pam_authenticate = self.fine(), self.fine()
            self.pam_set_item = type("F", (), {"__call__": lambda _, h, kind, value: setattr(self, "item", (kind, value)) or 0})()
            self.pam_authenticate = type("F", (), {"__call__": lambda _, h, flags: 0 if self.item == (6, b"right") else 9})()

        @staticmethod
        def fine():
            return type("F", (), {"__call__": lambda _, *a: 0})()
    monkeypatch.setattr(auth, "library", Pam)
    assert auth.check_password("demo", "right") is True and auth.check_password("demo", "wrong") is False


def test_what_keys_may_do_and_the_log(tmp_path):
    async def work(s):
        await enter(s)

        async def do(key=None, /, **d):
            async with s.http.post(s.url + "/api/do", json=d, headers=dict(s.origin, **({"Authorization": "Bearer " + key} if key else {}))) as r:
                return await r.json()
        look, work_, all_ = [(await do(do="add_key", name="A " + may, may=may))["ok"]["key"] for may in ("look", "work", "all")]
        assert "may do" in (await do(do="add_key", name="x", may="root"))["error"]
        no = {"error": "This key may not do that."}
        for key, fine, refused in ((look, ("state", "brief", "log"), ("send", "start", "answer", "stop")), (work_, ("state", "send", "start"), ("answer", "takeover")), (all_, ("answer", "takeover"), ())):
            for what in fine:
                assert "ok" in await do(key, do=what, machine="a", session="s1", ask="q", option=0), what
            for what in refused + ("devices", "add_key", "sign_off", "sign_out", "sign_in", "add_profile", "remember", "door_shut", "pass_open", "revive_open", "revive_drop", "handover_write", "handover_get", "lessons_set", "lesson_drop",
                                   "patrol_hush", "patrol_set", "path_set", "path_change"):
                assert await do(key, do=what, machine="a", session="s1", name="x", may="all") == no, what
        for more in ({"do": "start", "mode": "all"}, {"do": "start", "mode": "bypassPermissions"}, {"do": "reopen", "mode": "bypassPermissions"}, {"do": "fork", "mode": ["all"]}, {"do": "start", "direct": "here"},
                     {"do": "key", "key": "enter"}, {"do": "key", "key": "down"}, {"do": "key"}, {"do": "send", "text": " !rm x"}, {"do": "start", "text": "!rm x"},
                     {"do": "send", "text": "\x01\n\u200b!rm x"}, {"do": "reopen", "text": "\uff01rm x"}):
            assert await do(work_, machine="a", session="s1", **more) == no, more
        assert "ok" in await do(work_, do="key", key="escape", machine="a", session="s1")
        async with s.http.post(s.url + "/api/paste?machine=a", data=b"x", headers=dict(s.origin, Authorization="Bearer " + look)) as r:
            assert r.status == 403
        with pytest.raises(WSServerHandshakeError) as e:
            await s.http.ws_connect(s.url + "/ws/terminal?machine=a&session=s1", headers=dict(s.origin, Authorization="Bearer " + work_))
        assert e.value.status == 403
        await do(do="answer", machine="a", session="s1", ask="q", option=1)
        await do(do="send", machine="a", session="s1", text="a private thought")
        await do(do="stop", machine="nowhere", session="s1")
        notes = (await do(do="log"))["ok"]["notes"]
        last = notes[-3:]
        assert (last[0]["by"], last[0]["who"], last[0]["title"], last[0]["note"]) == ("you", "Laptop", "Fix the cart", "Do you want to proceed? make test: No")
        assert "private" not in json.dumps(notes) and "no such machine" in last[2]["error"] and [n["who"] for n in notes if n["by"] == "key" and n["do"] == "answer"] == ["A all"]
        assert not any(look in f.read_text() for f in (tmp_path / "log").iterdir())
    site(tmp_path, work)


def test_who_may_use_patrol_and_pathfinders():
    from pandemonium.web import allowed
    key = lambda may, what, **d: allowed({"kind": "key", "may": may}, dict({"do": what}, **d))
    everything = {"patrol": "look", "path_get": "look", "patrol_nudge": "work", "path_send": "work", "path_show": "work", "path_away": "work", "patrol_hush": "", "patrol_set": "", "path_set": "", "path_change": "", "mission_new": "all"}
    levels = ["brief", "house", "look", "work", "all"]
    for what, least in everything.items():
        for may in levels:
            assert key(may, what) == bool(least and levels.index(may) >= levels.index(least)), (may, what)
        assert allowed({"kind": "device"}, {"do": what})
    assert not key("work", "path_send", text="! rm x") and not key("work", "path_send", mode="all") and not key("work", "path_send", direct="all")


def test_the_log_knows_a_route_by_its_session(tmp_path):
    async def work(s):
        await enter(s)
        class Paths:
            all = {"p1": {"title": "Cart", "machine": "a", "session": "s1"}}
            seen = []

            async def show(self, d, you=True):
                self.seen.append(d)
                return {}
        s.console.pathfinder = Paths()
        for path, fine in (("p1", True), (["p1"], False), ("x" * 400, False)):
            async with s.http.post(s.url + "/api/do", json={"do": "path_show", "path": path}, headers=s.origin) as r:
                assert ("ok" in await r.json()) == fine
        n = s.hub.log.read()[-1]
        assert (n["do"], n["title"], n["machine"], n["session"]) == ("path_show", "Cart", "a", "s1") and len(Paths.seen) == 1
    site(tmp_path, work)


def test_a_key_that_only_asks_what_needs_you(tmp_path):
    async def work(s):
        await enter(s)
        async with s.http.post(s.url + "/api/do", json={"do": "add_key", "name": "Siri", "may": "brief"}, headers=s.origin) as r:
            key = {"Authorization": "Bearer " + (await r.json())["ok"]["key"]}
        async with ClientSession(connector=TCPConnector(ssl=False)) as phone:
            async with phone.get(s.url + "/api/brief", headers=key) as r:
                assert r.status == 200 and r.content_type == "text/plain" and "working" in await r.text()
            async with phone.get(s.url + "/api/brief") as r:
                assert r.status == 401
            for what in ("state", "read", "brief", "log", "send"):
                async with phone.post(s.url + "/api/do", json={"do": what, "machine": "a", "session": "s1"}, headers=dict(s.origin, **key)) as r:
                    assert r.status == 403, what
            for path in ("/api/me", "/ws", "/ws/terminal?machine=a&session=s1"):
                async with phone.get(s.url + path, headers=dict(s.origin, **key)) as r:
                    assert r.status == 403, path
            async with phone.get(s.url + "/sw.js") as r:
                assert r.status == 200 and "javascript" in r.headers["Content-Type"]
    site(tmp_path, work)


def test_pages_make_no_html_of_text():
    """What agents say becomes text nodes. Nothing in the pages can turn a string into elements."""
    for f in sorted((Path(__file__).parent.parent / "web" / "js").glob("*.js")):
        assert not re.search(r"innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|srcdoc|\beval\(|new Function", f.read_text()), f.name


def full(*_, **__):
    raise OSError(28, "No space left on device")


def test_a_full_disk_locks_nobody_out(tmp_path, monkeypatch):
    now = [1000000.0]
    g = Gate(tmp_path / "devices.json", "you", 30, lambda u, p: p == "right", clock=lambda: now[0])
    old = g.add("Laptop")
    key = g.add("Script", kind="key", may="house")
    monkeypatch.setattr("pandemonium.auth.json.dump", full)
    now[0] += 5000                                                  # long enough to write down when it was seen last
    assert g.who(old)["name"] == "Laptop" and g.who(key)["may"] == "house" and g.who(old)
    assert g.who(asyncio.run(g.enter("you", "right", "Phone", "192.0.2.1")))["name"] == "Phone"
    token, new = g.prove({"id": "p1", "name": "Phone"}, "Phone", "192.0.2.1")
    assert new and g.who(token, door="outside")
    again, new = g.prove({"id": "p1", "name": "Phone"}, "Phone", "192.0.2.1", token)
    assert not new and g.who(again, door="outside") and not g.who(token, door="outside")
    with pytest.raises(OSError):                                    # but a key that is gone after a restart is not made
        g.add("Other", kind="key", may="all")
    assert "Other" not in [d["name"] for d in g.devices.values()]


def test_who_comes_from_outside_is_never_written_down_as_somebody_at_home(tmp_path, monkeypatch):
    f = tmp_path / "devices.json"
    g, write, count = Gate(f, "you"), Gate.save, []

    def once(self):
        count.append(1)
        if len(count) > 1:
            full()
        write(self)
    monkeypatch.setattr(Gate, "save", once)
    token, new = g.prove({"id": "p1", "name": "Phone"}, "Phone", "192.0.2.1")
    after = Gate(f, "you")                                          # the disk was full from then on, and the console starts again
    assert new["door"] == "outside" and not after.who(token) and after.who(token, door="outside")["pass"] == "p1"


def test_who_was_signed_out_stays_out_as_soon_as_there_is_room(tmp_path, monkeypatch):
    f = tmp_path / "devices.json"
    g = Gate(f, "you")
    key, phone = g.add("Script", kind="key", may="all"), g.prove({"id": "p1", "name": "Phone"}, "Phone", "192.0.2.1")[0]
    with monkeypatch.context() as m:
        m.setattr("pandemonium.auth.json.dump", full)
        for change in (lambda: g.remove(g.who(key)["id"]), g.expire, g.again):
            with pytest.raises(OSError):
                change()
        assert not g.who(key) and not g.who(phone, door="outside") and Gate(f, "you").who(key)      # the file does not know yet
    g.again()
    assert not Gate(f, "you").who(key) and not Gate(f, "you").who(phone, door="outside")
    other = Gate(f, "you")                                          # another process has read the file ...
    late = g.add("Late", kind="key")
    other.merge()
    assert g.remove(g.who(late)["id"])
    other.save()                                                    # ... and writes back what it had read
    assert Gate(f, "you").who(late)
    g.again()
    assert not Gate(f, "you").who(late) and not g.who(late)
    phone = g.prove({"id": "p1", "name": "Phone"}, "Phone", "192.0.2.1")[0]
    other = Gate(f, "you")
    g.expire()
    other.version = f.stat().st_mtime_ns                            # it has not seen the change
    other.save()
    assert Gate(f, "you").who(phone, door="outside")
    g.again()
    assert not Gate(f, "you").who(phone, door="outside"), "the passkey is asked for again, also after a restart"
    was = f.stat().st_mtime_ns
    g.again()
    assert f.stat().st_mtime_ns == was, "nothing to write, so nothing is written"


def test_two_programs_that_write_at_once_lose_nothing(tmp_path):
    f, bad = tmp_path / "devices.json", []

    def work(n):
        try:
            for i in range(15):
                Gate(f, "you").add("%d %d" % (n, i), kind="key")
        except OSError as e:
            bad.append(e)
    some = [threading.Thread(target=work, args=(n,)) for n in range(4)]
    [t.start() for t in some], [t.join() for t in some]
    assert not bad and len(Gate(f, "you").devices) == 60
    for text in ("[]", "null", "{", '{"a": 1, "b": null, "c": {}}'):
        f.write_text(text)
        g = Gate(f, "you")                                          # damaged by hand: nobody is signed in, and it starts
        g.again()
        assert g.devices == {} and g.list() == []


def test_a_program_that_holds_the_list_does_not_hold_the_console(tmp_path):
    g = Gate(tmp_path / "devices.json", "you")
    old = g.add("Laptop")
    with open(tmp_path / "devices.lock") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        t = time.perf_counter()
        new = g.add("Phone")
        with pytest.raises(OSError):
            g.again()
        assert time.perf_counter() - t < 3 and g.who(new) and not Gate(tmp_path / "devices.json", "you").who(new)
    g.again()
    assert Gate(tmp_path / "devices.json", "you").who(new) and g.who(old)


def test_a_line_that_cannot_be_written_stops_nothing(tmp_path, monkeypatch):
    d = Diary(tmp_path / "log", 5)
    with monkeypatch.context() as m:
        m.setattr("pandemonium.diary.os.open", full)
        assert d.put(do="door_shut")["do"] == "door_shut" and d.read() == []
    d.put(title="half \ud800 of it")
    assert d.read()[-1]["title"] == "half ? of it"


def test_half_a_character_does_not_blank_the_page(tmp_path):
    async def work(s):
        await enter(s)
        s.hub.extra = type("Odd", (Part,), {"state": lambda self: {"odd": "a\ud800b"}})()
        s.hub.parts.append(s.hub.extra)
        async with s.http.ws_connect(s.url + "/ws", headers=s.origin) as ws:
            await ws.send_str('{"id": 1, "do": "ping", "text": "x\\ud800"}')
            seen = []
            while not any(m.get("re") == 1 for m in seen) or not any(m.get("state") for m in seen):
                seen.append(await ws.receive_json(timeout=5))
            assert next(m["state"]["odd"] for m in seen if m.get("state")) == "a?b"
    site(tmp_path, work)
