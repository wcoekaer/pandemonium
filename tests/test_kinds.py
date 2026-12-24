import pytest

from pandemonium.harmless import No
from pandemonium.kinds import covers, kind, says

HERE = "/data/git/shop"
SET = "env TMPDIR=/data/tmp/shop-1 GOCACHE=/data/tmp/shop-1/go PORT=18747 "


def no(command, folder=HERE):
    with pytest.raises(No) as e:
        kind(command, folder)
    return str(e.value)


@pytest.mark.parametrize("first, more, others", [
    ("go test ./internal/cart -run TestTotal -count=1", ["go test ./...", "go test ./internal/orders -run TestOther", "go test ./x -count=3 2>&1 | tail -20", "timeout 60 go test ./...", "go test ./x && echo done"],
     ["go run ./cmd/x", "go test ./... -toolexec ./x", "go test ./... -o x", "go vet ./... ; rm -rf x", "FOO=1 go test ./...", "go test ../other", "go test /data/git/other", "git status", "go test ./... && curl http://192.0.2.1", "go test ./deploy/...",
      "cd internal && go test ./cart", "go build ./...", "printf -v PATH tools; go test ./a", "printf -v 'a[$(echo RAN)1]' x; go test ./a", "''=ls; go test ./a", "go test ./a; npm run build", "go test ./a; git status"]),
    (SET + "node node_modules/@acme/test/cli.js test e2e/cart.spec.ts --workers=1", [SET + "node node_modules/@acme/test/cli.js test e2e/pay.spec.ts --workers=2", SET + "node node_modules/@acme/test/cli.js test e2e/shipping.spec.ts:12 --workers=1 | tail -4"],
     [SET + "node node_modules/@acme/test/cli.js install", SET + "node tools/other.js test", SET.replace("18747", "8080") + "node node_modules/@acme/test/cli.js test e2e/pay.spec.ts --workers=1", SET + "node -e 1", SET + "node node_modules/@acme/test/cli.js test --config=.git/x",
      SET + "NODE_OPTIONS=--require=./x.js node node_modules/@acme/test/cli.js test e2e/pay.spec.ts --workers=1", "node node_modules/@acme/test/cli.js test e2e/pay.spec.ts --workers=1", SET + "node node_modules/@acme/test/cli.js test e2e/pay.spec.ts", SET + "node node_modules/@acme/test/cli.js test tools/x.js --workers=1"]),
    ("make unit", ["make unit", "make unit | tail -5", "make unit 2>&1 | grep -c FAIL"], ["make deploy", "make unit other", "make -f x unit", "make unit CC=./x", "cd evil && make unit", "make unit; make -C sub all", "make unit; npm run build", "make unit; cargo build", "make unit; python3 -m unittest evil"]),
    ("npm run e2e -- --project=chrome", ["npm run e2e -- --project=chrome"], ["npm run e2e -- --project=firefox", "npm run e2e", "npm run other", "npm publish", "npm run e2e stop", "npm install x", "npm run e2e -- --reporter=./x.js", "cd node_modules/evil && npm run e2e -- --project=chrome"]),
    ("cd web && npm run e2e -- --grep 'pays by card'", ["cd web && npm run e2e -- --grep refund"], ["npm run e2e -- --grep refund", "cd other && npm run e2e -- --grep refund", "cd web; npm run e2e -- --grep refund", "cd web || npm run e2e -- --grep refund", "cd web | npm run e2e -- --grep refund",
     "cd web && npm run e2e -- --grep --config=x.js", "cd web && npm run e2e", "true; cd web && npm run e2e -- --grep x"]),
    ("python3 tools/check.py status", ["python3 tools/check.py status"], ["python3 tools/check.py status data/a.json", "python3 tools/check.py", "python3 tools/check.py list", "python3 tools/other.py status", "python3 -c 'x'", "bash tools/check.py status", "echo drop | python3 tools/check.py status"]),
    ("python3 tools/check.py --dry-run --action=status --limit 3", ["python3 tools/check.py --dry-run --action=status --limit 40"], ["python3 tools/check.py --action=status --limit 3", "python3 tools/check.py --dry-run --action=list --limit 3", "python3 tools/check.py --dry-run --action=status"]),
    ("env DRY_RUN=1 ./scripts/check.sh", ["DRY_RUN=1 ./scripts/check.sh"], ["./scripts/check.sh", "DRY_RUN=0 ./scripts/check.sh", "DRY_RUN=1 DRY_RUN=0 ./scripts/check.sh"]),
    ("make -n test", ["make -n test", "make -j4 -n test"], ["make test"]),
    ("bash scripts/verify-env.sh staging && bash scripts/bench.sh", ["bash scripts/verify-env.sh staging && bash scripts/bench.sh | tail -2"],
     ["bash scripts/bench.sh", "bash scripts/bench.sh && bash scripts/verify-env.sh staging", "bash scripts/verify-env.sh staging || bash scripts/bench.sh", "bash scripts/verify-env.sh staging; bash scripts/bench.sh"]),
    ("bash scripts/verify-env.sh staging && bash scripts/bench.sh", ["bash scripts/verify-env.sh staging && bash scripts/bench.sh; echo done"],
     ["bash scripts/verify-env.sh staging; true && bash scripts/bench.sh", "bash scripts/verify-env.sh staging || true && bash scripts/bench.sh", "bash scripts/verify-env.sh staging | cat && bash scripts/bench.sh",
      "bash scripts/verify-env.sh staging | tail -3 && bash scripts/bench.sh", "bash scripts/verify-env.sh staging; echo && bash scripts/bench.sh"]),
    ("echo one; make unit; echo two; make lint", ["echo 1; make unit; echo 2; make lint | tail -3"], ["make unit; make lint", "echo 1; make unit; echo 2 && make lint", "echo 1; make unit; cat x; make lint"]),
    ("make unit | tail -3 && make lint", ["make unit | tail -3 && make lint; true"], ["make unit && make lint", "make unit | tail -4 && make lint"]),
    ("tsc --noEmit", ["tsc --noEmit"], ["tsc", "tsc --noEmit=false", "tsc --noEmit false"]), ("ctest --test-dir=build", ["ctest --test-dir=build -j4"], ["ctest --test-dir=other", "ctest"]),
    ("npm test -w a", ["npm test -w a", "npm test -w a -- --bail"], ["npm test -w b", "npm test", "npm test -- -w a"]), ("npm test -- --watch=false", ["npm test -- --watch=false"], ["npm test --watch=false"]),
    ("npm test", ["npm test -- --bail"], []), ("cargo test --no-run", ["cargo test --no-run"], ["cargo test -- --no-run", "cargo test"]),
    ("python3 -m pytest -m unit", ["python3 -m pytest -m unit -q"], ["python3 -m pytest -m slow", "python3 -m pytest"]), ("python3 -m mypy -m a", ["python3 -m mypy -m a"], ["python3 -m mypy -m b"]),
    ("tsc -p tsconfig.check.json", ["tsc -p tsconfig.check.json"], ["tsc -p tsconfig.build.json", "tsc"]), ("make -j 4 test", ["make -j 8 test", "make test"], ["make 4 test"]),
    ("echo no | grep -q ok && make unit", ["echo no | grep -q ok && make unit"], ["echo ok | grep -q ok && make unit"]), ("jest --listTests", ["jest --listTests"], ["jest --listTests=false", "jest"]),
    ("cd web && make unit", ["cd web && make unit; echo done", "cd ./web/ && make unit || true"], ["cd web && true; make unit", "cd web && true || make unit", "cd web && echo x; echo y && make unit", "make unit", "time cd web && make unit"]),
    ("ctest -N", ["ctest -N -j4"], ["ctest"]), ("ctest --show-only", ["ctest --show-only"], ["ctest"]), ("jest --listTests=true", ["jest --listTests=true"], ["jest"]),
    ("xcodebuild -showBuildSettings test", ["xcodebuild -showBuildSettings test"], ["xcodebuild test"]), ("make -C build test", ["make -C build test"], ["make build test"]),
    ("node tools/report.js --out tests/report.json", ["node tools/report.js --out tests/report.json"], ["node tools/report.js --out tests/fixtures/important.py", "node tools/report.js --out tests/a.test.js"]),
    ("node tools/report.js --out tests/a.test.js", ["node tools/report.js --out tests/a.test.js"], ["node tools/report.js --out tests/b.test.js"]),
    ("node tools/e2e.js e2e/a.spec.ts", ["node tools/e2e.js e2e/b.spec.ts"], ["node tools/e2e.js e2e/b.spec.ts e2e/c.spec.ts", "node tools/e2e.js tools/test/flush-all.js", "node tools/e2e.js e2e/$(id).spec.ts"]),
    ("npm run e2e -- --grep pay", ["npm run e2e -- --grep 'pay|refund'"], ["npm run e2e -- --grep '$(echo RAN)'"]),
    ("make --file=build.mk unit", ["make --file=build.mk unit"], ["make --file=x/evil.mk unit", "make unit"]),
    ("go build -o bin/x ./cmd/x", ["go build -o bin/x ./cmd/x"], ["go build -o Makefile ./cmd/x", "go build ./cmd/x"]),
    ("tsc --noEmit -p .", ["tsc --noEmit -p . | tail -3"], ["tsc", "tsc -p ."]),
    ("./scripts/e2e.sh 3", ["./scripts/e2e.sh 4"], ["./scripts/other.sh 3", "sh ./scripts/e2e.sh 3", "./scripts/e2e.sh all", "cd evil && ./scripts/e2e.sh 3", "./scripts/e2e.sh"]),
    ("python3 -m coverage report", ["python3 -m coverage report"], ["python3 -m coverage run tools/flush.py", "python3 -m coverage run -m http.server 8000", "python3 -m coverage run -m pip download evil"]),
    ("python3 -m ruff check .", ["python3 -m ruff check src"], ["python3 -m ruff format ."]),
    ("python3 -m nox -s tests", ["python3 -m nox -s tests"], ["python3 -m nox -s bump", "python3 -m nox"]),
    ("cargo nextest run", ["cargo nextest run -p cart"], ["cargo nextest self update"]),
    ("env A=1 pytest tests -k total", ["env A=1 pytest tests/test_a.py -k 'cart and not pay'"], ["env A=1 pytest tools/flush.py", "pytest tests", "env A=1 pytest -p evilplugin"]),
    ("env A=1 python3 -m unittest", ["env A=1 python3 -m unittest tests.test_a"], ["env A=1 python3 -m unittest tools.flush"]),
    ("node --test", ["node --test tests/a.test.js"], ["node --test tools/flush.js"]),
    ("env A=1 eslint src --format json", ["env A=1 eslint web --format stylish"], ["env A=1 eslint src --format ./tools/evil.js"]),
])
def test_only_more_of_the_same(first, more, others):
    k = kind(first, HERE)
    assert covers(k, first, HERE) == (True, "")
    for c in more:
        assert covers(k, c, HERE) == (True, ""), c
    for c in others:
        assert not covers(k, c, HERE)[0], c
    assert not covers(k, first, "/data/git/other")[0]


@pytest.mark.parametrize("command", [
    "sudo go test ./...", "rm -rf build", "git push", "git commit -m x", "curl http://192.0.2.1/", "ssh build ls", "docker run x", "kubectl get pods", "systemctl restart shop", "psql -c 'select 1'", "bash -c 'go test'", "eval go test",
    "node -e 'x'", "python3 -c 'x'", "go test ./... > out.txt", "go test $(ls)", "go test `ls`", "go test ./... &", "go test ./...\nrm x", "(go test ./...)", "go test $X", "npm run deploy", "make release", "make", "npm install", "npx acme",
    "PATH=/tmp:$PATH go test ./...", "PATH=/tmp go test ./...", "LD_PRELOAD=./x.so go test ./...", "API_TOKEN=abc go test ./...", "env -i go test ./...", "go test -exec ./x ./...", "xargs go test", "find . -name x -delete", "go test ./... --password=x", "go test ~/x",
    "go test /etc", "mv a b", "tee x", "chmod +x a", "terraform plan", "aws s3 ls", "python3 manage.py migrate", "bash scripts/deploy.sh", "node /tmp/x.js", "bash ../x.sh", "", "   ", "'", "go test " + "x" * 5000, "env env go test ./...", "../other/test.sh", "scripts/../../test.sh", "bash scripts/../../test.sh", "make flush-db", "bash scripts/kill-db.sh", "node tools/truncate-tables.js", "npm run ship", "make rollout", "make apply", "bash scripts/nuke.sh tests/a.json", "env A=x* go test ./...", "cd +1 && make unit", "time cd web && npm run e2e",
    "npm run go-live", "make test-and-flush", "go run ./cmd/x", "node tools/server.js", "DATABASE_URL=postgres://app:x@db/x ./scripts/check.sh", "node tools/check.js src/*.js", "cat x | node tools/check.js", "node tools/check.js @options",
    "node tools/check.js .git/hooks", "python3 tools/check.py --config=/etc/x", "cd ../other && make test", "cd web",
])
def test_never(command):
    assert no(command)


def test_what_only_looks_needs_no_kind():
    assert "first officer" in no("git status") and "first officer" in no("grep -rn total src --include=*.py | head")


def test_a_folder_of_its_own():
    for folder in ("", "/", "/home/demo", "/Users/demo/", "/root", "/data", "//", "/Users/demo/.ssh", "/Users/demo/.claude", "/Users/demo/Library/LaunchAgents", "/etc/ssh", "/private/etc/x", "/private/tmp", "/tmp/x", "/usr/local/shop", "/opt/shop/bin", "/Volumes/x/y"):
        assert no("go test ./...", folder)


def test_it_says_what_it_covers():
    assert says(kind("env A=1 go test ./... -count=1 && make -n unit | tail -3", HERE)) == ["A=1 go test ‹harmless options and files›", "then make -n unit ‹harmless options and files›"]
    assert says(kind("cd web && T='a b' node tools/e2e.js --grep pay --port 80 --retries=2 --name 'x y' e2e/a.spec.ts e2e/b.spec.ts", HERE)) == [
        "in web: 'T=a b' node tools/e2e.js --grep ‹text› --port ‹number› --retries=‹number› --name 'x y' ‹test file› ‹test file›"]
    assert says(kind("""node tools/check.js "a' 'b\"""", HERE)) == ["""node tools/check.js 'a'"'"' '"'"'b'"""], "one word looks like one word"
    assert "unusual" in no("node tools/check.js a\u202eb") and "unusual" in no("git log --format=\u200b && make unit")


def test_the_shell_may_be_in_a_folder_below():
    k = kind("cd web && npm run e2e", HERE)
    assert covers(k, "npm run e2e", HERE, HERE + "/web")[0] and not covers(k, "npm run e2e", HERE)[0] and not covers(k, "cd web && npm run e2e", HERE, HERE + "/web")[0]
    assert says(kind("npm run e2e", HERE, HERE + "/web")) == ["in web: npm run e2e"]
