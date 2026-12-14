import React, { useEffect, useState } from "react";
import Card from "@/components/ui/Card";
import { getAutoFollowUpDashboard } from "@/axios/autoFollowUp";

const metrics = [
  { key: "followups", label: "Follow Up", color: "text-primary-600 dark:text-primary-400" },
  { key: "renewed", label: "Perpanjang", color: "text-emerald-600 dark:text-emerald-400" },
  { key: "rejected", label: "Menolak", color: "text-rose-600 dark:text-rose-400" },
];

const picKey = (row) => row.pic_id ?? "unassigned";
const format = (value) => value.toLocaleString("id-ID");
const inputClass = "form-control mt-1 w-full dark:bg-slate-900 dark:text-slate-200";

const Dashboard = ({ onBack }) => {
  const [today] = useState(() => new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
  }).format(new Date()));
  const [start, setStart] = useState(today.slice(0, 8) + "01");
  const [end, setEnd] = useState(today);
  const [pic, setPic] = useState("");
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [revision, setRevision] = useState(0);
  const valid = start && end && start <= end;

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    setStatus("loading");
    getAutoFollowUpDashboard({ start_date: start, end_date: end }, controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data)) throw new Error("Invalid dashboard response");
        setRows(data);
        setPic((current) => data.some((row) => picKey(row) === current) ? current : "");
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("error");
      });
    return () => controller.abort();
  }, [start, end, valid, revision]);

  const visible = rows.filter((row) => !pic || picKey(row) === pic)
    .sort((a, b) => b.followups - a.followups || a.name.localeCompare(b.name, "id"));

  return <Card title="Dashboard Follow Up V2" headerslot={
    <button type="button" className="btn btn-sm btn-outline-primary" onClick={onBack}>
      Kembali ke daftar
    </button>
  }>
    <div className="space-y-5 text-sm text-slate-700 dark:text-slate-200">
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>Dari tanggal
          <input type="date" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>Sampai tanggal
          <input type="date" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label>PIC
          <select className={inputClass} value={pic} onChange={(e) => setPic(e.target.value)}>
            <option value="">Semua PIC</option>
            {rows.map((row) => <option key={picKey(row)} value={picKey(row)}>{row.name}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-primary" disabled={!valid || status === "loading"}
          onClick={() => setRevision((value) => value + 1)}>
          Muat ulang
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Follow Up menghitung setiap kontak yang tercatat, termasuk klaim pertama.
        Perpanjang dan Menolak dihitung per order pada tanggal keputusan. Semua tanggal mengikuti WIB.
      </p>
      {!valid ? <p role="alert">Lengkapi tanggal dan pastikan tanggal akhir tidak mendahului tanggal awal.</p>
        : status === "loading" ? <p role="status">Memuat rekap...</p>
        : status === "error" ? <p role="alert">Rekap gagal dimuat. Coba muat ulang.</p>
        : <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {metrics.map(({ key, label, color }) => (
              <div key={key} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <dt>Total {label}</dt>
                <dd className={`mt-1 text-2xl font-bold ${color}`}>
                  {format(visible.reduce((sum, row) => sum + row[key], 0))}
                </dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table aria-label="Rekap per admin" className="w-full whitespace-nowrap text-right tabular-nums">
              <thead className="bg-slate-100 dark:bg-slate-900">
                <tr>
                  <th scope="col" className="p-3 text-left">Admin (PIC)</th>
                  {metrics.map(({ key, label }) => <th scope="col" className="p-3" key={key}>{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {visible.map((row) => <tr key={picKey(row)}>
                  <th scope="row" className="p-3 text-left font-medium">{row.name}</th>
                  {metrics.map(({ key }) => <td key={key} className="p-3">{format(row[key])}</td>)}
                </tr>)}
                {!visible.length && <tr><td colSpan={4} className="p-5 text-center">Tidak ada data PIC.</td></tr>}
              </tbody>
            </table>
          </div>
        </>}
    </div>
  </Card>;
};

export default Dashboard;
