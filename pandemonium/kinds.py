"""What "yes to this kind" covers: the same command again, with other numbers, test files and search words.

A kind comes from one line that you saw. Each command in it becomes a rule:
- a test or a build that the first officer knows as harmless (go test, npm run lint): every form of it that is on that list;
- anything else, such as a script of the project: the same words, options and settings in the same order. Only numbers, files that are named
  like tests, and what a few search options look for may differ.
Nothing may be left out, because "--dry-run" that is missing is another command. The folder that a "cd" before it goes to is part of the rule.
Beside these only a few programs may stand that show and shorten what was printed.
What it cannot promise: a test or a script runs code, and an agent may have changed that code since you looked.
"""

import os
import re
import shlex

from .harmless import HEAVY, RISKY, SECRET, TESTS, No, flags, one, split

ASSIGN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
MOST = 4000
SHOW = ("head", "tail", "grep", "wc", "cat", "echo", "sort", "uniq", "cut", "true")          # may stand beside a command of the kind
# Program -> how many words after it say what it starts. "all": every word that is not an option, because each one is a thing to do.
STARTS = {"go": 1, "cargo": 1, "swift": 1, "dotnet": 1, "npm": 1, "pnpm": 1, "yarn": 1, "bun": 1, "node": 1, "python": 1, "python3": 1, "ruby": 1, "bash": 1, "sh": 1, "zsh": 1,
          "make": "all", "gmake": "all", "mvn": "all", "./mvnw": "all", "gradle": "all", "./gradlew": "all", "xcodebuild": "all", "ninja": "all", "just": "all", "task": "all",
          "pytest": 0, "jest": 0, "vitest": 1, "playwright": 1, "eslint": 0, "tsc": 0, "mypy": 0, "ruff": 1, "ctest": 0, "phpunit": 0, "rspec": 0, "shellcheck": 0}
SCRIPTS = ("node", "python", "python3", "ruby", "bash", "sh", "zsh")
FIRST = {"go": ("test", "vet", "build", "list"), "cargo": ("test", "check", "build", "clippy", "nextest"), "swift": ("test", "build"), "dotnet": ("test", "build"), "vitest": ("run", "list"),
         "playwright": ("test",), "ruff": ("check",), "npm": ("test", "t", "run", "run-script"), "pnpm": ("test", "t", "run", "run-script"), "yarn": ("test", "run"), "bun": ("test", "run")}
MODULES = ("pytest", "unittest", "mypy", "flake8", "ruff", "coverage", "tox", "nox", "compileall", "py_compile")
RUN = re.compile(r"^(\./)?[\w.-]+(/[\w.@-]+)*\.(sh|py|js|mjs|cjs|ts|rb)\Z")
# A script or a task is known by its name only, so the name has to say that it checks, builds or shows something, and nothing else.
GOOD = re.compile(r"(?i)(?<![a-z])(e2e|tests?|testing|specs?|checks?|checker|lint|linter|build|verify|validate|unit|integration|smoke|types|typecheck|compile|bench|benchmark|coverage|report|render|screenshots?|measure|compare|diff|analyze|inspect|status|list|show|count|audit)(?![a-z])")
# What may come and go beside a program that the first officer knows. Every other option says what it does ("make -n", "ctest -N"), so it stays.
FREE = re.compile(r"^(-v+|-q|--quiet|--verbose|--silent|-race|-short|-cover|-failfast|-count|-run|-skip|-timeout|-parallel|-bench|-benchtime|-benchmem|-k|-x|--lf|--ff|--maxfail|--tb|--durations|-t|--testNamePattern|--test-name-pattern|--grep|--filter|"
                  r"--color|--no-color|--workers|--maxWorkers|--runInBand|--bail|--coverage|--no-coverage|--reporter|--nocapture|--test-threads|--test-concurrency|--test-timeout|--output-on-failure|-j\d*|--jobs|--stacktrace|--info|--tests|--format|--max-warnings|-p|--package|--project)\Z")
CODE = re.compile(r"\.(jsx?|mjs|cjs|tsx?|py|go|rb|php|sh|java|kt|swift|rs)(:\d+)?\Z")
SEARCH = {"--grep": "", "--testNamePattern": "", "--test-name-pattern": "", "-run": "go", "-k": "pytest"}      # what follows is only looked for; for some, only by that program
NUMBER, FILE, TEXT = "\0number", "\0test file", "\0text"                        # the gaps: no word of a command has such a character
SYSTEM = re.compile(r"^/+(private/+)?(etc|usr|bin|sbin|opt|var|dev|proc|sys|boot|lib|lib64|System|Library|Applications|Volumes|cores)(/|\Z)")


def env(words):
    """The settings before a program, and the rest: env A=1 go test, or A=1 go test."""
    words, given = list(words), []
    if words and words[0] == "env":
        words.pop(0)
    while words and ASSIGN.match(words[0]):
        if getattr(words[0], "glob", False):
            raise No("the shell puts file names in place of %s" % words[0][:60])
        given.append(str(words.pop(0)))
    if words and words[0] == "env":
        raise No("it is not something I know")
    return given, words


def wrapped(words):
    """Without what only limits a program: timeout 60, nice, time."""
    while words:
        if words[0] == "timeout" and len(words) > 2 and re.match(r"^\d+[smh]?\Z", words[1]):
            words = words[2:]
        elif words[0] == "nice" and len(words) > 3 and words[1] == "-n" and re.match(r"^\d+\Z", words[2]):
            words = words[3:]
        elif words[0] in ("nice", "time") and len(words) > 1 and not words[1].startswith("-"):
            words = words[1:]
        else:
            return words
    raise No("it is not complete")


def start(words):
    """The words that make the kind: go test, npm run e2e, node tools/check.js. Raises No when there is none."""
    name, args = words[0], [str(a) for a in words[1:]]
    if ".." in name.split("/") or name in SCRIPTS and args and ".." in args[0].split("/"):
        raise No("it is outside its folder")
    if RUN.match(name) and "/" in name:
        return [str(name)]
    if name not in STARTS:
        raise No("%s is always asked about" % name[:40])
    count = STARTS[name]
    if count == "all":
        found = [a for a, b in zip(args, [""] + args) if not FREE.match(a) and not (a.isdigit() and b in ("-j", "--jobs"))]       # with all other options, in this order: "-C build test" is not "build test"
        if not any(not a.startswith("-") for a in found) or any(ASSIGN.match(a) or getattr(a, "glob", False) for a in words[1:]):
            raise No("I cannot tell what it does")
        return [str(name)] + found
    if not count:
        return [str(name)]
    if not args or args[0].startswith("-") and args[:1] not in (["-m"], ["--test"]):
        raise No("I cannot tell what it runs")
    if name in FIRST and args[0] not in FIRST[name]:
        raise No("%s %s is always asked about" % (name, args[0][:40]))
    if name in SCRIPTS:
        if args[0] == "-m" and name in ("python", "python3") and args[1:2] and args[1] in MODULES:
            return [str(name)] + args[:2]
        if args[0] == "--test" and name == "node":
            return [str(name), "--test"]
        if not RUN.match(args[0]):
            raise No("I cannot tell what it runs")
        return [str(name), args[0]]
    if args[0] in ("run", "run-script"):
        if len(args) < 2 or args[1].startswith("-"):
            raise No("I cannot tell what it runs")
        return [str(name)] + args[:2]
    return [str(name), args[0]]


def inside(path, folder):
    return bool(folder) and (os.path.normpath(path) + "/").startswith(os.path.normpath(folder) + "/")


def fine(words, folder):
    """Whether it is harmless by the list of the first officer."""
    try:
        one(words, folder)
        return True
    except (No, IndexError, ValueError, StopIteration):
        return False


def pieces(command, folder, at=""):
    """The commands of a line as (the folder it runs in, words). Raises No when it needs a real shell to understand it.

    `folder` is the one of the session, `at` the one its shell is in. A "cd" counts only at the beginning, and only for what cannot run without it."""
    command, at, out, moved, loose = command.strip(), os.path.normpath(at or folder), [], False, False
    if len(command) > MOST:
        raise No("it is very long")
    if not command.replace("\\\n", " ").replace("\t", " ").isprintable():
        raise No("it has an unusual character")
    try:
        parts = split(command)
    except (IndexError, ValueError):
        raise No("I do not understand it")
    for words in parts:
        loose = loose or words.link in (";", "||")
        if words[0] == "cd":
            one(words, folder)
            if out or loose or words.link == "|" or not re.match(r"^[\w./@-][\w./@+-]*\Z", words[1]):
                raise No("I cannot tell where it goes")
            at, moved = os.path.normpath(os.path.join(at, words[1])), True
        else:
            if moved and not out and words.link != "&&" or moved and loose and not shows(words, folder):
                raise No("it may run in another folder than it seems")
            if not out:
                words.link = ""
            out.append((at, words))
    if not out:
        raise No("it only goes to a folder")
    return out


def test_file(a):
    return not a.startswith("-") and bool(CODE.search(a) and TESTS.search(CODE.sub("", a)) and re.match(r"^[\w@%+,./:-]+\Z", a))


def seen(words, folder):
    """Raises No for words that never become part of a kind, though you saw them."""
    for a in words:
        if SECRET.search(a):
            raise No("%s looks like a secret" % a[:60])
        if RISKY.search(a) or HEAVY.search(a):
            raise No("%s sounds like more than that" % a[:60])
        if a.startswith(("@", "=")) or not re.match(r"^[\w\s@%+=:,./\[\]()*|^?'#&-]*\Z", a):
            raise No("%s is not something I know" % a[:60])
        if getattr(a, "glob", False):
            raise No("the shell puts file names in place of %s" % a[:60])
        if any(re.match(r"^\.[^./]", x) for x in re.split(r"[/=:,]", a)):
            raise No("%s is a hidden file" % a[:60])
        for piece in [a] + re.split(r"[:,=]", a):
            if piece.startswith("~") or ".." in piece.split("/") or piece.startswith("/") and not inside(piece, folder):
                raise No("%s is outside its folder" % a[:60])


def shape(words, begin):
    """The words with a gap for each that may differ. The first `begin` words say what is started, so they always stay."""
    out, look, by = [], False, words[:begin]
    for i, a in enumerate(words):
        name, given, value = a.partition("=")
        search = name in SEARCH and (not SEARCH[name] or SEARCH[name] in by)
        if i < begin:
            got = str(a)
        elif look:
            if a.startswith("-"):
                raise No("I cannot tell what it looks for")
            got, look = TEXT, False
        elif search:
            got, look = name + given + (TEXT if given else ""), not given
        elif re.match(r"^\d{1,6}\Z", a):
            got = NUMBER
        elif a.startswith("--") and re.match(r"^\d{1,6}\Z", value):
            got = name + "=" + NUMBER
        elif test_file(a) and (i <= begin or not words[i - 1].startswith("-") or "=" in words[i - 1]):        # after an option it may be a file that is written
            got = FILE
        else:
            got = str(a)
        out.append(got)
    return out


def kept(words, begin):
    """The options after `begin` that FREE does not know, each with its value. Behind "--" they are for another program."""
    out, words, far = [], words[len(begin):], False
    for a, after in zip(words, words[1:] + [""]):
        far = far or a == "--"
        if a.startswith("-") and a not in ("-", "--") and (not FREE.match(a.split("=")[0]) or begin[0] == "tsc" and a.startswith(("-p", "--project"))):
            out += ["--"] * (far and "--" not in out) + [str(a)] + ([str(after)] if after and "=" not in a and not after.startswith("-") else [])
    return out


def rule(at, words, folder):
    """The rule that one command makes. Raises No with the reason when there is none."""
    given, rest = env(words)
    rest, link = wrapped(rest), words.link
    if rest[0] == "cd":
        raise No("I cannot tell where it goes")
    if given and link == "|":
        raise No("something is put into it")
    for a in given:                                         # you see these values, and only these count
        if SECRET.search(a) or RISKY.search(a.split("=", 1)[0]) or "://" in a or re.match(r"(?i)^(PATH|LD_|DYLD_|BASH_ENV|ENV|SHELL|IFS|PROMPT_COMMAND|GIT_|EDITOR|PAGER|NODE_OPTIONS|PYTHON|RUBYOPT|PERL)", a):
            raise No("its setting %s is always asked about" % a.split("=")[0][:40])
    if fine(rest, folder):
        try:
            begin = start(rest)
            stay = [] if STARTS.get(begin[0]) == "all" else kept(rest, begin)
            return {"link": link, "at": at, "env": given, "any": begin + stay}
        except No:
            if given:
                raise
            return {"link": link, "at": at, "env": [], "same": [str(a) for a in rest], "looks": True}     # git status: harmless, and nothing that has kinds
    if link == "|":
        raise No("something is put into it")
    seen(rest, folder)
    begin = start(rest)
    if begin[1:2] != ["-m"] and not any(GOOD.search(a) for a in begin[1 if begin[0] in STARTS else 0:] if not a.startswith("-")):
        raise No("its name does not say that it only checks or builds something")
    return {"link": link, "at": at, "env": given, "same": shape(rest, len(rest) if STARTS.get(begin[0]) == "all" else len(begin))}


def shows(words, folder):
    return words[0] in SHOW and fine(words, folder)


def rules(command, folder, at=""):
    """The rules of a line, in its order. What only shows something is free at the end. Before another command it may decide whether that one runs, so it stays."""
    got, out = [(where, words, shows(words, folder)) for where, words in pieces(command, folder, at)], []
    while got and got[-1][2]:
        got.pop()
    for (where, words, show), after in zip(got, [x[1].link for x in got[1:]] + [""]):
        if show and any(getattr(a, "glob", False) for a in words):
            raise No("the shell puts file names into it")
        out.append({"link": words.link, "at": where, "env": [], "same": ["echo", TEXT] if words[0] == "echo" and after != "|" else [str(a) for a in words], "looks": True} if show else rule(where, words, folder))
    return out


def kind(command, folder, at=""):
    """What a yes to this kind would cover: {"folder", "rules"}. Raises No with the reason when that cannot be."""
    if not folder or re.match(r"^/*((home|Users)(/+[^/]+)?|root|(private/+)?tmp(/+[^/]+)?|[^/]*)/*\Z", folder) or SYSTEM.match(folder) or any(x.startswith(".") or x == "Library" for x in folder.split("/")):
        raise No("it does not work in a folder of a project")
    got = rules(command, folder, at)
    if all(x.get("looks") for x in got):
        raise No("it only looks, and the first officer can say yes to that")
    return {"folder": folder, "rules": got}


def covers(k, command, folder, at=""):
    """(True, "") when a command is of this kind, or (False, why not)."""
    if folder != k["folder"]:
        return False, "it works in another folder"
    try:
        return (True, "") if rules(command, folder, at) == k["rules"] else (False, "it is not what you saw")
    except No as e:
        return False, str(e)


def says(k):
    """What it covers, one line for each command, with the gaps in it. Written so that a shell would read the same words."""
    out = []
    for r in k["rules"]:
        words = [a.replace("\0", "‹", 1) + "›" if "\0" in a else shlex.quote(a) for a in r["env"] + r.get("any", r.get("same"))]
        out.append(({"&&": "then ", ";": "then ", "||": "or else ", "|": "into "}.get(r["link"], "") if out else "") + ("" if r["at"] == k["folder"] else "in %s: " % os.path.relpath(r["at"], k["folder"]))
                   + " ".join(words + (["‹harmless options and files›"] if "any" in r else [])))
    return out
