import { NextFunction, Request, Response } from "express";
import { randomUUID } from "crypto";

// ─── CENTRAL ERROR HANDLING ─────────────────────────────────
// Audit HIGH-1: controllers historically returned raw `error.message` to the
// client, leaking Prisma/internal details. This handler is the safety net for
// anything thrown (or passed to next(err)) that a controller didn't handle:
// it logs full detail server-side with a correlation id and returns a generic
// message to the caller. In non-production it includes the message to aid
// local debugging.

const isProd = process.env.NODE_ENV === "production";

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ message: "Not found" });
}

// Express identifies error-handling middleware by its 4-arg signature, so the
// unused `_next` must stay.
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = randomUUID();
  const status =
    typeof (err as any)?.status === "number"
      ? (err as any).status
      : typeof (err as any)?.statusCode === "number"
      ? (err as any).statusCode
      : 500;

  // Multer file-size / file-count errors should surface as 400s, not 500s.
  const code = (err as any)?.code;
  const isMulter = code === "LIMIT_FILE_SIZE" || code === "LIMIT_FILE_COUNT" || code === "LIMIT_UNEXPECTED_FILE";
  const finalStatus = isMulter ? 400 : status;

  const message = err instanceof Error ? err.message : String(err);
  console.error(`[error] ${requestId} ${req.method} ${req.originalUrl} → ${finalStatus}: ${message}`);
  if (err instanceof Error && err.stack) {
    console.error(err.stack);
  }

  if (res.headersSent) {
    return;
  }

  res.status(finalStatus).json({
    message:
      finalStatus < 500
        ? message // client errors are safe to echo (validation, multer, etc.)
        : isProd
        ? "Something went wrong. Please try again."
        : message,
    requestId,
  });
}
