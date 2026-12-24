# Entries

A conversation is a list of entries, the same for Claude and Codex. An entry that arrives again with the same `id` replaces
the one before it. Every entry has `id`, `at` (seconds) and `kind`:

| kind | Fields | What it is |
|---|---|---|
| `you` | `text`, `pictures` (how many) | your message |
| `say` | `text` (Markdown), `partial` while it is being written, `wrong` when the program says it and not the agent: what stopped it | what the agent says |
| `tool` | `name`, `title`, `detail`, `state` (running, done, failed), `output`, `diff` [{file, lines}] | something it did |
| `helper` | `title`, `detail`, `state`, `output` | a helper it started |
| `asked` | `title`, `state`, `answer` | a question it asked you |
| `from`, `to` | `who`, `text` | a message from or to another agent |
| `note` | `text`, `more` | anything else worth a line |
