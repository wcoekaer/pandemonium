import asyncio
import os
import struct
import tempfile

import pytest

from pandemonium.agent.wire import Closed, Socket


def serve(script, work):
    """Runs `work(socket)` against a stand-in server that shakes hands and then follows `script(reader, writer)`."""
    async def main():
        async def handle(r, w):
            await r.readuntil(b"\r\n\r\n")
            w.write(b"HTTP/1.1 101 Switching Protocols\r\n\r\n")
            await script(r, w)
        with tempfile.TemporaryDirectory(dir="/tmp") as d:
            path = os.path.join(d, "s")
            server = await asyncio.start_unix_server(handle, path)
            s = await Socket.connect(path)
            try:
                return await asyncio.wait_for(work(s), 10)
            finally:
                s.close()
                server.close()
    return asyncio.run(main())


async def frame(r):
    a, b = await r.readexactly(2)
    size = b & 127
    if size == 126:
        size = struct.unpack(">H", await r.readexactly(2))[0]
    elif size == 127:
        size = struct.unpack(">Q", await r.readexactly(8))[0]
    mask = await r.readexactly(4)
    data = await r.readexactly(size)
    return a & 15, bytes(c ^ mask[i % 4] for i, c in enumerate(data))


@pytest.mark.parametrize("size", [0, 5, 125, 126, 70000])
def test_sizes_survive_the_mask(size):
    got = []

    async def script(r, w):
        got.append(await frame(r))
        w.write(b"\x81\x02ok")

    async def work(s):
        await s.send("é" * (size // 2) + "x" * (size % 2))
        return await s.receive()
    assert serve(script, work) == "ok" and got[0] == (1, ("é" * (size // 2) + "x" * (size % 2)).encode())


def test_fragments_and_a_ping_between_them():
    pong = []

    async def script(r, w):
        w.write(b"\x01\x03one\x89\x02hi\x80\x04 two")
        pong.append(await frame(r))

    async def work(s):
        text = await s.receive()
        await asyncio.sleep(.05)
        return text
    assert serve(script, work) == "one two" and pong == [(10, b"hi")]


def test_a_service_that_goes_away():
    async def script(r, w):
        w.write(b"\x81\x7e")
        w.close()

    async def work(s):
        with pytest.raises(Closed):
            await s.receive()
    serve(script, work)
