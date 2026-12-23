import asyncio
import base64
import os
import subprocess

import pytest

from pandemonium.agent import code
from pandemonium.agent.mux import Refused

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 40


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture
def shop(tmp_path):
    root = tmp_path / "shop"
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    for k, v in (("user.name", "Test"), ("user.email", "test@example.com"), ("commit.gpgsign", "false")):
        git(root, "config", k, v)
    (root / "price.txt").write_text("1\n2\n3\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "first")
    return root


def run(coro):
    return asyncio.run(coro)


def tool():
    return code.Code(dict(os.environ, SHELL="/bin/sh"))


def test_a_copy_and_the_way_back(shop):
    async def go():
        c = tool()
        place = await c.look(shop)
        assert place["branch"] == "main" and place["changed"] == 0 and place["size"] == 6 and place["free"] > 0
        a = await c.copy(shop, "m1-a", "pandemonium/m1/a", "main")
        assert a["path"].endswith("shop/.claude/worktrees/m1-a") and (await c.copy(shop, "m1-a", "pandemonium/m1/a", "main"))["path"] == a["path"]
        assert git(shop, "status", "--porcelain") == ""                          # the copies do not show up
        with open(a["path"] + "/price.txt", "w") as f:
            f.write("1\n2\n4\n")
        with open(a["path"] + "/new.png", "wb") as f:
            f.write(PNG)
        await c.commit(a["path"], "Raise the price")
        got = await c.changes(a["path"], place["head"])
        assert [(f["file"], f["add"], f["del"], f["binary"]) for f in got["files"]] == [("new.png", 0, 0, True), ("price.txt", 1, 1, False)]
        assert "+4" in got["patch"] and len(got["commits"]) == 1 and got["commits"][0].endswith("Raise the price")
        assert [p["name"] for p in await c.shown(a["path"], ["new.png", "price.txt", "../../../price.txt", "/etc/hosts"])] == ["new.png"]
        whole = await c.copy(shop, "m1", "pandemonium/m1/all", "main")
        assert "head" in await c.merge(whole["path"], "pandemonium/m1/a", "Task a")
        with pytest.raises(Refused, match="on the branch main now"):
            await c.deliver(shop, "pandemonium/m1/all", "release", "x")
        (shop / "price.txt").write_text("mine\n")
        with pytest.raises(Refused, match="not committed"):
            await c.deliver(shop, "pandemonium/m1/all", "main", "x")
        git(shop, "checkout", "price.txt")
        (shop / "notes.txt").write_text("not tracked, and not in the way\n")
        assert "head" in await c.deliver(shop, "pandemonium/m1/all", "main", "The mission")
        assert (shop / "price.txt").read_text() == "1\n2\n4\n"
        await c.drop(shop, "m1-a", "pandemonium/m1/a")
        await c.drop(shop, "m1", "pandemonium/m1/all")
        assert git(shop, "branch", "--format=%(refname:short)") == "main" and git(shop, "worktree", "list").count("\n") == 0
    run(go())


def test_a_conflict_changes_nothing(shop):
    async def go():
        c = tool()
        for name, text in (("a", "A\n"), ("b", "B\n")):
            p = await c.copy(shop, "m2-" + name, "pandemonium/m2/" + name, "main")
            with open(p["path"] + "/price.txt", "w") as f:
                f.write(text)
            await c.commit(p["path"], name)
        whole = await c.copy(shop, "m2", "pandemonium/m2/all", "pandemonium/m2/a")
        before = git(whole["path"], "rev-parse", "HEAD")
        assert await c.merge(whole["path"], "pandemonium/m2/b", "b") == {"conflict": ["price.txt"]}
        assert git(whole["path"], "rev-parse", "HEAD") == before and git(whole["path"], "status", "--porcelain") == ""
        with pytest.raises(Refused):                                             # work that is nowhere else is not thrown away by accident
            await c.drop(shop, "m2-b", "pandemonium/m2/b")
        await c.drop(shop, "m2-b", "pandemonium/m2/b", True)
    run(go())


def test_only_our_own_copies(shop, tmp_path):
    async def go():
        c = tool()
        for call in (c.commit(shop, "x"), c.check(shop, "true"), c.merge(shop, "pandemonium/x", "x"), c.drop(shop, "../..", "pandemonium/x", True), c.drop(shop, "x", "main", True),
                     c.copy(shop, "x", "main"), c.copy(shop, "../x", "pandemonium/x"), c.copy(shop, "x", "pandemonium/x", "--detach"), c.look(tmp_path), c.look(tmp_path / "nowhere"), c.deliver(shop, "main", "main", "x")):
            with pytest.raises(Refused):
                await call
        git(shop, "worktree", "add", "-q", "-b", "mine", str(shop / ".claude/worktrees/mine"))
        with pytest.raises(Refused, match="not a copy made by"):
            await c.drop(shop, "mine", "pandemonium/mine", True)
        assert os.path.exists(shop / ".claude/worktrees/mine/price.txt")
    run(go())


def test_the_check(shop):
    async def go():
        c = tool()
        p = (await c.copy(shop, "m3", "pandemonium/m3", "main"))["path"]
        good, bad, late = await asyncio.gather(c.check(p, "cat price.txt; pwd"), c.check(p, "echo no; exit 3"), c.check(p, "echo begun; sleep 30 & sleep 30", 1))
        assert good["ok"] and good["output"].startswith("1\n2\n3\n") and good["output"].endswith("worktrees/m3")
        assert (bad["ok"], bad["code"], bad["output"]) == (False, 3, "no") and late["late"] and not late["ok"] and late["output"] == "begun" and late["seconds"] < 5
    run(go())


def test_no_room_no_copy(shop, monkeypatch):
    async def go():
        monkeypatch.setattr(code.shutil, "disk_usage", lambda p: type("D", (), {"free": 900 << 20})())
        with pytest.raises(Refused, match="not enough room"):
            await tool().copy(shop, "m4", "pandemonium/m4", "main")
        assert not os.path.exists(shop / ".claude")
    run(go())


def test_pictures():
    assert code.picture(PNG) == "png" and code.picture(b"RIFF1234WEBPxx") == "webp" and code.picture(b"RIFF1234WAVExx") is None and code.picture(b"<svg>") is None and base64
