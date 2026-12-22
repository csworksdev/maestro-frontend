import { trackSocket } from './socketSession.js';

// Return a handle immediately so effect cleanup also owns the ticket request.
export function createTicketSocket(client, url, wsBaseUrl) {
  const controller = new AbortController();
  const { signal } = controller;
  let socket;
  let closed = false;
  let requesting = false;
  const handle = {
    get readyState() {
      return closed ? WebSocket.CLOSED : socket?.readyState ?? WebSocket.CONNECTING;
    },
    send(data) {
      if (!closed && socket?.readyState === WebSocket.OPEN) socket.send(data);
    },
    close(code) {
      if (closed) return;
      closed = true;
      release();
      controller.abort();
      socket?.close(code);
    },
  };

  const release = trackSocket(() => handle.close());

  async function connect() {
    const target = new URL(url);
    const api = new URL(client.defaults.baseURL, globalThis.location?.origin);
    if (api.protocol !== 'https:' || target.protocol !== 'wss:' ||
        target.origin !== new URL(wsBaseUrl).origin ||
        target.username || target.password || target.hash ||
        !target.pathname.startsWith('/ws/') ||
        [...target.searchParams.keys()].some(key => /^(token|access_token|jwt|ticket)$/i.test(key))) {
      throw new Error('Invalid realtime endpoint');
    }
    requesting = true;
    const { data } = await client.post('/api/ws/ticket/', { path: target.pathname }, {
      signal, timeout: 10000,
    });
    requesting = false;
    if (signal.aborted) return;
    if (typeof data?.ticket !== 'string' || !/^[A-Za-z0-9._~-]+$/.test(data.ticket) ||
        !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new Error('Invalid ticket response');
    }
    socket = new WebSocket(target.href, ['maestro.v1', 'ticket.' + data.ticket]);
    socket.onopen = () => { if (!closed) handle.onopen?.(); };
    socket.onmessage = event => { if (!closed) handle.onmessage?.(event); };
    socket.onerror = () => { if (!closed) handle.onerror?.(); };
    socket.onclose = event => {
      if (closed) return;
      closed = true;
      release();
      handle.onclose?.(event);
    };
  }

  connect().catch(error => {
    if (signal.aborted) return;
    closed = true;
    release();
    const status = error?.response?.status;
    // Keep the public close event unchanged, including synthetic code 1006.
    handle.retryable = requesting && error?.code !== 'ERR_CANCELED' &&
      error?.name !== 'AbortError' && (status == null || status === 408 ||
        status === 429 || (status >= 500 && status < 600));
    handle.onerror?.();
    handle.onclose?.({ code: status === 401 || status === 403 ? 4000 + status : 1006 });
  });
  return handle;
}
