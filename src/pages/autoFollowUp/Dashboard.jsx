import React, { useState } from "react";
import ActivityChart from "./ActivityChart";
import Card from "@/components/ui/Card";
import { useDashboard, usePeriod } from "./useDashboard";

const metrics = [
  { key: "followups", fill: "#4669fa", label: "Follow Up", color: "text-primary-600 dark:text-primary-400" },
  { key: "renewed", fill: "#10b981", label: "Perpanjang", color: "text-emerald-600 dark:text-emerald-400" },
  { key: "rejected", fill: "#f43f5e", label: "Menolak", color: "text-rose-600 dark:text-rose-400" },
];

const picKey = (row) => row.pic_id ?? "unassigned";
const format = (value) => value.toLocaleString("id-ID");
const inputClass = "form-control mt-1 w-full dark:bg-slate-900 dark:text-slate-200";

const periods = [
  ["today", "Hari ini"], ["1", "Kemarin"], ["7", "7 hari lalu"],
  ["14", "14 hari lalu"], ["month", "Bulan ini"], ["custom", "Range waktu"],
];

const displayDate = (date) => new Date(date).toLocaleDateString("id-ID", {
  timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric",
});

const Dashboard = () => {
  const [period, setPeriod] = useState("today");
  const [pic, setPic] = useState("");
  const range = usePeriod(period);
  const { start, end, live, setStart, setEnd } = range;
  const { rows, status, valid, reload } = useDashboard(period, range);
  const selected = rows.some((row) => picKey(row) === pic) ? pic : "";
  const visible = rows.filter((row) => !selected || picKey(row) === selected)
    .sort((a, b) => b.followups - a.followups || a.name.localeCompare(b.name, "id"));

  return <Card title="Dashboard Follow Up V2" headerslot={
    <button type="button" className="btn btn-sm btn-outline-primary" disabled={!valid || status === "loading"}
      onClick={reload}>Muat ulang</button>
  }>
    <div className="space-y-5 text-sm text-slate-700 dark:text-slate-200">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>Periode
          <select className={inputClass} value={period} onChange={(e) => setPeriod(e.target.value)}>
            {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {period === "custom" && <>
          <label>Dari tanggal
            <input type="date" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>Sampai tanggal
            <input type="date" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </>}
        <label>PIC
          <select className={inputClass} value={selected} onChange={(e) => setPic(e.target.value)}>
            <option value="">Semua PIC</option>
            {rows.map((row) => <option key={picKey(row)} value={picKey(row)}>{row.name}</option>)}
          </select>
        </label>
        {period !== "custom" && <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:justify-end">
          {live && status === "ready" && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            ● Real-time
          </span>}
          <span>{displayDate(start)}{start !== end && ` – ${displayDate(end)}`} WIB</span>
        </div>}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Follow Up menghitung setiap kontak yang tercatat, termasuk klaim pertama.
        Perpanjang dan Menolak dihitung per order pada tanggal keputusan. Semua tanggal mengikuti WIB.
      </p>
      {!valid ? <p role="alert">Lengkapi tanggal dan pastikan tanggal akhir tidak mendahului tanggal awal.</p>
        : status === "loading" ? <p role="status">Memuat rekap...</p>
        : status === "reconnecting" ? <p role="status">Menyambungkan ulang...</p>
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
          <ActivityChart rows={visible} start={start} end={end} metrics={metrics} />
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
