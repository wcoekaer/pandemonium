"""python -m pandemonium [--config FILE] [run | key NAME | devices | fingerprint]"""

import argparse
import asyncio
import logging
import logging.handlers
import os
import resource
import signal
import sys
from pathlib import Path

from aiohttp import web

from . import config, modules, tls
from .auth import LEVELS, Gate
from .effort import Effort
from .ends import Ends
from .evening import Evening
from .handover import Handover
from .house import House
from .hub import Hub
from .lessons import Lessons
from .missions import Missions
from .night import Night
from .officer import Officer
from .outside import Outside
from .pathfinder import Pathfinder
from .patrol import Patrol
from .push import Push
from .relay import Relay
from .revive import Revive
from .services import Services
from .standing import Standing
from .team import Team
from .web import Console, Memory, strangers
from .why import Why

ROOT = Path(__file__).resolve().parent.parent
LOG = Path(os.path.expanduser("~/Library/Logs/Pandemonium/pandemonium.log"))          # the same as in install.sh


def many_files():
    """macOS allows a service 256 open files, and every connection is one: too few when strangers come knocking."""
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    want = 8192 if hard == resource.RLIM_INFINITY else min(8192, hard)
    if soft < want:
        resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))


async def serve(c):
    crt, key, authority = tls.ensure(c["data"] / "tls", c["names"])
    hub = Hub(c)

    gate = Gate(c["data"] / "devices.json", c["user"], c["days"])
    missions, lessons = Missions(hub, c["data"] / "missions.json"), Lessons(hub, c["data"] / "lessons.json")
    officer, team, relay = Officer(hub, c["data"] / "officer.json"), Team(hub, c["data"] / "team.json", lessons.tools), Relay(hub, c["data"] / "relay.json")
    night, push = Night(hub, c["data"] / "night.json", missions), Push(hub, c["data"] / "push.json", gate)
    standing, services, effort = Standing(hub), Services(hub), Effort(hub, c["data"] / "effort.json")
    why, evening = Why(hub, c["data"] / "why.json", officer, services), Evening(hub, c["data"] / "evening.json", officer.judge, push)
    hub.parts += [missions, standing, officer, team, relay, night, push, services, why, effort, evening]
    console = Console(hub, gate, Memory(c["data"] / "state.json"), tls.own_names(c["names"]), authority, ROOT / "build" / "Pandemonium.zip")
    console.missions, console.officer, console.team, console.relay, console.night, console.push = missions, officer, team, relay, night, push
    console.standing, console.services, console.effort, console.why, console.evening = standing, services, effort, why, evening
    console.house, console.ends, console.revive = House(hub, console), Ends(hub), Revive(hub, c["data"] / "revive.json", missions, tools=lessons.tools, team=team)
    team.offered = console.revive.waits
    console.handover, console.lessons = Handover(hub, console.ends), lessons
    console.patrol = Patrol(hub, c["data"] / "patrol.json", missions, team)
    console.pathfinder = Pathfinder(hub, c["data"] / "paths.json", console.handover, lessons, console.patrol)
    console.patrol.scouts = console.revive.scouts = console.pathfinder.scouts           # their sessions are no business of patrol, and not opened again
    for name, module in modules.load(c).items():
        console.add(name, module)
    hub.parts += [console.house, console.ends, console.revive, console.handover, lessons, console.patrol, console.pathfinder]
    runner = web.AppRunner(console.app(), access_log=None, shutdown_timeout=2)
    await runner.setup()
    await web.TCPSite(runner, c["listen"], c["port"], ssl_context=tls.context(crt, key)).start()
    runners = [runner]
    if c["outside"]:
        console.outside = Outside(c["data"] / "passkeys.json", c["outside"])
        push.shut = lambda: console.outside.closed
        runners.append(web.AppRunner(console.app(outside=True), access_log=None, shutdown_timeout=2, logger=strangers))
        await runners[1].setup()
        path = config.door(c)
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        path.parent.chmod(0o700)
        await web.UnixSite(runners[1], str(path)).start()
        os.chmod(path, 0o600)
        logging.info("From outside: %s, with passkeys, %s", c["outside"], "closed" if console.outside.closed else "open")
    hub.start()
    logging.info("Pandemonium answers on https://localhost:%d, certificate authority %s", c["port"], tls.fingerprint(authority))
    done = asyncio.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(s, done.set)
    await done.wait()
    for r in runners:
        await r.cleanup()
    await hub.stop()


def main():
    p = argparse.ArgumentParser(prog="pandemonium", description="One console for every Claude Code and Codex session.")
    p.add_argument("--config", default=str(ROOT / "config.yaml"))
    p.add_argument("what", nargs="?", default="run", choices=["run", "key", "devices", "fingerprint"])
    p.add_argument("name", nargs="?", help="for key: what the key is for")
    p.add_argument("--may", default="look", choices=LEVELS, help="for key: only ask what needs you (brief), also bring back a spoken answer (house), look (the default), also work with sessions, or all")
    a = p.parse_args()
    to = {}
    if a.what == "run" and os.environ.get("XPC_SERVICE_NAME", "").startswith("app.pandemonium"):       # as a service, nobody else keeps the log small
        LOG.parent.mkdir(parents=True, exist_ok=True)
        to = {"handlers": [logging.handlers.RotatingFileHandler(LOG, maxBytes=5 << 20, backupCount=3)]}
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", **to)
    try:
        c = config.load(a.config)
    except config.Problem as e:
        sys.exit(str(e))
    c["data"].mkdir(parents=True, exist_ok=True)
    if a.what == "run":
        many_files()
        asyncio.run(serve(c))
    elif a.what == "fingerprint":
        print(tls.fingerprint(tls.ensure(c["data"] / "tls", c["names"])[2]))
    elif a.what == "key":
        if not a.name:
            sys.exit("Say what the key is for: python -m pandemonium key backup-script")
        print("Shown only this once. It works right away:\n" + Gate(c["data"] / "devices.json", c["user"]).add(a.name, kind="key", may=a.may))
    else:
        for d in Gate(c["data"] / "devices.json", c["user"], c["days"]).list():
            print(d["id"], d["kind"], d.get("may", ""), d["name"], d["address"])


if __name__ == "__main__":
    main()
