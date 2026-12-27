"""The only way out of the sandbox, and the only program that has the key.

Each question gets a socket of its own here, with the most it may cost. Through it go two requests, both to the model, and only in the form that
Claude Code gives them: what is not known is refused. Otherwise a sentence hidden in a repository could talk the model into having Anthropic's
side open an address with the source in it, or into spending without end.
"""

import asyncio
import json
import logging
import os
import secrets
import time
from pathlib import Path

from aiohttp import ClientConnectorError, ClientError, ClientSession, ClientTimeout, TCPConnector, web

log = logging.getLogger("aipm.relay")
UP = "https://api.anthropic.com"
ASK, COUNT = "/v1/messages", "/v1/messages/count_tokens"
PASS_IN = ("anthropic-version", "content-type", "user-agent", "accept")
PASS_OUT = ("content-type", "request-id", "retry-after", "anthropic-ratelimit-unified-status")
SMALL = "claude-haiku-5-5"                  # what Claude Code uses for little things
AT_ONCE = 4                                 # requests of one question at the same time

# What Claude Code sends. A tool runs in the sandbox when it has no type of its own; every other kind runs on the other side.
KEYS = {"model", "messages", "system", "tools", "tool_choice", "metadata", "max_tokens", "thinking", "context_management", "output_config", "stream", "stop_sequences", "temperature", "cache_control"}
TOOL = {"type", "name", "description", "input_schema", "cache_control", "defer_loading", "eager_input_streaming", "strict", "input_examples"}
MESSAGE = {"role", "content", "output_config", "clear_at"}
BLOCKS = {"text", "image", "document", "thinking", "redacted_thinking", "tool_use", "tool_result", "tool_reference", "tool_addition", "tool_removal"}
BETAS = {"claude-code-20250219", "interleaved-thinking-2025-05-14", "context-management-2025-06-27", "per-turn-control-2026-07-01", "mid-conversation-tool-changes-2026-07-01", "thinking-token-count-2026-05-13",
         "effort-2025-11-24", "thinking-display-updates-2026-08-18", "mid-conversation-system-2026-04-07", "mid-conversation-system-clear-at-2026-08-21", "prompt-caching-scope-2026-01-05", "extended-cache-ttl-2025-04-11"}

# Dollars for a million tokens: what goes in, what comes out, and the part of the first that a read from the cache costs. A model that is not here counts as the dearest.
PRICES = {"claude-opus-5-6": (4, 20, .05), "claude-opus-5-5": (4, 20, .05), "claude-opus-5": (5, 25, .1), "claude-sonnet-5-6": (2, 10, .05), "claude-sonnet-5-5": (2, 10, .05), "claude-sonnet-5": (2, 10, .1),
          "claude-fable-5-2": (8, 40, .025), SMALL: (.1, .5, .1)}
DEAREST = (10, 50, .1)
FASTEST = 200                               # tokens in a second: what an answer that was cut off may have cost


class Refused(Exception):
    pass


def known(d, keys, what):
    if not isinstance(d, dict):
        raise Refused("%s that is not one" % what)
    odd = [k for k in d if k not in keys]
    if odd:
        raise Refused("%s with %s" % (what, str(odd[0])[:40]))
    return d


def blocks(x):
    """The content of a message. Pictures and documents have to be in it: an address would be opened on the other side."""
    todo = [x]
    while todo:
        x = todo.pop()
        if x is None or isinstance(x, str):
            continue
        for b in x if isinstance(x, list) else [x]:
            kind = b.get("type") if isinstance(b, dict) else "?"
            if kind not in BLOCKS:
                raise Refused("a block of the kind %s" % str(kind)[:40])
            if kind in ("image", "document"):
                source = b.get("source")
                if not isinstance(source, dict) or source.get("type") not in ("base64", "text", "content"):
                    raise Refused("an address")
                if source["type"] == "content":
                    todo.append(source.get("content"))
            elif kind == "tool_result":
                todo.append(b.get("content"))
            elif kind in ("tool_addition", "tool_removal"):
                tool = b.get("tool")
                if not isinstance(tool, dict) or tool.get("type") != "tool_reference":          # a tool can be defined here too
                    raise Refused("a tool in a message")


def check(raw, models):
    try:
        d = json.loads(raw)
    except (ValueError, RecursionError):
        raise Refused("nothing readable")
    known(d, KEYS, "a request")
    if d.get("model") not in models:
        raise Refused("another model")
    if not isinstance(d.get("messages"), list) or not isinstance(d.get("tools") or [], list):
        raise Refused("no messages")
    for t in d.get("tools") or []:
        if known(t, TOOL, "a tool").get("type") not in (None, "custom"):
            raise Refused("a tool of the kind %s" % str(t["type"])[:40])
    for m in d["messages"]:
        known(m, MESSAGE, "a message")
        known(m.get("output_config") or {}, {"effort"}, "a message")
        blocks(m.get("content"))
    blocks(d.get("system"))
    known(d.get("output_config") or {}, {"effort", "format"}, "a request")
    for e in known(d.get("context_management") or {}, {"edits"}, "a request").get("edits") or []:
        if not isinstance(e, dict) or not str(e.get("type")).startswith("clear_"):
            raise Refused("a summary on the other side")
    return d


def cost(model, used):
    """What a request has cost, in dollars, from what the model says it used."""
    into, out, read = PRICES.get(model, DEAREST)
    n = {k: used.get(k) if isinstance(used.get(k), int) else 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens")}
    hour = (used.get("cache_creation") or {}).get("ephemeral_1h_input_tokens") or 0
    if model == SMALL and n["input_tokens"] + n["cache_creation_input_tokens"] + n["cache_read_input_tokens"] > 100000:
        into, out = into * 5, out * 5
    return ((n["input_tokens"] + 1.25 * n["cache_creation_input_tokens"] + .75 * hour + read * n["cache_read_input_tokens"]) * into + n["output_tokens"] * out) / 1e6


def guess(d):
    """About how many tokens go in, rather too many. A picture is long as text and short for the model."""
    pictures, todo = [], [d["messages"], d.get("system")]
    while todo:
        x = todo.pop()
        if isinstance(x, list):
            todo += x
        elif isinstance(x, dict):
            source = x.get("source")
            if isinstance(source, dict) and source.get("type") == "base64":
                pictures.append(len(str(source.get("data") or "")))
            todo.append(x.get("content"))
    return (len(json.dumps(d, ensure_ascii=False)) - sum(pictures)) // 3 + 5000 * len(pictures)


class Question:
    """What one question may cost, what it has cost, and what is held back for the requests that are on their way."""

    def __init__(self, most):
        self.most, self.usd, self.held, self.jobs, self.over = most, 0.0, 0.0, set(), False


class Meter:
    """Reads along in an answer, and knows what it used."""

    def __init__(self):
        self.used, self.rest, self.whole = {}, b"", False

    def take(self, piece):
        *lines, self.rest = (self.rest + piece).split(b"\n")
        for line in lines:
            if line.startswith(b"data:") and b'"usage"' in line:
                self.read(line[5:])

    def read(self, raw):
        try:
            d = json.loads(raw)
        except ValueError:
            return
        if not isinstance(d, dict):
            return
        used = (d.get("message") or {}).get("usage") if d.get("type") == "message_start" else d.get("usage") if d.get("type") in ("message_delta", "message") else None
        if isinstance(used, dict):
            self.used.update({k: v for k, v in used.items() if v is not None})
            self.whole = d["type"] != "message_start"


class Relay:
    def __init__(self, key, models, up=UP, clock=time.monotonic):
        self.key, self.models, self.up, self.http, self.clock = key, set(models), up, None, clock

    async def start(self):
        self.http = ClientSession(timeout=ClientTimeout(total=None, connect=30, sock_read=600), connector=TCPConnector(limit=40))

    async def answer(self, request, q):
        raw = await request.read()
        try:
            d = check(raw, self.models)
        except Refused as e:
            log.warning("Refused %s", e)
            return self.no(400, "invalid_request_error", "This request is not allowed here (%s)." % e)
        key = self.key()
        if not key:
            return self.no(401, "authentication_error", "There is no API key yet.")
        if len(q.jobs) >= AT_ONCE:
            return self.no(429, "rate_limit_error", "Too many requests at once.")
        # What this request can cost at the very most is held back, and the answer may only be as long as there is money for.
        into, held, free = 0.0, 0.0, request.path == COUNT
        if not free:
            price, asked = PRICES.get(d["model"], DEAREST)[1] / 1e6 * (5 if d["model"] == SMALL else 1), d.get("max_tokens")
            if isinstance(asked, bool) or not isinstance(asked, int) or asked < 1:
                return self.no(400, "invalid_request_error", "This request is not allowed here (no max_tokens).")
            into = cost(d["model"], {"cache_creation_input_tokens": guess(d)})
            room = int((q.most - q.usd - q.held - into) / price)
            if room < min(asked, 1000):
                if q.held:
                    return self.no(429, "rate_limit_error", "Too many requests at once.")
                q.over = True
                return self.no(400, "invalid_request_error", "The limit for one question is reached.")
            d["max_tokens"] = min(asked, room)
            held = into + d["max_tokens"] * price
        job, meter, began, paid, out = asyncio.current_task(), Meter(), self.clock(), held, None
        q.held += held
        q.jobs.add(job)
        betas = [b for b in (x.strip() for x in request.headers.get("anthropic-beta", "").split(",")) if b in BETAS]
        headers = dict({k: request.headers[k] for k in PASS_IN if k in request.headers}, **{"x-api-key": key, "accept-encoding": "identity", "content-type": "application/json"}, **({"anthropic-beta": ",".join(betas)} if betas else {}))
        try:
            # What is sent is what was checked, written anew: the same text can be read in two ways.
            async with self.http.post(self.up + request.path, params={"beta": "true"} if request.query.get("beta") == "true" else {}, data=json.dumps(d).encode(), headers=headers, allow_redirects=False) as r:
                if r.status >= 400:
                    log.warning("The model answered with %d, request %s", r.status, r.headers.get("request-id"))
                    paid = 0
                stream = "event-stream" in r.headers.get("content-type", "")
                out = web.StreamResponse(status=r.status, headers={k: r.headers[k] for k in PASS_OUT if k in r.headers})
                await out.prepare(request)
                if stream:
                    async for piece in r.content.iter_any():
                        meter.take(piece)
                        await out.write(piece)
                else:
                    whole = await r.read()
                    meter.read(whole)
                    await out.write(whole)
                await out.write_eof()
                return out
        except ClientConnectorError as e:
            paid = 0
            log.warning("The model cannot be reached: %s", type(e).__name__)
            return self.no(502, "api_error", "The model cannot be reached.")
        except (ClientError, asyncio.TimeoutError) as e:
            log.warning("The model stopped answering: %s", type(e).__name__)
            if out is not None and out.prepared:
                out.force_close()               # it has begun, so all we can do is end it
                return out
            return self.no(502, "api_error", "The model cannot be reached.")
        finally:
            q.jobs.discard(job)
            q.held -= held
            if paid and meter.whole:
                paid = cost(d["model"], meter.used)
            elif paid:                          # cut off: what went in, and as much as can have come out in that time
                most = min(d["max_tokens"], int((self.clock() - began) * FASTEST))
                paid = min(held, (cost(d["model"], dict(meter.used, output_tokens=0)) if meter.used else into) + most * price)
            q.usd += paid

    @staticmethod
    def no(status, kind, text):
        return web.json_response({"type": "error", "error": {"type": kind, "message": text}}, status=status)

    def app(self, q):
        a = web.Application(client_max_size=40 << 20)

        async def answer(request):
            return await self.answer(request, q)
        for p in (ASK, COUNT):
            a.router.add_post(p, answer)
        return a


class Desk:
    """Where the runner opens a socket for a question, and learns in the end what it has cost. Nothing in a sandbox can reach this."""

    def __init__(self, relay, folder, most, share=lambda path: None):
        self.relay, self.folder, self.most, self.share = relay, folder, float(most), share

    async def connection(self, reader, writer):
        """One connection for each question. The question is over when the runner says something again, or is gone."""
        site, path, q = None, self.folder / (secrets.token_hex(8) + ".sock"), None
        try:
            asked = json.loads(await asyncio.wait_for(reader.readline(), 30))
            q = Question(min(self.most, max(0.0, float(asked["usd"]))))
            site = web.AppRunner(self.relay.app(q), access_log=None, shutdown_timeout=.1)
            await site.setup()
            await web.UnixSite(site, str(path)).start()
            self.share(path)
            writer.write(json.dumps({"socket": str(path)}).encode() + b"\n")
            await writer.drain()
            await reader.read(1)
            await self.end(site, q)
            site = None
            writer.write(json.dumps({"usd": round(q.usd, 6), "over": q.over}).encode() + b"\n")
            await writer.drain()
        except (ValueError, TypeError, KeyError, asyncio.TimeoutError, ConnectionError):
            pass
        finally:
            if site:
                await self.end(site, q)
            if q:
                log.info("A question has cost $%.4f", q.usd)
            path.exists() and path.unlink()
            writer.close()

    @staticmethod
    async def end(site, q):
        """Closes the socket, ends what is on its way, and waits until that is counted."""
        for job in list(q.jobs):
            job.cancel()
        if q.jobs:
            await asyncio.wait(list(q.jobs), timeout=5)
        await site.cleanup()


def key_file():
    """Where systemd puts the key for this service alone."""
    folder = os.environ.get("CREDENTIALS_DIRECTORY")

    def read():
        try:
            return (Path(folder) / "anthropic").read_text().strip() if folder else ""
        except OSError:
            return ""
    return read


async def serve(c, share, key=None, up=UP):
    """Starts everything, and returns how to stop it."""
    here = c["run"] / "aipm-relay"
    folder, path = here / "open", here / "relay.sock"
    folder.mkdir(exist_ok=True)
    folder.chmod(0o755)
    for x in list(folder.glob("*.sock")) + [path]:
        x.exists() and x.unlink()
    relay = Relay(key or key_file(), {c["model"], SMALL}, up)
    await relay.start()
    server = await asyncio.start_unix_server(Desk(relay, folder, c["question_usd"], share).connection, str(path))
    share(path)
    log.info("Passing on requests for %s", c["model"])

    async def stop():
        server.close()
        await relay.http.close()
    return stop
