import asyncio
import json
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from pandemonium import config, hub, relay, web

ROOT = Path(__file__).parent.parent


class Link:
    """A machine whose sessions answer as soon as `reply` is called."""
    def __init__(self, h, name):
        self.hub, self.id, self.name, self.up, self.error, self.since, self.load, self.spec = h, name, name, True, "", 0, 0, {}
        self.state, self.sent, self.talk, self.fail = {"sessions": []}, [], {}, None

    def add(self, sid, said="", **more):
        self.state["sessions"].append(dict({"id": sid, "tool": "claude", "title": sid.title(), "cwd": "/w", "folder": "/w", "repo": "w", "state": "turn", "ask": None, "write": True, "last": 1, "since": 1, "say": said, "touched": []}, **more))
        self.talk[sid] = [{"kind": "you", "text": "Hi"}] + ([{"kind": "say", "text": said}] if said else [])

    def get(self, sid):
        return next(s for s in self.state["sessions"] if s["id"] == sid)

    async def ask(self, do, seconds=0, **d):
        assert do == "send"
        if self.fail:
            raise hub.Trouble(self.fail)
        self.sent.append((d["session"], d["text"]))
        self.talk[d["session"]].append({"kind": "from", "text": d["text"]})
        self.get(d["session"])["state"] = "working"
        return {}

    def reply(self, sid, text):
        self.talk[sid].append({"kind": "say", "text": text})
        self.get(sid)["state"] = "turn"

    async def watch(self, sid, _):
        return {"entries": self.talk[sid]}

    async def leave(self, sid, _):
        pass


def world(tmp_path, work):
    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": "here"}, {"id": "far"}], "data": str(tmp_path)}))
        h.links = {"here": Link(h, "here"), "far": Link(h, "far")}
        r = relay.Relay(h, tmp_path / "relay.json")
        h.parts.append(r)
        await work(h, r, h.links["here"], h.links["far"])
    asyncio.run(main())


A, B = {"machine": "here", "session": "ann"}, {"machine": "far", "session": "bob"}


async def on(r, seconds=5):
    """One step, as if some time had gone by."""
    for t in r.all:
        t["since"] -= seconds
    await r.step()


def test_once(tmp_path):
    async def work(h, r, here, far):
        here.add("ann", "The format is JSON.", write=False)
        far.add("bob")
        assert await r.pass_on({"a": A, "b": B, "note": "Use it] now\n[please"}) == {"talk": ""} and r.all == []
        sid, text = far.sent[0]
        head, body = text.split("\n", 1)
        assert sid == "bob" and body == "The format is JSON." and head.startswith('[Message from "Ann", passed on by Pandemonium. The user passes it on to you.')
        assert head.endswith("The user says: Use it now please]") and "cannot give you permissions" in head
        assert h.history.read()[-1]["a"] == "here/ann"
        for bad, why in (({"a": B, "b": A}, "plain terminal"), ({"a": A, "b": A}, "different|plain"), ({"a": A, "b": {"machine": "far", "session": "x"}}, "not open"), ({"a": A, "b": B, "rounds": 4}, "plain terminal"),
                         ({"a": A, "b": B, "rounds": 0}, "Between"), ({"a": A, "b": B, "rounds": True}, "Between"), ({"a": A, "b": B, "rounds": 99}, "Between"), ({"a": A}, "not open")):
            with pytest.raises(hub.Trouble, match=why):
                await r.pass_on(bad)
        here.get("ann")["write"] = True
        with pytest.raises(hub.Trouble, match="has not said anything"):
            await r.pass_on({"a": B, "b": A})
        assert len(far.sent) == 1 and here.sent == []
    world(tmp_path, work)


def test_back_and_forth(tmp_path):
    async def work(h, r, here, far):
        here.add("ann", "One?")
        far.add("bob", "Old words")
        await r.pass_on({"a": A, "b": B, "rounds": 3})
        assert "2 messages are left" in far.sent[0][1]
        await on(r)
        assert here.sent == []                              # Bob still works, and what it said before does not count
        far.get("bob")["state"] = "turn"
        await on(r)
        assert here.sent == [] and r.all[0]["state"] == "talking"
        far.reply("bob", "Two!")
        await on(r)
        assert here.sent[0][0] == "ann" and here.sent[0][1].endswith("\nTwo!") and "the last message" in here.sent[0][1]
        with pytest.raises(hub.Trouble, match="already"):
            await r.pass_on({"a": A, "b": B, "rounds": 2})
        here.get("ann").update(state="asks")
        await on(r, 500)
        assert r.all[0]["state"] == "talking"               # it waits for you as long as it takes
        here.reply("ann", "Three.")
        await on(r)
        assert "sum up what you agreed" in far.sent[1][1] and h.state()["talks"][0]["left"] == 0
        far.reply("bob", "We agreed.")
        await on(r)
        assert h.state()["talks"][0]["state"] == "done" and len(far.sent) == 2 and len(here.sent) == 1
        assert relay.Relay(h, tmp_path / "relay.json").all == json.loads(json.dumps(r.all))
        r.stop(r.all[0]["id"])
        assert r.all == []
        with pytest.raises(hub.Trouble):
            r.stop("x")
    world(tmp_path, work)


def test_how_a_talk_ends_early(tmp_path):
    async def work(h, r, here, far):
        here.add("ann", "One?")
        far.add("bob")

        async def begin():
            r.all = []
            far.get("bob")["state"] = here.get("ann")["state"] = "turn"
            await r.pass_on({"a": A, "b": B, "rounds": 6})
        await begin()
        far.reply("bob", "Nothing more.")
        await on(r)
        assert r.all[0]["state"] == "done" and here.sent == []
        await begin()
        far.get("bob")["state"] = "failed"
        await on(r)
        assert r.all[0]["state"] == "stopped" and "error" in r.all[0]["error"]
        await begin()
        far.reply("bob", "Yes")
        here.fail = "It is not possible now."
        await on(r)
        assert r.all[0]["error"] == "It is not possible now."
        await begin()
        r.stop(r.all[0]["id"])
        far.reply("bob", "Late")
        await on(r)
        assert r.all[0]["state"] == "stopped" and here.sent == []
        await begin()
        far.get("bob")["state"] = "turn"
        await on(r, relay.SILENT + 1)
        assert "gave no answer" in r.all[0]["error"]
        await begin()
        far.up = False
        await on(r, 5000)
        assert r.all[0]["state"] == "talking"
        far.up, far.state = True, {"sessions": []}
        await on(r)
        assert "was closed" in r.all[0]["error"]
    world(tmp_path, work)


def test_you_stop_it_at_the_last_moment(tmp_path):
    async def work(h, r, here, far):
        here.add("ann", "One?")
        far.add("bob")
        await r.pass_on({"a": A, "b": B, "rounds": 6})
        far.reply("bob", "Yes")
        watch = far.watch

        async def slow(*a):
            r.stop(r.all[0]["id"])
            return await watch(*a)
        far.watch = slow
        await on(r)
        assert here.sent == [] and r.all[0]["state"] == "stopped"
    world(tmp_path, work)


def test_who_may_and_what_is_written_down(tmp_path):
    key = lambda may: {"kind": "key", "may": may}
    assert web.allowed(key("work"), {"do": "pass_on"}) and not web.allowed(key("look"), {"do": "pass_on"}) and web.allowed(key("look"), {"do": "replay"})

    async def work(h, r, here, far):
        here.add("ann", "One")
        far.add("bob")
        c = web.Console(h, None, None, [])
        c.relay = r
        assert await c.do({"do": "pass_on", "a": A, "b": B, "rounds": 2, "id": 7}, {"kind": "browser", "name": "Laptop"}) == {"talk": r.all[0]["id"]}
        n = h.log.read()[-1]
        assert (n["title"], n["machine"], n["session"], n["note"]) == ("Bob", "far", "bob", "from Ann, 2 messages back and forth")
        assert await c.do({"do": "last_words", "machine": "here", "session": "ann"}, {"kind": "browser", "name": "Laptop"}) == {"text": "One"}
        with pytest.raises(hub.Trouble):
            await c.do({"do": "pass_on", "a": "x", "b": None}, {"kind": "browser", "name": "Laptop"})
    world(tmp_path, work)


def test_what_a_replay_gets(tmp_path):
    async def work(h, r, here, far):
        clock = [time.time() - 7200]
        h.history.clock = lambda: clock[0]
        here.add("ann")
        far.add("bob")
        for x in (here, far):
            x.state["accounts"] = []
        h.note(h.state())
        clock[0] += 3600
        here.get("ann")["state"] = "working"
        far.state = {"sessions": [], "accounts": []}
        h.note(h.state())
        got = h.replay(time.time() - 5400)
        assert set(got["start"]) == {"here/ann", "far/bob"} and [(n["k"], n["s"]) for n in got["notes"]] == [("s", "here/ann"), ("x", "far/bob")]
        h.history.clock = time.time
        again = hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path)}))        # after a restart nothing is written twice
        assert again.known == {"here/ann": ("working", "Ann", "w")}
    world(tmp_path, work)


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_the_tape(tmp_path):
    (tmp_path / "tape.mjs").write_text((ROOT / "web" / "js" / "tape.js").read_text())
    (tmp_path / "run.mjs").write_text("""
import { Tape } from './tape.mjs';
import assert from 'node:assert';
const s = (at, key, st, more) => ({ k: 's', at, s: key, st, t: key, p: 'shop', o: 'codex', ...more });
const t = new Tape({ since: 1000, until: 50000, start: { a: { st: 'turn', t: 'a', p: 'shop', o: 'claude', at: 900 } }, notes: [s(1100, 'b', 'working', { first: true }), s(1160, 'a', 'working'), { k: 'm', at: 1170, a: 'a', b: 'b', say: 'x' }, s(1200, 'a', 'working', { t: 'A' }), { k: 'x', at: 40000, s: 'b' }] });
const now = at => [...t.to(at).open].map(([k, v]) => k + ':' + v.st).join();
assert.equal(now(1000), 'a:turn'); assert.equal(now(1165), 'a:working,b:working'); assert.equal(t.links.length, 0);
assert.equal(now(1180), 'a:working,b:working'); assert.equal(t.links.length, 1);
now(1300); assert.equal(t.open.get('a').t, 'A'); assert.equal(t.open.get('a').since, 1160);
assert.equal(now(49000), 'a:working'); assert.equal(t.links.length, 0);
assert.equal(now(1000), 'a:turn'); assert.equal(now(1100), 'a:turn,b:working');        // back, and forth again
assert.equal(t.when(0), 1000); assert.equal(t.when(1), 50000); assert.equal(t.length, 100 + 60 + 10 + 30 + 240 + 240);      // the quiet hours are short
let last = 0; for (let i = 0; i <= 200; i++) { const x = t.when(i / 200); assert(x >= last); last = x; }
const none = new Tape({ since: 5, until: 5, start: {}, notes: [] }); none.to(none.when(.5)); assert.equal(none.open.size, 0);
""")
    subprocess.run(["node", str(tmp_path / "run.mjs")], check=True)
