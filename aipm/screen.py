"""Decides what nobody gets to see of a repository: files that hold secrets, and secrets inside other files.

A repository should hold none. This is the second line, for those that do. It knows names and shapes, so it can miss one.
"""

import re

from pandemonium import hush

HIDDEN = re.compile(r"""(?ix)(?:^|/)(?:
    \.env(?:\.[\w-]+)* | [^/]+\.env | \.envrc | \.netrc | \.pgpass | \.htpasswd | \.npmrc | \.pypirc | \.git-credentials | \.dockercfg
  | [^/]+\.(?:pem|key|p12|pfx|jks|keystore|kdb|kdbx|ppk|p8|asc|gpg|mobileprovision|tfstate|tfstate\.backup|sso)
  | id_(?:rsa|dsa|ecdsa|ed25519)[^/]* | [^/.]*key | ewallet[^/]* | cwallet[^/]* | wallet[^/]*\.zip
  | [^/]*(?:credentials?|secrets?|service[_-]?account)[^/]*\.(?:json|ya?ml|ini|txt|csv|toml|properties|conf|cfg)
  | (?:passwords?|passwd|tokens?)(?:\.(?:txt|json|csv|ya?ml))?
)\Z""")
FINE = re.compile(r"(?i)(?:example|sample|template|\.dist|\.tmpl|\.j2)")            # .env.example is there to be read
CONTRACT = re.compile(r"(?i)(?:^|/)(?:contracts?|schemas?)/(?:[^/]+/)*[^/]*credentials?[^/]*\.json\Z")       # the published form of a thing that is called so, such as the license of a doctor
PUBLIC = re.compile(r"(?i)(?:\.pub|public[^/]*\.(?:pem|key))\Z")
SETTINGS = re.compile(r"(?i)(?:\.(?:sh|bash|zsh|conf|cfg|ini|ya?ml|toml|properties|tf|tfvars|service|md|txt|rst|adoc|sql|ps1|bat|plist|xml|envsubst|example|sample|template|dist)|(?:^|/)(?:Dockerfile|Makefile|Caddyfile)[^/]*)\Z")
STRONG = hush.SHAPES[:4]                    # these are secrets wherever they stand; the others only make sense in settings and texts
MOST = 2 << 20                              # nobody reads a text larger than this, so it is only looked at for keys
QUICK = re.compile(rb"PRIVATE KEY|sk-|gh[pousr]_|github_pat_|glpat-|xox|AKIA|ASIA|AIza|ya29\.|npm_|hf_|SG\.|k_live_|k_test_|dop_v1_|pypi-|hvs\.|GOCSPX|dckr_pat_|eyJ|://[^\s/]*@")


def hidden(path):
    return bool(HIDDEN.search(path)) and not FINE.search(path.rsplit("/", 1)[-1]) and not PUBLIC.search(path) and not CONTRACT.search(path)


def clean(path, raw):
    """The file as it may be read, and how many secrets were taken out of it. None when the whole file has to go."""
    settings = bool(SETTINGS.search(path) or CONTRACT.search(path)) and len(raw) <= MOST
    if b"\0" in raw[:8000]:
        return (None, 1) if b"PRIVATE KEY-----" in raw else (raw, 0)
    if not settings and not QUICK.search(raw):
        return raw, 0
    if len(raw) > 8 * MOST:
        return None, 1
    try:
        text = raw.decode()
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
        if not QUICK.search(raw):
            return raw, 0
    spans = hush.spans(text) if settings else sorted(((m.span(1) if m.re.groups and m.group(1) is not None else m.span()) + (name,) for name, shape in STRONG for m in shape.finditer(text)
                                                     if not (m.re.groups and hush.HARMLESS.match(m.group(1) or ""))), key=lambda s: (s[0], -s[1]))
    out, at, count = [], 0, 0
    for a, b, _ in spans:
        if b <= at:
            continue
        if a >= at:
            out += [text[at:a], hush.GONE]
            count += 1
        at = b
    return ("".join(out) + text[at:]).encode() if count else raw, count
