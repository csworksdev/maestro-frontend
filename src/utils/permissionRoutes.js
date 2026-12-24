import { hasAnyPermission } from "@/utils/accessControl";

const ALWAYS_ALLOWED_PATHS = new Set(["", "dashboard", "notifications"]);

const ROUTE_MODELS = [
  { path: "audit-logs", model: "auditlog" },
  ...["dashboard", "dashboard-penjualan", "dashboard-ceo", "dashboard-keuangan",
    "dashboard-hydro", "operational"].map((path) => ({ path, model: "order" })),
  { path: "blogs/categories", model: "category" },
  { path: "blogs/tags", model: "tag" },
  { path: "blogs/media", model: "media" },
  { path: "blogs", model: "post" },
  { path: "follow-up", model: "autofollowupv2" },
  { path: "dashboard-follow-up", model: "autofollowupv2" },
  { path: "followup-perpanjang", model: "followup" },
  { path: "karir/dashboard", model: "jobapplication" },
  { path: "karir/loker", model: "job" },
  { path: "karir/rekruitmen", model: "jobapplication" },
  { path: "karir/tahapan", model: "stage" },
  { path: "role-menu", permissions: ["change_group", "change_menu"] },
  { path: "user", model: "user" },
  { path: "role", model: "group" },
  { path: "role-user", model: "group" },
  { path: "permissions", model: "permission" },
  { path: "departments", model: "department" },
  ...["loker", "jobs", "career/jobs", "api/career/jobs"].map((path) => ({ path, model: "job" })),
  ...["rekruitmen", "applications", "career/applications", "api/career/applications",
    "tahapan", "cek-cv", "interview-user", "validasi-video-renang", "interview-owner",
    "kontrak"].map((path) => ({ path, model: "jobapplication" })),
  { path: "order", model: "order" },
  { path: "finishedorder", model: "order" },
  { path: "cek-jadwal", model: "order" },
  { path: "rekap-bulanan", model: "order" },
  { path: "rekap-pelatih", model: "order" },
  { path: "siswa", model: "student" },
  { path: "student", model: "student" },
  { path: "trainer", model: "trainer" },
  { path: "produk", model: "product" },
  { path: "paket", model: "package" },
  { path: "periodisasi", model: "periodisasi" },
  { path: "cabang", model: "branch" },
  { path: "kolam", model: "pool" },
  { path: "pool", model: "pool" },
  { path: "spesialisasi", model: "specialization" },
  { path: "promo", model: "promo" },
  { path: "broadcast", model: "student" },
  { path: "kontakwati", model: "newcontactmessage" },
  { path: "list-izin", model: "trainerleaverequest" },
  { path: "reschedule", model: "reschedule" },
  { path: "finance/expense", model: "expense" },
  { path: "daily", model: "order" },
  { path: "chart", model: "order" },
];

const normalizePath = (value = "") =>
  String(value)
    .split("?")[0]
    .split("#")[0]
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();

const getActionFromPath = (path) => {
  const segments = normalizePath(path).split("/");
  const lastSegment = segments[segments.length - 1];

  if (lastSegment === "add") return "add";
  if (lastSegment === "edit") return "change";
  return "view";
};

const getRouteRule = (path) => {
  const normalizedPath = normalizePath(path);
  return ROUTE_MODELS.find(
    (rule) =>
      normalizedPath === rule.path ||
      normalizedPath.startsWith(`${rule.path}/`),
  );
};

export const getRoutePermissionCandidates = (path) => {
  const rule = getRouteRule(path);
  if (!rule) return [];
  if (rule.permissions) return rule.permissions;

  const action = getActionFromPath(path);
  return [`${action}_${rule.model}`];
};

const getMenuChildren = (item) => [
  ...(Array.isArray(item?.child) ? item.child : []),
  ...(Array.isArray(item?.multi_menu) ? item.multi_menu : []),
];

const collectMenuPaths = (menus = []) =>
  menus.flatMap((item) => {
    const paths = [
      item?.link,
      item?.originalLink,
      item?.childlink,
      item?.original_childlink,
      item?.multiLink,
      item?.originalMultiLink,
    ].filter(Boolean);

    return [...paths, ...collectMenuPaths(getMenuChildren(item))];
  });

export const canAccessPath = ({
  pathname = "",
  menus = [],
  permissionCodes = [],
  accessLoaded = false,
  accessError = null,
  allowMenuAccessOnly = false,
} = {}) => {
  const normalizedPath = normalizePath(pathname);
  const firstSegment = normalizedPath.split("/")[0] || "";

  if (
    ALWAYS_ALLOWED_PATHS.has(normalizedPath) ||
    ALWAYS_ALLOWED_PATHS.has(firstSegment)
  ) {
    return true;
  }

  if (!accessLoaded || accessError) {
    return true;
  }

  const menuPaths = collectMenuPaths(menus).map(normalizePath).filter(Boolean);
  const hasMenuAccess = menuPaths.some(
    (menuPath) =>
      normalizedPath === menuPath || normalizedPath.startsWith(`${menuPath}/`),
  );
  const permissionCandidates = getRoutePermissionCandidates(normalizedPath);
  const hasPermissionData = permissionCodes.length > 0;
  const hasPermissionAccess =
    hasPermissionData &&
    hasAnyPermission(permissionCodes, permissionCandidates);

  if (hasMenuAccess) {
    if (allowMenuAccessOnly) return true;
    return (
      !hasPermissionData || !permissionCandidates.length || hasPermissionAccess
    );
  }

  if (permissionCandidates.length) {
    return hasPermissionAccess;
  }

  return !menuPaths.length;
};
