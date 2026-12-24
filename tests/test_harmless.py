import pytest

from pandemonium.harmless import harmless, heard

HERE = "/work/shop"

YES = r"""
python3 -m unittest tests.test_a.CartTest.test_total
python3 -m unittest discover -s tests -p 'test_*.py'
pytest tests src/cart
phpunit tests/CartTest.php
rspec spec/cart_spec.rb
npm test -- cart.test.js
npm test -w packages/cart
npm test --workspace=@shop/cart -- cart.test.js
npm run lint src/a.ts
pytest tests/test_*.py
pytest tests/*_test.py::test_total
python3 -m unittest discover tests "test_*.py"
python3 -m unittest discover -s tests -t .
phpunit --colors=always tests/CartTest.php
jq '.dependencies | keys' package.json
sort a.txt -- b.txt
./gradlew testDebugUnitTest
ls -la
printf '%s\n' done
printf 'Tests: %s, %s\n' a 'b c'
test -f src/a.py && cat src/a.py
git log feature/x..main
ls -la src && cat README.md
cat src/a.py | head -50
grep -rn "def total" src --include=*.py
grep -rn 'price$' src --include=*.py | wc -l
rg "a|b" -g '*.py'
sed -n '10,40p' src/a.py
cat src/*.py tests/*/test_*.py
ls src/*
wc -l ./src/*
grep -n total src/*.go
ls .github/*
find . -name "*.py" -not -path './node_modules/*'
git status --short
git log --oneline -5
git diff main...HEAD
git --no-pager diff HEAD~1 -- src/a.py
git -C sub show HEAD:src/a.py
git branch -a
make test
make -j8 build
make -C sub check
npm test
npm run lint
npm run test:unit -- --watch=false
yarn build
python3 -m unittest -q
python3 -m unittest -q 2>&1 | tail -n 4
python -m pytest -q -n 4 tests/test_a.py::test_b -k "one and not two"
pytest -x > /dev/null
go test ./...
cargo test
cargo clippy
mvn -q -B test -Dtest=CartTest
./gradlew assembleDebug
./gradlew :app:testDebugUnitTest
xcodebuild -scheme Shop -destination 'platform=iOS Simulator,name=iPhone 17' test CODE_SIGNING_ALLOWED=NO
swift build
tsc --noEmit
npx --no-install eslint src
node --check web/js/app.js
timeout 60 make test
cat /work/shop/src/a.py
cd sub && make test
date +%F
echo "done"; ls
command -v node
prettier --check .
pytest -xvs --tb=short --maxfail 1 -p no:cacheprovider --cov=shop --cov-report=term-missing tests
python3 -m unittest discover -s tests -v
ruff check --select=E,F src
black --check --diff src
node --test --test-reporter=spec tests/cart.test.js
grep -rn /api/do src --include=*.py
rg -n -t py /api/do src
ctest --output-on-failure -j8 -R cart
cargo nextest run
cargo test -- --nocapture --test-threads=1
go test -run TestCart -count=1 -race ./...
go vet ./...
jest --ci --runInBand -t "adds a line"
npx --no jest --coverage
xcodebuild -project Shop.xcodeproj -scheme Shop -only-testing:ShopTests/CartTests -derivedDataPath build/DD test
xcodebuild -list
mvn -q -pl cart -am test
gradle test --tests 'shop.CartTest'
npm test -- src/cart.test.ts -t adds
dotnet test --no-build -c Release
tsc -p .
""".strip().splitlines()

NO = r"""
sort --files0-from=names.txt
wc --files0-from names.txt
du --files0-from=names.txt
file -f names.txt
file --files-from names.txt
jq -n 'import "config" as $x {search: "/srv/x"}; $x'
jq -n 'include "config"; .'
uniq -- in -out
black -- --check src
eslint -f evil src
vitest run --reporter=evil
tsc --noEmit false
tsc --noEmit false src/a.ts
phpunit --colors src/pay.php
phpunit src/pay
python3 -m unittest discover . "d*"
python3 -m unittest discover src "*"
python3 -m unittest discover os
python3 -m unittest discover -s os
pytest src/*
pytest s*
rspec lib/*
npm test -- src/*
npm test -- src/ship
npm test evil
npm test -w ../other
npm test -w tools/x.js
npm test --workspace=
npm test -- -w src/ship
npm test -- -t ./x
npm run build:shipIt
npm run test:andShip
./gradlew buildAndShip
./gradlew testAndPay
make testShip
make test-saveIt
node --test src/*
cd tools && python3 -m unittest flush
cd +1 && cat x
npm run test:nuke
python3 -m unittest discover -s tools -p flush.py
python3 -m unittest tools/flush.PY
pytest tools/flush.PY
rspec tools/flush.rb
phpunit tools/Flush.php
npm test -- tools/flush.js
file -0f/etc/hosts
grep -1f/etc/hosts x
grep -1f../other/x y
make test-and-flush
npm run build:live
npm run lint:fix
./gradlew testAndApply
pytest tools/flush.py
python3 -m unittest tools.flush
printf -v PATH tools; go test ./a
printf -v 'a[$(echo RAN >&2)1]' x
printf '%d' 'path[$(echo RAN >&2)1]'
printf '%n' x
test -v 'path[$(echo RAN)1]'
test -t 'path[$(echo RAN)1]'
test -f 'path[$(echo RAN)1]'
test 1 -eq 'path[$(echo RAN)1]'
cat a..b/../../../../etc/hosts
git show main..x/../../y
''=ls
cat ''=ls
rm -rf build
ls; rm x
ls && curl https://example.com
ls | sh
cat a | xargs rm
echo $HOME
echo "$(rm x)"
echo `rm x`
ls & rm x
ls > a.txt
cat < a.txt
ls >> a.txt
ls 2> err.txt
cat .env
cat config/.env.local
cat ~/.ssh/id_rsa
cat /etc/passwd
cat ../other/a.py
grep -r x /
grep password -r .
cat server.key
find . -name "*.py" -delete
find . -exec rm {} \;
find . -name *.py
sed -i 's/a/b/' a.txt
sed -n 'w out.txt' a.txt
sed -n '1e rm x' a.txt
sort -o a.txt b.txt
sort -oa.txt b.txt
uniq a.txt b.txt
tail -f log.txt
git push
git push origin main
git commit -am x
git checkout .
git reset --hard
git branch -D main
git branch new
git -c core.pager=x log
git diff --output=x
git diff --ext-diff
git stash
git remote add x y
git tag v1
make
make deploy
make test-prod
make build deploy
make test SHELL=/tmp/x
make -f other.mk test
npm install
npm run deploy
npm run test-and-publish
npm publish
npx eslint src
python script.py
python -c "print(1)"
python3 -m http.server
python3 -m pip install x
pytest --basetemp=/tmp
node app.js
node -e "1"
go run .
go test -exec=./x ./...
go test -exec ./x ./...
cargo run
cargo publish
cargo clippy --fix
mvn deploy
mvn install
mvn exec:java
mvn test -Dexec.args=x
./gradlew publish
./gradlew installDebug
./gradlew test uninstallAll
./gradlew -I x.gradle test
xcodebuild archive
xcodebuild -scheme Shop -exportArchive test
xcodebuild test OTHER_LDFLAGS=x
swift run
eslint --fix src
prettier --write .
./run.sh
/bin/ls
sudo ls
env
FOO=1 make test
ssh studio.example ls
docker ps
kubectl get pods
psql -c "select 1"
date 010100002030
cd /
cd
cd -
cd .. && ls
jq env a.json
jq '$ENV' a.json
{ ls; }
(ls)
ls "unfinished
ls &&
if true; then rm x; fi
! ls
# rm x
ls \$(x)
kill 1
osascript -e x
open x
tee a.txt
cp a b
mv a b
mkdir x
touch x
chmod +x x
awk '{print}' a.txt
sort --outp=a.txt b.txt
sort -uo a.txt b.txt
sort *
rg x *
git log --outpu=x
git grep -Ovi x
tail -4f log.txt
pytest -o addopts=--basetemp=/x
pytest *
rg --pre=./x y
pytest --pastebin=all
pytest --log-file=app.py
pytest --junitxml=app.py
pytest --cov-report=html:src
pytest -p evil
pytest -c other.ini
pytest --rootdir=/x
pytest @args.txt
python -m pytest --junit-xml app.py
python -m mypy --config-file x.ini src
python -m flake8 --output-file=app.py
go test -coverprofile=main.go ./...
go test --coverprofile main.go ./...
go build -o main.go .
go list -m example.com/any/data@latest
go list -m all
go list example.com/any/data@latest
go test -mod=mod ./...
npm outdated
npm test -- -u
npm test --script-shell=./x
npm ls --script-shell=./x -a
ctest -T Submit
ctest -D Nightly
ctest -S x.cmake
ctest -O main.c
node --test scripts/deploy-prod.js
node --test scripts/all.js
node --test --test-reporter-destination=package.json
node --test --test-reporter=./x.js
file --compile
file --comp x
eslint --cache-location package.json src
eslint -f ./x.js src
eslint --output-file=a.js src
jest --outputFile=package.json
jest --config=x.js
jest -u
vitest run --reporter=./x.js
ruff check --config=fix=true .
ruff check --fix .
ruff format .
black src
prettier --check --write .
prettier --check --plugin=./x.js .
gradle build :run
gradle build :a:run
gradle checkoutBranch
gradle test -Pversion=1
mvn test site
mvn -f other.xml test
xcodebuild -importLocalizations -localizationPath x test
xcodebuild -downloadPlatform iOS build
xcodebuild -resultBundlePath src test
xcodebuild -derivedDataPath src test
cargo nextest self update
cargo build --target-dir=src
cargo test --config x
swift build -Xswiftc -x
dotnet build -o src
dotnet test --logger=trx
dotnet build @x.rsp
tsc @x
tsc --outFile a.ts
tsc src/a.ts
rspec -r ./x
rspec -f Evil
rspec --out a.rb
rg --files /srv/data
grep -r -efoo /srv/bob/x
grep -rnefoo /srv/bob/x
grep -r /srv/data /srv/data
grep -rf/etc/hosts src
grep --reg=foo /srv/bob/x
rg x /srv/data
sed -n '1p' /srv/data
uniq src/*
sort -[o]*
rg -?pre=python3 . evil.py
cd .[.]/other && make test
make -C .[.]/other test
cat .?/other/notes.txt
cat .en?
cat .e*
cat .en[v]
cat src/.[e]nv
cat src/*
cat id_rs?
head auth.jso[n]
grep x conf/*.json
npm run build:submit
npm run build:ios:submit
make test-recreate-db
make all-teardown
make all-down
make build-promote
npm run build:commit
npm run check-in
npm run test:e2e:pay
make test-rm
./gradlew testAndPromote
bun build.ts
bun run test.ts
""".strip().splitlines()


@pytest.mark.parametrize("command", YES)
def test_harmless(command):
    assert harmless(command, HERE) == (True, "")


@pytest.mark.parametrize("command", NO)
def test_not_harmless(command):
    ok, why = harmless(command, HERE)
    assert not ok and why


def test_more_than_a_line():
    assert harmless("make \\\n  test", HERE)[0]
    for bad in ("ls\nrm x", "cat <<EOF\nx\nEOF", "ls\rrm x", "ls\x00", "", " ", "ls \x1b[0m"):
        assert not harmless(bad, HERE)[0], bad
    assert not harmless("cat /work/shop/../other", HERE)[0] and not harmless("cat /work/shopping/x", HERE)[0] and not harmless("cat /work/shop/x", "")[0]


@pytest.mark.parametrize("command", ["xcodebuild -scheme ReleaseUpload build", "xcodebuild -scheme 'Upload to App Store' build", "xcodebuild -target Deploy test", "rg -t py 'gelöscht' src", "ls 'Ηey'", "cat src/*.py"])
def test_what_nobody_should_answer_by_ear(command):
    assert harmless(command, HERE)[0] and not heard(command, HERE)[0]


def test_an_ordinary_scheme_can_be_heard():
    assert heard("xcodebuild -scheme Shop test", HERE) == (True, "")


@pytest.mark.parametrize("command", ['grep -r "" .', "grep -rn KEY .", "grep -r total", 'grep -rh "" src --include ".en*"', "grep -rn total src --include=*", 'grep --recursive "" src', "rg --hidden total", "rg -uu total", "rg -. total", "rg total -g '.*'", "cat .envrc", "cat .env_local", "head .envs/dev",
                                     "gradle buildIOSShip", "npm run test-iOSPay", "make build-IOSShip", "npm run build:testflight", "npm run build:s3", "cargo -q nextest self update", "cargo nextest self update"])
def test_what_shows_too_much_or_sounds_harmless(command):
    assert not harmless(command)[0], command


@pytest.mark.parametrize("command", ["grep -rn total src --include=*.ts", "grep -rln total .", "grep -rn total . --include=*.py", "grep -rn total src tests --include=*.ts | head", "rg -l total", "rg total -g '*.ts'", "rg total -g '!dist' -t ts", "cargo nextest run", "gradle testIOSCart"])
def test_and_what_is_fine(command):
    assert harmless(command)[0], (command, harmless(command))


@pytest.mark.parametrize("command", ["grep -rn API src", "grep -r -el .", "grep -r -- API . -l", "grep -r -e API -e -l .", "grep --recu API .", "grep -d recurse API .", "grep --directories=recurse API .", "rg -tall API .",
                                     "rg -t sh API .", "rg -ntsh API .", "rg --type=all API .", "rg --type-add 'x:.e*' -tx API .", "rg --ignore-file=ign API .", "git grep --no-index API", "git grep --untracked API",
                                     "git diff --no-index a .", "git diff --no-ind a .", "diff -rN a .", "diff -N a .", "diff --recursive a b", "git branch ''1>/dev/null", "uniq s ''1>/dev/null"])
def test_nothing_harmless_shows_files_that_nobody_named(command):
    assert not harmless(command)[0]


@pytest.mark.parametrize("command", ["grep -rln API src", "grep -rn API src --include=*.py", "grep -n os.environ src/a.py", "rg -t py API", "rg -tpy API src", "git diff --no-color", "git status --untracked-files", "diff a.py b.py", "make test 2>/dev/null"])
def test_the_usual_ways_to_look_stay_harmless(command):
    assert harmless(command)[0]


@pytest.mark.parametrize("command", ["grep API .", "grep API src", 'grep "" src', "grep API src/", "grep -n API src lib", "grep API conf.d", "grep API v1.2", "grep API", "grep -r API", "grep -r --exclude -l API .", "grep -r --exclude -c API .",
                                     "grep -r --exclude-dir -l API .", "grep -r --include '!x.py' API .", "grep -r --exclude=!.env --include=*.py API .", "grep -A -l API .", "grep -rA -l API .", "grep -r API . -l", "grep -e", "grep -r -f x .",
                                     "rg API -g'*' .", "rg -g'*v' API .", "rg -ng'*' API .", "rg -g=* API", "rg -g '*' API", "rg --glob '*' API", "rg --glob=.* API", "rg -g 'src/**' API", "rg -nt sh API", "rg -t=all API", "rg -t py -tsh API",
                                     "rg -L API", "rg API", "rg API .", "rg -n API src", "rg API -g '!dist'", "ls | rg API .", "npm test 2>&1 | grep -5 API", "cat a.txt | grep -n -2 API", "grep -r --exclude=*.js --include=*.py API .", "rg -nu API", "rg --follow API", "cat x | grep -r API", "ls | grep API .", "diff . src", "diff a b", "diff -r a.py b.py", "diff --to-file=src a.py", "diff --from-file . a.py", "diff -x a.py . src",
                                     "git diff /dev/null /srv/shop/x", "git -C sub diff /srv/shop/a /srv/shop/b"])
def test_no_folder_is_searched_without_saying_what_for(command):
    assert not harmless(command, "/srv/shop")[0]


@pytest.mark.parametrize("command", ["grep -rl TODO src", "grep -rnE 'a|b' src/*.py", "grep -r foo README.md", "grep -e foo a.py", "grep -n -- '-x' a.py", "grep -Pn 'a+' a.py", "grep -5 foo a.py", "cat a.txt | grep -A5 foo", "grep -r --include=*.py --exclude=b.py foo .", "grep --with-filename foo a.py b.yaml",
                                     "grep -n -A 3 -B2 foo src/a.go", "grep foo Makefile", "make test | grep -i fail", "ls -la | grep -v total", "grep -c foo src", "rg -trust foo", "cat a.txt | rg foo", "rg foo a.py b.yaml", "rg -nt py foo", "rg --type-list", "rg --files src", "rg -c foo src lib",
                                     "rg -A3 -g '!dist' -t go foo", "rg -t md -e foo -e bar", "rg -g'*.py' foo", "diff a.py b.py", "diff -u old.txt new.txt", "diff -U5 a.json b.json", "git diff main feature", "git diff HEAD~1 -- src/a.py"])
def test_a_search_that_says_what_for_is_harmless(command):
    assert harmless(command, "/srv/shop") == (True, "")
