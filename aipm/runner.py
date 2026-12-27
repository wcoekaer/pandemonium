"""Answers questions, each in a sandbox of its own.

In the sandbox there is the system (read-only), the projects this person may see (read-only), a work folder, and a socket to the relay.
There is no network, no other project, no other person, no key, and no way to become somebody else. What Claude is told not to do is in
guide.md; what it cannot do is decided here.

All that a sandbox can write is on /scratch. When that is full, no question can be answered, but nobody else's list or result is touched.
"""

import asyncio
import base64
import hashlib
import json
import logging
import os
import re
import resource
import shutil
import stat
import time
from pathlib import Path

from . import keeper

log = logging.getLogger("aipm.run")
IDENT = re.compile(r"[0-9a-f]{12,32}\Z")
UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\Z")
TOOLS = "Bash,Read,Grep,Glob,Write,Edit"
MOST_FILES, MOST_BYTES, ROOM = 40, 100 << 20, 5 << 30
KEPT = 3 << 30                              # what one conversation may leave behind
PROCESSES = 600                             # and how many it may have at once
KINDS = {".pdf", ".html", ".docx", ".pptx", ".xlsx", ".csv", ".md", ".txt", ".png", ".jpg", ".jpeg", ".svg", ".webp", ".json", ".zip"}


OVER = "It reached the limit for one question."


class Trouble(Exception):
    pass


def sandbox(c, projects, work, home, relay=None):
    """The command that starts a program in a sandbox. `projects` are pairs of a name and a folder."""
    out = ["bwrap", "--unshare-all", "--unshare-user", "--disable-userns", "--uid", "1000", "--gid", "1000", "--die-with-parent", "--new-session", "--cap-drop", "ALL", "--hostname", "ai-pm", "--clearenv",
           "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/sbin", "/sbin", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
           "--proc", "/proc", "--dev", "/dev", "--size", str(2 << 30), "--tmpfs", "/tmp", "--dir", "/etc", "--dir", "/projects"]
    for x in ("ld.so.cache", "ld.so.conf", "ld.so.conf.d", "fonts", "alternatives", "crypto-policies", "pki/tls/openssl.cnf", "pki/tls/openssl.d", "localtime", "mime.types", "chromium", "ImageMagick-7"):
        out += ["--ro-bind-try", "/etc/" + x, "/etc/" + x]
    out += ["--ro-bind", str(c["home"] / "sandbox"), "/opt/aipm", "--ro-bind", str(c["home"] / "sandbox" / "passwd"), "/etc/passwd", "--bind", str(home), "/home/you", "--bind", str(work), "/work"]
    for name, folder in projects:
        out += ["--ro-bind", str(folder), "/projects/" + name]
    if relay:
        out += ["--ro-bind", str(relay), "/run/relay.sock"]
    out += ["--remount-ro", "/", "--chdir", "/work"]
    for k, v in {"HOME": "/home/you", "USER": "pm", "LANG": "C.UTF-8", "PATH": "/opt/aipm/bin:/usr/bin:/usr/sbin", "PYTHONPATH": "/opt/aipm/py", "PYTHONDONTWRITEBYTECODE": "1", "TMPDIR": "/tmp", "SHELL": "/bin/bash"}.items():
        out += ["--setenv", k, v]
    return out


CLAUDE = {"ANTHROPIC_BASE_URL": "http://127.0.0.1:8000", "ANTHROPIC_API_KEY": "the-relay-has-it", "CLAUDE_CONFIG_DIR": "/home/you/.claude", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "DISABLE_AUTOUPDATER": "1",
          "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1", "CLAUDE_CODE_AUTO_COMPACT_WINDOW": "200000", "ANTHROPIC_DEFAULT_HAIKU_MODEL": "claude-haiku-5-5", "BASH_DEFAULT_TIMEOUT_MS": "120000", "BASH_MAX_TIMEOUT_MS": "300000"}


def command(c, session, known, budget):
    """How Claude Code is started in there. Rules, hooks and tool servers that somebody left in a repository do not count."""
    return ["/opt/aipm/bin/start", "claude", "-p", "--model", c["model"], "--effort", c["effort"], "--output-format", "stream-json", "--verbose", "--include-partial-messages",
            "--setting-sources", "", "--strict-mcp-config", "--disable-slash-commands", "--no-chrome", "--tools", TOOLS, "--permission-mode", "bypassPermissions", "--add-dir", "/projects",
            "--append-system-prompt-file", "/opt/aipm/guide.md", "--max-budget-usd", "%.2f" % budget, "--resume" if known else "--session-id", session]


def small(x, most=160):
    x = " ".join(str(x or "").split())
    return x if len(x) <= most else x[:most - 1] + "…"


def place(path):
    """A path as people should read it: the project and what is in it."""
    path = str(path or "")
    return path[len("/projects/"):] if path.startswith("/projects/") else path[len("/work/"):] if path.startswith("/work/") else path


def step(name, d):
    """What Claude does right now, in a few words, and in which projects."""
    d = d if isinstance(d, dict) else {}
    where = list(dict.fromkeys(re.findall(r"/projects/([A-Za-z0-9][A-Za-z0-9._-]*)", " ".join(str(d.get(k) or "") for k in ("file_path", "path", "pattern", "command"))[:4000])))[:8]
    return dict(words(name, d), **({"in": where} if where else {}))


def words(name, d):
    if name == "Read":
        return {"icon": "read", "text": small(place(d.get("file_path")))}
    if name in ("Grep", "Glob"):
        return {"icon": "search", "text": small("%s in %s" % (d.get("pattern"), place(d.get("path")) or "the projects"))}
    if name in ("Write", "Edit"):
        return {"icon": "write", "text": small(place(d.get("file_path")))}
    if name == "Bash":
        return {"icon": "run", "text": small(d.get("description") or d.get("command"))}
    if name == "TodoWrite":
        return {"icon": "plan", "text": small(next((t.get("activeForm") or t.get("content") for t in d.get("todos") or [] if isinstance(t, dict) and t.get("status") == "in_progress"), "Planning"))}
    return {"icon": "run", "text": small(name)}


def told(line):
    """One line of Claude Code's output, as what we pass on. Only the main conversation counts, not its helpers."""
    try:
        d = json.loads(line)
    except ValueError:
        return []
    if not isinstance(d, dict) or d.get("parent_tool_use_id"):
        return []
    if d.get("type") == "stream_event":
        e = d.get("event") or {}
        if e.get("type") == "content_block_start":
            kind = (e.get("content_block") or {}).get("type")
            return [{"begin": kind}] if kind in ("text", "thinking") else []
        if e.get("type") == "content_block_delta":
            x = e.get("delta") or {}
            return [{"say": x["text"]}] if x.get("type") == "text_delta" and x.get("text") else [{"think": x["thinking"]}] if x.get("type") == "thinking_delta" and x.get("thinking") else []
    if d.get("type") == "assistant":
        return [{"step": step(b.get("name"), b.get("input"))} for b in (d.get("message") or {}).get("content") or [] if isinstance(b, dict) and b.get("type") == "tool_use"]
    if d.get("type") == "result":
        kind = str(d.get("subtype") or "")
        why = "" if kind == "success" and not d.get("is_error") else OVER if "budget" in kind else small(d.get("result") or kind or "It ended early.", 300)
        return [{"result": {"error": why}}]          # what it cost, the relay knows better
    return []


def collect(work, sent):
    """The files that are new or changed in work/out, without ever following a link: the sandbox can make one that leads to what it may not see."""
    try:
        folder = os.open(str(work / "out"), os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except OSError:
        return
    try:
        for name in sorted(os.listdir(folder))[:500]:
            if name.startswith(".") or os.path.splitext(name)[1].lower() not in KINDS or not name.isprintable() or len(name.encode("utf-8", "replace")) > 180 or len(sent) >= MOST_FILES:
                continue
            raw = plain(folder, name)
            if raw is None or not raw:
                continue
            mark = hashlib.sha256(raw).hexdigest()
            if sent.get(name) == mark:
                continue
            sent[name] = mark
            thumb = None
            try:
                thumbs = os.open(".thumbs", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=folder)
                try:
                    thumb = plain(thumbs, name + ".png", 3 << 20)
                finally:
                    os.close(thumbs)
            except OSError:
                pass
            yield name, raw, thumb
    finally:
        os.close(folder)


def plain(folder, name, most=MOST_BYTES):
    """The content of an ordinary file, or None for anything else."""
    try:
        f = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    except OSError:
        return None
    try:
        s = os.fstat(f)
        if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1 or s.st_size > most:
            return None
        with open(f, "rb", closefd=False) as whole:
            return whole.read(most)
    finally:
        os.close(f)


BARE = {"PATH": "/usr/bin:/bin"}                # what the sandbox itself is started with: somebody inside can read it


def limits(group=None):
    """What counts for everything in one sandbox. It runs in the new process, before the sandbox is there."""
    def work():
        if group:
            (group / "cgroup.procs").write_text("0")
        resource.setrlimit(resource.RLIMIT_FSIZE, (2 << 30, 2 << 30))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        resource.setrlimit(resource.RLIMIT_NOFILE, (8192, 8192))
    return work


class Groups:
    """The kernel counts memory and processes for each question apart, so that one of them cannot take what the others need.
    systemd hands us a branch for that (Delegate in aipm-run.service). Without it, the limits for the whole service still hold."""

    def __init__(self, root=Path("/sys/fs/cgroup")):
        self.top = None
        try:
            mine = root / Path("/proc/self/cgroup").read_text().split("::", 1)[1].strip().lstrip("/")
            if mine.name == "service":
                (mine.parent / "cgroup.subtree_control").write_text("+memory +pids")
                self.top = mine.parent
        except (OSError, IndexError) as e:
            log.warning("Questions share their limits: %s", e)

    def open(self, name):
        if not self.top:
            return None
        group = self.top / ("q-" + name)
        try:
            group.mkdir(exist_ok=True)
            most = (self.top / "memory.max").read_text().strip()
            most.isdigit() and (group / "memory.max").write_text(str(int(most) * 6 // 10))
            (group / "pids.max").write_text(str(PROCESSES))
        except OSError as e:
            log.warning("A question has no limits of its own: %s", e)
            return None
        return group

    @staticmethod
    async def close(group):
        if group:
            for _ in range(50):
                try:
                    (group / "cgroup.kill").write_text("1")
                    group.rmdir()
                    return
                except FileNotFoundError:
                    return
                except OSError:
                    await asyncio.sleep(.1)
            log.warning("Something of a question is still running")


class Bill:
    """What a question may cost and has cost. The relay counts it, where nothing in the sandbox can reach. If it cannot say, everything counts as spent."""

    def __init__(self, usd):
        self.usd, self.socket, self.line, self.closed = usd, None, None, False

    async def open(self, path):
        try:
            self.line = await asyncio.wait_for(asyncio.open_unix_connection(str(path)), 10)
            self.line[1].write(json.dumps({"usd": self.usd}).encode() + b"\n")
            self.socket = Path(json.loads(await asyncio.wait_for(self.line[0].readline(), 10))["socket"])
        except (OSError, ValueError, KeyError, asyncio.TimeoutError):
            raise Trouble("The part that reaches the model is not running. Tell whoever runs this.")
        return self

    async def close(self):
        if self.closed or not self.line:
            return {}
        got = {"usd": self.usd}
        try:
            self.line[1].write(b"\n")
            d = json.loads(await asyncio.wait_for(self.line[0].readline(), 15))
            got = dict({"usd": float(d["usd"])}, **({"error": OVER} if d.get("over") else {}))
        except (OSError, ValueError, KeyError, TypeError, asyncio.TimeoutError):
            log.warning("The relay did not say what a question has cost")
        self.closed = True
        self.line[1].close()
        return got


def trim(*folders):
    """Empties what has become too large. The results have been handed over by then."""
    for folder in folders:
        size = 0
        for where, _, names in os.walk(folder):
            for n in names:
                try:
                    size += os.lstat(os.path.join(where, n)).st_blocks * 512
                except OSError:
                    pass
        if size > KEPT:
            log.warning("A conversation left %d MB behind, which are removed", size >> 20)
            shutil.rmtree(folder, ignore_errors=True)


class Runner:
    def __init__(self, c, wrap=sandbox, start=command, groups=None):
        self.c, self.wrap, self.start, self.groups = c, wrap, start, groups or Groups()
        self.places = asyncio.Semaphore(int(c["at_once"]))
        self.busy = set()

    def folders(self, d):
        """Checks a request, and makes the folders for it. Nothing in it is taken as a path."""
        person, talk, session = (str(d.get(k) or "") for k in ("person", "talk", "session"))
        if not IDENT.match(person) or not IDENT.match(talk) or not UUID.match(session) or not isinstance(d.get("text"), str) or not d["text"].strip():
            raise Trouble("The request was not complete.")
        projects = [(n, keeper.newest(self.c, n)) for n in d.get("projects") or [] if isinstance(n, str)]
        projects = [(n, p) for n, p in projects if p]
        if not projects:
            raise Trouble("None of your projects has arrived here yet.")
        work, home = (self.c["scratch"] / x / person / talk for x in ("work", "home"))
        for x in (work / "out", home / "home"):
            x.mkdir(parents=True, exist_ok=True, mode=0o700)
        return projects, work, home, session

    async def turn(self, d, tell):
        """Answers one question, and returns how it ended. Also when it is stopped: it has cost something all the same."""
        began, got, bill = time.monotonic(), {"usd": 0, "error": "It was stopped."}, None
        session = str(d.get("session") or "")
        if session in self.busy:
            return {"usd": 0, "error": "It is still busy with your last question.", "seconds": 0}
        self.busy.add(session)
        try:
            projects, work, home, session = self.folders(d)
            if self.places.locked():
                await tell({"wait": True})
            async with self.places:
                if shutil.disk_usage(self.c["scratch"]).free < ROOM:
                    raise Trouble("There is no room for new work. Tell whoever runs this.")
                bill = await Bill(max(0, min(float(d.get("budget") or 0), float(self.c["question_usd"])))).open(self.c["run"] / "aipm-relay" / "relay.sock")
                group = self.groups.open(str(d["talk"]))
                try:
                    end = await self.claude(d, projects, work, home, session, tell, bill, group)
                    got = dict(end, **await bill.close())
                    await self.finish(projects, work, home, group)
                    known = home / "sent.json"
                    try:
                        sent = json.loads(known.read_text())
                    except (OSError, ValueError):
                        sent = {}
                    for name, raw, thumb in collect(work, sent):
                        await tell({"file": {"name": name, "size": len(raw), "data": base64.b64encode(raw).decode(), "thumb": base64.b64encode(thumb).decode() if thumb else ""}})
                    known.write_text(json.dumps(sent))
                finally:
                    await self.groups.close(group)
                    await asyncio.get_running_loop().run_in_executor(None, trim, work, home / "home")
        except asyncio.CancelledError:
            pass
        except Trouble as e:
            got["error"] = str(e)
        except ConnectionError:
            pass
        except Exception:
            log.exception("A question failed")
            got["error"] = "Something went wrong here. Tell whoever runs this."
        finally:
            self.busy.discard(session)
        if bill:
            end = await bill.close()
            got.update({k: v for k, v in end.items() if k == "usd"})
        return dict(got, seconds=round(time.monotonic() - began))

    async def claude(self, d, projects, work, home, session, tell, bill, group):
        known = any((home / "home").glob(".claude/projects/*/%s.jsonl" % session))
        args = self.wrap(self.c, projects, work, home / "home", bill.socket)
        for k, v in CLAUDE.items():
            args += ["--setenv", k, v]
        got = {"error": "It ended early. Try again."}
        with open(home / "errors.log", "wb") as errors:
            p = await asyncio.create_subprocess_exec(*args, "--", *self.start(self.c, session, known, bill.usd),
                                                     stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=errors, limit=64 << 20, env=BARE, start_new_session=True, preexec_fn=limits(group))

            async def room():
                while shutil.disk_usage(self.c["scratch"]).free > ROOM // 2:
                    await asyncio.sleep(3)
                got["error"] = "It was stopped, because there is no more room here. Tell whoever runs this."
                p.kill()
            guard = asyncio.ensure_future(room())
            try:
                async def talk():
                    p.stdin.write(d["text"].encode())
                    await p.stdin.drain()
                    p.stdin.close()
                    while True:
                        line = await p.stdout.readline()
                        if not line:
                            return
                        for x in told(line):
                            if "result" in x:
                                got.update(x["result"])
                            else:
                                await tell(x)
                await asyncio.wait_for(talk(), float(self.c["minutes"]) * 60)
                await asyncio.wait_for(p.wait(), 20)
            except asyncio.TimeoutError:
                got["error"] = "It took longer than %d minutes, so it was stopped." % self.c["minutes"]
            finally:
                guard.cancel()
                await self.end(p)
        return got

    async def finish(self, projects, work, home, group=None):
        """Makes each page one whole file, and small pictures of the results. In a sandbox too: they are made from what Claude wrote."""
        try:
            p = await asyncio.create_subprocess_exec(*self.wrap(self.c, projects, work, home / "home"), "--", "/usr/bin/python3", "/opt/aipm/bin/finish",
                                                     stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, env=BARE, start_new_session=True, preexec_fn=limits(group))
        except OSError:
            return
        try:
            await asyncio.wait_for(p.wait(), 120)
        except asyncio.TimeoutError:
            log.warning("The results could not be finished in time")
        finally:
            await self.end(p)

    @staticmethod
    async def end(p):
        """Ends the sandbox and everything in it: when its first process is gone, so are the others."""
        if p.returncode is None:
            try:
                p.kill()
            except ProcessLookupError:
                pass
            await p.wait()

    async def forget(self, d):
        """Removes the folders of one conversation, or of a person."""
        person, talk = str(d.get("person") or ""), str(d.get("talk") or "")
        if not IDENT.match(person) or talk and not IDENT.match(talk):
            raise Trouble("The request was not complete.")
        for root in (self.c["scratch"] / "work", self.c["scratch"] / "home"):
            await asyncio.get_running_loop().run_in_executor(None, lambda x=root / person / talk: shutil.rmtree(x, ignore_errors=True))

    async def connection(self, reader, writer):
        """One request for each connection."""
        async def tell(x):
            writer.write(json.dumps(x, ensure_ascii=False).encode() + b"\n")
            await writer.drain()
        try:
            d = json.loads(await asyncio.wait_for(reader.readline(), 30))
            if d.get("do") == "forget":
                await self.forget(d)
            elif d.get("do") == "turn":
                # Anything the other side says now, or its going away, ends the work. What it has cost is told in any case.
                job, gone = asyncio.ensure_future(self.turn(d, tell)), asyncio.ensure_future(reader.read(1))
                await asyncio.wait({job, gone}, return_when=asyncio.FIRST_COMPLETED)
                gone.cancel()
                job.done() or job.cancel()
                await tell({"done": await job})
        except (Trouble, ValueError, AttributeError, asyncio.TimeoutError, ConnectionError):
            pass
        finally:
            writer.close()

    async def tidy(self):
        """Work folders that nobody has touched for a month. The results are kept elsewhere."""
        while True:
            root = self.c["scratch"] / "work"
            for x in list(root.glob("*/*")) if root.is_dir() else []:
                try:
                    if time.time() - (x / "out").stat().st_mtime > 30 * 86400:
                        shutil.rmtree(x, ignore_errors=True)
                except OSError:
                    pass
            await asyncio.sleep(86400)
