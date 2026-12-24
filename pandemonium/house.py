"""A voice in the house: a home assistant reads aloud what needs you, and brings back a yes or a no.

It holds a key that opens one address and nothing else, and only at home. Whoever speaks in the room could be anybody, and what is said
can be misheard, so a spoken answer can do less than a click:
- "yes" counts only for a command that the first officer would be allowed to answer, that can be understood by ear, that was read aloud in
  full, and only this once;
- "no" counts for every question about a permission, because it changes nothing;
- everything else needs the screen: edits, trust, sign-ins, choices, plans;
- the question must have been read to this same key less than three minutes ago, and must still be the one on the screen. Each works once.
"""

import os
import re
import secrets
import time

from .aloud import name, safe, wakes
from .harmless import heard
from .hub import Trouble
from .officer import limits
from .parts import Part
from .standing import open_, yes

GOOD, MOST, HOURLY = 180, 60, 40    # seconds a question can be answered; questions kept for a key; spoken yeses in an hour
SETTLE = 8                          # seconds until it is known what a new question is about
ALOUD = 160                         # letters of a command that can still be followed by ear
PLAIN_NO = re.compile(r"No(, and tell Claude what to do differently\b.*|, and stop)?\Z")      # Codex offers no other "No" for a command
OWN_WORDS = re.compile(r"(?i)(type something|chat about)")      # only in questions that an agent made up itself


def clean(text, most):
    text = " ".join(str(text or "").split())
    return text if len(text) <= most else text[:most - 1].rstrip() + "…"


def waits(s):
    """The question of a session that can be answered from here now, or None."""
    q = s.get("ask") or {}
    return q if s.get("state") == "asks" and q.get("id") and q.get("ready") and s.get("write") and q.get("options") else None


def may_yes(s):
    """(True, "") when a spoken yes may answer the question of this session, or (False, why not)."""
    q = open_(s)                                        # a command, known letter by letter, that can be answered now
    if not s.get("write"):
        return False, "it runs in a plain terminal"
    if (s.get("ask") or {}).get("what") == "question":
        return False, "it wants more than a yes or a no"
    if (s.get("ask") or {}).get("odd"):
        return False, "git would take a folder there for a repository of its own"
    if not q:
        return False, "it changes a file" if re.match(r"Do you want to (make this edit|create|overwrite)", str((s.get("ask") or {}).get("question"))) else "it is not a command that I know in full"
    ok, why = limits(s)
    if not ok:
        return False, re.sub(r"^It is yours, because |\.$", "", why)
    if yes(q) is None:
        return False, "there is no plain yes"
    if q.get("into") and s.get("cwd") and os.path.normpath(q["into"]) != os.path.normpath(s["cwd"]):
        return False, "it runs in another folder"
    ok, why = heard(q["command"], s.get("cwd") or "")
    if not ok:
        return False, why
    if wakes(q["command"]):
        return False, "I do not read that aloud"
    if len(q["command"]) > ALOUD or not q["command"].isprintable():
        return False, "it is too long to read aloud"
    return True, ""


def plain_no(s):
    """The number of the answer "No" to a question about a permission, or None."""
    q = waits(s)
    if not q or q.get("what") in ("question", "tool") or any(o.get("checked") is not None or OWN_WORDS.match(str(o.get("label") or "")) for o in q["options"]):
        return None
    if s.get("tool") != "codex" and q.get("what") != "command" and not re.match(r"Do you want to ", q.get("question") or ""):
        return None
    if not any(str(o.get("label") or "").startswith("Yes") for o in q["options"]):
        return None
    return min((i for i, o in enumerate(q["options"]) if PLAIN_NO.match(str(o.get("label") or ""))), key=lambda i: q["options"][i]["label"] != "No", default=None)


def mark(s):
    """What must be the same when the answer comes: the question, letter by letter, and the program that asks."""
    q = s["ask"]
    return (q.get("id"), q.get("what"), q.get("command"), q.get("into"), q.get("title"), q.get("question"), tuple(str(o.get("label")) for o in q.get("options") or []), s.get("cwd"), s.get("pid"))


def sentence(s, place):
    q, who = s.get("ask") or {}, "%s, on %s," % (name(s.get("title")), clean(place, 40))
    if wakes(" ".join(str(q.get(k) or "") for k in ("command", "title", "body", "question"))):
        return "%s asks something that I do not read aloud." % who
    if q.get("what") == "command":
        return safe("%s wants to run: %s" % (who, clean(q.get("command"), ALOUD + 1)))
    said = ". ".join(clean(x, 160).rstrip(".") for x in (q.get("title"), q.get("body"), q.get("question")) if x)
    return safe("%s asks: %s" % (who, said or "something"))


class House(Part):
    def __init__(self, hub, console, clock=time.time, settle=SETTLE):
        """`console` holds the door to the outside, when there is one."""
        self.hub, self.console, self.clock, self.settle = hub, console, clock, settle
        self.since = {}                                 # (machine, session, question) -> when it was first seen here
        self.given, self.times = {}, []                 # id -> which question it was, and which key heard it

    def door(self):
        o = self.console.outside
        return {"known": bool(o), "shut": bool(o) and o.closed}

    def state(self):
        return {"door": self.door()} if self.console.outside else {}

    def asks(self):
        """The sessions that ask something, without those of which it is not known yet what it is."""
        now, out, since = self.clock(), [], {}
        for x in self.hub.links.values():
            for s in x.state.get("sessions") or [] if x.up else []:
                if s["state"] == "asks" and s.get("ask"):
                    k = (x.id, s["id"], s["ask"].get("id"))
                    since[k] = self.since.get(k, now)
                    if s["ask"].get("what") or not s["ask"].get("id") or now - since[k] >= self.settle:
                        out.append(dict(s, machine=x.id, place=x.name))
        self.since = since
        return out

    async def step(self):
        for them in (self.console.gate, self.console.outside):
            try:
                if them:
                    them.again()
            except OSError:             # still no room. Whoever changed it has heard so already
                pass
        self.asks()

    def get(self, key):
        """What needs you, and the question that has waited longest, for the key with the id `key`."""
        now, brief, asks = self.clock(), self.hub.brief(each=False), self.asks()
        self.given = {k: g for k, g in self.given.items() if now - g["at"] <= GOOD}
        out = {"text": brief["text"], "waiting": brief["asks"], "question": None, "door": self.door()}
        if asks:
            s = min(asks, key=lambda s: s.get("since") or 0)
            ok, why = may_yes(s)
            mine = sorted((k for k, g in self.given.items() if g["key"] == key), key=lambda k: self.given[k]["at"])
            for old in mine[:max(0, len(mine) + 1 - MOST)]:
                del self.given[old]
            ident = secrets.token_urlsafe(16)
            self.given[ident] = {"key": key, "at": now, "machine": s["machine"], "session": s["id"], "mark": mark(s)}
            out["question"] = {"id": ident, "text": sentence(s, s["place"]), "yes": ok, "why": "" if ok else safe("A yes to that needs the screen, because %s." % why)}
        return out

    async def do(self, d, device):
        """One request of the key `device`. Refusals are sentences to read aloud as well."""
        try:
            got = await self.carry_out(d, device)
        except Trouble as e:
            raise Trouble(safe(str(e)))
        return dict(got, text=safe(got["text"]))

    async def carry_out(self, d, device):
        if d.get("do") == "answer":
            return await self.answer(d, device)
        if d.get("do") == "door" and isinstance(d.get("shut"), bool):
            return self.turn(d["shut"], device)
        raise Trouble("I do not know that request.")

    async def answer(self, d, device):
        ident, said = d.get("id"), d.get("answer")
        if said not in ("yes", "no"):
            raise Trouble("I understood neither a yes nor a no.")
        g = self.given.get(ident) if isinstance(ident, str) else None
        if not g or g["key"] != device["id"]:
            raise Trouble("I do not know that question anymore. Ask me again what needs you.")
        # Used up now, with every other id for the same question, whatever comes of it.
        self.given = {k: o for k, o in self.given.items() if (o["machine"], o["session"], o["mark"]) != (g["machine"], g["session"], g["mark"])}
        if self.clock() - g["at"] > GOOD:
            raise Trouble("That was too long ago. Ask me again what needs you.")
        x, s = self.hub.links.get(g["machine"]), self.hub.session(g["machine"], g["session"])
        if not x or not x.up or not s or not waits(s) or mark(s) != g["mark"]:
            raise Trouble("The question has changed. Nothing was answered.")
        if said == "yes":
            ok, why = may_yes(s)
            if not ok:
                raise Trouble("A yes to that needs the screen, because %s. Nothing was answered." % why)
            now = self.clock()
            self.times = [t for t in self.times if now - t < 3600]
            if len(self.times) >= HOURLY:
                raise Trouble("I have said yes %d times in the last hour. Have a look yourself." % HOURLY)
            self.times.append(now)
            option = yes(s["ask"])
        else:
            option = plain_no(s)
            if option is None:
                raise Trouble("That is not a yes or no question, so it needs the screen. Nothing was answered.")
        q = s["ask"]
        about = {"by": "voice", "who": device["name"], "do": "answer", "machine": x.id, "session": s["id"], "title": s["title"],
                 "note": "%s: %s, said by voice" % (clean(q["command"] if q.get("what") == "command" else "%s %s" % (q.get("question") or "", q.get("body") or ""), 300), "Yes" if said == "yes" else "No")}
        try:
            await x.ask("answer", 30, session=s["id"], ask=q["id"], option=option)
        except Trouble as e:
            self.hub.log.put(error=str(e)[:300], **about)
            raise
        self.hub.log.put(**about)
        return {"ok": True, "text": "%s has your %s." % (name(s["title"]), said)}

    def turn(self, shut, device):
        """Shuts the door to the outside, or lifts that. A door that you closed or shut by hand stays that way."""
        o = self.console.outside
        if not o:
            return {"ok": True, "text": "There is no door to the outside here, so nobody can come in that way."}
        was, lost = o.hurried, False
        try:
            self.console.lock(shut, "voice")
        except OSError:
            lost = True
        if was != o.hurried:
            self.console.tell("The door to the outside was %s by voice" % ("shut" if shut else "opened again"), by="voice", do="door_shut", who=device["name"], note="shut" if shut else "no longer shut")
        if lost and not shut:
            return {"ok": False, "text": "The door to the outside stays shut, because I could not write down that it is open."}
        if shut:
            return {"ok": True, "text": "The door to the outside is shut. " + ("But I could not write that down, so it holds only until Pandemonium starts again." if lost else "Nobody can come in from there.")}
        return {"ok": True, "text": "The door to the outside stays closed, because you closed it yourself." if o.closed else "The door to the outside is open again, for your passkeys."}
