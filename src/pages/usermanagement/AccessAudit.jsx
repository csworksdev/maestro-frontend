import React, { useEffect, useRef, useState } from "react";
import { axiosConfig } from "@/axios/config";

export default function AccessAudit() {
  const snapshot = useRef(null);
  const [method, setMethod] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    axiosConfig.get("/auth/audit-logs/", {
      signal: controller.signal,
      params: { page, method: method || undefined, ...(snapshot.current && { snapshot: snapshot.current }) },
    }).then(({ data }) => {
      if (!Array.isArray(data?.results)) throw new Error("Invalid audit response");
      if (!controller.signal.aborted) {
        snapshot.current = data.snapshot;
        setResult(data);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ error: true });
    });
    return () => controller.abort();
  }, [page, method, attempt]);

  return (
    <section className="card p-6 space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <h1 className="text-xl font-semibold">Log Akses</h1>
        <button className="btn btn-outline-primary" onClick={() => {
          snapshot.current = null;
          setPage(1);
          setAttempt((n) => n + 1);
        }}>Muat ulang</button>
        <label>Metode HTTP
          <select className="form-control" value={method} onChange={(event) => {
            snapshot.current = null;
            setPage(1);
            setMethod(event.target.value);
          }}>
            <option value="">Semua metode</option>
            {["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].map((key) =>
              <option key={key}>{key}</option>)}
          </select>
        </label>
      </div>
      {!result ? <p role="status">Memuat log…</p> : result.error ? (
        <div role="alert">Log tidak dapat dimuat.{" "}
          <button className="underline" onClick={() => setAttempt((n) => n + 1)}>Coba lagi</button>
        </div>
      ) : !result.results.length ? <p>Belum ada aktivitas.</p> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left whitespace-nowrap">
              <thead><tr>{["Waktu lokal", "ID pengguna", "ID role diminta", "Metode", "Fitur", "Aksi", "ID objek", "Status HTTP"].map((label) =>
                <th scope="col" className="p-3" key={label}>{label}</th>)}</tr></thead>
              <tbody>{result.results.map((event) => (
                <tr className="border-t" key={event.audit_log_id}>
                  {[new Date(event.created_at).toLocaleString("id-ID"), event.user_id,
                    event.requested_role, event.method, event.model, event.action,
                    event.object_id, event.status].map((value, index) =>
                    <td key={index} className="p-3">{value ?? "—"}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="flex flex-wrap justify-between items-center gap-3">
            <button className="btn btn-outline-primary" disabled={!result.previous}
              onClick={() => setPage(page - 1)}>Sebelumnya</button>
            <span>Halaman {page} · {result.count} aktivitas</span>
            <button className="btn btn-outline-primary" disabled={!result.next}
              onClick={() => setPage(page + 1)}>Berikutnya</button>
          </div>
        </>
      )}
    </section>
  );
}
