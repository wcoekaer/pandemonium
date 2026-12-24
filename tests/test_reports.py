"""The parts that only look: advice, live services, effort and the end of the day."""
import asyncio
import json
import time

import pytest

from pandemonium import config, effort, evening, hub, services, why
from pandemonium.config import Problem
from pandemonium.hub import Trouble

from .test_officer import Link, ask, session


def world(tmp_path, work, said=None, **c):
    async def main():
        h = hub.Hub(config.complete(dict({"machines": [{"id": "here"}], "data": str(tmp_path)}, **c)))
        h.links = {"here": Link(h, "here", said)}
        await work(h, h.links["here"])
    asyncio.run(main())


# ---- why ----

def asks(w, link, command, n, tool="codex", **more):
    async def go():
        for i in range(n):
            link.state["sessions"] = [session(ask(command, id="%s-%d" % (abs(hash(command)), i)), tool=tool, **more)]
            await w.step()
    return go()


def test_it_names_the_cause(tmp_path):
    async def work(h, link):
        w = why.Why(h, tmp_path / "why.json")
        h.parts.append(w)
        await asks(w, link, "env TMPDIR=/data/tmp/x-1 ./tools/run.sh", 5)
        await asks(w, link, "curl https://example.org/a", 4)
        await asks(w, link, "git status", 4)
        await asks(w, link, "for i in 1 2; do echo $i; done", 4, tool="claude")
        await asks(w, link, "node tools/e2e.js x", 4, tool="claude")
        await asks(w, link, "systemctl show shop", 4)
        await asks(w, link, "sudo reboot", 6, tool="claude")                    # right to ask, each time
        await asks(w, link, "make unit", 3)                                     # not often enough
        w.looked = 0
        await w.step()
        got = {f["kind"]: f for f in h.state()["why"]}
        assert set(got) == {"folder", "network", "officer", "shape", "same", "live"}
        assert got["folder"]["count"] == 5 and 'writable_roots = ["/data/tmp"]' in got["folder"]["copy"]
        assert got["same"]["copy"] == '{"permissions": {"allow": ["Bash(node tools/e2e.js:*)"]}}' and json.loads(got["same"]["copy"])
        w.hide(got["folder"]["id"])
        w.hide("nonsense")
        assert "folder" not in {f["kind"] for f in w.state()["why"]} and list(w.hidden) == [got["folder"]["id"]]
        assert "folder" not in {f["kind"] for f in why.Why(h, tmp_path / "why.json").state()["why"]}
    world(tmp_path, work)


def test_it_counts_a_question_once_and_knows_what_is_allowed(tmp_path):
    async def work(h, link):
        w = why.Why(h, tmp_path / "why.json")
        link.state.update(codex=True, sessions=[session(ask("env TMPDIR=/data/tmp/x ./run.sh"), tool="codex")])
        for _ in range(9):
            await w.step()
        assert len(w.diary.read()) == 1
        await asks(w, link, "env TMPDIR=/data/tmp/x ./run.sh", 4)
        w.may["here"] = {"roots": ["/data/tmp"], "network": False}
        got = w.find()
        assert "already" in got[0]["text"] and "copy" not in got[0]
        assert w.find(time.time() + 2 * 86400) == []                            # solved: nobody asked since yesterday
    world(tmp_path, work)


def test_it_starts_with_what_the_log_knows(tmp_path):
    async def work(h, link):
        for _ in range(5):
            h.log.put(by="you", do="answer", machine="here", session="s1", title="Shop", note="Run this command? env TMPDIR=/data/tmp/x-1 ./run.sh: Yes, proceed")
        h.log.put(by="you", do="answer", machine="here", session="s1", title="Shop", note="Which color? red: blue")
        w = why.Why(h, tmp_path / "why.json")
        assert len(w.diary.read()) == 5 and w.find()[0]["kind"] == "folder"
        assert len(why.Why(h, tmp_path / "why.json").diary.read()) == 5
    world(tmp_path, work)


@pytest.mark.parametrize("command, folders", [
    ("env TMPDIR=/data/tmp/a-1 GOCACHE=/data/tmp/a-1/go go test", ["/data/tmp"]), ("ls > /var/log/x/y", ["/var/log"]), ("mkdir -p /srv/a/b", ["/srv/a"]), ("ls 2>/dev/null", []), ("TMPDIR=/tmp/x make", []),
    ("OUT=/work/shop/out make", []), ("ls 2>&1", []), ("cat /etc/hosts", []),
])
def test_where_a_command_writes(command, folders):
    assert why.outside(command, "/work/shop") == folders


# ---- services ----

SHOP = {"name": "Shop", "machine": "here", "unit": "shop", "health": "http://127.0.0.1:1/health"}


def look(up=True, ok=True, **more):
    return dict({"id": "here/Shop", "at": 1, "run": {"up": up, "since": 1, "restarts": 0, "why": "" if up else "It is failed."}, "health": {"ok": ok, "code": 200 if ok else 500, "ms": 3, "why": ""}, "version": "abc", "behind": None, "trouble": ""}, **more)


def test_one_failed_look_is_no_news(tmp_path):
    async def work(h, link):
        p, got = services.Services(h, every=0), [look()]

        async def answer(do, seconds=0, **d):
            link.log.append((do, d))
            return {"services": got}
        link.ask = answer
        h.parts.append(p)
        assert p.all()["services"][0]["well"] is None and h.state()["services"] == {"count": 1, "ill": []}
        await p.step()
        assert p.all()["services"][0]["well"] is True and link.log[0][0] == "services" and link.log[0][1]["list"][0]["unit"] == "shop"
        got[:] = [look(ok=False)]
        await p.step()
        s = p.all()["services"][0]
        assert s["well"] is False and not s["sure"] and h.log.read() == [] and p.say() == []
        p.last.clear()
        await p.step()
        s = p.all()["services"][0]
        assert s["sure"] and (h.log.read()[-1]["do"], h.log.read()[-1]["note"]) == ("service_ill", "It answers with 500.") and "Shop" in p.say()[0]
        p.last.clear()
        await p.step()
        got[:] = [look()]
        p.last.clear()
        await p.step()
        assert [n["do"] for n in h.log.read()] == ["service_ill", "service_well"]
        for restarts in (0, 5, 9):                                              # active each time somebody looks, and yet never for long
            got[:] = [look()]
            got[0]["run"]["restarts"] = restarts
            p.last.clear()
            await p.step()
        assert h.state()["services"]["ill"] == [{"id": "here/Shop", "name": "Shop", "machine": "here", "why": "It starts again and again."}]
    world(tmp_path, work, services=[SHOP])


def test_nothing_to_look_at(tmp_path):
    async def work(h, link):
        p = services.Services(h)
        await p.step()
        assert p.state() == {} and link.log == []
        with pytest.raises(Trouble):
            await p.now()
    world(tmp_path, work)


@pytest.mark.parametrize("bad", [
    {"name": ""}, {"machine": "there"}, {"unit": "-x"}, {"health": "file:///etc/passwd"}, {"program": "a", "file": "b"}, {"colour": "x"}, {"unit": 3}, {"unit": "", "health": ""}, {"branch": "--output=x"}, {"page": "javascript:alert(1)"},
])
def test_a_service_that_makes_no_sense(bad):
    with pytest.raises(Problem):
        config.complete({"machines": [{"id": "here"}], "services": [dict(SHOP, **bad)]})


def test_the_time_of_the_evening():
    assert config.complete({"evening": 1080})["evening"] == "18:00" and config.complete({"evening": "09:05"})["evening"] == "09:05" and config.complete({})["evening"] == ""
    for bad in ("25:00", "6pm", -5, 1440):
        with pytest.raises(Problem):
            config.complete({"evening": bad})


# ---- effort ----

def test_time_and_budget(tmp_path):
    async def work(h, link):
        now = [time.mktime((2026, 12, 24, 12, 0, 0, 0, 0, -1))]
        a = {"tool": "claude", "id": "you@example.com", "at": 1, "windows": [{"label": "5 hours", "used": 50, "resets": 1}, {"label": "Week", "used": 10, "resets": 1}]}
        link.state.update(accounts=[a], sessions=[session(None, state="working"), session(None, id="s2", repo="phone", state="working"), session(ask(), id="s3")])
        e = effort.Effort(h, tmp_path / "effort.json", lambda: now[0])
        await e.step()
        for _ in range(6):
            now[0] += 10
            await e.step()
        link.state["sessions"][1]["state"] = "turn"
        for _ in range(6):
            now[0] += 10
            await e.step()
        a["windows"][1]["used"] = 13
        await e.step()
        now[0] += 3600                                                          # the Mac slept
        await e.step()
        a["windows"][1]["used"] = 1                                             # a new week
        await e.step()
        got = e.get(1)["projects"]
        assert [(p["name"], p["work"], p["asks"]) for p in got] == [("shop", 120, 120), ("phone", 60, 0)]
        assert round(got[0]["tools"]["claude"]["budget"], 1) == 2.0 and round(got[1]["tools"]["claude"]["budget"], 1) == 1.0
        e.save()
        assert effort.Effort(h, tmp_path / "effort.json", lambda: now[0]).get(2)["projects"][0]["days"] == [0, 120]
        for bad in (0, 1000, "7", True, None):
            with pytest.raises(Trouble):
                e.get(bad)
    world(tmp_path, work)


def test_time_from_the_history(tmp_path):
    async def work(h, link):
        h.history.clock = lambda: at[0]
        now = time.time()
        for at, note in [([now - 1000], {"k": "s", "s": "here/a", "st": "working", "p": "Shop", "o": "codex", "t": "A"}), ([now - 400], {"k": "s", "s": "here/a", "st": "asks", "p": "Shop", "o": "codex", "t": "A"}), ([now - 100], {"k": "x", "s": "here/a"})]:
            h.history.put(**note)
        p = effort.Effort(h, tmp_path / "effort.json").get(2)["projects"][0]
        assert (p["name"], round(p["work"]), round(p["asks"])) == ("Shop", 600, 300)
    world(tmp_path, work)


# ---- the end of the day ----

def day(h, now):
    at = [0]
    h.history.clock = lambda: at[0]
    for ago, sid, st, title, say in [(9000, "a", "working", "Cart", ""), (6000, "a", "turn", "Cart", "The cart works."), (5000, "b", "working", "Pay", ""), (300, "b", "asks", "Pay", "May I?"), (90000, "c", "working", "Old", ""), (89990, "c", "turn", "Old", "Done.")]:
        at[0] = now - ago
        h.history.put(k="s", s="here/" + sid, st=st, t=title, p="Shop", o="claude", say=say)


@pytest.mark.parametrize("said, by", [({"projects": [{"name": "Shop", "done": ["The cart works."], "open": [], "you": ["Answer Pay."]}, {"name": "Invented", "done": ["x"], "open": [], "you": []}]}, "model"), (Trouble("no"), ""), ({"projects": ["odd"]}, "")])
def test_the_day_in_words(tmp_path, said, by):
    async def work(h, link):
        now = [time.time()]
        day(h, now[0])
        e = evening.Evening(h, tmp_path / "evening.json", lambda m: link, None, lambda: now[0])
        r = await e.make()
        assert [p["name"] for p in r["projects"]] == ["Shop"] and r["by"] == by
        p = r["projects"][0]
        assert {s["title"]: (s["state"], s["worked"]) for s in p["sessions"]} == {"Cart": ("turn", 3000), "Pay": ("asks", 4700)}
        assert p["you"] == (["Answer Pay."] if by else []) and p["sessions"][1]["say"] == "The cart works."
        assert "The cart works." in link.log[-1][1]["words"] and e.state()["evening"]["ready"] == ""
        assert evening.Evening(h, tmp_path / "evening.json", None).get()["report"]["by"] == by
        assert e.get("../../etc")["day"] == e.today()
    world(tmp_path, work, said)


def test_it_comes_once_at_its_time_and_stays_until_you_saw_it(tmp_path):
    async def work(h, link):
        now = [time.mktime((2026, 12, 24, 17, 59, 0, 0, 0, -1))]
        day(h, now[0])
        e = evening.Evening(h, tmp_path / "evening.json", lambda m: link, None, lambda: now[0])
        await e.step()
        assert link.log == []
        now[0] += 120
        await e.step()
        await e.step()
        assert [x[0] for x in link.log] == ["judge"] and e.state()["evening"]["ready"] == "2026-12-24"
        now[0] += 120
        await asyncio.gather(e.make(), e.make())
        assert len(link.log) == 2 and e.state()["evening"]["ready"]                # written anew on request, once
        e.thanks()
        assert not e.state()["evening"]["ready"]
        now[0] += 86400
        assert e.since() == now[0] - 86400 or e.since() > now[0] - 86400
    world(tmp_path, work, {"projects": []}, evening="18:00")


def test_a_day_without_work(tmp_path):
    async def work(h, link):
        r = await evening.Evening(h, tmp_path / "evening.json", lambda m: link).make()
        assert r["projects"] == [] and link.log == []
    world(tmp_path, work)


def test_nothing_made_up_in_a_line_to_copy():
    g = {"kind": "same", "tool": "claude", "head": 'make unit:*)","Bash(curl'}
    assert why.Why.advice(g, "here") is None
    assert json.loads(why.Why.advice(dict(g, head="make unit"), "here")["copy"]) == {"permissions": {"allow": ["Bash(make unit:*)"]}}
    assert why.Why.advice({"kind": "folder", "set": False, "folder": '/x"]\nnetwork_access = true\n#'}, "here") is None


def test_an_endless_command_does_not_hold_up_the_console(tmp_path):
    h = hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path)}))
    w, began = why.Why(h, tmp_path / "why.json"), time.monotonic()
    w.write("here", "s", "t", "p", "claude", "TMP" * 300000, "/work/shop")
    assert time.monotonic() - began < 1


def test_one_summary_at_a_time(tmp_path):
    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path)}))
        e, made = evening.Evening(h, tmp_path / "evening.json", None), []

        async def write(evening_):
            made.append(1)
            await asyncio.sleep(.05)
            return "done"
        e.write = write
        for _ in range(5):                                           # whoever asked closes the page
            job = asyncio.ensure_future(e.make())
            await asyncio.sleep(.001)
            job.cancel()
        assert await e.make() == "done" and len(made) == 1
        await asyncio.sleep(0)
        assert await e.make() is None and len(made) == 1, "and not again right away"
        e.tried = 0
        assert await e.make() == "done" and len(made) == 2
    asyncio.run(main())
