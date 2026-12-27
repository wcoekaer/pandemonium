"""Who may come in, with which token, and which projects exist for them.

Two files with one writer each. people.json is changed only by the command line (which the console at home calls), sessions.json only by
the web service. So a person who is removed is gone at the next request, and neither can lose what the other wrote.
"""

import errno
import fcntl
import hashlib
import json
import os
import re
import secrets
import time

from .config import NAME

MOST = 20                                   # sign-ins of one person at the same time
FIELDS = {"id", "name", "projects", "token", "since", "turned"}


class No(Exception):
    pass


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def keep(path, what):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    new, raw = path.with_name(path.name + ".new"), json.dumps(what, ensure_ascii=False, indent=1).encode("utf-8", "replace")
    try:
        with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
        os.replace(new, path)
    except OSError as e:
        if e.errno not in (errno.ENOSPC, errno.EDQUOT) or not path.exists() or len(raw) > os.stat(path).st_blocks * 512:
            raise
        # The disk is full. Whoever is removed has to be out all the same, so it is written over what was there: that needs no new room.
        with open(path, "r+b") as f:
            f.write(raw.ljust(os.stat(path).st_size))
            f.flush()
            os.fsync(f.fileno())


class People:
    def __init__(self, path, clock=time.time):
        self.path, self.clock, self.version, self.all = path, clock, None, {}

    def read(self):
        """The newest list. When the file cannot be read, nobody is on it."""
        try:
            s = os.stat(self.path)
            version = (s.st_mtime_ns, s.st_ino, s.st_size)
            if version != self.version:
                d = json.loads(self.path.read_text())
                self.all = {x["id"]: x for x in d if isinstance(x, dict) and FIELDS <= set(x)}
                self.version = version
        except FileNotFoundError:
            self.all, self.version = {}, None
        except (OSError, ValueError, TypeError):
            self.all, self.version = {}, None
        return self.all

    def change(self, work):
        """Reads, changes and writes while nobody else does."""
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with open(os.open(self.path.with_name(self.path.name + ".lock"), os.O_WRONLY | os.O_CREAT, 0o600), "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.version = None
            if self.path.exists():
                try:
                    json.loads(self.path.read_text())
                except ValueError:
                    raise No("The list of people is damaged. Repair or remove %s." % self.path)
            got = work(self.read())
            keep(self.path, list(self.all.values()))
            self.version = None
            return got

    @staticmethod
    def checked(name, projects, day_usd):
        name = " ".join("".join(c for c in str(name or "") if c.isprintable()).split())[:60]
        if not name:
            raise No("Say who it is for.")
        if not isinstance(projects, list) or not projects or not all(isinstance(p, str) and NAME.match(p) for p in projects):
            raise No("Choose at least one project.")
        if day_usd == 0:                    # back to what counts for everyone
            day_usd = None
        if day_usd is not None and (isinstance(day_usd, bool) or not isinstance(day_usd, (int, float)) or not 0 < day_usd <= 1000):
            raise No("The limit for a day needs a number of dollars.")
        return name, sorted(set(projects)), day_usd

    def add(self, name, projects, day_usd=None):
        name, projects, day_usd = self.checked(name, projects, day_usd)
        token, now = "pm_" + secrets.token_urlsafe(32), int(self.clock())
        x = {"id": secrets.token_hex(6), "name": name, "projects": projects, "day_usd": day_usd, "token": digest(token), "since": now, "turned": now}

        def work(people):
            people[x["id"]] = x
        self.change(work)
        return x, token

    def edit(self, ident, name=None, projects=None, day_usd=None):
        def work(people):
            x = people.get(ident)
            if not x:
                raise No("Nobody has that number.")
            x["name"], x["projects"], x["day_usd"] = self.checked(x["name"] if name is None else name, x["projects"] if projects is None else projects, x.get("day_usd") if day_usd is None else day_usd)
            return x
        return self.change(work)

    def renew(self, ident):
        """A new token. The old one, and everyone who signed in with it, is out."""
        token = "pm_" + secrets.token_urlsafe(32)

        def work(people):
            if ident not in people:
                raise No("Nobody has that number.")
            people[ident].update(token=digest(token), turned=self.clock())
            return people[ident]
        return self.change(work), token

    def remove(self, ident):
        def work(people):
            if not people.pop(ident, None):
                raise No("Nobody has that number.")
        self.change(work)
        try:
            (self.path.parent / "gone").mkdir(exist_ok=True, mode=0o700)
            (self.path.parent / "gone" / ident).touch(0o600)
        except OSError:
            pass                            # they are out; only their old conversations stay

    def gone(self, done=None):
        """Who was removed and still has something here. With `done`, that one is finished."""
        folder = self.path.parent / "gone"
        if done:
            (folder / done).unlink()
        return [x.name for x in folder.iterdir() if re.match(r"[0-9a-f]{12}\Z", x.name)] if folder.is_dir() else []

    def whose(self, token):
        d = digest(token)
        return next((x for x in self.read().values() if secrets.compare_digest(x["token"], d)), None)


class Sessions:
    def __init__(self, path, people, days=30, clock=time.time):
        self.path, self.people, self.life, self.clock, self.saved = path, people, days * 86400, clock, 0
        try:
            d = json.loads(path.read_text())
            self.all = {k: x for k, x in d.items() if isinstance(x, dict) and {"person", "since", "seen"} <= set(x)}
        except (OSError, ValueError, AttributeError):
            self.all = {}
        self.wrong = {}                     # address -> [count, when the next try is allowed]

    def enter(self, token, address):
        """A new session for whoever has a token, or None. A token cannot be guessed; the waiting only keeps the log and the machine quiet."""
        now = self.clock()
        count, until = self.wrong.get(address, (0, 0))
        if until > now:
            raise No("Too many tries. Wait a minute.")
        x = self.people.whose(token) if isinstance(token, str) and token.isascii() and 20 < len(token) < 100 else None
        if not x:
            self.wrong[address] = (count + 1, now + min(2 ** (count - 4), 60) if count >= 5 else 0)
            while len(self.wrong) > 2000:
                self.wrong.pop(next(iter(self.wrong)))
            return None
        self.wrong.pop(address, None)
        session = secrets.token_urlsafe(32)
        self.all = {k: s for k, s in self.all.items() if self.good(s)}
        for k in sorted((k for k, s in self.all.items() if s["person"] == x["id"]), key=lambda k: self.all[k]["seen"])[:-MOST + 1]:
            self.all.pop(k)
        self.all[digest(session)] = {"person": x["id"], "since": now, "seen": int(now), "address": address}
        self.save()
        return session

    def good(self, s):
        x = self.people.read().get(s["person"])
        return x if x and s["since"] >= x["turned"] and s["since"] + self.life > self.clock() else None

    def who(self, session):
        s = self.all.get(digest(session)) if session and session.isascii() else None
        x = self.good(s) if s else None
        if x:
            s["seen"] = int(self.clock())
            if self.clock() - self.saved > 600:
                self.save()
        return x

    def leave(self, session):
        if session.isascii() and self.all.pop(digest(session), None):
            self.save()

    def seen(self, person):
        return max((s["seen"] for s in self.all.values() if s["person"] == person), default=None)

    def save(self):
        self.saved = self.clock()
        keep(self.path, self.all)
