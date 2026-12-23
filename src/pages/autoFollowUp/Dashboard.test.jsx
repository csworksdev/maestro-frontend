import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAutoFollowUpDashboard } from "@/axios/autoFollowUp";
import { activitySeries } from "./ActivityChart";
import Dashboard from "./Dashboard";

vi.mock("@/redux/slicers/authSlice", () => ({ useAuthStore: () => "test-token" }));
vi.mock("@/utils/openSocket", () => ({ openTicketSocket: () => new WebSocket() }));
vi.mock("@/utils/wsUrl", () => ({ buildWsUrl: (path) => path }));
vi.mock("@/axios/autoFollowUp", () => ({ getAutoFollowUpDashboard: vi.fn() }));

const rows = [
  { pic_id: "a", name: "Alya", followups: 5, renewed: 2, rejected: 1 },
  { pic_id: "b", name: "Budi", followups: 3, renewed: 0, rejected: 2 },
];
const hourlyRows = rows.map((row) => ({ ...row, timeline: { "08:00": row } }));
const sockets = [];
const select = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const totals = () => screen.getAllByRole("definition").map((cell) => cell.textContent);
const push = (socket, payload) => act(() => socket.onmessage({
  data: JSON.stringify({ topic: "auto_followup_v2.dashboard", payload }),
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 960, height: 280 });
  vi.setSystemTime(new Date("2026-12-13T18:00:00Z"));
  vi.stubGlobal("WebSocket", vi.fn(() => {
    const socket = { send: vi.fn(), close: vi.fn() };
    sockets.push(socket);
    return socket;
  }));
  getAutoFollowUpDashboard.mockResolvedValue({ data: rows });
  render(<Dashboard />);
});

afterEach(() => {
  cleanup();
  sockets.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it("subscribes to current periods and keeps the chart, totals and table filtered by PIC", () => {
  const today = sockets[0];
  today.onopen();
  expect(JSON.parse(today.send.mock.calls[0][0])).toEqual({ action: "dashboard", params: { period: "today" } });
  push(today, hourlyRows);
  expect(totals()).toEqual(["8", "2", "3"]);
  select("PIC", "a");
  expect(totals()).toEqual(["5", "2", "1"]);
  const table = within(screen.getByRole("table"));
  expect(table.queryByText("Budi")).not.toBeInTheDocument();
  expect(table.getByText("Alya")).toBeInTheDocument();
  const chart = screen.getByRole("figure", { name: "Aktivitas per jam (WIB)" });
  expect(chart).not.toHaveTextContent("Alya");
  expect(chart.querySelector("svg")).toBeInTheDocument();
  const updated = { ...rows[0], followups: 6 };
  push(today, [{ ...updated, timeline: { "08:00": updated } }, hourlyRows[1]]);
  expect(totals()).toEqual(["6", "2", "1"]);
  select("Periode", "month");
  expect(today.close).toHaveBeenCalled();
  sockets[1].onopen();
  expect(JSON.parse(sockets[1].send.mock.calls[0][0]).params.period).toBe("month");
  push(sockets[1], rows.map((row) => ({ ...row, timeline: { "2026-12-10": row } })));
  expect(screen.getByRole("figure", { name: "Aktivitas per tanggal (WIB)" })).toBeInTheDocument();
  expect(totals()).toEqual(["5", "2", "1"]);
  expect(getAutoFollowUpDashboard).not.toHaveBeenCalled();
});

it("uses the API for previous full WIB days and valid custom ranges", async () => {
  for (const [period, start] of [["1", "2026-12-13"], ["7", "2026-12-07"], ["14", "2026-11-30"]]) {
    select("Periode", period);
    await screen.findByRole("table");
    expect(getAutoFollowUpDashboard).toHaveBeenLastCalledWith(
      { start_date: start, end_date: "2026-12-13" }, expect.anything(),
    );
  }
  expect(sockets[0].close).toHaveBeenCalled();
  push(sockets[0], []);
  expect(totals()).toEqual(["8", "2", "3"]);
  select("PIC", "b");
  select("Periode", "custom");
  select("Sampai tanggal", "2026-11-10");
  expect(screen.getByRole("alert")).toBeInTheDocument();
  select("Dari tanggal", "2026-11-01");
  await screen.findByRole("table");
  expect(getAutoFollowUpDashboard).toHaveBeenLastCalledWith(
    { start_date: "2026-11-01", end_date: "2026-11-10" }, expect.anything(),
  );
  expect(totals()).toEqual(["3", "0", "2"]);
  expect(sockets).toHaveLength(1);
});

it("combines visible PICs by time and fills gaps across midnight and month boundaries", () => {
  const hours = activitySeries(hourlyRows, "2026-12-14", "2026-12-14");
  expect(hours).toHaveLength(24);
  expect(hours[8]).toEqual({ time: "08:00", followups: 8, renewed: 2, rejected: 3 });
  expect(hours[23]).toEqual({ time: "23:00", followups: 0, renewed: 0, rejected: 0 });
  const days = activitySeries([{ timeline: { "2026-12-01": rows[0] } }], "2026-11-30", "2026-12-02");
  expect(days.map(({ time, followups }) => [time, followups])).toEqual([
    ["2026-11-30", 0], ["2026-12-01", 5], ["2026-12-02", 0],
  ]);
});
