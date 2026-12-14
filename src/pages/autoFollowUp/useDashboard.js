import { useEffect, useState } from "react";
import { getAutoFollowUpDashboard } from "@/axios/autoFollowUp";
import { useAuthStore } from "@/redux/slicers/authSlice";
import { buildWsUrl } from "@/utils/wsUrl";

const todayWib = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(new Date());
const daysBefore = (day, count) => {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
};

export const usePeriod = (period) => {
  const [today, setToday] = useState(todayWib);
  const [customStart, setStart] = useState(today);
  const [customEnd, setEnd] = useState(today);

  useEffect(() => {
    const update = () => setToday(todayWib());
    const midnight = Date.parse(today + "T00:00:00+07:00") + 86400000;
    const timer = setTimeout(update, midnight - Date.now() + 100);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [today]);

  if (period === "custom") return { start: customStart, end: customEnd, setStart, setEnd };
  if (period === "today") return { start: today, end: today, live: true };
  if (period === "month") return { start: today.slice(0, 8) + "01", end: today, live: true };
  return { start: daysBefore(today, Number(period)), end: daysBefore(today, 1) };
};

export const useDashboard = (period, { start, end, live }) => {
  const token = useAuthStore((state) => state.access);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [revision, setRevision] = useState(0);
  const valid = Boolean(start && end && start <= end);

  useEffect(() => {
    if (!valid) return;
    setStatus("loading");
    const controller = new AbortController();
    const fail = () => {
      if (!controller.signal.aborted) setStatus("error");
    };
    const receive = (data) => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(data)) return fail();
      setRows(data);
      setStatus("ready");
    };

    if (!live) {
      getAutoFollowUpDashboard({ start_date: start, end_date: end }, controller.signal)
        .then(({ data }) => receive(data)).catch(fail);
      return () => controller.abort();
    }

    let socket;
    let retry;
    let timeout;
    const connect = () => {
      try {
        const url = buildWsUrl(`/ws/auto-followup/v2/?${new URLSearchParams({ token })}`);
        if (!token || !url) return fail();
        socket = new WebSocket(url);
        timeout = setTimeout(() => socket.close(), 15000);
        socket.onopen = () => socket.send(JSON.stringify({ action: "dashboard", params: { period } }));
        socket.onmessage = ({ data }) => {
          if (controller.signal.aborted) return;
          try {
            const message = JSON.parse(data);
            if (message.topic === "auto_followup_v2.dashboard") {
              clearTimeout(timeout);
              receive(message.payload);
            } else if (message.topic === "auto_followup_v2.error") {
              socket.close(1000);
              fail();
            }
          } catch {
            fail();
          }
        };
        socket.onclose = ({ code }) => {
          clearTimeout(timeout);
          if (controller.signal.aborted) return;
          if ([4401, 4403, 1000].includes(code)) return fail();
          setStatus("reconnecting");
          retry = setTimeout(connect, 3000);
        };
      } catch {
        fail();
      }
    };
    connect();
    return () => {
      controller.abort();
      clearTimeout(retry);
      clearTimeout(timeout);
      if (socket) {
        socket.onopen = null;
        socket.close(1000);
      }
    };
  }, [valid, start, end, live, period, revision, token]);

  return { rows, status, valid, reload: () => setRevision((n) => n + 1) };
};
