"""Messages to your phone or computer while no page is open (Web Push).

They travel through the push service of the browser's maker. It cannot read them: they are encrypted for the device (RFC 8291). It sees
that something was sent, and when. They say which session needs you, and no more.
"""

import asyncio
import base64
import hashlib
import json
import logging
import os
import time
from urllib.parse import urlsplit

from aiohttp import ClientError, ClientSession, ClientTimeout
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from .hub import Trouble
from .parts import Part, between, keep, load

log = logging.getLogger("pandemonium")
SERVICES = ("push.apple.com", "fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com")
AFTER, HERE = 20, 60                # seconds a question must wait; seconds after which you count as away
WHO = "mailto:noreply@example.com"  # push services want a contact; this is nobody's


def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def raw(text):
    return base64.urlsafe_b64decode(str(text) + "=" * (-len(str(text)) % 4))


def point(key):
    return key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def derive(salt, secret, info, size):
    return HKDF(hashes.SHA256(), size, salt, info).derive(secret)


def seal(words, theirs, auth, own=None, salt=None):
    """Encrypts for one device: the body of the request (RFC 8188 and 8291)."""
    own, salt = own or ec.generate_private_key(ec.SECP256R1()), salt or os.urandom(16)
    shared = own.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs))
    mine = point(own.public_key())
    secret = derive(auth, shared, b"WebPush: info\0" + theirs + mine, 32)
    key, nonce = derive(salt, secret, b"Content-Encoding: aes128gcm\0", 16), derive(salt, secret, b"Content-Encoding: nonce\0", 12)
    return salt + (4096).to_bytes(4, "big") + bytes([len(mine)]) + mine + AESGCM(key).encrypt(nonce, words + b"\x02", None)


class Push(Part):
    def __init__(self, hub, path, gate, services=SERVICES, secure=True):
        self.hub, self.path, self.gate, self.services, self.secure = hub, path, gate, services, secure
        self.set = dict({"key": "", "to": [], "told": {}}, **load(path, {}))        # told: what was sent already -> when
        self.shut = lambda: False                                               # whether the door to the outside is closed
        self.here, self.since, self.again, self.tries, self.quiet = 0, {}, 0, 0, hub.config["quiet"]

    def key(self):
        if not self.set["key"]:
            self.set["key"] = ec.generate_private_key(ec.SECP256R1()).private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
            keep(self.path, self.set)
        return serialization.load_pem_private_key(self.set["key"].encode(), None)

    def public(self):
        return {"key": b64(point(self.key().public_key()))}

    def mine(self, device):
        return {"on": any(s["device"] == device for s in self.set["to"])}

    def turn_on(self, d, device):
        sub = d.get("to") if isinstance(d.get("to"), dict) else {}
        url, keys = str(sub.get("endpoint") or ""), sub.get("keys") if isinstance(sub.get("keys"), dict) else {}
        try:
            at = urlsplit(url)
            host = at.hostname or ""
        except ValueError:
            at, host = urlsplit(""), ""
        if at.scheme != "https" and self.secure or at.username or len(url) > 2000 or not any(host == s or host.endswith("." + s) for s in self.services):
            raise Trouble("The push service of this browser is not known here.")
        try:
            theirs, auth = raw(keys.get("p256dh")), raw(keys.get("auth"))
            ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs)
            if len(auth) != 16:
                raise ValueError
        except ValueError:
            raise Trouble("The browser gave no usable key.")
        self.set["to"] = [s for s in self.set["to"] if s["url"] != url and s["device"] != device] + [{"device": device, "url": url, "p256dh": keys["p256dh"], "auth": keys["auth"], "at": int(time.time())}]
        keep(self.path, self.set)
        return {}

    def turn_off(self, device):
        self.set["to"] = [s for s in self.set["to"] if s["device"] != device]
        keep(self.path, self.set)
        return {}

    def wanted(self):
        """What needs you: "where|what" -> (what to say, where it leads)."""
        s, out = self.hub.state(), {}
        for x in s["sessions"]:
            if x["state"] == "asks":
                out["%s/%s|%s" % (x["machine"], x["id"], (x.get("ask") or {}).get("id"))] = ("%s needs you" % x["title"], x["machine"] + "/" + x["id"])
        for m in s.get("missions") or []:
            if m["state"] in ("ready", "done"):
                out["%s|%s" % (m["id"], m["state"])] = ("%s: %s" % (m["title"], "the plan is ready" if m["state"] == "ready" else "ready to merge"), m["id"])
            for t in m["tasks"] if m["state"] == "running" else ():
                if t["state"] == "choose" or any(r["state"] in ("stuck", "failed") for r in t["runs"]):
                    out["%s|%s" % (m["id"], t["id"])] = ("%s needs you" % m["title"], m["id"])
        return out, {x["machine"] + "/" + x["id"] for x in s["sessions"]} | {m["id"] for m in s.get("missions") or []}

    async def step(self):
        (want, known), now, told = self.wanted(), time.time(), self.set["told"]
        self.since = {k: self.since.get(k, now) for k in want}
        # Answered, so the same question may be sent again. While a machine is away, nobody knows.
        kept = {k: t for k, t in told.items() if k in want or k.split("|")[0] not in known and now - t < 2 * 86400}
        new = [k for k in want if k not in kept and now - self.since[k] >= AFTER]
        if new and self.set["to"] and (now < self.again or now - self.here < HERE or self.quiet and between(time.strftime("%H:%M"), *self.quiet)):
            new = []                                        # later, when you are gone or awake
        if new or kept != told:
            self.set["told"] = dict(kept, **{k: now for k in new})
            keep(self.path, self.set)
        if new and self.set["to"]:
            words, key = want[new[0]] if len(new) == 1 else ("%d agents need you" % len(new), "")
            codes = await self.send({"title": words, "key": key})
            if codes and not any(200 <= c < 300 for c in codes) and self.set["to"]:         # it reached nobody: once more, later and later
                self.tries += 1
                self.again = time.time() + min(3600, 60 * 2 ** (self.tries - 1))
                self.set["told"] = {k: t for k, t in self.set["told"].items() if k not in new}
                keep(self.path, self.set)
            else:
                self.tries = self.again = 0

    async def warn(self, words):
        """Something you should hear at once, wherever you are, also at night."""
        try:
            await self.send({"title": words, "key": "", "tag": "warning-" + os.urandom(6).hex()})          # so that nothing replaces it
        except Exception:
            log.exception("A warning could not be sent")

    async def send(self, words, only=None):
        alive = {d["id"] for d in self.gate.list()}
        away = {d["id"] for d in self.gate.list() if d.get("door")} if not words.get("tag") and self.shut() else ()      # a warning still reaches you
        self.set["to"], before = [s for s in self.set["to"] if s["device"] in alive], len(self.set["to"])
        async with ClientSession(timeout=ClientTimeout(total=15)) as http:
            got = await asyncio.gather(*[self.one(http, s, words) for s in self.set["to"] if only in (None, s["device"]) and s["device"] not in away])
        gone = {s["url"] for s, code in got if code in (404, 410)}
        self.set["to"] = [s for s in self.set["to"] if s["url"] not in gone]
        if len(self.set["to"]) != before:
            keep(self.path, self.set)
        return [code for _, code in got]

    async def one(self, http, s, words):
        at = urlsplit(s["url"])
        head = {"Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": "3600", "Urgency": "high", "Topic": hashlib.sha256((words.get("tag") or words.get("key", "")).encode()).hexdigest()[:24],
                "Authorization": "vapid t=%s, k=%s" % (self.token("%s://%s" % (at.scheme, at.netloc)), self.public()["key"])}
        try:
            async with http.post(s["url"], data=seal(json.dumps(words, ensure_ascii=False).encode()[:3000], raw(s["p256dh"]), raw(s["auth"])), headers=head, allow_redirects=False) as r:
                if r.status >= 400:
                    log.warning("The push service at %s refused a message: %d %s", at.hostname, r.status, (await r.text())[:200])
                return s, r.status
        except (ClientError, asyncio.TimeoutError, OSError) as e:
            log.warning("The push service at %s cannot be reached: %s", at.hostname, type(e).__name__)
            return s, 0

    def token(self, audience):
        body = ".".join(b64(json.dumps(x, separators=(",", ":")).encode()) for x in ({"typ": "JWT", "alg": "ES256"}, {"aud": audience, "exp": int(time.time()) + 12 * 3600, "sub": WHO}))
        r, s = decode_dss_signature(self.key().sign(body.encode(), ec.ECDSA(hashes.SHA256())))
        return body + "." + b64(r.to_bytes(32, "big") + s.to_bytes(32, "big"))

    async def trial(self, device):
        if not self.mine(device)["on"]:
            raise Trouble("Notifications are not on for this device.")
        codes = await self.send({"title": "Pandemonium can reach you here", "key": ""}, device)
        if not codes or not 200 <= codes[0] < 300:
            raise Trouble("The push service did not take the message%s." % (" (%d)" % codes[0] if codes and codes[0] else ""))
        return {}
