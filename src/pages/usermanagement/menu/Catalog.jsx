import React, { useState } from "react";
import { createMenuCatalog, deleteMenuCatalog, updateMenuCatalog } from "@/axios/userManagement/access";

const empty = { name: "", code: "", route: "", icon: "", menu_type: "LINK", is_active: true };

export default function Catalog({ catalog, mutation }) {
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState("");
  const set = (key, value) => setForm((data) => ({ ...data, [key]: value }));
  const save = (request) => mutation.mutate({ request }, { onSuccess: () => setForm(empty) });

  function submit(event) {
    event.preventDefault();
    const payload = {
      name: form.name.trim(), code: form.code.trim(), menu_type: form.menu_type,
      route: form.menu_type === "LINK" ? form.route.trim() : null,
      icon: form.icon.trim() || null, is_active: form.is_active,
    };
    save(() => form.menu_id ? updateMenuCatalog(form.menu_id, payload) : createMenuCatalog(payload));
  }

  return (
    <fieldset disabled={mutation.isPending} className="grid min-w-0 gap-6 lg:grid-cols-[320px_1fr]">
      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-semibold">{form.menu_id ? "Ubah menu" : "Menu baru"}</h2>
        <p className="text-sm">Perubahan katalog berlaku untuk semua role. Urutan dan induk diatur per role.</p>
        <label className="block">Tipe
          <select className="form-control" value={form.menu_type} onChange={(e) => set("menu_type", e.target.value)}>
            <option value="LINK">Halaman</option><option value="GROUP">Grup</option><option value="DIVIDER">Pemisah</option>
          </select>
        </label>
        {Object.entries({ name: "Nama", code: "Kode", route: "Rute halaman", icon: "Ikon" }).map(([key, label]) =>
          key === "route" && form.menu_type !== "LINK" ? null : (
            <label key={key} className="block">{label}
              <input className="form-control" value={form[key] || ""} required={key !== "icon"}
                maxLength={key === "route" ? 255 : 100} pattern={key === "code" ? "[a-zA-Z0-9_\\-]+" : undefined}
                onChange={(e) => set(key, e.target.value)} />
            </label>
          ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} /> Aktif
        </label>
        <button type="submit" className="btn btn-primary">Simpan menu</button>
        {form.menu_id && <button type="button" className="btn" onClick={() => setForm(empty)}>Batal</button>}
      </form>
      <div>
        <input type="search" aria-label="Cari katalog" placeholder="Cari katalog" value={search}
          className="form-control mb-3" onChange={(e) => setSearch(e.target.value)} />
        <ul className="divide-y dark:divide-slate-700">
          {catalog.filter((menu) => [menu.name, menu.code, menu.route].join(" ").toLowerCase().includes(search.toLowerCase()))
            .map((menu) => (
              <li key={menu.menu_id} className="flex flex-wrap items-center gap-4 py-3">
                <div className="mr-auto">{menu.name} {!menu.is_active && "(nonaktif)"}
                  <small className="block break-all text-slate-500">{menu.code} · {menu.route || menu.menu_type}</small>
                </div>
                <button className="text-primary-600" onClick={() => setForm({ ...menu, route: menu.route || "", icon: menu.icon || "" })}>Ubah</button>
                <button className="text-danger-600" onClick={() => {
                  if (window.confirm(`Hapus ${menu.name} dari katalog global?`)) save(() => deleteMenuCatalog(menu.menu_id));
                }}>Hapus</button>
              </li>
            ))}
        </ul>
      </div>
    </fieldset>
  );
}
