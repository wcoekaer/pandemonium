"""Runs Claude Code in a tmux server of its own, types into it and answers its questions.

`tmux -L pandemonium attach` opens the same sessions from any shell. Sessions in your own tmux server are found as well.
"""

import asyncio
import os
import re
import shlex
import shutil
import time
import uuid

from . import screen

SERVER = "pandemonium"
FIELDS = ("session_name", "pane_id", "pane_tty", "pane_pid", "pane_dead", "session_created", "session_attached", "window_width", "window_height", "pid", "start_time", "pane_current_path")
SIZE = (160, 90)                    # of a window nobody looks at: large, so that a long question fits on it
STAYS = "set -s exit-empty off"     # when its last session ends, the server goes on: only a crash or a restart ends it
OPTIONS = (STAYS, "set -g status off", "set -g mouse on", "set -g history-limit 50000", "set -g default-terminal screen-256color", "set -g escape-time 10",
           "set -g focus-events on", "set -g window-size latest", "set -g remain-on-exit failed", "set -ga terminal-overrides ,*:Tc")
PATHS = ("~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin", "~/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin")
KEYS = {"escape": "Escape", "enter": "Enter", "up": "Up", "down": "Down", "left": "Left", "right": "Right", "tab": "Tab", "space": "Space"}


class Refused(Exception):
    """Something was not done, with the reason in words for the person who asked."""


class Pasted(Refused):
    """The message may be in the terminal already, so it must not be sent again by itself."""


def environment():
    """A clean environment: what the hub or a coding agent set for itself must not leak into new sessions."""
    env = {k: v for k, v in os.environ.items() if k in ("HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TMPDIR", "XDG_RUNTIME_DIR", "SSH_AUTH_SOCK")}
    env.setdefault("LANG", "en_US.UTF-8")
    old = os.environ.get("PATH", "").split(":")
    env["PATH"] = ":".join(dict.fromkeys([os.path.expanduser(p) for p in PATHS] + [p for p in old if p.startswith("/")]))
    env["TERM"] = "xterm-256color"
    return env


class Mux:
    def __init__(self, server=SERVER):
        self.server, self.env = server, environment()
        self.tmux = shutil.which("tmux", path=self.env["PATH"])
        self.running = ""                       # which server of ours runs, "" when none does: its number and when it started

    async def run(self, *args, given=None, own=True):
        """A tmux command. Returns its output, or raises Refused with what tmux said."""
        if not self.tmux:
            raise Refused("tmux is not installed on this machine.")
        where = ["-L", self.server, "-f", "/dev/null"] if own else []
        p = await asyncio.create_subprocess_exec(self.tmux, *where, *args, env=self.env, stdin=asyncio.subprocess.PIPE if given is not None else asyncio.subprocess.DEVNULL,
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        try:
            out, err = await asyncio.wait_for(p.communicate(given.encode() if given is not None else None), 10)
        except asyncio.TimeoutError:
            p.kill()
            raise Refused("tmux does not answer.")
        if p.returncode:
            raise Refused("tmux: " + (err.decode("utf-8", "replace").strip() or "error %d" % p.returncode))
        return out.decode("utf-8", "replace")

    async def panes(self):
        """Every tmux window on this machine, ours and your own: a list of dicts."""
        out = []
        for own in (True, False):
            try:
                text = await self.run("list-panes", "-a", "-F", "|".join("#{%s}" % f for f in FIELDS), own=own)
            except Refused as e:
                if own:
                    await self.which(str(e))
                continue                        # no such server
            for row in text.splitlines():
                v = row.split("|", len(FIELDS) - 1)
                if len(v) == len(FIELDS):
                    if own and not out:
                        await self.met("%s|%s" % (v[9], v[10]))
                    out.append({"name": v[0], "id": v[1], "tty": v[2].replace("/dev/", ""), "pid": int(v[3] or 0), "dead": v[4] == "1",
                                "created": int(v[5] or 0), "attached": v[6] not in ("", "0"), "size": (int(v[7] or 0), int(v[8] or 0)), "cwd": v[11], "own": own})
        return out

    async def which(self, why):
        """Which server of ours runs, when it has no sessions. What went wrong for a moment changes nothing."""
        if re.search(r"no server running|error connecting", why):
            self.running = ""
        elif "does not answer" not in why and "not installed" not in why:
            try:
                await self.met((await self.run("display-message", "-p", "#{pid}|#{start_time}")).strip())
            except Refused:
                pass

    async def met(self, server):
        if server != self.running and re.fullmatch(r"\d+\|\d+", server):
            self.running = server
            try:
                await self.run(*STAYS.split(" "))
            except Refused:
                pass                            # it ended just now

    async def capture(self, pane, colors=False):
        # tmux scrolls up to write "Pane is dead", which can push the reason off the screen
        return await self.run("capture-pane", "-p", *(["-e"] if colors else []), *(["-S", "-50"] if pane["dead"] else []), "-t", pane["id"], own=pane["own"])

    async def keys(self, pane, *keys):
        await self.run("send-keys", "-t", pane["id"], *keys, own=pane["own"])

    async def start(self, name, cwd, command):
        """Runs a command in a new session, in a login shell, so that it finds what your own shell finds."""
        cwd = os.path.expanduser(cwd)
        if not os.path.isdir(cwd):
            raise Refused("The folder %s does not exist." % cwd)
        shell = self.env.get("SHELL") or "/bin/bash"
        line = "exec " + " ".join(shlex.quote(c) for c in command)
        args = []
        for o in OPTIONS:
            args += o.split(" ") + [";"]
        # Options are for a whole server, which may not be running yet, so they travel with the first session.
        args = ["start-server", ";"] + args + ["new-session", "-d", "-s", name, "-x", str(SIZE[0]), "-y", str(SIZE[1]), "-c", cwd.replace("#", "##"),
                                               "-e", "CLAUDE_CODE_TMUX_TRUECOLOR=1", shell, "-ilc", line]
        for patience in (.3, .6, 1, 0):
            try:
                await self.run(*args)
                return
            except Refused as e:                # the server ends with its last session, and may be doing that right now
                if not patience or not re.search(r"no server running|server exited|lost server|error connecting", str(e)):
                    raise
                await asyncio.sleep(patience)

    async def roomy(self, pane):
        """A window keeps the size of the last terminal that showed it. When that one is gone, it gets its own size back."""
        if pane["own"] and not pane["attached"] and not pane["dead"] and (pane["size"][0] < SIZE[0] or pane["size"][1] < SIZE[1]):
            where = "=" + pane["name"] + ":"
            await self.run("resize-window", "-t", where, "-x", str(SIZE[0]), "-y", str(SIZE[1]), ";", "set-option", "-w", "-u", "-t", where, "window-size")

    async def kill(self, pane):
        await self.run("kill-session", "-t", "=" + pane["name"], own=pane["own"])

    async def question(self, pane):
        return screen.parse(await self.capture(pane))

    async def until(self, check, seconds):
        end = time.monotonic() + seconds
        while True:
            got = await check()
            if got or time.monotonic() > end:
                return got
            await asyncio.sleep(.08)

    async def paste(self, pane, text, *how):
        name = "pandemonium-" + uuid.uuid4().hex            # one of its own, or two messages at once could swap places
        await self.run("load-buffer", "-b", name, "-", given=text, own=pane["own"])
        await self.run("paste-buffer", *how, "-d", "-b", name, "-t", pane["id"], own=pane["own"])

    async def send(self, pane, text, pictures=()):
        """Types a message and presses Return, only when the composer is there and empty."""
        text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text.replace("\r\n", "\n").replace("\r", "\n")).strip("\n")
        if not text.strip() and not pictures:
            raise Refused("There is nothing to send.")

        async def state():
            return screen.composer(await self.capture(pane, True))
        now = await state()
        if now == "text":
            raise Refused("There is unsent text in this session's terminal. Send or clear it there first.")
        if now is None:
            asked = await self.question(pane)
            raise Refused("It is asking you something. Answer that first." if asked else "A screen is open in its terminal. Close it there first.")
        async def arrived():
            return await state() == "text"
        for path in pictures:                   # Claude takes a pasted path of a picture for the picture itself
            await self.paste(pane, path, "-p")
            if not await self.until(arrived, 3):
                raise Pasted("The picture did not arrive in the terminal.")
            await asyncio.sleep(.4)
        if text.strip():
            await self.paste(pane, (" " if pictures else "") + text, "-p")

        async def gone():
            return await state() != "text"
        if not await self.until(arrived, 3):
            raise Pasted("The message did not arrive in the terminal.")
        await asyncio.sleep(.15)                # Claude takes a Return right after a paste for part of the paste
        await self.keys(pane, "Enter")
        if not await self.until(gone, 2):
            await self.keys(pane, "Enter")
            if not await self.until(gone, 3):
                raise Pasted("The message is in the terminal, but was not sent.")

    async def answer(self, pane, ident, index, still=None):
        """Chooses an option of the question `ident`: look, move, look again, and only then press Return.
        `still` says at the last moment whether it is the same question, when there is more to know than what the screen shows."""
        def other(q):
            return ident not in (q["id"], q["end"])

        async def ready():
            q = await self.question(pane)
            return (q,) if not q or other(q) or q["ready"] else None
        found = await self.until(ready, 3)
        if found is None:
            raise Refused("It does not take an answer now. Is there unsent text in its terminal?")
        q = found[0]
        if not q or other(q):
            raise Refused("The question has changed. Nothing was answered.")
        if not 0 <= index < len(q["options"]):
            raise Refused("There is no such answer.")
        steps = index - q["at"]
        if steps:
            await self.keys(pane, *["Down" if steps > 0 else "Up"] * abs(steps))

        async def there():
            now = await self.question(pane)
            return now and (other(now) or now["at"] == index) and now
        now = await self.until(there, 2)
        if not now or other(now) or now["at"] != index or still and not still(now):
            raise Refused("The question has changed. Nothing was answered.")
        await self.keys(pane, "Enter")

    async def press(self, pane, key):
        if key not in KEYS:
            raise Refused("That key cannot be sent.")
        await self.keys(pane, KEYS[key])
