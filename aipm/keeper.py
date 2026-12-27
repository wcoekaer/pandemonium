"""Fetches the repositories and lays out copies to read.

Only this program's own account can write any of it, and only it has the right to read from GitHub. What others get to see is not a
repository: there is no .git in it, so nothing can be committed, no old version can be looked up that held a secret, and nothing can be pushed.

    data/keeper/NAME.git          a bare mirror, for nobody else
    data/projects/NAME/COMMIT/    a copy of the files at one commit, without what screen.py hides
    data/projects/NAME/now        which of them is the newest
"""

import fcntl
import json
import logging
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

from . import config, screen

log = logging.getLogger("aipm.keeper")
RULES = 3                       # count up when screen.py hides something else: then every file is looked at again
KEEP = 2 * 3600                 # an old copy stays this long, because somebody may still be reading it
SAFE = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "protocol.allow=never", "-c", "protocol.https.allow=always", "-c", "gc.auto=0", "-c", "credential.useHttpPath=true"]


class Trouble(Exception):
    pass


def write(path, what, mode=0o644):
    new = path.with_name(path.name + ".new")
    with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode), "w") as f:
        json.dump(what, f, ensure_ascii=False)
    os.replace(new, path)


def parts(raw, most=1 << 20):
    """A long history in pieces that are small enough to be looked at closely, cut between two commits."""
    out = b""
    for x in re.split(rb"(?<=\n)(?=== [0-9a-f]{7}|[0-9a-f]{7,40}  \d{4}-)", raw):
        if out and len(out) + len(x) > most:
            yield out
            out = b""
        out += x
    yield out


class Keeper:
    def __init__(self, c, clock=time.time, more=()):
        self.c, self.clock = c, clock
        self.git_ = ["git"] + SAFE + list(more)
        self.mirrors, self.copies = config.mirrors(c), config.copies(c)

    def git(self, *args, where=None, seconds=1800, **more):
        env = {"PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin", "HOME": "/nonexistent", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C.UTF-8",
               **{k: os.environ[k] for k in ("CREDENTIALS_DIRECTORY",) if k in os.environ}}
        helper = ["-c", "credential.helper=%s" % (self.c["home"] / "bin" / "aipm-credential")]
        try:
            r = subprocess.run(self.git_ + helper + (["--git-dir", str(where)] if where else []) + list(args), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=seconds, **more)
        except subprocess.TimeoutExpired:
            raise Trouble("git %s took too long" % args[0])
        if r.returncode:
            raise Trouble("git %s: %s" % (args[0], " ".join(r.stderr.decode("utf-8", "replace").split())[-300:]))
        return r.stdout

    # ---- from GitHub ----

    def fetch(self, p):
        """Brings the mirror up to date and returns the commit that the branch is at."""
        mirror, url = self.mirrors / (p["name"] + ".git"), self.c["source"] % p["repo"]
        if not (mirror / "HEAD").exists():
            shutil.rmtree(mirror, ignore_errors=True)
            self.git("init", "-q", "--bare", str(mirror))
        branch = p["branch"]
        if not branch:
            m = re.search(rb"^ref: refs/heads/(\S+)\tHEAD$", self.git("ls-remote", "--symref", url, "HEAD", seconds=120), re.M)
            if not m:
                raise Trouble("the repository is empty")
            branch = m.group(1).decode()
        # A plain +ref: also when the branch was rewritten, the copy is what GitHub has now.
        self.git("fetch", "-q", "--no-tags", "--no-recurse-submodules", "--force", "--prune", url, "+refs/heads/%s:refs/heads/now" % branch, where=mirror)
        return self.git("rev-parse", "--verify", "refs/heads/now^{commit}", where=mirror).decode().strip(), branch

    # ---- the copy ----

    def lay_out(self, p, commit, branch):
        """Makes the copy of one commit. Files that are the same as in the copy before are shared with it."""
        mirror, home = self.mirrors / (p["name"] + ".git"), self.copies / p["name"]
        home.mkdir(mode=0o755, exist_ok=True)
        target, known = home / commit[:16], self.mirrors / (p["name"] + ".json")
        try:
            was = json.loads(known.read_text())
        except (OSError, ValueError):
            was = {}
        if was.get("commit") == commit and was.get("rules") == RULES and target.is_dir():
            return was
        old = home / str(was.get("commit"))[:16]
        same = was.get("files", {}) if was.get("rules") == RULES and old.is_dir() and old != target else {}
        building = home / (".building-" + commit[:16])
        self.drop(building)
        building.mkdir(mode=0o755)
        files, hidden, masked, odd, todo = {}, [], 0, 0, []
        for line in self.git("ls-tree", "-r", "-z", "--full-tree", commit, where=mirror).split(b"\0"):
            if not line:
                continue
            about, _, name = line.partition(b"\t")
            mode, kind, blob = about.decode().split()
            try:
                path = name.decode()
            except UnicodeDecodeError:
                odd += 1
                continue
            if kind != "blob" or mode == "120000" or path.split("/")[0].lower() == ".aipm" or any(x in ("", ".", "..", ".git") for x in path.split("/")) or re.search(r"[\x00-\x1f\x7f]", path):
                odd += kind == "blob"                   # links lead anywhere, submodules are other repositories
                continue
            if screen.hidden(path):
                hidden.append(path)
                continue
            if same.get(path, [None])[0] == blob:
                files[path] = same[path]
                if same[path][1] is None:
                    hidden.append(path)
                    continue
                masked += same[path][1]
                place = building / path
                place.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
                os.link(old / path, place)
                continue
            todo.append((path, blob, mode == "100755"))
        for path, runs, blob, raw in self.blobs(mirror, todo):
            text, count = screen.clean(path, raw)
            files[path] = [blob, None if text is None else count]
            if text is None:
                hidden.append(path)
                continue
            masked += count
            place = building / path
            place.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            with open(os.open(place, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644), "wb") as f:
                f.write(text)
            os.chmod(place, 0o555 if runs else 0o444)
        when = int(self.git("log", "-1", "--format=%ct", commit, where=mirror))
        about = {"commit": commit, "rules": RULES, "branch": branch, "when": when, "files": files, "hidden": sorted(hidden), "masked": masked, "left_out": odd}
        self.tell(p, building, about, mirror)
        for folder, _, _ in os.walk(building, topdown=False):
            os.chmod(folder, 0o555)
        self.drop(target)
        os.chmod(building, 0o755)                       # a folder can only be renamed by who may write it
        os.rename(building, target)
        os.chmod(target, 0o555)
        link = home / ".now"
        link.unlink() if link.is_symlink() else None
        link.symlink_to(target.name)
        os.replace(link, home / "now")
        write(known, about, 0o600)
        log.info("%s is at %s: %d files, %d not shown, %d secrets removed", p["name"], commit[:10], len(files), len(hidden), masked)
        return about

    def blobs(self, mirror, todo):
        """The contents of many files, from one git."""
        if not todo:
            return
        git = subprocess.Popen(self.git_ + ["--git-dir", str(mirror), "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                               env={"PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "HOME": "/nonexistent"})
        try:
            for path, blob, runs in todo:
                git.stdin.write(blob.encode() + b"\n")
                git.stdin.flush()
                head = git.stdout.readline().split()
                if len(head) != 3 or head[1] != b"blob":
                    raise Trouble("git does not have %s" % path)
                raw = git.stdout.read(int(head[2]))
                git.stdout.read(1)
                yield path, runs, blob, raw
        finally:
            git.kill()
            git.wait()
            git.stdin.close()
            git.stdout.close()

    def tell(self, p, building, about, mirror):
        """What the repository itself would say: the history, because the copy has none. Commit messages can hold secrets too."""
        folder = building / ".aipm"
        if folder.exists():
            self.drop(folder)
        folder.mkdir(mode=0o755)
        for name, args in (("history.txt", ["-n", "4000", "--date=short", "--format=%h  %ad  %an  %s"]), ("recent-changes.txt", ["-n", "400", "--since=120.days", "--date=iso", "--name-status", "--format=%n== %h  %ad  %an%n%B"])):
            raw = self.git("log", "--no-show-signature", *args, about["commit"], where=mirror)[:6 << 20]
            (folder / name).write_bytes(b"".join(screen.clean("history.txt", x.decode("utf-8", "replace").encode()[:screen.MOST])[0] or b"" for x in parts(raw)))
            os.chmod(folder / name, 0o444)
        (folder / "hidden.txt").write_text("".join(x + "\n" for x in about["hidden"]))
        os.chmod(folder / "hidden.txt", 0o444)

    def drop(self, folder):
        """Removes a copy. Its folders cannot be written, not even by us, until they are opened again."""
        if folder.is_symlink() or not folder.exists():
            return
        os.chmod(folder, 0o755)
        for where, names, _ in os.walk(folder):
            for n in names:
                if not os.path.islink(os.path.join(where, n)):
                    os.chmod(os.path.join(where, n), 0o755)
        shutil.rmtree(folder)

    def tidy(self, p, commit):
        home = self.copies / p["name"]
        for x in home.iterdir():
            if x.is_symlink() or x.name == commit[:16]:
                continue
            done = self.mirrors / (".old-%s-%s" % (p["name"], x.name))
            if x.name.startswith(".building-"):
                self.drop(x)
            elif not done.exists():
                done.touch()
                os.utime(done, (self.clock(), self.clock()))
            elif self.clock() - done.stat().st_mtime > KEEP:
                self.drop(x)
                done.unlink()

    # ---- all of them ----

    def round(self, only=()):
        """One look at everything. What cannot be fetched keeps its last copy, and says so."""
        for folder, mode in ((self.mirrors, 0o700), (self.copies, 0o750), (config.index(self.c).parent, 0o755)):
            folder.mkdir(mode=mode, exist_ok=True)
        with open(self.mirrors / ".lock", "w") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                log.info("Another round is still running")
                return False
            place = config.index(self.c)
            try:
                was = {x["name"]: x for x in json.loads(place.read_text())["projects"]}
            except (OSError, ValueError, KeyError, TypeError):
                was = {}
            good = True
            for p in self.c["projects"]:
                x = was.get(p["name"], {})
                x.update({k: p[k] for k in ("name", "about", "group")})
                if not only or p["name"] in only:
                    try:
                        commit, branch = self.fetch(p)
                        a = self.lay_out(p, commit, branch)
                        self.tidy(p, commit)
                        x.update(commit=commit, branch=branch, when=a["when"], files=len(a["files"]), hidden=len(a["hidden"]), masked=a["masked"], checked=int(self.clock()), error="")
                    except (Trouble, OSError) as e:
                        good = False
                        x["error"] = "Could not be fetched."
                        log.warning("%s: %s", p["name"], e)
                was[p["name"]] = x
                write(place, {"at": int(self.clock()), "projects": [was[q["name"]] for q in self.c["projects"] if q["name"] in was]})
            for gone in {x.name for x in self.copies.iterdir()} - {p["name"] for p in self.c["projects"]}:
                self.drop(self.copies / gone)
                shutil.rmtree(self.mirrors / (gone + ".git"), ignore_errors=True)
                (self.mirrors / (gone + ".json")).exists() and (self.mirrors / (gone + ".json")).unlink()
            return good


def newest(c, name):
    """The newest copy of a project, as a real folder: what a sandbox gets must not change under it."""
    if not config.NAME.match(name):
        return None
    home = config.copies(c) / name
    try:
        to = os.readlink(home / "now")
    except OSError:
        return None
    place = Path(home / to)
    return place if re.match(r"[0-9a-f]{16}\Z", to) and place.is_dir() else None
