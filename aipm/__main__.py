"""python -m aipm [--config FILE] keeper | web | run | relay | people ..."""

import argparse
import asyncio
import grp
import json
import logging
import os
import signal
import sys
import time

from aiohttp import web

from . import config
from .people import No, People, Sessions
from .shelf import Shelf


async def until_stopped(cleanup):
    done = asyncio.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(s, done.set)
    await done.wait()
    await cleanup()


def share(path, group):
    """A socket that only one other service can open."""
    os.chown(path, -1, grp.getgrnam(group).gr_gid)
    os.chmod(path, 0o660)


async def serve_web(c):
    from .site import Site
    runner = web.AppRunner(Site(c).app(), access_log=None, shutdown_timeout=2)
    await runner.setup()
    await web.TCPSite(runner, c["listen"], c["port"]).start()
    logging.info("AI-PM answers for %s on %s:%d", c["address"], c["listen"], c["port"])
    await until_stopped(runner.cleanup)


async def serve_relay(c):
    from . import relay
    await until_stopped(await relay.serve(c, lambda path: share(path, "aipm-run")))


async def serve_run(c):
    from .runner import Runner
    path = c["run"] / "aipm-run" / "run.sock"
    path.exists() and path.unlink()
    r = Runner(c)
    server = await asyncio.start_unix_server(r.connection, str(path), limit=4 << 20)
    share(path, "aipm-web")
    tidy = asyncio.ensure_future(r.tidy())

    async def end():
        tidy.cancel()
        server.close()
    await until_stopped(end)


def people(c, a):
    """What the console at home asks for. The answer is one line of JSON; a token is in it only once, when it is made."""
    root = c["data"] / "web"
    all_, shelf = People(root / "people.json"), Shelf(root / "shelf")
    try:
        there = json.loads(config.index(c).read_text())
    except (OSError, ValueError):
        there = {"at": 0, "projects": []}

    def shown(x):
        return dict({k: x.get(k) for k in ("id", "name", "projects", "day_usd", "since")}, seen=Sessions(root / "sessions.json", all_, c["days"]).seen(x["id"]),
                    spent=shelf.spent_since(x["id"]), today=shelf.spent(x["id"]))
    known = {p["name"] for p in c["projects"]}
    wanted = [p for p in (a.projects or "").split(",") if p] if a.projects is not None else None
    odd = [p for p in wanted or [] if p not in known]
    if odd:
        raise No("There is no project %s." % odd[0])
    out = {"address": c["address"]}
    if a.what == "add":
        x, token = all_.add(a.name or a.who, wanted, a.day_usd)
        out.update(person=shown(x), token=token)
    elif a.what == "edit":
        out.update(person=shown(all_.edit(a.who, a.name, wanted, a.day_usd)))
    elif a.what == "renew":
        x, token = all_.renew(a.who)
        out.update(person=shown(x), token=token)
    elif a.what == "remove":
        all_.remove(a.who)
    else:
        there_ = {p["name"]: p for p in there["projects"]}
        out.update(people=[shown(x) for x in sorted(all_.read().values(), key=lambda x: x["name"].lower())], day_usd=c["day_usd"], at=there["at"], now=int(time.time()),
                   projects=[dict({k: p[k] for k in ("name", "about", "group")}, **{k: there_.get(p["name"], {}).get(k) for k in ("commit", "when", "checked", "files", "hidden", "masked", "error")}) for p in c["projects"]])
    print(json.dumps(out, ensure_ascii=False))


def main():
    p = argparse.ArgumentParser(prog="aipm", description="People you trust ask questions about your projects, and can change nothing.")
    p.add_argument("--config", default="/etc/aipm/aipm.yaml")
    part = p.add_subparsers(dest="part", required=True)
    k = part.add_parser("keeper", help="fetch the repositories once")
    k.add_argument("only", nargs="*", help="only these projects")
    for x in ("web", "run", "relay"):
        part.add_parser(x)
    q = part.add_parser("people", help="who may come in")
    q.add_argument("what", choices=["list", "add", "edit", "renew", "remove"], nargs="?", default="list")
    q.add_argument("who", nargs="?", default="", help="for add: a name; otherwise the id")
    q.add_argument("--projects", help="names with commas between them")
    q.add_argument("--day-usd", type=float, help="the most this person may use in a day; 0 for what counts for everyone")
    q.add_argument("--name", help="another name for edit, or the name for add")
    a = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")               # the journal adds the time
    os.umask(0o077 if a.part != "keeper" else 0o022)
    try:
        c = config.load(a.config)
        if a.part == "keeper":
            from .keeper import Keeper
            sys.exit(0 if Keeper(c).round(a.only) else 1)
        if a.part == "people":
            return people(c, a)
        asyncio.run({"web": serve_web, "run": serve_run, "relay": serve_relay}[a.part](c))
    except (config.Problem, No) as e:
        if a.part == "people":
            print(json.dumps({"error": str(e)}))
            sys.exit(3)
        sys.exit(str(e))


if __name__ == "__main__":
    main()
