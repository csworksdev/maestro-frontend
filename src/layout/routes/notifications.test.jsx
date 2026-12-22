import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { axiosConfig } from "@/axios/config";
import App from "@/App";
import Notification from "@/components/partials/header/Tools/Notification";
import { useSubdomainStore } from "@/redux/slicers/subdomainSlice";

vi.mock("@/hooks/useFCMToken", () => ({ useFcmToken: () => ({}) }));
vi.mock("@/components/Loading", () => ({ default: () => null }));
vi.mock("@/components/ui/Dropdown", () => ({ default: ({ children }) => children }));

vi.mock("../Layout", async () => ({
  default: (await import("react-router-dom")).Outlet,
}));
vi.mock("../AuthLayout", () => ({ default: () => null }));
vi.mock("../PublicRoute", () => ({ default: () => null }));
vi.mock("../RoleMenuRouteFallback", () => ({ default: () => "404" }));
vi.mock("@/redux/slicers/authSlice", () => ({ useIsAuthenticated: () => true }));
vi.mock("@/pages/utility/chattest", () => ({ default: () => null }));
vi.mock("@/pages/app/chat", () => ({ default: () => null }));
vi.mock("@/pages/newDashboard/sales", () => ({ default: () => null }));
vi.mock("@/axios/config", () => ({ axiosConfig: vi.fn() }));

afterEach(cleanup);

it.each(["admin", "chief", "finance", "opx", "hydro"])(
  "opens the notification list from View all on %s",
  async (subdomain) => {
    useSubdomainStore.setState({ subdomain });
    axiosConfig.mockResolvedValue({
      data: {
        notifications: [
          { id: 1, title: "Order baru", created_at: "2026-01-01T00:00:00Z" },
        ],
      },
    });
    render(
      <MemoryRouter initialEntries={["/test/header"]}>
        <Routes>
          <Route path="/test/header" element={<Notification />} />
          <Route path="*" element={<App />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole("link", { name: "View all" }));
    expect(
      await screen.findByText("Order baru", {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(axiosConfig).toHaveBeenCalledWith("/api/notifications/");
  }
);

it.each(["admin", "finance"])("rejects old payment routes on %s", (subdomain) => {
  useSubdomainStore.setState({ subdomain });
  for (const path of ["/invoices", "/xendit/balance", "/xendit/transaction", "/xendit/invoice-history", "/xendit/invoice-history/test"]) {
    const view = render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByText("404")).toBeInTheDocument();
    view.unmount();
  }
});
