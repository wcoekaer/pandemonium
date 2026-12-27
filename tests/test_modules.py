"""Optional parts: the console is whole without them, knows none of them by name, and gives them no more than they say they need."""

import asyncio
import json
import os
import re
import shutil
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from pandemonium import config, modules, web
from pandemonium.auth import Gate
from pandemonium.hub import Hub, Trouble
from pandemonium.web import Console, Memory, allowed, takes

ROOT = Path(__file__).resolve().parent.parent
COMPUTER, SCRIPT = {"kind": "computer", "name": "Mac", "id": "a"}, {"kind": "key", "may": "all", "name": "script", "id": "b"}
PART = '''
def setting(value):
    if value != "yes": raise ValueError("lamp needs yes.")
    return value
class Lamp:
    title = "Lamp"
    asks = {"lamp_on": {"says": "lit"}, "lamp_see": {"reads": True, "outside": True}, "lamp_off": {"says": "put out", "outside": True, "takes": True}}
    def note(self, d): return "red"
    async def do(self, what, d): return {"did": what}
def module(c): return Lamp()
'''


@pytest.fixture(autouse=True)
def lists():
    """A module adds to the lists of requests; the next test begins without that."""
    all_ = (web.YOURS, web.NOTED, web.HOME, web.TAKES)
    were = [set(x) for x in all_]
    yield
    for x, was in zip(all_, were):
        x.clear()
        x.update(was)


@pytest.fixture
def lamp(tmp_path, monkeypatch):
    (tmp_path / "lamp").mkdir()
    (tmp_path / "lamp" / "console.py").write_text(PART)
    (tmp_path / "lamp" / "console.js").write_text("export const show = () => {};")
    monkeypatch.setattr(modules, "ROOT", tmp_path)
    monkeypatch.syspath_prepend(str(tmp_path))
    yield tmp_path
    for name in [n for n in sys.modules if n.split(".")[0] == "lamp"]:
        del sys.modules[name]


def console(tmp_path, **more):
    c = config.complete(dict({"data": str(tmp_path / "data"), "machines": []}, **more))
    c["data"].mkdir(exist_ok=True)
    x = Console(Hub(c), Gate(c["data"] / "devices.json", "me", 30), Memory(c["data"] / "state.json"), [])
    for name, m in modules.load(c).items():
        x.add(name, m)
    return x


def test_a_part_without_a_setting_is_not_even_loaded(lamp):
    assert console(lamp).modules == {} and "lamp.console" not in sys.modules
    assert list(console(lamp, lamp="yes").modules) == ["lamp"]
    with pytest.raises(config.Problem, match="lamp needs yes"):
        config.complete({"lamp": "no"})
    assert modules.load(config.complete({"nothing": "yes"})) == {}


def test_a_part_gets_the_least_unless_it_says_more(lamp):
    async def work():
        x = console(lamp, lamp="yes")
        x.outside = type("Door", (), {"closed": False})()
        outside = dict(COMPUTER, door=True)
        for what in ("lamp_on", "lamp_see", "lamp_off"):
            assert allowed(COMPUTER, {"do": what})
            for may in ("brief", "look", "work", "all"):
                assert not allowed(dict(SCRIPT, may=may), {"do": what})
            assert await x.do({"do": what}, COMPUTER) == {"did": what}
        with pytest.raises(Trouble, match="Only at home"):
            await x.do({"do": "lamp_on"}, outside)
        assert await x.do({"do": "lamp_see"}, outside) and await x.do({"do": "lamp_off"}, outside)
        assert takes({"do": "lamp_off"}) and not takes({"do": "lamp_on"}) and not takes({"do": "lamp_see"})
        notes = [(n["do"], n["note"], bool(n.get("error"))) for n in x.hub.log.read(0, float("inf"), 20)]
        assert notes == [("lamp_on", "red", False), ("lamp_off", "red", False), ("lamp_on", "red", True), ("lamp_off", "red", False)]
    asyncio.run(work())


@pytest.mark.parametrize("asks", [{"add_key": {"says": "x"}}, {"send": {"reads": True}}, {"pass_remove": {"says": "x"}}, {"state": {"reads": True}}, {"lamp_x": {}}, {"lamp_x": {"says": ""}},
                                  {"lamp_x": {"says": "x", "reads": True}}, {"lamp_x": {"says": "x", "keys": True}}])
def test_a_part_cannot_take_over_or_keep_quiet(tmp_path, asks):
    x, before = console(tmp_path), [set(s) for s in (web.YOURS, web.NOTED, web.HOME, web.TAKES)]
    with pytest.raises(ValueError, match="cannot answer|has to say"):
        x.add("bad", type("Bad", (), {"title": "Bad", "asks": asks})())
    assert not x.modules and not x.asks and before == [web.YOURS, web.NOTED, web.HOME, web.TAKES]


def test_the_console_knows_no_part_by_name():
    names = [p.parent.name for p in ROOT.glob("*/console.py")]
    assert "aipm" in names
    for f in [*(ROOT / "pandemonium").rglob("*.py"), *(ROOT / "web" / "js").glob("*.js"), ROOT / "web" / "index.html"]:
        assert not re.search(r"(?i)\b(%s|ai-pm|pm_(add|list|change|renew|remove))\b" % "|".join(names), f.read_text()), f.name


def test_their_pages_follow_the_same_rules():
    for f in ROOT.glob("*/console.js"):
        text = f.read_text()
        assert not re.search(r"innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|srcdoc|\beval\(|new Function", text), f
        assert re.search(r"^export (async )?function show\(", text, re.M), f
        for path in re.findall(r"from '([^']+)'", text):
            assert path.startswith("/web/js/") and (ROOT / path[1:]).is_file(), path


@pytest.mark.parametrize("there", [True, False])
def test_the_real_console_with_and_without_the_folder(tmp_path, there):
    """The program itself, from a copy: once with the setting and the folder, and once with neither."""
    copy = tmp_path / "copy"
    copy.mkdir()
    for name in ("pandemonium", "web") + (("aipm",) if there else ()):
        shutil.copytree(ROOT / name, copy / name, ignore=shutil.ignore_patterns("__pycache__", "fonts", "themes", "sandbox"))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    (copy / "config.yaml").write_text(json.dumps(dict({"listen": "127.0.0.1", "port": port, "machines": [], "data": str(tmp_path / "data"), "user": "me"}, **({"aipm": "admin@pm.example.com"} if there else {}))))
    env = {k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "XPC_SERVICE_NAME")}
    key = subprocess.run([sys.executable, "-m", "pandemonium", "--config", "config.yaml", "--may", "all", "key", "test"], cwd=copy, env=env, check=True, capture_output=True, text=True).stdout.split()[-1]
    p = subprocess.Popen([sys.executable, "-m", "pandemonium", "--config", "config.yaml"], cwd=copy, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    plain = ssl._create_unverified_context()

    def get(path, body=None, **headers):
        r = urllib.request.Request("https://localhost:%d%s" % (port, path), None if body is None else json.dumps(body).encode(), dict(headers, **{"Content-Type": "application/json"}))
        try:
            with urllib.request.urlopen(r, timeout=5, context=plain) as a:
                return a.status, a.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()
    try:
        until = time.time() + 20
        while True:
            try:
                assert get("/")[0] == 200
                break
            except (OSError, urllib.error.URLError):
                assert p.poll() is None and time.time() < until, p.stdout.read() if p.poll() is not None else "It does not answer."
                time.sleep(.1)
        mine = {"Authorization": "Bearer " + key}
        assert "sessions" in json.loads(get("/api/do", {"do": "state"}, **mine)[1])["ok"]
        for f in (copy / "web" / "js").glob("*.js"):                    # each page finds everything that it asks for
            for path in re.findall(r"from '\./([^']+)'", f.read_text()):
                assert get("/web/js/" + path)[0] == 200, path
        assert get("/modules/aipm.js")[0] == 401                        # strangers do not learn which parts there are
        code, text = get("/modules/aipm.js", **mine)
        assert (code, "export async function show(" in text) == ((200, True) if there else (404, False))
        for bad in ("/modules/web.js", "/modules/pandemonium.js", "/modules/..%2Fweb%2Fjs%2Fapp.js"):
            assert get(bad, **mine)[0] == 404, bad
        code, text = get("/api/do", {"do": "pm_add", "name": "Robin", "projects": ["Shop"]}, **mine)
        assert ("This key may not do that." if there else "no such request") in text
    finally:
        p.terminate()
        said = p.communicate(timeout=20)[0]
    assert "Traceback" not in said, said
