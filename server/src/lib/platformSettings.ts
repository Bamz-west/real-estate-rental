import { prisma } from "./prisma";

// ─── platformSettings ───────────────────────────────────────
// Thin reads of the PlatformSetting key/value table. Centralized so callers
// don't need to remember the exact key name.

export async function getLawyerStampUrl(): Promise<string | null> {
  const setting = await prisma.platformSetting.findUnique({
    where: { key: "lawyerStampUrl" },
  });
  return setting?.value || null;
}
