"""The bridge between a browser's terminal and a command, with a stand-in for the browser."""
import asyncio
import sys
import time

from aiohttp import WSMsgType

from pandemonium import terminal


class Browser:
    def __init__(self, slow=0):
        self.slow, self.got, self.typed, self.closed = slow, b"", asyncio.Queue(), False

    async def send_bytes(self, data):
        self.got += data
        await asyncio.sleep(self.slow)

    def __aiter__(self):
        return self

    async def __anext__(self):
        m = await self.typed.get()
        if m is None:
            raise StopAsyncIteration
        return m


class M:
    def __init__(self, data):
        self.type, self.data = (WSMsgType.BINARY if isinstance(data, bytes) else WSMsgType.TEXT), data


def program(code):
    return [sys.executable, "-u", "-c", code]


def test_typing_size_and_end():
    async def main():
        b = Browser()
        job = asyncio.ensure_future(terminal.serve(b, program("import os; input('name? '); print(os.get_terminal_size()); input()"), 100, 30))
        while b"name?" not in b.got:
            await asyncio.sleep(.01)
        b.typed.put_nowait(M('{"cols": 77, "rows": 22}'))
        b.typed.put_nowait(M(b"x\r"))
        while b"columns=77, lines=22" not in b.got:
            await asyncio.sleep(.01)
        b.typed.put_nowait(M(b"\r"))
        assert await job == 0
    asyncio.run(asyncio.wait_for(main(), 10))


def test_a_slow_browser_costs_nothing():
    async def main():
        b = Browser(slow=.25)
        job = asyncio.ensure_future(terminal.serve(b, program("while True: print('y' * 200)"), 100, 30))
        while not b.got:
            await asyncio.sleep(.01)
        cpu, began = time.process_time(), time.monotonic()
        await asyncio.sleep(1)
        used = (time.process_time() - cpu) / (time.monotonic() - began)
        b.typed.put_nowait(None)
        await job
        assert used < .3, "the hub was busy waiting: %d%%" % (100 * used)
    asyncio.run(asyncio.wait_for(main(), 10))


def test_nothing_is_typed_after_signing_out():
    async def main():
        b = Browser()
        job = asyncio.ensure_future(terminal.serve(b, program("import time; print('ready'); print('GOT ' + input()); time.sleep(9)"), 100, 30))
        while b"ready" not in b.got:
            await asyncio.sleep(.01)
        b.closed = True
        b.typed.put_nowait(M(b"rm x\r"))
        await job
        assert b"rm x" not in b.got
    asyncio.run(asyncio.wait_for(main(), 10))
