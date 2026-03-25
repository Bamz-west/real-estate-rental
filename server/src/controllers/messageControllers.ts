import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getConversations = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const conversations = await prisma.conversation.findMany({
      where: {
        OR: [{ participant1: cognitoId }, { participant2: cognitoId }],
      },
      include: {
        property: { select: { id: true, name: true, photoUrls: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { content: true, createdAt: true, senderCognitoId: true, isRead: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    // Resolve participant names
    const enriched = await Promise.all(
      conversations.map(async (conv) => {
        const otherParticipant = conv.participant1 === cognitoId ? conv.participant2 : conv.participant1;
        const tenant = await prisma.tenant.findUnique({ where: { cognitoId: otherParticipant }, select: { name: true } });
        const manager = tenant ? null : await prisma.manager.findUnique({ where: { cognitoId: otherParticipant }, select: { name: true } });

        const unreadCount = await prisma.message.count({
          where: { conversationId: conv.id, senderCognitoId: { not: cognitoId }, isRead: false },
        });

        return {
          ...conv,
          otherParticipantName: tenant?.name || manager?.name || "Unknown",
          otherParticipantId: otherParticipant,
          unreadCount,
        };
      })
    );

    res.json(enriched);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching conversations: ${error.message}` });
  }
};

export const getMessages = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { conversationId } = req.params;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const conversation = await prisma.conversation.findUnique({
      where: { id: Number(conversationId) },
    });

    if (!conversation || (conversation.participant1 !== cognitoId && conversation.participant2 !== cognitoId)) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    // Mark unread messages as read
    await prisma.message.updateMany({
      where: { conversationId: Number(conversationId), senderCognitoId: { not: cognitoId }, isRead: false },
      data: { isRead: true },
    });

    const messages = await prisma.message.findMany({
      where: { conversationId: Number(conversationId) },
      orderBy: { createdAt: "asc" },
    });

    res.json(messages);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching messages: ${error.message}` });
  }
};

export const sendMessage = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { receiverCognitoId, propertyId, content } = req.body;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }
    if (!content?.trim()) { res.status(400).json({ message: "Message content is required" }); return; }

    // Sort participants for consistent unique constraint
    const [p1, p2] = [cognitoId, receiverCognitoId].sort();
    const propId = propertyId ? Number(propertyId) : null;

    // Find or create conversation
    let conversation = await prisma.conversation.findFirst({
      where: { participant1: p1, participant2: p2, propertyId: propId },
    });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: { participant1: p1, participant2: p2, propertyId: propId },
      });
    }

    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderCognitoId: cognitoId,
        content: content.trim(),
      },
    });

    // Update conversation's lastMessage
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastMessage: content.trim() },
    });

    res.status(201).json({ message, conversationId: conversation.id });
  } catch (error: any) {
    res.status(500).json({ message: `Error sending message: ${error.message}` });
  }
};

export const getUnreadCount = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const conversations = await prisma.conversation.findMany({
      where: { OR: [{ participant1: cognitoId }, { participant2: cognitoId }] },
      select: { id: true },
    });

    const count = await prisma.message.count({
      where: {
        conversationId: { in: conversations.map((c) => c.id) },
        senderCognitoId: { not: cognitoId },
        isRead: false,
      },
    });

    res.json({ unreadCount: count });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
