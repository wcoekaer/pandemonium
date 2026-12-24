"""Sign-in with the password of this Mac, and the list of computers that are signed in."""

import asyncio
import ctypes
import ctypes.util
import fcntl
import hashlib
import hmac
import json
import logging
import os
import secrets
import time

log = logging.getLogger("pandemonium")
SERVICE = b"checkpw" if os.path.exists("/etc/pam.d/checkpw") else b"login"
AUTHTOK = 6                                 # PAM_AUTHTOK in macOS's security/pam_constants.h


class Message(ctypes.Structure):
    _fields_ = [("style", ctypes.c_int), ("text", ctypes.c_char_p)]


class Response(ctypes.Structure):
    _fields_ = [("text", ctypes.c_void_p), ("code", ctypes.c_int)]


CONVERSATION = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.POINTER(Message)), ctypes.POINTER(ctypes.POINTER(Response)), ctypes.c_void_p)


class Conversation(ctypes.Structure):
    _fields_ = [("function", CONVERSATION), ("data", ctypes.c_void_p)]


def library():
    return ctypes.CDLL(ctypes.util.find_library("pam"))


def check_password(user, password):
    """Asks the system (PAM) whether the password is right. Nothing is stored or logged."""
    if not password or "\0" in password or "\0" in user:
        return False
    pam, libc = library(), ctypes.CDLL(None)
    libc.calloc.restype, libc.calloc.argtypes = ctypes.c_void_p, [ctypes.c_size_t, ctypes.c_size_t]
    libc.strdup.restype, libc.strdup.argtypes = ctypes.c_void_p, [ctypes.c_char_p]
    secret = password.encode()

    @CONVERSATION
    def talk(count, messages, responses, _):
        block = libc.calloc(count, ctypes.sizeof(Response))
        answers = ctypes.cast(block, ctypes.POINTER(Response))
        for i in range(count):
            if messages[i].contents.style == 1:             # asks for something without showing it: the password
                answers[i].text = libc.strdup(secret)
        responses[0] = answers                              # PAM frees both
        return 0
    handle, conversation = ctypes.c_void_p(), Conversation(talk, None)
    pam.pam_start.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.POINTER(Conversation), ctypes.POINTER(ctypes.c_void_p)]
    for f in (pam.pam_authenticate, pam.pam_acct_mgmt, pam.pam_end):
        f.argtypes = [ctypes.c_void_p, ctypes.c_int]
    if pam.pam_start(SERVICE, user.encode(), ctypes.byref(conversation), ctypes.byref(handle)) != 0:
        return False
    # The checkpw service never asks: it only takes a password that is there beforehand. Others ask, through talk().
    pam.pam_set_item.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_char_p]
    result = pam.pam_set_item(handle, AUTHTOK, secret) or pam.pam_authenticate(handle, 0) or pam.pam_acct_mgmt(handle, 0)
    pam.pam_end(handle, result)
    return result == 0


class Slow(Exception):
    """Too many wrong passwords; `seconds` says how long to wait."""

    def __init__(self, seconds):
        super().__init__("Too many tries. Wait %s." % ("a moment" if seconds < 5 else "%d seconds" % seconds if seconds < 90 else "%d minutes" % round(seconds / 60)))
        self.seconds = seconds


LEVELS = ("brief", "house", "look", "work", "all")
HOURS = 12                                  # from outside, a passkey is asked for again after this long


class Gate:
    def __init__(self, path, user, days=30, check=check_password, clock=time.time):
        self.path, self.user, self.life, self.check, self.clock = path, user, days * 86400, check, clock
        self.wrong = {}                     # address -> [count, when the next try is allowed]
        self.lock = asyncio.Lock()
        self.devices, self.removed, self.version = {}, set(), None
        self.unsaved = False                # something counts here that the file does not say yet
        self.merge()
        self.saved = 0

    def merge(self):
        """Takes in what another process has added, such as a new key, but nothing that was signed out here."""
        try:
            version = os.stat(self.path).st_mtime_ns
            if version != self.version:
                there = json.loads(self.path.read_text())
                for k, d in there.items() if isinstance(there, dict) else ():
                    if not isinstance(d, dict) or not {"id", "name", "kind", "since", "seen"} <= set(d):
                        continue                    # damaged by hand
                    if k not in self.removed:
                        if d.get("proved") != self.devices.setdefault(k, d).get("proved"):
                            self.unsaved = True
                    else:                           # another process has written it back
                        self.unsaved = True
                self.version = version
        except (OSError, ValueError):
            pass

    def save(self, tries=10):
        """The command that makes a key writes here too. Nobody waits long for the other: it fails like a full disk, and is tried again."""
        self.unsaved = True
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with open(os.open(self.path.with_suffix(".lock"), os.O_WRONLY | os.O_CREAT, 0o600), "w") as lock:
            while True:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    tries -= 1
                    if tries <= 0:
                        raise
                    time.sleep(.05)
            self.merge()
            new = self.path.with_suffix(".new")
            with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                json.dump(self.devices, f, indent=1)
            os.replace(new, self.path)
            self.version = os.stat(self.path).st_mtime_ns
        self.saved, self.unsaved = self.clock(), False

    def try_save(self):
        """For what counts in memory as well: a full disk must not keep you out. After a restart it is not known."""
        try:
            self.save()
        except OSError:
            self.saved = self.clock()                               # not again with every request
            log.exception("The list of signed-in computers cannot be written down now")

    def again(self):
        """Writes down what could not be written before: that somebody was signed out, or needs the passkey again. Otherwise a restart would undo it."""
        self.merge()
        if self.unsaved:
            self.save(1)

    @staticmethod
    def digest(token):
        return hashlib.sha256(token.encode()).hexdigest()

    async def enter(self, user, password, device, address):
        """Returns a new token, or None when the name or password is wrong. Raises Slow after too many tries."""
        async with self.lock:                                       # one at a time, so that many at once do not help
            now = self.clock()
            # Many wrong tries from one place must not lock you out at another: whoever has not failed gets a try of their own.
            for who in (address, "*") if address in self.wrong else (address,):
                until = self.wrong.get(who, [0, 0])[1]
                if until > now:
                    raise Slow(until - now)
            right = hmac.compare_digest(user.casefold().encode(), self.user.casefold().encode())     # macOS does not mind capitals here either
            # A wrong name takes the same path and time, but never with a name that somebody else chose.
            good = await asyncio.get_running_loop().run_in_executor(None, self.check, self.user if right else "nobody-by-this-name", password)
            if not (good and right):
                for who, free, most in ((address, 3, 900), ("*", 20, 60)):
                    n = self.wrong.get(who, [0, 0])[0] + 1
                    self.wrong[who] = [n, now + min(2 ** (n - free), most) if n > free else 0]
                if len(self.wrong) > 1000:
                    self.wrong = {"*": self.wrong["*"]}
                return None
            self.wrong.pop(address, None)
            self.wrong.pop("*", None)
            return self.add(device, address)

    def add(self, device, address="", kind="computer", may="", **more):
        """`may` is what a key is good for: one of LEVELS. `more` is written down in the same moment as the rest."""
        token, now = secrets.token_urlsafe(32), int(self.clock())
        self.devices[self.digest(token)] = {"id": secrets.token_hex(6), "name": device[:80] or "A computer", "kind": kind, "since": now, "seen": now, "address": address, **more}
        if kind == "key":
            self.devices[self.digest(token)]["may"] = may if may in LEVELS else "look"
            try:
                self.save()
            except OSError:                                         # a key that is gone tomorrow helps nobody
                del self.devices[self.digest(token)]
                raise
        else:
            self.try_save()
        return token

    def prove(self, passkey, device, address, old=""):
        """Signs a device in from outside, for some hours. Then it needs its passkey again, but is still the same device: that is how it
        keeps its notifications. Returns the new token, and the device when it was not known before."""
        was = self.devices.get(self.digest(old)) if old else None
        now, known = int(self.clock()), bool(was and was.get("pass") == passkey["id"] and self.kept(was) > 0)
        proof = {"door": "outside", "pass": passkey["id"], "proved": now, "known": now}
        if not known:                       # never written down without its door: after a restart it would count at home, and for a month
            token = self.add(device, address, **proof)
            return token, self.devices[self.digest(token)]
        token = secrets.token_urlsafe(32)
        self.removed.add(self.digest(old))
        del self.devices[self.digest(old)]
        self.devices[self.digest(token)] = was
        was.update(proof, seen=now, address=address)
        self.try_save()
        return token, None

    def who(self, token, address="", door=""):
        """The device a token belongs to, or None. What was signed in at one door is worth nothing at the other."""
        if token and self.digest(token) not in self.devices:
            self.merge()
        d = self.devices.get(self.digest(token)) if token else None
        now = self.clock()
        if not d or self.left(d) <= 0 or d.get("door", "") != door:
            return None
        d["seen"] = int(now)
        if address:
            d["address"] = address
        if now - self.saved > 600:
            self.try_save()
        return d

    def left(self, d):
        """Seconds until a device has to sign in again."""
        if d.get("door"):
            return min(d["proved"] - self.clock(), 0) + HOURS * 3600 if d["proved"] <= self.clock() + 60 else 0
        return d["since"] + self.life - self.clock() if d["kind"] == "computer" else float("inf")

    def kept(self, d):
        """Seconds until a device is forgotten."""
        return d.get("known", 0) + self.life - self.clock() if d.get("door") else self.left(d)

    def expire(self):
        """Everyone outside needs a passkey again, but is not forgotten."""
        for d in self.devices.values():
            if d.get("door"):
                d["proved"] = 0
        self.save()

    def list(self):
        self.merge()
        return sorted((d for d in self.devices.values() if self.kept(d) > 0), key=lambda d: -d["seen"])

    def remove(self, ident):
        """Signs a device out. Returns whether it was there."""
        keep = {k: d for k, d in self.devices.items() if d["id"] != ident}
        gone = len(keep) < len(self.devices)
        self.removed |= set(self.devices) - set(keep)
        self.devices = keep
        if gone:
            self.save()
        return gone
