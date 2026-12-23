import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reconnectSocket } from "@/utils/reconnectSocket";
import { openTicketSocket } from "@/utils/openSocket";
import { buildWsUrl } from "@/utils/wsUrl";

const WS_CLOSE_CODE_NORMAL = 1000;

export const SOCKET_READY_STATE = {
  CONNECTING: "connecting",
  OPEN: "open",
  CLOSING: "closing",
  CLOSED: "closed",
};

const mapReadyState = (readyState) => {
  switch (readyState) {
    case WebSocket.CONNECTING:
      return SOCKET_READY_STATE.CONNECTING;
    case WebSocket.OPEN:
      return SOCKET_READY_STATE.OPEN;
    case WebSocket.CLOSING:
      return SOCKET_READY_STATE.CLOSING;
    case WebSocket.CLOSED:
    default:
      return SOCKET_READY_STATE.CLOSED;
  }
};

export const useSalesDashboardSocket = (endpoint) => {
  const [payload, setPayload] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [readyState, setReadyState] = useState(SOCKET_READY_STATE.CONNECTING);
  const socketRef = useRef(null);

  const connect = useCallback(() => {
    if (!endpoint) {
      return;
    }

    socketRef.current?.close(WS_CLOSE_CODE_NORMAL);

    const wsUrl = buildWsUrl(endpoint);
    if (!wsUrl) {
      setError("WebSocket base URL tidak valid. Cek konfigurasi VITE_API_WS.");
      setReadyState(SOCKET_READY_STATE.CLOSED);
      return;
    }

    const ws = reconnectSocket(openTicketSocket, wsUrl);
    socketRef.current = ws;
    setIsLoading(true);
    setError(null);
    setReadyState(SOCKET_READY_STATE.CONNECTING);

    ws.onopen = () => {
      setReadyState(SOCKET_READY_STATE.OPEN);
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message?.payload !== undefined) {
          setPayload(message.payload);
        } else {
          console.warn("⚠️ Unhandled websocket message");
        }
      } catch {
        console.error("❌ Failed to parse websocket payload");
        setError("Gagal membaca data realtime");
      } finally {
        setIsLoading(false);
      }
    };

    ws.onerror = () => {
      setError("Koneksi websocket bermasalah");
    };

    ws.onconnecting = () => {
      setIsLoading(true);
      setError(null);
      setReadyState(SOCKET_READY_STATE.CONNECTING);
    };
    ws.onclose = (_, retry) => {
      setReadyState(SOCKET_READY_STATE.CLOSED);
      if (!retry) setIsLoading(false);
    };
  }, [endpoint]);

  useEffect(() => {
    connect();
    return () => {
      socketRef.current?.close(WS_CLOSE_CODE_NORMAL);
      socketRef.current = null;
    };
  }, [connect]);

  useEffect(() => {
    if (!socketRef.current) {
      setReadyState(SOCKET_READY_STATE.CLOSED);
      return;
    }
    setReadyState(mapReadyState(socketRef.current.readyState));
  }, [payload]);

  const refresh = useCallback(() => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ action: "refresh" }));
      setIsLoading(true);
      setError(null);
    } else {
      connect();
    }
  }, [connect]);

  const isConnected = useMemo(
    () => readyState === SOCKET_READY_STATE.OPEN,
    [readyState]
  );

  return {
    data: payload,
    isLoading,
    error,
    refresh,
    readyState,
    isConnected,
  };
};
