"""What the parts that build on the hub have in common: a file, a step that is repeated, and nothing to say."""

import asyncio
import json
import logging
import os
import unicodedata

log = logging.getLogger("pandemonium")


def quoted(text, most=80):
    """A name or a line that somebody else chose, for a text that an agent reads: in quotes that it cannot end, and on one line."""
    text = " ".join("".join(" " if unicodedata.category(c)[0] in "CZ" else c for c in str(text or "") if c not in "\"“”„‟«»").split())
    return "“%s”" % (text if len(text) <= most else text[:most - 1].rstrip() + "…")


def between(now, a, b):
    """Whether a time such as "23:10" lies between two others, also across midnight."""
    return a <= now < b if a < b else now >= a or now < b


def load(path, empty):
    try:
        d = json.loads(path.read_text())
        return d if isinstance(d, type(empty)) else empty
    except (OSError, ValueError):
        return empty


def keep(path, what):
    """Writes a file that only you can read, whole or not at all."""
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    new = path.with_suffix(".new")
    with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump(what, f)
    os.replace(new, path)


async def entries(link, sid):
    """The end of a conversation, once, without following it."""
    def nobody(*_, **__):
        pass
    try:
        return (await link.watch(sid, nobody))["entries"]
    finally:
        await link.leave(sid, nobody)


async def said(link, sid, new=False):
    """What a session said last; with `new` only when it said it after the last message it got."""
    for e in reversed(await entries(link, sid)):
        if e.get("kind") == "say" and str(e.get("text") or "").strip():
            return e["text"].strip()
        if new and e.get("kind") in ("you", "from"):
            break
    return ""


class Part:
    EVERY = 1.0

    def state(self):
        return {}

    def say(self):
        return []

    async def called(self, link, d):
        return None

    def stopped(self, link, sid):
        """A session was closed through the console, by you or by a part."""

    async def step(self):
        pass

    async def run(self):
        while True:
            try:
                await self.step()
            except Exception:                               # whatever happens here, the rest goes on
                log.exception("Something went wrong in %s", type(self).__name__.lower())
            await asyncio.sleep(self.EVERY)
