import { useEffect, useRef, useState } from "react";
import { reconnectSocket } from "@/utils/reconnectSocket";
import { openTicketSocket } from "@/utils/openSocket";
import { buildWsUrl } from "@/utils/wsUrl";

export const useLeaveSocket = (trainer_id, role, selectStatus) => {
  const socketRef = useRef(null);
  const [data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const statusRef = useRef(selectStatus);
  useEffect(() => {
    statusRef.current = selectStatus;
  }, [selectStatus]);

  useEffect(() => {
    const url = buildWsUrl(`/ws/leave/${trainer_id}/`);
    if (!url) {
      console.error("Unable to resolve leave WebSocket URL");
      setIsLoading(false);
      return;
    }

    const ws = reconnectSocket(openTicketSocket, url);
    socketRef.current = ws;

    ws.onopen = () => {
      // kirim initial request sesuai role
      ws.send(
        JSON.stringify({
          trainer_id: trainer_id,
          action:
            role === "Trainer" ? "get_trainer_leaves" : "get_pending_leaves",
          status: statusRef.current,
        })
      );
    };

    function updateLeaveInState(newLeave) {
      setData((prevData) => {
        const idx = prevData.findIndex(
          (leave) => leave.leave_id === newLeave.leave_id
        );
        if (idx !== -1) {
          const updated = [...prevData];
          updated[idx] = newLeave;
          return updated;
        } else {
          return [newLeave, ...prevData];
        }
      });
    }

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);

        switch (message.action) {
          case "leave.list":
            setData(message.data);
            break;
          case "leave.update":
            updateLeaveInState(message.data);
            break;
          default:
            console.warn("⚠️ Unknown action");
        }
      } catch {
        console.error("❌ WS parse error");
      } finally {
        setIsLoading(false);
      }
    };

    ws.onclose = (_, retry) => {
      if (!retry) setIsLoading(false);
    };
    return () => {
      socketRef.current = null;
      ws.close();
    };
  }, [trainer_id, role]);

  // kirim update ketika selectStatus berubah
  useEffect(() => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          trainer_id: trainer_id,
          action:
            role === "Trainer" ? "get_trainer_leaves" : "get_pending_leaves",
          status: selectStatus,
        })
      );
    }
  }, [selectStatus]);

  return { data, isLoading, socketRef };
};
