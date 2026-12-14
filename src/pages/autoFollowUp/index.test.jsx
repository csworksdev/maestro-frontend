import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import Swal from "sweetalert2";
import { getAutoFollowUpDashboard, recordAutoFollowUpAttempt } from "@/axios/autoFollowUp";
import { useAutoFollowUpSocket } from "@/hooks/useAutoFollowUpSocket";
import store from "@/store";
import AutoFollowUp from "./index";

vi.mock("@/hooks/useAutoFollowUpSocket", () => ({ useAutoFollowUpSocket: vi.fn() }));
vi.mock("@/axios/userManagement/user", () => ({ getUsersAll: async () => ({ data: [] }) }));
vi.mock("@/axios/autoFollowUp", async (importOriginal) => ({
  ...await importOriginal(),
  getAutoFollowUpDashboard: vi.fn(),
  recordAutoFollowUpAttempt: vi.fn(),
}));

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const historyEntry = {
  sequence: 1,
  admin: "Admin Alya",
  followup_date: "2026-12-09T03:30:00Z",
  catatan: "Orang tua akan memberi kabar hari Jumat.",
};

const setSocketRows = (key, status, followupStage, history, count = history.length) => {
  useAutoFollowUpSocket.mockReturnValue({
    dataByStatus: {
      [key]: [{
        order_id: "order-1",
        student_name: "Alya Putri",
        status_followup: status,
        followup_stage: followupStage,
        followup_number: count,
        history_followup: history,
      }],
    },
    countsByStatus: { [key]: 1 },
    loadingByStatus: {},
    refresh: vi.fn(),
  });
};

const page = () => <Provider store={store}><AutoFollowUp /></Provider>;

const renderFollowUp = (key, status, stage, history = [historyEntry], count) => {
  setSocketRows(key, status, stage, history, count);
  return render(page());
};

it("hides history in the Pending tab", async () => {
  renderFollowUp("pending", "pending");

  expect(await screen.findByText("Alya Putri")).toBeInTheDocument();
  expect(screen.queryByText("History Follow Up")).not.toBeInTheDocument();
  expect(screen.queryByText("FU-1")).not.toBeInTheDocument();
});

it("shows the claim in FU 1 and records FU 2", async () => {
  recordAutoFollowUpAttempt.mockResolvedValueOnce({});
  const feedback = vi.spyOn(Swal, "fire").mockResolvedValue({});
  renderFollowUp("followup-1", "in_progress", 1);
  fireEvent.click(screen.getByRole("tab", { name: /^FU 1/ }));

  expect(await screen.findByText("Alya Putri")).toBeInTheDocument();
  expect(screen.getByText("FU-1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Follow Up" }));

  expect(recordAutoFollowUpAttempt).toHaveBeenCalledTimes(1);
  expect(recordAutoFollowUpAttempt).toHaveBeenCalledWith("order-1");
  await waitFor(() => expect(feedback).toHaveBeenCalledTimes(1));
  expect(feedback).toHaveBeenCalledWith(expect.objectContaining({
    toast: true,
    showConfirmButton: false,
    text: "Follow up ke-2 berhasil dicatat.",
  }));
});

it.each([
  ["FU 1", "followup-1", "in_progress", 1],
  ["FU 2", "followup-2", "in_progress", 2],
  ["FU 3", "followup-3", "in_progress", 3],
  ["Menunggu Keputusan", "hold", "hold"],
  ["Perpanjang", "completed_renewed", "completed_renewed"],
  ["Menolak Perpanjangan", "completed_not_renewed", "completed_not_renewed"],
])("shows recorded history in the %s tab and order detail", async (tab, key, status, stage) => {
  renderFollowUp(key, status, stage);
  fireEvent.click(screen.getByRole("tab", { name: new RegExp(`^${tab}`) }));

  expect(await screen.findByText("FU-1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Detail Paket" }));

  const detail = within(await screen.findByRole("dialog"));
  expect(detail.getByText("FU-1")).toBeInTheDocument();
  expect(detail.getByText("Admin Alya")).toBeInTheDocument();
  expect(detail.getByText(/10\.30 WIB/)).toBeInTheDocument();
  expect(detail.queryByText("Perkiraan")).not.toBeInTheDocument();
});

it("keeps legacy history visible without an estimate label in the table and detail", async () => {
  renderFollowUp("hold", "hold", null, [{ ...historyEntry, is_estimated: true }]);
  fireEvent.click(screen.getByRole("tab", { name: /^Menunggu Keputusan/ }));
  expect(await screen.findByText("Admin Alya")).toBeInTheDocument();
  expect(screen.getByText("FU-1")).toBeInTheDocument();
  expect(screen.queryByText("Perkiraan")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Detail Paket" }));
  const detail = within(await screen.findByRole("dialog"));
  expect(detail.getByText("Admin Alya")).toBeInTheDocument();
  expect(detail.getByText(/10\.30 WIB/)).toBeInTheDocument();
  expect(detail.queryByText("Perkiraan")).not.toBeInTheDocument();
});

it("uses the recorded number from the API when the displayed count is stale", async () => {
  recordAutoFollowUpAttempt.mockResolvedValueOnce({ data: { followup_number: 3 } });
  const feedback = vi.spyOn(Swal, "fire").mockResolvedValue({});
  renderFollowUp("followup-1", "in_progress", 1);
  fireEvent.click(screen.getByRole("tab", { name: /^FU 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Follow Up" }));

  await waitFor(() => expect(feedback).toHaveBeenCalledWith(expect.objectContaining({
    text: "Follow up ke-3 berhasil dicatat.",
  })));
});

it("updates open order details when the socket supplies missing history", async () => {
  const { rerender } = renderFollowUp("followup-2", "in_progress", undefined, [], 2);
  fireEvent.click(screen.getByRole("tab", { name: /^FU 2/ }));
  expect(await screen.findByText("Belum ada history")).toBeInTheDocument();
  expect(screen.queryByText("FU-2")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Detail Paket" }));
  const detail = within(await screen.findByRole("dialog"));
  expect(detail.getByText("Belum ada history")).toBeInTheDocument();

  setSocketRows("followup-2", "in_progress", undefined, [
    { ...historyEntry, is_estimated: true },
    { ...historyEntry, sequence: 2, admin: "Admin Bima" },
  ]);
  rerender(page());

  expect(detail.queryByText("Belum ada history")).not.toBeInTheDocument();
  expect(detail.getByText("FU-1")).toBeInTheDocument();
  expect(detail.getByText("FU-2")).toBeInTheDocument();
  expect(detail.getByText("Admin Bima")).toBeInTheDocument();
  expect(detail.queryByText("Perkiraan")).not.toBeInTheDocument();
});

it("shows all three attempts and disables further follow-ups in FU 3", async () => {
  const history = [1, 2, 3].map((sequence) => ({ ...historyEntry, sequence }));
  renderFollowUp("followup-3", "in_progress", 3, history);
  fireEvent.click(screen.getByRole("tab", { name: /^FU 3/ }));

  expect(await screen.findByRole("button", { name: "Maksimal 3x" })).toBeDisabled();
  expect(screen.getAllByText(/^FU-\d$/).map((label) => label.textContent)).toEqual(["FU-1", "FU-2", "FU-3"]);
});

it("filters dashboard totals by PIC and requests the selected WIB dates", async () => {
  getAutoFollowUpDashboard.mockResolvedValue({ data: [
    { pic_id: "a", name: "Alya", followups: 5, renewed: 2, rejected: 1 },
    { pic_id: "b", name: "Budi", followups: 3, renewed: 0, rejected: 2 },
  ] });
  renderFollowUp("pending", "pending");
  fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
  const table = await screen.findByRole("table", { name: "Rekap per admin" });
  expect(within(table).getByText("Budi")).toBeInTheDocument();
  const totals = () => screen.getAllByRole("definition").map((cell) => cell.textContent);
  expect(totals()).toEqual(["8", "2", "3"]);
  fireEvent.change(screen.getByLabelText("PIC"), { target: { value: "a" } });
  expect(within(table).queryByText("Budi")).not.toBeInTheDocument();
  expect(totals()).toEqual(["5", "2", "1"]);
  fireEvent.change(screen.getByLabelText("Dari tanggal"), { target: { value: "2026-01-10" } });
  fireEvent.change(screen.getByLabelText("Sampai tanggal"), { target: { value: "2026-01-09" } });
  expect(screen.getByRole("alert")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Sampai tanggal"), { target: { value: "2026-01-10" } });
  await screen.findByRole("table", { name: "Rekap per admin" });
  expect(getAutoFollowUpDashboard).toHaveBeenLastCalledWith(
    { start_date: "2026-01-10", end_date: "2026-01-10" }, expect.anything(),
  );
  expect(totals()).toEqual(["5", "2", "1"]);
  fireEvent.click(screen.getByRole("button", { name: "Kembali ke daftar" }));
  expect(await screen.findByText("Alya Putri")).toBeInTheDocument();
});
