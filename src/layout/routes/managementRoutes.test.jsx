import React, { Suspense } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAuthenticatedMenus, getAuthenticatedPermissions } from "@/axios/userManagement/access";
import { useAuthStore } from "@/redux/slicers/authSlice";
import { useSubdomainStore } from "@/redux/slicers/subdomainSlice";
import { orderDomain } from "@/axios/masterdata/order";
import { buildWorkspace } from "./managementRegistry";
import ManagementRoutes from "./managementRoutes";

vi.mock("@/axios/userManagement/access", () => ({
  getAuthenticatedMenus: vi.fn(), getAuthenticatedPermissions: vi.fn(),
}));
vi.mock("@/axios/config", () => ({ axiosConfig: {} }));
vi.mock("../Layout", async () => ({ default: (await import("react-router-dom")).Outlet }));
vi.mock("../AuthLayout", () => ({ default: () => null }));
vi.mock("@/components/Loading", () => ({ default: () => null }));
vi.mock("@/pages/newDashboard/sales", () => ({ default: () => "Sales" }));
vi.mock("@/pages/dashboard/finance", () => ({ default: () => "Finance Dashboard" }));
vi.mock("@/pages/referensi/kolam", () => ({ default: () => "Daftar kolam" }));
vi.mock("@/pages/referensi/kolam/edit", () => ({ default: () => "Edit kolam" }));

const group = (role_id, role_name, ...links) => ({
  role_id, role_name, menus: links.map((route) => ({ name: route, route })),
});
function setup(groups) {
  getAuthenticatedMenus.mockResolvedValue({ data: { data: groups } });
  getAuthenticatedPermissions.mockResolvedValue({ data: { data: groups.map(({ role_id, role_name }) =>
    ({ role_id, role_name, permissions: [] })) } });
}
function open(path) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/auth/login" element="Masuk" />
            <Route path="*" element={<ManagementRoutes />} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  useSubdomainStore.setState({ subdomain: "management" });
  useAuthStore.setState({ isAuth: true, data: { user_id: "synthetic" } });
  setup([group(1, "Admin", "/dashboard-penjualan", "/pools")]);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
});

it("requires login before fetching access", async () => {
  useAuthStore.setState({ isAuth: false });
  open("/");
  expect(await screen.findByText("Masuk")).toBeTruthy();
  expect(getAuthenticatedMenus).not.toHaveBeenCalled();
});

it("uses the first available backend menu rather than a hardcoded Order redirect", async () => {
  open("/");
  expect(await screen.findByText("Sales")).toBeTruthy();
  expect(orderDomain()).toBe("admin");
});

it("serves a registered alias and ignores hidden menus", async () => {
  open("/kolam");
  expect(await screen.findByText("Daftar kolam")).toBeTruthy();
  const hidden = group(1, "Admin", "kolam");
  hidden.menus[0].is_visible = false;
  expect(buildWorkspace(hidden, [])).toBeNull();
});

it.each(["/kolam/edit", "/unknown/kolam", "/role-menu", "/dashboard/cfo", "/order"])(
  "denies unassigned direct path %s", async (path) => {
    open(path);
    expect(await screen.findByRole("alert")).toBeTruthy();
  },
);

it("keeps a role's grants separate and switches API context", async () => {
  setup([group(1, "Finance", "dashboard"), group(2, "Admin", "dashboard")]);
  open("/");
  fireEvent.click(await screen.findByText("Finance"));
  expect(await screen.findByText("Finance Dashboard")).toBeTruthy();
  expect(orderDomain()).toBe("finance");
  fireEvent.click(screen.getByText(/Ganti role/));
  fireEvent.click(await screen.findByText("Admin"));
  expect(await screen.findByText("Sales")).toBeTruthy();
  expect(orderDomain()).toBe("admin");
});

it("blocks failed loads and supports retry", async () => {
  getAuthenticatedPermissions.mockRejectedValueOnce(new Error("offline"));
  open("/");
  fireEvent.click(await screen.findByText("Coba lagi"));
  expect(await screen.findByText("Sales")).toBeTruthy();
});

it("requires a matching role and action permission for edit", async () => {
  getAuthenticatedPermissions.mockResolvedValue({ data: { data: [
    { role_id: 1, role_name: "Admin", permissions: [{ permission: "pool.change_pool" }] },
  ] } });
  open("/kolam/edit");
  expect(await screen.findByText("Edit kolam")).toBeTruthy();
});

it("does not use stored menus if the account has no assigned workspace", async () => {
  setup([]);
  open("/");
  expect(await screen.findByText(/Belum ada menu/)).toBeTruthy();
});

it("never sends Order requests to management or an unknown API prefix", () => {
  useAuthStore.setState({ data: { roles: "Custom" } });
  expect(() => orderDomain()).toThrow();
  useSubdomainStore.setState({ subdomain: "opx" });
  expect(orderDomain()).toBe("opx");
});

it("does not combine menu and edit grants from different roles", async () => {
  getAuthenticatedPermissions.mockResolvedValue({ data: { data: [
    { role_id: 1, role_name: "Admin", permissions: [] },
    { role_id: 2, role_name: "Finance", permissions: [{ permission: "pool.change_pool" }] },
  ] } });
  open("/kolam/edit");
  expect(await screen.findByRole("alert")).toBeTruthy();
});

it("limits settings to Superuser and keeps unsupported links out of navigation", () => {
  const links = ["user", "role-user", "role-menu", "permissions", "unknown", "invoices"];
  expect(buildWorkspace(group(1, "Opx", ...links), [])).toBeNull();
  const workspace = buildWorkspace(group(2, "Superuser", ...links), []);
  expect(workspace.menus.map((menu) => menu.link)).toEqual(links.slice(0, 4));
});

it.each([
  ["Chief", "dashboard-ceo"], ["Hydro", "dashboard-hydro"],
  ["Opx", "dashboard"], ["Finance", "dashboard-keuangan"], ["Admin", "dashboard-penjualan"],
])("resolves the dashboard for %s", (role, link) => {
  const workspace = buildWorkspace(group(1, role, link), []);
  expect(workspace.home).toBe(link);
  expect(workspace.routes.some((route) => route.path === link)).toBe(true);
});
