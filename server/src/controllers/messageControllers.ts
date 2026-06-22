import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { emitToUser, isUserOnline } from "../lib/socket";
import { resolveUserContact } from "../lib/notifications";
import { sendNewMessageNotification } from "../lib/email";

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
        const landlord = tenant || manager ? null : await prisma.landlord.findUnique({ where: { cognitoId: otherParticipant }, select: { name: true } });

        const unreadCount = await prisma.message.count({
          where: { conversationId: conv.id, senderCognitoId: { not: cognitoId }, isRead: false },
        });

        return {
          ...conv,
          otherParticipantName: tenant?.name || manager?.name || landlord?.name || "Unknown",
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

// Authorize that two cognitoIds may legitimately exchange messages.
// Allowed cases:
//  1. They already share a conversation (some legitimate seed exists).
//  2. Tenant <-> manager/landlord of a property the tenant inquired about
//     (propertyId provided, and receiver owns that property).
//  3. Tenant <-> manager/landlord with an existing application or lease
//     between them on any property.
const canMessage = async (
  senderId: string,
  receiverId: string,
  propertyId: number | null
): Promise<boolean> => {
  if (senderId === receiverId) return false;

  // Existing conversation
  const [p1, p2] = [senderId, receiverId].sort();
  const existing = await prisma.conversation.findFirst({
    where: { participant1: p1, participant2: p2 },
    select: { id: true },
  });
  if (existing) return true;

  // Property-based: receiver must own propertyId
  if (propertyId) {
    const property = await prisma.property.findUnique({
      where: { id: propertyId },
      select: { managerCognitoId: true, landlordCognitoId: true },
    });
    if (!property) return false;
    const ownerIds = [property.managerCognitoId, property.landlordCognitoId].filter(Boolean);
    if (ownerIds.includes(receiverId) || ownerIds.includes(senderId)) return true;
  }

  // Application/lease relationship
  const [appCount, leaseCount] = await Promise.all([
    prisma.application.count({
      where: {
        OR: [
          {
            tenantCognitoId: senderId,
            property: {
              OR: [
                { managerCognitoId: receiverId },
                { landlordCognitoId: receiverId },
              ],
            },
          },
          {
            tenantCognitoId: receiverId,
            property: {
              OR: [
                { managerCognitoId: senderId },
                { landlordCognitoId: senderId },
              ],
            },
          },
        ],
      },
    }),
    prisma.lease.count({
      where: {
        OR: [
          {
            tenantCognitoId: senderId,
            property: {
              OR: [
                { managerCognitoId: receiverId },
                { landlordCognitoId: receiverId },
              ],
            },
          },
          {
            tenantCognitoId: receiverId,
            property: {
              OR: [
                { managerCognitoId: senderId },
                { landlordCognitoId: senderId },
              ],
            },
          },
        ],
      },
    }),
  ]);

  return appCount + leaseCount > 0;
};

export const sendMessage = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { receiverCognitoId, propertyId, content } = req.body;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }
    if (!receiverCognitoId) { res.status(400).json({ message: "Receiver is required" }); return; }
    if (!content?.trim()) { res.status(400).json({ message: "Message content is required" }); return; }

    const propId = propertyId ? Number(propertyId) : null;

    const allowed = await canMessage(cognitoId, receiverCognitoId, propId);
    if (!allowed) {
      res.status(403).json({ message: "You are not allowed to message this user." });
      return;
    }

    // Sort participants for consistent unique constraint
    const [p1, p2] = [cognitoId, receiverCognitoId].sort();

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

    // Push to the recipient in real time so their conversation list and any
    // open thread refresh instantly (EVENT_TAGS maps new_message ->
    // Conversations/Messages). The 5s poll remains a fallback.
    emitToUser(receiverCognitoId, "new_message", {
      conversationId: conversation.id,
      propertyId: propId,
    });

    // Email the recipient only if they're not actively connected — an online
    // user already sees the message in real time, so emailing every message
    // would be spam. Offline recipients get a single "you have a new message"
    // nudge. Fire-and-forget so it never blocks the send.
    if (!isUserOnline(receiverCognitoId)) {
      (async () => {
        const [recipient, sender] = await Promise.all([
          resolveUserContact(receiverCognitoId),
          resolveUserContact(cognitoId),
        ]);
        if (recipient?.email) {
          const preview = content.trim().length > 140 ? `${content.trim().slice(0, 140)}…` : content.trim();
          await sendNewMessageNotification({
            recipientEmail: recipient.email,
            recipientName: recipient.name,
            senderName: sender?.name || "A Havyn user",
            preview,
          });
        }
      })().catch((err) => console.error("New-message email error:", err.message));
    }

    res.status(201).json({ message, conversationId: conversation.id });
  } catch (error: any) {
    res.status(500).json({ message: `Error sending message: ${error.message}` });
  }
};

// Start a conversation about a property without exposing the manager's cognitoId
// in the URL. Tenant calls with propertyId, server derives the property owner.
export const startPropertyConversation = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { propertyId } = req.body;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }
    if (!propertyId) { res.status(400).json({ message: "propertyId is required" }); return; }

    const property = await prisma.property.findUnique({
      where: { id: Number(propertyId) },
      select: { id: true, managerCognitoId: true, landlordCognitoId: true },
    });
    if (!property) { res.status(404).json({ message: "Property not found" }); return; }

    const ownerCognitoId = property.managerCognitoId || property.landlordCognitoId;
    if (!ownerCognitoId) {
      res.status(400).json({ message: "This property has no manager to message" });
      return;
    }
    if (ownerCognitoId === cognitoId) {
      res.status(400).json({ message: "You cannot message yourself" });
      return;
    }

    const [p1, p2] = [cognitoId, ownerCognitoId].sort();
    let conversation = await prisma.conversation.findFirst({
      where: { participant1: p1, participant2: p2, propertyId: property.id },
    });
    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: { participant1: p1, participant2: p2, propertyId: property.id },
      });
    }

    res.json({ conversationId: conversation.id });
  } catch (error: any) {
    res.status(500).json({ message: `Error starting conversation: ${error.message}` });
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
