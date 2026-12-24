"""Whether a command only reads, builds or tests.

The first officer may answer nothing else. So this is a list of what is allowed, not of what is forbidden:
a command that is not understood completely, word for word, is not harmless.
"""

import os
import re

SECRET = re.compile(r"(?i)\.env\b|\.(pem|key|p12|pfx|jks|kdbx?|keystore|ppk|asc|gpg)\b|id_(rsa|dsa|ecdsa|ed25519)|credential|secret|passw|token|\.(ssh|aws|oci|gnupg|kube|docker|netrc|npmrc|pypirc|pgpass|claude|codex)\b|wallet|keychain|auth\.json|shadow|private")
RISKY = re.compile(r"(?i)deploy|publi|releas|push|upload|install|clean|prod|reset|drop|migrat|delet|remov|seed|destroy|sign|notar|archive|exec|send|mail")
# More of these, for the names of scripts and tasks: "test-and-flush" starts well.
HEAVY = re.compile(r"(?i)sudo|force|overwrit|\bdrop|wipe|purge|erase|restart|shutdown|rollback|rollout|uninstall|nuke|flush|truncat|kill|apply|(?<![a-z])ship(?![a-z])|go-?live|(?<![a-z])live(?![a-z])|start|stop|(?<!a)sync|(?<!pre)(?<!suf)fix(?!ture)|write|update|upgrade|(?<!in)format|://")
# And these, which say what a task does rather than what it looks at.
DEED = re.compile(r"(?i)submit|creat|teardown|tear-down|(?<![a-z])(down|up|rm|pay|post|tag|store|copy|move|save)(?![a-z])|promot|commit|check-?in(?![a-z])|provision|approv|merg|restor|import|export|notif|charg")
# Which files a pattern may name when their contents are shown: code. What else it could find, nobody sees in the command.
CODE = re.compile(r"\.(py|js|mjs|cjs|ts|tsx|jsx|go|rs|java|kt|kts|swift|c|h|cc|cpp|hpp|m|mm|cs|rb|php|css|scss|html|vue|svelte|md|rst|sql|proto|gradle)\Z")
QUIET = re.compile(r"(?:[12]?>&[12]|&>\s*/dev/null|[12]?>\s*/dev/null)(?=$|[\s;|&])")
TARGET = re.compile(r"^(test|tests|check|lint|build|all|compile|typecheck|type-check|unit|vet|verify|coverage)([-_:.][A-Za-z0-9]+)*\Z")
JOINED = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")          # buildAndShip
PLAIN = re.compile(r"^-{0,2}[\w@%+=:,./\[\]*-]*\Z")


class No(Exception):
    pass


class Word(str):
    glob = False                        # an unquoted * or ?: the shell puts file names there


class Words(list):
    link = ""                           # what stands before it: && || | or ;


def split(command):
    """The simple commands in a line, each a list of words. Raises No for everything that needs a real shell to understand."""
    out, words, now, glob, i = [], Words(), None, False, 0

    def end():
        nonlocal now, glob
        if now is not None:
            w = Word(now)
            w.glob = glob
            words.append(w)
        now, glob = None, False
    while i < len(command):
        c = command[i]
        if c in " \t":
            end()
        elif command.startswith("\\\n", i):
            i += 1
        elif c == "'":
            j = command.find("'", i + 1)
            if j < 0:
                raise No("a quote stays open")
            now, i = (now or "") + command[i + 1:j], j
        elif c == '"':
            j, text = i + 1, ""
            while True:
                if j >= len(command):
                    raise No("a quote stays open")
                d = command[j]
                if d == '"':
                    break
                if d in "$`":
                    raise No("it puts in the result of something else")
                if d == "\\":
                    j += 1
                    d = command[j:j + 1] if command[j:j + 1] in ('"', "\\") else "\\" + command[j:j + 1]
                    if d in ("\\$", "\\`", "\\\n"):
                        raise No("it has an unusual character")
                text += d
                j += 1
            now, i = (now or "") + text, j
        elif c == "\\":
            d = command[i + 1:i + 2]
            if not d or d not in ".()*?[]|+ '\"&;/":
                raise No("it has an unusual character")
            now, i = (now or "") + d, i + 1
        elif (now is None or now in ("1", "2")) and QUIET.match(command, i - len(now or "")):
            m = QUIET.match(command, i - len(now or ""))
            now, i = None, m.end() - 1
        elif c in "&|;":
            end()
            two = command[i:i + 2]
            if two in ("&&", "||"):
                i += 1
            elif c == "&" or two == "|&":
                raise No("it goes on in the background")
            out.append(words)
            words = Words()
            words.link = two if two in ("&&", "||") else c
        elif c in "$`<>(){}\n\r#!~^=" and (c not in "#!~^=" or now is None) or ord(c) < 32:
            raise No("it does more than run a command")
        else:
            glob = glob or c in "*?["
            now = (now or "") + c
        i += 1
    end()
    out.append(words)
    if out and not out[-1] and command.rstrip().endswith(";"):
        out.pop()
    if not out or not all(out):
        raise No("it is not complete")
    return out


def does(name):
    """Whether the name of a task says that it does more than look, build or test."""
    return any(x.search(n) for n in (name, JOINED.sub("-", name)) for x in (RISKY, HEAVY, DEED))


def flags(args):
    return [a for a in args if a.startswith("-") and a != "-"]


def rest(args):
    end = args.index("--") if "--" in args else len(args)           # after it, "-out" is a file as well
    return [a for a in args[:end] if not a.startswith("-") or a == "-"] + list(args[end + 1:])


def none(args, *bad):
    """None of these options, also not shortened (--outp) or joined with others (-uo)."""
    for a in args:
        name = a.split("=")[0]
        for b in bad:
            if a == b or b.startswith("--") and len(name) > 2 and name.startswith("--") and (name.startswith(b) or b.startswith(name)) or len(b) == 2 and re.match(r"^-\w*%s" % b[1], a):
                raise No("%s can change something" % a)


def simple(args):
    for a in args:
        if not PLAIN.match(a) or RISKY.search(a) or a.startswith("@"):      # @file: more options, from a file
            raise No("%s is not something I know" % a)


VALUE = re.compile(r"^[\w\s@%+=:,./\[\]()*|^$-]*\Z")


def program(options, first=(), need=(), words=simple, through=False, **values):
    """A program with every option it may get. "-k=" takes a value, as the next word or after "=", and "--color==" only after "="; `values` says which ones are fine (tb="short|long").

    An option that is not here is not harmless: many write a report over any file, load code or send something.
    After "--" come files, also when they look like options (black -- --check src); with `through`, options for what it starts."""
    known, tied = {o.rstrip("="): o.endswith("=") for o in options.split()}, {o.rstrip("=") for o in options.split() if o.endswith("==")}

    def check(args):
        if not through and "--" in args and flags(args[args.index("--") + 1:]):
            raise No("an option there is taken for a file")
        it, left = iter(args), []
        for a in it:
            name, given, value = a.partition("=")
            if a == "--":
                continue
            if not a.startswith("-") or a == "-":
                if a.lower() in ("true", "false"):              # some take it as the value of the option before: --noEmit false
                    raise No("I do not know what %s does there" % a)
                left.append(a)
            elif known.get(name) and (given or name not in tied):
                value = value if given else next(it, None)
                fine = values.get(name.strip("-").replace("-", "_"))
                if value is None or value.startswith("-") or not VALUE.match(value) or fine and not re.match("(%s)\\Z" % fine, value):
                    raise No("I do not know %s with %s" % (name, value or "nothing"))
            elif name in known:
                if given and value not in ("true", "false"):
                    raise No("I do not know %s" % a)
            elif not (re.match(r"^-[a-zA-Z]\d+\Z", a) and a[:2] in known or re.match(r"^-[a-zA-Z]{2,5}\Z", a) and all(known.get("-" + c) is False for c in a[1:])):
                raise No("I do not know its option %s" % name)
        if first and (not left or left[0] not in first):
            raise No("I only know %s" % ", ".join(first))
        if any(n not in args for n in need):
            raise No("without %s it changes files" % need[0])
        words(left[1:] if first else left)
    return check


READ = {
    "ls": (), "pwd": (), "cat": (), "nl": (), "wc": ("--files0-from",), "head": (), "cut": (), "tr": (), "diff": (), "cmp": (), "comm": (), "file": ("-C", "-m", "--compile", "--magic-file", "-f", "--files-from"), "stat": (), "du": ("--files0-from",), "df": (), "which": (),
    "echo": (), "true": (), "false": (), "basename": (), "dirname": (), "realpath": (), "readlink": (), "tac": (), "rev": (), "seq": (), "paste": (), "fold": (), "column": (),
    "md5": (), "md5sum": (), "shasum": (), "sha256sum": (), "strings": (), "uname": (), "tail": ("-f", "-F", "--follow", "--retry"), "grep": (), "egrep": (), "fgrep": (), "rg": ("--pre", "--hostname-bin"),
    "sort": ("-o", "--output", "-T", "--temporary-directory", "--compress-program", "--files0-from"), "tree": ("-o", "-R"), "jq": ("-f", "--from-file", "-L"),
}
GIT = {"status", "log", "diff", "show", "rev-parse", "ls-files", "ls-tree", "blame", "describe", "shortlog", "rev-list", "cat-file", "merge-base", "name-rev", "grep", "count-objects"}


def git(args):
    args = list(args)
    while args and args[0] in ("--no-pager", "-C"):
        if args.pop(0) == "-C":
            if not args:
                raise No("it is not complete")
            args.pop(0)
    if not args:
        raise No("it is not complete")
    what, args = args[0], args[1:]
    none(args, "--output", "--ext-diff", "--textconv", "--open-files-in-pager", "-O", "--exec", "--upload-pack", "--filters")
    if what in GIT:
        return
    look = {"branch": r"^(-a|-r|-v|-vv|--list|--show-current|--all)\Z", "tag": r"^(-l|--list)\Z", "remote": r"^(-v|--verbose)\Z"}
    if what in look and all(re.match(look[what], a) for a in args):
        return
    if (what, args[0] if args else "") in (("stash", "list"), ("stash", "show"), ("worktree", "list")):
        return
    raise No("git %s can change something" % what)


def sed(args):
    if not args or args[0] != "-n" or len(args) < 2 or not re.match(r"^\s*\d+(,(\d+|\$))?p(;\s*\d+(,(\d+|\$))?p)*\s*\Z", args[1]) or flags(args[2:]):
        raise No("sed can change files")


def find(args):
    if any(getattr(a, "glob", False) for a in args):
        raise No("it needs quotes around its pattern")
    known = {"-name", "-iname", "-path", "-ipath", "-type", "-maxdepth", "-mindepth", "-size", "-mtime", "-mmin", "-newer", "-not", "-o", "-a", "-or", "-and", "-prune", "-print", "-print0", "-empty", "-regex", "-iregex", "-E", "-H", "-L", "-xdev", "-ls", "(", ")", "!"}
    for a in flags(args):
        if a not in known and not re.match(r"^-\d+[kMGcwmhd]?\Z", a):
            raise No("find %s can change something" % a)


def make(args):
    it, some = iter(args), False
    for a in it:
        some = some or bool(TARGET.match(a))
        if a == "-C":
            next(it, None)
        elif not re.match(r"^(-j\d*|-s|-k|-n|--no-print-directory|\d+)\Z", a) and (not TARGET.match(a) or does(a)):
            raise No("I do not know what %s does" % a)
    if not some:
        raise No("I do not know what that does")


PART = re.compile(r"^@?[\w-]+(/[\w-]+)*\Z")


def npm(args):
    """Before "--", the options are its own: in which part of the project the script is."""
    end = args.index("--") if "--" in args else len(args)
    own, i = [], 0
    while i < end:
        a, _, value = args[i].partition("=")
        if a in ("-w", "--workspace"):
            i += not value
            if not PART.match(value or (args[i] if i < end else "")):
                raise No("I do not know that part of the project")
        elif args[i] not in ("--workspaces", "--if-present"):
            own.append(args[i])
        i += 1
    package(own + list(args[end:]))


def package(args):
    """npm, pnpm, yarn, bun"""
    args = [a for a in args if a not in ("-s", "--silent")]
    if args[:1] in (["ls"], ["list"], ["--version"], ["-v"]) and len(args) < 3:
        return simple(args)
    if args[:1] == ["run"] or args[:1] == ["run-script"]:
        args = args[1:]
    if not args or not (args[0] == "t" or TARGET.match(args[0])) or "." in args[0]:          # build.ts is a file: bun would run it
        raise No("I do not know what that script does")
    simple(args[:1])
    if does(args[0]):
        raise No("I do not know what that script does")
    # Which program the script starts is not known, and to some of them an option here is a switch: then the word after it is a file to run.
    sought = r"[^./\\]*"
    program("--watch --watchAll --no-watch --ci --coverage --no-coverage --runInBand --run --verbose --bail --passWithNoTests -w= -t= --testNamePattern= --grep= --filter=",
            words=simple if re.match(r"lint|vet|type-?check|compile|build", args[0]) else named, through=True, w=r"\d+%?", t=sought, testNamePattern=sought, grep=sought, filter=r"[@\w-]*")(args[1:])


def python(args):
    args = list(args)
    while args and args[0] in ("-I", "-B", "-u", "-s", "-E", "-q"):
        args.pop(0)
    if args == ["--version"] or args == ["-V"]:
        return
    if len(args) < 2 or args[0] != "-m" or args[1] not in MODULE:
        raise No("I cannot tell what that Python code does")
    MODULE[args[1]](args[2:])


def maven(args):
    goals = ("test", "compile", "verify", "package", "validate", "test-compile")
    left = [a for a in args if not re.match(r"^-(D(test|it\.test)=[\w.#*+,!-]+|DskipTests(=true)?|Dsurefire\.(failIfNoSpecifiedTests|failIfNoTests|useFile)=\w+)\Z", a)]

    def words(some):
        if not some or any(a not in goals for a in some):
            raise No("I do not know what that does")
    program("-q -B -o -am -e -ntp --quiet --batch-mode --offline --no-transfer-progress --also-make -pl= --projects=", words=words)(left)


def gradle(args):
    def words(some):
        if not some or any(not re.match(r"^:?([\w-]+:)*(test|build|check|lint|assemble|compile|bundle)(?![a-z])\w*\Z", a) or does(a) for a in some):
            raise No("I do not know what that does")
    program("-q --quiet --offline --stacktrace --no-daemon --info --continue --parallel --console= --tests= --warning-mode=", words=words)(args)


def xcode(args):
    left = [a for a in args if not re.match(r"^(CODE_SIGNING_(ALLOWED|REQUIRED)=NO|-(only|skip)-testing:[\w/ -]+)\Z", a)]
    look = ("-list", "-version", "-showsdks", "-showdestinations", "-showBuildSettings")

    def words(some):
        if any(a not in ("build", "test", "build-for-testing", "test-without-building", "analyze") for a in some) or not some and not any(a in look for a in args):
            raise No("I do not know what that does")
    program(" ".join(look) + " -json -quiet -alltargets -scheme= -project= -workspace= -target= -configuration= -destination= -destination-timeout= -sdk= -arch= -testPlan= -enableCodeCoverage= -parallel-testing-enabled= -derivedDataPath=",
            words=words, derivedDataPath=r"(\./)?(build|\.build|DerivedData)(/[\w-]+)*")(left)


def go(args):
    def words(some):
        simple(some)
        if any("@" in a for a in some):
            raise No("it would look that up on the internet")
    program("-v -race -short -cover -failfast -benchmem -json -trimpath -deps -run= -skip= -count= -timeout= -parallel= -p= -bench= -benchtime= -tags= -shuffle= -covermode= -coverpkg= -mod= -vet=",
            first=("build", "test", "vet", "list", "version"), words=words, mod="vendor|readonly")(["-" + a.lstrip("-") if a.startswith("--") and len(a) > 2 else a for a in args])


def npx(args):
    if args[:1] not in (["--no-install"], ["--no"]) or len(args) < 2 or args[1] not in ("tsc", "eslint", "jest", "vitest", "prettier"):
        raise No("npx can load a program from the internet")
    PROGRAM[args[1]](args[2:])


def node(args):
    def words(some):
        simple(some)
        if any(vague(a) or not re.search(r"(^|[/._-])(tests?|spec|__tests__)([/._-]|$)", a) for a in some):
            raise No("I cannot tell what that program does")
    if args in (["--version"], ["-v"]) or args[:1] == ["--check"] and len(args) > 1 and not flags(args[1:]):
        return
    if args[:1] != ["--test"]:
        raise No("I cannot tell what that program does")
    program("--test-only --test-force-exit --test-name-pattern= --test-skip-pattern= --test-concurrency= --test-timeout= --test-reporter=", words=words, test_reporter="spec|tap|dot|junit|lcov")(args[1:])


def typescript(args):
    def words(some):
        simple(some)
        if some and "--noEmit" not in args:
            raise No("without --noEmit it writes files")
    program("--noEmit --strict --pretty --skipLibCheck --version -v --listFiles --noUnusedLocals --noUnusedParameters -b --build -p= --project=", words=words)(args)


def nextest(args):
    if args[:1] == ["nextest"] and args[1:2] not in (["run"], ["list"]):
        raise No("I only know nextest run and list")
    CARGO(args)


COMMON = "--version -q --quiet -v --verbose --color --no-color "
FORMAT = "[a-z]+(-[a-z]+)*"            # a name, not the path of a program to load
LINTED = "stylish|json|json-with-metadata|html|compact|unix|visualstudio|junit|tap|checkstyle|jslint-xml|codeframe|table"
CARGO = program(COMMON + "--release --workspace --all --all-targets --all-features --no-default-features --lib --bins --tests --examples --locked --offline --frozen --no-run --no-fail-fast --nocapture --ignored --include-ignored --exact "
                "--show-output --duplicates -d --features= -p= --package= --bin= --test= --example= --exclude= -j= --jobs= --test-threads= --message-format= --skip= --depth= -i= --invert= -D= -W= -A=",
                first=("build", "test", "check", "clippy", "nextest", "tree"), through=True)
TESTS = re.compile(r"(^|[/._-])(tests?|specs?|__tests__|e2e|conftest)([/._-]|$)|[a-z0-9](Tests?|Spec)(\.\w+)?$")


def vague(a):
    """Whether a pattern could name something else than tests: src/*, but not tests/test_*.py"""
    name = a.split("::")[0]
    return bool(re.search(r"[*?\[]", name)) and not any(TESTS.search(re.sub(r"\*+|\?|\[[^\]]*\]", x, name.rstrip("/").split("/")[-1])) for x in ("_", "x"))


def named(args):
    """Only what is named like tests: a word such as src/ship could be the file src/ship.js."""
    simple(args)
    for a in args:
        if vague(a) or not TESTS.search(a):
            raise No("%s does not look like a test" % a)


def tests(args):
    """Folders, and files that are named like tests: most of these programs run whatever file they are given."""
    simple(args)
    for a in args:
        name = a.split("::")[0]
        if vague(a) or "." in name.rstrip("/").split("/")[-1].strip(".") and not TESTS.search(name):
            raise No("%s does not look like a test" % a)


def modules(args):
    """unittest takes names of modules, and imports each of them."""
    simple(args)
    if args[:1] == ["discover"]:                            # a folder (a name that is none would be imported), a pattern, and where the project begins
        if len(args) > 4 or args[1:2] and not re.match("(%s)\\Z" % PLACE, args[1]) or args[2:3] and not re.match("(%s)\\Z" % NAMED, args[2]):
            raise No("I cannot tell which files that runs")
        return
    for a in args:
        if not TESTS.search(a):
            raise No("%s does not look like a test" % a)


NAMED = r"[\w*?]*(test|spec)[\w*?.]*"
PLACE = r"\.|[\w./-]*/|([\w./-]*[/._-])?(tests?|specs?|e2e|__tests__)([/._-][\w./-]*)?"
PYTEST = program(COMMON + "-x -s -l --lf --last-failed --ff --failed-first --nf --exitfirst --showlocals --co --collect-only --no-header --no-summary --disable-warnings --no-cov --stepwise --sw --strict-markers --strict-config "
                 "-ra -rA -rf -rs -rx -rfE -rN -k= -m= -n= -p= --maxfail= --tb= --durations= --durations-min= --timeout= --dist= --cov= --cov-report= --capture= --import-mode= --ignore= --deselect=", p="no:[a-z]+", cov_report="term|term-missing", words=tests)
MODULE = {
    "pytest": PYTEST,
    "unittest": program("-q -v -b -f -c --quiet --verbose --buffer --failfast --catch --locals -k= -s= -t= -p= --durations=", words=modules, p=NAMED, s=PLACE),
    "mypy": program(COMMON + "--strict --ignore-missing-imports --show-error-codes --pretty --no-error-summary --no-incremental --namespace-packages --explicit-package-bases --check-untyped-defs --exclude= -p= -m= --package= --module= --python-version="),
    "flake8": program(COMMON + "--count --statistics --show-source --max-line-length= --max-complexity= --select= --ignore= --extend-ignore= --exclude= -j="),
    "ruff": program(COMMON + "--no-fix --no-cache --statistics --preview --show-files --select= --ignore= --extend-select= --extend-ignore= --exclude= --line-length= --target-version= --output-format=", first=("check",)),
    "black": program(COMMON + "--check --diff --fast -l= --line-length= -t= --target-version= --exclude= --include=", need=("--check",)),
    "py_compile": program("-q"), "compileall": program("-q -f"),
}


PROGRAM = {
    "git": git, "sed": sed, "find": find, "make": make, "gmake": make, "npm": npm, "pnpm": package, "yarn": package, "bun": package, "python": python, "python3": python,
    "mvn": maven, "./mvnw": maven, "gradle": gradle, "./gradlew": gradle, "go": go, "npx": npx, "node": node, "xcodebuild": xcode, "cargo": nextest, "tsc": typescript,
    **{k: MODULE[k] for k in ("pytest", "mypy", "flake8", "ruff", "black")},
    "swift": program("-v -q --verbose --quiet --parallel --enable-code-coverage --list-tests -c= --configuration= --filter= --skip= --product= --target= -j= --jobs=", first=("build", "test")),
    "eslint": program(COMMON + "--no-eslintrc --no-cache --no-error-on-unmatched-pattern --report-unused-disable-directives --ext= --max-warnings= --ignore-pattern= -f= --format=", f=LINTED, format=LINTED),
    "prettier": program(COMMON + "--check -c -l --list-different --no-config --ignore-unknown -u --no-error-on-unmatched-pattern --log-level= --loglevel= --parser=", need=("--check",), parser=FORMAT),
    "shellcheck": program("-x -a --version -s= --shell= -S= --severity= -e= --exclude= -f= --format= --color==", f=FORMAT, format=FORMAT),
    "jest": program(COMMON + "--ci --runInBand -i --coverage --no-coverage --silent --bail -b --passWithNoTests --no-cache --watch --watchAll --no-watch --listTests --onlyChanged --detectOpenHandles --forceExit "
                    "-t= --testNamePattern= --testPathPattern= --testPathPatterns= --maxWorkers= -w= --selectProjects="),
    "vitest": program(COMMON + "--coverage --silent --passWithNoTests -t= --testNamePattern= --bail= --retry= --project= --reporter=", first=("run",), reporter="default|basic|verbose|dot|tree|json|tap|tap-flat|junit|html|minimal|github-actions|hanging-process"),
    "ctest": program("--output-on-failure -V -VV -Q -N --verbose --quiet --show-only --progress --rerun-failed --stop-on-failure --version -R= --tests-regex= -E= --exclude-regex= -L= -LE= -C= --build-config= -j= --parallel= --timeout= --test-dir="),
    "phpunit": program(COMMON + "--testdox --stop-on-failure --stop-on-error --no-coverage --no-progress --list-tests --colors== --filter= --testsuite= --group= --exclude-group=", words=named),
    "rspec": program(COMMON + "--fail-fast --backtrace -b --dry-run --profile -f= --format= -e= --example= -t= --tag= --order= --seed=", f="p|progress|d|documentation|j|json", format="p|progress|d|documentation|j|json", words=tests),
    "dotnet": program(COMMON.replace("-v --verbose", "-v= --verbosity=") + "--no-restore --no-build --nologo --list-tests -c= --configuration= -f= --framework= --filter=", first=("build", "test")),
}
GREP = ("grep", "egrep", "fgrep", "rg")
SHOWS = GREP + ("cat", "nl", "head", "tail", "cut", "diff", "comm", "tac", "rev", "paste", "fold", "column", "strings", "sort", "jq", "sed")
SEEK = re.compile(r"^(-[rRnilwoIHhsEFvcquSUNaz]+|-[ABCm]\d*|--(include|exclude|exclude-dir|glob|type|color|line-number|ignore-case|count|files-with-matches|hidden|no-heading|word-regexp|fixed-strings|heading)(=.*)?|-[gt])\Z")


def date(args):
    if any(not a.startswith("+") and a != "-u" for a in args):
        raise No("date can set the clock")


def printf(args):
    """It can set a variable (-v), and zsh works out what a number format gets, even $(...) in it. Only text is harmless."""
    if not args or not re.match(r"^(%s|\\[nt]|[\w .,:=/#*-])*\Z", args[0]) or args[0].startswith("-"):
        raise No("printf can do more than print")


def exists(args):
    """test -f file. With other options, or a name with brackets, a shell may work out more than that."""
    if len(args) != 2 or args[0] not in ("-e", "-f", "-d", "-s", "-r", "-x", "-L") or not re.match(r"^[\w./@+-]+\Z", args[1]):
        raise No("I only know whether a file is there")


def cd(args):
    if len(args) != 1 or args[0].startswith(("-", "+")):
        raise No("it leaves the folder")


def one(words, folder):
    """One simple command. Raises No unless it is harmless."""
    name, args = words[0], words[1:]
    if name == "timeout" and len(args) > 1 and re.match(r"^\d+[smh]?\Z", args[0]):
        return one(args[1:], folder)
    if name == "time" and args:
        return one(args, folder)
    if name not in ("ls", "cat", "wc", "head", "stat", "file", "du", "grep") and any(getattr(a, "glob", False) and a[0] in "*?[" for a in args):
        raise No("a file name could be taken for an option")
    for a in args:
        if getattr(a, "glob", False):
            if name == "uniq" or a.startswith("-") or re.search(r"(^|/)\.[^/]*[*?\[]", a) or re.search(r"[*?\[]", a) and name in SHOWS and not CODE.search(a):
                raise No("I cannot tell which files %s is" % a)
    if name == "command" and args[:1] == ["-v"] and len(args) == 2:
        return
    # What grep looks for may look like a path, as long as its options leave no doubt which word that is.
    sought = next((i for i, a in enumerate(args) if not a.startswith("-")), None) if name in GREP and all(SEEK.match(a) for a in flags(args)) else None
    for i, a in enumerate(args):
        if a.startswith("="):
            raise No("zsh puts the path of a program there")
        text = a.split("=", 1)[1] if a.startswith("-") and "=" in a else re.sub(r"^-\w*?(?=[/~.])", "", a)
        if SECRET.search(a):
            raise No("%s looks like a secret" % a)
        if text.startswith("~") or ".." in re.split(r"[/:]", text):
            raise No("%s is outside its folder" % a)
        if text.startswith("/") and text != "/dev/null" and i != sought:
            if not folder or not (os.path.normpath(text) + "/").startswith(os.path.normpath(folder) + "/"):
                raise No("%s is outside its folder" % a)
    if name == "cd":
        cd(args)
    elif name == "date":
        date(args)
    elif name == "printf":
        printf(args)
    elif name == "test":
        exists(args)
    elif name == "uniq":
        if len(rest(args)) > 1:
            raise No("uniq would write a file")
    elif name in READ:
        none(args, *READ[name])
        if name == "jq" and re.search(r"(?i)\benv\b|input_filename", " ".join(args)):
            raise No("it reads the environment")
        if name == "jq" and re.search(r"(?<![.\w\"])(import|include)\b", " ".join(args)):
            raise No("it reads a file that it names itself")
    elif name in PROGRAM:
        PROGRAM[name](args)
    else:
        raise No("%s is not on the list of harmless commands" % (name[:40] or "that"))


# What the names of scripts and tasks may be made of when somebody only hears them.
HEARD = re.compile(r"^(t|test|tests|testing|check|checks|lint|build|all|compile|typecheck|type|types|unit|vet|verify|coverage|cov|integration|e2e|ci|fast|slow|quick|smoke|race|short|debug|js|ts|py|go|rust|css|web|api|ui|core|lib|app"
                   r"|server|client|backend|frontend|docs|main|assemble|classes)\Z")


def heard(command, folder=""):
    """The same for a yes that is only spoken. Whoever hears a command cannot see what a pattern stands for, or in which folder it runs."""
    ok, why = harmless(command, folder)
    if not ok:
        return ok, why
    for words in split(command.strip()):
        words = list(words)
        while words and (words[0] == "time" or words[0] == "timeout"):
            words = words[1 if words[0] == "time" else 2:]
        name, args = words[0], words[1:]
        if any(getattr(a, "glob", False) for a in args):
            return False, "it names files with a pattern"
        if not all(a.isascii() for a in args):
            return False, "I cannot read all of it aloud"
        if name == "xcodebuild" and any(does(args[i + 1]) for i, a in enumerate(args[:-1]) if a in ("-scheme", "-target", "-testPlan")):
            return False, "I do not know what that scheme does"
        if name in ("cd", "git") and (name == "cd" or "-C" in args) or name in ("make", "gmake") and "-C" in args:
            return False, "it runs in another folder"
        if name in ("make", "gmake", "npm", "pnpm", "yarn", "bun", "gradle", "./gradlew"):
            tasks = [a for a in rest(args) if not a.isdigit() and a not in ("run", "run-script")]
            tasks = tasks if name in ("make", "gmake", "gradle", "./gradlew") else tasks[:1]
            for a in tasks:
                if not all(HEARD.match(part.lower()) for part in re.findall(r"[A-Z]?[a-z0-9]+|[A-Z]+", a)):
                    return False, "I do not know what %s does" % a
    return True, ""


def harmless(command, folder=""):
    """(True, "") or (False, why not)."""
    try:
        for words in split(command.strip()):
            one(words, folder)
        return True, ""
    except No as e:
        return False, str(e)
    except (IndexError, ValueError, StopIteration):
        return False, "I do not understand it"
