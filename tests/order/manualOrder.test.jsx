import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AddJadwal from "@/pages/order/cekJadwal/addJadwal";
import { AddOrder } from "@/axios/masterdata/order";

vi.mock("@/axios/masterdata/order", () => ({ AddOrder: vi.fn() }));
vi.mock("@/axios/masterdata/siswa", () => ({
  getSiswaAll: async () => ({ data: { results: [] } }),
}));
vi.mock("@/redux/slicers/authSlice", () => ({ useAuthStore: () => ({ user_id: 1 }) }));
vi.mock("@/components/ui/Icon", () => ({ default: () => null }));
vi.mock("react-select/async", () => ({
  default: ({ onChange }) => (
    <button type="button" onClick={() => onChange([{ value: "test", label: "Siswa Uji" }])}>
      Pilih siswa uji
    </button>
  ),
}));
vi.mock("react-flatpickr", async () => ({
  default: (await import("react")).forwardRef(({ onChange }, ref) => (
    <button type="button" ref={ref} onClick={() => onChange([new Date(2026, 0, 2)])}>
      Pilih tanggal
    </button>
  )),
}));

it("creates a manual paid order without a payment link", async () => {
  const reload = vi.fn();
  render(
    <AddJadwal
      params={{ trainer: { trainer_id: 1 }, pool: { value: 2 }, trainer_percentage: 50 }}
      product={[{ product_id: 3, package_name: "Privat 1", name: "Uji", price: 100, sellprice: 100 }]}
      reloadDataMaster={reload}
    />,
  );
  expect(screen.queryByText(/xendit/i)).not.toBeInTheDocument();
  expect(screen.getByText(/dicatat sebagai lunas/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Pilih siswa uji"));
  fireEvent.click(screen.getByRole("button", { name: "" }));
  fireEvent.click(screen.getByText(/uji - Rp/));
  fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "1" } });
  fireEvent.click(screen.getByText("Buat Order"));
  expect(await screen.findByText("Tanggal order wajib diisi")).toBeInTheDocument();
  expect(AddOrder).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Pilih tanggal"));
  fireEvent.click(screen.getByText("Buat Order"));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(AddOrder).toHaveBeenCalledTimes(1);
  expect(AddOrder).toHaveBeenCalledWith(expect.objectContaining({
    is_paid: "paid", invoice_id: null, order_date: "2026-01-02",
    students: [{ student_id: "test", is_new: false }],
  }));
});
