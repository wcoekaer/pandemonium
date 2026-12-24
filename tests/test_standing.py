import asyncio

import pytest

from pandemonium import config, hub, standing
from pandemonium.hub import Trouble

from .test_officer import Link, ask, session


def world(tmp_path, work):
    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": "here"}], "data": str(tmp_path)}))
        h.links = {"here": Link(h, "here", {})}
        now = [1000.0]
        st = standing.Standing(h, lambda: now[0])
        h.parts.append(st)
        await work(h, st, h.links["here"], now)
    asyncio.run(main())


async def steps(st, n=2):
    for _ in range(n):
        await st.step()
        await asyncio.sleep(.01)


def test_it_answers_more_of_the_same_and_nothing_else(tmp_path):
    async def work(h, st, link, now):
        s = session(ask("go test ./a", id="q1"))
        link.state["sessions"] = [s]
        await steps(st)
        assert link.log == []                                               # nothing by itself
        assert h.state()["standing"]["offers"]["here/s1"]["covers"] == ["go test ‹harmless options and files›"]
        with pytest.raises(Trouble):
            st.begin({"machine": "here", "session": "s1", "ask": "other"})
        assert st.on == {}
        st.begin({"machine": "here", "session": "s1", "ask": "q1"})
        await steps(st)
        assert link.log == [("answer", {"session": "s1", "ask": "q1", "option": 0})]
        for i, (command, more) in enumerate([("rm -rf a", {}), ("git push", {}), ("go test ./a -exec ./x", {}), ("go test ../b", {}), ("go test ./b", {"cut": True}), ("go test ./b", {"ready": False}), ("go test ./b", {"odd": True}), ("go test ./b", {"labels": ("Yes, and don't ask again", "No")}),
                                             ("go test ./b", {"what": "question"}), ("", {"body": "go test ./b"})]):
            s.update(state="asks", ask=ask(command, id="n%d" % i, **more))
            await steps(st)
        assert len(link.log) == 1
        s.update(state="asks", ask=ask("go test ./b", id="q9"), write=False)
        await steps(st)
        assert len(link.log) == 1
        s["write"] = True
        await steps(st)
        assert len(link.log) == 2 and h.state()["standing"]["on"][0]["count"] == 2
        n = h.log.read()[-1]
        assert (n["by"], n["who"], n["session"], n["note"]) == ("standing", "Your yes to a kind", "s1", "go test ./b: Yes")
    world(tmp_path, work)


@pytest.mark.parametrize("change, why", [("hour", "hour is over"), ("folder", "another folder"), ("closed", "closed"), ("again", "opened again"), ("many", "said yes 100 times"), ("you", None)])
def test_it_ends_by_itself(tmp_path, change, why):
    async def work(h, st, link, now):
        s = session(ask("go test ./a", id="q1"))
        link.state["sessions"] = [s]
        st.begin({"machine": "here", "session": "s1", "ask": "q1"})
        await steps(st)
        assert len(link.log) == 1
        s.update(state="asks", ask=ask("go test ./b", id="q2"))
        if change == "hour":
            now[0] += 3600
        if change == "folder":
            s["cwd"] = "/work/other"
        if change == "closed":
            link.state["sessions"] = []
        if change == "again":
            s["pid"] = 77
        if change == "many":
            st.on["here/s1"]["count"] = 100
        if change == "you":
            assert st.end("here/s1") == {"gone": True} and st.end("here/s1") == {"gone": False}
        await steps(st)
        assert st.on == {} and len(link.log) == 1
        if why:
            assert h.log.read()[-1]["do"] == "standing_over" and why in h.log.read()[-1]["note"]
    world(tmp_path, work)


def test_the_same_command_twice_in_a_row(tmp_path):
    async def work(h, st, link, now):
        s = session(ask("go test ./a", id="q1"))
        link.state["sessions"] = [s]
        st.begin({"machine": "here", "session": "s1", "ask": "q1"})
        await steps(st, 3)
        s.update(state="working", ask=None)
        await steps(st)
        s.update(state="asks", ask=ask("go test ./a", id="q1"))
        await steps(st, 3)
        assert len(link.log) == 2, "one yes for each time it asks"
    world(tmp_path, work)


def test_a_machine_that_is_away_ends_nothing_and_gets_no_answer(tmp_path):
    async def work(h, st, link, now):
        link.state["sessions"] = [session(ask("go test ./a", id="q1"))]
        st.begin({"machine": "here", "session": "s1", "ask": "q1"})
        link.up = False
        await steps(st)
        assert st.on and link.log == []
    world(tmp_path, work)


def test_what_never_becomes_a_kind(tmp_path):
    async def work(h, st, link, now):
        for i, c in enumerate(["sudo go test ./a", "git push", "rm x", "bash scripts/deploy.sh", "curl http://192.0.2.1"]):
            link.state["sessions"] = [session(ask(c, id="q%d" % i))]
            offer = h.state()["standing"]["offers"]["here/s1"]
            assert offer["covers"] == [] and offer["why"]
            with pytest.raises(Trouble):
                st.begin({"machine": "here", "session": "s1", "ask": "q%d" % i})
        link.state["sessions"] = [session(ask("go test ./a"), cwd="/Users/demo")]
        assert not h.state()["standing"]["offers"]["here/s1"]["covers"]
    world(tmp_path, work)
