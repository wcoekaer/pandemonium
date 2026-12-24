"""Looks at a service that runs on this machine: is it there, does it answer, from which version was it built, and what came after that.

It only looks. It starts, stops and fetches nothing: how far a service is behind comes from what the repository here knows already.
"""

import asyncio
import http.client
import json
import mmap
import os
import re
import socket
import sys
import threading
import time
import urllib.parse

REVISION = re.compile(r"\b[0-9a-f]{7,40}\b")
KNOWN = {}                              # program -> (its date and size, the commit it was built from): a large file is read once


async def run(*command, seconds=15, cwd=None):
    """(whether it went well, what it printed)"""
    env = dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0", LC_ALL="C")
    try:
        p = await asyncio.create_subprocess_exec(*command, cwd=cwd, env=env, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    except OSError:
        return False, ""
    try:
        out, _ = await asyncio.wait_for(p.communicate(), seconds)
    except asyncio.TimeoutError:
        p.kill()
        await p.wait()
        return False, ""
    return p.returncode == 0, out.decode("utf-8", "replace").strip()


def built(path):
    """The commit a Go program was built from: Go writes it into the program."""
    path = os.path.realpath(os.path.expanduser(path))
    st = os.stat(path)
    mark = (st.st_mtime, st.st_size)
    if KNOWN.get(path, (None,))[0] != mark:
        with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as m:
            i = m.find(b"vcs.revision=")
            found = re.match(rb"[0-9a-f]{40}", m[i + 13:i + 53]) if i >= 0 else None
            KNOWN[path] = (mark, found.group(0).decode() if found else "")
    return KNOWN[path][1]


def fetch(url, seconds=8):
    """(status, the first part of the answer, why not). Straight to the address, without a proxy, and no further when it points elsewhere.
    The time counts for all of it, also when the answer comes in drops."""
    late, at = [], urllib.parse.urlsplit(url)
    try:
        conn = (http.client.HTTPSConnection if at.scheme == "https" else http.client.HTTPConnection)(at.hostname, at.port, timeout=seconds)
    except (ValueError, http.client.HTTPException):
        return 0, "", "That is not an address."

    def stop():
        late.append(True)
        try:
            conn.sock.shutdown(socket.SHUT_RDWR)
        except (OSError, AttributeError):
            pass
    clock = threading.Timer(seconds, stop)
    clock.daemon = True
    clock.start()
    try:
        conn.connect()
        if late:                                            # looking up its name took all the time
            raise OSError("timed out")
        conn.request("GET", (at.path or "/") + ("?" + at.query if at.query else ""), headers={"User-Agent": "pandemonium"})
        r = conn.getresponse()
        text = r.read(65536).decode("utf-8", "replace")
        return (0, "", "It took too long.") if late else (r.status, text if r.status < 400 else "", "")
    except (OSError, ValueError, AttributeError, http.client.HTTPException) as e:
        why = str(e)
        return 0, "", "It took too long." if late or "timed out" in why else "Nobody answers there." if "refused" in why else "It gives no proper answer." if isinstance(e, http.client.HTTPException) else why[:160]
    finally:
        clock.cancel()
        conn.close()


async def running(d):
    """What the system says about the unit: {"up", "since", "restarts", "why"}."""
    unit = d["unit"]
    if sys.platform == "darwin":
        ok, out = await run("launchctl", "print", "gui/%d/%s" % (os.getuid(), unit))
        pid = re.search(r"(?m)^\s*pid = (\d+)", out)
        if not pid:
            return {"up": False, "since": 0, "restarts": 0, "why": "It does not run." if ok else "There is no such service."}
        _, age = await run("ps", "-o", "etime=", "-p", pid.group(1))
        n = [int(x) for x in re.findall(r"\d+", age)][::-1]
        return {"up": True, "since": int(time.time() - sum(a * b for a, b in zip(n, (1, 60, 3600, 86400)))), "restarts": 0, "why": ""}
    ok, out = await run("systemctl", "show", unit, "-p", "LoadState", "-p", "ActiveState", "-p", "SubState", "-p", "NRestarts", "-p", "ActiveEnterTimestampMonotonic")
    v = dict(x.split("=", 1) for x in out.splitlines() if "=" in x)
    if v.get("LoadState") != "loaded":
        return {"up": False, "since": 0, "restarts": 0, "why": "There is no such service."}
    up, at = v.get("ActiveState") == "active", int(v.get("ActiveEnterTimestampMonotonic") or 0) / 1e6
    return {"up": up, "since": int(time.time() - time.clock_gettime(time.CLOCK_MONOTONIC) + at) if up and at else 0, "restarts": int(v.get("NRestarts") or 0),
            "why": "" if up else "It is %s." % " ".join(x for x in (v.get("ActiveState"), "(%s)" % v["SubState"] if v.get("SubState") else "") if x)}


async def version(d):
    """What runs: the text the service gives for its version, or the commit in it. Raises OSError and ValueError."""
    loop = asyncio.get_running_loop()
    if d.get("program"):
        return await loop.run_in_executor(None, built, d["program"])
    if d.get("file"):
        with open(os.path.expanduser(d["file"]), encoding="utf-8", errors="replace") as f:
            text = f.read(65536)
    elif d.get("link"):
        text = os.path.basename(os.path.realpath(os.path.expanduser(d["link"])))
    elif d.get("url"):
        _, text, _ = await loop.run_in_executor(None, fetch, d["url"])
    elif d.get("command"):
        _, text = await run("/bin/sh", "-c", d["command"], cwd=os.path.expanduser(d.get("repo") or "~"))
    else:
        return ""
    if d.get("key"):                        # a value in JSON, such as build.commit
        v = json.loads(text)
        for k in str(d["key"]).split("."):
            v = v[k] if isinstance(v, dict) else None
        text = str(v or "")
    return text.strip()[:400]


async def behind(d, rev):
    """How many commits came after `rev`: {"count", "list", "at": when the repository heard of the newest, "commit", "from"}; or {"why"}."""
    repo, branch = os.path.expanduser(d["repo"]), d.get("branch") or "main"
    where = ["--", d["path"]] if d.get("path") else []

    async def git(*a):
        return await run("git", "-C", repo, *a)
    ok, full = await git("rev-parse", "--verify", "--quiet", rev + "^{commit}")
    if not ok:
        return {"why": "This commit is not in the repository there."}
    best = None
    for name in ("refs/remotes/origin/" + branch, "refs/heads/" + branch):       # the newer one: what was pushed, or what is only here yet
        ok, n = await git("rev-list", "--count", full + ".." + name, *where)
        if ok and (best is None or int(n) > best[0]):
            best = (int(n), name)
    if best is None:
        return {"why": "There is no branch %s there." % branch}
    out = {"count": best[0], "commit": full[:9], "list": [], "branch": branch}
    if best[0]:
        _, text = await git("log", "--no-merges", "--format=%h%x09%ct%x09%s", "-n", "12", full + ".." + best[1], *where)
        out["list"] = [{"commit": c, "at": int(at), "text": s[:160]} for c, at, s in (x.split("\t", 2) for x in text.splitlines() if x.count("\t") >= 2)]
    ok, at = await git("show", "-s", "--format=%ct", full)
    out["from"] = int(at) if ok and at.isdigit() else 0
    try:
        out["at"] = int(os.stat(os.path.join(repo, ".git", "FETCH_HEAD")).st_mtime)
    except OSError:
        out["at"] = 0
    return out


async def one(d):
    out = {"id": d["id"], "at": int(time.time()), "run": None, "health": None, "version": "", "behind": None, "trouble": ""}
    try:
        if d.get("unit"):
            out["run"] = await running(d)
        if d.get("health"):
            began = time.monotonic()
            code, _, why = await asyncio.get_running_loop().run_in_executor(None, fetch, d["health"])
            out["health"] = {"ok": 200 <= code < 300, "code": code, "ms": round(1000 * (time.monotonic() - began)), "why": why}
        try:
            text = await version(d)
        except PermissionError:
            text, out["trouble"] = "", "I may not read which version this is."
        except (OSError, ValueError, KeyError):
            text, out["trouble"] = "", "I could not find out which version this is."
        rev = REVISION.search(text)
        out["version"] = text if len(text) <= 40 and not (rev and len(rev.group(0)) == len(text)) else rev.group(0)[:9] if rev else text[:40]
        if d.get("repo") and rev:
            out["behind"] = await behind(d, rev.group(0))
    except Exception as e:                              # one odd service must not hide the others
        out["trouble"] = "%s: %s" % (type(e).__name__, str(e)[:160])
    return out


async def look(services):
    """Four at a time, so that looking does not weigh on the machine."""
    gate = asyncio.Semaphore(4)

    async def careful(d):
        async with gate:
            return await one(d)
    return await asyncio.gather(*[careful(d) for d in services[:80]])
