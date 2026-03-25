import { Server as HttpServer } from "http";
import { Server as SocketServer } from "socket.io";

let io: SocketServer | null = null;

// Maps cognitoId → Set of socketIds
const userSockets = new Map<string, Set<string>>();

export function initSocket(httpServer: HttpServer) {
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",")
    : ["http://localhost:3000"];

  io = new SocketServer(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    const cognitoId = socket.handshake.query.cognitoId as string;

    if (cognitoId) {
      if (!userSockets.has(cognitoId)) {
        userSockets.set(cognitoId, new Set());
      }
      userSockets.get(cognitoId)!.add(socket.id);
      console.log(`[Socket] User ${cognitoId} connected (${socket.id})`);
    }

    socket.on("disconnect", () => {
      if (cognitoId) {
        const sockets = userSockets.get(cognitoId);
        if (sockets) {
          sockets.delete(socket.id);
          if (sockets.size === 0) userSockets.delete(cognitoId);
        }
        console.log(`[Socket] User ${cognitoId} disconnected (${socket.id})`);
      }
    });
  });

  console.log("[Socket] Socket.IO initialized");
  return io;
}

/**
 * Push a real-time event to a specific user.
 */
export function emitToUser(cognitoId: string, event: string, data: any) {
  if (!io) return;

  const sockets = userSockets.get(cognitoId);
  if (sockets) {
    for (const socketId of sockets) {
      io.to(socketId).emit(event, data);
    }
  }
}

export function getIO(): SocketServer | null {
  return io;
}
