"""AI-PM from home: who may ask questions about your projects on the machine that was set up for that, and which projects exist for them.

That machine knows nothing of this console and cannot reach it. The console runs one command there, over ssh, and keeps no copy: a token
is in the answer once, goes to the page that asked, and is written down nowhere.

This is the part that belongs to the console. How it is taken in, and what the rights below mean, is in pandemonium/modules.py.
"""

import asyncio
import json
import os
import re
import shlex

from pandemonium.hub import SSH, Trouble

COMMAND = "sudo -n /opt/aipm/bin/aipm people "
NUMBER = re.compile(r"^[0-9a-f]{12}$")
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
HOST = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.@:-]*$")


def setting(value):
    a = value if isinstance(value, dict) else {"ssh": value}
    if not isinstance(a.get("ssh"), str) or not HOST.match(a["ssh"]) or not isinstance(a.get("options") or [], list):
        raise ValueError("aipm needs what you would type after ssh to reach that machine, such as admin@pm.example.com.")
    return {"ssh": a["ssh"], "options": [os.path.expanduser(str(o)) for o in a.get("options") or []]}


def module(c):
    return AiPm(c["ssh"], c["options"])


class AiPm:
    title = "AI-PM"
    # From outside you can look, and take a token back. Giving one, or more projects to somebody, is for home.
    asks = {
        "pm_list": {"reads": True, "outside": True},
        "pm_add": {"says": "gave a token for AI-PM to"},
        "pm_change": {"says": "changed what AI-PM shows to"},
        "pm_renew": {"says": "renewed a token for AI-PM"},
        "pm_remove": {"says": "took back a token for AI-PM", "outside": True, "takes": True},
    }

    def __init__(self, host, options=(), patience=40):
        self.host, self.options, self.patience = host, list(options), patience

    def command(self, words):
        # What follows the host is read by a shell there, so every word is quoted.
        return SSH + self.options + ["--", self.host, COMMAND + " ".join(shlex.quote(w) for w in words)]

    async def ask(self, *words):
        try:
            p = await asyncio.create_subprocess_exec(*self.command(words), stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, limit=8 << 20)
        except OSError:
            raise Trouble("ssh could not be started.")
        try:
            out, wrong = await asyncio.wait_for(p.communicate(), self.patience)
        except asyncio.TimeoutError:
            raise Trouble("The AI-PM machine does not answer.")
        finally:
            if p.returncode is None:
                p.kill()
                await p.wait()
        try:
            got = json.loads(out)
        except ValueError:
            got = None
        if isinstance(got, dict) and got.get("error"):
            raise Trouble(str(got["error"])[:300])
        if p.returncode or not isinstance(got, dict):
            said = [x for x in wrong.decode("utf-8", "replace").splitlines() if x.strip()]
            raise Trouble("The AI-PM machine could not do that%s" % (": " + said[-1].strip()[:200] if said else "."))
        return got

    @staticmethod
    def wish(d):
        """What a page asks for, as words of the command. The machine checks it all once more."""
        out = []
        if d.get("name") is not None:
            name = " ".join(str(d["name"]).split())[:60]
            if not name:
                raise Trouble("Say who it is for.")
            out.append("--name=" + name)
        if d.get("projects") is not None:
            all_ = d["projects"]
            if not isinstance(all_, list) or not all_ or len(all_) > 500 or not all(isinstance(p, str) and NAME.match(p) for p in all_):
                raise Trouble("Choose at least one project.")
            out.append("--projects=" + ",".join(all_))
        if d.get("day_usd") is not None:
            most = d["day_usd"]
            if isinstance(most, bool) or not isinstance(most, (int, float)) or not 0 <= most <= 1000:
                raise Trouble("The limit for a day needs a number of dollars.")
            out.append("--day-usd=%s" % most)
        return out

    @staticmethod
    def note(d):
        """Which projects somebody gets. Everything else about it is on the other machine."""
        return ", ".join(str(p)[:80] for p in (d.get("projects") if isinstance(d.get("projects"), list) else [])[:60])

    async def do(self, what, d):
        what = what[3:] if what.startswith("pm_") else what
        if what == "list":
            return await self.ask("list")
        if what == "add":
            if d.get("name") is None or d.get("projects") is None:
                raise Trouble("Say who it is for, and choose at least one project.")
            return await self.ask("add", *self.wish(d))
        if not isinstance(d.get("person"), str) or not NUMBER.match(d["person"]):
            raise Trouble("There is no such person.")
        if what == "change":
            return await self.ask("edit", d["person"], *self.wish(d))
        if what in ("renew", "remove"):
            return await self.ask(what, d["person"])
        raise Trouble("I do not know that request.")
