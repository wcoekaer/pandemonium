"""Notes with a time, one file a day, the oldest ones deleted."""

import json
import logging
import os
import time
from datetime import date, timedelta

from .agent.text import sound

log = logging.getLogger("pandemonium")


class Diary:
    def __init__(self, folder, days, clock=time.time):
        self.folder, self.days, self.clock, self.today = folder, days, clock, ""

    def path(self, at):
        return self.folder / (time.strftime("%Y-%m-%d", time.localtime(at)) + ".jsonl")

    def put(self, **note):
        """Writes one line. That never keeps from happening what it tells about: when the disk is full, the line is missing."""
        try:
            return self.write(**note)
        except OSError:
            log.exception("A line of the log cannot be written")
            return note

    def write(self, **note):
        now = self.clock()
        path = self.path(now)
        if path.name != self.today:
            self.folder.mkdir(parents=True, exist_ok=True, mode=0o700)
            self.today = path.name
            first = (date.fromtimestamp(now) - timedelta(days=self.days)).isoformat()
            for old in self.folder.glob("????-??-??.jsonl"):
                if old.stem < first:
                    old.unlink()
        note = dict({"at": round(now, 2)}, **{k: v for k, v in note.items() if v not in (None, "")})
        with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "a", encoding="utf-8") as f:
            f.write(sound(json.dumps(note, ensure_ascii=False, separators=(",", ":"))) + "\n")
        return note

    def read(self, since=0, until=float("inf"), most=2000):
        """The notes of a time span, the newest `most` of them, the oldest first."""
        out = []
        for path in sorted(self.folder.glob("????-??-??.jsonl"), reverse=True):
            if out and len(out) >= most or path.stem < time.strftime("%Y-%m-%d", time.localtime(since)):
                break
            rows = []
            with open(path, encoding="utf-8") as f:
                for line in f:
                    try:
                        d = json.loads(line)
                    except ValueError:
                        continue                        # cut off by a crash
                    if since <= d.get("at", 0) <= until:
                        rows.append(d)
            out = rows + out
        return out[-most:]
