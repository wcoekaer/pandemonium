"""What the parts that build on the hub have in common: a file, a step that is repeated, and nothing to say."""

import asyncio
import json
import logging
import os

log = logging.getLogger("pandemonium")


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


class Part:
    EVERY = 1.0

    def state(self):
        return {}

    def say(self):
        return []

    async def called(self, link, d):
        return None

    async def step(self):
        pass

    async def run(self):
        while True:
            try:
                await self.step()
            except Exception:                               # whatever happens here, the rest goes on
                log.exception("Something went wrong in %s", type(self).__name__.lower())
            await asyncio.sleep(self.EVERY)
