import asyncio
import time

from pandemonium import config, hub
from pandemonium.ends import Ends

NOW = time.time()


def repo(name="shop", **more):
    return dict({"repo": "/work/" + name, "folder": "~/work/" + name, "name": name, "branch": "main", "remote": True, "files": 0, "names": [], "newest": 0, "oldest": 0, "commits": 0, "last": [], "branches": [], "tests": None, "who": [{"id": "s1", "tool": "claude", "title": "Cart", "files": 1, "commits": 0, "at": 1, "sure": True}]}, **more)


class Link:
    def __init__(self, name, repos=(), wrong=None):
        self.id, self.name, self.up, self.repos, self.wrong, self.asked = name, name.title(), True, list(repos), wrong, 0
        self.state = {"sessions": []}

    async def ask(self, do, seconds, **more):
        assert do == "ends" and not more
        self.asked += 1
        await asyncio.sleep(0)
        if self.wrong:
            raise hub.Trouble(self.wrong)
        return {"repos": self.repos, "late": False, "at": NOW}


def world(tmp_path, links, work):
    async def main():
        h = hub.Hub(config.complete({"machines": [{"id": x.id, "name": x.name} for x in links], "data": str(tmp_path), "projects": [{"name": "Shop", "match": ["shop"]}]}))
        h.links = {x.id: x for x in links}
        await work(Ends(h), h)
    asyncio.run(main())


def test_what_counts_as_left(tmp_path):
    old, new = NOW - 4 * 3600, NOW - 600
    repos = [repo(files=2, newest=old), repo("tidy"), repo("fresh", files=1, newest=new), repo("nobody", files=9, newest=old, who=[]), repo("ahead", commits=3, last=[["c" * 40, str(int(old) - 9), "Later"]]), repo("odd", trouble="It took too long."), repo("busy", files=1, newest=old)]

    async def work(x, h):
        a, b = h.links.values()
        a.state["sessions"] = [{"cwd": "/work/busy/web", "state": "working"}, {"cwd": "/work/shop", "state": "turn"}]
        assert x.state() == {}
        await x.step()
        assert x.state() == {"ends": {"count": 2, "names": ["shop", "ahead"], "files": 2, "commits": 3}}
        await x.step()
        assert (a.asked, b.asked) == (1, 1)                                 # not again so soon
        first, second = x.all()["machines"]
        assert [r["name"] for r in first["repos"] if r["loose"]] == ["shop", "fresh", "nobody", "ahead", "busy"] and first["repos"][0]["cwd"] == "/work/shop" and "repo" not in first["repos"][0]
        assert second["trouble"] == "It is too busy." and second["repos"] == []
        x.last.clear()
        a.repos = [repo()]
        got = await x.now()
        assert a.asked == 2 and x.state() == {} and got["machines"][0]["repos"][0]["loose"] is False
        a.up = False
        x.last.clear()
        await x.step()
        assert a.asked == 2 and x.all()["machines"][0]["repos"]             # what was seen last stays
    world(tmp_path, [Link("mac", repos), Link("far", wrong="It is too busy.")], work)
