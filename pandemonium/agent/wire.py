"""A small WebSocket client for a Unix socket, because Codex speaks WebSocket and the standard library does not."""

import asyncio
import base64
import os
import struct

LIMIT = 256 << 20           # a long Codex thread comes in one message


class Closed(ConnectionError):
    pass


class Socket:
    def __init__(self, reader, writer):
        self.reader, self.writer = reader, writer

    @classmethod
    async def connect(cls, path):
        # A socket address holds about 100 bytes, and the tools keep a short link target for that reason.
        reader, writer = await asyncio.open_unix_connection(os.path.realpath(path))
        key = base64.b64encode(os.urandom(16)).decode()
        writer.write(("GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n" % key).encode())
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)
        except (asyncio.IncompleteReadError, asyncio.TimeoutError, OSError):
            writer.close()
            raise Closed("the service did not answer")
        if b" 101 " not in head.split(b"\r\n", 1)[0] + b" ":
            writer.close()
            raise Closed("the service refused the connection")
        return cls(reader, writer)

    def frame(self, code, data):
        size, mask = len(data), os.urandom(4)
        head = bytes([0x80 | code])
        if size < 126:
            head += bytes([0x80 | size])
        elif size < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", size)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", size)
        # XOR as one big number: a byte at a time is slow for a large message
        whole = int.from_bytes(data, "big") ^ int.from_bytes((mask * (size // 4 + 1))[:size], "big")
        self.writer.write(head + mask + whole.to_bytes(size, "big"))

    async def send(self, text):
        self.frame(1, text.encode())
        await self.writer.drain()

    async def receive(self):
        """The next message as text. Raises Closed when the other side is gone."""
        parts, total = [], 0
        while True:
            try:
                a, b = await self.reader.readexactly(2)
                size = b & 127
                if size == 126:
                    size = struct.unpack(">H", await self.reader.readexactly(2))[0]
                elif size == 127:
                    size = struct.unpack(">Q", await self.reader.readexactly(8))[0]
                total += size
                if total > LIMIT:
                    raise Closed("a message is too large")
                data = await self.reader.readexactly(size)
            except (asyncio.IncompleteReadError, OSError):
                raise Closed("the service closed the connection")
            code = a & 15
            if code == 8:
                raise Closed("the service closed the connection")
            if code == 9:
                self.frame(10, data)
                total -= size
            elif code == 10:
                total -= size
            else:
                parts.append(data)
                if a & 0x80:
                    return b"".join(parts).decode("utf-8", "replace")

    def close(self):
        try:
            self.frame(8, b"")
            self.writer.close()
        except Exception:
            pass
