# Pandemonium

One console for every Claude Code and Codex session, on every machine. It runs on a Mac that is always on. You open it in a
browser or in its Mac app, from whichever computer you have in front of you, close it, and open it somewhere else exactly
where you were.

![The bridge: three machines on a live map with their agents, the list of sessions by project, and two agents that wait for an answer](docs/pictures/bridge.webp)

Coding agents work for hours, on several machines, each in a terminal of its own. One of them has been waiting for a "Yes" since lunch, another finished and nobody
noticed, and a third went away with the laptop's connection. Pandemonium shows them all in one place, tells you which one needs you, lets you answer from
any screen, and keeps what you start in it running when you leave. Sessions never depend on the console. Close it, restart it or lose the network, and they go on.

It comes in seventeen themes. The picture above is the first of them, sci-fi, and these are the others ([each one in full size](#themes)):

![The same bridge sixteen times: islands in a bright sky, a steampunk hall, a dungeon map, a grid of light, a war room, railroad stations at dusk, the capital of Hell, a greenhouse, the sea floor, the Moon, an arcade game, a pop-up book, a workshop full of creatures, decks above the clouds, a village in autumn, and embroidery on indigo linen](docs/pictures/themes.webp)

**On this page:** [What it can do](#what-it-can-do), [A look around](#a-look-around), [Install](#install), [How sessions work](#how-sessions-work),
[Patrol and Pathfinder](#patrol-and-pathfinder), [Missions](#missions), [Agents that direct agents](#agents-that-direct-agents), [Talking agents, and the map](#talking-agents-and-the-map),
[First officer](#first-officer), [Reports](#reports), [Night shift](#night-shift), [On your phone](#on-your-phone),
[AI-PM](#ai-pm), [Two accounts](#two-accounts-on-one-machine), [Keys](#keys), [Themes](#themes), [For scripts](#for-scripts), [How it is built](#how-it-is-built)

## What it can do

**See what your agents do**

- **[Bridge](#the-bridge)**: a live map of your machines, the agents on them, their helpers, and who talks to whom, next to a list of what needs you.
- **[Session](#a-session)**: the conversation with its whole history, every command with its output, every change, and the question it waits with.
- **[Side by side](#side-by-side)**: four sessions at once, each with its own reply line.
- **[Search](#find-anything)**: jump to any session, open or closed, or find what was said in one, on every machine.
- **[Replay](#talking-agents-and-the-map)**: play back the last hour or the last three days on the map, or only what you missed.
- **[Reports](#reports)**: what was done today, what is not committed or not pushed yet, where the time and your budget went, whether your live services run and how far
  behind they are, and why agents keep asking the same.
- **[Patrol](#patrol-and-pathfinder)**: finds the agents that are stuck: that go in circles, stopped, say nothing new or left off halfway.

**Work with them**

- **[Answer and approve](#a-session)**: questions, permissions and plans, as buttons, from any computer or your phone.
- **[Write](#a-session)**: messages, slash commands and pictures. Or flip to the real terminal of the same session with Command-J.
- **[Launch](#start-a-session)**: start Claude Code or Codex on any machine, in any folder, with the model, the rules and the account you choose.
- **[Take over](#how-sessions-work)**: bring in a Claude that runs in a plain shell, and go on with it here.
- **[Go back](#how-sessions-work)**: start again from any of your earlier messages, in a new session, also with the code as it was committed then.
- **[Hand over](#hand-over)**: when a budget runs out, Codex goes on where Claude stopped, or the other way around.
- **[After a restart](#after-a-restart)**: the sessions that were open on a machine are offered again, with one click.

**Let them work together**

- **[Missions](#missions)**: one goal, several agents. A lead makes a plan, you approve it, Claude and Codex work at the same time in copies of the
  code, every result is checked and reviewed by the other one, and nothing reaches your branch without your click.
- **[Rival solutions](#missions)**: two or three agents solve the same task, and you pick the best.
- **[Talking agents](#talking-agents-and-the-map)**: drag one agent onto another, to pass an answer on or to let the two agree on something.
- **[Agents that direct agents](#agents-that-direct-agents)**: a session may start others, write to them and wait for them, within fixed limits, and only when you allow it.
- **[Pathfinder](#patrol-and-pathfinder)**: one agent goes ahead, can only read, and comes back with up to three ways out for one that is stuck.
- **[Shared memory](#shared-memory)**: agents can ask whether a problem was solved before, on any machine.

**Be asked less, and be away**

- **[Yes to this kind](#yes-to-this-kind-for-an-hour)**: allow one kind of test or build for an hour, instead of thirty times.
- **[First officer](#first-officer)**: a small model answers routine questions by rules that you wrote.
- **[Night shift](#night-shift)**: missions that start by themselves, at a time, when a command fails or when it prints something new.
- **[Phone](#on-your-phone)**: the whole console on a small screen, with notifications when an agent needs you, a question for Siri, and a voice in your house that reads questions aloud.
- **[From outside](#from-outside)**: an optional second door for the road that opens only with a passkey.

**Let others ask**

- **[AI-PM](#ai-pm)**: people you trust ask questions about your projects on a machine of its own, get answers, PDFs, slides and pages, and can change nothing.

**Keep it in order**

- **[Accounts](#accounts-and-budget)**: who is signed in where, how much budget is left and how long it will last, and several accounts side by side on one machine.
- **[What happened](#how-sessions-work)**: a list of everything that was done from the console in the last 30 days, and by whom.
- **[For scripts](#for-scripts)**: everything the pages can do with sessions is also available over HTTPS, with keys that may do more or less.
- **[Seventeen themes](#themes)**: from holograms and a dungeon to railroad stations, a greenhouse, the sea floor, the Moon, a pop-up book, pilots in armor, and agents that embroider themselves.

### What it does by itself, and what waits for you to turn it on

| | At first | How to turn it on |
|---|---|---|
| Showing sessions, the map, search, replay, effort, why agents keep asking | on | |
| Notifications in the Mac app | on, when macOS allows them | |
| Notifications on a phone or in a browser | off | Settings, *Notify me*, on that device |
| Patrol, loose ends, the offer after a restart | on; they only look | |
| Patrol tells a session once to go on | off | on the page *Patrol* |
| A pathfinder goes by itself | off; you can always send one | on the page *Patrol* |
| Live services | off | name them in `config.yaml` |
| The day, once a day by itself | off; you can always ask | `evening` in `config.yaml` |
| Claude in every shell | off | Settings, for each machine |
| Yes to this kind | off | under a question; ends after an hour |
| Agents that direct agents | off | in the launch dialog, for that one session |
| Shared memory | off | Settings, *Shared memory* |
| First officer | off | Settings, *First officer* |
| Night shift | off | Settings, *Night shift* |
| A voice in your house | off | Settings, *New key for a script*, *Home assistant* |
| The door to the internet | does not exist | `outside` in `config.yaml`, and a passkey |
| AI-PM | does not exist | a machine of its own, and `aipm` in `config.yaml` |

### What it does not do

- The console never switches accounts by itself, never merges without your click, and never pushes.
- It does not replace Claude Code or Codex. They run on your machines as always, with your sign-in and your settings.
- It is for one person. Whoever signs in sees and controls everything, so there are no users with different rights. Only keys for scripts have levels.
  Whoever should only ask about your projects gets a token for [AI-PM](#ai-pm), which knows nothing of the console.
- It works with Claude Code and Codex, on Macs and Linux machines. The console itself needs a Mac.
- It has no cloud service of its own. The console talks to your machines over SSH, and to your browsers. Only this goes further: what the first officer and *The day* give Claude to
  read, with your own sign-in; what you hand over to the other tool, or what a pathfinder is told, as if you had typed it there; notifications, through the push service of your browser's maker; and the request for a certificate, if you open the door to the outside. Your agents
  themselves talk to Anthropic and OpenAI, as they do without it.

## A look around

### The bridge

The map shows each machine as a place of its own, with its agents on it: Claude in one color, Codex in another, small lights for the helpers they started, lines between agents
that talk, and one color, yellow in most themes, that only ever means "an agent waits for you". Click an agent to open it, or a machine to start something there.

Beside it is the list of what needs you, with what waits for an answer at the top:

- questions and permissions, with their buttons, so you can answer without opening the session,
- plans and results of missions that wait for your decision,
- agents that stopped with an error, and agents that finished and that you have not read yet,
- two agents that changed the same file, before that turns into a conflict,
- what patrol found, the routes that pathfinders brought back, and what was open before a machine restarted,
- a live service that is not well, a machine that cannot be reached, a summary that is ready, and what moved on while you were away.

On the left are all open sessions by project. The projects are yours to name in `config.yaml`; everything else is grouped by its repository.

### A session

![A session: a review from another agent, the change that followed, and a command that waits for approval](docs/pictures/session.webp)

- **Read**: the whole conversation, also what was said before you opened it. Commands, searches and edits are folded into one line each; open one to see its output or its
  changes in color.
- **Answer**: the question stands below the conversation with everything it is about. When something does not fit on the agent's own screen, the console says so.
- **Write**: Return sends, Shift-Return makes a new line. Slash commands such as `/compact` work too. A draft follows you to your other computers. *Stop* interrupts the agent.
- **At the side**: model, account and folder, how full the context is, the files it changed, its helpers, the agents it talks to, and a line to copy that opens the
  same session in any shell.
- **Close**: *Close session* at the top ends the agent, after asking you once more. So do *Close* side by side, and Command-K. The conversation is kept; write to it, and it opens again.
- **More**: rename it, pass its answer on to another agent, or go on with another account.

The projects, machines and accounts in the pictures on this page are made up.

### Side by side

Four conversations next to each other, each with its questions, a line to reply, and buttons to open or close it. Choose in each place which session it shows; the choice stays, on every computer.

### Start a session

Command-N in the app, Option-N in a browser, or just type what should be done in the line at the bottom of the bridge. You choose the machine (with its load), a folder where you worked before or any
other, Claude or Codex, the model, and how much it may do without asking:

| | Claude Code | Codex |
|---|---|---|
| As set up there | your own settings on that machine | your own settings on that machine |
| Ask before commands | you approve each one | only reads until you say yes |
| Accept edits, or work in the folder | asks for the rest | asks to go beyond the folder |
| Plan first | changes nothing yet | |
| Auto | Claude checks its own actions | |
| Never ask | everything is allowed | everything is allowed |

The dialog tells you when another account, or the other tool, has clearly more budget left. The same dialog opens a closed session again.

### Find anything

Command-K finds sessions by title, project, folder or machine, open and closed ones, and the pages and reports of the console. From three letters on it also looks through what was
said, on all machines at once, and opens the conversation at that place. It begins with the newest conversations; a button looks further back.

### Accounts and budget

The budget that is left stands at the top of every page. A click on it shows each account, on which machines it is in use, when its limits reset, and whether it lasts until then at the
present pace. You sign in, sign out and switch there, through the tools' own sign-in pages, for any machine and without a terminal. With [two accounts on one machine](#two-accounts-on-one-machine), a
Claude session can go on with the other one when a budget runs out.

## Install

You need a Mac with Python 3.9 or newer, and [tmux](https://github.com/tmux/tmux) (`brew install tmux`). Xcode's command line
tools are needed to build the Mac app. Each other machine needs SSH access with a key, Python 3.9 or newer, and tmux for Claude
Code. Nothing is installed on them. Where `python3` is older, name a newer one for that machine with `python:` in `config.yaml`.

Claude Code and Codex must be installed and signed in where you want to use them; you can also sign in from the console. Codex sessions need Codex's own background
service on that machine: `codex app-server daemon start`.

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
  Compare it with `.venv/bin/python -m pandemonium fingerprint` on the console's Mac. The app shows in the Dock how many agents wait. While
  it is open, it notifies you when one needs you or is done.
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

Two switches on the page *Patrol* are off until you turn them on: that patrol tells a session once to go on when it left off halfway, at most ten in a day and never one that has a question for you; and that a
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

## AI-PM

An optional module for somebody you trust, such as a product manager. They sign in with a token on a machine of its own, and ask Claude about your projects. Claude reads the source and answers in plain words, or makes a PDF, slides,
a document or a page to browse. Nothing can be changed from there, and everyone sees only the projects you choose.

![AI-PM in its five looks: flocks of dots, an answer next to a city in the morning, drops of liquid metal, a map with mountains, the same city at night, and a harp](aipm/picture.webp)

What it needs, how to install it, and why nothing can be changed: [aipm/README.md](aipm/README.md). Without the setting `aipm` in `config.yaml`, nothing of it is there.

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
| Command-K, or Control-K | Jump to any session, open or closed, or find what was said |
| Command-J, or Control-J | Conversation or terminal |
| Command-N in the app, Option-N in a browser | New session |
| Option-1 to Option-4 | Bridge, session, side by side, missions |
| Return, Shift-Return | Send, new line |

## Themes

Settings has seventeen looks for the same layout (or press Command-K and type *theme*). Your choice follows you to every computer.
Whatever it looks like, yellow says the same: an agent waits for you.

**Sci-fi**, the one it starts with: holograms over a nebula.

![Sci-fi: machines as rings of light over a dark nebula, agents as glowing crystals, messages as lines between them](docs/pictures/theme-scifi.webp)

**Aloft**, the bright one: balloons and airships over islands in the sky. The sun stands where it stands at your hour, and at night the moon is out.

![Aloft: machines as green islands in a blue sky, Claude as striped balloons, Codex as airships](docs/pictures/theme-aloft.webp)

**Steampunk**: brass turntables on a tiled floor. The gauge of each machine shows how many of its agents are at work, and the clock in the floor is right.

![Steampunk: machines as brass turntables with gauges among large gears, agents on pistons, a clock face in the floor](docs/pictures/theme-steam.webp)

**Dungeon**: parchment, dice and a graph paper map.

![Dungeon: machines as rooms on a blue graph paper map, agents as dice, the lists on parchment](docs/pictures/theme-dungeon.webp)

**Grid**: light walls on black glass.

![Grid: machines as rings of light on a black grid, agents as light cycles with bright trails](docs/pictures/theme-grid.webp)

**War room**: an army of agents on the map table.

![War room: machines as camps on an olive contour map, agents as squads of small soldiers under their signs](docs/pictures/theme-war.webp)

**Grand Central**: railroad stations at dusk, each with a clock that is right. The list of sessions is a departure board. "Now boarding" needs you, "delayed" is stuck,
"arrived" is your turn. Claude is an express under steam, Codex an electric with its arm on the wire.

![Grand Central: machines as round stations joined by viaducts in front of a city at dusk, agents as orange and blue trains, the list as a split-flap board](docs/pictures/theme-central.webp)

**Pandemonium**: the capital of Hell in Milton's *Paradise Lost*, from which the app has its name. The fires burn hotter the more work there is, and the imps say what is wrong:
"again!" goes in circles, "no coal" has stopped, "zzz" says nothing anymore.

![Pandemonium: machines as basalt terraces among rivers of lava with a palace behind them, agents as small horned smiths and cooks](docs/pictures/theme-pandemonium.webp)

**Greenhouse**, a bright one: Claude is a dahlia, Codex an agave. They grow as their context fills, one that needs you is in full yellow bloom, and one that failed has withered.

![Greenhouse: machines as terracotta beds joined by water channels under a glass roof, agents as orange and violet plants](docs/pictures/theme-greenhouse.webp)

**Abyss**: stations on the sea floor. Claude dives in submersibles, Codex drifts by as jellyfish, and both sink deeper as their context fills.

![Abyss: machines as lit stations on the sea floor, agents as small submersibles and glowing jellyfish, a whale in the dark](docs/pictures/theme-abyss.webp)

**Moonshot**: July 1969. Every machine says "Go", "Hold" when an agent waits for you, or "No go" when something is wrong. "1202" is an agent that goes in circles.

![Moonshot: machines as landing pads on a gray plain with craters and the Earth above, agents as orange landers and blue capsules](docs/pictures/theme-moonshot.webp)

**Arcade**: every machine is a level in chunky pixels, with gnomes for Claude and robots for Codex.

![Arcade: machines as floating pixel islands with snow, sand and a castle, agents as gnomes and robots](docs/pictures/theme-arcade.webp)

**Pop-up book**, another bright one: every machine is a scene that folds up from the page. Claude is a lion, Codex an elephant, and whoever is done lies down to sleep.

![Pop-up book: an open book on a pink table with folded paper scenes, a castle, a wood and a sailboat, agents as paper lions and elephants](docs/pictures/theme-popup.webp)

**Rascals**: a secret workshop inside a hill, where every machine is a contraption. Claude is a ball of fuzz with long ears, Codex a pear with its eyes on feelers. One that goes in circles
runs in a wheel, one that has stopped is tangled in its cable, and one that says nothing sleeps in a teacup.

![Rascals: a purple cave with shelves of glowing jars, machines as wooden platforms with a teapot, an organ and umbrellas, agents as fuzzy orange and blue creatures](docs/pictures/theme-rascals.webp)

**Sortie**: decks above the clouds at dawn, and small pilots in armor. Claude wears the beetle, with wing cases that open, and Codex the kite. Whoever works is in the air,
whoever is done has landed, and a yellow beacon stands over the one that needs you.

![Sortie: machines as ten-sided landing decks over pink and violet clouds, agents as orange beetle pilots and blue kite pilots, messages as vapor trails](docs/pictures/theme-sortie.webp)

**Hedgerow**: a village of small folk on an evening in autumn, in homes made from a gourd, a tree stump or an old beehive. Claude bakes, Codex keeps the bees, robins bring the messages,
and the one that needs you rings a bell under a yellow lantern.

![Hedgerow: machines as fenced gardens with small homes under a full moon, agents as bakers in orange and beekeepers in blue, a hedge with berries behind them](docs/pictures/theme-hedgerow.webp)

**Needlework**: the console is one piece of indigo linen, and every machine is a hoop. Claude is a fox and Codex a whale, and each stitches itself: the fuller its context, the more of the
picture is there. A tear is a failure, and a moth sits on whoever has gone silent. The pattern in the cloth comes from the names of your machines and the date, so it is a new one every day.

![Needlework: machines as embroidery hoops on dark blue cloth with white stitches, agents as embroidered foxes and whales, the one that needs you on yellow felt](docs/pictures/theme-needlework.webp)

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
