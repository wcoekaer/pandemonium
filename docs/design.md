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
- **Not for the open internet.** Whoever gets in can run commands on every machine. Use the home network or a VPN.
- **Switching accounts** is always your click, through the tools' own login.

### Look

Science fiction around the work, plain text inside it. Yellow means one thing only: an agent waits for you. Orange is
Claude, blue is Codex. "Calm" turns the effects down, and the system's reduced-motion setting turns motion off.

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
