import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAutoFollowUpSocket } from "./useAutoFollowUpSocket";

vi.mock("@/redux/slicers/authSlice", () => ({ useAuthStore: () => "test-token" }));
vi.mock("@/utils/openSocket", () => ({ openTicketSocket: () => new WebSocket() }));
vi.mock("@/utils/wsUrl", () => ({ buildWsUrl: (path) => path }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("routes list results by current FU number unless the server specifies a stage", () => {
  const socket = { send: vi.fn(), close: vi.fn() };
  vi.stubGlobal("WebSocket", vi.fn(() => socket));
  const { result } = renderHook(() => useAutoFollowUpSocket());
  act(() => socket.onopen());

  const results = [0, 1, 2, 3, 4].map((number) => ({ order_id: String(number), followup_number: number }));
  results.push({ order_id: "explicit", followup_number: 1, followup_stage: 2 });
  const expected = { 1: ["0", "1"], 2: ["2", "explicit"], 3: ["3", "4"] };
  for (const stage of [1, 2, 3]) {
    const key = `followup-${stage}`;
    const request = socket.send.mock.calls.map(([data]) => JSON.parse(data))
      .find(({ params }) => params.followup_stage === stage);
    act(() => socket.onmessage({
      data: JSON.stringify({ request_id: request.request_id, payload: { results, count: results.length } }),
    }));
    const rows = result.current.dataByStatus[key];
    expect(rows.map((row) => row.order_id)).toEqual(expected[stage]);
    expect(rows.every((row) => row.followup_stage === stage)).toBe(true);
    expect(result.current.countsByStatus[key]).toBe(expected[stage].length);
  }
});
