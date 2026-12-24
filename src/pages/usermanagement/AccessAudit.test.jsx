import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { axiosConfig } from "@/axios/config";
import AccessAudit from "./AccessAudit";

vi.mock("@/axios/config", () => ({ axiosConfig: { get: vi.fn() } }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("renders only audit metadata and resets pagination on filtering", async () => {
  const event = {
    audit_log_id: "event-1", created_at: "2026-01-01T02:00:00Z",
    model: "t.order", method: "GET", status: 403, payload: "private-marker",
  };
  axiosConfig.get.mockResolvedValueOnce({ data: { results: [event], count: 31, snapshot: "fixed", next: "next" } })
    .mockResolvedValueOnce({ data: { results: [event], count: 31, previous: "prev" } })
    .mockResolvedValueOnce({ data: { results: [], count: 0 } });
  render(<AccessAudit />);
  expect(await screen.findByText("403")).toBeTruthy();
  expect(screen.queryByText("private-marker")).toBeNull();
  fireEvent.click(screen.getByText("Berikutnya"));
  await screen.findByText(/Halaman 2/);
  expect(axiosConfig.get.mock.calls[1][1].params.snapshot).toBe("fixed");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "POST" } });
  expect(await screen.findByText("Belum ada aktivitas.")).toBeTruthy();
  expect(axiosConfig.get).toHaveBeenLastCalledWith("/auth/audit-logs/",
    expect.objectContaining({ params: { page: 1, method: "POST" } }));
});

it("discards a delayed response after changing filters", async () => {
  let resolve;
  axiosConfig.get.mockReturnValueOnce(new Promise((done) => { resolve = done; }))
    .mockRejectedValueOnce(new Error("Denied"));
  render(<AccessAudit />);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "DELETE" } });
  await screen.findByRole("alert");
  resolve({ data: { results: [{ audit_log_id: "old", model: "old-marker" }] } });
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  expect(screen.queryByText("old-marker")).toBeNull();
});
