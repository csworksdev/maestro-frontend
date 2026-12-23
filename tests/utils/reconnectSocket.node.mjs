import test from 'node:test';
import { closeSessionSockets } from '../../src/utils/socketSession.js';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { reconnectSocket, retryDelay } from '../../src/utils/reconnectSocket.js';
import { createTicketSocket } from '../../src/utils/ticketSocket.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.method(Math, 'random', () => 0);
  const sockets = [];
  const open = () => {
    const socket = { close: t.mock.fn(), send: t.mock.fn() };
    sockets.push(socket);
    return socket;
  };
  return { sockets, open, tick: ms => t.mock.timers.tick(ms) };
}

test('equal jitter doubles, caps and stays positive', () => {
  for (const [attempt, cap] of [1000, 2000, 4000, 8000, 16000, 30000, 30000].entries()) {
    assert.equal(retryDelay(attempt, () => 0), cap / 2);
    assert.equal(retryDelay(attempt, () => 0.999999), cap - 1);
  }
});

test('duplicate events, stale callbacks, reset after stable open and cancellation', t => {
  const { open, sockets, tick } = setup(t);
  const owner = reconnectSocket(open);
  owner.onopen = t.mock.fn();
  owner.onmessage = assert.fail;
  sockets[0].onerror();
  sockets[0].onclose({ code: 1006 });
  sockets[0].onclose({ code: 1006 });
  tick(499);
  assert.equal(sockets.length, 1);
  tick(1);
  sockets[0].onmessage();
  sockets[0].onopen();
  sockets[1].onclose({ code: 1013 });
  tick(999);
  assert.equal(sockets.length, 2);
  tick(1);
  sockets[2].onopen();
  assert.equal(owner.onopen.mock.callCount(), 1);
  tick(10000);
  sockets[2].onclose({ code: 1012 });
  tick(500);
  assert.equal(sockets.length, 4);
  sockets[3].onclose({ code: 1011 });
  owner.close();
  tick(60000);
  assert.equal(sockets.length, 4);
});

test('rapid opens keep backoff; logout drains active and waiting owners', t => {
  const { open, sockets, tick } = setup(t);
  reconnectSocket(open);
  sockets[0].onopen();
  sockets[0].onclose({ code: 1011 });
  tick(500);
  sockets[1].onopen();
  sockets[1].onclose({ code: 1011 });
  tick(999);
  assert.equal(sockets.length, 2);
  reconnectSocket(open);
  closeSessionSockets();
  tick(60000);
  assert.equal(sockets.length, 3);
  assert.equal(sockets[2].close.mock.callCount(), 1);
});

test('terminal closes and lost session never reconnect', t => {
  const { open, sockets, tick } = setup(t);
  for (const code of [1000, 1002, 1008, 4401, 4403, 4404]) {
    reconnectSocket(open);
    sockets.at(-1).onclose({ code });
  }
  let active = true;
  reconnectSocket(open, '', { enabled: () => active });
  sockets.at(-1).onclose({ code: 1006 });
  active = false;
  tick(60000);
  assert.equal(sockets.length, 7);
});

test('dashboard deadline closes only its own attempt, acknowledgement cancels it', t => {
  const { open, sockets, tick } = setup(t);
  const owner = reconnectSocket(open, '', { timeoutMs: 15000 });
  const other = reconnectSocket(open);
  tick(15000);
  assert.equal(sockets[0].close.mock.callCount(), 1);
  sockets[0].onclose({ code: 1006 });
  tick(500);
  owner.acknowledge();
  tick(60000);
  assert.equal(sockets.length, 3);
  assert.equal(sockets[1].close.mock.callCount(), 0);
  owner.close();
  other.close();
});

test('ticket errors classified without changing close codes; pending retry is aborted', async t => {
  const { tick } = setup(t);
  const base = 'wss://example.invalid';
  for (const status of [400, 401, 403, 404, 422, 408, 429, 500, 503, undefined]) {
    const signals = [];
    const client = {
      defaults: { baseURL: 'https://example.invalid' },
      async post(path, body, { signal }) {
        signals.push(signal);
        if (signals.length === 1) throw { response: { status } };
        return new Promise(() => {});
      },
    };
    const owner = reconnectSocket(url => createTicketSocket(client, url, base), base + '/ws/test/');
    await flush();
    tick(60000);
    const retry = [408, 429, 500, 503, undefined].includes(status);
    assert.equal(signals.length, retry ? 2 : 1);
    owner.close();
    if (retry) assert.equal(signals[1].aborted, true);
  }
});

test('synchronous configuration failure notifies once unless disposed', async t => {
  const { tick } = setup(t);
  const open = t.mock.fn(() => { throw new Error('invalid configuration'); });
  const first = reconnectSocket(open);
  first.onclose = assert.fail;
  first.close();
  const second = reconnectSocket(open);
  second.onclose = t.mock.fn();
  await flush();
  tick(60000);
  assert.equal(second.onclose.mock.callCount(), 1);
  assert.equal(second.onclose.mock.calls[0].arguments[1], false);
  assert.equal(open.mock.callCount(), 2);
});

test('invalid endpoint, malformed ticket and cancellation are terminal', async t => {
  const { tick } = setup(t);
  const base = 'wss://example.invalid';
  for (const [path, post] of [
    ['/invalid/', assert.fail],
    ['/ws/test/', async () => ({ data: {} })],
    ['/ws/test/', async () => { throw { code: 'ERR_CANCELED' }; }],
  ]) {
    const client = { defaults: { baseURL: 'https://example.invalid' }, post };
    const open = t.mock.fn(() => createTicketSocket(client, base + path, base));
    const owner = reconnectSocket(open);
    owner.onclose = t.mock.fn();
    await flush();
    tick(60000);
    assert.equal(owner.onclose.mock.callCount(), 1);
    assert.equal(owner.onclose.mock.calls[0].arguments[1], false);
    assert.equal(open.mock.callCount(), 1);
  }
});
