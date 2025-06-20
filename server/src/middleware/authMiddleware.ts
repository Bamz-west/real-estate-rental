import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";

interface DecodedToken extends JwtPayload {
    sub: string; // Cognito user ID
    'custom:role'?: string; // Custom role field
}

// TypeScript declaration for Express Request object to include user information
declare global {
    namespace Express {
        interface Request {
            user?: {
                id: string; // Cognito user ID
                role: string; // Custom role field
            }
        }
    }
}

export const authMiddleware = (allowedRoles: string[]) => {
    return (req: Request, res: Response, next: NextFunction): void => {
        const token = req.headers.authorization?.split(" ")[1];

        if (!token) {
            res.status(401).json({ message: "Unauthorized: No token provided" });
            return;
        }

        // Verify the token and extract user information
        try {
            const decoded = jwt.decode(token) as DecodedToken;
            const userRole = decoded['custom:role'] || "";

            req.user = {
                id: decoded.sub,
                role: userRole
            }
            // Check if the user's role is in the allowed roles
            const hasAccess = allowedRoles.includes(userRole.toLowerCase());

            if (!hasAccess) {
                res.status(403).json({ message: "Access Denied" });
                return;
            }
        } catch (error) {
            console.error("Token verification failed:", error);
            res.status(400).json({ message: "Unauthorized: Invalid token" });
            return;
        }

        next();
    }
};