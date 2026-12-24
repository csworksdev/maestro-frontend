import React, { useEffect, useLayoutEffect, useState } from "react";
import { Link, Navigate, useLocation, useRoutes } from "react-router-dom";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { getAuthenticatedMenus, getAuthenticatedPermissions } from "@/axios/userManagement/access";
import { performLogout, useAuthStore } from "@/redux/slicers/authSlice";
import { extractList } from "@/utils/accessControl";
import Loading from "@/components/Loading";
import Layout from "../Layout";
import AuthenticatedRoute from "../AuthenticatedRoute";
import { buildWorkspace } from "./managementRegistry";

const OpxLeave = React.lazy(() => import("@/pages/izin/opx/leave"));

async function loadWorkspaces() {
  const [menus, permissions] = await Promise.all([
    getAuthenticatedMenus(), getAuthenticatedPermissions(),
  ]);
  const grants = extractList(permissions);
  return extractList(menus).flatMap((group) => {
    if (["Coach", "Trainer", "Student"].includes(group?.role_name)) return [];
    if (!group?.role_id || !group.role_name || !Array.isArray(group.menus)) return [];
    const grant = grants.find((item) =>
      item.role_id === group.role_id && item.role_name === group.role_name
    );
    if (!Array.isArray(grant?.permissions)) return [];
    const workspace = buildWorkspace(group, grant.permissions, grant.branch_scope_version);
    return workspace ? [workspace] : [];
  });
}

function Status({ title, children }) {
  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <section className="bg-white rounded-xl shadow-sm p-8 w-full max-w-md space-y-5">
        <p className="text-sm text-primary-600">Maestro · Management</p>
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
        <button className="text-sm underline" onClick={performLogout}>Keluar</button>
      </section>
    </main>
  );
}

function CheckedForm({ path, children }) {
  const { state } = useLocation();
  const editing = path.toLowerCase().endsWith("/edit");
  if (editing !== (state?.isupdate === "true") || (editing && !state?.data)) {
    return <div role="alert">Aksi tidak tersedia. Buka kembali dari daftar.</div>;
  }
  return children;
}

function Workspace({ workspace, multiple }) {
  const [ready, setReady] = useState(false);
  const appClient = useQueryClient();
  const [client] = useState(() => new QueryClient({ defaultOptions: appClient.getDefaultOptions() }));
  useEffect(() => () => client.clear(), [client]);
  useLayoutEffect(() => {
    // Legacy pages read a single role; do not mix grants from different groups.
    const { role, id, menus, permissions, codes } = workspace;
    useAuthStore.setState((state) => ({
      data: { ...state.data, roles: role, raw_roles: role, role_id: id, role_ids: [id], branchScoped: Boolean(workspace.scopeVersion) },
      roleIds: [id], menus, permissions, permissionCodes: codes,
      accessLoaded: true, accessLoading: false, accessError: null,
    }));
    setReady(true);
  }, [workspace]);

  const content = useRoutes([{
    path: "/",
    element: <Layout management />,
    children: [
      { index: true, element: <Navigate replace to={`/${workspace.home}`} /> },
      ...workspace.routes.map((page) => {
        if (page.path === "list-izin" && workspace.role === "Opx") {
          return { ...page, element: <OpxLeave /> };
        }
        return /^(siswa|trainer|produk|promo|paket|periodisasi|spesialisasi|departments|loker)\/(add|edit)$/i.test(page.path)
          ? { ...page, element: <CheckedForm path={page.path}>{page.element}</CheckedForm> }
          : page;
      }),
      { path: "*", element: (
        <div role="alert" className="bg-white p-6 rounded-lg">
          Halaman tidak tersedia untuk role ini. <Link className="underline" to="/">Kembali ke beranda</Link>
        </div>
      ) },
    ],
  }]);
  if (!ready) return <Loading />;
  return (
    <QueryClientProvider client={client}>
      {multiple && (
        <Link className="fixed bottom-20 right-4 z-[10000] rounded-full bg-slate-900 text-white px-4 py-2 shadow" to="/pilih-role">
          {workspace.role} · Ganti role
        </Link>
      )}
      {content}
    </QueryClientProvider>
  );
}

function ManagementSession({ userId }) {
  const { pathname } = useLocation();
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState(null);
  const key = `management-role:${userId}`;
  const [selected, select] = useState(() => sessionStorage.getItem(key));

  useEffect(() => {
    let current = true;
    let latest = 0;
    const refresh = () => {
      const request = ++latest;
      return loadWorkspaces().then(
        (items) => { if (current && request === latest) setResult({ items }); },
        () => { if (current && request === latest) setResult({ error: true }); },
      );
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("maestro:access-changed", refresh);
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("maestro:access-changed", refresh);
    };
  }, [attempt]);

  if (!result) return <Loading />;
  if (result.error || !result.items.length) {
    return (
      <Status title={result.error ? "Akses gagal dimuat" : "Belum ada menu yang tersedia"}>
        <button className="btn btn-primary block" onClick={() => {
          setResult(null);
          retry((value) => value + 1);
        }}>Coba lagi</button>
      </Status>
    );
  }
  const multiple = result.items.length > 1;
  const active = multiple ? result.items.find((item) => item.id === selected) : result.items[0];
  if (!active || pathname === "/pilih-role") {
    return (
      <Status title="Pilih role untuk bekerja">
        <div className="grid gap-3">
          {result.items.map(({ id, role }) => (
            <Link key={id} to="/" className="btn btn-primary" onClick={() => {
              sessionStorage.setItem(key, id);
              select(id);
            }}>{role}</Link>
          ))}
        </div>
      </Status>
    );
  }
  return <Workspace key={JSON.stringify([active.id, active.role, active.codes, active.scopeVersion])} workspace={active} multiple={multiple} />;
}

export default function ManagementRoutes() {
  const userId = useAuthStore((state) => state.data?.user_id);
  return (
    <AuthenticatedRoute>
      {userId ? <ManagementSession key={userId} userId={userId} /> : <Status title="Sesi tidak valid" />}
    </AuthenticatedRoute>
  );
}
