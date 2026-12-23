"""Copies of the code for agents to work in: git worktrees on branches of their own, their proof, and the way back.

Only branches that begin with pandemonium/ are ever made, merged or deleted here. Nothing is pushed.
"""

import asyncio
import base64
import os
import re
import shutil
import signal
import time

from . import text as T
from .mux import Refused

NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}\Z")
OURS = re.compile(r"^pandemonium/[a-z0-9][a-z0-9/-]{0,120}\Z")
PATCH = 400000                      # characters of a patch that are passed on
SPARE = 1 << 30                     # bytes that must stay free on the disk
PICTURES = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpg", b"GIF8": "gif", b"RIFF": "webp"}


def picture(data):
    """The kind of a picture, from its first bytes, or None."""
    kind = next((k for start, k in PICTURES.items() if data.startswith(start)), None)
    return None if kind == "webp" and data[8:12] != b"WEBP" else kind

KEPT = 60000              # bytes of what a command says

class Code:
    def __init__(self, env):
        self.env = dict(env, GIT_TERMINAL_PROMPT="0", GIT_EDITOR="true", LC_ALL="C.UTF-8" if os.uname().sysname != "Darwin" else "en_US.UTF-8")
        self.locks = {}                                         # repository -> one change at a time

    async def git(self, cwd, *args, ok=(0,)):
        """Runs git. Returns its output, or (code, output) when more than success is fine."""
        try:
            p = await asyncio.create_subprocess_exec("git", "-C", cwd, *args, env=self.env, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        except OSError:
            raise Refused("git is not installed on this machine.")
        try:
            out, err = await asyncio.wait_for(p.communicate(), 120)
        except asyncio.TimeoutError:
            p.kill()
            raise Refused("git took too long.")
        text = out.decode("utf-8", "replace")
        if p.returncode not in ok:
            raise Refused(T.line((err.decode("utf-8", "replace") or text).replace("fatal: ", "").replace("error: ", ""), 400) or "git failed.")
        return text if ok == (0,) else (p.returncode, text + err.decode("utf-8", "replace"))

    def lock(self, root):
        return self.locks.setdefault(root, asyncio.Lock())

    async def root(self, cwd):
        """The repository's main folder, also when asked from one of its worktrees."""
        cwd = os.path.expanduser(str(cwd or ""))
        if not os.path.isdir(cwd):
            raise Refused("The folder %s does not exist." % T.short(cwd))
        try:
            common = (await self.git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir")).strip()
        except Refused:
            raise Refused("%s is not a git repository. Agents need one to work in copies." % T.short(cwd))
        return os.path.dirname(common) if os.path.basename(common) == ".git" else common

    async def look(self, cwd):
        """What a place is like before agents start to work on it."""
        root = await self.root(cwd)
        code, head = await self.git(root, "rev-parse", "--verify", "HEAD", ok=(0, 128))
        if code:
            raise Refused("%s has no commit yet. Make a first one, then agents can work in copies." % T.short(root))
        changed = [x for x in (await self.git(root, "status", "--porcelain")).splitlines() if x]
        size, free = await self.size(root), shutil.disk_usage(root).free
        return {"root": T.short(root), "branch": (await self.git(root, "rev-parse", "--abbrev-ref", "HEAD")).strip(), "head": head.strip(),
                "changed": len(changed), "size": size, "free": free, "room": free >= SPARE + 3 * size}

    async def size(self, root, commit="HEAD"):
        """How much room a copy takes, in bytes."""
        return sum(int(x.split()[3]) for x in (await self.git(root, "ls-tree", "-r", "-l", commit)).splitlines() if len(x.split()) > 3 and x.split()[3].isdigit())

    async def copy(self, cwd, name, branch, base="HEAD"):
        """Makes a copy with a new branch that begins at `base`; the same call again returns the one that is there."""
        if not NAME.match(name) or not OURS.match(branch) or base.startswith("-"):
            raise Refused("That is not a name for a copy.")
        root = await self.root(cwd)
        path = os.path.join(root, ".claude", "worktrees", name)
        async with self.lock(root):
            if not os.path.isdir(path):
                need, free = await self.size(root), shutil.disk_usage(root).free
                if free < SPARE + 3 * need:
                    raise Refused("There is not enough room for a copy: %.1f GB free, and %.1f GB have to stay free." % (free / 1e9, (SPARE + 3 * need) / 1e9))
                await self.hide(root)
                await self.git(root, "worktree", "prune")
                code, _ = await self.git(root, "show-ref", "--verify", "--quiet", "refs/heads/" + branch, ok=(0, 1))
                await self.git(root, "worktree", "add", *([path, branch] if code == 0 else ["-b", branch, path, base]))
            elif (await self.git(path, "rev-parse", "--abbrev-ref", "HEAD")).strip() != branch:
                raise Refused("There is another copy with this name.")
            return {"path": path, "folder": T.short(path), "head": (await self.git(path, "rev-parse", "HEAD")).strip()}

    async def hide(self, root):
        """Keeps the copies out of `git status` of the repository, without changing a file that belongs to it."""
        path = (await self.git(root, "rev-parse", "--path-format=absolute", "--git-path", "info/exclude")).strip()
        try:
            with open(path) as f:
                have = f.read()
        except OSError:
            have = ""
        if "/.claude/worktrees/" not in have.split("\n"):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "a") as f:
                f.write(("" if not have or have.endswith("\n") else "\n") + "/.claude/worktrees/\n")

    async def ours(self, path):
        """Refuses to touch anything that is not one of our copies."""
        path = os.path.realpath(os.path.expanduser(str(path or "")))
        if os.path.basename(os.path.dirname(path)) != "worktrees" or not os.path.isdir(path) or not OURS.match((await self.git(path, "rev-parse", "--abbrev-ref", "HEAD")).strip()):
            raise Refused("That is not a copy made by Pandemonium.")
        return path

    async def commit(self, path, message):
        """Commits whatever an agent left behind. The repository's own hooks run as always."""
        path = await self.ours(path)
        if (await self.git(path, "status", "--porcelain")).strip():
            left = [f for f in (await self.git(path, "diff", "--name-only", "--diff-filter=U")).split("\n") if f and await self.marked(os.path.join(path, f))]
            if left:
                raise Refused("There are still conflict markers in %s." % ", ".join(left[:8]))
            await self.git(path, "add", "-A")
            await self.git(path, "commit", "-q", "-m", message)
        return {"head": (await self.git(path, "rev-parse", "HEAD")).strip()}

    @staticmethod
    async def marked(path):
        try:
            with open(path, "rb") as f:
                return bool(re.search(rb"^(<{7}|>{7}) ", f.read(), re.M))
        except OSError:
            return False

    async def changes(self, path, base):
        """What a copy changed since `base`."""
        path = await self.ours(path)
        files, span = [], base + "...HEAD"
        for row in (await self.git(path, "diff", "--numstat", "--no-renames", span, "--")).splitlines():
            add, gone, name = row.split("\t", 2)
            files.append({"file": name, "add": int(add) if add.isdigit() else 0, "del": int(gone) if gone.isdigit() else 0, "binary": add == "-"})
        patch = await self.git(path, "diff", "--no-color", "--no-ext-diff", "--no-renames", span, "--")
        return {"files": files[:400], "count": len(files), "patch": patch[:PATCH], "cut": len(patch) > PATCH,
                "commits": (await self.git(path, "log", "--format=%h %s", "-n", "30", base + "..HEAD")).splitlines()}

    async def check(self, path, command, seconds=1200):
        """Runs the command that proves the work, in the copy, and says how it ended."""
        return await self.through(await self.ours(path), command, seconds)

    async def probe(self, cwd, command, seconds=300):
        """Runs a command of yours in a folder of yours, to see whether there is something to do."""
        cwd = os.path.expanduser(str(cwd))
        if not os.path.isdir(cwd):
            raise Refused("There is no folder %s." % cwd)
        return await self.through(cwd, str(command), seconds, KEPT)

    async def through(self, path, command, seconds, most=12000):
        began = time.monotonic()
        p = await asyncio.create_subprocess_exec(self.env.get("SHELL") or "/bin/sh", "-lc", command, cwd=path, env=dict(self.env, CI="1"), start_new_session=True,
                                                 stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        kept, late, size = bytearray(), False, 0

        async def drain():
            nonlocal size
            while True:
                b = await p.stdout.read(65536)
                if not b:
                    return
                size += len(b)
                kept.extend(b)
                del kept[:-KEPT]
        try:
            await asyncio.wait_for(drain(), seconds)
            await asyncio.wait_for(p.wait(), 10)
        except asyncio.TimeoutError:
            late = True
        finally:
            try:
                os.killpg(p.pid, signal.SIGKILL)                # also what it left running
            except (ProcessLookupError, PermissionError):
                pass
            await p.wait()
        out = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]|\r(?!\n)", "", kept.decode("utf-8", "replace"))
        return {"ok": not late and p.returncode == 0, "code": p.returncode, "late": late, "seconds": round(time.monotonic() - began, 1), "cut": size > KEPT, "output": out[-most:].strip()}

    async def merge(self, path, branch, message):
        """Merges a finished branch into a copy. A conflict changes nothing; it is only reported."""
        return await self.join(await self.ours(path), branch, message)

    async def join(self, path, branch, message):
        if not OURS.match(branch):
            raise Refused("That is not a branch made by Pandemonium.")
        async with self.lock(await self.root(path)):
            code, said = await self.git(path, "merge", "--no-ff", "-m", message, branch, ok=(0, 1, 2, 128))
            if code:
                files = (await self.git(path, "diff", "--name-only", "--diff-filter=U")).split("\n")
                await self.git(path, "merge", "--abort", ok=(0, 128))
                files = [f for f in files if f]
                if not files:
                    raise Refused(T.line(said, 400) or "The merge failed.")
                return {"conflict": files}
            return {"head": (await self.git(path, "rev-parse", "HEAD")).strip()}

    async def update(self, path, branch):
        """Brings a copy up to date with the mission's branch. Conflicts stay in the files, for the agent to resolve."""
        path = await self.ours(path)
        if not OURS.match(branch):
            raise Refused("That is not a branch made by Pandemonium.")
        async with self.lock(await self.root(path)):
            code, said = await self.git(path, "merge", "--no-ff", "--no-edit", branch, ok=(0, 1))
            return {"conflict": [f for f in (await self.git(path, "diff", "--name-only", "--diff-filter=U")).split("\n") if f]} if code else {}

    async def deliver(self, cwd, branch, into, message):
        """The last step: into your own branch, in your own folder. Only when nothing of yours can get in the way."""
        root = await self.root(cwd)
        here = (await self.git(root, "rev-parse", "--abbrev-ref", "HEAD")).strip()
        if here != into:
            raise Refused("%s is on the branch %s now, not on %s. Switch it back first." % (T.short(root), here, into))
        if [x for x in (await self.git(root, "status", "--porcelain")).splitlines() if x and not x.startswith("??")]:
            raise Refused("%s has changes that are not committed. Commit or stash them first." % T.short(root))
        return await self.join(root, branch, message)

    async def drop(self, cwd, name, branch, sure=False):
        """Removes a copy and its branch. Without `sure`, only when its work is already part of something else."""
        root = await self.root(cwd)
        path = os.path.join(root, ".claude", "worktrees", name)
        if not NAME.match(name) or not OURS.match(branch):
            raise Refused("That is not a copy made by Pandemonium.")
        async with self.lock(root):
            if os.path.isdir(path):
                await self.ours(path)
                await self.git(root, "worktree", "remove", *(["--force"] if sure else []), path)
            code, _ = await self.git(root, "show-ref", "--verify", "--quiet", "refs/heads/" + branch, ok=(0, 1))
            if code == 0:
                await self.git(root, "branch", "-D" if sure else "-d", branch)

    async def then(self, cwd, at):
        """The last commit of the current branch before a moment."""
        return (await self.git(await self.root(cwd), "rev-list", "-1", "--before=%d" % at, "HEAD")).strip()

    async def shown(self, path, names):
        """Pictures an agent made as proof, from inside its copy."""
        path, out = await self.ours(path), []
        for name in names[:6]:
            p = os.path.realpath(os.path.join(path, str(name)))
            if not p.startswith(path + os.sep) or not os.path.isfile(p) or os.path.getsize(p) > 4 << 20:
                continue
            with open(p, "rb") as f:
                data = f.read()
            kind = picture(data)
            if kind:
                out.append({"name": os.path.basename(p), "kind": kind, "data": base64.b64encode(data).decode()})
        return out
