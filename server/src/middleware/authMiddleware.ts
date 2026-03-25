import { NextFunction, Request, Response } from "express";
import { CognitoJwtVerifier } from "aws-jwt-verify";

// TypeScript declaration for Express Request object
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

// Create verifier — lazily initialized to allow env vars to load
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

const isDevBypass = () =>
  process.env.NODE_ENV !== "production" && process.env.DEV_AUTH_BYPASS === "true";

export const authMiddleware = (allowedRoles: string[]) => {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    // Dev bypass: accept x-dev-user-id and x-dev-user-role headers
    if (isDevBypass() && req.headers["x-dev-user-id"]) {
      const devId = req.headers["x-dev-user-id"] as string;
      const devRole = (req.headers["x-dev-user-role"] as string) || "";

      req.user = { id: devId, role: devRole };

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
      // VERIFY the token cryptographically against Cognito JWKS
      const payload = await getVerifier().verify(token);

      const userRole =
        (payload["custom:role"] as string) || "";

      req.user = {
        id: payload.sub!,
        role: userRole,
      };

      // Check if the user's role is in the allowed roles
      const hasAccess = allowedRoles.includes(userRole.toLowerCase());

      if (!hasAccess) {
        res.status(403).json({ message: "Access Denied" });
        return;
      }
    } catch (error) {
      console.error("Token verification failed:", error);
      res.status(401).json({ message: "Unauthorized: Invalid or expired token" });
      return;
    }

    next();
  };
};
