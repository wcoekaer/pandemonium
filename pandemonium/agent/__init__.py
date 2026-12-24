"""What runs on each machine. The hub sends these files over SSH; nothing is installed there.

Standard library only, Python 3.9 or newer.
"""

# In this order: a module may import only the ones before it.
MODULES = ("wire", "screen", "text", "mux", "profiles", "search", "code", "desk", "shell", "service", "claude", "codex", "ends", "trail", "machine", "main")
