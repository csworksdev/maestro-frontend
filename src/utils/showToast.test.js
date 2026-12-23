import { waitFor } from "@testing-library/react";
import Swal from "sweetalert2";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { showLoadingToast, showToast } from "./showToast";

beforeEach(() => vi.stubGlobal("matchMedia", () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
})));

afterEach(() => {
  Swal.close();
  vi.unstubAllGlobals();
});

it("shows operation feedback as a toast with no confirmation button", () => {
  showToast("Berhasil", "Data berhasil ditambahkan.", "success");

  expect(Swal.getPopup()).toHaveClass("swal2-toast");
  expect(Swal.getHtmlContainer()).toHaveTextContent("Data berhasil ditambahkan.");
  expect(Swal.getConfirmButton()).not.toBeVisible();
});

it("replaces a loading toast with the operation result", async () => {
  showLoadingToast("Menyimpan", "Mohon tunggu.");

  await waitFor(() => expect(Swal.getPopup()).toHaveAttribute("aria-busy", "true"));
  expect(Swal.getPopup()).toHaveClass("swal2-toast");

  showToast({ title: "Gagal", text: "Data gagal disimpan.", icon: "error" });

  expect(Swal.getPopup()).toHaveClass("swal2-toast");
  expect(Swal.getPopup()).not.toHaveAttribute("aria-busy", "true");
  expect(Swal.getHtmlContainer()).toHaveTextContent("Data gagal disimpan.");
});
