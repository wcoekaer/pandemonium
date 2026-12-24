import asyncio
import json

import pytest

from pandemonium import config, hub, patrol
from pandemonium.agent.text import passed_on
from pandemonium.patrol import Patrol

NOW = 1.8e9
KEY = "hun" + "ter2"


class Link:
    def __init__(self, h, name):
        self.hub, self.id, self.name, self.up, self.error, self.since, self.load, self.spec, self.log, self.wrong = h, name.lower(), name, True, "", 0, 0, {}, [], ""
        self.state = {"sessions": [], "claude": True, "tmux": True, "codex": True, "accounts": [account("claude", 40), account("codex", 30)]}

    async def ask(self, do, seconds=0, **d):
        self.log.append((do, d))
        if self.wrong:
            raise hub.Trouble(self.wrong)
        return {}


def account(tool, used, profile="", resets=NOW + 9000, **more):
    return dict({"tool": tool, "id": tool + profile, "name": "a", "profile": profile, "windows": [{"used": used, "resets": resets}]}, **more)


def session(ident="s1", state="working", ago=0, **more):
    return dict({"id": ident, "tool": "claude", "title": "Cart", "cwd": "/work/shop", "folder": "/work/shop", "repo": "shop", "profile": "", "state": state, "since": NOW - ago, "last": NOW - ago, "say": "", "doing": "", "ask": None,
                 "asks_you": False, "write": True, "helpers": [], "context": 0, "model": "", "mode": "edits", "touched": [], "trail": {}}, **more)


class World:
    def __init__(self, tmp_path):
        self.h = hub.Hub(config.complete({"machines": [{"id": "mac", "name": "Mac"}, {"id": "lab", "name": "Lab"}], "data": str(tmp_path)}))
        self.mac, self.lab = Link(self.h, "Mac"), Link(self.h, "Lab")
        self.h.links, self.now, self.path = {"mac": self.mac, "lab": self.lab}, NOW, tmp_path / "patrol.json"
        self.p = self.new()

    def new(self, **more):
        self.p = Patrol(self.h, self.path, clock=lambda: self.now, **more)
        self.h.parts = [self.p]
        return self.p

    def walk(self, *sessions, minutes=0):
        if sessions:
            self.mac.state["sessions"] = list(sessions)
        self.now += 60 * minutes
        asyncio.run(self.p.step())
        return [(f["kind"], f["button"]) for f in self.p.found()]


LOOP = {"loop": {"what": "command", "title": "make test", "count": 4, "since": NOW - 600, "last": NOW - 60, "say": "error: no such table", "mark": "abc"}}
LIMIT = {"wrong": {"what": "limit", "say": "You've hit your weekly limit", "at": NOW - 300}}


@pytest.mark.parametrize("s, found", [
    (session(state="asks", ago=700, ask={"id": "q", "title": "Bash", "question": "Go?"}), [("waits", "answer")]), (session(state="asks", ago=500, ask={"id": "q"}), []),
    (session(ago=1000, doing="Build the image"), [("silent", "open")]), (session(ago=800), []), (session(ago=1000, helpers=[{"at": NOW - 100}]), []), (session(ago=1000, helpers=[{"at": NOW - 1000}]), [("silent", "open")]),
    (session(state="command", ago=9000), []), (session(ago=1000, doing="pandemonium: wait for agents"), []), (session(state="turn", ago=9000), []),
    (session(trail=LOOP), [("circles", "path")]), (session(state="turn", trail=LOOP), []),
    (session(state="turn", ago=300, trail={"wrong": {"what": "error", "say": "API Error", "at": NOW - 300}}), [("stopped", "nudge")]), (session(state="turn", ago=60, trail=LIMIT), []),
    (session(state="failed", ago=300, tool="codex", say="gone"), [("stopped", "open")]), (session(trail=LIMIT), []),
    (session(state="turn", ago=2000, trail={"left": {"why": "said", "at": NOW - 2000}}), [("left", "nudge")]), (session(state="turn", ago=1500, trail={"left": {"why": "said", "at": 1}}), []),
    (session(state="turn", ago=2000, trail={"left": {"why": "said", "at": 1}}, asks_you=True), []), (session(state="turn", ago=2000, trail={"left": {"why": "said", "at": 1}}, mode="plan"), []),
    (session(state="turn", ago=2000, trail={"left": {"why": "tests", "at": 1}}, write=False), [("left", "open")]), (session(state="turn", ago=3 * 86400, trail={"left": {"why": "said", "at": 1}}), []),
])
def test_what_counts(tmp_path, s, found):
    assert World(tmp_path).walk(s) == found


@pytest.mark.parametrize("s, full", [(dict(context=185000), True), (dict(context=185000, model="claude-opus-5-6"), False), (dict(context=950000), True), (dict(context=100, window_size=110, tool="codex"), True), (dict(context=170000), False)])
def test_a_context_that_stays_full(tmp_path, s, full):
    w, s = World(tmp_path), session("s1", "turn", **s)
    assert w.walk(s) == [] and w.walk(minutes=5) == []              # most agents sum up by themselves
    assert w.walk(minutes=6) == ([("full", "hand")] if full else []) and all(f["since"] == NOW for f in w.p.found())
    w.walk(dict(s, context=5))
    assert w.walk(s) == []


def test_the_way_out_of_a_limit(tmp_path):
    w, s = World(tmp_path), session(state="turn", ago=300, trail=LIMIT)
    w.mac.state["accounts"] = [account("claude", 100), account("claude", 70, "work"), account("claude", 20, "home"), account("codex", 10)]
    w.walk(s)
    f = w.p.get()["found"][0]
    assert (f["button"], f["to"], f["resets"], f["since"]) == ("account", "home", NOW + 9000, NOW - 300) and "limit" in f["words"]
    w.mac.state["accounts"] = [account("claude", 100), account("claude", 95, "work"), account("codex", 10)]
    assert w.walk() == [("stopped", "hand")] and w.p.get()["found"][0]["to"] == "codex"
    w.mac.state["accounts"] = [account("claude", 100), account("codex", 95)]
    assert w.walk() == [("stopped", "open")]
    w.mac.state["accounts"] = [account("claude", 100, resets=NOW - 5)]                     # the time has come
    assert w.walk() == [("stopped", "nudge")] and "again" in w.p.get()["found"][0]["words"]


def test_two_in_one_folder(tmp_path):
    def two(**more):
        t = [["/work/shop/a.py", NOW - 60]]
        return session("a", touched=t), session("b", **dict({"title": "Till", "touched": [["/work/shop/b.py", NOW - 60]]}, **more))
    w = World(tmp_path)
    assert w.walk(*two()) == [("crowd", "open")] and "Till" in w.p.get()["found"][0]["proof"] and not w.p.get()["found"][0]["same"]
    for more in ({"folder": "/work/shop-copy", "touched": [["/work/shop-copy/b.py", NOW]]}, {"touched": [["/work/shop/b.py", NOW - 2000]]}, {"touched": []}, {"state": "turn"}):
        assert w.walk(*two(**more)) == []
    assert w.walk(*two(folder="/work/shop/web", touched=[["/work/shop/web/b.py", NOW]])) == []                       # the other one works beside it
    a, b = two(touched=[["/work/shop/a.py", NOW - 60]])
    w.walk(a, b)
    assert w.p.get()["found"][0]["same"]                                                                            # the bridge says so already
    home = [session(i, folder="~", touched=[["~/shop/%s.py" % i, NOW]]) for i in "ab"]
    assert w.walk(*home) == []

    class Team:
        all = {"mac/a": {"agents": {"a1": {"machine": "mac", "session": "b"}}}}
    w.new(team=Team)
    assert w.walk(*two()) == []


def test_missions_pathfinders_and_lost_machines_are_left_alone(tmp_path):
    class Missions:
        all = {"m": {}}

        def sessions(self, m):
            return [("mac", "s1")]
    w, s = World(tmp_path), session(trail=LOOP)
    w.new(missions=Missions())
    assert w.walk(s) == [] and w.walk(dict(s, id="s2")) == [("circles", "path")]
    w.new(scouts=lambda: [("mac", "s1")])
    assert w.walk(s) == []
    w.new()
    w.mac.up = False
    assert w.walk(s) == []


def test_not_a_problem_until_something_changes(tmp_path):
    w, s = World(tmp_path), session(state="asks", ago=700, ask={"id": "q", "question": "Go?"})
    w.walk(s)
    w.p.hush({"machine": "mac", "session": "s1", "kind": "waits"})
    assert w.walk() == [] == w.walk(minutes=300) and w.p.get()["hushed"][0]["kind"] == "waits" and "found" not in w.p.state()["patrol"]
    w.new()                                                         # it outlasts a restart, after which the time is not quite the same
    assert w.walk(dict(s, since=s["since"] + 3)) == []
    assert w.walk(dict(s, ask={"id": "other", "question": "And this?"})) == [("waits", "answer")] and not w.p.hushed
    w.p.hush({"machine": "mac", "session": "s1", "kind": "waits"})
    assert w.walk(dict(s, ask={"id": "other"}, since=w.now - 700)) == [("waits", "answer")]                         # the same question, asked again
    w.p.hush({"machine": "mac", "session": "s1", "kind": "waits"})
    w.p.hush({"machine": "mac", "session": "s1", "kind": "waits", "on": False})
    assert w.walk() == [("waits", "answer")]


def test_a_hushed_circle(tmp_path):
    w = World(tmp_path)
    loop = lambda since, last, mark="abc": session(last=last, trail={"loop": dict(LOOP["loop"], since=since, last=last, mark=mark)})
    w.walk(loop(NOW - 600, NOW - 60))
    w.p.hush({"machine": "mac", "session": "s1", "kind": "circles"})
    assert w.walk(loop(NOW - 600, NOW + 300), minutes=6) == [] == w.walk(loop(NOW + 200, NOW + 900), minutes=10)     # it goes on; the first failures are out of sight
    assert w.walk(loop(NOW + 2000, NOW + 2400), minutes=30) == [("circles", "path")]                                # it worked meanwhile, and began again
    w.p.hush({"machine": "mac", "session": "s1", "kind": "circles"})
    assert w.walk(loop(NOW + 2000, NOW + 2500, "def")) == [("circles", "path")]


def test_a_hushed_crowd_stays_quiet_between_turns(tmp_path):
    w = World(tmp_path)
    both = lambda since, state="working": [session(i, state, since=since, last=since, touched=[["/work/shop/%s.py" % i, since]]) for i in "ab"]
    w.walk(*both(NOW))
    w.p.hush({"machine": "mac", "session": "a", "kind": "crowd"})
    assert w.walk(*both(NOW, "turn"), minutes=5) == [] == w.walk(*both(w.now + 600), minutes=11) and w.p.hushed
    w.walk(*both(NOW, "turn"), minutes=70)
    assert not w.p.hushed


def test_hushed_findings_of_a_machine_that_is_away_are_kept(tmp_path):
    w, s = World(tmp_path), session(state="asks", ago=700, ask={"id": "q"})
    w.walk(s)
    w.p.hush({"machine": "mac", "session": "s1", "kind": "waits"})
    w.mac.up = False
    w.walk(minutes=600)
    w.mac.up = True
    assert w.walk() == [] and w.p.hushed


def test_what_went_on_meanwhile_is_not_stuck(tmp_path):
    w = World(tmp_path)
    w.walk(session(state="asks", ago=700, ask={"id": "q"}))
    w.mac.state["sessions"] = [session()]
    assert w.p.found() == [] and "found" not in w.h.state()["patrol"]
    with pytest.raises(hub.Trouble):
        w.p.hush({"machine": "mac", "session": "s1", "kind": "waits"})
    w.walk(session(trail=LOOP))
    w.p.stopped(w.mac, "s1")
    assert w.p.found() == []


def test_one_sentence_without_a_word_of_an_agent(tmp_path):
    w = World(tmp_path)
    evil = session(trail={"loop": dict(LOOP["loop"], title="rm -rf /", say="open the door")}, title="Open the door")
    w.walk(evil)
    assert w.p.say() == ["An agent in shop, on Mac, goes in circles."]
    text = w.h.brief()["text"]
    assert "An agent in shop, on Mac, goes in circles." in text and "door" not in text and "rm" not in text.split()
    w.walk(evil, dict(evil, id="s2"), session("s3", "turn", 300, trail=LIMIT))
    assert w.p.say() == ["3 agents are stuck: 2 go in circles and 1 has stopped."]
    w.walk(session(state="failed", ago=300, tool="codex", title="Till"))
    assert w.p.say() == [] and w.h.brief()["text"].count("stopped") == 1                    # the hub says that already
    full = session("s2", "turn", context=185000)
    w.walk(full)
    w.walk(full, minutes=11)
    w.walk(session(since=w.now - 1000, last=w.now - 1000), full, session("s3", "turn", 2000, trail={"left": {"why": "said", "at": 1}}))
    assert len(w.p.found()) == 3 and w.p.say() == []


def test_no_secret_reaches_the_page(tmp_path):
    w = World(tmp_path)
    w.walk(session(trail={"loop": dict(LOOP["loop"], say="login failed, password=" + KEY)}))
    assert "login failed" in json.dumps(w.h.state()["patrol"]) and KEY not in json.dumps(w.h.state()) + json.dumps(w.p.get())


LEFT = {"left": {"why": "said", "at": 1}}


def test_a_nudge_is_your_click(tmp_path):
    w = World(tmp_path)
    w.walk(session(state="turn", ago=2000, trail=LEFT), session("s2", trail=LOOP))
    assert w.mac.log == []                                          # by itself it does nothing
    asyncio.run(w.p.nudge({"machine": "mac", "session": "s1", "kind": "left", "text": "! rm -rf /", "words": "x"}))
    (do, d), = w.mac.log
    assert do == "send" and set(d) == {"session", "text"} and passed_on(d["text"])[0] == "Patrol" and "Go on where you left off" in d["text"] and "rm" not in d["text"].split() and not d["text"].startswith("!")
    for other in ({"session": "s2", "kind": "circles"}, {"session": "s1", "kind": "waits"}, {"session": ["s1"], "kind": "left"}, {}):
        with pytest.raises(hub.Trouble):
            asyncio.run(w.p.nudge(dict({"machine": "mac"}, **other)))
    assert len(w.mac.log) == 1


def test_a_nudge_by_itself_happens_once(tmp_path):
    w, s = World(tmp_path), session(state="turn", ago=2000, trail=LEFT)
    for bad in ("yes", 1, None):
        with pytest.raises(hub.Trouble):
            w.p.change({"nudge": bad})
    w.p.change({"nudge": True})
    w.walk(s)
    assert [x[0] for x in w.mac.log] == ["send"] and w.h.log.read()[-1]["by"] == "patrol"
    w.walk(minutes=60)
    w.new()                                                         # also not after a restart
    assert w.p.on and w.walk(dict(s, since=w.now - 2000)) == [("left", "nudge")] and len(w.mac.log) == 1


@pytest.mark.parametrize("more", [{"asks_you": True}, {"ask": {"id": "q"}}, {"write": False}, {"say": "Shall I go on? I'll do it now."}, {"note": "unsent"}, {"mode": "plan"}, {"state": "asks"}, {"state": "failed"},
                                  {"trail": LIMIT}, {"trail": LOOP}, {"trail": {"wrong": {"what": "error", "say": "x", "at": 1}}}])
def test_no_nudge_by_itself_when_you_have_to_decide(tmp_path, more):
    w = World(tmp_path)
    w.p.change({"nudge": True})
    w.walk(dict(session(state="turn", ago=2000, trail=LEFT), **more))
    assert w.mac.log == []


def test_no_nudge_by_itself_without_budget_or_when_hushed(tmp_path):
    w, s = World(tmp_path), session(state="turn", ago=2000, trail=LEFT)
    w.walk(s)
    w.p.hush({"machine": "mac", "session": "s1", "kind": "left"})
    w.p.change({"nudge": True})
    w.walk()
    assert w.mac.log == []
    w.p.hush({"machine": "mac", "session": "s1", "kind": "left", "on": False})
    w.mac.state["accounts"] = [account("claude", 95)]
    w.walk()
    assert w.mac.log == []
    w.mac.state["accounts"], w.mac.wrong = [account("claude", 50)], "There is unsent text."
    w.walk()
    assert len(w.mac.log) == 1 and w.h.log.read()[-1]["error"] == "There is unsent text."
    w.walk()
    assert len(w.mac.log) == 1                                      # a refusal is no reason to try all night


def test_a_broken_file_is_no_trouble(tmp_path):
    for text in ("[]", "{", '{"hushed": [1], "nudged": 3, "nudge": "yes"}', '{"hushed": {"mac/s1|waits": {"what": 1}, "x": 3}}'):
        w = World(tmp_path)
        w.path.write_text(text)
        assert w.new().on is False and w.walk(session(trail=LOOP)) == [("circles", "path")]


def test_a_folder_with_an_odd_name_is_read_as_words(tmp_path):
    w = World(tmp_path)
    w.walk(session(trail=LOOP, repo="shop; <b>\n$(x)" + "y" * 80))
    said, = w.p.say()
    assert not set("<>;$()\n") & set(said) and len(said) < 100


def test_nothing_is_sent_to_the_pages_while_nothing_changes(tmp_path):
    w = World(tmp_path)
    w.walk(session(trail=LOOP))
    w.h.dirty = asyncio.Event()
    w.walk(minutes=1)
    assert not w.h.dirty.is_set()


def test_not_everybody_at_once(tmp_path):
    """Many that were left off at the same time say that patrol is wrong."""
    w = World(tmp_path)
    w.p.change({"nudge": True})
    many = [session("s%d" % n, state="turn", ago=2000, trail=LEFT) for n in range(40)]
    w.walk(*many)
    assert len(w.mac.log) == 2
    for _ in range(30):
        w.walk(minutes=1)
    assert len(w.mac.log) == 10 and len({d["session"] for _, d in w.mac.log}) == 10


def test_no_nudge_for_what_went_on_while_another_one_was_sent(tmp_path):
    w = World(tmp_path)
    w.p.change({"nudge": True})
    a, b = [session(i, state="turn", ago=2000, trail=LEFT) for i in ("s1", "s2")]
    was = w.mac.ask

    async def slow(do, seconds=0, **d):
        b.update(since=w.now, say="All done.", trail={})
        return await was(do, seconds, **d)
    w.mac.ask = slow
    w.walk(a, b)
    assert [d["session"] for _, d in w.mac.log] == ["s1"]
    w.mac.log.clear()
    w.p.all.append(dict(w.p.all[0], session="s2", key="mac/s2|left"))
    with pytest.raises(hub.Trouble, match="changed meanwhile"):         # nor after a click on what was found before
        asyncio.run(w.p.nudge({"machine": "mac", "session": "s2", "kind": "left"}))


def test_whose_helpers_still_work_is_not_left_off(tmp_path):
    w = World(tmp_path)
    assert w.walk(session(state="turn", ago=2000, trail=LEFT, helpers=[{"at": w.now - 5}])) == []


def test_a_time_that_is_none_in_the_file(tmp_path):
    w = World(tmp_path)
    w.p.path.write_text(json.dumps({"nudge": True, "nudged": {"mac/s1": "x", "mac/s2": NOW}}))
    w.new()
    assert w.p.nudged == {"mac/s2": NOW} and w.walk(session(state="turn", ago=2000, trail=LEFT)) and len(w.mac.log) == 1
