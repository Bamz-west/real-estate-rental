import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";
import { sendTicketCreatedConfirmation, sendTicketNewReply, sendTicketResolved } from "../lib/email";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";
import { SUBSCRIPTION_TIERS } from "../lib/subscriptionTiers";

// SLA hours by priority
const SLA_HOURS: Record<string, number> = {
  Urgent: 2,
  High: 4,
  Medium: 8,
  Low: 24,
};

async function generateTicketNumber(): Promise<string> {
  const count = await prisma.supportTicket.count();
  return `HVN-${String(count + 1).padStart(5, "0")}`;
}

async function autoAssignAdmin(): Promise<number | null> {
  const agents = await prisma.admin.findMany({
    where: { role: "SupportAgent", isActive: true },
    select: {
      id: true,
      assignedTickets: {
        where: { status: { notIn: ["Resolved", "Closed"] } },
        select: { id: true },
      },
    },
  });

  if (agents.length === 0) return null;

  // Assign to agent with fewest open tickets (skip if all have 20+)
  const sorted = agents
    .map((a) => ({ id: a.id, count: a.assignedTickets.length }))
    .sort((a, b) => a.count - b.count);

  if (sorted[0].count >= 20) return null;
  return sorted[0].id;
}

export const createTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const role = req.user?.role;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { subject, description, category, priority, propertyId, leaseId, paymentReference, attachmentUrls } = req.body;

    if (!subject || !description || !category) {
      res.status(400).json({ message: "Subject, description, and category are required" });
      return;
    }

    const ticketNumber = await generateTicketNumber();
    const assignedAdminId = await autoAssignAdmin();
    let ticketPriority = priority || "Medium";

    // Priority validation and boost based on subscription tier.
    // Resolve whether the creator's plan includes priority support — landlords
    // use LandlordSubscription, managers/agents use Subscription.
    let hasPrioritySupport = false;
    if (role === "landlord") {
      const landlordSub = await prisma.landlordSubscription.findFirst({
        where: { landlordCognitoId: cognitoId, status: "Active" },
        select: { plan: true },
      });
      hasPrioritySupport = LANDLORD_SUBSCRIPTION_TIERS[landlordSub?.plan || "Basic"].hasPrioritySupport;
    } else if (role === "manager") {
      const managerSub = await prisma.subscription.findFirst({
        where: { managerCognitoId: cognitoId, status: "Active" },
        select: { plan: true },
      });
      hasPrioritySupport = SUBSCRIPTION_TIERS[managerSub?.plan || "Free"].hasPrioritySupport;
    }

    if (role === "landlord" || role === "manager") {
      if (hasPrioritySupport) {
        // Premium creators: auto-boost Medium to High
        if (ticketPriority === "Medium") ticketPriority = "High";
      } else {
        // Non-premium creators: cap at Medium (cannot request High/Urgent)
        if (ticketPriority === "High" || ticketPriority === "Urgent") {
          ticketPriority = "Medium";
        }
      }
    }

    const slaDeadline = new Date(Date.now() + (SLA_HOURS[ticketPriority] || 8) * 60 * 60 * 1000);

    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber,
        subject,
        description,
        category,
        priority: ticketPriority,
        creatorCognitoId: cognitoId,
        creatorType: role || "tenant",
        assignedAdminId,
        propertyId: propertyId ? Number(propertyId) : null,
        leaseId: leaseId ? Number(leaseId) : null,
        paymentReference: paymentReference || null,
        attachmentUrls: attachmentUrls || [],
        slaDeadline,
      },
      include: {
        property: { select: { id: true, name: true } },
        assignedAdmin: { select: { id: true, name: true, email: true } },
      },
    });

    // Notify assigned admin
    if (ticket.assignedAdmin) {
      await tripleNotify({
        userCognitoId: ticket.assignedAdmin.id.toString(),
        userType: "admin",
        type: "SupportTicketCreated",
        title: "New Support Ticket",
        message: `New ticket ${ticketNumber}: "${subject}" (${category}, ${ticketPriority} priority)`,
        metadata: { ticketId: ticket.id, ticketNumber, subject, category, priority: ticketPriority },
        socketEvent: "support_ticket_created",
        socketData: { ticketId: ticket.id, ticketNumber, subject, category, priority: ticketPriority },
      }).catch(() => { /* Non-blocking — admin may not have cognito mapping */ });
    }

    // Find creator's email for confirmation
    let creatorEmail: string | null = null;
    let creatorName: string | null = null;
    if (role === "tenant") {
      const tenant = await prisma.tenant.findUnique({ where: { cognitoId }, select: { email: true, name: true } });
      creatorEmail = tenant?.email || null;
      creatorName = tenant?.name || null;
    } else if (role === "manager") {
      const manager = await prisma.manager.findUnique({ where: { cognitoId }, select: { email: true, name: true } });
      creatorEmail = manager?.email || null;
      creatorName = manager?.name || null;
    } else if (role === "landlord") {
      const landlord = await prisma.landlord.findUnique({ where: { cognitoId }, select: { email: true, name: true } });
      creatorEmail = landlord?.email || null;
      creatorName = landlord?.name || null;
    }

    if (creatorEmail && creatorName) {
      sendTicketCreatedConfirmation({
        email: creatorEmail,
        name: creatorName,
        ticketNumber,
        subject,
        category,
      }).catch((err) => console.error("Email send error:", err.message));
    }

    res.status(201).json(ticket);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getMyTickets = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const page = Number(req.query.page) || 1;
    const limit = 20;
    const status = req.query.status as string | undefined;

    const where: any = { creatorCognitoId: cognitoId };
    if (status) where.status = status;

    const [tickets, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        include: {
          property: { select: { id: true, name: true } },
          _count: { select: { replies: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.supportTicket.count({ where }),
    ]);

    res.json({ tickets, total, page, pages: Math.ceil(total / limit) });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getTicketDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const role = req.user?.role;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id: Number(id) },
      include: {
        property: { select: { id: true, name: true } },
        assignedAdmin: { select: { id: true, name: true } },
        replies: {
          where: role === "admin" ? {} : { isInternal: false },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    // Non-admins can only view their own tickets
    if (role !== "admin" && ticket.creatorCognitoId !== cognitoId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    res.json(ticket);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const addReply = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const role = req.user?.role;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const { content, attachmentUrls } = req.body;

    if (!content) { res.status(400).json({ message: "Content is required" }); return; }

    const ticket = await prisma.supportTicket.findUnique({
      where: { id: Number(id) },
      include: { assignedAdmin: { select: { cognitoId: true, email: true, name: true } } },
    });

    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    if (role !== "admin" && ticket.creatorCognitoId !== cognitoId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    // Resolve sender name
    let senderName = "Support Agent";
    if (role === "tenant") {
      const t = await prisma.tenant.findUnique({ where: { cognitoId }, select: { name: true } });
      senderName = t?.name || "Tenant";
    } else if (role === "manager") {
      const m = await prisma.manager.findUnique({ where: { cognitoId }, select: { name: true } });
      senderName = m?.name || "Manager";
    } else if (role === "landlord") {
      const l = await prisma.landlord.findUnique({ where: { cognitoId }, select: { name: true } });
      senderName = l?.name || "Landlord";
    } else if (role === "admin") {
      const a = await prisma.admin.findUnique({ where: { cognitoId }, select: { name: true } });
      senderName = a?.name || "Support Agent";
    }

    const reply = await prisma.ticketReply.create({
      data: {
        ticketId: Number(id),
        senderCognitoId: cognitoId,
        senderType: role || "tenant",
        senderName,
        content,
        attachmentUrls: attachmentUrls || [],
      },
    });

    // Update ticket status based on who replied
    const isAdminReply = role === "admin";
    const statusUpdate: any = {
      status: isAdminReply ? "AwaitingUser" : "AwaitingAgent",
      updatedAt: new Date(),
    };

    // Track first admin response time
    if (isAdminReply && !ticket.firstResponseAt) {
      statusUpdate.firstResponseAt = new Date();
    }

    await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: statusUpdate,
    });

    // Notify the other party
    if (isAdminReply) {
      // Notify ticket creator
      let creatorEmail: string | null = null;
      let creatorName: string | null = null;
      if (ticket.creatorType === "tenant") {
        const t = await prisma.tenant.findUnique({ where: { cognitoId: ticket.creatorCognitoId }, select: { email: true, name: true } });
        creatorEmail = t?.email || null;
        creatorName = t?.name || null;
      } else if (ticket.creatorType === "manager") {
        const m = await prisma.manager.findUnique({ where: { cognitoId: ticket.creatorCognitoId }, select: { email: true, name: true } });
        creatorEmail = m?.email || null;
        creatorName = m?.name || null;
      } else if (ticket.creatorType === "landlord") {
        const l = await prisma.landlord.findUnique({ where: { cognitoId: ticket.creatorCognitoId }, select: { email: true, name: true } });
        creatorEmail = l?.email || null;
        creatorName = l?.name || null;
      }

      await tripleNotify({
        userCognitoId: ticket.creatorCognitoId,
        userType: ticket.creatorType as "tenant" | "manager" | "landlord",
        type: "SupportTicketReply",
        title: "Support Reply",
        message: `New reply on ticket ${ticket.ticketNumber}: "${ticket.subject}"`,
        metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        socketEvent: "support_ticket_reply",
        socketData: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, reply },
        emailFn: creatorEmail && creatorName
          ? () => sendTicketNewReply({ email: creatorEmail!, name: creatorName!, ticketNumber: ticket.ticketNumber, subject: ticket.subject })
          : undefined,
      });
    } else if (ticket.assignedAdmin) {
      // Notify assigned admin
      await tripleNotify({
        userCognitoId: ticket.assignedAdmin.cognitoId,
        userType: "admin",
        type: "SupportTicketReply",
        title: "Ticket Reply",
        message: `New reply on ticket ${ticket.ticketNumber} from ${senderName}`,
        metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        socketEvent: "support_ticket_reply",
        socketData: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, reply },
        emailFn: () => sendTicketNewReply({ email: ticket.assignedAdmin!.email, name: ticket.assignedAdmin!.name, ticketNumber: ticket.ticketNumber, subject: ticket.subject }),
      });
    }

    res.status(201).json(reply);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const rateTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const { rating, comment } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      res.status(400).json({ message: "Rating must be between 1 and 5" });
      return;
    }

    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }
    if (ticket.creatorCognitoId !== cognitoId) { res.status(403).json({ message: "Access denied" }); return; }
    if (!["Resolved", "Closed"].includes(ticket.status)) {
      res.status(400).json({ message: "Can only rate resolved or closed tickets" });
      return;
    }

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: { satisfactionRating: rating, satisfactionComment: comment || null },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const closeTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const role = req.user?.role;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    if (role !== "admin" && ticket.creatorCognitoId !== cognitoId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: { status: "Closed", closedAt: new Date() },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const reopenTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }
    if (ticket.creatorCognitoId !== cognitoId) { res.status(403).json({ message: "Access denied" }); return; }

    if (!["Resolved", "Closed"].includes(ticket.status)) {
      res.status(400).json({ message: "Can only reopen resolved or closed tickets" });
      return;
    }

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: { status: "Open", resolvedAt: null, closedAt: null },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getFaqArticles = async (req: Request, res: Response): Promise<void> => {
  try {
    const category = req.query.category as string | undefined;

    const where: any = { isPublished: true };
    if (category) where.category = category;

    const articles = await prisma.faqArticle.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    });

    res.json(articles);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getFaqArticle = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const article = await prisma.faqArticle.findUnique({ where: { id: Number(id) } });
    if (!article || !article.isPublished) { res.status(404).json({ message: "Article not found" }); return; }

    // Increment view count
    await prisma.faqArticle.update({ where: { id: Number(id) }, data: { viewCount: { increment: 1 } } });

    res.json(article);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
