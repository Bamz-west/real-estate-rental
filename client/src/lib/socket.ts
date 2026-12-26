import { io, Socket } from "socket.io-client";
import { getAccessToken } from "@/lib/auth";

let socket: Socket | null = null;

export function connectSocket(authId: string): Socket {
  if (socket?.connected) return socket;

  socket = io(process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3002", {
    query: { authId },
    // The server authenticates every connection from this token (and ignores
    // the authId query). A function, so each reconnect sends a fresh token
    // rather than the one that was valid at first connect.
    auth: (cb) => {
      getAccessToken()
        .then((token) => cb({ token }))
        .catch(() => cb({}));
    },
    transports: ["websocket", "polling"],
  });

  socket.on("connect", () => {
    console.log("[Socket] Connected:", socket?.id);
  });

  socket.on("disconnect", () => {
    console.log("[Socket] Disconnected");
  });

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket(): Socket | null {
  return socket;
}
