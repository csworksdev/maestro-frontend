import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/redux/slicers/authSlice";
import { buildWsUrl } from "@/utils/wsUrl";

const NORMAL_CLOSE_CODE = 1000;
const RECONNECT_DELAY = 3000;
const LIST_REQUESTS = [
  { key: "pending", status: "pending", requestId: "tab-pending" },
  { key: "followup-1", status: "in_progress", followupStage: 1, requestId: "tab-followup-1" },
  { key: "followup-2", status: "in_progress", followupStage: 2, requestId: "tab-followup-2" },
  { key: "followup-3", status: "in_progress", followupStage: 3, requestId: "tab-followup-3" },
  { key: "hold", status: "hold", requestId: "tab-hold" },
  { key: "completed_renewed", status: "completed_renewed", requestId: "tab-completed-renewed" },
  { key: "completed_not_renewed", status: "completed_not_renewed", requestId: "tab-completed-not-renewed" },
];
const REQUEST_CONFIG = Object.fromEntries(LIST_REQUESTS.map((request) => [request.requestId, request]));
const createLoadingState = (value) => Object.fromEntries(LIST_REQUESTS.map(({ key }) => [key, value]));
const stopAllLoading = (current) => LIST_REQUESTS.every(({ key }) => current[key] === false)
  ? current
  : createLoadingState(false);
const firstValue = (...values) => values.find((value) => value !== undefined && value !== null && value !== "");
const resolveFollowupStage = (row) => {
  const explicitStage = Number(firstValue(row?.followup_stage, row?.follow_up_stage, row?.stage));
  if ([1, 2, 3].includes(explicitStage)) return explicitStage;

  const attemptCount = Number(firstValue(
    row?.followup_number,
    row?.follow_up_number,
    row?.followup_count,
    row?.follow_up_count,
    row?.attempt_count,
    row?.attempts_count,
    Array.isArray(row?.attempts) ? row.attempts.length : null,
    0,
  ));
  return Math.min(3, Math.max(1, (Number.isFinite(attemptCount) ? attemptCount : 0) + 1));
};

const sendAllLists = (socket, page, pageSize) => LIST_REQUESTS.forEach(({ status, followupStage, requestId }) => {
  socket.send(JSON.stringify({
    action: "list",
    request_id: requestId,
    params: {
      status_followup: status,
      ...(followupStage ? { followup_stage: followupStage } : {}),
      page,
      page_size: pageSize,
    },
  }));
});

const unwrapPayload = (message) => {
  let value = message;
  for (let index = 0; index < 4; index += 1) {
    if (!value || typeof value !== "object" || Array.isArray(value)) break;
    if (value.payload !== undefined) value = value.payload;
    else if (value.data !== undefined) value = value.data;
    else break;
  }
  return value;
};

const findRequestId = (message, payload) =>
  message?.request_id ?? message?.payload?.request_id ?? message?.data?.request_id ?? payload?.request_id;

export const useAutoFollowUpSocket = ({ page = 1, pageSize = 10 } = {}) => {
  const token = useAuthStore((state) => state.access);
  const [dataByStatus, setDataByStatus] = useState({});
  const [countsByStatus, setCountsByStatus] = useState({});
  const [loadingByStatus, setLoadingByStatus] = useState(() => createLoadingState(true));
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState("");
  const socketRef = useRef(null);
  const reconnectRef = useRef(null);
  const shouldReconnectRef = useRef(true);
  const paginationRef = useRef({ page, pageSize });
  const previousPaginationRef = useRef({ page, pageSize });
  const dataFingerprintRef = useRef({});

  const closeSocket = useCallback(() => {
    const socket = socketRef.current;
    socketRef.current = null;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      socket.close(NORMAL_CLOSE_CODE);
    }
  }, []);

  const connect = useCallback(() => {
    if (!token) {
      setLoadingByStatus(stopAllLoading);
      setError("Token autentikasi tidak tersedia.");
      return;
    }
    if (reconnectRef.current) clearTimeout(reconnectRef.current);
    closeSocket();
    setError("");

    const url = buildWsUrl(`/ws/auto-followup/v2/?${new URLSearchParams({ token })}`);
    if (!url) {
      setLoadingByStatus(stopAllLoading);
      setError("URL WebSocket Auto Follow Up tidak valid.");
      return;
    }

    let socket;
    try {
      socket = new WebSocket(url);
    } catch (connectionError) {
      console.error("Unable to open Auto Follow Up WebSocket:", connectionError);
      setLoadingByStatus(stopAllLoading);
      setError("Gagal membuka koneksi realtime Auto Follow Up.");
      return;
    }
    socketRef.current = socket;

    socket.onopen = () => {
      setIsConnected(true);
      setError("");
      sendAllLists(socket, paginationRef.current.page, paginationRef.current.pageSize);
    };
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        const payload = unwrapPayload(message);
        const requestConfig = REQUEST_CONFIG[findRequestId(message, payload)];
        const status = requestConfig?.status;
        const dataKey = requestConfig?.key;
        const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.results) ? payload.results : null;

        if (dataKey && rows) {
          const stageRows = requestConfig.followupStage
            ? rows.filter((row) => resolveFollowupStage(row) === requestConfig.followupStage)
            : rows;
          const normalizedRows = stageRows.map((row) => ({
            ...row,
            status_followup: row?.status_followup ?? row?.status ?? status,
            ...(requestConfig.followupStage
              ? { followup_stage: resolveFollowupStage(row) }
              : {}),
          }));
          const responseCount = Number(payload?.count ?? payload?.meta?.count ?? payload?.pagination?.count ?? normalizedRows.length);
          const count = stageRows.length === rows.length ? responseCount : normalizedRows.length;
          const fingerprint = JSON.stringify(normalizedRows);
          if (dataFingerprintRef.current[dataKey] !== fingerprint) {
            dataFingerprintRef.current[dataKey] = fingerprint;
            setDataByStatus((current) => ({ ...current, [dataKey]: normalizedRows }));
          }
          setCountsByStatus((current) => current[dataKey] === count
            ? current
            : { ...current, [dataKey]: count });
          setLoadingByStatus((current) => current[dataKey] === false
            ? current
            : { ...current, [dataKey]: false });
        } else if (dataKey) {
          setLoadingByStatus((current) => current[dataKey] === false
            ? current
            : { ...current, [dataKey]: false });
          setError(firstValue(message?.detail, message?.error, payload?.detail, payload?.error, "Data Auto Follow Up tidak dapat dimuat."));
        }
        if (dataKey && rows) setError("");
      } catch (parseError) {
        console.error("Failed to parse Auto Follow Up payload:", parseError);
        setLoadingByStatus(stopAllLoading);
        setError("Data realtime Auto Follow Up tidak dapat dibaca.");
      }
    };
    socket.onerror = () => {
      setLoadingByStatus(stopAllLoading);
      setError("Koneksi realtime Auto Follow Up bermasalah.");
    };
    socket.onclose = (event) => {
      if (socketRef.current === socket) socketRef.current = null;
      setIsConnected(false);
      if (shouldReconnectRef.current && event.code !== NORMAL_CLOSE_CODE) {
        reconnectRef.current = setTimeout(connect, RECONNECT_DELAY);
      }
    };
  }, [closeSocket, token]);

  useEffect(() => {
    shouldReconnectRef.current = true;
    connect();
    return () => {
      shouldReconnectRef.current = false;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      closeSocket();
    };
  }, [closeSocket, connect]);

  useEffect(() => {
    paginationRef.current = { page, pageSize };
    const previous = previousPaginationRef.current;
    previousPaginationRef.current = { page, pageSize };
    if (previous.page === page && previous.pageSize === pageSize) return;

    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return;
    setLoadingByStatus(createLoadingState(true));
    setError("");
    sendAllLists(socket, page, pageSize);
  }, [page, pageSize]);

  const refresh = useCallback(() => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      setError("");
      sendAllLists(socket, paginationRef.current.page, paginationRef.current.pageSize);
    } else {
      connect();
    }
  }, [connect]);

  return { dataByStatus, countsByStatus, loadingByStatus, isConnected, error, refresh };
};
