import signal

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
    (shop / ".git").mkdir(parents=True)
    pretend(shop / "notes")
    (shop / "notes" / "deep").mkdir()
    (shop / "src").mkdir()
    for cwd, command in (("notes", "git status"), ("notes/deep", "git diff"), ("", "cd notes && git status"), ("", "git -C notes status"), ("", "git -C './notes/deep' log"), ("", "cd src; cd ../src; cd notes && git log")):
        assert T.pretends(str(shop / cwd), command), (cwd, command)
    for cwd, command in (("", "git status"), ("src", "git log"), ("notes", "make test"), ("", "cd src && git status"), ("", "git diff -- src")):
        assert not T.pretends(str(shop / cwd), command), (cwd, command)
    assert not T.pretends(str(tmp_path / "gone"), "git status") and not T.pretends("", "git status")
    (shop / "notes" / ".git").mkdir()                                   # there git finds the real one first
    assert not T.pretends(str(shop / "notes"), "git status")
