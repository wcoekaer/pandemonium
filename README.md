# Pandemonium

One console for every Claude Code and Codex session, on every machine. It runs on a Mac that is always on. You open it in a
browser or in its Mac app, from whichever computer you have in front of you, close it, and open it somewhere else exactly
where you were.

![The bridge: three machines on a live map with their agents, the list of sessions by project, and two agents that wait for an answer](docs/pictures/bridge.webp)

- **Bridge**: a live map of your machines, the agents on them, their helpers, and who talks to whom, next to a list of what needs you.
- **Session**: the conversation with its whole history, steps, changes and questions. Write, answer and approve from there.
  Command-J flips to the real terminal of the same session.
- **Side by side**: four sessions at once.
- **Missions**: one goal, several agents. A lead makes a plan, you approve it, Claude and Codex work at the same time in copies of the
  code, every result is checked and reviewed by the other one, and nothing reaches your branch without your click.
- **Night shift**: missions that start by themselves, at a time, when a command fails or when it prints something new.
- **Phone**: the whole console on a small screen, with notifications when an agent needs you, and a question for Siri.
- **From outside**: an optional second door for the road that opens only with a passkey.
- **Reports**: what your agents did today, what they left uncommitted or not pushed, where their time and your budget went, which of your live services run and how
  far behind they are, and why agents keep asking the same.
- **After a restart**: the sessions that were open on a machine are offered again, with one click.
- **Hand over**: when a budget runs out, Codex goes on where Claude stopped, or the other way around.
- **Shared memory**: agents can ask whether a problem was solved before, on any machine.
- **Patrol and Pathfinder**: patrol finds the agents that are stuck; a pathfinder goes ahead, only reads, and comes back with ways out.
- **Four themes**: sci-fi, a dungeon, a grid of light, and a war room.
- **Launch**: start Claude Code or Codex on any machine, or open a closed session again.
- **Accounts**: who is signed in where, how much budget is left, switching through the tools' own sign-in, and several accounts
  side by side on one machine.

Sessions never depend on the console. Close it, restart it or lose the network, and they go on.

![A session: a review from another agent, the change that followed, and a command that waits for approval](docs/pictures/session.webp)

The projects, machines and accounts in these pictures are made up.

## Install

You need a Mac with Python 3.9 or newer, and [tmux](https://github.com/tmux/tmux) (`brew install tmux`). Xcode's command line
tools are needed to build the Mac app. Each other machine needs SSH access with a key, Python 3.9 or newer, and tmux for Claude
Code. Nothing is installed on them. Where `python3` is older, name a newer one for that machine with `python:` in `config.yaml`.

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
- **iPhone or iPad**: see [On your phone](#on-your-phone).

You sign in with the user name and password of the Mac account that runs the console. macOS checks the password; it is never
stored. A computer stays signed in for 30 days, and Settings lists all of them, each with a button to sign it out.

> **Never open this port to the internet.** Whoever signs in can run commands on all your machines, and a password can be guessed. Use it at home or over a
> VPN, or set up the separate door described next.

### From outside

A VPN into your home network is the safest way, and needs nothing here. Without one, the console can have a second door that opens only with a passkey: your
face, finger or device code on a device you let in before. There is no password at that door, and keys for scripts do not work there.

1. Point a name at your home's public address, for example `console.example.com`.
2. `brew install caddy`, set `outside: https://console.example.com` in `config.yaml`, and run `./install.sh`. [Caddy](https://caddyserver.com) stands in front
   with a certificate from Let's Encrypt, which it renews by itself.
3. On your router, forward TCP port 443 to port 8443 of this Mac (`outside_port`), and nothing else. Never forward 8796; the console refuses visitors from the internet there.
4. At home, choose Settings, *From outside*, *Add a passkey*, and open the link on the device that should get in. It is good for ten minutes, once.

A sign-in from outside lasts 12 hours, then the device needs its passkey again. Every new one is written down and announced on your devices with notifications.
Passkeys and script keys can only be added at home. *Close the door*, on any device, cuts everyone outside off at once; it opens again only from home. The name
is public: certificates are listed, so strangers will find the sign-in page.

**In a hurry**, *Shut it now* in Settings at home does the same, and so does a [home assistant](#on-your-phone) when you tell it to. Whoever comes from outside then
reads "Closed.", you too. It stays shut after a restart, and a card on the bridge says so until you open it again.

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

**Claude in every shell.** Settings, *Claude in every shell*, saves you the taking over: when you switch it on for a machine, `claude`, typed in any shell there, starts
in that tmux server from the beginning. You see the same Claude in the same terminal, and it goes on when your connection breaks. It is one line in your `.zshrc` or
`.bashrc`, between two marks, after a copy of the file was made; the same button takes it out again. What is no conversation (`claude mcp`, `claude -p`, scripts, a shell
that is in tmux already) runs as always, and so does everything when tmux is missing. Good to know:

- Ctrl-B and then D leaves the session running and gives you your shell back.
- Selecting text with the mouse needs Option held down on a Mac, and Shift elsewhere, because tmux gets the mouse.
- `command claude` starts a plain one.

"Take it over" ends Claude in the plain shell and continues the same conversation in tmux. If it is working, the console asks first,
because that work stops.

When an agent asks something, the console looks at the question again right before it answers, and presses nothing if it has
changed. It also never sends a message while there is unsent text in the session's terminal.

**Pictures**: paste one into the reply, or drop it there. **Go back to here**, next to each of your messages, opens a new session with
the conversation up to that point; the old one stays as it is. **Search**: Command-K also finds what was said, on every machine.
**What happened** in Settings lists everything that was done from the console, and by whom.

### After a restart

When a machine restarted, or its tmux server ended, a card on the bridge offers the sessions that were open there. Open all of them with one click, or choose. They come
back with their conversation, folder and account. Those that did things without asking come back asking, unless you give them that back yourself. Nothing opens by
itself, and what you had closed is not offered. (One that you left in its terminal within a minute and a half before the restart may be.)

### Hand over

*Hand over to Codex* (or Claude), next to a session, starts the other tool in the same folder with a text about the work: what you want, what is done, what is not, and
what to watch for. The agent writes it, when it has budget left. Without it, the text is put together from the conversation and from git. You read and change it before
anything starts, and the old session stays. When an account is nearly used up, the session suggests it.

### Shared memory

Switch it on in Settings, *Shared memory*. Sessions that you start or open again from the console then get two tools: one asks "was this solved before?" and looks through
the lessons and the past conversations on all machines, the other writes down a problem and what solved it. What looks like a password or a key is refused, and is left
out of what agents read; that is a net with holes, not a guarantee. You can read, search and throw away the lessons on the same page. Think about whether agents of
one project may read about another before you switch it on: there is no wall between projects.

## Patrol and Pathfinder

**Patrol** walks past every session on every machine once a minute and shows what is stuck, since when, and why: on the bridge, on the map, beside the session, and with
everything on the page *Patrol* (Settings or Command-K). It asks no model and changes nothing.

| It finds | When | The button |
|---|---|---|
| goes in circles | the same command failed three times in the same way or five times in any way, or the same error came four times from different commands, with no success between | Send a pathfinder |
| has stopped | it ended with an error or at the limit of its account, two minutes ago or more | Tell it to go on, use another account, or hand over |
| says nothing new | it works, but nothing came from it or its helpers for 15 minutes | Open it |
| left off halfway | its turn ended although it had said that it goes on, or its last tests failed and it did not say so, half an hour ago or more | Tell it to go on |
| waits for your answer | a question is open for more than 10 minutes | Answer it |
| shares a folder | two agents that do not know of each other changed files in the same folder in the last 20 minutes | Open it |
| has little room left | the context stays more than 90 % full for 10 minutes | Hand over |

It would rather say nothing than bother you for nothing, so it misses some. *Not a problem* keeps one quiet until something about it changes. Missions watch their own agents, and what
is left in folders is in *Loose ends*. A voice hears one short sentence, only about circles and stops, and without a word that an agent wrote.

**A pathfinder** is one agent that goes ahead alone. Send it from what patrol found, from the side of a session, or with *Send a pathfinder first* in a new mission. It is
the other tool when that one has budget left, it can read and change nothing (your own rules and tool servers do not count for it), it starts no agents, and it is back after 15 minutes at most; then it closes itself. It gets your goal,
what was tried and the last errors, and hands in a route: what stands in the way, up to three ways with steps, places in the code, the risk and how to check it, and what it could not
find out. You read it, change it if you like, and then show it to the stuck session, make a mission of it, or put it away. On the map you see its path, with a flag for each step.

Two switches on the page *Patrol* are off until you turn them on: that patrol tells a session once to go on when it left off halfway, never one that has a question for you; and that a
pathfinder goes by itself when an agent goes in circles, at most three a day and only with an account that has enough left. What happens with a route is always your click.

## Missions

1. Say what should be achieved, choose one or more folders (they must be git repositories), and give the command that checks the work,
   such as `make test`. If a fresh copy of the code needs something first, such as `npm ci`, give that command too.
2. A lead agent reads the code, without being able to change it, and hands in a plan. Change it as you like. Nothing starts before you
   approve it.
3. Each task gets its own copy of the code, a git worktree in `.claude/worktrees/`, on a branch named `pandemonium/…`. Only what is
   committed is in it.
4. When an agent says it is done, the console commits the work, runs the check itself and shows the changes. Then an agent of the other
   kind reviews them. What it finds goes back to be fixed, at most twice; after that you decide.
5. Finished tasks come together on the mission's branch, where the check runs once more. You read the result and merge it into your
   branch with a click, or throw it away. Nothing is ever pushed.

**Rival solutions**: let two or three agents solve the same task, compare changes, checks and reviews side by side, and pick one. For a
whole mission, or for a single task of a plan.

The check runs what the agents wrote, with your rights, like you would when you try out their work. Agents still ask you before they
run other commands, unless you choose other rules for the mission.

## Agents that direct agents

A session can start other agents, write to them, read them and wait for them, on the same machine or on all of them. It gets this only when you choose
"May start agents on …" in the launch dialog. The map and the side panel show who directs whom, and every step is in "What happened".

What holds, whatever the agents say to each other:

- Their questions come to you. No agent can answer the question of another.
- An agent gets no more rights than the one that started it, and never "Never ask".
- It can only start agents in folders where you have worked already, at most 4 at the same time and 12 an hour. Those cannot start agents of their own.
- A message from an agent says so, and says that it does not speak for you.

## Talking agents, and the map

Drag one agent onto another on the map: pass its last answer on once, or let the two talk for up to 20 messages, with a goal if you like ("agree on the format
of the answer"). They stop when nothing is left to say, and the last one sums it up. The button *Pass its answer on* next to a session does the same without the
map. Drag an agent onto a machine to go on there with what it said last, or click a machine to start something there.

*Replay*, at the bottom of the map, plays back what your agents did, with the quiet times shortened. When you have been away for more than half an hour, the
bridge offers to play what you missed. Click an event to open the session, and use "Go back to here" beside one of your messages to try another way from there.

## First officer

Settings, *First officer*: write down in plain words which questions of your agents may be answered without you, for example "Say yes to commands that only read,
build or test", and put it on duty. It is off until you do. You have five seconds to answer first; then a small model (Claude Haiku, on this Mac, with your own
sign-in) reads your rules and the question, and answers "Yes" or "No", or leaves it to you and says why.

Your rules can only narrow what it may do. It never sees a command unless every word of it is on a list of commands that read, build or test, and these are always
yours: edits, trust, sign-ins, commands whose purpose is the network, anything about merging, pushing, deploying, deleting, money, accounts or secrets, and answers that count for longer
than this once. For Claude this works in sessions that Pandemonium has started, because only those report the exact command.

Building and testing runs the code of the project, and a build may download what the project needs. If an agent could have put something harmful in a project's tests, keep that project out of its rules.

### Yes to this kind, for an hour

Some agents ask thirty times for nearly the same test. Under such a question you find *Yes to this kind for an hour…*. It shows exactly what it would cover, for example
`in web: PORT=8080 node tools/e2e.js --grep ‹text› --workers=‹number› ‹test file›`, and from then on more of the same gets a yes without you.

- Only what stands in ‹ › may differ. Every other word, option and setting must be there as you saw it, in the same order and the same folder; one that is missing asks you as
  well, because without `--dry-run` it is another command. For test runners that the first officer knows, such as `go test` or `npm run lint`, any harmless form counts.
- After it, a few programs may show or shorten the result: `head`, `tail`, `grep`, `wc`, `cat`, `sort`, `uniq`, `cut`, `echo` and `true`.
- It counts for that one session, for an hour or 100 answers, and ends when the session closes, is opened again or changes its folder, or when Pandemonium starts again. The
  bridge shows it with a button to end it, and *What happened* lists every answer.
- It is only offered for scripts and tasks whose name says that they test, check, build or show something, in the folder of a project. Never for `sudo`, deleting, pushing,
  deploying, publishing, installing, network tools, or anything that sounds like a secret. Neither scripts nor agents can switch it on.

Such a command runs code of the project, and the agent may have changed that code since you looked. Use it for agents whose work you follow, not for one that reads text from strangers.

## Reports

All of them are under Settings and Command-K, and three of them at the bottom of the map.

- **The day**: for each project what was finished, what is open and what waits for you, put into words by a small model (Claude Haiku, with your own sign-in) from what the
  agents said last. It comes once a day when you set `evening: "18:00"` in `config.yaml`, and whenever you ask.
- **Loose ends**: for every machine, the folders with changes that are not committed or commits that are not pushed, how old they are, which session left them, and how
  the last tests ended that an agent ran there. Open that session, or start a new one with a text that is written for you and that you can change. Pandemonium reads the
  transcripts and asks git; it runs no tests, fetches nothing and writes nothing. "Not pushed" is what git knew after its last fetch. Stashes and branches that
  nobody touched for a month are left out, and a repository without a server says so.
- **Where the effort goes**: how long agents worked for each project, how long they waited for you, and what that took of your budget. The budget is an estimate: what an
  account used, divided by how long each project worked with it.
- **Live services**: name your services in `config.yaml` (see `config.example.yaml`), and see whether each one runs and answers, which version it is, and what is on the main
  branch that it does not have yet. A card on the bridge tells you when one is not well. Pandemonium only looks; it never starts, stops, updates or fetches anything.
- **Why agents keep asking**: which questions came back most in the last week, where that comes from, and what would end it, with the lines to copy. It changes nothing itself.

The launch dialog says so when another account has more budget left than the one you chose.

## Night shift

Settings, *Night shift*: rules that start agents while you sleep. It is off until you turn it on. A rule begins

- at a time, for example "at 01:00, settle one small TODO note",
- when a command fails, for example `make test`,
- or when a command prints something new, for example `gh issue list --label bug`. The first look only learns what is there already.

"Try it" runs the command once and shows what it says. Every start is a [mission](#missions): the agent works in a copy of the code, the result is checked and
reviewed by the other kind of agent, and nothing reaches your branch without your click. A rule waits while its last mission is unfinished. You choose the hours,
the most missions in a night, and how much of the account must be left. In the morning a card tells you what started, why, and how it ended.

An agent that needs a yes waits for you until the morning, unless the first officer may answer it or the rule uses *Auto*. The output of a command is handed to
the agent as information from strangers, between marks that are new each time, not as instructions. That lowers the risk of a hostile issue text; it does not remove it, so read such results with care.

## On your phone

Everything works on a small screen: read, reply, approve, launch, merge.

1. Open `https://<your-mac>.local:8796` in Safari and sign in. Choose Settings, Get the certificate, and allow the download. Install it under
   Settings, General, VPN & Device Management, and trust it under General, About, Certificate Trust Settings. With a door to the
   [outside](#from-outside), open that address instead: it needs no certificate, and works on the road.
2. Tap Share, Add to Home Screen, and open Pandemonium from there. iOS allows notifications only for pages on the Home Screen.
3. Choose Settings, *Notify me*.

You are told when an agent has waited for 20 seconds, a plan is ready, or a mission can be merged, and only if you have not touched a page of the console in the last
two minutes or so. Tapping it opens the session. Between 22:00 and 07:00 nothing is sent; what still waits comes after that (`quiet` in `config.yaml`). The messages
travel through the push service of the browser's maker, encrypted for your device. They carry the title of the session and no more.

**Ask Siri.** Settings, *Ask Siri*, makes a key that can ask one question, "What needs me?", and shows how to put it into a Shortcut that reads the answer aloud.
Other voice assistants can use the same address:

```bash
curl --cacert pandemonium.crt -H "Authorization: Bearer $KEY" https://studio.local:8796/api/brief
```

**Your home assistant.** Settings, *New key for a script*, *Home assistant*, makes a key for a voice in your house. It reads aloud what an agent asks and brings your
answer back. A spoken yes counts only for commands that are known to be harmless in full and that an ear can follow, such as `make test`: no file patterns, no other
folder, no names of tasks that it does not know. For edits and everything else it says that you have to look yourself. A no is always possible for a permission
question; Codex then stops, because it offers no other no for a command. Words that could wake a speaker ("Hey Siri") are never read aloud. The key works on your home network only, at this one address:

```bash
.venv/bin/python -m pandemonium key kitchen --may house
curl --cacert pandemonium.crt -H "Authorization: Bearer $KEY" https://studio.local:8796/api/house
# {"text": "One agent waits for you. ...", "waiting": 1,
#  "question": {"id": "...", "text": "Fix the cart, on Studio, wants to run: make test", "yes": true, "why": ""},
#  "door": {"known": true, "shut": false}}
curl ... -d '{"do": "answer", "id": "...", "answer": "yes"}'      # {"ok": true, "text": "..."}, a sentence to read aloud
curl ... -d '{"do": "door", "shut": true}'                        # shuts the door to the outside; false lifts that, but not what you closed yourself
```

An `id` works once, for three minutes, and only while the same question is on the screen. Whoever can speak to your assistant can say yes to harmless commands and
shut or open that door, so do not give this key to one that strangers can reach.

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
| Option-1 to Option-4 | Bridge, session, side by side, missions |

## Themes

Settings has four looks for the same layout (or press Command-K and type *theme*). Your choice follows you to every computer.

![The same bridge as a dungeon map on parchment, as a grid of light on black glass, and as a war room with a contour map](docs/pictures/themes.webp)

**Calm** turns the effects down. The system setting for reduced motion turns movement off.

## For scripts

Every request the interface makes is also available over HTTPS:

```bash
.venv/bin/python -m pandemonium key my-script --may look      # shown only once
curl --cacert pandemonium.crt -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d '{"do": "state"}' https://studio.local:8796/api/do
```

`state`, `brief` (what needs you, in sentences), `read`, `search`, `closed`, `start`, `send`, `answer`, `key`, `reopen`, `takeover`,
`stop`, `rename`, `history`, `log`, `services`, `effort`, `evening`, `ends`, `patrol` and `path_get` are the useful ones. Entries of a conversation are described in [docs/entries.md](docs/entries.md).

A key may only ask what needs you (`brief`), be a voice in your house (`house`), `look`, `work` (also start sessions and write to them) or do `all` with sessions (also say yes to commands). You can make and
delete keys in Settings too. No key can change accounts, make keys or sign computers out. Guard them like your password.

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

Pandemonium is under the [MIT License](LICENSE). The fonts in `web/fonts` are under the SIL Open Font License; those
of the themes lie in `web/fonts/themes` with their licenses beside them. And
[xterm.js](https://xtermjs.org) in `web/vendor` is under the MIT License.
