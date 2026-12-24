"""Finds what looks like a password, a key or a token, so that it is not written down and not shown to another agent.

It can only know the usual shapes. It would rather take a harmless string for a secret than miss one.
"""

import re
import unicodedata

GONE = "[removed: it looks like a secret]"
SHAPES = [
    ("a private key", re.compile(r"-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----.*?(?:-----END [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----|\Z)", re.S)),
    ("a token", re.compile(r"\b(?:sk-[\w-]{16,}|gh[pousr]_\w{16,}|github_pat_\w{16,}|glpat-[\w-]{16,}|xox[abeprs]-[\w-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{12,}|AIza[\w-]{30,}|ya29\.[\w-]{16,}|npm_\w{30,}|hf_\w{30,}|SG\.[\w-]{16,}\.[\w-]{16,}|[rsp]k_(?:live|test)_\w{10,}|dop_v1_\w{30,}|pypi-[\w-]{16,}|hvs\.[\w-]{16,}|GOCSPX-[\w-]{16,}|dckr_pat_[\w-]{16,})")),
    ("a token", re.compile(r"\beyJ[\w-]{8,500}\.[\w-]{8,4000}\.[\w-]*")),
    ("a password in an address", re.compile(r"://[^\s/:@]{0,100}:(?!\d{1,5}(?:/|\s))(\S{1,200})@")),
    ("a token", re.compile(r"(?i)\b(?:bearer|basic)\s+([\w.~+/=-]{12,})")),
    ("a password", re.compile(r"(?i)\bauthorization[\"']?\s{0,3}[:=]\s{0,3}[\"']?(?:basic|bearer|token|digest)?\s{0,3}([\w.~+/=-]{6,})")),
    ("a password", re.compile(r"(?i)\b(?:password|passphrase|passcode|secret|token)\s{0,30}\|\s{0,30}((?=[^\s|]{0,200}\d)[^\s|]{5,})")),
    ("a password", re.compile(r"(?i)(?:\bsshpass\s+-p\s*|\s(?:-u[ =]*|--user[ =]+)[\"']?[^\s:\"']{1,100}:)([^\s\"']{3,})")),
    ("a password", re.compile(r"(?i)--[\w-]{0,30}(?:password|passwd|pass|token|secret|key)[ =]+[\"']?([^\s\"']{4,})")),
    ("a password", re.compile(r"(?i)(?:passw[o0]rd|passwd|passphrase|passcode|pwd|secret|token|api[_ -]?key|access[_ -]?key|private[_ -]?key|credentials?)[\w-]{0,30}[\"'`]?\s{0,3}(?:=>|->|→|:=|=|:(?:\s{0,3}[|>]-?\s*\n)?|\b(?:is|was|equals)\b)\s{0,12}[\"'`]?([^\s\"'`,;)}\]]{4,})")),
    ("a password", re.compile(r"(?i)(?:password|passwd|passphrase|passcode|pwd|secret|token|(?:\b|_)(?:pass|pw|psk))[\w-]{0,30}[\"'`]?\s{0,3}(?:=>|:=|=|:|\bis\b:?|\bwas\b:?)\s{0,3}[\"'`]([^\"'`\n]{4,200})[\"'`]")),
    ("a password", re.compile(r"(?i)(?:password|passwd|passphrase|passcode|pwd|pass|pw|psk|secret|token)\s+(?:is|was)\s{0,3}:\s{0,3}([^\s\"'`,;)}\]]{4,})")),
    ("a password", re.compile(r"\b[A-Z0-9_]{0,40}_(?:PASS|PW|PSK)\s{0,3}[=:]\s{0,3}([^\s\"'`,;)}\]]{4,})")),
    ("a password", re.compile(r"(?i)(?:\b|_)(?:pass|pw|psk)\s{0,3}[=:]\s{0,3}((?=[^\s\"'`]{0,200}[a-z])(?=[^\s\"'`]{0,200}\d)[^\s\"'`,;)}\]/]{6,400})(?=[\s\"'`,;)}\]]|\Z)")),
    ("a password", re.compile(r"(?i)\b(?:password|passphrase|passcode|secret|token|pin)\b[^.\n:=]{1,60}?\b(?:is|was)\b\s{0,3}:?\s{0,3}[\"'`]?((?=[^\s\"'`]{0,200}\d)[^\s\"'`,;)]{4,})")),
    ("a password", re.compile(r"(?i)\b(?:password|passphrase|passcode|secret|token)\b[^.\n:=]{1,60}?[:=]\s{0,3}[\"'`]?((?=[^\s\"'`]{0,200}\d)(?=[^\s\"'`]{0,200}[a-z])[^\s\"'`,;)]{5,})")),
    ("a cookie", re.compile(r"(?i)\bcookie[\"']?\s{0,3}[:=]\s{0,3}[\"']?([^\n\"']{8,400})")),
    ("a password", re.compile(r"(?i)\b(?:mysql|mariadb)\w*\b[^\n|;&]{0,300}?\s-p([^\s\"']{3,})")),
    ("a password", re.compile(r"(?i)\bpass(?:word|phrase|code)?\s+[\"'`]?((?=[^\s\"'`]{0,200}\d)[^\s\"'`,;)]{6,})")),
    ("a password", re.compile(r"(?i)\bidentified\s{1,3}by\s{1,3}(?:values\s{1,3})?[\"']?([^\s\"';]{4,200})")),
    ("a password", re.compile(r"(?i)\b(?:sqlplus|sqlcl|sql|rman|expdp|impdp|sqlldr)\b[^\n|;&]{0,100}?\s[\"']?[\w$#.]{1,60}/([^\s\"'@/]{3,100})@")),
    ("a token", re.compile(r"(?i)\bdiscord(?:app)?\.com/api/webhooks/\d{5,30}/([\w-]{20,200})")),
]
# Said after "password =" without being one.
HARMLESS = re.compile(r"(?i)(?:(?-i:\$[A-Z_][A-Z0-9_]*|\$[a-z_]+)[.:!?)]*|\$[{(]\S*|<[^>\d]*>?|\[removed:|\*+|x{3,}|\.{3}|…|(?:os|process|settings|config|cfg|self|req|request|args|env|secrets)\.[^\s\d]+|(?:os\.)?getenv\S*|env\S{0,2}|(?:none|null|nil|true|false|undefined|str|string|text|bytes|int|number|bool|boolean|any|object|required|optional|missing|empty|unset|invalid|expired|wrong|rejected|refused|needed|stored|read|taken|passed|sent|given|kept|used|only|with|from|that|this|then|when|also|never|always|still|being|where)[.:!?)]*)\Z")
WORD = re.compile(r"(?<![\w+=-])[A-Za-z0-9+/_=-]{20,}(?![\w+=-])")
HEX = re.compile(r"(?<![\w:-])(?:[0-9a-fA-F]{32}|[0-9a-fA-F]{48,})(?![\w-])")


UNSEEN = re.compile("[\u180b-\u180d\ufe00-\ufe0f\U000e0000-\U000e01ef]")        # they only choose a form of the letter before them


def kind(c):
    return "a" if c.islower() else "A" if c.isupper() else "0" if c.isdigit() else "-"


def random_(w):
    """Whether a long word looks drawn by lot: letters large and small and digits, changing all the time. Paths and names do not."""
    if not (re.search(r"[a-z]", w) and re.search(r"[A-Z]", w) and len(re.findall(r"\d", w)) >= 2):
        return False
    return not re.search(r"[a-z]{5}", w) or sum(kind(a) != kind(b) for a, b in zip(w, w[1:])) > .47 * len(w)


def spans(text):
    out = []
    for name, shape in SHAPES:
        for m in shape.finditer(text):
            a, b = m.span(1) if m.re.groups and m.group(1) is not None else m.span()
            if m.re.groups and HARMLESS.match(text[a:b]):
                continue
            out.append((a, b, name))
    out += [(m.start(), m.end(), "a long random text") for m in WORD.finditer(text) if random_(m.group())]
    out += [(m.start(), m.end(), "a long random number") for m in HEX.finditer(text) if len(set(m.group())) > 6]
    return sorted(out, key=lambda s: (s[0], -s[1]))


def plain(text):
    """Without what nobody sees: letters of no width, and other forms of the same letters."""
    return "".join(c for c in unicodedata.normalize("NFKC", str(text)) if unicodedata.category(c) != "Cf" and not UNSEEN.match(c))


def found(text):
    """What kind of secret seems to be in a text, or ""."""
    return next((name for _, _, name in spans(plain(text))), "")


def mask(text):
    text, out, at = plain(text), [], 0
    for a, b, _ in spans(text):
        if b <= at:
            continue
        if a >= at:
            out += [text[at:a], GONE]
        at = b
    return "".join(out) + text[at:]
