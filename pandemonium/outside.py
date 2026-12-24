"""The door to the internet: passkeys only (WebAuthn), behind a web server that holds a certificate everyone trusts.

A passkey never leaves your devices. The console keeps the public half, sends a question that was never asked before, and checks the
signature. There is no password to guess and nothing here that a thief could sign in with.
"""

import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import secrets
import time
from collections import OrderedDict
from urllib.parse import urlsplit

from cryptography.exceptions import InvalidSignature, UnsupportedAlgorithm
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding, rsa

from .auth import Slow
from .hub import Trouble
from .parts import keep

log = logging.getLogger("pandemonium")

ASKED, INVITED = 330, 600           # seconds a question and an invitation are good for
PROMPT = 180                        # seconds the browser may take; the page may have had the question for a while
KINDS = (-7, -8, -257)              # ES256, EdDSA, RS256
PASSKEY = {"id", "name", "key", "public", "kind", "count", "since", "seen"}
PRESENT, VERIFIED, BORN = 1, 4, 64  # what the device says: touched, you were recognized, a new key is in here


class No(Exception):
    """Refused. The reason is for the log, not for whoever is asking."""


class Over(No):
    """The invitation is gone. Nothing was guessed, so it is no try."""


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def raw(text):
    if not isinstance(text, str) or len(text) > 8000:
        raise No("not a text")
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def genuine(key, kind, signature, words):
    """Raises InvalidSignature unless the key signed the words."""
    key = serialization.load_der_public_key(key)
    if kind == -7 and isinstance(key, ec.EllipticCurvePublicKey) and isinstance(key.curve, ec.SECP256R1):
        key.verify(signature, words, ec.ECDSA(hashes.SHA256()))
    elif kind == -8 and isinstance(key, ed25519.Ed25519PublicKey):
        key.verify(signature, words)
    elif kind == -257 and isinstance(key, rsa.RSAPublicKey) and key.key_size >= 2048:
        key.verify(signature, words, padding.PKCS1v15(), hashes.SHA256())
    else:
        raise No("a kind of key that is not accepted")


class Outside:
    def __init__(self, path, address, clock=time.time):
        """`address` is what you type outside: https://console.example.org"""
        at = urlsplit(address)
        self.path, self.address, self.name, self.host, self.clock = path, "https://" + at.netloc.lower(), at.hostname, at.netloc.lower(), clock
        self.unread = False                 # the file is there, but could not be read: then it is not written over
        self.set, self.unsaved = self.read(), False
        self.secret, self.used, self.invited, self.wrong = os.urandom(32), {}, {}, OrderedDict()

    def read(self):
        """What was kept. A file that cannot be understood says nothing about the door, so it stays closed until you open it at home."""
        new = {"open": True, "user": b64(os.urandom(16)), "keys": []}
        try:
            there = self.path.read_bytes()
        except FileNotFoundError:
            return new
        except OSError:
            log.exception("%s cannot be read now. The door to the outside is closed.", self.path)
            self.unread = True
            return dict(new, open=False)
        self.unread = False
        try:
            d = json.loads(there)
        except (ValueError, RecursionError):
            d = None
        if isinstance(d, dict) and isinstance(d.get("user", ""), str) and isinstance(d.get("keys", []), list) and all(isinstance(x, dict) and PASSKEY <= set(x) for x in d.get("keys", [])):
            return dict(new, **dict({"open": False}, **d))
        log.error("%s cannot be read. The door to the outside is closed, and its passkeys are gone.", self.path)
        try:
            with open(os.open(self.path.with_suffix(".damaged"), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
                f.write(there)
        except OSError:                         # as long as there is no copy, nothing is written over it
            self.unread = True
        return dict(new, open=False)

    def save(self, what=None):
        if self.unread:
            raise OSError("the file with the passkeys cannot be read")
        keep(self.path, self.set if what is None else what)
        self.unsaved = False

    def again(self):
        """Writes down what could not be written before: that the door is closed, or a passkey gone. Otherwise a restart would undo it."""
        if self.unread:
            there = self.read()
            if not self.unread:
                self.set = dict(there, open=False) if self.unsaved else there
        if self.unsaved:
            self.save()

    def get(self):
        return {"address": self.address, "open": not self.closed, "shut": bool(self.set.get("shut")), "keys": [{k: x[k] for k in ("id", "name", "since", "seen")} for x in self.set["keys"]]}

    # ---- questions: nothing is kept for those who only ask ----

    def seal(self, what, nonce):
        return hmac.new(self.secret, what.encode() + nonce, hashlib.sha256).digest()[:24]

    def question(self, what):
        nonce = os.urandom(16) + int(self.clock()).to_bytes(8, "big")
        return b64(nonce + self.seal(what, nonce))

    def fresh(self, text, what):
        q = raw(text)
        if len(q) != 48 or not hmac.compare_digest(q[24:], self.seal(what, q[:24])):
            raise No("a question that was not asked here")
        now = self.clock()
        self.used = {k: t for k, t in self.used.items() if t > now}
        if not 0 <= now - int.from_bytes(q[16:24], "big") <= ASKED or q in self.used:
            raise No("a question from before")
        self.used[q] = now + ASKED + 1

    # ---- too many tries ----

    @staticmethod
    def place(address):
        """Whoever has one IPv6 address has a whole network of them."""
        try:
            a = ipaddress.ip_address(address)
        except ValueError:
            return address[:60]
        return str(ipaddress.ip_network((a, 64), strict=False)) if a.version == 6 else str(a)

    def wait(self, address):
        until = self.wrong.get(self.place(address), (0, 0))[1]
        if until > self.clock():
            raise Slow(until - self.clock())

    def failed(self, address):
        # Only for this address. A limit for all would let strangers keep you out, and a signature cannot be guessed anyway.
        who = self.place(address)
        n = self.wrong.pop(who, (0, 0))[0] + 1
        self.wrong[who] = (n, self.clock() + min(2 ** (n - 5), 3600) if n > 5 else 0)
        while len(self.wrong) > 5000:
            self.wrong.popitem(last=False)

    # ---- passkeys ----

    def invite(self):
        """A link that lets one device make one passkey. Only whoever is signed in at home gets it."""
        now, token = self.clock(), secrets.token_urlsafe(32)
        self.invited = dict([(k, t) for k, t in self.invited.items() if t > now][-9:] + [(digest(token), now + INVITED)])
        return {"link": "%s/#pass=%s" % (self.address, token), "seconds": INVITED}

    def welcome(self, token):
        if not isinstance(token, str) or self.invited.get(digest(token), 0) <= self.clock():
            raise Over("no invitation, or it is over")

    def options(self, token=None, user=""):
        """What the browser needs to ask the device: for a new passkey with an invitation, to sign in without."""
        if token is None:
            return {"challenge": self.question("get"), "rpId": self.name, "userVerification": "required", "timeout": PROMPT * 1000}
        self.welcome(token)
        return {"challenge": self.question("create"), "rp": {"id": self.name, "name": "Pandemonium"}, "user": {"id": self.set["user"], "name": user, "displayName": user}, "attestation": "none", "timeout": PROMPT * 1000,
                "pubKeyCredParams": [{"type": "public-key", "alg": k} for k in KINDS], "authenticatorSelection": {"residentKey": "required", "requireResidentKey": True, "userVerification": "required"},
                "excludeCredentials": [{"type": "public-key", "id": x["key"]} for x in self.set["keys"]]}

    def said(self, d, what):
        """The browser's part: which question it answers, and for which page."""
        words = raw(d.get("client"))
        c = json.loads(words)
        if not isinstance(c, dict) or c.get("type") != "webauthn." + what or c.get("origin") != self.address or c.get("crossOrigin"):
            raise No("an answer for another page")
        self.fresh(c.get("challenge"), what)
        return words

    def device(self, d):
        """The device's part: for which name, and whether it recognized you."""
        data = raw(d.get("device"))
        if len(data) < 37 or not hmac.compare_digest(data[:32], hashlib.sha256(self.name.encode()).digest()):
            raise No("a passkey for another name")
        if data[32] & (PRESENT | VERIFIED) != PRESENT | VERIFIED:
            raise No("the device did not check who you are")
        return data

    def has(self, ident):
        return any(x["id"] == ident for x in self.set["keys"])

    def careful(self, work, address, wait=True):
        """`wait` is off for whoever names one of your passkeys: that must not wait because of others at the same address."""
        if wait:
            self.wait(address)
        try:
            return work()
        except Over:
            raise
        except (No, InvalidSignature, UnsupportedAlgorithm, ValueError, TypeError, AttributeError, KeyError, RecursionError) as e:
            self.failed(address)
            raise No(str(e) or type(e).__name__)

    def add(self, d, address):
        def work():
            self.welcome(d.get("invitation"))
            self.said(d, "create")
            data, ident, kind, key = self.device(d), d.get("id"), d.get("kind"), raw(d.get("key"))
            size = int.from_bytes(data[53:55], "big")
            if not data[32] & BORN or not size or data[55:55 + size] != raw(ident) or kind not in KINDS or any(x["key"] == ident for x in self.set["keys"]):
                raise No("not a new passkey")
            try:
                genuine(key, kind, b"", b"")            # of a kind that can be used here
            except InvalidSignature:
                pass
            now = int(self.clock())
            x = {"id": secrets.token_hex(6), "name": " ".join(str(d.get("name") or "").split())[:60] or "A device", "key": ident, "public": b64(key), "kind": kind, "count": int.from_bytes(data[33:37], "big"), "since": now, "seen": now}
            self.open(dict(self.set, keys=self.set["keys"] + [x]))
            del self.invited[digest(d["invitation"])]           # only now: when it could not be written down, you can try again
            return x
        return self.careful(work, address)

    def enter(self, d, address):
        """Returns the passkey that signed, or raises No."""
        def work():
            x = next((x for x in self.set["keys"] if x["key"] == d.get("id")), None)
            if not x:
                raise No("an unknown passkey")
            words, data = self.said(d, "get"), self.device(d)
            genuine(raw(x["public"]), x["kind"], raw(d.get("signature")), data + hashlib.sha256(words).digest())
            count = int.from_bytes(data[33:37], "big")
            if (count or x["count"]) and count <= x["count"]:           # most passkeys do not count; one that does must go forward
                raise No("a copy of the passkey %s" % x["name"])
            x.update(count=count, seen=int(self.clock()))
            self.unsaved = True
            try:
                self.save()
            except OSError:                         # it is written down later (again); a full disk must not keep you out
                pass
            self.wrong.pop(self.place(address), None)
            return x
        return self.careful(work, address, wait=not any(x["key"] == d.get("id") for x in self.set["keys"]))

    def remove(self, ident):
        if self.unread and not self.has(ident):
            raise Trouble("The file with the passkeys cannot be read now, so none can be removed. Nobody comes in from outside meanwhile.")
        if not self.has(ident):
            raise Trouble("That passkey is gone already.")
        self.close(keys=[x for x in self.set["keys"] if x["id"] != ident])

    @property
    def hurried(self):
        return self.set.get("shut", False) is not False

    @property
    def closed(self):
        """Whether nobody gets in: you closed the door, or it was shut in a hurry."""
        return self.set["open"] is not True or self.hurried

    def turn(self, on):
        """Your own switch. Opening it ends a shutting as well."""
        if on:
            self.open(dict(self.set, open=True, shut=False))
        else:
            self.close(open=False)

    def lock(self, shut, who="you"):
        """Shut in a hurry, by a home assistant ("voice") or from the settings. Lifting that does not open a door you closed with your own switch,
        and a voice lifts only what a voice has shut."""
        if shut:
            self.close(shut="voice" if who == "voice" and self.set.get("shut", False) in (False, "voice") else "you")
        elif who != "voice" or self.set.get("shut") == "voice":
            self.open(dict(self.set, shut=False))

    def close(self, **how):
        """What takes something away counts at once, whatever happens to the file."""
        self.set.update(how)
        self.unsaved = True
        self.save()

    def open(self, new):
        """What lets somebody in counts only when it is written down."""
        self.save(new)
        self.set = new


def public(address):
    """Whether a visitor comes from the internet. The door at home does not open for those, even if a router lets them through."""
    try:
        a = ipaddress.ip_address((address or "").split("%")[0])
    except ValueError:
        return False
    a = getattr(a, "ipv4_mapped", None) or a
    return a.version == 4 and a.is_global
