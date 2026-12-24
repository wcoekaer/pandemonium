import asyncio
import json
import subprocess
import sys
import tempfile

import pytest

from pandemonium import config, hub

FAKE = """
import json, sys
print("Welcome to this server!")
print(json.dumps({"hello": "x"}))
print(json.dumps({"state": {"sessions": [
    {"id": "s1", "repo": "shop-ios", "folder": "~/git/shop-ios", "title": "Fix the cart", "tool": "claude", "state": "asks", "since": 1, "last": 1, "say": "", "touched": [["~/git/shop-ios/a.swift", 100], ["~/.claude/x.md", 100]],
     "ask": {"id": "q", "title": "", "body": "make test", "question": "Do you want to proceed?", "options": [{"label": "Yes"}, {"label": "No"}]}},
    {"id": "s2", "repo": "shop-ios", "folder": "~/git/shop-ios", "title": "Speed", "tool": "codex", "state": "working", "since": 1, "last": 1, "say": "On it", "touched": [["~/git/shop-ios/a.swift", 120], ["~/.claude/x.md", 100]]}],
    "links": [], "load": 0.5}}), flush=True)
sys.stdin.buffer.read(%d)
for line in sys.stdin:
    d = json.loads(line)
    if d["do"] == "die": sys.exit()
    if d["do"] == "search": print(json.dumps({"re": d["id"], "ok": {"found": [{"id": "s9", "tool": "claude", "last": 5, "count": 1, "hits": [], "title": "Old", "repo": "shop-ios", "folder": "~"}], "back": 3, "full": False}}), flush=True)
    elif d["do"] == "refuse": print(json.dumps({"re": d["id"], "error": "No."}), flush=True)
    else: print(json.dumps({"re": d["id"], "ok": {"entries": [{"id": "e", "text": d["do"]}], "more": False}}), flush=True)
"""


def run(work, **more):
    async def main():
        h = hub.Hub(config.complete(dict({"data": tempfile.mkdtemp(), "machines": [{"id": "a"}, {"id": "b"}], "projects": [{"name": "Phones", "match": ["*-ios"]}]}, **more)))
        for x in h.links.values():
            x.command = lambda size: [sys.executable, "-c", FAKE % size]
        h.start()
        try:
            return await asyncio.wait_for(work(h), 20)
        finally:
            await h.stop()
    return asyncio.run(main())


async def until(check):
    while not check():
        await asyncio.sleep(.05)


def test_the_agent_in_one_piece_starts():
    program = hub.bundle()
    p = subprocess.run([sys.executable, "-c", hub.START % len(program)], input=program, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=20)
    assert json.loads(p.stdout.splitlines()[0])["hello"], p.stderr


def test_state_projects_and_refusals():
    async def work(h):
        await until(lambda: len(h.state()["sessions"]) == 4)
        s = h.state()
        assert [m["up"] for m in s["machines"]] == [True, True] and s["sessions"][0]["project"] == "Phones"
        with pytest.raises(hub.Trouble, match="No."):
            await h.link("a").ask("refuse")
        with pytest.raises(hub.Trouble, match="no such machine"):
            h.link("zzz")
    run(work)


def test_a_machine_that_drops_comes_back_and_goes_on():
    async def work(h):
        a, got = h.link("a"), []
        await until(lambda: a.up)
        first = await a.watch("s1", lambda m, s, entries, again=None: got.append((m, s, entries, bool(again))))
        assert first["entries"][0]["text"] == "watch"
        with pytest.raises(hub.Trouble, match="lost"):
            await a.ask("die")
        assert not h.state()["machines"][0]["up"] and h.state()["sessions"], "what was known stays visible"
        assert h.link("b").up
        with pytest.raises(hub.Trouble, match="not connected"):
            await a.ask("watch")
        await until(lambda: got)
        assert got[0][:2] == ("a", "s1") and got[0][3]
    run(work)


def test_commands_for_a_far_machine():
    h = hub.Hub(config.complete({"machines": [{"id": "far", "ssh": "you@build.example.com", "options": ["-p", "2222"]}, {"id": "here"}]}))
    c = h.terminal("far", ["tmux", "attach", "-t", "=it's"])
    assert c[0] == "ssh" and "-tt" in c and "-T" not in c and c[-3:-1] == ["--", "you@build.example.com"] and c[-1].endswith("""tmux attach -t '=it'"'"'s'""")
    assert h.terminal("here", ["tmux"]) == ["tmux"]


def test_a_machine_with_an_old_python3_names_a_newer_one():
    h = hub.Hub(config.complete({"machines": [{"id": "old", "ssh": "you@old.example.com", "python": "python3.12"}, {"id": "new", "ssh": "you@new.example.com"}]}))
    assert h.links["old"].command(5)[-1].startswith("exec python3.12 -u -c ") and h.links["new"].command(5)[-1].startswith("exec python3 -u -c ")
    for bad in ("-c", "python3; id", "$(id)", "", 3.12, ["python3"]):
        with pytest.raises(config.Problem):
            config.complete({"machines": [{"id": "old", "ssh": "you@old.example.com", "python": bad}]})


@pytest.mark.parametrize("bad", [{"machines": [{"id": "A b"}]}, {"machines": [{"id": "a"}, {"id": "a"}]}, {"machines": [{"id": "a", "ssh": "-oProxyCommand=x"}]}])
def test_bad_configuration(bad):
    with pytest.raises(config.Problem):
        config.complete(bad)


def test_the_example_configuration_loads():
    from pathlib import Path
    c = config.load(Path(__file__).resolve().parent.parent / "config.example.yaml")
    assert config.project(c["projects"], "app-ios", "~/git/app-ios") == "Phone apps"
    assert config.project(c["projects"], "api", "~/work/shop/api") == "Shop" and config.project(c["projects"], "other", "~/other") == "other"


def test_accounts_are_remembered(tmp_path):
    c = config.complete({"machines": [{"id": "a"}], "data": str(tmp_path)})
    h, old, new = hub.Hub(c), {"tool": "claude", "id": "1", "name": "one", "windows": [{"used": 40}], "at": 10}, {"tool": "claude", "id": "2", "name": "two", "windows": [], "at": 0}
    for a in (old, dict(old, windows=[], at=0), new):
        h.links["a"].state = {"accounts": [a]}
        h.state()
    assert [(a["name"], a["windows"]) for a in hub.Hub(c).state()["accounts"]] == [("one", [{"used": 40}]), ("two", [])]


def test_two_agents_in_the_same_file_and_what_was_written_down():
    async def work(h):
        await until(lambda: h.links["a"].up and h.links["b"].up and len(h.known) == 4)
        state = h.state()
        assert [(c["machine"], c["a"], c["b"], c["files"], c["at"]) for c in state["clashes"]] == [(m, "s1", "s2", ["~/git/shop-ios/a.swift"], 120) for m in ("a", "b")]
        assert "touched" not in state["sessions"][0]
        notes = h.history.read()
        assert len(notes) == 4 and {(n["s"], n["st"], n["t"], n.get("say")) for n in notes} >= {("a/s1", "asks", "Fix the cart", "Do you want to proceed?"), ("b/s2", "working", "Speed", None)}
        h.links["a"].state["sessions"].pop()
        h.changed()
        await until(lambda: len(h.known) == 3)
        assert {k: v for k, v in h.history.read()[-1].items() if k != "at"} == {"k": "x", "s": "a/s2"}
        assert h.brief()["text"] == "2 agents need you. Fix the cart, on a, asks: Do you want to proceed? Fix the cart, on b, asks: Do you want to proceed? One agent is working."
        got = await h.search("Old cart")
        assert [(s["machine"], s["project"]) for s in got["found"]] == [("a", "Phones"), ("b", "Phones")] and got["partly"][0]["back"] == 3
        with pytest.raises(hub.Trouble, match="three letters"):
            await h.search("ab")
    run(work)


def test_an_odd_record_does_not_stop_the_updates(caplog):
    async def work(h):
        await until(lambda: h.links["a"].up and h.links["b"].up)
        seen = []
        h.listeners.add(seen.append)
        h.links["a"].state = {"sessions": [{"id": "s1", "repo": "", "folder": ""}]}
        h.changed()
        await until(lambda: seen)
        h.changed()
        await until(lambda: len(seen) > 1)
        assert "went wrong while looking" in caplog.text
    run(work)


def test_one_broken_part_does_not_take_the_page_with_it(tmp_path):
    h = hub.Hub(config.complete({"machines": [], "data": str(tmp_path)}))

    class Bad:
        def state(self):
            raise TypeError("old data")

    class Good:
        def state(self):
            return {"good": 1}
    h.parts += [Bad(), Good()]
    assert h.state()["good"] == 1 and h.state()["machines"] == []
