import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Card from "@/components/ui/Card";
import Loading from "@/components/Loading";
import {
  addRoleMenuByRoleId, deleteRoleMenuByRoleId, getAccessRoles, getMenuCatalog,
  getRoleMenusByRoleId, loadCatalog, reorderRoleMenusByRoleId, updateRoleMenuByRoleId,
} from "@/axios/userManagement/access";
import Catalog from "./Catalog";
import { menuRouteChecker } from "@/layout/routes/managementRegistry";

function flatten(tree, depth = 0) {
  return tree.flatMap((node, index) => [
    { ...node, depth, index, siblings: tree.length },
    ...flatten(node.children, depth + 1),
  ]);
}

export function reorderItems(rows, node, direction) {
  const next = node.index + direction;
  return rows.map(({ id, parent_id, index }) => {
    let position = index;
    if (parent_id === node.parent_id) {
      if (index === next) position = node.index;
      if (id === node.id) position = next;
    }
    return { id, parent_id, sort_order: position + 1 };
  });
}

const roleKey = (id) => ["access", "role-menus", id];

async function loadTree(id) {
  const response = await getRoleMenusByRoleId(id, { include_hidden: true });
  if (!Array.isArray(response.data?.data)) throw new Error("Struktur menu tidak valid.");
  return response.data.data;
}

function RoleTree({ role, catalog, mutation }) {
  const [search, setSearch] = useState("");
  const [parent, setParent] = useState("");
  const query = useQuery({
    queryKey: roleKey(role.id), queryFn: () => loadTree(role.id), staleTime: 0, retry: false,
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <button onClick={() => query.refetch()}>Gagal memuat menu. Coba lagi</button>;
  const rows = flatten(query.data);
  const supported = menuRouteChecker(role.name);
  const catalogById = new Map(catalog.map((menu) => [menu.menu_id, menu]));
  const assigned = new Set(rows.map((row) => row.menu_id));
  const choices = catalog.filter((menu) => menu.is_active && !assigned.has(menu.menu_id)
    && [menu.name, menu.code, menu.route].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const parents = rows.filter((row) => row.depth < 2 && catalogById.get(row.menu_id)?.menu_type === "GROUP");
  const busy = mutation.isPending || query.isFetching;
  const save = (request) => mutation.mutate({ request, roleId: role.id });
  function parentPicker(value, onChange, label, options) {
    return (
      <select className="form-control max-w-xs" aria-label={label} value={value ?? ""}
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Tingkat utama</option>
        {options.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    );
  }
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-6 lg:grid-cols-[minmax(240px,1fr)_2fr]">
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Tambahkan dari katalog</h2>
        <input type="search" className="form-control" placeholder="Cari nama, kode, atau rute"
          aria-label="Cari menu" value={search} onChange={(event) => setSearch(event.target.value)} />
        {parentPicker(parent, setParent, "Induk menu baru", parents)}
        <ul className="max-h-[480px] overflow-auto divide-y dark:divide-slate-700">
          {choices.map((menu) => (
            <li key={menu.menu_id} className="flex items-center justify-between gap-3 py-3">
              <div>{menu.name}<small className="block text-slate-500">{menu.route || menu.menu_type}</small>
                {!supported(menu) && <small className="block text-warning-700">Rute tidak tersedia untuk role ini</small>}</div>
              <button className="text-primary-600" aria-label={`Tambahkan ${menu.name}`}
                onClick={() => save(() => addRoleMenuByRoleId(role.id, {
                  menu_id: menu.menu_id, parent_id: parent || null,
                }))}>Tambah</button>
            </li>
          ))}
        </ul>
        {!choices.length && <p>Tidak ada menu lain yang sesuai.</p>}
      </div>
      <div className="min-w-0 space-y-3">
        <h2 className="text-lg font-semibold">Susunan menu · {role.name} ({rows.length})</h2>
        <p className="text-sm">Perubahan langsung disimpan untuk role ini. Menyembunyikan grup juga menyembunyikan anaknya.</p>
        {!rows.length && <p className="rounded border border-dashed p-5">Belum ada menu. Pilih menu dari katalog.</p>}
        {rows.map((node) => {
          const update = (payload) => save(() => updateRoleMenuByRoleId(role.id, node.id, payload));
          const entry = catalogById.get(node.menu_id);
          const active = entry?.is_active;
          const descendants = flatten(node.children, 1);
          const height = Math.max(0, ...descendants.map((item) => item.depth));
          const options = parents.filter((item) => item.id !== node.id && item.depth + height < 2
            && !descendants.some((child) => child.id === item.id));
          return (
            <div key={node.id} style={{ marginLeft: Math.min(node.depth, 3) * 16 }}
              className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <strong>{node.name} {!active && "(katalog nonaktif)"}</strong>
                <div className="flex items-center gap-3">
                  {[-1, 1].map((step) => (
                    <button key={step} className="px-2 text-lg disabled:opacity-30"
                      disabled={node.index + step < 0 || node.index + step >= node.siblings}
                      aria-label={`${step < 0 ? "Naikkan" : "Turunkan"} ${node.name}`}
                      onClick={() => save(() => reorderRoleMenusByRoleId(role.id, reorderItems(rows, node, step)))}>
                      {step < 0 ? "↑" : "↓"}
                    </button>
                  ))}
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={node.is_visible} aria-label={`Tampilkan ${node.name}`}
                      onChange={() => update({ is_visible: !node.is_visible })} /> Tampil
                  </label>
                  <button className="text-danger-600" onClick={() => {
                    if (window.confirm(`Lepas ${node.name} dari ${role.name}? Submenu akan naik satu tingkat. Katalog tidak dihapus.`)) {
                      if (parent === node.id) setParent("");
                      save(() => deleteRoleMenuByRoleId(role.id, node.id));
                    }
                  }}>Lepas</button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                {parentPicker(node.parent_id, (parent_id) => update({ parent_id }), `Induk ${node.name}`, options)}
                <span className="break-all text-slate-500">{node.route || node.code}</span>
                {active && !supported(entry) && <span className="text-warning-700">Rute tidak tersedia untuk role ini</span>}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function Menus() {
  const [params, setParams] = useSearchParams();
  const [global, setGlobal] = useState(false);
  const client = useQueryClient();
  const roles = useQuery({ queryKey: ["access", "role-options"], queryFn: () => loadCatalog(getAccessRoles), staleTime: 0 });
  const catalog = useQuery({ queryKey: ["access", "menu-catalog"], queryFn: () => loadCatalog(getMenuCatalog), staleTime: 0 });
  const mutation = useMutation({
    mutationFn: ({ request }) => request(),
    onSuccess: async (_, { roleId }) => {
      await client.invalidateQueries({ queryKey: roleId ? roleKey(roleId) : ["access"] });
      window.dispatchEvent(new Event("maestro:access-changed"));
    },
  });
  if (roles.isError || catalog.isError) return (
    <button className="btn btn-outline-dark" onClick={() => { roles.refetch(); catalog.refetch(); }}>
      Gagal memuat pengaturan. Coba lagi
    </button>
  );
  if (roles.isPending || catalog.isPending) return <Loading />;
  const selected = params.get("role");
  const role = roles.data.find((item) => String(item.id) === selected);
  const error = mutation.error?.response?.data;
  return (
    <Card title={global ? "Katalog menu global" : "Menu per role"} headerslot={
      <button className="btn btn-outline-dark" disabled={mutation.isPending}
        onClick={() => { mutation.reset(); setGlobal(!global); }}>
        {global ? "Kembali ke menu per role" : "Kelola katalog global"}
      </button>
    }>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <Link to="/role-user" className="text-primary-600">Semua role</Link>
        {!global && <>
          <select aria-label="Pilih role" className="form-control max-w-xs" value={role?.id ?? ""}
            disabled={mutation.isPending} onChange={(event) => {
              mutation.reset();
              setParams({ role: event.target.value });
            }}>
            <option value="" disabled>Pilih role</option>
            {roles.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {role && <Link className="text-primary-600" to={`/permissions?role=${role.id}`}>Atur hak akses</Link>}
        </>}
      </div>
      {mutation.isError && <p role="alert" className="mb-4 text-danger-600">
        {error?.message || error?.detail || error?.code?.[0] || "Perubahan gagal disimpan. Coba lagi."}
      </p>}
      <p role="status" className="mb-3 text-sm text-primary-600">
        {mutation.isPending ? "Menyimpan…" : mutation.isSuccess ? "Perubahan tersimpan." : ""}
      </p>
      {global ? <Catalog catalog={catalog.data} mutation={mutation} /> : role ?
        <RoleTree key={role.id} role={role} catalog={catalog.data} mutation={mutation} /> :
        <p>Pilih role untuk mengatur menu. Hak akses tindakan diatur terpisah.</p>}
    </Card>
  );
}
