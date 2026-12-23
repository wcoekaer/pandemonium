import asyncio
import json
import os
import sys

from pandemonium.agent.desk import Desk

TOOLS = [{"name": "finished", "description": "Say that the task is done.", "inputSchema": {"type": "object", "properties": {"summary": {"type": "string"}}}}]


async def talk(p, **m):
    p.stdin.write((json.dumps(dict(m, jsonrpc="2.0")) + "\n").encode())
    await p.stdin.drain()
    return json.loads(await asyncio.wait_for(p.stdout.readline(), 10))


def test_a_session_calls_and_gets_an_answer(tmp_path):
    async def go():
        home, calls = "/tmp/pd-%d" % os.getpid(), []            # a socket's path must be short
        os.makedirs(home, exist_ok=True)
        try:
            d = Desk(home, "8796", calls.append)
            await d.run()
            assert os.stat(d.socket).st_mode & 0o77 == 0 and os.stat(d.folder).st_mode & 0o77 == 0
            name = d.ticket(TOOLS, {"deny": ["Edit"]})
            d.bind(name, "s1")
            files = [os.path.join(d.folder, "tickets", f) for f in os.listdir(os.path.join(d.folder, "tickets"))]
            assert len(files) == 2 and all(os.stat(f).st_mode & 0o77 == 0 for f in files)
            assert d.of("s1")[1]["how"] == {"deny": ["Edit"]} and d.of("s2") == (None, {})
            extra = d.claude(name, TOOLS)
            how = json.load(open(extra[1]))["mcpServers"]["pandemonium"]
            assert extra[2:] == ["--allowedTools", "mcp__pandemonium__finished"] and "secret" not in json.dumps(how) and how["command"] == sys.executable
            p = await asyncio.create_subprocess_exec(how["command"], *how["args"], stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
            assert (await talk(p, id=1, method="initialize", params={"protocolVersion": "2025-06-18"}))["result"]["serverInfo"]["name"] == "pandemonium"
            assert (await talk(p, id=2, method="tools/list"))["result"]["tools"] == TOOLS
            asking = asyncio.ensure_future(talk(p, id=3, method="tools/call", params={"name": "finished", "arguments": {"summary": "All done"}}))
            while not calls:
                await asyncio.sleep(.01)
            assert calls == [{"call": 1, "session": "s1", "tool": "finished", "given": {"summary": "All done"}}]
            d.reply(1, "Thank you.")
            assert (await asking)["result"] == {"content": [{"type": "text", "text": "Thank you."}], "isError": False}
            got = await talk(p, id=4, method="tools/call", params={"name": "merge", "arguments": {}})
            assert got["result"]["isError"] and "may not" in got["result"]["content"][0]["text"] and len(calls) == 1
            r, w = await asyncio.open_unix_connection(d.socket)
            w.write(b'{"secret": "", "tool": "finished"}\n')
            assert b"may not" in await r.readline()
            w.close()
            p.stdin.close()
            await p.wait()
            assert Desk(home, "8797").of("s1") == (None, {})                      # another hub on the same machine keeps to its own
            d.close()
            assert not os.path.exists(d.socket)
        finally:
            __import__("shutil").rmtree(home)
    asyncio.run(go())
