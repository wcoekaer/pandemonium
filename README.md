# Pandemonium

One console for every Claude Code and Codex session, on every machine. It runs on a Mac that is always on. You open it in a
browser or in its Mac app, from whichever computer you have in front of you, close it, and open it somewhere else exactly
where you were.

- **Bridge**: a live map of your machines, the agents on them, their helpers, and who talks to whom, next to a list of what needs you.
- **Session**: the conversation with its whole history, steps, changes and questions. Write, answer and approve from there.
  Command-J flips to the real terminal of the same session.
- **Side by side**: four sessions at once.
- **Launch**: start Claude Code or Codex on any machine, or open a closed session again.
- **Accounts**: who is signed in where, how much budget is left, switching through the tools' own sign-in, and several accounts
  side by side on one machine.

Sessions never depend on the console. Close it, restart it or lose the network, and they go on.

## Install

You need a Mac with Python 3.9 or newer, and [tmux](https://github.com/tmux/tmux) (`brew install tmux`). Xcode's command line
tools are needed to build the Mac app. Each other machine needs SSH access with a key, Python 3.9 or newer, and tmux for Claude
Code. Nothing is installed on them.

```bash
git clone https://github.com/wcoekaer/pandemonium.git
cd pandemonium
cp config.example.yaml config.yaml     # your machines, projects, and the names you open the console by
./install.sh
```

Run `./install.sh` again after each `git pull`. `./install.sh remove` takes the service away; sessions, settings and the
folder stay.

### On your other computers

- **Mac app**: sign in with a browser once and choose Settings, Get the Mac app. Or copy `build/Pandemonium.app` over, for example with
  `scp -r`, which spares you the question about apps from the internet. On the first start it shows the fingerprint of the console's certificate.
  Compare it with `.venv/bin/python -m pandemonium fingerprint` on the console's Mac.
- **Browser**: open `https://<your-mac>.local:8796`. The browser warns about the certificate until you trust the console's own
  authority: Settings, Get the certificate, open it, and set it to "Always Trust" in Keychain Access. That authority can only vouch
  for your console's names and for private addresses.

You sign in with the user name and password of the Mac account that runs the console. macOS checks the password; it is never
stored. A computer stays signed in for 30 days, and Settings lists all of them, each with a button to sign it out.

> **Keep it off the open internet.** Whoever signs in can run commands on all your machines. Use it at home or over a VPN.

## How sessions work

| | Read | Write | Terminal |
|---|---|---|---|
| Claude started here | yes | yes | yes |
| Claude in your own tmux | yes | yes | yes |
| Claude in a plain shell | yes | after "Take it over" | after "Take it over" |
| Codex, also when it is open in a terminal | yes | yes | yes |

Claude sessions run in a tmux server of their own. From any shell on that machine:

```bash
tmux -L pandemonium ls
tmux -L pandemonium attach -t claude-1a2b3c4d
```

"Take it over" ends Claude in the plain shell and continues the same conversation in tmux. If it is working, the console asks first,
because that work stops.

When an agent asks something, the console looks at the question again right before it answers, and presses nothing if it has
changed. It also never sends a message while there is unsent text in the session's terminal.

## Two accounts on one machine

Under Accounts, "Add a second account" makes a profile, such as `work`: another sign-in with its own budget, usable at the same time as
the first. When you launch a session you choose the account, and a Claude session can go on with another one ("Use another account")
when a budget runs out. The conversation stays the same.

| | Claude Code | Codex |
|---|---|---|
| Folder of the profile `work` | `~/.claude-work` | `~/.codex-work` |
| Of its own | sign-in, budget, a copy of your settings | sign-in, budget, history, a copy of your settings |
| Shared with the first | history, memory, skills, plugins, rules | `AGENTS.md`, skills, rules, prompts |

The home folder stays the same, so git, SSH and your shell work as always. In a plain shell on that machine, use the same profile with

```bash
CLAUDE_CONFIG_DIR=~/.claude-work ANTHROPIC_CONFIG_DIR=~/.claude-work/anthropic claude
CODEX_HOME=~/.codex-work codex
```

Folders you made by these names yourself show up as well. To remove a profile, sign it out, close its sessions and delete its folder.
Then your history is safe for Claude, because the folder only links to it, but gone for Codex.

## Keys

| | |
|---|---|
| Command-K | Jump to any session, open or closed |
| Command-J | Conversation or terminal |
| Command-N in the app, Option-N in a browser | New session |
| Option-1, Option-2, Option-3 | Bridge, session, side by side |

**Calm** turns the effects down. The system setting for reduced motion turns movement off.

## For scripts

Every request the interface makes is also available over HTTPS:

```bash
.venv/bin/python -m pandemonium key my-script      # shown only once
curl --cacert pandemonium.crt -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{"do": "state"}' https://studio.local:8796/api/do
```

`state`, `read`, `closed`, `start`, `send`, `answer`, `key`, `reopen`, `takeover`, `stop` and `rename` are the useful ones.
Entries of a conversation are described in [docs/entries.md](docs/entries.md). A key can do everything you can, so guard it
like your password.

## How it is built

[docs/design.md](docs/design.md) explains the parts and the rules that keep it safe, [docs/plan.md](docs/plan.md) what was built and
how it was tested.

```bash
.venv/bin/pip install pytest pytest-xdist
.venv/bin/python -m pytest -n 4 tests
cp tools/pre-commit .git/hooks/              # refuses private data in commits
```

Claude Code's files and screens are not a documented interface. After an update of Claude Code, a question may not be
recognized; the console then says so and offers the terminal, instead of guessing.

## Licenses

Pandemonium is under the [MIT License](LICENSE). The fonts in `web/fonts` (Saira, Martian Mono, Michroma) are under the SIL Open Font License, and
[xterm.js](https://xtermjs.org) in `web/vendor` is under the MIT License.
