"""Gives a session tools that Pandemonium answers.

A small MCP server runs next to the session and hands every call to us through a Unix socket; we pass it to the hub.
Each session has a ticket: files in a folder that only you can read, with a secret that says which session is calling.
"""

import asyncio
import json
import os
import re
import shlex
import secrets
import sys
import time

from . import text as T
from .mux import Refused

SERVER = r'''"""Tools from Pandemonium, for one session."""
import json,os,socket,sys,time
ticket=json.load(open(sys.argv[1]))
def out(m): sys.stdout.write(json.dumps(m)+"\n");sys.stdout.flush()
def call(name,given):
    end=time.time()+60
    while True:
        s=socket.socket(socket.AF_UNIX)
        try: s.connect(ticket["socket"]);break
        except OSError:
            s.close()
            if time.time()>end: return "Pandemonium cannot be reached right now. Try again in a few minutes.",True
            time.sleep(2)
    try:
        s.sendall((json.dumps({"secret":ticket["secret"],"tool":name,"given":given})+"\n").encode())
        f=s.makefile("rb");line=f.readline()
        if not line: return "The connection to Pandemonium was lost. Check what has changed, then try again.",True
        d=json.loads(line);return d.get("error") or d.get("ok") or "Done.","error" in d
    except (OSError,ValueError): return "The connection to Pandemonium was lost. Check what has changed, then try again.",True
    finally: s.close()
for line in sys.stdin:
    try: d=json.loads(line)
    except ValueError: continue
    m,i=d.get("method"),d.get("id")
    if i is None: continue
    p=d.get("params") or {}
    if m=="initialize": r={"protocolVersion":p.get("protocolVersion") or "2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"pandemonium","version":"1"}}
    elif m=="tools/list": r={"tools":ticket["tools"]}
    elif m=="tools/call":
        text,bad=call(p.get("name"),p.get("arguments") or {});r={"content":[{"type":"text","text":text}],"isError":bad}
    elif m=="ping": r={}
    else: out({"jsonrpc":"2.0","id":i,"error":{"code":-32601,"message":"Not known"}});continue
    out({"jsonrpc":"2.0","id":i,"result":r})
'''


# Runs before every command of a session that may only read. What git gets is decided by the shell: a pattern becomes whatever files are called, also --output=x.
GUARD = r'''"""Lets only git diff, log, show and status through, when no shell can read anything else in them."""
import json,re,sys
try: c=json.load(sys.stdin)["tool_input"]["command"].strip(" ")
except Exception: c=""
if re.match(r"git (?:diff|log|show|status)(?: +[\w@.,:/%+-][\w@.,:/%+~^=-]*)*\Z",c) and not re.search(r" --(?:ou|no-i)|^git diff .*(?: /|(?: |/)\.\.(?:[/ ]|\Z))",c+" "): sys.exit(0)
sys.exit("Only git diff, log, show and status run here, written plainly: one command, without quotes, patterns, pipes or redirects, and files named from this folder. Read files with your other tools.")
'''
ONLY = ["--setting-sources", "", "--strict-mcp-config", "--tools", "Bash,Read,Grep,Glob"]        # none of your own rules, tools and hooks: they may allow more


def reads(how):
    """Whether these limits are those of an agent that may only read: a pathfinder, a reviewer, the lead of a mission."""
    return "Read" in ((how or {}).get("allow") or ())


class Desk:
    def __init__(self, home, hub="0", send=lambda m: None):
        self.folder, self.hub, self.send = os.path.join(home, ".cache", "pandemonium"), re.sub(r"\W", "", str(hub)), send
        self.socket = os.path.join(self.folder, "desk-%s.sock" % self.hub)
        self.waiting_file = os.path.join(self.folder, "first-%s.json" % self.hub)
        self.closed_file = os.path.join(self.folder, "closed-codex.json")
        self.waiting, self.count, self.server, self.read = {}, 0, None, {}

    def private(self, *more):
        path = os.path.join(self.folder, *more)
        os.makedirs(path, mode=0o700, exist_ok=True)
        os.chmod(self.folder, 0o700)
        return path

    @staticmethod
    def write(path, text, mode=0o600):
        with open(os.open(path + ".new", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode), "w") as f:
            f.write(text)
        os.replace(path + ".new", path)

    async def run(self):
        self.private()
        if os.path.exists(self.socket):
            os.unlink(self.socket)
        old = os.umask(0o177)
        try:
            self.server = await asyncio.start_unix_server(self.take, self.socket, limit=4 << 20)
        finally:
            os.umask(old)

    def ticket(self, tools, how=None):
        """A new ticket. `how` is kept with it, so that a session that is opened again gets the same limits."""
        name = secrets.token_hex(8)
        self.write(os.path.join(self.private(), "tools.py"), SERVER)
        path = os.path.join(self.private("tickets"), name)
        self.write(path + ".json", json.dumps({"socket": self.socket, "secret": secrets.token_urlsafe(24), "tools": tools, "session": "", "how": how or {}, "hub": self.hub, "at": int(time.time())}))
        self.write(path + ".mcp.json", json.dumps({"mcpServers": {"pandemonium": self.program(name)}}))
        return name

    def program(self, name):
        return {"command": sys.executable or "python3", "args": [os.path.join(self.folder, "tools.py"), os.path.join(self.folder, "tickets", name + ".json")]}

    def bind(self, name, sid):
        path = os.path.join(self.folder, "tickets", name + ".json")
        self.write(path, json.dumps(dict(T.load(path), session=sid)))

    def tickets(self):
        folder = os.path.join(self.folder, "tickets")
        for n in os.listdir(folder) if os.path.isdir(folder) else ():
            if n.endswith(".json") and not n.endswith(".mcp.json"):
                d = T.load(os.path.join(folder, n))
                if d.get("hub") == self.hub:
                    yield n[:-5], d

    def of(self, sid):
        """The ticket of a session, or (None, {})."""
        return max(((n, d) for n, d in self.tickets() if d.get("session") == sid), key=lambda x: x[1].get("at", 0), default=(None, {}))

    def claude(self, name, tools):
        """What to add to the command that starts Claude."""
        return ["--mcp-config", os.path.join(self.folder, "tickets", name + ".mcp.json"), "--allowedTools"] + ["mcp__pandemonium__" + t["name"] for t in tools]

    def codex(self, name):
        """The setting that gives a Codex thread the tools."""
        return {"mcp_servers": {"pandemonium": dict(self.program(name), default_tools_approval_mode="approve", tool_timeout_sec=900)}}

    def listen(self, window, guard=False):
        """What to add to the command that starts Claude, so that it writes down exactly what it asks permission for. It answers nothing."""
        path = os.path.join(self.private("asks"), window + ".jsonl")
        try:
            os.unlink(path)
        except OSError:
            pass
        hook = {"type": "command", "timeout": 5, "command": "umask 077; { cat; echo; } >> %s; exit 0" % shlex.quote(path)}
        before = [{"matcher": "AskUserQuestion", "hooks": [hook]}]
        if guard:
            self.write(os.path.join(self.private(), "guard.py"), GUARD)
            before.append({"matcher": "Bash", "hooks": [{"type": "command", "timeout": 20, "command": "%s %s || exit 2" % (shlex.quote(sys.executable or "python3"), shlex.quote(os.path.join(self.folder, "guard.py")))}]})
        return ["--settings", json.dumps({"hooks": {"PermissionRequest": [{"matcher": "Bash", "hooks": [hook]}], "PreToolUse": before}})]

    def asked(self, window, most=8 << 20):
        """All that a session asked permission for, the newest last: (tool, what it was given, where its note stands in the file, the folder it was in).
        None when a part of the file cannot be read, is being written, or is too much: then nobody can say what a question is about."""
        path = os.path.join(self.folder, "asks", os.path.basename(window) + ".jsonl")
        try:
            st = os.stat(path)
            old = self.read.get(path)
            if old and old[0] == (st.st_ino, st.st_size, st.st_mtime_ns):
                return old[1]
            with open(path, "rb") as f:
                text = f.read(most + 1).decode("utf-8", "replace")
        except OSError:
            return []
        out, at, one = [], 0, json.JSONDecoder()
        while out is not None:
            at = next((i for i in range(at, len(text)) if not text[i].isspace()), None)
            if at is None:
                break
            try:                                            # two programs that write at once may leave two notes in one line
                d, end = one.raw_decode(text, at)
                out.append((d["tool_name"], d["tool_input"], at, str(d.get("cwd") or "")))
                at = end
            except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
                out = None
        if st.st_size > most:
            out = None
        self.read[path] = ((st.st_ino, st.st_size, st.st_mtime_ns), out)
        return out

    def tidy(self, days=30):
        folder = os.path.join(self.folder, "asks")
        for n in os.listdir(folder) if os.path.isdir(folder) else ():
            path = os.path.join(folder, n)
            try:
                if time.time() - os.path.getmtime(path) > 2 * 86400:
                    os.unlink(path)
            except OSError:
                pass
        for n, d in list(self.tickets()):
            if time.time() - d.get("at", 0) > days * 86400:
                for end in (".json", ".mcp.json"):
                    try:
                        os.unlink(os.path.join(self.folder, "tickets", n + end))
                    except OSError:
                        pass

    async def take(self, reader, writer):
        """One call from a session."""
        try:
            d = json.loads(await asyncio.wait_for(reader.readline(), 20))
            secret = str(d.get("secret") or "")
            ticket = next((t for _, t in self.tickets() if secret and secrets.compare_digest(t["secret"], secret)), None)
            if not ticket or d.get("tool") not in [t["name"] for t in ticket["tools"]]:
                answer = {"error": "This session may not do that."}
            else:
                self.count += 1
                ident, f = self.count, asyncio.get_running_loop().create_future()
                self.waiting[ident] = f
                self.send({"call": ident, "session": ticket["session"], "tool": d["tool"], "given": d.get("given") if isinstance(d.get("given"), dict) else {}})
                gone = asyncio.ensure_future(reader.read(1))            # the session was stopped meanwhile
                try:
                    await asyncio.wait({f, gone}, timeout=890, return_when=asyncio.FIRST_COMPLETED)
                    answer = f.result() if f.done() else {"error": "No answer in time. Try again."}
                finally:
                    gone.cancel()
                    self.waiting.pop(ident, None)
            writer.write((json.dumps(answer) + "\n").encode())
            await writer.drain()
        except (ValueError, OSError, asyncio.TimeoutError, asyncio.LimitOverrunError):
            pass
        finally:
            writer.close()

    def reply(self, ident, ok=None, error=None):
        f = self.waiting.get(ident)
        if f and not f.done():
            f.set_result({"error": str(error)} if error else {"ok": str(ok or "Done.")})

    def close(self):
        if self.server:
            self.server.close()
            try:
                os.unlink(self.socket)
            except OSError:
                pass
