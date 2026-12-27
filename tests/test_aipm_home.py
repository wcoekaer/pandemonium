"""AI-PM as the console at home sees it: the command it runs there, who may ask for it, and what is written down."""

import asyncio
import functools
import json
import os
import shlex
import sys
from pathlib import Path

import pytest

from aipm.console import AiPm
from pandemonium import config, web
from pandemonium.auth import Gate
from pandemonium.hub import Hub, Trouble
from pandemonium.web import Console, Memory, allowed, takes

COMPUTER, KEY = {"kind": "computer", "name": "Mac", "id": "a"}, {"kind": "key", "may": "all", "name": "script", "id": "b"}


def alone(test):
    """Runs a test that waits for things."""
    @functools.wraps(test)
    def run(*a, **k):
        asyncio.run(test(*a, **k))
    return run


class There(AiPm):
    """The other machine: a shell here, with a stand-in for sudo."""

    def __init__(self, tmp_path, answer='{"people": []}', code=0, before=""):
        super().__init__("pm.example.com")
        (tmp_path / "bin").mkdir(exist_ok=True)
        self.saw = tmp_path / "saw"
        sudo = tmp_path / "bin" / "sudo"
        sudo.write_text("#!%s\nimport json, sys\njson.dump(sys.argv[1:], open(%r, 'w'))\n%s\nprint(%r)\nsys.exit(%d)\n" % (sys.executable, str(self.saw), before, answer, code))
        sudo.chmod(0o755)
        self.path = "%s:%s" % (tmp_path / "bin", os.environ["PATH"])

    def command(self, words):
        c = super().command(words)
        assert c[0] == "ssh" and c[-3:-1] == ["--", "pm.example.com"]
        return ["env", "PATH=" + self.path, "/bin/sh", "-c", c[-1]]

    def words(self):
        return json.loads(self.saw.read_text())


def console(tmp_path, aipm=None):
    c = config.complete({"data": str(tmp_path), "machines": [{"id": "here"}]})
    x = Console(Hub(c), Gate(tmp_path / "devices.json", "me", 30), Memory(tmp_path / "state.json"), [])
    if aipm:
        x.add("aipm", aipm)
    return x


@alone
async def test_words_arrive_as_they_were_and_never_as_a_command(tmp_path):
    a, name = There(tmp_path), "Robin'; touch %s; $(id) `id` \"--projects=x" % (tmp_path / "bad")
    name = name[:60]
    await a.do("add", {"name": name, "projects": ["Shop", "Lab.iOS"], "day_usd": 12})
    assert a.words() == ["-n", "/opt/aipm/bin/aipm", "people", "add", "--name=" + name, "--projects=Shop,Lab.iOS", "--day-usd=12"]
    assert not (tmp_path / "bad").exists()
    await a.do("change", {"person": "0123456789ab", "projects": ["Shop"]})
    assert a.words()[3:] == ["edit", "0123456789ab", "--projects=Shop"]
    for what in ("renew", "remove"):
        await a.do(what, {"person": "0123456789ab"})
        assert a.words()[3:] == [what, "0123456789ab"]


@pytest.mark.parametrize("what, d", [
    ("add", {}), ("add", {"name": "R"}), ("add", {"name": " ", "projects": ["a"]}), ("add", {"name": "R", "projects": []}), ("add", {"name": "R", "projects": ["a,b"]}),
    ("add", {"name": "R", "projects": ["--x"]}), ("add", {"name": "R", "projects": "a"}), ("add", {"name": "R", "projects": ["a"], "day_usd": "5"}), ("add", {"name": "R", "projects": ["a"], "day_usd": -1}),
    ("add", {"name": "R", "projects": ["a"], "day_usd": True}), ("change", {"projects": ["a"]}), ("change", {"person": "--help"}), ("remove", {"person": ["0123456789ab"]}), ("renew", {}), ("fetch", {})])
@alone
async def test_what_makes_no_sense_never_leaves_home(tmp_path, what, d):
    a = There(tmp_path)
    with pytest.raises(Trouble):
        await a.do(what, d)
    assert not a.saw.exists()


@alone
async def test_trouble_is_told_in_words(tmp_path):
    with pytest.raises(Trouble, match="^There is no project x.$"):
        await There(tmp_path, '{"error": "There is no project x."}', 3).do("list", {})
    with pytest.raises(Trouble, match="could not do that: sudo: a password is required"):
        await There(tmp_path, "", 1, "print('sudo: a password is required', file=sys.stderr)").do("list", {})
    with pytest.raises(Trouble, match="could not do that"):
        await There(tmp_path, "[]").do("list", {})
    slow = There(tmp_path, before="import time; time.sleep(20)")
    slow.patience = .3
    with pytest.raises(Trouble, match="does not answer"):
        await slow.do("list", {})


@alone
async def test_only_you_at_home_give_tokens(tmp_path):
    x = console(tmp_path, There(tmp_path))
    x.outside = type("Door", (), {"closed": False})()
    add = {"do": "pm_add", "name": "Robin", "projects": ["a"]}
    for what in ("pm_list", "pm_add", "pm_change", "pm_renew", "pm_remove"):
        assert not allowed(KEY, {"do": what}) and allowed(COMPUTER, {"do": what})
        with pytest.raises(Trouble, match="key"):
            await x.do({"do": what}, KEY)
    outside = dict(COMPUTER, door=True)
    for d in (add, {"do": "pm_change", "person": "0123456789ab"}, {"do": "pm_renew", "person": "0123456789ab"}):
        with pytest.raises(Trouble, match="Only at home"):
            await x.do(d, outside)
    await x.do({"do": "pm_list"}, outside)
    await x.do({"do": "pm_remove", "person": "0123456789ab"}, outside)
    assert takes({"do": "pm_remove"}) and not takes({"do": "pm_add"})


@alone
async def test_a_token_is_written_down_nowhere(tmp_path):
    token = "pm_" + "s3cret" * 7
    x = console(tmp_path, There(tmp_path, json.dumps({"token": token, "person": {"name": "Robin"}})))
    assert (await x.do({"do": "pm_add", "name": "Robin", "projects": ["Shop", "Lab"]}, COMPUTER))["token"] == token
    note = x.hub.log.read(0, float("inf"), 10)[-1]
    assert note["do"] == "pm_add" and note["title"] == "Robin" and note["note"] == "Shop, Lab"
    assert not [p for p in Path(tmp_path).rglob("*") if p.is_file() and "bin" not in p.parts and token.encode() in p.read_bytes()]


@alone
async def test_without_the_machine_there_is_no_such_request(tmp_path):
    with pytest.raises(Trouble, match="no such request"):
        await console(tmp_path).do({"do": "pm_list"}, COMPUTER)


def test_the_setting():
    assert "aipm" not in config.complete({})
    assert config.complete({"aipm": "admin@pm.example.com"})["aipm"] == {"ssh": "admin@pm.example.com", "options": []}
    c = config.complete({"aipm": {"ssh": "pm", "options": ["-i", "~/.ssh/id"]}})["aipm"]
    assert AiPm(c["ssh"], c["options"]).command(["list"])[-5:] == ["-i", os.path.expanduser("~/.ssh/id"), "--", "pm", shlex.join(["sudo", "-n", "/opt/aipm/bin/aipm", "people", "list"])]
    for bad in ("-oProxyCommand=x", "a b", "a;b", {"options": []}, {"ssh": "a", "options": "x"}, ["a"]):
        with pytest.raises(config.Problem, match="aipm"):
            config.complete({"aipm": bad})


def test_the_log_has_words_for_it(tmp_path):
    console(tmp_path, There(tmp_path))
    assert {what for what, how in AiPm.asks.items() if how.get("says")} == {"pm_add", "pm_change", "pm_renew", "pm_remove"} == {what for what in web.NOTED if what.startswith("pm_")}


def test_who_writes_on_a_disk_waits_for_it():
    """At boot the disks can be later than the services."""
    units = {f.name: f.read_text().splitlines() for f in (Path(__file__).parent.parent / "aipm" / "deploy").glob("*.service")}
    said = lambda unit, what: {path for line in units[unit] if line.startswith(what + "=") for path in line.split("=", 1)[1].split()}
    needs = {unit: {"/" + path.split("/")[1] for path in said(unit, "ReadWritePaths")} for unit in units}
    assert needs == {"aipm-keeper.service": {"/data"}, "aipm-relay.service": set(), "aipm-run.service": {"/scratch"}, "aipm-web.service": {"/data"}}
    needs["aipm-run.service"].add("/data")  # it reads the projects there
    assert {unit: said(unit, "RequiresMountsFor") for unit in units} == needs
