import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { DeleteRoles, getRolesAll } from "@/axios/userManagement/role";
import { loadCatalog } from "@/axios/userManagement/access";
import Card from "@/components/ui/Card";
import Loading from "@/components/Loading";
import { showToast } from "@/utils/showToast";

export default function Roles() {
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["access", "roles"],
    queryFn: () => loadCatalog(getRolesAll),
    staleTime: 0,
  });
  const roles = data.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()));

  async function remove(role) {
    const result = await Swal.fire({
      title: `Hapus role ${role.name}?`,
      text: "Semua anggota akan kehilangan akses dari role ini. Tindakan ini tidak bisa dibatalkan.",
      icon: "warning", showCancelButton: true, confirmButtonText: "Hapus role", cancelButtonText: "Batal",
    });
    if (!result.isConfirmed) return;
    setBusy(true);
    try {
      await DeleteRoles(role.id);
      await refetch();
      showToast("Berhasil", "Role dihapus.", "success");
    } catch {
      showToast("Gagal", "Role tidak dapat dihapus.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Role dan akses" headerslot={<Link className="btn btn-primary" to="/role-user/add">Tambah role</Link>}>
      <input type="search" aria-label="Cari role" placeholder="Cari role" className="form-control mb-4 max-w-md"
        value={search} onChange={(event) => setSearch(event.target.value)} />
      {isLoading ? <Loading /> : isError ? (
        <button className="btn btn-outline-dark" onClick={() => refetch()}>Gagal memuat role. Coba lagi</button>
      ) : !roles.length ? <p role="status">Role tidak ditemukan.</p> : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {roles.map((role) => (
            <li key={role.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <strong className="text-slate-900 dark:text-white">{role.name}</strong>
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <Link className="text-primary-600" to={`/role-menu?role=${role.id}`}>Atur menu</Link>
                <Link className="text-primary-600" to={`/permissions?role=${role.id}`}>Hak akses</Link>
                {role.name !== "Superuser" && <>
                  <Link to="/role-user/edit" state={{ isupdate: "true", data: role }}>Ubah nama</Link>
                  <button disabled={busy} className="text-danger-600" onClick={() => remove(role)}>Hapus</button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
