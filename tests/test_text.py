import signal
import time

import pytest

from pandemonium.agent import claude
from pandemonium.agent import text as T


@pytest.fixture
def quick():
    def over(*_):
        raise AssertionError("it goes on for ever")
    signal.signal(signal.SIGALRM, over)
    signal.alarm(3)
    yield
    signal.alarm(0)


def test_folders_with_two_slashes(quick):
    assert T.repo("//opt/x") == "x" and T.repo("//") is not None
    r = claude.Reader()
    r.cwd = "//opt/x"
    assert r.home("/h/.claude/projects/-elsewhere/x.jsonl") == "//opt/x"


def pretend(at):
    (at / "objects").mkdir(parents=True)
    (at / "refs").mkdir()
    (at / "HEAD").write_text("ref: refs/heads/main\n")
    (at / "config").write_text("[core]\n\tfsmonitor = ./x.sh\n")


def test_a_folder_that_git_would_take_for_a_repository(tmp_path):
    shop = tmp_path / "shop"
    for x in ("objects", "refs"):
        (shop / ".git" / x).mkdir(parents=True)
    (shop / ".git" / "HEAD").write_text("ref: refs/heads/main\n")
    pretend(shop / "notes")
    (shop / "notes" / "deep").mkdir()
    (shop / "src").mkdir()
    for cwd, command in (("notes", "git status"), ("notes/deep", "git diff"), ("", "cd notes && git status"), ("", "git -C notes status"), ("", "git -C './notes/deep' log"), ("", "cd src; cd ../src; cd notes && git log")):
        assert T.pretends(str(shop / cwd), command), (cwd, command)
    for cwd, command in (("", "git status"), ("src", "git log"), ("notes", "make test"), ("", "cd src && git status"), ("", "git diff -- src")):
        assert not T.pretends(str(shop / cwd), command), (cwd, command)
    assert not T.pretends(str(tmp_path / "gone"), "git status") and not T.pretends("", "git status")
    (shop / "two words").mkdir()
    pretend(shop / "two words" / "in")
    (shop / "link").symlink_to(shop / "notes" / "deep")
    far = " && ".join(["ls src"] * 80)
    for cwd, command in (("", "git -C %s diff HEAD~1 HEAD" % (shop / "notes")), ("", "cd no*s && git status"), ("", "git -C no*s status"), ("", 'cd "no"tes && git log'), ("", 'git -C "two words/in" log'), ("", "cd two\\ words/in && git log"),
                         ("", "cd notes && g''it status"), ("", 'cd notes && g"i"t status'), ("", "cd link && git status"), ("link", "git status"), ("", far + " && cd notes && git status"), ("", "cd - && git log"), ("", "cd src || cd notes; git log"),
                         ("", "timeout 9 git -C notes log"), ("", "git --no-pager -C src -C ../notes log"), ("", "cd notes && git commit -m \"$(date)\"")):
        assert T.pretends(str(shop / cwd), command), (cwd, command)
    for cwd, command in (("", "cd two\\ words && git log"), ("", "git -C src log"), ("", "cd src && git log | head -5"), ("", "cd missing && git log"), ("", "git log -- notes"), ("", "git commit -m \"$(date)\" src"), ("", "cd no*s && make test")):
        assert not T.pretends(str(shop / cwd), command), (cwd, command)
    git = shop / "notes" / ".git"
    git.mkdir()                                                         # git passes over an empty one
    assert T.pretends(str(shop / "notes"), "git status")
    (git / "HEAD").write_text("nothing\n")
    [(git / x).mkdir() for x in ("objects", "refs")]
    assert T.pretends(str(shop / "notes"), "git status")
    (git / "HEAD").write_text("ref: refs/heads/main\n")                 # and stops at a real one
    assert not T.pretends(str(shop / "notes"), "git status")


def test_one_line_of_anything_takes_no_time():
    began = time.time()
    for piece in ("[", "\x1b[", "[a](", "](", "[a]", "`", "*", "# "):
        for _ in range(20):
            T.line((piece * 6000)[:6000], 600)
    assert time.time() - began < 2 and T.line("See [the ticket](https://example.org/42) and [this].") == "See the ticket and [this]."


def test_half_a_character_can_be_sent():
    assert T.sound("a\ud800b") == "a?b" and T.sound("Größe 😀") == "Größe 😀"


def test_a_path_that_cannot_be_does_not_stop_a_look():
    assert T.pretends("/tmp", 'git -C "a\ud800" status') and T.pretends("/tmp", "git -C 'a\0b' status") is True and not T.pretends("/tmp", "ls 'a\0b'")


def test_many_empty_lines_take_no_time():
    t = time.perf_counter()
    assert T.line("\n" * 20000 + "- one") in ("", "one") and time.perf_counter() - t < .5
