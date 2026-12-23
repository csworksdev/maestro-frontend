import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { axiosAccessMutationConfig as api } from "@/axios/config";
import { AddRoles, EditRoles, getRolesAll } from "@/axios/userManagement/role";
import Menus from "./menu";
import Permissions from "./permission";
import Roles from "./role";

vi.mock("@/axios/config", () => ({
  axiosAccessMutationConfig: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/components/ui/Card", () => ({ default: ({ children, headerslot }) => <>{headerslot}{children}</> }));
vi.mock("@/components/ui/Icon", () => ({ default: () => null }));
vi.mock("@/components/Loading", () => ({ default: () => null }));
vi.mock("@/utils/showToast", () => ({ showToast: vi.fn() }));
vi.mock("@/redux/slicers/authSlice", () => ({
  useAuthStore: (selector) => selector({ data: { roles: "Superuser" } }),
}));

const menus = [
  { menu_id: "a", name: "Daftar", is_active: true, menu_type: "GROUP" },
  { menu_id: "b", name: "Kolam", is_active: true, menu_type: "LINK" },
  { menu_id: "c", name: "Siswa", is_active: true, menu_type: "LINK" },
];
function renderAccess(page) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={["/?role=7"]}>{page}</MemoryRouter>
  </QueryClientProvider>);
}
beforeEach(() => {
  api.get.mockImplementation(async (url, config) => {
    const page = config?.params?.page;
    if (url === "/auth/roles/") return { data: { results: [{ id: 2, name: "Other" }, { id: 7, name: "Demo" }] } };
    if (url === "/auth/menus/") return { data: { results: page === 1 ? menus.slice(0, 2) : menus.slice(2), next: page === 1 ? "next" : null } };
    if (url === "/auth/roles/7/menus/") return { data: { data: menus.slice(0, 2).map((item, i) => ({
      ...item, id: 21 + i, is_visible: !i, parent_id: null, children: [],
    })) } };
    if (url === "/auth/permissions/") return { data: { results: [
      { id: 8, name: "Lihat kolam", codename: "view_pool", content_type_model: "pool" },
    ] } };
    if (url === "/auth/roles/7/permissions/") return { data: { data: [{ id: 90, permission: "legacy.view_legacy" }] } };
    throw new Error("Unexpected request " + url);
  });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("maps Django role fields and keeps IDs out of the write body", async () => {
  expect((await getRolesAll()).data.results[1]).toMatchObject({ role_id: 7, role_name: "Demo" });
  await AddRoles({ role_name: " New " });
  await EditRoles(7, { role_id: 7, role_name: "Updated" });
  expect(api.post).toHaveBeenCalledWith("/auth/roles/", { name: "New" });
  expect(api.put).toHaveBeenCalledWith("/auth/roles/7/", { name: "Updated" });
});

it("links both editors to the chosen role", async () => {
  renderAccess(<Roles />);
  await screen.findByText("Demo");
  expect(screen.getAllByText("Atur menu")[1].getAttribute("href")).toBe("/role-menu?role=7");
  expect(screen.getAllByText("Hak akses")[1].getAttribute("href")).toBe("/permissions?role=7");
});

it("assigns a catalog UUID using the parent assignment ID", async () => {
  renderAccess(<Menus />);
  fireEvent.change(await screen.findByLabelText("Induk menu baru"), { target: { value: "21" } });
  fireEvent.click(screen.getByLabelText("Tambahkan Siswa"));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/auth/roles/7/menus/", { menu_id: "c", parent_id: 21 }));
  await screen.findByText("Perubahan tersimpan.");
});

it("restores a hidden assignment without editing the global menu", async () => {
  renderAccess(<Menus />);
  fireEvent.click(await screen.findByLabelText("Tampilkan Kolam"));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith("/auth/roles/7/menus/22/", { is_visible: true }));
  expect(api.get).toHaveBeenCalledWith("/auth/roles/7/menus/", { params: { include_hidden: true } });
});

it("sends the complete reorder envelope including numeric assignment IDs", async () => {
  renderAccess(<Menus />);
  fireEvent.click(await screen.findByLabelText("Naikkan Kolam"));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/auth/roles/7/menus/reorder/", {
    items: [{ id: 21, parent_id: null, sort_order: 2 }, { id: 22, parent_id: null, sort_order: 1 }],
  }));
});

it("keeps the existing tree and displays a failure instead of claiming a save", async () => {
  api.put.mockRejectedValueOnce(new Error("offline"));
  renderAccess(<Menus />);
  fireEvent.click(await screen.findByLabelText("Tampilkan Kolam"));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Tampilkan Kolam").checked).toBe(false);
  expect(screen.queryByText("Perubahan tersimpan.")).toBeNull();
});

it("preserves out-of-catalog permission IDs on sync", async () => {
  renderAccess(<Permissions />);
  await waitFor(() => expect(screen.getByLabelText("Role aktif").value).toBe("7"));
  await waitFor(() => expect(screen.getAllByText("View", { selector: "div" })[0].closest("button").disabled).toBe(false));
  fireEvent.click(screen.getAllByText("View", { selector: "div" })[0]);
  fireEvent.click(await screen.findByText("Simpan hak akses"));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/auth/roles/7/permissions/sync/", { permission_ids: [90, 8] }));
});
