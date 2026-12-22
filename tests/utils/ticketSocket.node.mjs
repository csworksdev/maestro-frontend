import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { createTicketSocket } from '../../src/utils/ticketSocket.js';

const base = 'wss://realtime.invalid';
const url = `${base}/ws/schedule/?pool=A+B&day=Senin`;
const response = ticket => ({ data: { ticket, expires_in: 30 } });
const client = post => ({ defaults: { baseURL: 'https://example.invalid' }, post });
const sockets = [];
globalThis.WebSocket = class {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  constructor(url, protocols) { sockets.push(this); this.url = url; this.protocols = protocols; }
  close(code) { this.code = code; }
  send(data) { this.sent = data; }
};
test.beforeEach(() => { sockets.length = 0; });

test('fresh ticket per attempt, pathname only, filters and payload preserved', async () => {
  let count = 0;
  const api = client(async (endpoint, body) => {
    assert.equal(endpoint, '/api/ws/ticket/');
    assert.deepEqual(body, { path: '/ws/schedule/' });
    return response(`mock-${++count}`);
  });
  for (const n of [1, 2]) {
    const handle = createTicketSocket(api, url, base);
    handle.onopen = () => handle.send('payload');
    await flush();
    const ws = sockets[n - 1];
    assert.equal(ws.url, url);
    assert.deepEqual(ws.protocols, ['maestro.v1', `ticket.mock-${n}`]);
    ws.readyState = WebSocket.OPEN;
    ws.onopen();
    assert.equal(ws.sent, 'payload');
    handle.onclose = assert.fail;
    handle.close(1000);
    assert.equal(ws.code, 1000);
    ws.onclose({ code: 1006 });
  }
});

test('cleanup cancels pending POST and ignores late success', async () => {
  let signal;
  const handle = createTicketSocket(client(async (_, body, config) => {
    signal = config.signal;
    return response('late');
  }), url, base);
  handle.onclose = assert.fail;
  assert.equal(handle.readyState, WebSocket.CONNECTING);
  if (handle.readyState === WebSocket.CONNECTING) handle.close();
  assert.equal(handle.readyState, WebSocket.CLOSED);
  assert.ok(signal.aborted);
  await flush();
  assert.equal(sockets.length, 0);
});

test('rejects untrusted origins before requesting a ticket', async () => {
  let requests = 0;
  const api = client(async () => { requests++; return response('mock'); });
  for (const target of [
    'wss://example.invalid/ws/schedule/',
    'wss://realtime.invalid.other.invalid/ws/schedule/',
    'wss://realtime.invalid:8443/ws/schedule/',
    'ws://realtime.invalid/ws/schedule/',
    'wss://realtime.invalid@other.invalid/ws/schedule/',
  ]) {
    const handle = createTicketSocket(api, target, base);
    await flush();
    assert.equal(handle.readyState, WebSocket.CLOSED);
  }
  assert.equal(requests, 0);
  assert.equal(sockets.length, 0);
});

test('cleanup closes a connecting native socket and suppresses late events', async () => {
  const handle = createTicketSocket(client(async () => response('mock')), url, base);
  await flush();
  const [ws] = sockets;
  ws.readyState = WebSocket.CONNECTING;
  handle.onopen = handle.onclose = handle.onmessage = handle.onerror = assert.fail;
  assert.equal(handle.readyState, WebSocket.CONNECTING);
  handle.close(1000);
  assert.equal(ws.code, 1000);
  ws.onopen();
  ws.onmessage({ data: 'late' });
  ws.onerror();
  ws.onclose({ code: 1006 });
});

test('rejection, invalid response and credential URLs never open a socket', async () => {
  for (const [post, target, code] of [
    [async () => { throw { response: { status: 401 } }; }, url, 4401],
    [async () => response(''), url, 1006],
    [async () => response('mock'), url + '&token=dummy', 1006],
    [async () => response('mock'), url + '&ticket=dummy', 1006],
  ]) {
    let close;
    const handle = createTicketSocket(client(post), target, base);
    handle.onclose = event => { close = event; };
    await flush();
    assert.deepEqual(close, { code });
    assert.equal(sockets.length, 0);
  }
});
