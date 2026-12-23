import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import check_private  # noqa: E402


def test_nothing_private_in_the_repository(capsys):
    assert check_private.main() == 0, capsys.readouterr().out


def test_the_check_finds_things():
    at, home, address = "@", "/Us" + "ers/", "10.1." + "2.3"
    bad = "mail someone%sreal-company.com\n%ssomebody/x\n%s\nthe Zebra host" % (at, home, address)
    assert [x.split(": ")[1] for x in check_private.check("f", bad, ["zebra"])] == ["an email address", "a home folder", "a network address", "a private word"]
    assert check_private.check("f", "a@example.com /home/demo/x 127.0.0.1 192.0.2.7 zebras", ["zebra"]) == []
