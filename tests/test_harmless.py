import pytest

from pandemonium.harmless import harmless

HERE = "/work/shop"

YES = r"""
ls -la
ls -la src && cat README.md
cat src/a.py | head -50
grep -rn "def total" src
grep -rn 'price$' src | wc -l
rg "a|b" -g '*.py'
sed -n '10,40p' src/a.py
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
""".strip().splitlines()

NO = r"""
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
