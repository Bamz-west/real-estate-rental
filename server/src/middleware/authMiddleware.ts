import { NextFunction, Request, Response } from "express";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { updateAuditContext } from "../lib/audit";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: string;
      };
    }
  }
}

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

// Dev bypass is only usable when:
//   1. NODE_ENV is explicitly "development" (not "staging", "preview", or undefined)
//   2. DEV_AUTH_BYPASS === "true"
//   3. DEV_AUTH_BYPASS_SECRET is set on the server AND sent by the client in x-dev-auth-secret
// This prevents accidentally shipping a bypass-enabled binary to production and
// prevents an attacker from abusing a misconfigured preview environment.
const isDevBypass = (req: Request): boolean => {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.DEV_AUTH_BYPASS !== "true") return false;
  const secret = process.env.DEV_AUTH_BYPASS_SECRET;
  if (!secret) return false;
  return req.headers["x-dev-auth-secret"] === secret;
};

export const authMiddleware = (allowedRoles: string[]) => {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (isDevBypass(req) && req.headers["x-dev-user-id"]) {
      const devId = req.headers["x-dev-user-id"] as string;
      const devRole = (req.headers["x-dev-user-role"] as string) || "";

      req.user = { id: devId, role: devRole };
      updateAuditContext({ actorType: "User", actorId: devId });

      if (!allowedRoles.includes(devRole.toLowerCase())) {
        res.status(403).json({ message: "Access Denied" });
        return;
      }

      return next();
    }

    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      res.status(401).json({ message: "Unauthorized: No token provided" });
      return;
    }

    try {
      const payload = await getVerifier().verify(token);

      const userRole = (payload["custom:role"] as string) || "";

      req.user = {
        id: payload.sub!,
        role: userRole,
      };
      updateAuditContext({ actorType: "User", actorId: payload.sub! });

      const hasAccess = allowedRoles.includes(userRole.toLowerCase());

      if (!hasAccess) {
        res.status(403).json({ message: "Access Denied" });
        return;
      }
    } catch (error) {
      console.error("Token verification failed");
      res.status(401).json({ message: "Unauthorized: Invalid or expired token" });
      return;
    }

    next();
  };
};

// Enforces that the :cognitoId URL parameter matches the authenticated user.
// Admins bypass this check. Use on self-service user routes.
export const requireSelf = (paramName: string = "cognitoId") => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (req.user.role === "admin") {
      return next();
    }
    const paramId = req.params[paramName];
    if (!paramId || paramId !== req.user.id) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }
    next();
  };
};
