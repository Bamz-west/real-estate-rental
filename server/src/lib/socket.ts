import { Server as HttpServer } from "http";
import { Server as SocketServer, Socket } from "socket.io";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { prisma } from "./prisma";

let io: SocketServer | null = null;

// Maps cognitoId → Set of socketIds
const userSockets = new Map<string, Set<string>>();

// Roles allowed into the shared ops console room (mirrors /admin/ops access).
const OPS_ROLES = ["SuperAdmin", "Admin", "PropertyOps"];

// Join role-based rooms for admin/ops staff so platform events can reach their
// dashboards. emitToUser only targets the cognitoIds of event *participants*
// (tenant/manager/landlord); admins are never the participant, which is why
// the ops/finance/ownership consoles previously only updated on manual refresh.
async function joinAdminRooms(socket: Socket, cognitoId: string): Promise<void> {
  try {
    const admin = await prisma.admin.findUnique({
      where: { cognitoId },
      select: { role: true, isActive: true },
    });
    if (!admin || !admin.isActive) return;
    socket.join("admins");
    socket.join(`role:${admin.role}`);
    if (OPS_ROLES.includes(admin.role)) socket.join("ops");
  } catch (err) {
    console.error("[Socket] joinAdminRooms error:", (err as Error).message);
  }
}

let verifier: ReturnType<typeof CognitoJwtVerifier.create> | null = null;
function getVerifier() {
  if (!verifier) {
    // Accept tokens from both the user-facing and admin Cognito app clients so
    // an admin connecting to realtime isn't rejected (mirrors authMiddleware).
    const userClientId = process.env.COGNITO_CLIENT_ID!;
    const adminClientId = process.env.ADMIN_COGNITO_CLIENT_ID;
    const clientId: string | string[] =
      adminClientId && adminClientId !== userClientId
        ? [userClientId, adminClientId]
        : userClientId;
    verifier = CognitoJwtVerifier.create({
      userPoolId: process.env.COGNITO_USER_POOL_ID!,
      tokenUse: "id",
      clientId,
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

    // Fire-and-forget: admin/ops staff also join role rooms for platform events.
    void joinAdminRooms(socket, cognitoId);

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

// ─── Room broadcasts (admin/ops staff dashboards) ───────────
export function emitToRoom(room: string, event: string, data: any) {
  if (!io) return;
  io.to(room).emit(event, data);
}

/** All connected admins (any role). */
export function emitToAdmins(event: string, data: any) {
  emitToRoom("admins", event, data);
}

/** Ops console audience: SuperAdmin, Admin, PropertyOps. */
export function emitToOps(event: string, data: any) {
  emitToRoom("ops", event, data);
}

/** A specific admin role, e.g. emitToRole("FinanceAdmin", …). */
export function emitToRole(role: string, event: string, data: any) {
  emitToRoom(`role:${role}`, event, data);
}

// True if the user currently has at least one live socket connection. Used to
// decide whether an event also warrants an email — e.g. we only email a new
// chat message to recipients who aren't actively connected, so online users
// aren't spammed with an email for every message.
export function isUserOnline(cognitoId: string): boolean {
  const sockets = userSockets.get(cognitoId);
  return !!sockets && sockets.size > 0;
}
