// Before anything else: the color that was there last time, so that nothing flashes.
try { document.documentElement.style.background = localStorage.getItem('aipm-stage') || '#0a2bd6'; } catch { /* a private window */ }
