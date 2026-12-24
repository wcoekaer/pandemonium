"""Lets "claude", typed in your own shell, run in our tmux server from the start, so that it can be written to from anywhere.

Two files of ours in ~/.config/pandemonium, and a marked block of one line in the start file of your shell. Turning it off removes the block.
Whatever goes wrong here, the plain claude starts.
"""

import os
import pwd
import re
import time

from .mux import OPTIONS, Refused

BEGIN, END = "# >>> pandemonium >>>", "# <<< pandemonium <<<"
LINE = '[ -r "$HOME/.config/pandemonium/shell.sh" ] && . "$HOME/.config/pandemonium/shell.sh"'
FILES = {"zsh": (".zshrc",), "bash": (".bashrc",)}
OWN = re.compile(r"(?m)^\s*(?:alias\s+(?:-\w+\s+)*claude=|(?:function\s+)?claude\s*\(\)|function\s+claude\b)")

SHELL = r'''# Made by Pandemonium: "claude" starts in its tmux server, so that you can go on from any computer.
# Turn it off in Pandemonium, Settings, Every shell. For once: command claude
case $- in *i*) ;; *) return 0 ;; esac
alias claude >/dev/null 2>&1 && return 0
claude() {
  local s=97
  if [ -z "$TMUX" ] && [ -t 0 ] && [ -t 1 ] && [ -r "$HOME/.config/pandemonium/claude.py" ]; then
    command python3 -I "$HOME/.config/pandemonium/claude.py" "$@"
    s=$?
  fi
  case $s in 97|126|127) command claude "$@" ;; *) return $s ;; esac
}
'''

START = r'''"""Made by Pandemonium: starts Claude Code in its tmux server and shows it here. Ends with 97 when the plain claude should run."""
import json, os, re, secrets, shlex, shutil, subprocess, sys
PLAIN, OPTIONS = 97, @OPTIONS@
ALONE = {"--print", "--help", "--version", "--bg", "--background", "--cloud", "--desktop", "--tmux", "--output-format", "--input-format", "--init-only", "--teleport"}
WORDS = {"agents", "attach", "auth", "auto-mode", "config", "doctor", "gateway", "import", "install", "logs", "mcp", "migrate-installer", "plugin", "plugins", "project",
         "remote-control", "rc", "respawn", "rm", "setup-token", "stop", "ultrareview", "update", "upgrade"}
FOLDER = os.path.expanduser("~/.cache/pandemonium")
NEW = ("TMUX", "TMUX_PANE", "TERM", "TERM_PROGRAM", "TERM_PROGRAM_VERSION")       # these tell about the terminal, which is tmux's now
KEEP = ("HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR", "XDG_RUNTIME_DIR", "SSH_AUTH_SOCK", "PATH", "TERM", "COLORTERM")


def plain(args):
    """Whether this is no conversation in a terminal."""
    return bool(args) and args[0] in WORDS or any(a.split("=")[0] in ALONE or re.match(r"^-[a-zA-Z]*[phv][a-zA-Z]*$", a) for a in args)


def private(name):
    path = os.path.join(FOLDER, name)
    os.makedirs(path, mode=0o700, exist_ok=True)
    os.chmod(FOLDER, 0o700)
    return path


def listen(window):
    """Claude writes down exactly what it asks permission for, so that Pandemonium can show it whole. It answers nothing."""
    path = os.path.join(private("asks"), window + ".jsonl")
    hook = {"type": "command", "timeout": 5, "command": "umask 077; { cat; echo; } >> %s; exit 0" % shlex.quote(path)}
    return ["--settings", json.dumps({"hooks": {"PermissionRequest": [{"matcher": "Bash", "hooks": [hook]}], "PreToolUse": [{"matcher": "AskUserQuestion", "hooks": [hook]}]}})]


def inside(path):
    """In the tmux window: takes over the environment of the shell and becomes Claude."""
    with open(path) as f:
        d = json.load(f)
    os.unlink(path)
    env = {k: v for k, v in d["env"].items() if k not in NEW and k not in ("COLUMNS", "LINES")}
    env.update({k: os.environ[k] for k in NEW if k in os.environ}, CLAUDE_CODE_TMUX_TRUECOLOR="1")
    os.execve(d["program"], [d["program"]] + d["args"], env)


def main(args):
    env = dict(os.environ)
    tmux, program = shutil.which("tmux"), shutil.which("claude")
    if plain(args) or not tmux or not program or env.get("TMUX") or env.get("CLAUDECODE") or env.get("PANDEMONIUM") == "off":
        return PLAIN
    window = "claude-" + secrets.token_hex(4)
    given = os.path.join(private("start"), window + ".json")
    more = [] if any(a.split("=")[0] == "--settings" for a in args) else listen(window)
    with open(os.open(given, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        json.dump({"program": program, "args": more + args, "env": env}, f)
    base = [tmux, "-L", "pandemonium", "-f", "/dev/null"]
    size, clean = shutil.get_terminal_size((160, 50)), {k: env[k] for k in KEEP if k in env}

    def ask(*command):
        p = subprocess.run(base + list(command), env=clean, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        return p.returncode == 0 and p.stdout.decode("utf-8", "replace")

    def attach(term):
        return subprocess.call(base + ["attach-session", "-t", "=" + window], env=dict(clean, TERM=term), stderr=subprocess.DEVNULL)
    begin = ["start-server", ";"]
    for o in OPTIONS:
        begin += o.split(" ") + [";"]
    begin += ["new-session", "-d", "-s", window, "-x", str(size.columns), "-y", str(size.lines), "-c", os.getcwd().replace("#", "##"), sys.executable, "-I", os.path.abspath(__file__), "--inside", given, ";",
              "set-hook", "-p", "-t", "=" + window + ":", "pane-died", "detach-client -s '=" + window + "'"]
    try:
        if ask(*begin) is False and ask("has-session", "-t", "=" + window) is False:
            return PLAIN
        # A terminal that tmux does not know, or a session that has ended already
        if attach(clean.get("TERM") or "xterm-256color") and ask("has-session", "-t", "=" + window) is not False and attach("xterm-256color"):
            ask("kill-session", "-t", "=" + window)
            return PLAIN
        state = ask("display-message", "-p", "-t", "=" + window + ":", "#{pane_dead} #{pane_dead_status}")
        if not state or not state.strip():
            return 0                                            # Claude has ended
        dead, _, status = state.strip().partition(" ")
        if dead == "1":                                         # it could not start, or it crashed: say what it said
            text = ask("capture-pane", "-p", "-S", "-50", "-t", "=" + window + ":") or ""
            print("\n".join(x for x in text.splitlines() if x.strip() and not x.startswith("Pane is dead")))
            ask("kill-session", "-t", "=" + window)
            return int(status) if status.isdigit() and int(status) not in (0, 97, 126, 127) else 1
        print("It goes on in Pandemonium. To come back here: tmux -L pandemonium attach -t " + window)
        return 0
    finally:
        if os.path.exists(given):
            os.unlink(given)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--inside"]:
        inside(sys.argv[2])
    try:
        sys.exit(main(sys.argv[1:]))
    except OSError:
        sys.exit(PLAIN)
'''


class Shell:
    def __init__(self, home, shell=None):
        self.home, self.folder = home, os.path.join(home, ".config", "pandemonium")
        self.name = os.path.basename(shell or os.environ.get("SHELL") or pwd.getpwuid(os.getuid()).pw_shell)

    def files(self):
        return {"claude.py": START.replace("@OPTIONS@", repr(OPTIONS)), "shell.sh": SHELL}

    def file(self):
        return os.path.realpath(os.path.join(self.home, FILES[self.name][0])) if self.name in FILES else None

    def text(self):
        try:
            with open(self.file(), encoding="utf-8", errors="surrogateescape", newline="") as f:         # every sign as it is, also a lone ^M
                return f.read()
        except FileNotFoundError:
            return ""

    def state(self):
        """{"on", "why": the reason it cannot work here, "file"}"""
        if not self.file():
            return {"on": False, "file": "", "why": "Your shell there is %s. I only know zsh and bash." % (self.name or "unknown")}
        text = self.text()
        return {"on": BEGIN in text, "file": "~/" + FILES[self.name][0], "why": "Your %s gives claude a meaning of its own, and that stays as it is." % FILES[self.name][0] if OWN.search(text) else ""}

    @staticmethod
    def without(text):
        """Our lines out, and nothing else: what stands above and below them keeps its own line."""
        return re.sub(r"^%s\n.*?^%s(\n|\Z)" % (re.escape(BEGIN), re.escape(END)), "", text, flags=re.S | re.M)

    def write(self, path, text, mode):
        """Whole or not at all, and with the rights the file had."""
        try:
            mode = os.stat(path).st_mode & 0o777
        except OSError:
            pass
        new = path + ".pandemonium-new"
        with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode), "w", encoding="utf-8", errors="surrogateescape", newline="") as f:
            f.write(text)
        os.chmod(new, mode)
        os.replace(new, path)

    def place(self):
        os.makedirs(self.folder, mode=0o700, exist_ok=True)
        for name, text in self.files().items():
            self.write(os.path.join(self.folder, name), text, 0o644)

    def set(self, on):
        now = self.state()
        if on and now["why"]:
            raise Refused(now["why"])
        path = self.file()
        if on == now["on"] or not path:
            if on:
                self.place()
            return now
        text = self.text()
        if on:
            self.place()
            if text:                                    # as it was, in case you want to compare
                self.write(os.path.join(self.folder, "%s.before-%s" % (os.path.basename(path).lstrip("."), time.strftime("%Y%m%d-%H%M%S"))), text, 0o600)
            self.write(path, (text + ("" if not text or text.endswith("\n") else "\n")) + "%s\n%s\n%s\n" % (BEGIN, LINE, END), 0o644)
        else:
            self.write(path, self.without(text), 0o644)
            for name in self.files():
                if os.path.exists(os.path.join(self.folder, name)):
                    os.unlink(os.path.join(self.folder, name))
        return self.state()

    def refresh(self):
        """After an update of Pandemonium: the newest version of our two files, where it is on."""
        if self.file() and BEGIN in self.text():
            self.place()
