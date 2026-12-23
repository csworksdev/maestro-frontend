import React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const dayMs = 86400000;
const shortDate = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", day: "numeric", month: "short",
});
const fullDate = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", dateStyle: "long",
});

export const activitySeries = (rows, start, end) => {
  const hourly = start === end;
  const first = Date.parse(start);
  const count = hourly ? 24 : 1 + (Date.parse(end) - first) / dayMs;
  const points = Array.from({ length: count }, (_, index) => {
    const time = hourly
      ? String(index).padStart(2, "0") + ":00"
      : new Date(first + index * dayMs).toISOString().slice(0, 10);
    return { time, followups: 0, renewed: 0, rejected: 0 };
  });
  const byTime = new Map(points.map((point) => [point.time, point]));
  for (const row of rows) {
    for (const [time, values] of Object.entries(row.timeline ?? {})) {
      const point = byTime.get(time);
      if (!point) continue;
      point.followups += values.followups;
      point.renewed += values.renewed;
      point.rejected += values.rejected;
    }
  }
  return points;
};

const ActivityChart = ({ rows, start, end, metrics }) => {
  const hourly = start === end;
  const title = hourly ? "Aktivitas per jam (WIB)" : "Aktivitas per tanggal (WIB)";
  const available = rows.every((row) => row.timeline);
  const active = rows.some((row) => row.followups || row.renewed || row.rejected);
  const data = available && active ? activitySeries(rows, start, end) : [];
  return <figure aria-label={title} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
    <figcaption className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <span className="font-semibold">{title}</span>
      <span className="flex flex-wrap gap-3 text-xs">
        {metrics.map(({ key, label, fill }) => <span key={key} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: fill }} />{label}
        </span>)}
      </span>
    </figcaption>
    {!data.length ? <p className="py-6 text-center">
      {available ? "Belum ada aktivitas pada periode ini." : "Rincian waktu belum tersedia."}
    </p> : <div className="overflow-x-auto">
      <div style={{ minWidth: Math.min(3600, data.length * 38) }}>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart key={start + end} data={data} margin={{ top: 12, right: 8, left: 0, bottom: 6 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.12} strokeDasharray="4 4" />
            <XAxis dataKey="time" tickFormatter={(t) => hourly ? t : shortDate.format(new Date(t))}
              tickLine={false} axisLine={false} minTickGap={12} tickMargin={10} fontSize={11} stroke="currentColor" />
            <YAxis allowDecimals={false} tickFormatter={value => value.toLocaleString("id-ID")}
              tickLine={false} axisLine={false} width={40} fontSize={11} stroke="currentColor" />
            <Tooltip cursor={{ fill: "#94a3b8", fillOpacity: 0.12 }} contentStyle={{ borderRadius: 10 }}
              labelStyle={{ color: "#334155", fontWeight: 600 }}
              labelFormatter={(_, payload) => {
                const t = payload[0]?.payload.time;
                if (!t) return "";
                return hourly ? t + " WIB" : fullDate.format(new Date(t));
              }} />
            {metrics.map(({ key, label, fill }) => <Bar key={key} dataKey={key} name={label} fill={fill}
              radius={[3, 3, 0, 0]} maxBarSize={32} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>}
  </figure>;
};

export default ActivityChart;
