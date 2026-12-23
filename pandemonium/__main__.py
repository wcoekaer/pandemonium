"""python -m pandemonium [--config FILE] [run | key NAME | devices | fingerprint]"""

import argparse
import asyncio
import logging
import signal
import sys
from pathlib import Path

from aiohttp import web

from . import config, tls
from .auth import LEVELS, Gate
from .hub import Hub
from .missions import Missions
from .night import Night
from .officer import Officer
from .push import Push
from .relay import Relay
from .team import Team
from .web import Console, Memory

ROOT = Path(__file__).resolve().parent.parent


async def serve(c):
    crt, key, authority = tls.ensure(c["data"] / "tls", c["names"])
    hub = Hub(c)

    gate = Gate(c["data"] / "devices.json", c["user"], c["days"])
    missions = Missions(hub, c["data"] / "missions.json")
    officer, team, relay = Officer(hub, c["data"] / "officer.json"), Team(hub, c["data"] / "team.json"), Relay(hub, c["data"] / "relay.json")
    night, push = Night(hub, c["data"] / "night.json", missions), Push(hub, c["data"] / "push.json", gate)
    hub.parts += [missions, officer, team, relay, night, push]
    console = Console(hub, gate, Memory(c["data"] / "state.json"), tls.own_names(c["names"]), authority, ROOT / "build" / "Pandemonium.zip")
    console.missions, console.officer, console.team, console.relay, console.night, console.push = missions, officer, team, relay, night, push
    runner = web.AppRunner(console.app(), access_log=None, shutdown_timeout=2)
    await runner.setup()
    await web.TCPSite(runner, c["listen"], c["port"], ssl_context=tls.context(crt, key)).start()
    hub.start()
    logging.info("Pandemonium answers on https://localhost:%d, certificate authority %s", c["port"], tls.fingerprint(authority))
    done = asyncio.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(s, done.set)
    await done.wait()
    await runner.cleanup()
    await hub.stop()


def main():
    p = argparse.ArgumentParser(prog="pandemonium", description="One console for every Claude Code and Codex session.")
    p.add_argument("--config", default=str(ROOT / "config.yaml"))
    p.add_argument("what", nargs="?", default="run", choices=["run", "key", "devices", "fingerprint"])
    p.add_argument("name", nargs="?", help="for key: what the key is for")
    p.add_argument("--may", default="look", choices=LEVELS, help="for key: only ask what needs you (brief), look (the default), also work with sessions, or all")
    a = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    try:
        c = config.load(a.config)
    except config.Problem as e:
        sys.exit(str(e))
    c["data"].mkdir(parents=True, exist_ok=True)
    if a.what == "run":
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
