"""Keeps the conversations and the files of each person. Numbers are given out here, so no name that somebody chose becomes a path."""

import json
import re
import secrets
import shutil
import time
import uuid
from html import unescape

from .people import keep

IDENT = re.compile(r"[0-9a-f]{16}\Z")
TYPES = {".pdf": "application/pdf", ".html": "text/html; charset=utf-8", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".csv": "text/csv; charset=utf-8",
         ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".json": "text/plain; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
         ".svg": "image/svg+xml", ".zip": "application/zip"}
KIND = {".pdf": "pdf", ".html": "page", ".docx": "document", ".pptx": "slides", ".xlsx": "table", ".csv": "table", ".md": "text", ".txt": "text", ".json": "text", ".zip": "archive"}
MOST = 3 << 30                              # what the results of one person may take
PNG = b"\x89PNG\r\n\x1a\n"


def ending(name):
    at = name.rfind(".")
    return name[at:].lower() if at > 0 else ""


class Full(Exception):
    pass


class Shelf:
    def __init__(self, root, clock=time.time):
        self.root, self.clock, self.open = root, clock, {}

    # ---- conversations ----

    def talk(self, person, ident):
        """A conversation of this person, or None. What is in use stays in memory, so there is one of each."""
        if not IDENT.match(str(ident)):
            return None
        key = (person, ident)
        if key not in self.open:
            try:
                self.open[key] = json.loads((self.root / person / "talks" / (ident + ".json")).read_text())
            except (OSError, ValueError):
                return None
        return self.open[key]

    def begin(self, person, title):
        now = int(self.clock())
        t = {"id": secrets.token_hex(8), "session": str(uuid.uuid4()), "title": title, "since": now, "last": now, "projects": [], "entries": [], "usd": 0}
        self.open[(person, t["id"])] = t
        self.save(person, t)
        return t

    def save(self, person, t):
        keep(self.root / person / "talks" / (t["id"] + ".json"), t)

    def talks(self, person):
        folder = self.root / person / "talks"
        found = [self.talk(person, x.stem) for x in (folder.glob("*.json") if folder.is_dir() else [])]
        return sorted((t for t in found if t), key=lambda t: -t["last"])

    # ---- files ----

    def files(self, person):
        folder, out = self.root / person / "files", []
        for x in folder.glob("*/about.json") if folder.is_dir() else []:
            try:
                out.append(json.loads(x.read_text()))
            except (OSError, ValueError):
                continue
        return sorted(out, key=lambda f: -f["at"])

    def put(self, person, talk, name, raw, thumb=None):
        """A result. When the same conversation makes a file of the same name again, it is a new version of it and keeps its address."""
        there = self.files(person)
        was = next((f for f in there if f["talk"] == talk and f["name"] == name), None)
        if sum(f["size"] for f in there if f is not was) + len(raw) > MOST:
            raise Full()
        ident = was["id"] if was else secrets.token_hex(8)
        folder = self.root / person / "files" / ident
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        new = folder / "data.new"
        new.write_bytes(raw)
        new.replace(folder / "data")
        if thumb and thumb.startswith(PNG):
            (folder / "thumb").write_bytes(thumb)
        title = " ".join(re.sub(r"[-_]+", " ", name[:-len(ending(name))]).split())
        title = title[:1].upper() + title[1:]
        if ending(name) == ".html":
            m = re.search(rb"(?is)<title(?:\s[^<>]{0,200})?>(.{1,400}?)</title", raw[:100000])
            title = " ".join(unescape(re.sub(r"<[^>]*>", "", m.group(1).decode("utf-8", "replace"))).split())[:120] or title if m else title
        about = {"id": ident, "talk": talk, "name": name, "title": title or name, "kind": KIND.get(ending(name), "picture"), "size": len(raw), "at": int(self.clock()), "version": (was["version"] + 1) if was else 1,
                 "thumb": (folder / "thumb").exists()}
        keep(folder / "about.json", about)
        return about

    def file(self, person, ident):
        """What is known about a file, and where it is; or None."""
        if not IDENT.match(str(ident)):
            return None
        folder = self.root / person / "files" / ident
        try:
            return json.loads((folder / "about.json").read_text()), folder
        except (OSError, ValueError):
            return None

    # ---- the end ----

    def drop(self, person, ident):
        """A conversation and everything it made."""
        for f in self.files(person):
            if f["talk"] == ident:
                shutil.rmtree(self.root / person / "files" / f["id"], ignore_errors=True)
        self.open.pop((person, ident), None)
        try:
            (self.root / person / "talks" / (ident + ".json")).unlink()
        except OSError:
            pass

    def forget(self, person):
        """Everything of a person."""
        for key in [k for k in self.open if k[0] == person]:
            self.open.pop(key)
        shutil.rmtree(self.root / person, ignore_errors=True)

    # ---- what it costs ----

    def day(self):
        return time.strftime("%Y-%m-%d", time.gmtime(self.clock()))

    def spent(self, person, usd=0, day=None):
        """What this person has used today, or on another day, in dollars; adds to it first."""
        place, day = self.root / person / "spent.json", day or self.day()
        try:
            d = json.loads(place.read_text())
        except (OSError, ValueError):
            d = {}
        if usd:
            d[day] = max(0, round(d.get(day, 0) + usd, 4))
            keep(place, dict(sorted(d.items())[-400:]))
        return d.get(day, 0)

    def spent_since(self, person, days=30):
        try:
            d = json.loads((self.root / person / "spent.json").read_text())
        except (OSError, ValueError):
            return 0
        first = time.strftime("%Y-%m-%d", time.gmtime(self.clock() - days * 86400))
        return round(sum(v for k, v in d.items() if k > first), 2)
