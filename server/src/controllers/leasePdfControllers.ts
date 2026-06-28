import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { generateLeasePdf } from "../lib/pdfGenerator";
import { isHavynAgent } from "../lib/havynAgent";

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

    // Allow tenant, manager, or landlord of the property to download. Havyn
    // ops (admin) may download any lease on a Havyn-managed property — they act
    // as the managing agent.
    const isTenant = lease.tenantCognitoId === cognitoId;
    const isManager = lease.property.managerCognitoId === cognitoId;
    const isLandlord = lease.property.landlordCognitoId === cognitoId;
    const isHavynOps =
      req.user?.role === "admin" && isHavynAgent(lease.property.managerCognitoId);

    if (!isTenant && !isManager && !isLandlord && !isHavynOps) {
      res.status(403).json({ message: "You do not have access to this lease" });
      return;
    }

    // Resolve the signer info for the PDF — manager record if exists, else landlord
    let signerInfo: { name: string; email: string; phoneNumber: string; agencyName?: string | null };

    if (lease.property.manager) {
      signerInfo = lease.property.manager;
    } else if (lease.property.landlordCognitoId) {
      const landlord = await prisma.landlord.findUnique({
        where: { cognitoId: lease.property.landlordCognitoId },
      });
      if (landlord) {
        signerInfo = { name: landlord.name, email: landlord.email, phoneNumber: landlord.phoneNumber, agencyName: null };
      } else {
        signerInfo = { name: "Property Owner", email: "", phoneNumber: "", agencyName: null };
      }
    } else {
      signerInfo = { name: "Property Owner", email: "", phoneNumber: "", agencyName: null };
    }

    const pdfBuffer = await generateLeasePdf(
      lease as any,
      signerInfo as any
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
