import asyncio
import hashlib
import json
import logging
import os
from contextlib import asynccontextmanager

import pytest
from aiohttp import ClientSession, WSServerHandshakeError, web
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding, rsa

from pandemonium import config, hub
from pandemonium.auth import HOURS, Gate, Slow
from pandemonium.hub import Trouble
from pandemonium.outside import No, Outside, b64, public
from pandemonium.web import COOKIE, Console, Few, Memory, takes

HERE = "https://console.example.org"


class Phone:
    """A device with one passkey."""

    def __init__(self, kind=-7, name="console.example.org", origin=HERE):
        self.key = {-7: lambda: ec.generate_private_key(ec.SECP256R1()), -8: ed25519.Ed25519PrivateKey.generate, -257: lambda: rsa.generate_private_key(65537, 2048)}[kind]()
        self.kind, self.name, self.origin, self.id, self.count, self.flags = kind, name, origin, os.urandom(20), 0, 5

    def device(self, more=b"", flags=0):
        return hashlib.sha256(self.name.encode()).digest() + bytes([self.flags | flags]) + self.count.to_bytes(4, "big") + more

    def client(self, question, what, **more):
        return json.dumps(dict({"type": "webauthn." + what, "challenge": question, "origin": self.origin, "crossOrigin": False}, **more)).encode()

    def make(self, options, token, **more):
        key = self.key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
        return dict({"invitation": token, "id": b64(self.id), "client": b64(self.client(options["challenge"], "create")), "device": b64(self.device(bytes(16) + len(self.id).to_bytes(2, "big") + self.id + b"key", 64)),
                     "key": b64(key), "kind": self.kind, "name": "Phone"}, **more)

    def sign(self, words):
        return {-7: lambda: self.key.sign(words, ec.ECDSA(hashes.SHA256())), -8: lambda: self.key.sign(words), -257: lambda: self.key.sign(words, padding.PKCS1v15(), hashes.SHA256())}[self.kind]()

    def use(self, options, **more):
        client, device = self.client(options["challenge"], "get", **more), self.device()
        return {"id": b64(self.id), "client": b64(client), "device": b64(device), "signature": b64(self.sign(device + hashlib.sha256(client).digest())), "name": "Phone"}


def door(tmp_path, now=None):
    now = now or [1000000]
    return Outside(tmp_path / "passkeys.json", HERE, lambda: now[0]), now


def token(o):
    return o.invite()["link"].split("#pass=")[1]


def known(o, phone):
    t = token(o)
    return o.add(phone.make(o.options(t), t), "192.0.2.1")


@pytest.mark.parametrize("kind", [-7, -8, -257])
def test_make_and_use(tmp_path, kind):
    o, _ = door(tmp_path)
    phone = Phone(kind)
    x = known(o, phone)
    assert o.enter(phone.use(o.options()), "192.0.2.1")["id"] == x["id"]
    again = Outside(tmp_path / "passkeys.json", HERE)               # after a restart
    assert again.enter(phone.use(again.options()), "192.0.2.1")["name"] == "Phone"
    assert oct(os.stat(tmp_path / "passkeys.json").st_mode)[-3:] == "600"
    assert "public" not in json.dumps(o.get()) and again.set["user"] == o.set["user"]


def test_everything_that_is_not_your_passkey(tmp_path):
    o, now = door(tmp_path)
    phone = Phone()
    known(o, phone)

    def no(d, why, address=[0]):
        address[0] += 1
        with pytest.raises(No, match=why):
            o.enter(d, "198.51.100.%d" % address[0])
    no(Phone().use(o.options()), "unknown")
    other = Phone()
    other.id = phone.id
    no(other.use(o.options()), "InvalidSignature")
    good = phone.use(o.options())
    o.enter(good, "192.0.2.1")
    no(good, "from before")                                         # sent a second time
    old = o.options()
    now[0] += 331
    no(phone.use(old), "from before")
    no(phone.use({"challenge": b64(os.urandom(48))}), "not asked here")
    no(phone.use(Outside(tmp_path / "other.json", HERE, lambda: now[0]).options()), "not asked here")
    no(phone.use({"challenge": o.question("create")}), "not asked here")
    for change in ({"origin": "https://console.example.org.evil.example"}, {"origin": "http://console.example.org"}, {"type": "webauthn.create"}, {"crossOrigin": True}):
        no(phone.use(o.options(), **change), "another page")
    for flags in (0, 1, 4):
        phone.flags = flags
        no(phone.use(o.options()), "did not check")
    phone.flags, phone.name = 5, "evil.example"
    no(phone.use(o.options()), "another name")
    phone.name = "console.example.org"
    for bad in ({}, {"id": b64(phone.id)}, dict(phone.use(o.options()), signature=""), dict(phone.use(o.options()), signature=7), dict(phone.use(o.options()), client=b64(b"[]")), dict(phone.use(o.options()), client="\u00e9"),
                dict(phone.use(o.options()), device="AAAA"), dict(phone.use(o.options()), id=["x"]), dict(phone.use(o.options()), client="A" * 9000)):
        no(bad, ".")
    assert o.enter(phone.use(o.options()), "192.0.2.1")


def test_a_copied_passkey(tmp_path):
    o, _ = door(tmp_path)
    phone = Phone()
    phone.count = 5
    known(o, phone)
    phone.count = 6
    o.enter(phone.use(o.options()), "192.0.2.1")
    with pytest.raises(No, match="a copy"):
        o.enter(phone.use(o.options()), "192.0.2.1")


def test_only_with_an_invitation(tmp_path):
    o, now = door(tmp_path)
    with pytest.raises(No):
        o.options("")
    t = token(o)
    options = o.options(t, "demo")
    assert options["user"]["name"] == "demo" and options["authenticatorSelection"]["userVerification"] == "required"
    for wrong in (None, "", "x" * 43, ["x"]):
        with pytest.raises(No, match="invitation"):
            o.add(Phone().make(options, wrong), "192.0.2.%d" % len(str(wrong)))
    phone = Phone()
    o.add(phone.make(options, t), "192.0.2.9")
    with pytest.raises(No):
        o.add(Phone().make(o.options(t), t), "192.0.2.9")           # it works once
    t = token(o)
    with pytest.raises(No, match="not a new passkey"):
        o.add(phone.make(o.options(t), t), "192.0.2.9")
    with pytest.raises(No, match="not a new passkey"):
        o.add(Phone().make(o.options(t), t, id=b64(b"another")), "192.0.2.9")
    weak = rsa.generate_private_key(65537, 1024).public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    with pytest.raises(No, match="not accepted"):
        o.add(Phone(-257).make(o.options(t), t, key=b64(weak)), "192.0.2.9")
    options = o.options(t)
    now[0] += 601
    with pytest.raises(No, match="invitation"):
        o.add(Phone().make(options, t), "192.0.2.9")
    assert len(o.set["keys"]) == 1


def test_many_tries(tmp_path):
    o, now = door(tmp_path)
    phone = Phone()
    known(o, phone)
    for i in range(6):
        with pytest.raises(No):
            o.enter({}, "2001:db8::%d" % i)                         # one network, many addresses
    with pytest.raises(Slow):
        o.enter({}, "2001:db8::ffff")
    assert o.enter(phone.use(o.options()), "2001:db8::ffff")        # your passkey does not wait because of others, such as in a hotel
    for i in range(6):
        with pytest.raises(No):
            o.enter({}, "2001:db8::%d" % i)
    assert o.enter(phone.use(o.options()), "2001:db8:1::1")         # nobody else is kept out
    for i in range(20):
        o.failed("2001:db8::1")
    with pytest.raises(Slow) as e:
        o.wait("2001:db8::1")
    assert e.value.seconds == 3600
    for i in range(6000):
        o.failed("10.0.%d.%d" % (i // 250, i % 250))
    assert len(o.wrong) == 5000


def test_who_is_from_the_internet():
    far, near = ".".join("8888"), [".".join(x.split()) for x in ("192 168 1 5", "10 0 0 1", "127 0 0 1", "100 64 0 9")]
    assert public(far) and public("::ffff:" + far)
    assert not any(public(a) for a in near + ["::1", "fe80::1%en0", "", None])


def test_the_address_in_the_configuration():
    assert config.complete({"outside": "https://Console.example.org/"})["outside"] == HERE
    for bad in ("http://console.example.org", "console.example.org", "https://console", "https://console.example.org/x", "https://console.example.org:8443", "https://console.example.org:443", "https://192.0.2.1"):
        with pytest.raises(config.Problem):
            config.complete({"outside": bad})
    for port in (443, "8443", 8796):
        with pytest.raises(config.Problem):
            config.complete({"outside": HERE, "outside_port": port})


class Site:
    def __init__(self):
        self.cookie, self.told = "", []

    async def warn(self, words):
        self.told.append(words)

    def headers(self, **more):
        return dict({"Host": "console.example.org", "Origin": HERE, "X-Forwarded-For": "203.0.113.7", **({"Cookie": "%s=%s" % (COOKIE, self.cookie)} if self.cookie else {})}, **more)

    async def post(self, path, d=None, at=None, **more):
        async with self.http.post((at or self.url) + path, json={} if d is None else d, headers=self.headers(**more)) as r:
            if COOKIE in r.headers.get("Set-Cookie", ""):
                self.cookie = r.headers["Set-Cookie"].split(";")[0].split("=", 1)[1]
            return r.status, (await r.json() if r.content_type == "application/json" else await r.text())

    @asynccontextmanager
    async def page(self, at=None):
        async with self.http.ws_connect((at or self.url) + "/ws", headers=self.headers()) as ws:
            async def ask(what, **d):
                await ws.send_json(dict(d, do=what, id=1))
                while True:
                    m = await ws.receive_json(timeout=5)
                    if "hello" in m:
                        self.hello = m["hello"]
                    if "re" in m:
                        return m.get("ok", m.get("error"))
            ws.ask = ask
            yield ws


def site(tmp_path, work):
    async def main():
        s = Site()
        s.hub = hub.Hub(config.complete({"machines": [], "data": str(tmp_path)}))
        s.now = [1000000]
        s.gate = Gate(tmp_path / "devices.json", "demo", 30, lambda user, password: True, lambda: s.now[0])
        s.console = Console(s.hub, s.gate, Memory(tmp_path / "state.json"), {"127.0.0.1"})
        s.console.outside = s.door = Outside(tmp_path / "passkeys.json", HERE, lambda: s.now[0])
        s.console.push = s
        runners, urls = [], []
        for outside in (True, False):
            r = web.AppRunner(s.console.app(outside), shutdown_timeout=.2)
            await r.setup()
            t = web.TCPSite(r, "127.0.0.1", 0)
            await t.start()
            runners.append(r)
            urls.append("http://127.0.0.1:%d" % t._server.sockets[0].getsockname()[1])
        s.url, s.home = urls
        try:
            async with ClientSession() as s.http:
                await asyncio.wait_for(work(s), 20)
        finally:
            for r in runners:
                await r.cleanup()
    asyncio.run(main())


async def sign_in(s, phone):
    return await s.post("/api/pass/enter", phone.use((await s.post("/api/pass/options"))[1]))


def test_what_strangers_find(tmp_path):
    async def work(s):
        key = s.gate.add("script", kind="key", may="all")
        inside = s.gate.add("Laptop")
        for path in ("/api/login", "/api/do", "/api/brief", "/pandemonium.crt", "/app.zip"):
            assert (await s.post(path, {"user": "demo", "password": "x", "device": "x"}))[0] in (404, 405), path
            async with s.http.get(s.url + path, headers=s.headers()) as r:
                assert r.status == 404, path
        for more in ({}, {"Authorization": "Bearer " + key}, {"Authorization": "Bearer " + inside}, {"Cookie": COOKIE + "=" + inside}, {"Cookie": COOKIE + "=" + key}):
            for path in ("/ws", "/ws/terminal?machine=a&session=b"):
                with pytest.raises(WSServerHandshakeError) as e:
                    await s.http.ws_connect(s.url + path, headers=s.headers(**more))
                assert e.value.status == 401, (path, list(more))
            assert (await s.post("/api/paste?machine=a", **more))[0] == 401
        for more in ({"Origin": "https://evil.example"}, {"Host": "evil.example"}, {"Host": "127.0.0.1"}):
            assert (await s.post("/api/pass/options", **more))[0] == 403
        assert (await s.post("/api/pass/enter", {"x": "y" * 30000}))[0] == 413
        assert (await s.post("/api/pass/enter", ["x"]))[0] == 401
        for body in (b"[" * 19000, b"\xff", b"{", b'"x"'):
            async with s.http.post(s.url + "/api/pass/enter", data=body, headers=s.headers(**{"Content-Type": "application/json; charset=nope", "X-Forwarded-For": "203.0.113.%d" % len(body)})) as r:
                assert r.status == 401, body[:9]
        status, words = await s.post("/api/pass/options", {"invitation": "x" * 43})
        assert status == 401 and "too old" in words["error"]
        s.cookie = "\udcff"
        assert (await s.post("/api/paste?machine=a"))[0] in (400, 401)
        s.cookie = ""
        async with s.http.get(s.url + "/", headers=s.headers()) as r:
            assert r.status == 200 and 'data-door="outside"' in await r.text()
        s.door.turn(False)
        async with s.http.get(s.url + "/", headers=s.headers()) as r:
            assert r.status == 503 and await r.text() == "Closed."
    site(tmp_path, work)


def test_from_the_link_to_the_last_hour(tmp_path):
    async def work(s):
        phone, t = Phone(), token(s.door)
        status, options = await s.post("/api/pass/options", {"invitation": t})
        assert status == 200 and options["user"]["name"] == "demo"
        assert (await s.post("/api/pass/add", phone.make(options, t)))[0] == 200 and s.cookie
        async with s.page() as ws:
            assert (await ws.ask("ping")) == {} and s.hello["door"] == "outside" and s.hello["outside"]
            assert "Only at home" in await ws.ask("add_key", name="x", may="all") and "Only at home" in await ws.ask("pass_invite")
            assert [k["name"] for k in (await ws.ask("pass_list"))["keys"]] == ["Phone"]
            me = (await ws.ask("devices"))["devices"][0]
            assert me["address"] == "203.0.113.7" and me["door"] == "outside"
        with pytest.raises(WSServerHandshakeError):                 # worth nothing at the other door
            async with s.page(s.home):
                pass
        assert len(s.told) == 2 and "New sign-in from outside" in s.told[1]
        assert [n["do"] for n in s.hub.log.read()] == ["pass_add", "came_in", "add_key", "pass_invite"]
        s.now[0] += HOURS * 3600 + 1
        with pytest.raises(WSServerHandshakeError):
            async with s.page():
                pass
        assert s.gate.list()[0]["id"] == me["id"]                   # it still gets notifications
        old = s.cookie
        assert (await sign_in(s, phone))[0] == 200 and s.cookie != old and len(s.told) == 2
        async with s.page() as ws:
            assert (await ws.ask("devices"))["this"] == me["id"]
        s.cookie, new = old, s.cookie
        with pytest.raises(WSServerHandshakeError):
            async with s.page():
                pass
        s.cookie = ""
        assert (await sign_in(s, phone))[0] == 200 and len(s.told) == 3 and len(s.gate.list()) == 2
        s.cookie = new
        s.now[0] += 31 * 86400
        assert s.gate.list() == []
    site(tmp_path, work)


def test_cutting_off(tmp_path):
    async def work(s):
        phone = Phone()
        x = known(s.door, phone)
        await sign_in(s, phone)
        async with s.page() as ws:
            assert await ws.ask("ping") == {}
            await s.console.do({"do": "pass_open", "on": False}, {"kind": "computer", "name": "Laptop", "id": "l"})
            while not (await ws.receive(timeout=5)).type.name.startswith("CLOS"):
                pass
        assert (await s.post("/api/pass/options"))[0] == 503
        await s.console.do({"do": "pass_open", "on": True}, {"kind": "computer", "name": "Laptop", "id": "l"})
        with pytest.raises(WSServerHandshakeError) as e:            # the sign-in from before the door was closed is over
            async with s.page():
                pass
        assert e.value.status == 401
        assert (await sign_in(s, phone))[0] == 200
        async with s.page() as ws:
            await ws.ask("ping")
            await s.console.do({"do": "pass_remove", "passkey": x["id"]}, {"kind": "computer", "name": "Laptop", "id": "l"})
            while not (await ws.receive(timeout=5)).type.name.startswith("CLOS"):
                pass
            assert ws.close_code == 4401
        assert (await sign_in(s, phone))[0] == 401 and s.gate.list() == []
        for what in ("pass_list", "pass_invite", "pass_remove", "pass_open"):
            with pytest.raises(hub.Trouble, match="may not"):
                await s.console.do({"do": what, "on": True}, {"kind": "key", "may": "all", "name": "script", "id": "k"})
    site(tmp_path, work)


def test_a_page_from_before_does_not_live_on(tmp_path):
    async def work(s):
        phone = Phone()
        known(s.door, phone)
        await sign_in(s, phone)
        async with s.page() as ws:                                  # as a thief with your cookie would
            await ws.ask("ping")
            assert (await sign_in(s, phone))[0] == 200
            while not (await ws.receive(timeout=5)).type.name.startswith("CLOS"):
                pass
        for change in ({"pass": "gone"}, {"proved": 9e9}, {"proved": 0}):
            d = next(d for d in s.gate.devices.values() if d.get("door"))
            was = dict(d)
            d.update(change)
            with pytest.raises(WSServerHandshakeError):
                async with s.page():
                    pass
            d.update(was)
        async with s.page() as ws:
            assert await ws.ask("ping") == {}
    site(tmp_path, work)


def test_strangers_do_not_fill_the_log():
    said, now = [], [0]
    few = Few(3, lambda: now[0])
    log = logging.getLogger("few")
    log.addFilter(few)
    log.addHandler(type("H", (logging.Handler,), {"emit": lambda _, r: said.append(r.getMessage())})())
    for i in range(10):
        log.warning("no %d", i)
    now[0] = 61
    log.warning("no %d", 10)
    log.warning("no %d", 11)
    assert said == ["no 0", "no 1", "no 2", "(7 lines like this were left out) no 10", "no 11"]


def full(*_):
    raise OSError(28, "No space left on device")


def test_a_full_disk_keeps_nobody_in(tmp_path, monkeypatch):
    async def work(s):
        phone, me = Phone(), {"kind": "computer", "name": "Laptop", "id": "l"}
        x = known(s.door, phone)
        await sign_in(s, phone)
        async with s.page() as ws:
            await ws.ask("ping")
            with monkeypatch.context() as m:
                m.setattr("pandemonium.outside.keep", full)
                m.setattr(s.gate, "save", full)
                with pytest.raises(OSError):
                    await s.console.do({"do": "pass_remove", "passkey": x["id"]}, me)
                while not (await ws.receive(timeout=5)).type.name.startswith("CLOS"):
                    pass
                assert (await sign_in(s, phone))[0] == 401 and s.gate.list() == [] and s.door.set["keys"] == []
        assert Outside(s.door.path, HERE).set["keys"]                   # that is still in the file ...
        s.door.again()
        assert not Outside(s.door.path, HERE).set["keys"]               # ... until there is room again
    site(tmp_path, work)


def test_a_full_disk_lets_nobody_new_in_and_does_not_lock_you_out(tmp_path, monkeypatch):
    o, _ = door(tmp_path)
    phone, other = Phone(), Phone()
    known(o, phone)
    t = token(o)
    monkeypatch.setattr("pandemonium.outside.keep", full)
    with pytest.raises(OSError):
        o.add(other.make(o.options(t), t), "192.0.2.1")
    assert len(o.set["keys"]) == 1
    phone.count = 7
    assert o.enter(phone.use(o.options()), "192.0.2.1")["count"] == 7 and o.unsaved
    monkeypatch.undo()
    o.again()
    assert not o.unsaved and Outside(o.path, HERE).set["keys"][0]["count"] == 7


def test_what_counts_at_once():
    assert all(takes(d) for d in ({"do": "pass_remove"}, {"do": "sign_off"}, {"do": "door_shut", "shut": True}, {"do": "pass_open", "on": False}))
    assert not any(takes(d) for d in ({"do": "door_shut", "shut": False}, {"do": "pass_open", "on": True}, {"do": "pass_invite"}, {"do": ["x"]}, {}))


@pytest.mark.skipif(os.getuid() == 0, reason="root reads everything")
def test_a_file_that_cannot_be_read_now_is_not_written_over(tmp_path):
    o, _ = door(tmp_path)
    known(o, Phone())
    before = o.path.read_bytes()
    o.path.chmod(0)
    o = Outside(o.path, HERE)
    assert o.closed and o.get()["keys"] == []
    for change in (lambda: o.turn(True), lambda: o.lock(True), o.again):
        with pytest.raises(OSError):
            change()
    o.path.chmod(0o600)
    assert o.path.read_bytes() == before
    o.again()
    assert len(o.set["keys"]) == 1 and o.closed                         # you had closed it meanwhile
    o.turn(True)
    assert len(Outside(o.path, HERE).set["keys"]) == 1 and not Outside(o.path, HERE).closed


def test_the_page_at_home_hears_that_the_disk_is_full(tmp_path, monkeypatch):
    async def work(s):
        x = known(s.door, Phone())
        async with s.http.ws_connect(s.home + "/ws", headers={"Cookie": "%s=%s" % (COOKIE, s.gate.add("Laptop")), "Origin": s.home.replace("http://", "https://")}) as ws:
            async def ask(**d):
                await ws.send_json(dict(d, id=9))
                while True:
                    m = await ws.receive_json(timeout=5)
                    if m.get("re") == 9:
                        return m
            monkeypatch.setattr("pandemonium.outside.keep", full)
            assert "It counts for now" in (await ask(do="door_shut", shut=True))["error"] and s.door.closed
            assert "It counts for now" in (await ask(do="pass_remove", passkey=x["id"]))["error"] and s.door.set["keys"] == []
            got = (await ask(do="door_shut", shut=False))["error"]
            assert "could not be written down" in got and "counts" not in got and s.door.closed
    site(tmp_path, work)


def test_nothing_is_lost_when_there_is_no_room_for_a_copy(tmp_path, monkeypatch):
    o, _ = door(tmp_path)
    known(o, Phone())
    o.path.write_text(o.path.read_text()[:-20])                         # damaged
    before = o.path.read_bytes()
    with monkeypatch.context() as m:
        m.setattr("pandemonium.outside.os.open", full)
        o = Outside(o.path, HERE)
    with pytest.raises(OSError):
        o.turn(True)
    with pytest.raises(Trouble, match="cannot be read now"):
        o.remove("anything")
    assert o.path.read_bytes() == before and o.closed


def test_a_full_disk_does_not_use_up_the_invitation(tmp_path, monkeypatch):
    o, _ = door(tmp_path)
    phone, t = Phone(), token(o)
    with monkeypatch.context() as m:
        m.setattr("pandemonium.outside.keep", full)
        with pytest.raises(OSError):
            o.add(phone.make(o.options(t), t), "192.0.2.1")
    assert o.add(phone.make(o.options(t), t), "192.0.2.1")["name"]
    with pytest.raises(No):
        o.add(Phone().make(o.options(), t), "192.0.2.1")
