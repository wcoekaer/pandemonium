"""AI-PM: people you trust ask questions about your projects, and can change nothing.

It runs on a machine of its own, as four services that do not trust each other:

    keeper   fetches the repositories and lays out copies that nobody else can write
    web      signs people in with a token, keeps their conversations and files
    run      answers one question in a sandbox: Claude Code, the projects of that person (read-only), no network
    relay    the only way out of the sandbox: passes requests on to the model, and is the only one that has the key
"""
