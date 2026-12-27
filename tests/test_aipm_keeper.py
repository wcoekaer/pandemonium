import json
import os
import stat
import subprocess
import time

import pytest

from aipm import config, keeper, screen

KEY = "-----BEGIN RSA " + "PRIVATE KEY-----\nabc\n-----END RSA " + "PRIVATE KEY-----\n"          # in two parts, for our own check of private data
TOKEN = "gh" + "p_" + "a1B2" * 9


def git(folder, *args):
    subprocess.run(["git", "-c", "user.name=Demo", "-c", "user.email=demo@example.com", "-c", "init.defaultBranch=main"] + list(args), cwd=str(folder), check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def commit(repo, files, words="A change"):
    for name, text in files.items():
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_bytes(text if isinstance(text, bytes) else text.encode())
    git(repo, "add", "-A", "-f")
    git(repo, "commit", "-q", "-m", words)


@pytest.fixture
def world(tmp_path):
    repo = tmp_path / "hub" / "demo" / "shop.git"
    repo.mkdir(parents=True)
    git(repo, "init", "-q")
    commit(repo, {"README.md": "The shop.\n", "src/app.py": "print('hello')\n", "run.sh": "echo go\n"}, "First")
    (tmp_path / "data").mkdir()
    c = config.complete({"address": "https://pm.example.com", "data": str(tmp_path / "data"), "source": "file://" + str(tmp_path / "hub") + "/%s.git", "projects": [{"name": "Shop", "repo": "demo/shop", "about": "Sells things"}]})
    k = keeper.Keeper(c, more=["-c", "protocol.file.allow=always"])
    yield c, k, repo
    for folder, names, _ in os.walk(str(tmp_path)):             # so that pytest can clean up
        os.chmod(folder, 0o755)


def test_a_copy_without_a_repository(world):
    c, k, repo = world
    assert k.round()
    place = keeper.newest(c, "Shop")
    assert (place / "README.md").read_text() == "The shop.\n" and not (place / ".git").exists()
    assert "First" in (place / ".aipm" / "history.txt").read_text()
    x = json.loads(config.index(c).read_text())["projects"][0]
    assert x["name"] == "Shop" and x["files"] == 3 and x["error"] == "" and x["branch"] == "main"


def test_nobody_can_write_a_copy(world):
    c, k, _ = world
    k.round()
    place = keeper.newest(c, "Shop")
    for folder, _, names in os.walk(str(place)):
        for x in [folder] + [os.path.join(folder, n) for n in names]:
            assert not stat.S_IMODE(os.stat(x).st_mode) & 0o222, x
    assert stat.S_IMODE(os.stat(str(config.mirrors(c))).st_mode) == 0o700 and stat.S_IMODE(os.stat(str(config.copies(c))).st_mode) == 0o750


def test_it_follows_the_branch_and_shares_what_is_the_same(world):
    c, k, repo = world
    k.round()
    one = keeper.newest(c, "Shop")
    commit(repo, {"src/app.py": "print('new')\n"}, "Second")
    (repo / "run.sh").unlink()
    git(repo, "commit", "-q", "-am", "Third")
    k.round()
    two = keeper.newest(c, "Shop")
    assert one != two and one.is_dir()                                      # somebody may still be reading the old one
    assert (two / "src/app.py").read_text() == "print('new')\n" and not (two / "run.sh").exists()
    assert os.stat(str(one / "README.md")).st_ino == os.stat(str(two / "README.md")).st_ino
    git(repo, "reset", "-q", "--hard", "HEAD~2")                            # a branch that was rewritten
    k.round()
    assert keeper.newest(c, "Shop") == one


def test_old_copies_go_after_a_while(world):
    c, k, repo = world
    k.round()
    one = keeper.newest(c, "Shop")
    commit(repo, {"a": "b"})
    k.round()
    k.clock = lambda: time.time() + keeper.KEEP + 60
    k.round()
    assert not one.exists() and keeper.newest(c, "Shop").is_dir()


def test_secrets_stay_here(world):
    c, k, repo = world
    commit(repo, {".env": "A=1", "deploy/prod.env": "A=1", "deploy/.env.example": "PASSWORD=\n", "tls/server.pem": KEY, "tls/key.py": "K = '''%s'''" % KEY, "src/api.js": "const t = '%s';\n" % TOKEN,
                  "deploy/install.sh": "DB_PASSWORD=Tr0ub4dor-3xyz\necho ok\n", "src/form.py": "password = form.get(name)\n", "pic.png": b"\x89PNG\0" + b"x" * 50}, "Uses " + TOKEN)
    k.round()
    place = keeper.newest(c, "Shop")
    assert not any((place / x).exists() for x in (".env", "deploy/prod.env", "tls/server.pem"))
    assert (place / "deploy/.env.example").exists() and (place / "pic.png").read_bytes().startswith(b"\x89PNG")
    everything = "".join(open(os.path.join(f, n), "rb").read().decode("latin-1") for f, _, names in os.walk(str(place)) for n in names)
    assert TOKEN not in everything and "BEGIN RSA" not in everything and "Tr0ub4dor" not in everything
    assert "form.get(name)" in everything and "echo ok" in everything
    assert "tls/server.pem" in (place / ".aipm/hidden.txt").read_text()
    commit(repo, {"b": "b"})                                                # and not in the next copy either, which shares files with this one
    k.round()
    assert not (keeper.newest(c, "Shop") / ".env").exists()


def test_links_and_odd_names_are_left_out(world):
    c, k, repo = world
    (repo / "way").symlink_to("/etc/passwd")
    commit(repo, {"fine name.txt": "x", "bad\nname": "x"})
    k.round()
    place = keeper.newest(c, "Shop")
    assert (place / "fine name.txt").exists() and not (place / "way").is_symlink() and len([x for x in place.iterdir() if "bad" in x.name]) == 0


def test_a_failure_keeps_the_last_copy(world):
    c, k, repo = world
    k.round()
    place = keeper.newest(c, "Shop")
    repo.rename(repo.with_name("gone"))
    assert not k.round()
    x = json.loads(config.index(c).read_text())["projects"][0]
    assert x["error"] and x["commit"] and keeper.newest(c, "Shop") == place


def test_a_project_that_was_taken_off_the_list_goes(world):
    c, k, _ = world
    k.round()
    k.c = dict(c, projects=[])
    k.round()
    assert not (config.copies(c) / "Shop").exists() and not (config.mirrors(c) / "Shop.git").exists()


def test_only_https_unless_a_test_says_so(world):
    c, _, _ = world
    assert not keeper.Keeper(c).round()


@pytest.mark.parametrize("name", ["..", "../keeper", "", "a/b", ".git", "nobody"])
def test_a_name_is_never_a_path(world, name):
    c, k, _ = world
    k.round()
    assert keeper.newest(c, name) is None


@pytest.mark.parametrize("path,gone", [(".env", True), ("a/.env.production", True), (".env.example", False), ("wallet.zip", True), ("cwallet.sso", True), ("id_ed25519", True), ("ops/deploykey", True), ("src/monkeys", False), ("id_ed25519.pub", False), ("ca.key", True),
                                       ("src/keyboard.ts", False), ("docs/tokens.md", False), ("credentials.json", True), ("src/credentials.py", False), ("terraform.tfstate", True), ("keys/public.pem", False), ("src/environment.env.ts", False)])
def test_which_files_are_hidden(path, gone):
    assert screen.hidden(path) is gone


def test_a_repository_cannot_stop_its_own_updates(world):
    c, k, repo = world
    commit(repo, {".aipm": "a file where our folder goes", "deep/.aipm/x": "x"})
    assert k.round() and (keeper.newest(c, "Shop") / ".aipm" / "history.txt").exists() and (keeper.newest(c, "Shop") / "deep/.aipm/x").exists()
    (repo / ".aipm").unlink()
    commit(repo, {".aipm/history.txt": "a false one", "new": "x"})
    assert k.round() and "a false one" not in (keeper.newest(c, "Shop") / ".aipm" / "history.txt").read_text() and (keeper.newest(c, "Shop") / "new").exists()


def test_a_long_history_is_looked_at_as_well(world):
    c, k, repo = world
    for i in range(3):
        (repo.parent / "words").write_text("Change %d\n\nDB_PASSWORD=Tr0ub4dor-3xyz\n\n%s" % (i, "Many words about it.\n" * 60000))
        git(repo, "commit", "-q", "--allow-empty", "-F", str(repo.parent / "words"))
    k.round()
    text = (keeper.newest(c, "Shop") / ".aipm" / "recent-changes.txt").read_text()
    assert len(text) > 3 << 20 and all("Change %d" % i in text for i in range(3)) and "Tr0ub4dor" not in text


def test_a_history_in_pieces_is_still_whole():
    raw = b"".join(b"\n== %07x  2026-01-01  A\nwords\n== not a commit\n" % i for i in range(1000))
    got = list(keeper.parts(raw, 5000))
    assert b"".join(got) == raw and len(got) > 5 and all(x.startswith(b"\n== 0") or x.startswith(b"== 0") for x in got) and list(keeper.parts(b"")) == [b""]


def test_a_contract_about_credentials_is_no_secret():
    from aipm import screen
    for path in ("contracts/staff/v1/credential.schema.json", "behavior/contracts/staff/v1/fixtures/credential-de.json", "schemas/peer-credentials.json"):
        assert not screen.hidden(path), path
        raw, n = screen.clean(path, b'{"license": "Approbation", "country": "DE", "password": "hunter2-hunter2"}')
        assert b"Approbation" in raw and b"hunter2" not in raw and n == 1
    for path in ("deploy/credentials.json", "credential-de.json", "contracts/secrets.json", "contracts/credentials.yaml", "contracts/tokens.json", "contracts/service-account.json", "contracts/.env"):
        assert screen.hidden(path), path
