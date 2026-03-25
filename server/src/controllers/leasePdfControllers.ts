import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { generateLeasePdf } from "../lib/pdfGenerator";

export const downloadLeasePdf = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const cognitoId = req.user?.id;

    if (!cognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const lease = await prisma.lease.findUnique({
      where: { id: Number(id) },
      include: {
        property: {
          include: {
            location: true,
            manager: true,
          },
        },
        tenant: true,
      },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    // Only the tenant or the property manager can download
    const isTenant = lease.tenantCognitoId === cognitoId;
    const isManager = lease.property.manager?.cognitoId === cognitoId;

    if (!isTenant && !isManager) {
      res.status(403).json({ message: "You do not have access to this lease" });
      return;
    }

    if (!lease.property.manager) {
      res.status(500).json({ message: "Property manager not found" });
      return;
    }

    const pdfBuffer = await generateLeasePdf(
      lease as any,
      lease.property.manager
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="lease-${lease.id}-${lease.property.name.replace(/[^a-zA-Z0-9]/g, "_")}.pdf"`
    );
    res.send(pdfBuffer);
  } catch (error: any) {
    res.status(500).json({ message: `Error generating lease PDF: ${error.message}` });
  }
};
