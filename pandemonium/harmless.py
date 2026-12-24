"""Whether a command only reads, builds or tests.

The first officer may answer nothing else. So this is a list of what is allowed, not of what is forbidden:
a command that is not understood completely, word for word, is not harmless.
"""

import os
import re

from .agent.text import No, split

SECRET = re.compile(r"(?i)\.env(?!iron)|\.(pem|key|p12|pfx|jks|kdbx?|keystore|ppk|asc|gpg)\b|id_(rsa|dsa|ecdsa|ed25519)|credential|secret|passw|token|\.(ssh|aws|oci|gnupg|kube|docker|netrc|npmrc|pypirc|pgpass|claude|codex)\b|wallet|keychain|auth\.json|shadow|private")
RISKY = re.compile(r"(?i)deploy|testflight|(?<![a-z0-9])s3(?![a-z0-9])|publi|releas|push|upload|install|clean|prod|reset|drop|migrat|delet|remov|seed|destroy|sign|notar|archive|exec|send|mail")
# More of these, for the names of scripts and tasks: "test-and-flush" starts well.
HEAVY = re.compile(r"(?i)sudo|force|overwrit|\bdrop|wipe|purge|erase|restart|shutdown|rollback|rollout|uninstall|nuke|flush|truncat|kill|apply|(?<![a-z])ship(?![a-z])|go-?live|(?<![a-z])live(?![a-z])|start|stop|(?<!a)sync|(?<!pre)(?<!suf)fix(?!ture)|write|update|upgrade|(?<!in)format|://")
# And these, which say what a task does rather than what it looks at.
DEED = re.compile(r"(?i)submit|creat|teardown|tear-down|(?<![a-z])(down|up|rm|pay|post|tag|store|copy|move|save)(?![a-z])|promot|commit|check-?in(?![a-z])|provision|approv|merg|restor|import|export|notif|charg")
# Which files a pattern may name when their contents are shown: code. What else it could find, nobody sees in the command.
CODE = re.compile(r"\.(py|js|mjs|cjs|ts|tsx|jsx|go|rs|java|kt|kts|swift|c|h|cc|cpp|hpp|m|mm|cs|rb|php|css|scss|html|vue|svelte|md|rst|sql|proto|gradle)\Z")
TARGET = re.compile(r"^(test|tests|check|lint|build|all|compile|typecheck|type-check|unit|vet|verify|coverage)([-_:.][A-Za-z0-9]+)*\Z")
JOINED = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")          # buildAndShip, buildIOSShip
PLAIN = re.compile(r"^-{0,2}[\w@%+=:,./\[\]*-]*\Z")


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
    none(args, "--output", "--ext-diff", "--textconv", "--open-files-in-pager", "-O", "--exec", "--upload-pack", "--filters", "--no-index", *(("--untracked",) if what == "grep" else ()))
    if what == "diff" and any(a.startswith("/") for a in args):         # outside its repository, git compares any two files
        raise No("it may compare files that git does not know")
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
    if "nextest" in rest(args) and (args[0] != "nextest" or args[1:2] not in (["run"], ["list"])):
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
# The options of a search that are understood: letters that stand alone, letters that take a word, long ones that stand alone, long ones that take a word.
# With any other, nobody can tell what it looks for, where, and what it shows.
SEEK = {
    "grep": ("rRnilLwoIHhsEFvcqUaPx", "eABCm", "recursive line-number ignore-case files-with-matches files-without-match word-regexp line-regexp only-matching with-filename no-filename no-messages extended-regexp fixed-strings"
             " perl-regexp invert-match count quiet color", "include exclude exclude-dir regexp color max-count after-context before-context context"),
    "rg": ("nilwoIHsSFvcqUNPx", "eABCmgtT", "files line-number no-line-number ignore-case smart-case case-sensitive files-with-matches files-without-match word-regexp line-regexp only-matching with-filename no-filename no-messages"
           " fixed-strings invert-match count count-matches quiet multiline heading no-heading column trim type-list", "glob type type-not regexp color max-count after-context before-context context"),
}
NAMES = {"l", "L", "c", "q", "files-with-matches", "files-without-match", "count", "count-matches", "quiet", "files", "type-list"}        # with these it shows names or numbers, not what is in a file
KINDS = {"py", "python", "js", "ts", "typescript", "go", "rust", "java", "kotlin", "swift", "c", "cpp", "cs", "csharp", "ruby", "php", "css", "html", "md", "markdown", "rst", "sql", "protobuf", "vue", "svelte", "objc"}
# What a word has to look like to mean a file and not a folder.
FILE = re.compile(r"(?:^|/)(?:[^/]*[^/.][^/]*\.(?:txt|log|err|diff|patch|json|jsonl|ya?ml|toml|ini|cfg|conf|xml|csv|tsv|lock|sh|bash|zsh|mod|sum|properties|plist|tex|tf|gradle|cmake|in)|Makefile|GNUmakefile|Dockerfile|Gemfile|Rakefile"
                  r"|Podfile|Procfile|Jenkinsfile|README|LICENSE|CHANGELOG|VERSION|NOTICE|AUTHORS)\Z")
LOOKS = re.compile(r"^-(?:[uwbBiqsyadptE]+|[UC]\d+|-(?:unified|context)(?:=\d+)?|-(?:brief|side-by-side|ignore-all-space|ignore-space-change|ignore-blank-lines|ignore-case|minimal|text|strip-trailing-cr|report-identical-files|color(?:=\w+)?))\Z")


FILES = re.compile(r"^--(include|exclude|exclude-dir)=[\w*.-]+\Z")


def file(word):
    return word == "/dev/null" or bool(CODE.search(word) and not word.split("/")[-1].startswith(".") or FILE.search(word))


def seek(name, args, piped=False):
    """A search through folders shows what is in files that nobody has named, and some hold passwords. So it has to say that it means code, or show only
    names. That counts without -r too: the grep in an agent's shell may be another one, which looks into each folder that it is given, also at hidden
    files. rg leaves those out, but not a prod.env, and an ignore file can bring them back. Returns which word is what it looks for."""
    kind = "rg" if name == "rg" else "grep"
    alone, takes, long, more = SEEK[kind]
    seen, values, words, only, i = set(), [], [], False, 0
    while i < len(args):
        a, i = args[i], i + 1
        if a == "-" or not a.startswith("-"):
            words.append(i - 1)
        elif a == "--":
            words += range(i, len(args))
            break
        elif a.startswith("--"):
            n, has, v = a[2:].partition("=")
            if n in more.split() and (has or kind == "rg" and n not in long.split() and i < len(args)):
                values.append((n, v if has else args[i]))
                i += not has
            elif n in long.split() and not has:
                seen.add(n)
            else:
                raise No("I do not know the option %s" % a[:40])
        elif a[1:].isdigit():
            seen.add("r")                                       # lines around it for one grep, and for the other how deep to go into the folders
        else:
            for k, c in enumerate(a[1:], 2):
                if c in takes:
                    v = a[k:] or (args[i] if i < len(args) else "")
                    if not v:
                        raise No("it is not complete")
                    i += not a[k:]
                    values.append((c, v))
                    break
                if c not in alone:
                    raise No("I do not know the option %s" % a[:40])
                seen.add(c)
        only = only or not words and bool(seen & NAMES)         # behind the first word, not every grep takes it for an option
    given = [v for n, v in values if n in ("g", "glob", "include") and not (kind == "rg" and v.startswith("!"))]
    if any(n in ("t", "type") and v not in KINDS for n, v in values) or not all(CODE.search(v) for v in given) or any(n.startswith(("include", "exclude")) and not re.match(r"^[\w*./-]+\Z", v) for n, v in values):
        raise No("I cannot tell which files it shows")          # rg shows what fits, although it is hidden: for it, .env is of the kind "sh"
    sought = None if any(n in ("e", "regexp") for n, _ in values) or {"files", "type-list"} & seen else words[0] if words else None
    where = [args[x] for x in words if x != sought]
    names = [n for n, _ in values if n in ("include", "exclude")]
    if names[:1] == ["exclude"] and given and not only:         # then GNU grep also searches what fits neither
        raise No("--include has to come first")
    given += [v for n, v in values if n in ("t", "type")]
    if not only and not given and not (all(file(a) for a in where) if where else piped and not seen & {"r", "R", "recursive"}):
        raise No("it shows what is in files that it does not name")
    return sought


def compare(args):
    """diff shows what is in two folders, when it gets two."""
    for a in args:
        if a.startswith("-") and a != "-" and not LOOKS.match(a):
            raise No("I do not know the option %s" % a[:40])
        if not a.startswith("-") and not file(a):
            raise No("it may be a folder, and I cannot tell what is in it")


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
            if name in GREP and FILES.match(a):         # whatever it is replaced by is again such an option
                continue
            if name == "uniq" or a.startswith("-") or re.search(r"(^|/)\.[^/]*[*?\[]", a) or re.search(r"[*?\[]", a) and name in SHOWS and not CODE.search(a):
                raise No("I cannot tell which files %s is" % a)
    if name == "command" and args[:1] == ["-v"] and len(args) == 2:
        return
    # What grep looks for may look like a path, as long as its options leave no doubt which word that is.
    sought = seek(name, args, getattr(words, "link", "") == "|") if name in GREP else None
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
        if name == "diff":
            compare(args)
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
        if name in ("echo", "printf") and len(" ".join(args).split()) > 3:
            return False, "it only says something, and that could be taken for my words"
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
