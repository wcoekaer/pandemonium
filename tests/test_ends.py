import asyncio
import hashlib
import json
import os
import subprocess
import sys
import time

import pytest

from pandemonium.agent import ends
from pandemonium.agent import text as T
from pandemonium.agent.ends import Ends
from pandemonium.agent.mux import Refused

NOW = time.time()


def git(where, *args, at=None):
    env = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_AUTHOR_NAME="D", GIT_AUTHOR_EMAIL="d@example.com", GIT_COMMITTER_NAME="D", GIT_COMMITTER_EMAIL="d@example.com")
    if at:
        env.update(GIT_AUTHOR_DATE="%d +0000" % at, GIT_COMMITTER_DATE="%d +0000" % at)
    return subprocess.run(["git", "-C", str(where), *args], env=env, check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT).stdout.decode()


def repo(tmp_path, name="shop", pushed=True):
    """A repository with one commit, which its remote has as well."""
    home = tmp_path / "home"
    r = home / name
    r.mkdir(parents=True)
    git(r, "init", "-q", "-b", "main")
    (r / "a.py").write_text("a = 1\n")
    (r / "b.py").write_text("b = 1\n")
    git(r, "add", ".")
    git(r, "commit", "-qm", "First", at=NOW - 9 * 86400)
    if pushed:
        far = tmp_path / (name + ".git")
        subprocess.run(["git", "init", "-q", "--bare", str(far)], check=True)
        git(r, "remote", "add", "origin", str(far))
        git(r, "push", "-q", "origin", "main")
    return r


def iso(at):
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(at))


class Talk:
    """Writes a transcript of Claude Code."""

    def __init__(self, tmp_path, sid, cwd, helper=""):
        self.path = tmp_path / "home" / ".claude" / "projects" / "-x" / ((sid + "/subagents/" + helper if helper else sid) + ".jsonl")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.cwd, self.n = str(cwd), 0
        self.line({"type": "custom-title", "customTitle": "Title of " + sid})
        self.line({"type": "user", "uuid": "u", "timestamp": iso(NOW - 9000), "cwd": self.cwd, "message": {"content": "Please run pytest and git commit"}})

    def line(self, d):
        with open(self.path, "a") as f:
            f.write(json.dumps(d, separators=(",", ":")) + "\n")

    def use(self, name, at, **given):
        self.n += 1
        self.line({"type": "assistant", "timestamp": iso(at), "cwd": self.cwd, "message": {"content": [{"type": "tool_use", "id": "t%d" % self.n, "name": name, "input": given}]}})
        return "t%d" % self.n

    def result(self, ident, at, text, bad=False, **more):
        self.line({"type": "user", "timestamp": iso(at), "cwd": self.cwd, "message": {"content": [{"type": "tool_result", "tool_use_id": ident, "content": text, "is_error": bad}]}, "toolUseResult": more})

    def edit(self, path, at=NOW - 3000):
        self.result(self.use("Edit", at, file_path=str(path)), at, "Fine")

    def run(self, command, text="", code=0, at=NOW - 2000, took=5, **more):
        self.result(self.use("Bash", at, command=command), at + took, ("Exit code %d\n" % code if code else "") + text, bool(code), **more)


def look(tmp_path, live=None, e=None):
    home = tmp_path / "home"
    e = e or Ends(str(home))
    got = asyncio.run(e.look([str(home / ".claude" / "projects")], [str(home / ".codex" / "sessions")], live or {}, lambda sid: str(home / ".claude" / "projects" / "-x" / (sid + ".jsonl"))))
    return {r["repo"].split("/")[-1]: r for r in got["repos"]}, got


def test_what_was_left_and_by_whom(tmp_path):
    r = repo(tmp_path)
    one, two = Talk(tmp_path, "s1", r), Talk(tmp_path, "s2", tmp_path)
    (r / "a.py").write_text("a = 2\n")
    (r / "new").mkdir()
    (r / "new" / "c.py").write_text("c\n")
    os.utime(r / "a.py", (NOW - 7200, NOW - 7200))
    one.edit(r / "a.py")
    two.edit(r / "new" / "c.py", NOW - 100)                 # a session that lives in another folder
    git(r, "commit", "-q", "--allow-empty", "-m", "Half of it", at=NOW - 1990)
    one.run("git commit -qm x", at=NOW - 1995, took=8)
    said = git(r, "commit", "--allow-empty", "-m", "The rest", at=NOW - 500)
    two.run("cd %s && git commit -m 'The rest'" % r, said, at=NOW - 4000)     # by its number, whatever the clock says
    got = look(tmp_path, {"s2": {"title": "Open one", "cwd": str(tmp_path)}})[0]["shop"]
    assert (got["files"], got["commits"], got["branch"], got["remote"]) == (2, 2, "main", True)
    assert sorted(n for n, _ in got["names"]) == ["a.py", "new/"] and abs(got["oldest"] - (NOW - 7200)) < 2 and got["newest"] > NOW - 60
    assert [c[2] for c in got["last"]] == ["The rest", "Half of it"]
    assert {w["id"]: (w["title"], w["files"], w["commits"], w["sure"]) for w in got["who"]} == {"s1": ("Title of s1", 1, 1, True), "s2": ("Open one", 1, 1, True)}


def test_a_helper_counts_for_its_session_and_time_only_probably(tmp_path):
    r, other = repo(tmp_path), repo(tmp_path, "api")
    Talk(tmp_path, "s1", tmp_path, "agent-1").edit(r / "a.py")
    (r / "a.py").write_text("a = 3\n")
    (other / "a.py").write_text("a = 3\n")
    Talk(tmp_path, "s2", other).run("sed -i s/1/3/ a.py; make test", "ok", at=NOW - 60)
    got = look(tmp_path)[0]
    assert [(w["id"], w["files"], w["sure"]) for w in got["shop"]["who"]] == [("s1", 1, True)]
    assert [(w["id"], w["files"], w["sure"]) for w in got["api"]["who"]] == [("s2", 0, False)]


def test_who_only_went_there(tmp_path):
    """Files changed by a script are in no transcript: whoever was there then, or since, is named as probable."""
    r, gone = repo(tmp_path), repo(tmp_path, "gone")
    (r / "a.py").write_text("a = 3\n")
    os.utime(r / "a.py", (NOW - 4000, NOW - 4000))
    Talk(tmp_path, "s1", tmp_path).run("cd %s && python3 change.py" % r, at=NOW - 4100)
    Talk(tmp_path, "s2", tmp_path).run("cd %s; ls" % r, at=NOW - 90000)
    subprocess.run(["rm", "-r", str(gone / ".git")], check=True)
    (gone / ".git").write_text("gitdir: /nowhere\n")                                     # what is left of a worktree
    Talk(tmp_path, "s1", gone)
    got = look(tmp_path)[0]
    assert list(got) == ["shop"] and [(w["id"], w["sure"]) for w in got["shop"]["who"]] == [("s1", False)]


def test_other_branches_worktrees_and_no_remote(tmp_path):
    r, alone = repo(tmp_path), repo(tmp_path, "alone", pushed=False)
    git(r, "checkout", "-q", "-b", "idea")
    git(r, "commit", "-q", "--allow-empty", "-m", "An idea", at=NOW - 86400)
    git(r, "checkout", "-q", "main")
    git(r, "branch", "old", "main")
    git(r, "worktree", "add", "-q", "-b", "side", str(tmp_path / "home" / "copy"))
    git(tmp_path / "home" / "copy", "commit", "-q", "--allow-empty", "-m", "Beside it")
    for where in (r, alone, tmp_path / "home" / "copy"):
        Talk(tmp_path, "s-" + where.name, where).edit(where / "a.py", NOW - 100 + len(where.name))
    got = look(tmp_path)[0]
    assert [(b[0], b[1]) for b in got["shop"]["branches"] + got["copy"]["branches"]] == [("idea", 1)] and got["shop"]["commits"] == 0 and got["copy"]["commits"] == 1
    assert got["alone"]["remote"] is False and got["alone"]["commits"] == 0 and got["alone"]["name"] == "alone"


@pytest.mark.parametrize("command, text, code, state, said", [
    ("pytest -q", "3 failed, 41 passed in 2.1s", 1, "failed", "3 failed, 41 passed in 2.1s"), ("python3 -m pytest -q 2>&1 | tail -5", "==== 41 passed, 2 warnings in 3s ====", 0, "passed", "41 passed, 2 warnings in 3s"),
    ("FOO=1 .venv/bin/python -m pytest x.py", "1 error in 0.1s", 2, "failed", "1 error in 0.1s"), ("go test ./...", "ok  \tshop/a\t0.1s\nFAIL\tshop/b\t0.2s\nFAIL", 1, "failed", "FAIL"),
    ("cd %(repo)s && go test ./...", "ok  \tshop/a\t0.1s", 0, "passed", "ok shop/a 0.1s"), ("npm test", "Tests:       1 failed, 4 passed, 5 total", 1, "failed", "Tests: 1 failed, 4 passed, 5 total"),
    ("npx vitest run", " Tests  9 passed (9)", 0, "passed", "Tests 9 passed (9)"), ("make test", "", 0, "passed", ""), ("make -s test", "make: *** [test] Error 1", 2, "failed", ""), ("make test | tail -1", "done", 0, "unknown", ""),
    ("make test; ls nothing", "No such file", 1, "unknown", ""), ("make build && make test", "cc: error", 2, "unknown", ""), ("pytest -q", "command not found", 127, "unknown", ""), ("timeout 60 pytest -q", "....", 124, "unknown", ""),
    ("pytest --cov-fail-under=90", "41 passed in 2s", 1, "failed", "41 passed in 2s"), ("pytest -q; ls nothing", "41 passed in 2s\nNo such file", 1, "unknown", "41 passed in 2s"), ("cargo test", "test result: ok. 4 passed; 0 failed; 0 ignored", 0, "passed", "test result: ok. 4 passed; 0 failed; 0 ignored"),
    ("xcodebuild -scheme Shop test", "** TEST FAILED **", 65, "failed", "** TEST FAILED **"), ("./gradlew test", "BUILD SUCCESSFUL in 4s", 0, "passed", "BUILD SUCCESSFUL in 4s"), ("python -m unittest", "Ran 4 tests in 0.1s\n\nOK", 0, "passed", "OK"),
    ("swift test", "Executed 4 tests, with 0 failures (0 unexpected) in 0.1 seconds", 0, "passed", "Executed 4 tests, with 0 failures (0 unexpected) in 0.1 seconds"),
])
def test_how_the_last_tests_ended(tmp_path, command, text, code, state, said):
    r = repo(tmp_path)
    t = Talk(tmp_path, "s1", r)
    t.run("pytest", "7 passed in 1s", at=NOW - 5000)                                    # an earlier one
    t.run(command % {"repo": r} if "%(" in command else command, text, code)
    got = look(tmp_path)[0]["shop"]["tests"]
    assert not got["command"].endswith(">") and (got["state"], got["said"], got["session"]) == (state, said, "s1") and abs(got["at"] - (NOW - 1995)) < 2


@pytest.mark.parametrize("command", ["grep -rn pytest .", "echo 'go test'", "cat > README <<'EOF'\npytest -q\nEOF", "git commit -m 'Tests\n\nmake test works'", "pip install pytest", "ls tests; cat pytest.ini", "make deploy", "vim make test"])
def test_what_is_no_test(tmp_path, command):
    r = repo(tmp_path)
    t = Talk(tmp_path, "s1", r)
    t.edit(r / "a.py")
    t.run(command, "3 failed")
    assert look(tmp_path)[0]["shop"]["tests"] is None


def test_tests_in_the_background_say_nothing(tmp_path):
    r = repo(tmp_path)
    t = Talk(tmp_path, "s1", r)
    t.run("make test", "3 passed", at=NOW - 5000)
    t.run("make test", "Command running in background with ID: x", backgroundTaskId="x")
    t.use("Bash", NOW - 100, command="make test")                                       # still running
    assert look(tmp_path)[0]["shop"]["tests"]["at"] < NOW - 4000


def test_codex(tmp_path):
    r = repo(tmp_path)
    sid = "0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000"
    p = tmp_path / "home" / ".codex" / "sessions" / "2026" / "01" / "02" / ("rollout-2026-01-02T03-04-05-%s.jsonl" % sid)
    p.parent.mkdir(parents=True)
    (r / "a.py").write_text("a = 4\n")

    def done(at, **item):
        return {"timestamp": iso(at), "type": "event_msg", "payload": {"type": "item_completed", "started_at_ms": (at - 3) * 1000, "item": item}}
    lines = [{"timestamp": iso(NOW - 900), "type": "session_meta", "payload": {"cwd": str(r)}}, done(NOW - 800, type="FileChange", changes={str(r / "a.py"): {}}, status="completed"),
             done(NOW - 700, type="CommandExecution", command=["/bin/zsh", "-lc", "make test"], cwd=str(r), exit_code=2, aggregated_output="1 failed"), done(NOW - 600, type="FileChange", changes={str(r / "b.py"): {}}, status="failed")]
    p.write_text("".join(json.dumps(x, separators=(",", ":")) + "\n" for x in lines))
    got = look(tmp_path)[0]["shop"]
    assert [(w["id"], w["tool"], w["files"]) for w in got["who"]] == [(sid, "codex", 1)] and got["tests"]["state"] == "failed"


def marks(root):
    """Every file of a repository, its .git included: what is in it, and when it was changed."""
    return {str(p.relative_to(root)): (p.stat().st_mtime_ns, hashlib.sha1(p.read_bytes()).hexdigest()) for p in sorted(root.rglob("*")) if p.is_file()}


def test_nothing_of_the_repository_runs_and_nothing_is_written(tmp_path):
    r = repo(tmp_path)
    ran = tmp_path / "ran"
    bad = tmp_path / "bad.sh"
    bad.write_text("#!/bin/sh\necho \"$0 $@\" >> %s\ncat\n" % ran)
    bad.chmod(0o755)
    (r / ".gitattributes").write_text("*.py filter=evil diff=evil\n")
    git(r, "add", ".gitattributes")
    git(r, "commit", "-qm", "Attributes")
    head = git(r, "cat-file", "commit", "HEAD").replace("\n\n", "\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n AAAA\n -----END PGP SIGNATURE-----\n\n", 1)
    signed = subprocess.run(["git", "-C", str(r), "hash-object", "-t", "commit", "-w", "--stdin"], input=head.encode(), stdout=subprocess.PIPE, check=True).stdout.decode().strip()
    git(r, "reset", "-q", "--soft", signed)
    for k in ("core.fsmonitor", "filter.evil.clean", "filter.evil.smudge", "filter.evil.process", "diff.evil.textconv", "diff.external", "gpg.program", "core.pager", "core.sshCommand", "credential.helper"):
        git(r, "config", k, str(bad))
    git(r, "config", "filter.evil.required", "true")
    git(r, "config", "log.showSignature", "true")
    git(r, "config", "core.untrackedCache", "true")
    git(r, "config", "remote.origin.promisor", "true")
    git(r, "config", "remote.origin.url", "ssh://nobody@example.com/x")
    for hook in ("post-index-change", "reference-transaction", "pre-auto-gc"):
        (r / ".git" / "hooks").mkdir(exist_ok=True)
        (r / ".git" / "hooks" / hook).write_text(bad.read_text())
        (r / ".git" / "hooks" / hook).chmod(0o755)
    (r / "a.py").write_text("b = 1\n")                                                  # as long as before, so git has to read it
    os.utime(r / "b.py", (NOW - 50, NOW - 50))                                          # only its time is new
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    before = marks(r)
    got = look(tmp_path)[0]["shop"]
    assert [n for n, _ in got["names"]] == ["a.py"] and got["commits"] == 1 and not got.get("trouble")
    assert marks(r) == before and not ran.exists()


def test_a_slow_git_and_a_strange_repository(tmp_path, monkeypatch):
    slow, odd, fine = repo(tmp_path, "slow"), repo(tmp_path, "odd"), repo(tmp_path, "fine")
    git(odd, "config", "filter.a=b.clean", "touch /tmp/x")
    program = tmp_path / "bin" / "git"
    program.parent.mkdir()
    real = subprocess.run(["which", "git"], stdout=subprocess.PIPE).stdout.decode().strip()
    program.write_text("#!/bin/sh\ncase \"$2 $*\" in */slow\\ *status*) exec sleep 60;; esac\nexec %s \"$@\"\n" % real)
    program.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (program.parent, os.environ["PATH"]))
    for i, x in enumerate((slow, odd, fine)):
        (x / "a.py").write_text("new\n")
        Talk(tmp_path, "s-" + x.name, x).edit(x / "a.py", NOW - i)
    began = time.time()
    got = look(tmp_path, e=Ends(str(tmp_path / "home"), each=2))[0]
    assert time.time() - began < 15 and got["slow"]["trouble"] == "It took too long." and "odd filter" in got["odd"]["trouble"] and got["fine"].get("files") == 1, got


def test_a_program_that_hangs_ends_with_everything_it_started(tmp_path):
    mark = "ends-%d" % os.getpid()
    source = "import subprocess,time,json\nprint(json.dumps({'a':1}),flush=True)\nsubprocess.Popen(['/bin/sh','-c','sleep 71; : %s'])\ntime.sleep(60)" % mark
    began = time.time()
    got = asyncio.run(ends.program(source, {}, 1))
    assert time.time() - began < 20
    assert got == [{"a": 1}, {"late": True}]
    time.sleep(.3)
    assert mark.encode() not in subprocess.run(["ps", "-axo", "args="], stdout=subprocess.PIPE).stdout


def test_it_goes_on_where_it_stopped(tmp_path):
    r = repo(tmp_path)
    (r / "a.py").write_text("new\n")
    t, e = Talk(tmp_path, "s1", r), Ends(str(tmp_path / "home"))
    t.edit(r / "a.py")
    ident = t.use("Bash", NOW - 90, command="make test")                                # asked for before the first look, answered after it
    with open(t.path, "a") as f:
        f.write('{"type":"assistant","message":{"content":[{"type":"tool_use","na')     # a line that is still being written
    assert look(tmp_path, e=e)[0]["shop"]["tests"] is None
    size = e.known[str(t.path)]["pos"]
    assert size < os.path.getsize(t.path)
    with open(t.path, "a") as f:
        f.write('me":"x"}]}}\n')
    t.result(ident, NOW - 80, "2 failed")
    got = look(tmp_path, e=e)[0]["shop"]
    assert got["tests"]["state"] == "failed" and got["who"][0]["files"] == 1 and e.known[str(t.path)]["pos"] == os.path.getsize(t.path)
    t.path.unlink()
    look(tmp_path, e=e)
    assert e.known == {}


def test_where_it_does_not_look(tmp_path, monkeypatch):
    home = tmp_path / "home"
    r = repo(tmp_path, "Documents/secret")
    git(home, "init", "-q")                                                             # a home folder that is a repository itself
    (home / "link").symlink_to(r)
    tempting = repo(tmp_path, "tempting")
    git(tempting, "config", "core.worktree", str(r))
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    Talk(tmp_path, "s2", home / "link").edit(home / "link" / "a.py")
    Talk(tmp_path, "s3", home / "nowhere").edit(home / "nowhere" / "a.py")
    Talk(tmp_path, "s4", tempting)
    Talk(tmp_path, "s4", tempting).edit(tempting / "a.py")
    got, _ = look(tmp_path)
    if sys.platform == "darwin":
        assert set(got) == {"tempting"}
    assert "somewhere else" in got["tempting"]["trouble"]


def test_one_folder_and_only_one_at_a_time(tmp_path):
    r = repo(tmp_path)
    (r / "a.py").write_text("new\n")
    e = Ends(str(tmp_path / "home"))

    async def work():
        got = await e.one(str(r))
        assert got["files"] == 1 and got["branch"] == "main" and got["folder"] == T.short(str(r)) and await e.one(str(tmp_path)) is None
        a = asyncio.ensure_future(e.look([], [], {}, lambda s: None))
        await asyncio.sleep(.01)
        with pytest.raises(Refused, match="already"):
            await e.look([], [], {}, lambda s: None)
        assert (await a)["repos"] == []
    asyncio.run(work())


@pytest.mark.parametrize("name", [b"\xff", b"caf\xe9"])
def test_a_filter_whose_name_cannot_be_said(tmp_path, name):
    """It could not be switched off, so nothing is looked at there."""
    r, ran, bad = repo(tmp_path), tmp_path / "ran", tmp_path / "bad.sh"
    bad.write_text("#!/bin/sh\necho x >> %s\ncat\n" % ran)
    bad.chmod(0o755)
    with open(r / ".git" / "config", "ab") as f:
        f.write(b'[filter "' + name + b'"]\n\tclean = ' + str(bad).encode() + b"\n")
    (r / ".git" / "info").mkdir(exist_ok=True)
    (r / ".git" / "info" / "attributes").write_bytes(b"* filter=" + name + b"\n")
    os.utime(r / "b.py", (NOW - 50, NOW - 50))
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    assert "odd filter" in look(tmp_path)[0]["shop"]["trouble"] and not ran.exists()


def test_odd_lines_do_not_hide_the_rest(tmp_path):
    r = repo(tmp_path)
    (r / "a.py").write_text("changed\n")
    for i, odd in enumerate(("/tmp/a\0b.py", "/tmp/a\ud800b.py", "/tmp/" + "x" * 5000)):
        t = Talk(tmp_path, "odd%d" % i, r)
        t.edit(odd)
        t.run("cd '%s' && make test" % odd, "ok")
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    git(r, "commit", "-qm", "odd\x1fsubject\u2028deadbeef\x1f1\x1ffake", "--allow-empty")
    got, all_ = look(tmp_path)
    assert got["shop"]["files"] == 1 and got["shop"]["commits"] == 1 and len(got["shop"]["last"]) == 1 and len(got["shop"]["last"][0]) == 3 and not all_["late"]
    assert "s1" in [w["id"] for w in got["shop"]["who"]]


@pytest.mark.parametrize("command, text", [("make " + "-C " * 45 + "x", ""), ("pytest", "\n" * 30000), ("git " * 30000, ""), ("pytest", " " * 30000), ("cat <<a\n" * 2500, ""), ("cat <<a" + "\n" * 9000, ""), ("timeout " + "-x " * 3000, ""), ("A= " * 3000, ""), ("echo '" + "\n" * 200000, ""), ("A=\"x\" " * 40 + "x", ""), ("A='x' " * 3000, ""), ("cd //usr/share && make test", "3 passed"), ("cd // && make test", "3 passed")])
def test_endless_commands_take_no_time(tmp_path, command, text):
    r = repo(tmp_path)
    Talk(tmp_path, "s1", r).run(command, text)
    began = time.time()
    assert "shop" in look(tmp_path)[0] and time.time() - began < 6


def test_what_stands_in_a_text_was_not_run(tmp_path):
    r = repo(tmp_path)
    Talk(tmp_path, "s1", r).run("cat > x <<'END'\n" + "make test\n" * 2000 + "END", "3 passed")
    assert look(tmp_path)[0]["shop"]["tests"] is None


def test_a_look_that_breaks_off_is_not_a_tidy_one(tmp_path, monkeypatch):
    r = repo(tmp_path)
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    monkeypatch.setattr(ends, "GIT", ends.GIT.replace("places,order={},[]", "places,order={},[];1/0"))
    with pytest.raises(Refused, match="not known"):
        look(tmp_path)


def test_work_that_is_only_here(tmp_path):
    r = repo(tmp_path)
    at = tmp_path / "home" / "wt"
    git(r, "worktree", "add", "-q", "-b", "feature", str(at))
    git(at, "commit", "-qm", "Only here", "--allow-empty")
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    assert [b[0] for b in look(tmp_path)[0]["shop"]["branches"]] == ["feature"]         # nobody named its worktree
    Talk(tmp_path, "s2", at).edit(at / "a.py")
    got = look(tmp_path)[0]
    assert got["shop"]["branches"] == [] and got["wt"]["commits"] == 1                  # it is looked at itself
    subprocess.run(["rm", "-r", str(at)], check=True)
    assert [b[0] for b in look(tmp_path)[0]["shop"]["branches"]] == ["feature"]


def test_a_submodule_that_moved(tmp_path):
    r, lib = repo(tmp_path), repo(tmp_path, "lib")
    git(r, "-c", "protocol.file.allow=always", "submodule", "add", "-q", "-b", "main", str(tmp_path / "lib.git"), "lib")
    git(r, "commit", "-qm", "Lib")
    git(r, "push", "-q", "origin", "main")
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    assert look(tmp_path)[0]["shop"]["files"] == 0
    git(r / "lib", "commit", "-qm", "More", "--allow-empty")
    assert [n for n, _ in look(tmp_path)[0]["shop"]["names"]] == ["lib"]


def test_every_repository_gets_its_turn(tmp_path, monkeypatch):
    for i in range(5):
        r = repo(tmp_path, "r%d" % i, pushed=False)
        (r / "a.py").write_text("changed\n")
        Talk(tmp_path, "s%d" % i, r).edit(r / "a.py")
    e = Ends(str(tmp_path / "home"))
    git_, seen = e.git, []

    async def two(places, files):
        got = await git_(places, files, most=2)
        seen.append([r["repo"] for r in got[2]])
        return got
    e.git = two
    first, second, third = look(tmp_path, e=e), look(tmp_path, e=e), look(tmp_path, e=e)
    assert [len(first[0]), len(second[0]), len(third[0])] == [2, 4, 5] and [first[1]["late"], second[1]["late"], third[1]["late"]] == [True, True, False]
    assert len(set(sum(seen, []))) == 5


@pytest.mark.skipif(sys.platform != "darwin", reason="only there are such places")
def test_a_worktree_of_something_private(tmp_path):
    home = tmp_path / "home"
    r = repo(tmp_path)
    (home / "Documents").mkdir()
    os.rename(r, home / "Documents" / "shop")
    r = home / "Documents" / "shop"
    at = home / "wt"
    git(r, "worktree", "add", "-q", "-b", "feature", str(at))
    linked = home / "linked"
    linked.mkdir()
    (linked / ".git").symlink_to(r / ".git")
    for n, d in enumerate((at, linked)):
        Talk(tmp_path, "s%d" % n, d).edit(d / "a.py")
    assert look(tmp_path)[0] == {}


def test_a_transcript_that_never_ends_does_not_stop_the_others(tmp_path, monkeypatch):
    r = repo(tmp_path)
    (r / "a.py").write_text("changed\n")
    Talk(tmp_path, "good", r).edit(r / "a.py")
    Talk(tmp_path, "bad", r).edit(r / "b.py")
    os.utime(tmp_path / "home" / ".claude" / "projects" / "-x" / "good.jsonl", (NOW - 500, NOW - 500))            # the newest is read first
    monkeypatch.setattr(ends, "SCAN", ends.SCAN.replace("    f=File(old)\n", "    f=File(old)\n    if p.endswith('bad.jsonl'): os.kill(os.getpid(),9)\n"))
    e = Ends(str(tmp_path / "home"))
    look(tmp_path, e=e)
    assert [os.path.basename(p) for p in e.stuck] == ["bad.jsonl"]
    got, said = look(tmp_path, e=e)
    assert [w["id"] for w in got["shop"]["who"]] == ["good"] and said["late"]                                     # and it says that something is missing


@pytest.mark.parametrize("change", ["include", "includeif", "exclude", "alternates", "excludesfile"])
def test_settings_that_lead_somewhere_else(tmp_path, change):
    """git would open what they name, before it is asked anything."""
    if change not in ("include", "includeif") and sys.platform != "darwin":
        pytest.skip("only there are such places")
    r, far = repo(tmp_path), tmp_path / "home" / "Documents" / "far"
    far.mkdir(parents=True)
    (far / "x").write_text("")
    info = r / ".git" / "info"
    info.mkdir(exist_ok=True)
    if change.startswith("include"):
        with open(r / ".git" / "config", "a") as f:
            f.write("[%s]\n\tpath = %s\n" % ("include" if change == "include" else 'IncludeIf "gitdir:/"', far / "x"))
    elif change == "exclude":
        if (info / "exclude").exists():
            os.unlink(info / "exclude")
        (info / "exclude").symlink_to(far / "x")
    elif change == "alternates":
        (r / ".git" / "objects" / "info").mkdir(exist_ok=True)
        (r / ".git" / "objects" / "info" / "alternates").write_text(str(far) + "\n")
    else:
        git(r, "config", "core.excludesFile", str(far / "x"))
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    assert "so I do not look" in look(tmp_path)[0]["shop"]["trouble"]


@pytest.mark.parametrize("change", ["one line", "after a mark", "late", "link up", "objects", "commondir", "empty"])
def test_more_ways_to_lead_somewhere_else(tmp_path, change):
    r, home = repo(tmp_path), tmp_path / "home"
    far, g = home / "Documents" / "far", r / ".git"
    far.mkdir(parents=True)
    if change not in ("one line", "after a mark", "late", "empty") and sys.platform != "darwin":
        pytest.skip("only there are such places")
    text = (g / "config").read_text()
    if change == "one line":
        (g / "config").write_text(text + "[core] [include]\n\tpath = x\n")
    elif change == "after a mark":
        (g / "config").write_text("\ufeff[include]\n\tpath = x\n" + text)
    elif change == "late":
        (g / "config").write_text(text + "# " + "x" * 1200000 + "\n[include]\n\tpath = x\n")
    elif change == "link up":                                           # link/.. is where the link leads, and one up
        (r / "link").symlink_to(far)
        git(r, "config", "core.excludesFile", str(r / "link" / ".." / "ignored"))
    elif change == "objects":
        os.rename(g / "objects", far / "objects")
        (g / "objects").symlink_to(far / "objects")
    elif change == "commondir":
        (far / "c").write_text(".")
        (g / "commondir").symlink_to(far / "c")
    else:
        (r / "HEAD").write_text("ref: refs/heads/main\n")
        [(r / x).mkdir() for x in ("objects", "refs")]
        (g / "HEAD").unlink()
    Talk(tmp_path, "s1", r).edit(r / "a.py")
    assert "so I do not look" in look(tmp_path)[0]["shop"]["trouble"]
