import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getSavedSearches = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const searches = await prisma.savedSearch.findMany({
      where: { tenantCognitoId: cognitoId },
      orderBy: { createdAt: "desc" },
    });

    res.json(searches);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const createSavedSearch = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const { name, filters, isAlertEnabled } = req.body;

    const search = await prisma.savedSearch.create({
      data: {
        name,
        filters: filters || {},
        isAlertEnabled: isAlertEnabled || false,
        tenantCognitoId: cognitoId,
      },
    });

    res.status(201).json(search);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const deleteSavedSearch = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { id } = req.params;

    const search = await prisma.savedSearch.findUnique({ where: { id: Number(id) } });
    if (!search || search.tenantCognitoId !== cognitoId) {
      res.status(403).json({ message: "Access denied" });
      return;
    }

    await prisma.savedSearch.delete({ where: { id: Number(id) } });
    res.json({ message: "Search deleted" });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
