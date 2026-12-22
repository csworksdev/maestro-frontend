const active = new Set();

export function trackSocket(close) {
  active.add(close);
  return () => active.delete(close);
}

export function closeSessionSockets() {
  for (const close of [...active]) {
    active.delete(close);
    try { close(); } catch { /* Continue draining other owners. */ }
  }
}
