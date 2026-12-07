import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/redux/slicers/authSlice";
import { buildWsUrl } from "@/utils/wsUrl";

const NORMAL_CLOSE_CODE = 1000;
const RECONNECT_DELAY = 3000;
const LIST_REQUESTS = [
  { status: "pending", requestId: "tab-pending" },
  { status: "in_progress", requestId: "tab-in-progress" },
  { status: "hold", requestId: "tab-hold" },
  { status: "completed_renewed", requestId: "tab-completed-renewed" },
  { status: "completed_not_renewed", requestId: "tab-completed-not-renewed" },
];
const REQUEST_STATUS = Object.fromEntries(LIST_REQUESTS.map(({ requestId, status }) => [requestId, status]));
const createLoadingState = (value) => Object.fromEntries(LIST_REQUESTS.map(({ status }) => [status, value]));
const firstValue = (...values) => values.find((value) => value !== undefined && value !== null && value !== "");

const sendAllLists = (socket, page, pageSize) => LIST_REQUESTS.forEach(({ status, requestId }) => {
  socket.send(JSON.stringify({
    action: "list",
    request_id: requestId,
    params: { status_followup: status, page, page_size: pageSize },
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
      setLoadingByStatus(createLoadingState(false));
      setError("Token autentikasi tidak tersedia.");
      return;
    }
    if (reconnectRef.current) clearTimeout(reconnectRef.current);
    closeSocket();
    setLoadingByStatus(createLoadingState(true));
    setError("");

    const url = buildWsUrl(`/ws/auto-followup/v2/?${new URLSearchParams({ token })}`);
    if (!url) {
      setLoadingByStatus(createLoadingState(false));
      setError("URL WebSocket Auto Follow Up tidak valid.");
      return;
    }

    let socket;
    try {
      socket = new WebSocket(url);
    } catch (connectionError) {
      console.error("Unable to open Auto Follow Up WebSocket:", connectionError);
      setLoadingByStatus(createLoadingState(false));
      setError("Gagal membuka koneksi realtime Auto Follow Up.");
      return;
    }
    socketRef.current = socket;

    socket.onopen = () => {
      setIsConnected(true);
      setLoadingByStatus(createLoadingState(true));
      setError("");
      sendAllLists(socket, paginationRef.current.page, paginationRef.current.pageSize);
    };
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        const payload = unwrapPayload(message);
        const status = REQUEST_STATUS[findRequestId(message, payload)];
        const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.results) ? payload.results : null;

        if (status && rows) {
          const normalizedRows = rows.map((row) => ({
            ...row,
            status_followup: row?.status_followup ?? row?.status ?? status,
          }));
          const count = Number(payload?.count ?? payload?.meta?.count ?? payload?.pagination?.count ?? normalizedRows.length);
          setDataByStatus((current) => ({ ...current, [status]: normalizedRows }));
          setCountsByStatus((current) => ({ ...current, [status]: count }));
          setLoadingByStatus((current) => ({ ...current, [status]: false }));
        } else if (status) {
          setLoadingByStatus((current) => ({ ...current, [status]: false }));
          setError(firstValue(message?.detail, message?.error, payload?.detail, payload?.error, "Data Auto Follow Up tidak dapat dimuat."));
        }
        if (status && rows) setError("");
      } catch (parseError) {
        console.error("Failed to parse Auto Follow Up payload:", parseError);
        setLoadingByStatus(createLoadingState(false));
        setError("Data realtime Auto Follow Up tidak dapat dibaca.");
      }
    };
    socket.onerror = () => {
      setLoadingByStatus(createLoadingState(false));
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
      setLoadingByStatus(createLoadingState(true));
      setError("");
      sendAllLists(socket, paginationRef.current.page, paginationRef.current.pageSize);
    } else {
      connect();
    }
  }, [connect]);

  return { dataByStatus, countsByStatus, loadingByStatus, isConnected, error, refresh };
};
