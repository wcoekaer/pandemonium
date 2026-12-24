import asyncio
import json
import time

import pytest
from aiohttp import web
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from pandemonium import config, hub, push
from pandemonium.push import b64, derive, point, raw, seal


def unseal(body, key, auth):
    """What the browser does (RFC 8291)."""
    salt, size, theirs, text = body[:16], body[20], body[21:21 + body[20]], body[21 + body[20]:]
    assert size == 65 and int.from_bytes(body[16:20], "big") == 4096
    secret = derive(auth, key.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs)), b"WebPush: info\0" + point(key.public_key()) + theirs, 32)
    clear = AESGCM(derive(salt, secret, b"Content-Encoding: aes128gcm\0", 16)).decrypt(derive(salt, secret, b"Content-Encoding: nonce\0", 12), text, None)
    assert clear[-1:] == b"\x02"
    return clear[:-1]


def test_the_example_of_the_standard():
    """RFC 8291, appendix A."""
    own = ec.derive_private_key(int.from_bytes(raw("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), "big"), ec.SECP256R1())
    body = seal(b"When I grow up, I want to be a watermelon", raw("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"), raw("BTBZMqHH6r4Tts7J_aSIgg"), own, raw("DGv6ra1nlYgDCS1FRnbzlw"))
    assert b64(body) == "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"


class Gate:
    def __init__(self, *ids):
        self.ids = list(ids)

    def list(self):
        return [{"id": i, "door": "outside"} if i == "away" else {"id": i} for i in self.ids]


def world(tmp_path, work, monkeypatch, quiet=""):
    monkeypatch.setattr(push, "AFTER", 0)

    async def main():
        got, code = [], [201]

        async def take(request):
            got.append((dict(request.headers), await request.read()))
            return web.Response(status=code[0])
        app = web.Application()
        app.router.add_post("/send/{who}", take)
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        port = site._server.sockets[0].getsockname()[1]
        h = hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path), "quiet": quiet}))
        p = push.Push(h, tmp_path / "push.json", Gate("phone", "laptop"), ("127.0.0.1",), False)
        key, auth = ec.generate_private_key(ec.SECP256R1()), b"0123456789abcdef"
        sub = {"endpoint": "http://127.0.0.1:%d/send/a" % port, "keys": {"p256dh": b64(point(key.public_key())), "auth": b64(auth)}}
        sessions = []
        h.state = lambda: {"sessions": sessions, "missions": []}
        try:
            await work(p, sub, sessions, lambda: [json.loads(unseal(b, key, auth)) for _, b in got], got, code)
        finally:
            await runner.cleanup()
    asyncio.run(main())


def asks(sid, ident="q1"):
    return {"machine": "here", "id": sid, "title": sid.title(), "state": "asks", "ask": {"id": ident}}


def test_a_question_reaches_the_phone(tmp_path, monkeypatch):
    async def work(p, sub, sessions, said, got, code):
        sessions.append(asks("shop"))
        await p.step()
        p.turn_on({"to": sub}, "phone")
        assert p.mine("phone") == {"on": True} and p.mine("laptop") == {"on": False} and oct((tmp_path / "push.json").stat().st_mode)[-2:] == "00"
        p.here = time.time()
        sessions.append(asks("api"))
        await p.step()
        assert got == []                                    # you are looking at the page
        p.here = 0
        await p.step()
        await p.step()
        assert said() == [{"title": "Api needs you", "key": "here/api"}]
        head = got[0][0]
        t = dict(x.strip().split("=", 1) for x in head["Authorization"][6:].split(","))
        a, b, s = t["t"].split(".")
        sign = raw(s)
        p.key().public_key().verify(encode_dss_signature(int.from_bytes(sign[:32], "big"), int.from_bytes(sign[32:], "big")), (a + "." + b).encode(), ec.ECDSA(hashes.SHA256()))
        assert json.loads(raw(b))["aud"] == sub["endpoint"].rsplit("/send", 1)[0] and t["k"] == p.public()["key"] and head["Content-Encoding"] == "aes128gcm"
        again = push.Push(p.hub, p.path, p.gate, p.services, False)              # a restart does not repeat it
        again.hub.state = lambda: {"sessions": [], "missions": []}
        await again.step()
        again.hub.state = lambda: {"sessions": sessions, "missions": []}
        await again.step()
        assert len(got) == 1
        sessions[1].update(state="working")
        await again.step()
        sessions[1].update(state="asks")
        sessions[0]["ask"]["id"] = "q2"
        await again.step()
        assert said()[1] == {"title": "2 agents need you", "key": ""}
        await again.trial("phone")
        assert "can reach you" in said()[2]["title"]
        sessions[0]["ask"]["id"], code[0], told = "q3", 503, len(got)
        await again.step()
        await again.step()
        assert len(got) == told + 1 and "here/shop|q3" not in again.set["told"]        # not again at once
        again.again, code[0] = 0, 201
        await again.step()
        await again.step()
        assert len(got) == told + 2 and "here/shop|q3" in again.set["told"]
        code[0] = 410                                       # the browser has forgotten us
        with pytest.raises(hub.Trouble, match="410"):
            await again.trial("phone")
        assert again.set["to"] == []
        with pytest.raises(hub.Trouble, match="not on"):
            await again.trial("phone")
    world(tmp_path, work, monkeypatch)


def test_quiet_hours_and_devices_that_left(tmp_path, monkeypatch):
    async def work(p, sub, sessions, said, got, code):
        p.turn_on({"to": sub}, "phone")
        sessions.append(asks("shop"))
        await p.step()
        assert got == []
        p.quiet = None
        p.gate.ids.remove("phone")                          # signed out: it hears nothing anymore
        await p.step()
        assert got == [] and p.set["to"] == []
        p.turn_on({"to": sub}, "laptop")
        p.turn_off("laptop")
        assert p.set["to"] == []
    world(tmp_path, work, monkeypatch, "00:00-23:59")


def test_only_known_push_services(tmp_path):
    p = push.Push(hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path)})), tmp_path / "push.json", Gate("a"))
    good = {"p256dh": b64(point(ec.generate_private_key(ec.SECP256R1()).public_key())), "auth": b64(b"0" * 16)}
    for url in ("https://192.0.2.1/x", "http://web.push.apple.com/x", "https://push.apple.com.example.com/x", "https://a" + "@web.push.apple.com/x", "https://xpush.apple.com/x", "", None, "https://[/"):
        with pytest.raises(hub.Trouble):
            p.turn_on({"to": {"endpoint": url, "keys": good}}, "a")
    for keys in ({}, dict(good, auth="x"), dict(good, p256dh="AAAA"), "x"):
        with pytest.raises(hub.Trouble):
            p.turn_on({"to": {"endpoint": "https://web.push.apple.com/x", "keys": keys}}, "a")
    p.turn_on({"to": {"endpoint": "https://web.push.apple.com/x", "keys": good}}, "a")
    p.turn_on({"to": {"endpoint": "https://fcm.googleapis.com/y", "keys": good}}, "a")
    assert [s["url"] for s in p.set["to"]] == ["https://fcm.googleapis.com/y"]


def test_quiet_hours_in_the_configuration():
    assert config.complete({})["quiet"] == ["22:00", "07:00"] and config.complete({"quiet": ""})["quiet"] == "" and config.complete(config.complete({}))["quiet"] == ["22:00", "07:00"]
    for bad in ("22-7", "25:00-07:00", 1320):
        with pytest.raises(config.Problem):
            config.complete({"quiet": bad})


def test_while_the_door_is_shut_nothing_is_told_outside(tmp_path, monkeypatch):
    async def work(p, sub, sessions, said, got, code):
        p.gate.ids.append("away")
        p.turn_on({"to": sub}, "away")
        p.shut = lambda: True
        sessions.append(asks("shop"))
        await p.step()
        await p.step()
        assert got == []
        await p.warn("The door to the outside was shut by voice")
        assert [m["title"] for m in said()] == ["The door to the outside was shut by voice"]          # that you hear, wherever you are
        p.shut = lambda: False
        sessions.append(asks("api"))
        await p.step()
        await p.step()
        assert [m["title"] for m in said()][1:] == ["Api needs you"]
    world(tmp_path, work, monkeypatch)
