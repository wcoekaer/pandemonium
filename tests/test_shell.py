"""Typing `claude` in your own shell: it starts in our tmux server, and whatever goes wrong, the plain one starts."""
import json
import os
import pty
import re
import shutil
import subprocess
import sys
import time

import pytest

from pandemonium.agent.mux import Refused
from pandemonium.agent.shell import BEGIN, END, SHELL, Shell

TMUX = shutil.which("tmux") or shutil.which("tmux", path="/opt/homebrew/bin")
FAKE = """#!/bin/sh
[ "$1" = mcp ] && { echo "plain $*"; exit 3; }
printf 'ran|%s|%s|%s|%s\\n' "$TMUX" "$PWD" "$MINE" "$*" >> "$HOME/ran"
case "$*" in *crash) echo "it went wrong"; exit 5;; esac
echo READY; read x; exit 0
"""


@pytest.fixture
def home(tmp_path):
    (tmp_path / "bin").mkdir()
    (tmp_path / "bin" / "claude").write_text(FAKE)
    (tmp_path / "bin" / "claude").chmod(0o755)
    return tmp_path


def test_it_comes_and_goes_without_a_trace(home):
    rc = home / ".zshrc"
    rc.write_text("export A=1\nalias ll='ls -l'")
    rc.chmod(0o640)
    s = Shell(str(home), "/bin/zsh")
    assert s.state() == {"on": False, "file": "~/.zshrc", "why": ""}
    assert s.set(True)["on"] and s.set(True)["on"]
    text = rc.read_text()
    assert text.count(BEGIN) == text.count(END) == 1 and text.startswith("export A=1\nalias ll='ls -l'\n") and rc.stat().st_mode & 0o777 == 0o640
    kept = [p for p in (home / ".config/pandemonium").iterdir() if "before" in p.name]
    assert len(kept) == 1 and kept[0].read_text() == "export A=1\nalias ll='ls -l'" and kept[0].stat().st_mode & 0o777 == 0o600
    assert not s.set(False)["on"]
    assert rc.read_text().rstrip("\n") == "export A=1\nalias ll='ls -l'" and not (home / ".config/pandemonium/shell.sh").exists()


@pytest.mark.parametrize("before, after", [("export A=1\n", "export B=2\n"), ("export A=1\n", "export B=2"), ("export A=1\n\n", "\nexport B=2\n"), ("bindkey -s '^G' 'ls\r'\r\n", "\r\nexport B=2\r\n"), ("", "export B=2\n")])
def test_only_our_lines_go(home, before, after):
    rc = home / ".zshrc"
    rc.write_bytes(before.encode())
    s = Shell(str(home), "/bin/zsh")
    s.set(True)
    assert rc.read_bytes().startswith(before.encode())
    with open(rc, "ab") as f:                                       # an installer adds its own line later
        f.write(after.encode())
    s.set(False)
    assert rc.read_bytes() == (before + after).encode()


def test_a_link_stays_a_link_and_your_own_claude_stays_yours(home):
    (home / "dot").mkdir()
    (home / "dot" / "bashrc").write_text("# mine\n")
    (home / ".bashrc").symlink_to(home / "dot" / "bashrc")
    s = Shell(str(home), "/bin/bash")
    s.set(True)
    assert (home / ".bashrc").is_symlink() and BEGIN in (home / "dot" / "bashrc").read_text()
    for own in ("alias claude='claude --model opus'\n", "claude() { command claude --verbose \"$@\"; }\n", "function claude { :; }\n"):
        (home / ".zshrc").write_text(own)
        z = Shell(str(home), "/bin/zsh")
        assert z.state()["why"]
        with pytest.raises(Refused):
            z.set(True)
        assert (home / ".zshrc").read_text() == own
    fish = Shell(str(home), "/usr/bin/fish")
    assert "fish" in fish.state()["why"] and not fish.set(False)["on"]
    with pytest.raises(Refused):
        fish.set(True)


def test_an_update_brings_the_newest_version_only_where_it_is_on(home):
    s = Shell(str(home), "/bin/bash")
    s.refresh()
    assert not (home / ".config/pandemonium").exists()
    s.set(True)
    (home / ".config/pandemonium/shell.sh").write_text("old")
    s.refresh()
    assert (home / ".config/pandemonium/shell.sh").read_text() == SHELL


def typed(home, shell, line, answer=b"\n", more=None, seconds=12):
    """Types a line into a real interactive shell in a terminal, and returns all that was shown."""
    path = "%s:%s:/usr/bin:/bin" % (home / "bin", os.path.dirname(TMUX or "/usr/bin/tmux"))
    env = dict({"HOME": str(home), "PATH": path, "TERM": "xterm-256color", "SHELL": shell, "MINE": "kept", "TMUX_TMPDIR": str(home), "LANG": "en_US.UTF-8", "PS1": "$ "}, **(more or {}))
    pid, fd = pty.fork()
    if not pid:
        os.chdir(home)
        os.execve(shell, [shell, "-i"], env)
    out, end, told = b"", time.time() + seconds, False
    os.write(fd, line.encode() + b"; echo EN''D=$?\n")
    import select
    while time.time() < end and not re.search(rb"END=\d", out):
        if select.select([fd], [], [], .2)[0]:
            try:
                out += os.read(fd, 65536)
            except OSError:
                break
        if b"READY" in out and not told:
            told = True
            time.sleep(.3)
            os.write(fd, answer)
    os.write(fd, b"exit\n")
    time.sleep(.1)
    os.close(fd)
    try:
        os.kill(pid, 9)
    except ProcessLookupError:
        pass
    os.waitpid(pid, 0)
    return out.decode("utf-8", "replace")


@pytest.mark.skipif(not TMUX, reason="tmux is not installed")
@pytest.mark.parametrize("shell", [x for x in ("/bin/zsh", "/bin/bash") if os.path.exists(x)])
def test_in_a_real_shell(home, shell):
    # The path of its socket must be short, and the server must be one of its own.
    import tempfile
    own = tempfile.mkdtemp(prefix="pt", dir="/tmp")
    tmux = lambda *a: subprocess.run([TMUX, "-L", "pandemonium", *a], env=dict(os.environ, TMUX_TMPDIR=own), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout.decode()
    # tmux gets a clean environment, so the folder of its socket is passed by a small wrapper
    (home / "bin" / "tmux").write_text('#!/bin/sh\nTMUX_TMPDIR=%s exec %s "$@"\n' % (own, TMUX))
    (home / "bin" / "tmux").chmod(0o755)
    try:
        s = Shell(str(home), shell)
        s.set(True)
        out = typed(home, shell, "claude --model opus 'two words'")
        assert "END=0" in out, out
        ran = (home / "ran").read_text().splitlines()
        assert len(ran) == 1
        _, inside, folder, mine, args = ran[0].split("|", 4)
        assert "pandemonium" in inside and folder == os.path.realpath(home) and mine == "kept"
        assert args.startswith("--settings ") and args.endswith("--model opus two words")
        hook = json.loads(args[len("--settings "):args.index(" --model")])
        assert set(hook["hooks"]) == {"PermissionRequest", "PreToolUse"}
        assert not list((home / ".cache/pandemonium/start").iterdir()) and not tmux("list-sessions")
        # What is no conversation runs as always, with its own exit code
        out = typed(home, shell, "claude mcp list")
        assert "plain mcp list" in out and "END=3" in out
        out = typed(home, shell, "claude -p hello < /dev/null")
        assert (home / "ran").read_text().splitlines()[-1] == "ran||%s|kept|-p hello" % os.path.realpath(home)
        # A start that fails says why
        out = typed(home, shell, "claude crash")
        assert "it went wrong" in out and "END=5" in out and not tmux("list-sessions")
        # You leave, it goes on
        out = typed(home, shell, "claude stay", answer=b"\x02d")
        assert "It goes on in Pandemonium" in out and tmux("list-sessions").startswith("claude-")
        # And without tmux, or inside of it, the plain one
        n = len((home / "ran").read_text().splitlines())
        typed(home, shell, "claude x", more={"TMUX": "/tmp/other,1,0"})
        assert (home / "ran").read_text().splitlines()[n] == "ran|/tmp/other,1,0|%s|kept|x" % os.path.realpath(home)
    finally:
        tmux("kill-server")
        shutil.rmtree(own, ignore_errors=True)


def test_a_script_gets_the_plain_one(home):
    s = Shell(str(home), "/bin/bash")
    s.set(True)
    env = {"HOME": str(home), "PATH": "%s:/usr/bin:/bin" % (home / "bin")}
    p = subprocess.run(["/bin/bash", "-c", ". ~/.bashrc; claude mcp list"], env=env, stdout=subprocess.PIPE)
    assert p.stdout == b"plain mcp list\n" and p.returncode == 3
    compile(s.files()["claude.py"], "claude.py", "exec")
    assert sys.version_info >= (3, 9)
