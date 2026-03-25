import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getNotifications = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const page = Number(req.query.page) || 1;
    const limit = 20;

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { tenantCognitoId: cognitoId },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notification.count({ where: { tenantCognitoId: cognitoId } }),
      prisma.notification.count({ where: { tenantCognitoId: cognitoId, isRead: false } }),
    ]);

    res.json({ notifications, total, unreadCount, page, pages: Math.ceil(total / limit) });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const markAsRead = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { id } = req.params;

    await prisma.notification.updateMany({
      where: { id: Number(id), tenantCognitoId: cognitoId },
      data: { isRead: true },
    });

    res.json({ message: "Marked as read" });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const markAllRead = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    await prisma.notification.updateMany({
      where: { tenantCognitoId: cognitoId, isRead: false },
      data: { isRead: true },
    });

    res.json({ message: "All notifications marked as read" });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getUnreadNotificationCount = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const count = await prisma.notification.count({
      where: { tenantCognitoId: cognitoId, isRead: false },
    });

    res.json({ unreadCount: count });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
