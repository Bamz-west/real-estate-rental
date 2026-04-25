import { Server as HttpServer } from "http";
import { Server as SocketServer } from "socket.io";
import { CognitoJwtVerifier } from "aws-jwt-verify";

let io: SocketServer | null = null;

// Maps cognitoId → Set of socketIds
const userSockets = new Map<string, Set<string>>();

let verifier: ReturnType<typeof CognitoJwtVerifier.create> | null = null;
function getVerifier() {
  if (!verifier) {
    verifier = CognitoJwtVerifier.create({
      userPoolId: process.env.COGNITO_USER_POOL_ID!,
      tokenUse: "id",
      clientId: process.env.COGNITO_CLIENT_ID!,
    });
  }
  return verifier;
}

const isDevBypassSocket = (handshakeAuth: any, headers: Record<string, any>): string | null => {
  if (process.env.NODE_ENV !== "development") return null;
  if (process.env.DEV_AUTH_BYPASS !== "true") return null;
  const secret = process.env.DEV_AUTH_BYPASS_SECRET;
  if (!secret) return null;
  const providedSecret =
    handshakeAuth?.devAuthSecret ||
    headers["x-dev-auth-secret"];
  if (providedSecret !== secret) return null;
  const devUserId = handshakeAuth?.cognitoId || headers["x-dev-user-id"];
  return typeof devUserId === "string" ? devUserId : null;
};

export function initSocket(httpServer: HttpServer) {
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
    : ["http://localhost:3000"];

  io = new SocketServer(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  // Authenticate every incoming connection by verifying the Cognito ID token
  // attached as socket.handshake.auth.token. Reject connections that do not
  // carry a valid token — NEVER trust a client-supplied cognitoId.
  io.use(async (socket, next) => {
    try {
      const auth = (socket.handshake.auth || {}) as Record<string, any>;
      const headers = socket.handshake.headers as Record<string, any>;

      const devUserId = isDevBypassSocket(auth, headers);
      if (devUserId) {
        (socket.data as any).cognitoId = devUserId;
        return next();
      }

      const token: string | undefined =
        auth.token ||
        (typeof headers.authorization === "string"
          ? headers.authorization.replace(/^Bearer\s+/i, "")
          : undefined);

      if (!token) {
        return next(new Error("Unauthorized: missing token"));
      }

      const payload = await getVerifier().verify(token);
      const cognitoId = payload.sub;
      if (!cognitoId) {
        return next(new Error("Unauthorized: token missing sub"));
      }
      (socket.data as any).cognitoId = cognitoId;
      next();
    } catch (err) {
      next(new Error("Unauthorized: invalid token"));
    }
  });

  io.on("connection", (socket) => {
    const cognitoId = (socket.data as any).cognitoId as string | undefined;
    if (!cognitoId) {
      socket.disconnect(true);
      return;
    }

    if (!userSockets.has(cognitoId)) {
      userSockets.set(cognitoId, new Set());
    }
    userSockets.get(cognitoId)!.add(socket.id);

    socket.on("disconnect", () => {
      const sockets = userSockets.get(cognitoId);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) userSockets.delete(cognitoId);
      }
    });
  });

  console.log("[Socket] Socket.IO initialized");
  return io;
}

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
