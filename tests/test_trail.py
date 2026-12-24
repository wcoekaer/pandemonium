import time

import pytest

from pandemonium.agent import claude, codex, trail
from tests.test_claude import call, follow, rec, result, says, words, you


def ran(n, command="make test", out="Exit code 2\nmake: *** [test] Error 2\nerror: no such table: carts", ok=False, name="Bash", at=None):
    return {"id": "t%d" % n, "at": at if at is not None else n * 60, "kind": "tool", "name": name, "title": command, "detail": command, "state": "done" if ok else "failed", "output": out}


def say(n, text, **more):
    return dict({"id": "s%d" % n, "at": n * 60, "kind": "say", "text": text}, **more)


def ask(n, text="Fix it"):
    return {"id": "y%d" % n, "at": n * 60, "kind": "you", "text": text}


def test_the_same_command_with_the_same_error():
    assert "loop" not in trail.walk([ask(0), ran(1), ran(2)])
    got = trail.walk([ask(0), ran(1), ran(2), ran(3)])["loop"]
    assert (got["what"], got["title"], got["count"], got["since"], got["last"]) == ("command", "make test", 3, 60, 180) and got["say"] == "error: no such table: carts"
    assert trail.walk([ask(0), ran(1), ran(2), ran(3), ran(4)])["loop"]["mark"] == got["mark"]                              # still the same circle
    assert trail.walk([ask(0), ran(1), ran(2, "make test 2>&1 | tail -20"), ran(3, "make  test | tail -5")])["loop"]["count"] == 3      # only another way to look at it


@pytest.mark.parametrize("steps", [
    [ran(1), ran(2), ran(3, ok=True, out="fine"), ran(4), ran(5)],                                          # it worked in between
    [ran(1), ran(2), ask(3), ran(4), ran(5)],                                                               # you said something new
    [ran(1), ran(2, out="Exit code 1\nerror: one"), ran(3, out="Exit code 1\nerror: two"), ran(4, out="Exit code 1\nerror: three")],       # it gets somewhere
    [ran(1, at=60), ran(2, at=70), ran(3, at=80)],                                                          # three tries in a few seconds
    [ran(n, "grep -r cart src", "Exit code 1") for n in range(1, 6)],                                       # an answer, not an error
    [ran(n, "diff a b", "Exit code 1\n< error\n> none") for n in range(1, 6)],
    [ran(n, "sleep 20; curl -sf http://localhost:8080/health", "Exit code 7\ncurl: (7) error") for n in range(1, 6)],                      # it waits for something
    [ran(n, "rm x", "The user doesn't want to proceed with this tool use.") for n in range(1, 6)],          # you said no
    [ran(1), ran(2), ran(3)] + [ran(n, "echo %d" % n, "fine", True) for n in range(4, 14)],                 # it does something else now
    [ran(n, "cat %d" % n, "Exit code 1\ncat: no such file %s" % "abcdefgh"[n]) for n in range(1, 8)],
])
def test_no_circle(steps):
    assert "loop" not in trail.walk([ask(0)] + steps)


def test_five_failures_whatever_the_error():
    steps = [ran(n, out="Exit code 1\nerror: %s" % "abcdef"[n]) for n in range(1, 6)]
    assert "loop" not in trail.walk(steps[:4]) and trail.walk(steps)["loop"]["count"] == 5


def test_the_same_error_from_different_commands():
    steps = [ran(n, "try-%d" % n, "Exit code 1\n12:0%d:00 ERROR cannot reach 0x7f%d after %d.3s at line %d" % (n, n, n, n)) for n in range(1, 5)]
    assert "loop" not in trail.walk(steps[:3])
    got = trail.walk(steps)["loop"]
    assert got["what"] == "error" and got["count"] == 4 and got["title"] == "try-4" and "cannot reach" in got["say"]
    assert "loop" not in trail.walk(steps + [ran(6, "try-3", "ok", True)])


def test_tests_are_judged_by_what_they_say():
    """Behind a pipe the exit code says nothing."""
    bad = lambda n, k=2: ran(n, "pytest -q | tail -3", "FAILED test_a.py::test_b - KeyError\n%d failed, 40 passed in %d.1s" % (k, n), True)
    assert trail.walk([bad(1), bad(2), bad(3)])["loop"]["count"] == 3
    assert "loop" not in trail.walk([bad(1, 9), bad(2, 5), bad(3, 2)])                                      # fewer each time
    assert "loop" not in trail.walk([bad(1), bad(2), ran(3, "pytest -q | tail -3", "42 passed in 3s", True), bad(4)])


@pytest.mark.parametrize("text, yes", [
    ("Fixed the first one. Now I'll run the tests.", True), ("Now the second part:", True), ("Let me check the other file.", True), ("I'm going to update the README next.", True), ("**Next, I'll wire it up.**", True),
    ("All done.", False), ("Let me know what you think.", False), ("I'll wait for your answer.", False), ("Should I run the tests?", False), ("I'll merge it when you say so.", False), ("I will report back once the build is finished.", False),
    ("Now I'll run the tests.\n\nEverything passes.", False), ("Here is how to do it:\n\n```\nmake test\n```", False), ("Run this yourself:", False), ("The options are:", False), ("I'll leave it as it is.", False), ("I won't touch the rest.", False),
    ("If you want, I'll do the rest.", False), ("Next, I would look at the cache.", False), ("Now it works.", False),
    ("I'll fix it if you like.", False), ("Now I'll run the tests again when the server is up.", False), ("Next I'll change the other one. Is that right?", False),
])
def test_what_sounds_like_going_on(text, yes):
    got = trail.walk([ask(0), ran(1, ok=True, out="ok"), say(2, text)])
    assert (got.get("left") == {"why": "said", "at": 120}) == yes, got


def test_nothing_is_left_off_after_more_happened():
    more = [ask(0), say(1, "Now I'll run the tests.")]
    assert trail.walk(more)["left"]
    for last in (ran(2, ok=True, out="ok"), ask(2, "[Request interrupted by user]"), {"id": "n", "at": 120, "kind": "note", "text": "Interrupted."}):
        assert "left" not in trail.walk(more + [last])


def test_failed_tests_that_it_does_not_mention():
    bad = ran(1, "pytest -q", "Exit code 1\n2 failed, 40 passed in 1s")
    assert trail.walk([ask(0), bad, say(2, "The cart is finished.")])["left"] == {"why": "tests", "at": 120}
    for text in ("The cart is finished, but two tests fail.", "Two tests are still red.", "The tests do not pass yet.", "Shall I go on?"):
        assert "left" not in trail.walk([ask(0), bad, say(2, text)])
    assert "left" not in trail.walk([ask(0), bad, ran(2, "pytest -q", "42 passed in 1s", True), say(3, "Finished.")])
    assert "left" not in trail.walk([ask(0), bad, ran(2, "pytest -q > log; grep -c x log", "3", True), say(3, "Finished.")])           # nobody can say how that ended
    assert "left" not in trail.walk([ask(0), bad, say(2, "They fail as before."), ask(3, "Leave them"), say(4, "Fine.")])


def test_a_running_command_and_since_when():
    got = trail.walk([ask(0), ran(1, ok=True, out="ok"), dict(ran(2, "make image"), state="running")])
    assert got == {"runs": 120}


def test_a_claude_that_was_stopped(tmp_path):
    def wrong(n, kind, text):
        return rec("assistant", n, isApiErrorMessage=True, error=kind, message={"model": "<synthetic>", "content": [words(text)], "usage": {}})
    _, t = follow(tmp_path, you(1, "Go"), wrong(2, "rate_limit", "You've hit your weekly limit · resets Jan 9 at 8am"))
    got = trail.walk(t.recent())["wrong"]
    assert got["what"] == "limit" and got["at"] == t.reader.last_at and "weekly limit" in got["say"] and "left" not in trail.walk(t.recent())
    _, t = follow(tmp_path, you(1, "Go"), wrong(2, "server_error", "API Error: 529 Overloaded"))
    assert trail.walk(t.recent())["wrong"]["what"] == "error"
    _, t = follow(tmp_path, you(1, "Go"), wrong(2, "server_error", "API Error: 529 Overloaded"), says(3, words("Done.")))
    assert "wrong" not in trail.walk(t.recent())


def test_a_codex_that_was_stopped():
    assert trail.walk([ask(0)], "You've hit your usage limit. Try again at 8:00 PM.")["wrong"]["what"] == "limit"
    assert trail.walk([ask(0)], "stream disconnected")["wrong"] == {"what": "error", "say": "stream disconnected", "at": 0}


def test_a_real_transcript_goes_in_circles(tmp_path):
    lines = [you(1, "Fix the login")]
    for n in range(2, 8, 2):
        lines += [says(n, call("t%d" % n, "Bash", command="make test", description="Run the tests")), result(n + 1, "t%d" % n, "Exit code 2\nerror: no such table: carts", error=True)]
    _, t = follow(tmp_path, *lines)
    assert trail.walk(t.recent())["loop"]["title"] == "make test"


def test_a_codex_command_that_fails():
    item = {"type": "commandExecution", "id": "c", "command": "/bin/zsh -lc 'make test'", "status": "failed", "exitCode": 2, "aggregatedOutput": "error: no such table: carts"}
    got = trail.walk([codex.entry(dict(item, id="c%d" % n), n * 60) for n in range(1, 4)])
    assert got["loop"]["count"] == 3 and got["loop"]["title"] == "make test"
    assert "loop" not in trail.walk([codex.entry(dict(item, id="c%d" % n, status="declined", aggregatedOutput=None), n * 60) for n in range(1, 6)])


def test_only_what_changed_is_looked_at_again(monkeypatch):
    seen = []
    monkeypatch.setattr(trail, "walk", lambda entries, error="": seen.append(len(entries)) or {"n": len(entries)})
    t = trail.Trail()
    assert t.of("a", lambda: [1], "", ("working", 1), 0) == {"n": 1} == t.of("a", lambda: [1, 2], "", ("working", 1), 9)       # nothing new
    assert t.of("a", lambda: [1, 2], "", ("working", 2), 1) == {"n": 1}                                       # new, but it was just looked at
    assert t.of("a", lambda: [1, 2], "", ("turn", 2), 2) == {"n": 2} == t.of("a", lambda: [1, 2], "", ("turn", 2), 60) and seen == [1, 2]
    assert t.of("a", lambda: [1, 2, 3], "", ("turn", 3), 60) == {"n": 3}
    t.keep({"b"})
    assert not t.known


def test_odd_entries_do_no_harm():
    assert trail.walk([{"id": "x", "at": None, "kind": "tool"}, {"id": "y", "at": 5, "kind": "say"}, {"kind": "new"}]) == {}
    assert claude.Reader                                        # the readers are not needed for this


def test_the_machine_tells_the_hub(tmp_path, monkeypatch):
    """Both tools end up in the same field, and it goes no further than the hub."""
    from pandemonium import config, hub
    from pandemonium.agent.claude import Sessions
    from pandemonium.agent.machine import Machine
    monkeypatch.setattr(trail, "EVERY", 0)
    m = Machine(claude=Sessions(str(tmp_path)))
    t = codex.Thread({"id": "th", "cwd": "/work/shop", "updatedAt": 5, "status": {"type": "idle"}, "preview": "Cart"})
    for n in range(1, 4):
        t.put(ran(n, name="Command"))
    got = m.codex_state("th", t, m.codex)
    assert got["state"] == "turn" and got["trail"]["loop"]["count"] == 3
    t.error, t.last = "You've hit your usage limit.", 9
    assert m.codex_state("th", t, m.codex)["trail"]["wrong"]["what"] == "limit"
    q = codex.Thread({"id": "q", "cwd": "/work/shop", "updatedAt": 2000, "status": {"type": "active"}})
    q.asks[1] = ["item/commandExecution/requestApproval", {"command": "make", "startedAtMs": 1500000}, {}]
    asks = m.codex_state("q", q, m.codex)
    assert (asks["state"], asks["since"], asks["last"]) == ("asks", 1500, 2000)                             # patrol counts from when it was asked
    h = hub.Hub(config.complete({"machines": [{"id": "mac"}], "data": str(tmp_path / "data")}))
    h.links["mac"].state = {"sessions": [got]}
    assert "trail" not in h.state()["sessions"][0] and h.session("mac", "th")["trail"]["loop"]


@pytest.mark.parametrize("command", ["gh pr checks 12", "ssh pi true", "nc -z localhost 80", "pg_isready", "make db && until make ping; do sleep 1; done", "kubectl get pods"])
def test_waiting_is_no_circle(command):
    assert "loop" not in trail.walk([ask(0)] + [ran(n, command, "Exit code 1\nerror: not yet") for n in range(1, 9)])


@pytest.mark.parametrize("command", ["typeorm migration:run", "static-build.sh", "agent-build", "go build ./cmd/retry", "npm run test-watch.js"])
def test_names_that_only_look_like_it(command):
    assert trail.walk([ask(0)] + [ran(n, command, "Exit code 1\nerror: no such table") for n in range(1, 5)])["loop"]["count"] == 4


def test_a_wider_run_that_passes_ends_it():
    fine = "===== 40 passed in 2.0s ====="
    bad = [ran(n, "pytest -x tests/test_cart.py::test_total", "Exit code 1\nE  assert 1 == 2\n1 failed in 1s") for n in range(1, 4)]
    assert trail.walk([ask(0)] + bad)["loop"]
    assert "loop" not in trail.walk([ask(0)] + bad + [ran(4, "pytest tests", fine, ok=True)]) and "loop" not in trail.walk([ask(0)] + bad + [ran(4, "pytest -q", fine, ok=True)])
    assert trail.walk([ask(0)] + bad + [ran(4, "pytest tests/test_pay.py", fine, ok=True)])["loop"] and trail.walk([ask(0)] + bad + [ran(4, "make", "fine", ok=True)])["loop"]


def test_a_command_without_end_takes_no_time():
    began = time.time()
    for _ in range(200):
        trail.same("make " + "2>&1 " * 2000)
    assert time.time() - began < 2


@pytest.mark.parametrize("text", ["I'll check again in an hour.", "I'll run it again in 10 minutes.", "I'll look at 9 in the morning."])
def test_a_time_that_it_names_is_no_turn_left_off(text):
    assert not trail.goes_on(text) and trail.goes_on("I'll run the tests.")
