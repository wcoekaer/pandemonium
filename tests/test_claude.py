import json

from pandemonium.agent import claude


def rec(kind, n, **more):
    return json.dumps(dict({"type": kind, "uuid": "u%d" % n, "timestamp": "2026-01-31T12:%02d:00.000Z" % (n % 60), "cwd": "/home/demo/shop", "isSidechain": False}, **more),
                      separators=(",", ":")) + "\n"


def you(n, text, **more):
    return rec("user", n, message={"role": "user", "content": text}, origin={"kind": "human"}, **more)


def says(n, *blocks):
    return rec("assistant", n, message={"model": "claude-test", "content": list(blocks), "usage": {"input_tokens": 10, "cache_read_input_tokens": 90}})


def words(text):
    return {"type": "text", "text": text}


def call(ident, name, **given):
    return {"type": "tool_use", "id": ident, "name": name, "input": given}


def result(n, ident, text, extra=None, error=False):
    return rec("user", n, message={"role": "user", "content": [{"type": "tool_result", "tool_use_id": ident, "content": text, "is_error": error}]}, toolUseResult=extra or {})


def follow(tmp_path, *lines):
    p = tmp_path / "s.jsonl"
    p.write_text("".join(lines))
    t = claude.Transcript(str(p))
    t.follow()
    return p, t


def test_a_conversation(tmp_path):
    p, t = follow(tmp_path, you(1, "Fix the login"), says(2, words("Looking."), call("t1", "Bash", command="make test", description="Run the tests")))
    assert [(e["kind"], e.get("state")) for e in t.recent()] == [("you", None), ("say", None), ("tool", "running")]
    assert t.reader.pending["t1"][0] == "Run the tests" and t.reader.context == 100
    with open(p, "a") as f:
        f.write(result(3, "t1", "41 passed"))
    changed = t.follow()
    assert len(changed) == 1 and changed[0]["id"] == "t1" and changed[0]["state"] == "done" and changed[0]["output"] == "41 passed"
    assert len(t.recent()) == 3 and not t.reader.pending


def test_changes_are_shown_as_a_diff(tmp_path):
    patch = {"filePath": "/home/demo/shop/a.go", "structuredPatch": [{"newStart": 4, "lines": [" x", "-old", "+new"]}]}
    _, t = follow(tmp_path, says(1, call("t1", "Edit", file_path="/home/demo/shop/a.go")), result(2, "t1", "ok", patch),
                  says(3, call("t2", "Bash", command="sed")), result(4, "t2", "", {"bashEditDiff": [patch]}))
    a, b = t.recent()
    assert a["diff"][0]["lines"] == ["@@ 4", " x", "-old", "+new"] and "output" not in a and b["diff"][0]["file"].endswith("a.go")


def test_a_half_written_line_waits(tmp_path):
    whole = you(1, "é" * 50)
    p, t = follow(tmp_path, whole, you(2, "second")[:40])
    assert len(t.recent()) == 1
    with open(p, "a") as f:
        f.write(you(2, "second")[40:])
    assert [e["text"] for e in t.follow()] == ["second"]


def test_unknown_and_broken_lines_are_skipped(tmp_path):
    _, t = follow(tmp_path, "{broken\n", '["a list"]\n', rec("brand-new-type", 1, message=5), rec("assistant", 2, message=None), rec("user", 3, message="odd"), you(4, "still here"))
    assert [e["text"] for e in t.recent()] == ["still here"]


def test_who_talks_to_whom(tmp_path):
    _, t = follow(tmp_path, says(1, call("t1", "SendMessage", to="Payments", message="Which token do you use?", summary="Asks for the token")),
                  rec("user", 2, message={"role": "user", "content": '<cross-session-message from="uds:/tmp/1.sock" from-name="Payments">The short one.</cross-session-message>'},
                      origin={"kind": "peer", "name": "Payments", "verifiedPeerPid": 77}))
    assert [(e["kind"], e["who"]) for e in t.recent()] == [("to", "Payments"), ("from", "Payments")]
    assert t.reader.talks[1]["pid"] == 77 and t.recent()[1]["text"] == "The short one."


def test_messages_that_are_not_yours(tmp_path):
    _, t = follow(tmp_path, you(1, "<command-name>/compact</command-name><command-args>keep the plan</command-args>"),
                  you(2, "hidden", isMeta=True), you(3, "<task-notification><summary>Tests finished</summary></task-notification>"),
                  you(4, "Hello<system-reminder>secret instructions</system-reminder>"),
                  rec("attachment", 5, attachment={"type": "queued_command", "prompt": "and this too", "origin": {"kind": "human"}}))
    assert [(e["kind"], e["text"]) for e in t.recent()] == [("you", "/compact keep the plan"), ("note", "Tests finished"), ("you", "Hello"), ("you", "and this too")]


def test_a_question_and_its_answer(tmp_path):
    _, t = follow(tmp_path, says(1, call("t1", "AskUserQuestion", questions=[{"question": "Tea or coffee?"}])), result(2, "t1", 'Your questions have been answered: "Tea or coffee?"="Coffee".'))
    e = t.recent()[0]
    assert e["kind"] == "asked" and e["title"] == "Tea or coffee?" and e["answer"] == "Coffee"


def test_scrolling_back_reaches_the_first_message(tmp_path, monkeypatch):
    monkeypatch.setattr(claude, "TAIL", 3000)
    monkeypatch.setattr(claude, "PIECE", 2500)
    monkeypatch.setattr(claude, "KEEP", 40)
    p, t = follow(tmp_path, *[you(n, "message %d" % n) for n in range(120)])
    got, start, more = t.recent(5), None, True
    while more:
        older, start, more = t.older(got[0]["id"], start, 7)
        assert older or not more
        got = older + got
    assert [e["text"] for e in got] == ["message %d" % n for n in range(120)]
    with open(p, "a") as f:                                     # enough to push the first entries out of memory
        f.write("".join(you(n, "message %d" % n) for n in range(120, 200)))
    t.follow()
    got, start, more = t.recent(40), None, True
    while more:
        older, start, more = t.older(got[0]["id"], start, 7)
        got = older + got
    assert [e["text"] for e in got] == ["message %d" % n for n in range(200)]


def test_a_file_written_anew(tmp_path):
    p, t = follow(tmp_path, you(1, "a long first message " * 5), you(2, "more"))
    p.write_text(you(7, "fresh"))
    t.follow()
    assert [e["text"] for e in t.recent()] == ["fresh"]


def test_ids_cannot_leave_the_folder(tmp_path):
    s = claude.Sessions(str(tmp_path))
    assert s.path("../../etc/passwd") is None and s.path("a/../../b") is None and s.path("*") is None


def test_closed_sessions(tmp_path):
    d = tmp_path / ".claude" / "projects" / "-home-demo-shop"
    d.mkdir(parents=True)
    (d / "aaa.jsonl").write_text(you(1, "Fix the login") + rec("ai-title", 2, aiTitle="Login fix") + says(3, words("Done.")))
    (d / "bbb.jsonl").write_text('{"type":"mode"}\n')
    (d / "ccc.jsonl").write_text(you(1, "Open one"))
    got = claude.Sessions(str(tmp_path)).closed({"ccc"})
    assert [(x["id"], x["title"], x["say"], x["folder"]) for x in got] == [("aaa", "Login fix", "Done.", "/home/demo/shop")]


def test_marks_around_long_messages(tmp_path):
    long = '[Message from "Ann", passed on by Pandemonium. The user lets two sessions talk.]\nLine one\nLine two'
    _, t = follow(tmp_path, you(1, '\n\n<pasted_content id="0486">\nFix it.\n\nKeep it small.\n</pasted_content id="0486">\n\n'),
                  you(2, '\n\n<pasted_content id="12ab">\n%s\n</pasted_content id="12ab">' % long),
                  you(3, 'What is this?\n\n<pasted_content id="1">\n</pasted_content id="2">\nError 7\n</pasted_content id="1">'),
                  you(4, "<bash-input>make test</bash-input>"))
    assert [(e["kind"], e["text"]) for e in t.recent()] == [("you", "Fix it.\n\nKeep it small."), ("from", "Line one\nLine two"),
                                                            ("you", 'What is this?\n\n</pasted_content id="2">\nError 7'), ("you", "! make test")]


def test_where_a_conversation_began():
    r = claude.Reader()
    r.cwd = "/work/my.shop/web/src"
    assert r.home("/h/.claude/projects/-work-my-shop/x.jsonl") == "/work/my.shop" and r.home("/h/.claude/projects/-work-my-shop-web-src/x.jsonl") == r.cwd
    assert r.home("/h/.claude/projects/-somewhere-else/x.jsonl") == r.cwd and claude.Reader().home("/x/y.jsonl") == ""
