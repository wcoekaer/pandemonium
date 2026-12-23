import asyncio
import json
import os
import tempfile

import pytest

from pandemonium.agent import profiles
from pandemonium.agent.claude import Sessions
from pandemonium.agent.mux import Refused
from tests.test_codex import Service
from tests.test_machine import machine, said, until


def home(tmp_path):
    usual = tmp_path / ".claude"
    (usual / "skills").mkdir(parents=True)
    (usual / "CLAUDE.md").write_text("Be brief.")
    (usual / "settings.json").write_text('{"theme": "dark"}')
    (usual / ".credentials.json").write_text("secret")
    (tmp_path / ".claude.json").write_text(json.dumps({"oauthAccount": {"accountUuid": "one", "emailAddress": "one@example.com"}, "mcpServers": {"x": {}}, "projects": {}}))
    (tmp_path / ".codex").mkdir()
    (tmp_path / ".codex" / "config.toml").write_text('model = "x"')
    (tmp_path / ".codex" / "auth.json").write_text("secret")
    return str(tmp_path)


def test_a_new_profile_shares_everything_but_the_sign_in(tmp_path):
    h = home(tmp_path)
    path = profiles.create(h, "claude", "work")
    assert os.path.realpath(path + "/projects") == os.path.realpath(h + "/.claude/projects") and os.path.islink(path + "/skills")
    assert open(path + "/CLAUDE.md").read() == "@%s/.claude/CLAUDE.md\n" % h and json.load(open(path + "/settings.json")) == {"theme": "dark"}
    own = json.load(open(path + "/.claude.json"))
    assert own == {"hasCompletedOnboarding": True, "mcpServers": {"x": {}}} and os.stat(path).st_mode & 0o77 == 0
    codex = profiles.create(h, "codex", "work")
    assert open(codex + "/config.toml").read() == 'model = "x"'
    for p in (path, codex):
        assert not [f for f in os.listdir(p) if "auth" in f or "credential" in f], "the sign-in must not be copied"
    assert profiles.found(h, "claude") == ["", "work"] == profiles.found(h, "codex")


def test_names_and_folders_that_do_not_fit(tmp_path):
    h = home(tmp_path)
    for bad in ("", "Work", "../x", "a b", "-x", "x" * 25, "a/b", "a\n"):
        with pytest.raises(Refused):
            profiles.create(h, "claude", bad)
    (tmp_path / ".claude-backup").mkdir()
    (tmp_path / ".claude-backup" / "old").write_text("mine")
    assert profiles.found(h, "claude") == [""]
    with pytest.raises(Refused, match="something else"):
        profiles.create(h, "claude", "backup")
    profiles.create(h, "claude", "work")
    with pytest.raises(Refused, match="already"):
        profiles.create(h, "claude", "work")


def test_the_other_sign_in_on_the_machine_is_kept_out(tmp_path):
    v = profiles.variables(str(tmp_path), "claude", "work")
    assert v["ANTHROPIC_CONFIG_DIR"].startswith(v["CLAUDE_CONFIG_DIR"]) and profiles.variables(str(tmp_path), "claude", "") == {}
    assert profiles.command(str(tmp_path), "claude", "", ["claude"]) == ["claude"]


def test_each_profile_has_its_account(tmp_path):
    h = home(tmp_path)
    path = profiles.create(h, "claude", "work")
    s = Sessions(h)
    assert s.account()["name"] == "one@example.com" and s.account("work")["id"] == ""
    d = json.load(open(path + "/.claude.json"))
    with open(path + "/.claude.json", "w") as f:
        json.dump(dict(d, oauthAccount={"accountUuid": "two", "emailAddress": "two@example.com"}), f)
    os.utime(path + "/.claude.json", (1, 1))
    assert s.account("work")["name"] == "two@example.com" and s.account("work")["profile"] == "work" and s.account()["name"] == "one@example.com"


def test_a_session_goes_on_with_another_account(tmp_path):
    async def work(m, shop):
        got = await m.add_profile("claude", "Work")
        assert got["profile"] == "work" and "CLAUDE_CONFIG_DIR=" in got["shell"]
        sid = await m.start("claude", shop, words="remember this")
        await until(m, lambda: m.sessions.get(sid, {}).get("pid") and "remember this" in " ".join(said(m, sid)))
        assert m.sessions[sid]["profile"] == ""
        with pytest.raises(Refused, match="already"):
            await m.takeover(sid, True, "")
        await until(m, lambda: m.sessions[sid]["state"] == "turn")
        assert await m.takeover(sid, True, "work") == sid
        await until(m, lambda: m.sessions.get(sid, {}).get("pid") and m.sessions[sid]["profile"] == "work")
        assert "remember this" in " ".join(said(m, sid))
        await m.send(sid, "and go on")
        await until(m, lambda: "and go on" in " ".join(said(m, sid)))
        await m.stop(sid)
        await until(m, lambda: not m.sessions)
        await m.reopen(sid, profile="work")
        await until(m, lambda: m.sessions.get(sid, {}).get("pid") and m.sessions[sid]["profile"] == "work")
        with pytest.raises(Refused, match="no profile"):
            await m.start("claude", shop, profile="other")
        await m.stop(sid)
    machine(tmp_path, "plain", work)


def test_a_profile_with_conversations_of_its_own(tmp_path):
    async def work(m, shop):
        own = os.path.join(m.home, ".claude-private")
        os.makedirs(own + "/projects")
        with open(own + "/.claude.json", "w") as f:
            f.write("{}")
        sid = await m.start("claude", shop, words="just here", profile="private")
        await until(m, lambda: m.sessions.get(sid, {}).get("pid") and "just here" in " ".join(said(m, sid)))
        with pytest.raises(Refused, match="of its own"):
            await m.takeover(sid, True, "")
        assert m.sessions[sid]["pid"], "it still runs"
        await m.stop(sid)
        await until(m, lambda: not m.sessions)
        assert [x["profile"] for x in m.claude.closed(set())] == ["private"]
    machine(tmp_path, "plain", work)


def test_codex_threads_go_to_the_service_of_their_profile(tmp_path):
    async def work(m, shop):
        profiles.create(m.home, "codex", "work")
        service = Service()
        with tempfile.TemporaryDirectory(dir="/tmp") as short:        # a socket's path must be
            server = await asyncio.start_unix_server(service.handle, short + "/s")
            m.refresh()
            m.codexes["work"].path = short + "/s"
            m.which = lambda name: "/usr/bin/true"
            sid = await m.start("codex", shop, words="go", profile="work")
            await until(m, lambda: sid in m.sessions)
            assert m.sessions[sid]["profile"] == "work" and m.sessions[sid]["attach"].startswith("CODEX_HOME=")
            await m.send(sid, "more")
            m.codexes["work"].threads[sid].order.clear()
            with pytest.raises(Refused, match="first message"):
                await m.terminal(sid)
            m.codexes["work"].threads[sid].order.append("x")
            m.codexes["work"].threads[sid].entries["x"] = {"id": "x", "kind": "say", "text": "", "at": 1}
            m.sessions[sid]["cwd"] = shop
            m.which = lambda name: "/bin/cat"
            command = await m.terminal(sid)
            assert command[-1] == "=codex-" + sid[-12:]
            assert [k for k, _ in service.heard if k.startswith("turn/")][:2] == ["turn/start", "turn/steer"]
            assert [a["name"] for a in m.state()["accounts"] if a["tool"] == "codex"] == ["demo@example.com"]
            with pytest.raises(Refused, match="not running"):
                await m.start("codex", shop)
            await m.stop(sid)
            assert not [p for p in await m.mux.panes() if p["name"].startswith("codex-")]
            server.close()
            for j in m.jobs.values():
                j.cancel()
            await asyncio.gather(*m.jobs.values(), return_exceptions=True)
    machine(tmp_path, "plain", work)
