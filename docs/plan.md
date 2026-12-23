# Pandemonium: build plan

**Goal:** the console described in [design.md](design.md), running on one Mac and tested against real Claude and Codex sessions.
**Stack:** Python 3.9+, aiohttp, PyYAML, cryptography; plain JavaScript; xterm.js; Swift for the Mac app.

## Constraints

- The code on the machines uses the standard library only. All Python runs on 3.9.
- The repository is public: no secrets, real host names, addresses, account names or transcripts, in fixtures either.
- US English. Every feature change updates README.md and config.example.yaml.

## Tasks

- [ ] 1. `agent/wire.py`: WebSocket client on a Unix socket. Test: fragments, ping, large messages, a closed peer.
- [ ] 2. `agent/screen.py`: read a question from a terminal screen. `parse(text) -> prompt | None`, `composer(text) -> state`.
- [ ] 3. `agent/claude.py`: transcripts to entries; who talks to whom. `Transcript.follow()`, `.older(before)`.
- [ ] 4. `agent/mux.py`: tmux. `start`, `send`, `answer`, `interrupt`, tested on a real tmux server with a stand-in program.
- [ ] 5. `agent/codex.py`: threads, turns, approvals and accounts, tested with a stand-in service.
- [ ] 6. `agent/main.py`: the loop: requests in, state and entries out.
- [ ] 7. `hub.py`: machines, reconnecting, merged state, projects. Test: a machine that drops and returns.
- [ ] 8. `auth.py`, `tls.py`: sign-in, devices, slowing down, certificates.
- [ ] 9. `web.py`, `terminal.py`: pages, WebSocket, terminals. Test: nothing answers without a session or from another origin.
- [ ] 10. `web/`: the interface, on real data. Checked in a browser at laptop and desktop size.
- [ ] 11. `mac/`: the app. 12. `install.sh`, README, example configuration, a check for private data.
- [ ] 13. Try it on real machines with throwaway sessions: start, answer, drop the link, take over, terminal.

## Inputs most likely to bite

- A question that changed between looking and answering: refuse, never press.
- Text left in the composer by someone in a terminal: refuse, and say so.
- A transcript line that is huge, half written or of an unknown kind: skip it, keep the rest.
- A machine that hangs without closing the connection: noticed within a minute, others unaffected.
- Session text that contains HTML or terminal control codes: shown as text, never run.
