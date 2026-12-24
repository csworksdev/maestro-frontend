import { createElement, lazy } from "react";
import { orderPrefix } from "@/utils/authRoles";
import { createRoutesFromElements } from "react-router-dom";
import { routeElements as admin } from "./adminRoutes";
import { routeElements as chief } from "./chiefRoutes";
import { routeElements as finance } from "./financeRoutes";
import { routeElements as opx } from "./operationalRoutes";
import { routeElements as hydro } from "./hydroRoutes";
import { getPermissionCodes, mapBackendMenuToSidebar } from "@/utils/accessControl";
import { availableMenus } from "@/utils/availableMenus";
import { getRoutePermissionCandidates } from "@/utils/permissionRoutes";

// Keep the original page components and parameter names, but never inherit
// legacy redirects, public routes or wildcard/preview aliases.
function pages(routes, parent = "") {
  return routes.flatMap(({ path, element, children }) => {
    const full = [parent, path].filter(Boolean).join("/");
    if (!full || full.includes("*")) return [];
    return children ? pages(children, full) : element ? [{ path: full, element }] : [];
  });
}

const byRole = new Map();
for (const [role, elements] of Object.entries({
  Admin: admin, Chief: chief, Finance: finance, Opx: opx, Hydro: hydro,
})) {
  const root = createRoutesFromElements(elements).find((route) => route.path === "/");
  byRole.set(role, pages(root.children));
}

const dashboards = {
  "dashboard-penjualan": "Admin",
  "dashboard-ceo": "Chief",
  "dashboard-keuangan": "Finance",
  "dashboard-hydro": "Hydro",
  operational: "Opx",
};
const aliases = new Map(Object.entries({
  role: "role-user", "kontak-wati": "kontakwati", periode: "periodisasi",
  pelatih: "trainer", "pengajuan-izin": "list-izin", expense: "finance/expense",
  "dashboard-cfo": "dashboard/cfo", "dashboard-karir": "karir/dashboard",
  "hydro-chart": "dashboard/chart", okupansi: "dashboard/operasional/okupansi",
}));
const Audit = lazy(() => import("@/pages/usermanagement/AccessAudit"));
const scopedPages = new Set(["cabang", "kolam", "pool", "siswa", "student", "trainer",
  "broadcast", "order", "finishedorder", "rekap-bulanan", "rekap-pelatih", "notifications"]);
const managementOnly = /^(user|role-user|role-menu|permissions)(\/|$)/;
function registry(role) {
  const routes = new Map();
  const add = ({ path, element }) => {
    const key = path.toLowerCase();
    if (managementOnly.test(key) && role !== "Superuser") return;
    if (/^order(\/|$)/.test(key) && !orderPrefix(role)) return;
    if (!routes.has(key)) routes.set(key, { path, element });
  };
  add({ path: "audit-logs", element: createElement(Audit) });
  // Conflicting paths must resolve in the active workspace, never by role order.
  for (const page of byRole.get(role) || []) add(page);
  for (const list of byRole.values()) {
    for (const page of list) {
      if (role !== "Superuser" && /^(dashboard$|loker|rekruitmen|reschedule)/i.test(page.path)) continue;
      add(page);
    }
  }
  for (const [path, owner] of Object.entries(dashboards)) {
    const page = byRole.get(owner).find((item) => item.path === "dashboard");
    if (page) add({ ...page, path });
  }
  return routes;
}

export function menuRouteChecker(role) {
  const routes = registry(role);
  return (menu) => {
    if (menu.menu_type !== "LINK") return true;
    const [mapped] = availableMenus(mapBackendMenuToSidebar([menu]));
    const link = mapped?.link?.replace(/\/+$/, "").toLowerCase();
    const path = aliases.get(link) || link;
    return routes.has(path) && !path.includes(":") && !/\/(add|edit)$/.test(path);
  };
}

export function buildWorkspace(group, permissions, scopeVersion = null) {
  const role = group.role_name;
  const routes = registry(role);
  // Never interpret a display name or a disabled permission as a grant.
  const codes = getPermissionCodes(permissions.filter((grant) =>
    grant?.is_active !== false && (grant?.permission || grant?.codename)
  ));
  const paths = new Set();
  function allowed(path) {
    if (scopeVersion && !scopedPages.has(path.split("/")[0])) return false;
    if (!scopeVersion && role === "Superuser") return true;
    if (path === "audit-logs") return codes.includes("view_auditlog");
    if (path === "list-izin" && !["Admin", "Opx"].includes(role)) return false;
    if (/^(follow-up|dashboard-follow-up)$/.test(path) && role !== "Admin") return false;
    const candidates = getRoutePermissionCandidates(path);
    if (!candidates.length) return path === "notifications";
    return candidates.some((code) => codes.includes(code));
  }
  function filterMenu(items) {
    return items.flatMap((item) => {
      const children = item.child ? "child" : item.multi_menu ? "multi_menu" : null;
      if (children) {
        const visible = filterMenu(item[children]);
        return visible.length ? [{ ...item, [children]: visible }] : [];
      }
      const key = item.link ? "link" : item.childlink ? "childlink" : "multiLink";
      const link = item[key]?.replace(/\/+$/, "").toLowerCase();
      const path = aliases.get(link) || link;
      if (!routes.has(path) || path.includes(":") || /\/(add|edit)$/.test(path) || !allowed(path)) return [];
      paths.add(path);
      return [{ ...item, [key]: path }];
    });
  }
  const menus = filterMenu(availableMenus(mapBackendMenuToSidebar(group.menus)));
  if (!scopeVersion && role === "Superuser") {
    for (const [link, title] of [["role-user", "Role"], ["role-menu", "Menu per role"], ["permissions", "Hak akses"], ["audit-logs", "Log Akses"]]) {
      if (!paths.has(link)) menus.push({ title, link, icon: "heroicons-outline:lock-closed" });
      paths.add(link);
    }
  }
  const home = paths.values().next().value;
  if (!home) return null;
  const visible = [...routes].filter(([path]) => {
    if (!allowed(path)) return false;
    if (path === "notifications" || paths.has(path)) return true;
    // Only explicit subordinate screens inherit a menu. A parent dashboard
    // must not grant unrelated dashboards or finance reports.
    const parent = path.slice(0, path.lastIndexOf("/"));
    if (path === "blogs/:blogid/edit") return paths.has("blogs");
    if (/\/(add|edit|detail|detailorderpelatih)$/.test(path)) return paths.has(parent);
    if (path.endsWith("/:applicationid")) return paths.has(parent.replace(/\/detail$/, ""));
    if (path.startsWith("dashboard/operasional/okupansi/")) return paths.has("dashboard/operasional/okupansi");
    return false;
  }).map(([, page]) => page);
  return { role, scopeVersion, id: String(group.role_id), menus, permissions, codes, home, routes: visible };
}
