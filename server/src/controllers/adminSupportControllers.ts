import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";
import { sendTicketResolved } from "../lib/email";

export const getAllTickets = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = 20;
    const status = req.query.status as string | undefined;
    const category = req.query.category as string | undefined;
    const priority = req.query.priority as string | undefined;
    const assignedAdminId = req.query.assignedAdminId as string | undefined;
    const search = req.query.search as string | undefined;

    const where: any = {};
    if (status) where.status = status;
    if (category) where.category = category;
    if (priority) where.priority = priority;
    if (assignedAdminId) where.assignedAdminId = Number(assignedAdminId);
    if (search) {
      where.OR = [
        { subject: { contains: search, mode: "insensitive" } },
        { ticketNumber: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    const [tickets, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        include: {
          property: { select: { id: true, name: true } },
          assignedAdmin: { select: { id: true, name: true } },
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

export const assignTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const { adminId } = req.body;

    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    const targetAdmin = await prisma.admin.findUnique({ where: { id: Number(adminId) } });
    if (!targetAdmin) { res.status(404).json({ message: "Admin not found" }); return; }

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: { assignedAdminId: Number(adminId) },
      include: { assignedAdmin: { select: { id: true, name: true, cognitoId: true } } },
    });

    // Log admin action
    const admin = await prisma.admin.findUnique({ where: { cognitoId } });
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "assigned_ticket",
          targetType: "support_ticket",
          targetId: String(id),
          metadata: { assignedTo: targetAdmin.name },
        },
      });
    }

    // Notify new assignee
    await tripleNotify({
      userCognitoId: targetAdmin.cognitoId,
      userType: "admin",
      type: "SupportTicketCreated",
      title: "Ticket Assigned to You",
      message: `Ticket ${ticket.ticketNumber}: "${ticket.subject}" has been assigned to you.`,
      metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
      socketEvent: "support_ticket_created",
      socketData: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, subject: ticket.subject },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const updateTicketStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const { status } = req.body;

    if (!status) { res.status(400).json({ message: "Status is required" }); return; }

    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    const data: any = { status };
    if (status === "Resolved") data.resolvedAt = new Date();
    if (status === "Closed") data.closedAt = new Date();

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data,
    });

    // Log admin action
    const admin = await prisma.admin.findUnique({ where: { cognitoId } });
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "updated_ticket_status",
          targetType: "support_ticket",
          targetId: String(id),
          metadata: { newStatus: status },
        },
      });
    }

    // Notify creator on resolution
    if (status === "Resolved") {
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
        type: "SupportTicketResolved",
        title: "Ticket Resolved",
        message: `Your ticket ${ticket.ticketNumber}: "${ticket.subject}" has been resolved.`,
        metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        socketEvent: "support_ticket_resolved",
        socketData: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        emailFn: creatorEmail && creatorName
          ? () => sendTicketResolved({ email: creatorEmail!, name: creatorName!, ticketNumber: ticket.ticketNumber, subject: ticket.subject })
          : undefined,
      });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const updateTicketPriority = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const { priority } = req.body;

    if (!priority) { res.status(400).json({ message: "Priority is required" }); return; }

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: { priority },
    });

    // Log admin action
    const admin = await prisma.admin.findUnique({ where: { cognitoId } });
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "updated_ticket_priority",
          targetType: "support_ticket",
          targetId: String(id),
          metadata: { newPriority: priority },
        },
      });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const escalateTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    // Find a SuperAdmin to assign to
    const superAdmin = await prisma.admin.findFirst({
      where: { role: "SuperAdmin", isActive: true },
    });

    const updated = await prisma.supportTicket.update({
      where: { id: Number(id) },
      data: {
        status: "Escalated",
        priority: "Urgent",
        assignedAdminId: superAdmin?.id || ticket.assignedAdminId,
      },
      include: { assignedAdmin: { select: { id: true, name: true } } },
    });

    // Log admin action
    const admin = await prisma.admin.findUnique({ where: { cognitoId } });
    if (admin) {
      await prisma.adminAction.create({
        data: {
          adminId: admin.id,
          action: "escalated_ticket",
          targetType: "support_ticket",
          targetId: String(id),
        },
      });
    }

    // Notify SuperAdmin(s)
    if (superAdmin) {
      await tripleNotify({
        userCognitoId: superAdmin.cognitoId,
        userType: "admin",
        type: "SupportTicketEscalated",
        title: "Ticket Escalated",
        message: `Ticket ${ticket.ticketNumber}: "${ticket.subject}" has been escalated and requires immediate attention.`,
        metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        socketEvent: "support_ticket_escalated",
        socketData: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, subject: ticket.subject },
      });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const addInternalNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { id } = req.params;
    const { content } = req.body;

    if (!content) { res.status(400).json({ message: "Content is required" }); return; }

    const ticket = await prisma.supportTicket.findUnique({ where: { id: Number(id) } });
    if (!ticket) { res.status(404).json({ message: "Ticket not found" }); return; }

    const admin = await prisma.admin.findUnique({ where: { cognitoId }, select: { name: true } });

    const note = await prisma.ticketReply.create({
      data: {
        ticketId: Number(id),
        senderCognitoId: cognitoId,
        senderType: "admin",
        senderName: admin?.name || "Admin",
        content,
        isInternal: true,
      },
    });

    res.status(201).json(note);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getSupportAnalytics = async (req: Request, res: Response): Promise<void> => {
  try {
    const [
      totalTickets,
      openTickets,
      resolvedTickets,
      escalatedTickets,
      ticketsByCategory,
      ticketsByStatus,
      ticketsByPriority,
      avgSatisfaction,
    ] = await Promise.all([
      prisma.supportTicket.count(),
      prisma.supportTicket.count({ where: { status: { notIn: ["Resolved", "Closed"] } } }),
      prisma.supportTicket.count({ where: { status: "Resolved" } }),
      prisma.supportTicket.count({ where: { status: "Escalated" } }),
      prisma.supportTicket.groupBy({ by: ["category"], _count: { id: true } }),
      prisma.supportTicket.groupBy({ by: ["status"], _count: { id: true } }),
      prisma.supportTicket.groupBy({ by: ["priority"], _count: { id: true } }),
      prisma.supportTicket.aggregate({ _avg: { satisfactionRating: true }, where: { satisfactionRating: { not: null } } }),
    ]);

    // SLA breach count
    const slaBreaches = await prisma.supportTicket.count({
      where: {
        slaDeadline: { lt: new Date() },
        firstResponseAt: null,
        status: { notIn: ["Resolved", "Closed"] },
      },
    });

    // Agent performance
    const agents = await prisma.admin.findMany({
      where: { role: "SupportAgent", isActive: true },
      select: {
        id: true,
        name: true,
        assignedTickets: {
          select: { status: true, satisfactionRating: true },
        },
      },
    });

    const agentPerformance = agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      totalTickets: agent.assignedTickets.length,
      openTickets: agent.assignedTickets.filter((t) => !["Resolved", "Closed"].includes(t.status)).length,
      resolvedTickets: agent.assignedTickets.filter((t) => t.status === "Resolved" || t.status === "Closed").length,
      avgSatisfaction: agent.assignedTickets.filter((t) => t.satisfactionRating)
        .reduce((sum, t) => sum + (t.satisfactionRating || 0), 0) /
        (agent.assignedTickets.filter((t) => t.satisfactionRating).length || 1),
    }));

    res.json({
      totalTickets,
      openTickets,
      resolvedTickets,
      escalatedTickets,
      slaBreaches,
      avgSatisfaction: avgSatisfaction._avg.satisfactionRating || 0,
      ticketsByCategory,
      ticketsByStatus,
      ticketsByPriority,
      agentPerformance,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getSlABreaches = async (req: Request, res: Response): Promise<void> => {
  try {
    const breaches = await prisma.supportTicket.findMany({
      where: {
        slaDeadline: { lt: new Date() },
        firstResponseAt: null,
        status: { notIn: ["Resolved", "Closed"] },
      },
      include: {
        assignedAdmin: { select: { id: true, name: true } },
      },
      orderBy: { slaDeadline: "asc" },
    });

    res.json(breaches);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

// ── Canned Responses ──

export const getCannedResponses = async (req: Request, res: Response): Promise<void> => {
  try {
    const category = req.query.category as string | undefined;
    const where: any = { isActive: true };
    if (category) where.category = category;

    const responses = await prisma.cannedResponse.findMany({ where, orderBy: { title: "asc" } });
    res.json(responses);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const createCannedResponse = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { title, content, category } = req.body;
    if (!title || !content) { res.status(400).json({ message: "Title and content are required" }); return; }

    const admin = await prisma.admin.findUnique({ where: { cognitoId } });
    if (!admin) { res.status(404).json({ message: "Admin not found" }); return; }

    const response = await prisma.cannedResponse.create({
      data: { title, content, category: category || null, createdBy: admin.id },
    });

    res.status(201).json(response);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const updateCannedResponse = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { title, content, category, isActive } = req.body;

    const updated = await prisma.cannedResponse.update({
      where: { id: Number(id) },
      data: {
        ...(title && { title }),
        ...(content && { content }),
        ...(category !== undefined && { category: category || null }),
        ...(isActive !== undefined && { isActive }),
      },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const deleteCannedResponse = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    await prisma.cannedResponse.update({ where: { id: Number(id) }, data: { isActive: false } });
    res.json({ message: "Canned response deleted" });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

// ── FAQ Management ──

export const createFaqArticle = async (req: Request, res: Response): Promise<void> => {
  try {
    const { title, content, category, sortOrder } = req.body;
    if (!title || !content || !category) {
      res.status(400).json({ message: "Title, content, and category are required" });
      return;
    }

    const article = await prisma.faqArticle.create({
      data: { title, content, category, sortOrder: sortOrder || 0 },
    });

    res.status(201).json(article);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const updateFaqArticle = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { title, content, category, sortOrder, isPublished } = req.body;

    const updated = await prisma.faqArticle.update({
      where: { id: Number(id) },
      data: {
        ...(title && { title }),
        ...(content && { content }),
        ...(category && { category }),
        ...(sortOrder !== undefined && { sortOrder }),
        ...(isPublished !== undefined && { isPublished }),
      },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const deleteFaqArticle = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    await prisma.faqArticle.delete({ where: { id: Number(id) } });
    res.json({ message: "FAQ article deleted" });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
