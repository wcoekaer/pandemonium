# Pandemonium: design

One place to read, answer and start every Claude Code and Codex session, on every machine. It runs on a Mac
that is always on. You open it from whichever computer you have in front of you, close it, and open it
somewhere else exactly where you were.

## Why

Many sessions run on several machines, each inside a plain SSH shell. Changing networks or switching from
laptop to desktop kills or hides them, and it is hard to keep track of who is waiting for an answer.

## Goals

- See every session on every machine, sorted by project, and which ones wait for you.
- Read a session live, with its whole history, and write to it: messages, answers, permissions, commands.
- Conversation view first; the real terminal of the same session one key away.
- Start sessions anywhere, reopen closed ones, and take over one that runs in a plain shell.
- A map of which agents run where and who talks to whom.
- See and switch accounts, with the budget that is left.
- Lose the connection without losing anything.

Not goals: showing sessions to other people, replacing the tools' own interfaces, switching accounts by itself.
It would have failed if it lost a session, answered the wrong question, or gave a stranger a shell.

## Approaches considered

1. **Web interface served by the Mac, with a small Mac app around it (chosen).** Updated in one place, works in any
   browser, nothing on the laptop to lose.
2. Fully native app. Best Mac feel, but Macs only, and every laptop needs each update.
3. Claude's own background sessions in place of tmux. Less to build, but idle ones are stopped after about an hour.

## How it works

```
 laptop                      the Mac (hub)                            each machine
 browser or Mac app  <-->  sign-in, web pages, WebSocket  <-- SSH -->  agent (Python, sent over SSH, not installed)
                            terminals (pty)               <-- SSH -->   |- tmux server "pandemonium"  -> Claude Code
                                                                        |- ~/.claude  (reads transcripts)
                                                                        '- Codex service (WebSocket on its socket)
```

- **Agent.** Standard library only, Python 3.9 or newer. The hub sends its source over SSH and talks JSON lines with it.
  Nothing is installed on the machine. This Mac runs the same agent as a local process.
- **Claude** runs in a tmux server of its own (`tmux -L pandemonium attach`). The conversation is read from the
  transcript. Messages are pasted; questions are read from the screen and answered by moving the selector.
- **Codex** runs in its own background service, which has an interface for everything.
- **Claude sessions in a plain shell** can be read, but not typed into. "Take over" ends the process and resumes the
  same conversation in tmux. Only you start that, and it asks first when the session is at work.

### Rules that keep it safe

- **An answer names the question it belongs to.** The agent looks at the screen again, compares, moves the selector,
  checks that it stands on the chosen option, and only then presses Return. Otherwise nothing is pressed.
- **A message is pasted only into an empty composer.** Text you left there in a terminal is never sent by accident.
- **Sign-in** uses the Mac account of whoever runs the hub, checked by macOS (PAM). The password is never stored or
  logged. Wrong passwords slow further tries down. A device stays signed in for 30 days and can be signed out from another.
- **HTTPS only**, with a certificate authority made on the first start. The Mac app pins it, as SSH does with host keys.
- **The port at home is not for the internet.** Whoever gets in can run commands on every machine. It refuses public IPv4 addresses, in case a
  router is set wrong. With IPv6 it cannot tell your own computers from strangers, so do not let it listen there without a firewall.
- **The door to the outside** (`outside.py`, `outside/Caddyfile`) is a separate one, and does not exist unless `config.yaml` names it. Caddy holds the certificate, cuts off
  slow and oversized requests, and brings visitors over a Unix socket that only this user can open. What arrives there counts as outside, whatever address it
  claims. It has no password, no script keys and no downloads: only a passkey (WebAuthn, with the device checking who you are). Making one needs an
  invitation from somebody signed in at home. Questions are signed, not stored, so asking costs nothing; each is answered once, within three minutes. Tries are
  limited per address, never for everyone, because that would let strangers lock you out, and whoever names one of your passkeys is checked at once. What strangers
  can write into logs is limited too, and the files of the page come from Caddy, so that slow visitors do not keep the console busy. A session belongs to the door
  it was made at, lasts 12 hours, and cannot make passkeys or keys through the console. That is a hurdle, not a wall: whoever is signed in can run commands as you,
  so a stolen session is as bad as somebody at your keyboard. Closing the door ends all sessions from outside at once.
- **The door has two bolts.** `open` is the setting, `shut` the one for a hurry. It is open only when `open` is exactly true and `shut` exactly false, so a damaged file means
  closed, until you open the door at home; one that cannot be read right now is not written over. Taking a passkey away works like shutting, a new one counts only when it is written down. It remembers who shut it: a voice lifts only what a voice has shut. Opening is written down first and counts after that; shutting counts
  at once, and is written down again later when the disk was full. While it is shut, devices outside get no notifications, except the warning that it was shut. `Outside.closed` is asked for each request, again after a request body has arrived (a slow sign-in must not slip through), and for each open connection. Shutting
  cuts off everyone even when the disk is full. Only a device at home can open it.
- **Switching accounts** is always your click, through the tools' own login.

### Look

Science fiction around the work, plain text inside it. Yellow means one thing only: an agent waits for you. Orange is
Claude, blue is Codex. "Calm" turns the effects down, and the system's reduced-motion setting turns motion off.

The other themes change colors, fonts and how the map is drawn, never the layout. `themes.js` lists them all. The first ones are in `skins.js` and at the end of `style.css`; every other one has a script
(`web/js/<id>.js`) and a style sheet (`web/themes/<id>.css`) of its own, which a page loads when somebody chooses it. Everything in such a sheet starts with `[data-theme=<id>]`, because it stays loaded when another theme
is chosen. `tests/test_themes.py` checks that a theme is whole and keeps to itself. A theme says with `tall` and `broad` how far its figures reach, so that no name covers them. When a computer cannot keep up, the map is drawn coarser (`Pace` in `holo.js`), as long as that makes it faster. All colors are variables, so a new
part of the page looks right in each of them when it uses these. The rule for yellow holds everywhere: one color means that an agent waits for you, and nothing else has it. A bright theme needs two of them, a dark one for letters
(`--ask`) and a bright one for areas (`--askfill`). What is painted once must be painted again when the browser loses it (`contextrestored`), and the map copies no pictures from one
canvas to another, because a busy graphics chip leaves them out.

## Calls made while building

- Python with aiohttp for the hub. The way sessions are found comes from the Minions display.
- The interface is plain JavaScript modules without a build step. xterm.js draws the terminal. Fonts are served locally.
- Shortcuts that browsers do not reserve: Command-K jumps, Command-J flips to the terminal, Option-N starts a session.
- The place where you were (view, session, unsent text) is kept on the hub, so another computer continues there.

## Profiles

A second account on a machine is a folder, not a second home: `CLAUDE_CONFIG_DIR` and `CODEX_HOME` are the tools' own way to do this,
and a different `$HOME` would take git, SSH keys and the shell's settings away from the session.

- A profile is found by its folder's name (`~/.claude-NAME`, `~/.codex-NAME`), so there is no list to keep.
- The sign-in is never copied. The rest is linked or copied, as the README says.
- `ANTHROPIC_CONFIG_DIR` is set too. Otherwise a Claude profile that is not signed in uses the sign-in of Anthropic's command line tool,
  if there is one, and the work is paid by an account nobody chose.
- Claude's conversations are linked, so any account can go on with them. Codex keeps an index of its threads in a database that belongs
  to one service, so its threads stay with their profile, and each profile has a service of its own.
- Moving a session to another account ends Claude and resumes the conversation, the same way as taking over a plain terminal.

## Directing many agents

The console started as a way to see and steer single sessions. The parts below let it direct a group of them. Asked for on 2026-12-23
("do all 9"); the calls are the builder's.

### What holds for all of it

- **You decide what reaches your code.** Agents work in copies on branches of their own. Nothing is merged into your branch, and nothing is
  pushed, without your click.
- **Off until you turn it on:** the first officer, agents that direct agents, and the night shift.
- **No agent answers another agent's permission questions.** Only you do, or the first officer within its limits.
- **Text from agents is information, not permission.** A message that passes between sessions says who wrote it and that it does not speak for you.
- **Everything that changes something is written down**, with who did it: you, a key, an agent, a mission, the first officer or the night shift.
- **Accounts** change only when you click.

### Groundwork

- *Keys* have a level: `brief` (one question), `look` (read), `work` (also start sessions and write to them) or `all`. Whoever may not say yes to commands cannot get
  around the question either: no session that never asks, no key presses but Escape, no message that starts with `!`. No key can make keys, sign devices out or change accounts.
- *Diary*: one file a day, `log/` for actions (90 days) and `history/` for what the sessions did (14 days).
- *Search* reads the conversations on each machine as they are, the newest first, for at most 15 seconds, and says how far back it came. No index:
  2 GB take about 3 seconds, and an index would be one more thing to keep on every machine.
- *Pictures* go to a private folder on the machine of the session; Claude gets the path as if it had been dragged into its terminal, Codex as an image.

### Tools for agents

Machines cannot reach the hub, and must not: the hub is at home and they may be anywhere. So the agent program on each machine listens on a private
Unix socket, and a session started with tools gets a small MCP server that connects to it. A call travels over the SSH connection that exists already.
Every session has its own secret, kept in a file only you can read, so a session can only act as itself.

### Missions

1. You give a goal, one or more places (machine and folder), and a command that checks the work, such as `make test`.
2. A lead agent reads the code, with editing turned off, and hands in a plan: tasks, who does each, and what depends on what. Nothing starts until you approve it.
3. Each task gets a copy of the code (`git worktree`) in `.claude/worktrees/` of the repository, on a branch of the mission. That place is inside a folder
   you trust already, so Claude does not ask again, and it is kept out of `git status` with `.git/info/exclude`.
4. *Proof*: when an agent says it is done, the console commits what is left, runs the check itself, and collects the changes and pictures. Then an agent of
   the other kind reviews the changes. What it finds goes back to the first one, at most twice; after that you decide.
5. Finished tasks are merged into the mission's branch, where the check runs again. The last step, into your branch, is yours.

*Rival solutions* are several agents on one task. You compare changes, checks and reviews side by side and pick one; the mission goes on with it.

Before a copy is made, the machine must have room for it: at least 1 GB, and three times the size of the code, stay free.

### First officer

Answers questions by rules you write in plain words. A model reads the rules and the question and picks an answer or leaves it to you. The limits are in the
code, not in the prompt: it only sees questions where every command is on a list of harmless ones (reading, building, testing), it never picks an answer
that lasts longer than this once, and it never touches trust questions, sign-ins, secrets, pushes, deployments, deletions or other machines.

- `harmless.py` is a list of what is allowed, word by word and option by option, not of what is forbidden. What it does not understand completely is not harmless:
  test runners have options that upload results or write them over any file. A pattern such as `src/*` counts only where any file would do, and the name of a task is read
  word by word, also in `buildAndShip`.
- Git takes any folder with the right files in it for a repository, and its settings name programs that git starts. So the agent program looks at the folders in a command with
  `git` (`pretends` in `agent/text.py`), read as a shell reads it, through links and `cd`; when one of them only looks like a repository, or nobody can say which folder it is, the
  question is yours.
- The exact command comes from the program, not from the screen, which wraps and cuts it. Codex sends it. Claude writes it into its transcript only after the
  answer, so sessions started here get a hook (`--settings`, next to your own hooks) that writes each request into a private file and answers nothing. The
  question on the screen must be exactly that command and its description; if two requests would look the same, it is yours.
- The screen shows a description, a dashed line and the command, and a note has to match both parts. A terminal wraps lines and may lose characters, so another note does not
  have to match to spoil it: if one that may still wait has the same letters and digits but wants something else, holds characters that a terminal does not print, or cannot be
  read, the question is yours. This matters because several helpers of one session may ask at once, and their notes are there before their questions are.
- A note counts for one question, never for a later one that looks like it. It has to be there for two looks, and not much later than its question. A question that already
  waited when Pandemonium connected is yours. So is one with something that the screen does not show (a folder outside that of the session, a command that goes on in the
  background).
- The question is checked again right before the answer. If it changed while the model was reading, nothing is sent.
- What remains: a build or a test runs the code of the project, and that code can do anything. The README says so.

### Yes to this kind

`kinds.py` says what a kind is, `standing.py` who has one and when it ends. The first officer reads your rules with a model; here no model takes part, because you saw the
command and the rest is comparing words.

- A kind comes from the exact command of a question that waits, and is worked out in the hub. The page sends only which question it was, so it can show no other thing than
  what will count.
- Each simple command in the line you saw becomes a rule. When the list of the first officer knows it as harmless, the rule is what it starts (`go test`), and more of it has to
  pass that list again. Otherwise the rule is the command itself, word for word, with gaps for numbers, files named like tests, and what a search option looks for. The next
  command is turned into a rule in the same way, and the two must be equal: so nothing can be new, missing or in another place.
- The folder that a `cd` at the beginning goes to is part of the rule, because `./check.sh` is another program there. Nothing may be piped into a command.
- Scripts and tasks are known by their names only, so the name has to say something harmless (`check`, `e2e`) and nothing else (`flush`, `apply`). `sudo`, deleting, git, the
  network, containers and databases are not on any list.
- Kinds live in memory only, belong to one session in one folder, and end after an hour. The question is checked again right before the answer.
- What remains is said in the dialog: a script can be changed by the agent that runs it.

### Reports

- *Live services*: the hub gives each machine its list, and the machine looks for itself. The commands come from `config.yaml` and nothing else; no request of a page can add
  one. Nothing is fetched, so the age of the repository is shown beside the count. One failed look can be a restart and is looked at again after 20 seconds; two are news.
  Three restarts within ten minutes count as not well, because such a service looks fine at any one moment.
- *Where the effort goes*: time is added up every ten seconds. When an account has used some more, that share is divided over the projects that worked with it since.
- *The day*: a model writes it from the last words of the agents, which are data to it. It has no tools. When it does not answer, the words themselves are shown.
- *Why agents keep asking*: each question is kept for 30 days, its first 200 letters, and counts for the first cause that fits: a folder outside the sandbox, the network,
  a harmless command, a long command line, the same program again. What is right to ask each time (`sudo`, a push) gets no advice.

### Claude in every shell

One line in the start file of your shell loads a function named `claude`. It starts a small Python program that decides: a conversation in a terminal goes into our tmux
server, with the hook that tells us exact commands; everything else, and every kind of trouble, ends in the plain program. The start file is copied first, a link stays a
link, and a `claude` of your own is never replaced.

### Agents that direct agents

The tools of a session that may direct others: `agents`, `start_agent`, `tell_agent`, `read_agent`, `wait_for_agents`, `stop_agent`. The hub carries them out, and
only for agents this session has started. When one finishes while its director does nothing, the director is told once. One level only: agents started by an agent
get no tools, so a mistake cannot multiply. A script key needs the level `all` to start a session that may direct others.

### Time travel

- *Replay*: the hub writes down every change of state; the map plays them back. The hub sends how the time span began and what changed, and the page works out
  the rest (`tape.js`). A quiet time counts as four minutes at most.
- *Go back to here*: a new session with the conversation up to a message; the old one stays as it is. Claude gets a shortened copy of the transcript, Codex forks
  the thread. Files stay as they are, or the new session gets a copy of the code as it was committed at that time.

### Map

Drag from one agent to another to pass an answer on, or let the two talk for a number of messages. Drag to a machine to start something there. Two agents that
changed the same file within two hours are connected in red.

A talk (`relay.py`) ends by itself: after the number of messages you chose, when one answers "nothing more", stops or gives no answer. Your goal for the talk
stands in the line that Pandemonium writes above each message, never in the text of the other agent, so neither can pretend to speak for you.

### Phone, voice, night shift

- *Notify me* (`push.py`): Web Push with a key pair of this console (VAPID) and encryption for the device (RFC 8291). Only the push services of the known browser
  makers are accepted as a destination, so a stolen session cannot make the hub call other addresses. A device that is signed out hears nothing more. Something is
  sent only when it has waited 20 seconds and no page was touched lately; several things at once become one message. What was sent is remembered across restarts.
- *Voice*: `GET /api/brief` answers "what needs me?" in sentences. A Shortcut keeps its key in plain sight, so there is a level `brief` that opens this one address.
- *A voice in the house* (`house.py`): a key of the level `house` opens `/api/house` and nothing else, and nothing else opens that address, not even a signed-in page. The
  outside application has no such route. What may be said with a voice is decided by what can go wrong: anyone in the room can speak, and words are misheard.
  - Yes (`may_yes`): the hook must have told us the exact command, no limit of the first officer applies, and every word passes his list of harmless commands. The command must
    also be short enough to be read aloud whole (160 letters), without strange characters, and `heard` in `harmless.py` must know it by ear: no file patterns, no other folder,
    and only tasks whose names are made of words it knows. What the first officer accepts by looking (`make test-cart`) is not enough here. So: no edits, plans, sign-ins, trust, choices, or "yes, and do not ask again".
  - From Codex, a command counts only when its question holds nothing else (`usual` in `agent/codex.py`): no extra rights, no other environment, no input for a running program, no
    shell from the project, and no field that is new to us.
  - No (`plain_no`): any permission question, with the plain "No", or "No, and stop" from Codex. Not for a question of a tool. Not for a choice between things, where "No" may be one of the answers.
  - The id of a question is random, belongs to the key it was given to, and ends after three minutes or one answer. Behind it stands what was read aloud (`mark`): session, process,
    folder, question, options and command. All of it is compared again, and the test for a yes repeated, right before the answer; the machine then compares the screen once more.
  - Forty times yes in an hour is the most. Each answer is written down as said by voice.
  - What agents write is spoken by one machine and heard by others. `aloud.py` finds wake words however they are spelled; such a text is not read. The
    finished sentence is checked, not only its parts, and a letter of which we do not know the sound counts as one too many. The name of a session is cut
    to a few words without punctuation, and one that sounds like our own sentences is left out.
  - A new question is read aloud once it is known what it is about, or after eight seconds, because the hook and the screen do not arrive at the same moment.
- *Night shift* (`night.py`): a rule starts a mission, never a loose session, so its worst case is spent budget. That is limited by the hours, the number of missions
  and the part of the account that must be left. "Never ask" does not exist at night. Its commands run in your folder, as you, so only you can write rules: no key can.
  A missed time is made up for two hours at most. After each wait it looks again whether the shift and the rule are still as they were, and starts happen one after
  the other, so that the limits hold. What you start yourself does not count for the night.

### Loose ends

`agent/ends.py` runs on each machine. Two programs of their own do the work, with low priority, a time limit, and a process group that is ended as a whole: one reads the
transcripts (30 seconds, and goes on where it stopped the next time), one asks git (45 seconds, 8 for each repository). So neither a huge repository nor a busy server can hang
the agent program.

- A repository can carry programs that git starts: filters, fsmonitor, hooks, signature checks, lazy fetches. All are switched off, and git writes no index. A repository
  with a filter whose name cannot be switched off, or not even be read as text, is not looked at. Its settings are read before git reads them: when they include another file,
  or lead to a folder that macOS protects, it is not looked at either.
- A transcript that uses up the time without coming to an end is left out from then on, so that the others get their turn, and the page says that something is missing.
- At most 40 repositories in one look; those that had to wait come first the next time, and what was seen of the others stays. When a program breaks off, that is reported as
  trouble, never as "everything is tidy".
- Commands and outputs are cut before patterns search them, so that an endless line does not use up the time of all others.
- Folders that macOS protects (Documents, Photos and so on) are left out, because looking there would show a question from the system. So is the home folder itself.
- Who left a change is known when an editing tool of that session wrote the file, or its commit is in the transcript. When neither is so, the sessions that worked in that
  folder around that time are named as a guess (`sure: false`). A file that a script changed can therefore be put down to nobody, or to a neighbor.
- Test results are the last ones an agent saw in its own conversation. Nothing is run, so "passed" can be older than the last change; the time stands next to it.

### After a restart

`revive.py` remembers which sessions were open, with their folder, account, model and rules, and the identity of the machine's start and of its tmux server. When either
changes, what was open and is gone becomes an offer for 14 days. Ending a session from the console, leaving it in a terminal, or `/clear` takes it off the list. Our tmux server stays alive
without sessions (`exit-empty off`), because otherwise closing the last one would look like a crash. Rules that skip questions are never restored by the first button: `back()` turns everything
that is not on a short list of safe rules into "ask". A session that directs others hands on no more than it has now (`rights` in `team.py`), and cannot wake an agent that still
waits for your click. The options of a running Claude are read only up to its name, which an agent may have chosen, and which therefore stands last.

### Hand over

`handover.py` asks the agent in its own session when that is idle and its account has at least 3 % left, and waits four minutes. An answer counts only if it follows our request. Otherwise the text is
put together without a model. The text of an agent is a draft for you and starts nothing. What looks like a secret is masked in both.
Names of files, branches and commands, and the last line of a test, stand in quotes that they cannot end (`quoted` in `parts.py`), because any agent can choose them.

### Shared memory

`lessons.py` gives two tools to sessions, over the same way as the tools that direct agents. Off by default, because it lets projects read about each other.

- What comes back stands between two marks with a random number and is introduced as data, not instructions. That lowers the risk that a lesson written by a misled
  agent misleads others; it does not remove it. Agents still ask before they act, by the rules of their session.
- `hush.py` finds what looks like a secret: known shapes of keys, passwords in addresses and settings, and long random words. Such a lesson is refused, and past
  conversations are masked, before they are cut to a few words: otherwise the choice of words could cut "password =" off. Random words are judged by how letters follow each other, which misses about one in five with 20 letters and one in thirty with 40.
- A lesson can be replaced only by the session that wrote it, and every one written is in "What happened".
- Limits: 1000 lessons, 12 written and 30 questions for each session in an hour. The session that asks does not find itself.
- Agents that were started by an agent, missions and the night shift do not get these tools.

### Patrol

`patrol.py` walks over what the hub knows already, once a minute, without a model. What it needs from a conversation comes from `agent/trail.py`, which reads the last entries of a session on
its own machine, at most every five seconds and only when something changed.

- A false alarm is worse than a miss. Commands that only look or wait (`grep`, `diff`, `test`, `sleep`) and refusals never count for circles, and neither does anything before your last
  message. Whether a test failed is judged by the same rules as for Loose ends, and what nobody can judge is left alone.
- A finding belongs to a state of the session: when that is another one now, it is gone at once, also between two walks.
- "Not a problem" remembers which case it was (the command, the question, since when), so a new case of the same kind is shown again.
- Left out: sessions of missions, pathfinders, machines that cannot be reached, and two agents of which one directs the other.
- It decides nothing but what is shown. `brief()` gets one sentence with a project and a machine, because that is read aloud. The nudge has fixed words, says that it comes from
  Pandemonium, and by itself it goes out once in the life of a session, to two sessions on a walk and ten in a day: when many seem to be stuck at once, patrol is wrong.

### Pathfinder

`pathfinder.py` starts a session that may only read, as the lead and the reviewers of a mission do (`reads` in `agent/desk.py`). Claude starts without your own rules, hooks and tool servers,
because they may allow more; what your settings deny stays denied. It has Bash, Read, Grep and Glob, and before each command a guard looks at it: only a plain `git diff`, `log`, `show` or
`status` goes through, because the shell turns a pattern into file names, and a file can be called `--output=x`. Codex gets its read-only sandbox, and no other tool servers, apps or plugins, which
know nothing of that sandbox. All this is kept with the session, so it also holds when it is opened again or goes on from an earlier point.

- What it is told about the stuck session was written by agents and programs. It is masked, cut, put between marks with a random number, and introduced as information.
- Its route comes back through a tool and is checked on the way in: one to three ways, at most eight steps and eight places each, every text cut to a length and to one line. Only the session
  that we sent can hand in a route, and only one.
- The route is a draft for you. It goes on as text, with a sender that says it was written by an agent that could only read, or between marks to the lead of a mission. The page asks for a
  mission with the number of the route, never with its text. Check and setup commands of a mission are never taken from it.
- Limits: three at once, one for each session, 15 minutes, one reminder. By itself: three in 24 hours, once for each circle, and only when an account is known to have more left than you set.
- Who may: `look` keys read, sending one needs what starting a session needs, and the two switches, "not a problem" and changing the words of a route need you.

### Modules

An optional part is a folder next to `pandemonium/` with a `console.py` and a `console.js`, and exists when `config.yaml` has a setting with the name of the folder. The first is AI-PM (`aipm/README.md`). The console knows none of them by name: they
bring their button, their page, their requests and their words for the log.

- **They get the least.** A request of a module is for you alone, so no key can make it. It works only at home and is written down. It has to say what is different, and cannot answer a request that the console has. So whoever forgets to say something gets a
  request that is too strict, not one that is open.
- **They are trusted code.** A module runs inside the console, and its page has the rights of the console's own page. This is for parts that live in this repository, not for something downloaded.
- Rejected: finding modules without a setting (a folder that lies there should do nothing), and a repository of its own for AI-PM (what masks secrets would exist twice, and the console and that machine could grow apart).
