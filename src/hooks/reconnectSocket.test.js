import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openTicketSocket } from '@/utils/openSocket';
import { useLeaveSocket } from './useLeaveSocket';
import { useSalesDashboardSocket } from './useSalesDashboardSocket';

vi.mock('@/utils/openSocket', () => ({ openTicketSocket: vi.fn() }));
vi.mock('@/utils/wsUrl', () => ({ buildWsUrl: path => path }));

let sockets;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  sockets = [];
  openTicketSocket.mockImplementation(() => {
    const socket = { readyState: WebSocket.CONNECTING, close: vi.fn(), send: vi.fn() };
    sockets.push(socket);
    return socket;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('uses the latest leave filter on retry and cancels on user change and unmount', () => {
  const { rerender, unmount } = renderHook(({ id, status }) => useLeaveSocket(id, 'Trainer', status), {
    initialProps: { id: 1, status: 'pending' },
  });
  act(() => sockets[0].onclose({ code: 1006 }));
  rerender({ id: 1, status: 'approved' });
  act(() => vi.advanceTimersByTime(500));
  act(() => sockets[1].onopen());
  expect(JSON.parse(sockets[1].send.mock.calls[0][0]).status).toBe('approved');
  rerender({ id: 2, status: 'approved' });
  expect(sockets[1].close).toHaveBeenCalledOnce();
  act(() => sockets[2].onclose({ code: 1006 }));
  unmount();
  act(() => vi.advanceTimersByTime(30000));
  expect(sockets).toHaveLength(3);
});

it('sales refresh replaces backoff; stale open and terminal close cannot restart it', () => {
  const { result } = renderHook(() => useSalesDashboardSocket('/ws/test/'));
  act(() => sockets[0].onclose({ code: 1006 }));
  act(() => result.current.refresh());
  act(() => sockets[0].onopen());
  expect(result.current.isConnected).toBe(false);
  act(() => sockets[1].onclose({ code: 4403 }));
  act(() => vi.advanceTimersByTime(30000));
  expect(result.current.isLoading).toBe(false);
  expect(sockets).toHaveLength(2);
});
