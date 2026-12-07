import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { API_ORIGIN } from "../api/client";

export default function useAppointmentUpdates(onUpdate, onAvailabilityUpdate) {
  const callbackRef = useRef(onUpdate);
  const availabilityCallbackRef = useRef(onAvailabilityUpdate);
  const [connection, setConnection] = useState("connecting");
  callbackRef.current = onUpdate;
  availabilityCallbackRef.current = onAvailabilityUpdate;

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem("medibook-token");
    if (!token) {
      setConnection("polling");
      return undefined;
    }

    const refresh = () => {
      if (active) void callbackRef.current?.();
    };
    const refreshAvailability = (update) => {
      if (active) void availabilityCallbackRef.current?.(update);
    };
    const socket = io(API_ORIGIN || window.location.origin, { auth: { token } });
    const interval = window.setInterval(() => {
      refresh();
      refreshAvailability();
    }, 30000);
    socket.on("connect", () => {
      if (active) setConnection("live");
      refresh();
    });
    socket.on("disconnect", () => { if (active) setConnection("polling"); });
    socket.on("connect_error", () => { if (active) setConnection("polling"); });
    socket.on("appointment:update", refresh);
    socket.on("queue:update", refresh);
    socket.on("availability:update", refreshAvailability);

    return () => {
      active = false;
      window.clearInterval(interval);
      socket.disconnect();
    };
  }, []);

  return connection;
}
