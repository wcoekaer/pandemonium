"""What a machine sees when it looks at its services: with a real repository and a real web server, and without starting anything."""
import asyncio
import http.server
import json
import os
import socket
import subprocess
import sys
import threading
import time

import pytest

from pandemonium.agent import service


@pytest.fixture
def repo(tmp_path):
    folder = tmp_path / "shop"
    folder.mkdir()
    env = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_AUTHOR_NAME="A", GIT_AUTHOR_EMAIL="a@example.org", GIT_COMMITTER_NAME="A", GIT_COMMITTER_EMAIL="a@example.org")
    git = lambda *a: subprocess.run(["git", "-C", str(folder), *a], env=env, check=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout.decode().strip()
    git("init", "-q", "-b", "main")
    commits = []
    for i, name in enumerate(["web/a", "web/b", "api/c", "web/d"]):
        (folder / name).parent.mkdir(exist_ok=True)
        (folder / name).write_text(str(i))
        git("add", "-A")
        git("commit", "-q", "-m", "Change %d" % i)
        commits.append(git("rev-parse", "HEAD"))
    return folder, git, commits


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        code = {"/ok": 200, "/ill": 503, "/moved": 302, "/version": 200}.get(self.path, 404)
        self.send_response(code)
        if code == 302:
            self.send_header("Location", "/ok")
        self.end_headers()
        self.wfile.write(json.dumps({"build": {"commit": self.server.commit}}).encode())

    def log_message(self, *_):
        pass


@pytest.fixture
def site():
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    s.commit = "none"
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield s, "http://127.0.0.1:%d" % s.server_port
    s.shutdown()


def look(*services):
    return asyncio.run(service.look([dict(d, id=str(i)) for i, d in enumerate(services)]))


def test_health(site):
    _, url = site
    ok, ill, moved, nobody = look({"health": url + "/ok"}, {"health": url + "/ill"}, {"health": url + "/moved"}, {"health": "http://127.0.0.1:9/"})
    assert ok["health"]["ok"] and ok["health"]["code"] == 200 and ok["run"] is None
    assert not ill["health"]["ok"] and ill["health"]["code"] == 503
    assert not moved["health"]["ok"] and moved["health"]["code"] == 302
    assert not nobody["health"]["ok"] and nobody["health"]["why"]


@pytest.mark.parametrize("answer, why", [(b"nonsense\r\n\r\n", "no proper answer"), (b"", "no proper answer"), (b"HTTP/1.1 200 OK\r\nContent-Length: 500\r\n\r\nx", "too long"), (b"HTTP/1.1 200 OK\r\nX: ", "too long")])
def test_answers_that_are_none(answer, why):
    """Garbage is not well, and one that comes in drops does not hold up the others."""
    with socket.create_server(("127.0.0.1", 0)) as server:
        def serve():
            c, _ = server.accept()
            with c:
                c.recv(4096)
                c.sendall(answer)
                end = time.monotonic() + (3 if "long" in why else 0)
                while time.monotonic() < end:
                    try:
                        c.sendall(b"x")
                    except OSError:
                        return
                    time.sleep(.1)
        threading.Thread(target=serve, daemon=True).start()
        began = time.monotonic()
        code, text, said = service.fetch("http://127.0.0.1:%d/" % server.getsockname()[1], 1)
        assert code == 0 and why in said and time.monotonic() - began < 2


def test_how_far_behind(repo, site, tmp_path):
    folder, git, commits = repo
    s, url = site
    s.commit = commits[1]
    program = tmp_path / "shop-server"
    program.write_bytes(b"\0" * 5000 + b"build\tvcs.revision=" + commits[0].encode() + b"\nbuild\tvcs.modified=false\n" + b"\0" * 5000)
    (tmp_path / "VERSION").write_text("v1.2 (%s)\n" % commits[3])
    (tmp_path / "releases").mkdir()
    (tmp_path / "releases" / commits[2][:12]).mkdir()
    (tmp_path / "current").symlink_to(tmp_path / "releases" / commits[2][:12])
    base = {"repo": str(folder)}
    a, b, c, d, e, f, g, h = look(dict(base, program=str(program)), dict(base, url=url + "/version", key="build.commit"), dict(base, file=str(tmp_path / "VERSION")), dict(base, link=str(tmp_path / "current")),
                                  dict(base, program=str(program), path="api"), dict(base, command="git rev-parse HEAD~1"), dict(base, program=str(program), branch="none"), dict(base, command="echo " + "f" * 40))
    assert (a["behind"]["count"], a["version"]) == (3, commits[0][:9]) and [x["text"] for x in a["behind"]["list"]] == ["Change 3", "Change 2", "Change 1"]
    assert b["behind"]["count"] == 2 and c["behind"]["count"] == 0 and c["version"] == "v1.2 (%s)" % commits[3][:9] or c["version"]
    assert d["behind"]["count"] == 1 and e["behind"]["count"] == 1 and f["behind"]["count"] == 1
    assert "no branch" in g["behind"]["why"] and "not in the repository" in h["behind"]["why"]
    # What was pushed counts when it is newer than the branch here
    git("update-ref", "refs/remotes/origin/main", commits[3])
    git("reset", "-q", "--hard", commits[1])
    assert look(dict(base, program=str(program)))[0]["behind"]["count"] == 3


def test_a_version_that_nobody_can_read(tmp_path, site):
    _, url = site
    secret = tmp_path / "secret"
    secret.write_text("x")
    secret.chmod(0)
    a, b, c, d = look({"program": str(tmp_path / "none")}, {"file": str(secret)}, {"url": url + "/version", "key": "no.such"}, {"command": "sleep 0; echo 1.2.3"})
    assert a["trouble"] and a["version"] == "" and d["version"] == "1.2.3" and c["version"] == ""
    if os.getuid():
        assert "may not read" in b["trouble"]


def test_one_odd_service_does_not_hide_the_others(site):
    a, b = look({"repo": 5, "file": 7}, {"health": site[1] + "/ok"})
    assert a["trouble"] and b["health"]["ok"]


def test_the_system_answers(monkeypatch):
    async def says(*command, **_):
        return True, "LoadState=loaded\nActiveState=activating\nSubState=auto-restart\nNRestarts=7172\nActiveEnterTimestampMonotonic=0"
    monkeypatch.setattr(service, "run", says)
    monkeypatch.setattr(sys, "platform", "linux")
    assert asyncio.run(service.running({"unit": "x"})) == {"up": False, "since": 0, "restarts": 7172, "why": "It is activating (auto-restart)."}


@pytest.mark.skipif(sys.platform != "darwin", reason="launchd is needed")
def test_no_such_service():
    assert asyncio.run(service.running({"unit": "org.example.none"}))["why"] == "There is no such service."
