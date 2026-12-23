"""Connects a terminal in the browser with a command in a pseudo terminal on this Mac."""

import asyncio
import fcntl
import json
import os
import pty
import signal
import struct
import termios

from aiohttp import WSMsgType

from .agent.mux import environment


def size(fd, cols, rows):
    cols, rows = max(20, min(int(cols), 500)), max(5, min(int(rows), 300))
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def own_terminal():
    os.setsid()
    fcntl.ioctl(0, termios.TIOCSCTTY, 0)


async def serve(ws, command, cols, rows):
    """Runs the command until it ends or the browser goes away. In the browser's frames, bytes are what was typed and text is
    a JSON message such as {"cols": 120, "rows": 40}."""
    master, slave = pty.openpty()
    size(master, cols, rows)
    env = dict(environment(), COLORTERM="truecolor")
    p = await asyncio.create_subprocess_exec(*command, stdin=slave, stdout=slave, stderr=slave, env=env, preexec_fn=own_terminal)
    os.close(slave)
    os.set_blocking(master, False)
    loop = asyncio.get_running_loop()
    ready = asyncio.Event()

    async def out():
        try:
            while True:
                loop.add_reader(master, ready.set)
                await ready.wait()
                loop.remove_reader(master)      # it would report the same bytes over and over while a slow browser takes these
                ready.clear()
                try:
                    data = os.read(master, 65536)
                except BlockingIOError:
                    continue
                except OSError:                 # the command has ended
                    return
                if not data:
                    return
                await ws.send_bytes(data)       # waits for a slow browser, so nothing piles up here
        finally:
            loop.remove_reader(master)

    async def typed():
        async for m in ws:
            if ws.closed:                       # signed out while this was on its way
                return
            if m.type == WSMsgType.BINARY:
                data = m.data
                while data:
                    try:
                        data = data[os.write(master, data):]
                    except BlockingIOError:
                        await asyncio.sleep(.01)
            elif m.type == WSMsgType.TEXT:
                d = json.loads(m.data)
                size(master, d["cols"], d["rows"])
    jobs = [asyncio.ensure_future(out()), asyncio.ensure_future(typed())]
    try:
        await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for j in jobs:
            j.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
        if p.returncode is None:
            try:
                p.send_signal(signal.SIGHUP)    # tmux lets go of the session; the session goes on
                await asyncio.wait_for(p.wait(), 3)
            except (ProcessLookupError, asyncio.TimeoutError):
                try:
                    p.kill()
                except ProcessLookupError:
                    pass
        os.close(master)
    return await p.wait()
