const transient = new Set([1001, 1005, 1006, 1011, 1012, 1013, 1014]);

import { trackSocket } from './socketSession.js';

export function retryDelay(attempt, random = Math.random) {
  const ceiling = Math.min(30000, 1000 * 2 ** Math.min(attempt, 5));
  return Math.floor(ceiling * (1 + random()) / 2);
}

// Each owner has either a live ticket handle or a pending retry, never both.
export function reconnectSocket(open, url, { enabled = () => true, timeoutMs } = {}) {
  let current;
  let timer;
  let stopped = false;
  let attempt = 0;
  const owner = {
    get readyState() { return current?.readyState ?? WebSocket.CLOSED; },
    send(data) { current?.send(data); },
    acknowledge() {
      if (current) clearTimeout(timer);
    },
    close(code = 1000) {
      stopped = true;
      release();
      clearTimeout(timer);
      const previous = current;
      current = undefined;
      previous?.close(code);
    },
  };

  const release = trackSocket(() => owner.close());
  function connect() {
    if (stopped || current) return;
    if (!enabled()) return owner.close();
    let openedAt;
    let socket;
    try {
      socket = open(url);
    } catch {
      // Initial callers attach handlers after this factory returns.
      queueMicrotask(() => {
        if (stopped) return;
        stopped = true;
        release();
        owner.onerror?.();
        owner.onclose?.({ code: 1006 }, false);
      });
      return;
    }
    current = socket;
    function finish(event, timeout = false) {
      if (current !== socket) return;
      current = undefined;
      clearTimeout(timer);
      if (timeout) socket.close();
      const retry = socket.retryable !== false && transient.has(event.code) && enabled();
      if (retry) {
        if (openedAt !== undefined && Date.now() - openedAt >= 10000) attempt = 0;
        const pending = setTimeout(() => {
          if (timer !== pending) return;
          timer = undefined;
          connect();
        }, retryDelay(attempt++));
        timer = pending;
      } else {
        stopped = true;
        release();
      }
      owner.onclose?.(event, retry);
    }
    socket.onclose = event => finish(event);
    socket.onerror = () => { if (current === socket) owner.onerror?.(); };
    socket.onopen = () => {
      if (current !== socket) return;
      openedAt = Date.now();
      owner.onopen?.();
    };
    socket.onmessage = event => { if (current === socket) owner.onmessage?.(event); };
    if (timeoutMs) timer = setTimeout(() => finish({ code: 1006 }, true), timeoutMs);
    owner.onconnecting?.();
  }
  connect();
  return owner;
}
