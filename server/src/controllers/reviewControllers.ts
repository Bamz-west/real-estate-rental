import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getPropertyReviews = async (req: Request, res: Response): Promise<void> => {
  try {
    const { propertyId } = req.params;

    const reviews = await prisma.review.findMany({
      where: { propertyId: Number(propertyId) },
      include: {
        tenant: {
          select: { name: true, cognitoId: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(reviews);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching reviews: ${error.message}` });
  }
};

export const createReview = async (req: Request, res: Response): Promise<void> => {
  try {
    const { propertyId } = req.params;
    const { rating, comment } = req.body;
    const tenantCognitoId = req.user?.id;

    if (!tenantCognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    if (rating < 1 || rating > 5) {
      res.status(400).json({ message: "Rating must be between 1 and 5" });
      return;
    }

    // Verify the tenant has/had a lease on this property
    const lease = await prisma.lease.findFirst({
      where: {
        propertyId: Number(propertyId),
        tenantCognitoId,
      },
    });

    if (!lease) {
      res.status(403).json({ message: "You can only review properties you have rented" });
      return;
    }

    // Check for existing review (unique constraint: propertyId + tenantCognitoId)
    const existingReview = await prisma.review.findUnique({
      where: {
        propertyId_tenantCognitoId: {
          propertyId: Number(propertyId),
          tenantCognitoId,
        },
      },
    });

    if (existingReview) {
      res.status(409).json({ message: "You have already reviewed this property" });
      return;
    }

    // Create review and update property averages in a transaction
    const review = await prisma.$transaction(async (tx) => {
      const newReview = await tx.review.create({
        data: {
          rating,
          comment: comment || null,
          propertyId: Number(propertyId),
          tenantCognitoId,
        },
        include: {
          tenant: {
            select: { name: true, cognitoId: true },
          },
        },
      });

      // Recalculate averages
      const aggregation = await tx.review.aggregate({
        where: { propertyId: Number(propertyId) },
        _avg: { rating: true },
        _count: { rating: true },
      });

      await tx.property.update({
        where: { id: Number(propertyId) },
        data: {
          averageRating: aggregation._avg.rating || 0,
          numberOfReviews: aggregation._count.rating,
        },
      });

      return newReview;
    });

    res.status(201).json(review);
  } catch (error: any) {
    res.status(500).json({ message: `Error creating review: ${error.message}` });
  }
};

export const updateReview = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { rating, comment } = req.body;
    const tenantCognitoId = req.user?.id;

    const existingReview = await prisma.review.findUnique({
      where: { id: Number(id) },
    });

    if (!existingReview) {
      res.status(404).json({ message: "Review not found" });
      return;
    }

    if (existingReview.tenantCognitoId !== tenantCognitoId) {
      res.status(403).json({ message: "You can only edit your own reviews" });
      return;
    }

    const review = await prisma.$transaction(async (tx) => {
      const updated = await tx.review.update({
        where: { id: Number(id) },
        data: {
          ...(rating !== undefined && { rating }),
          ...(comment !== undefined && { comment }),
        },
        include: {
          tenant: {
            select: { name: true, cognitoId: true },
          },
        },
      });

      // Recalculate averages
      const aggregation = await tx.review.aggregate({
        where: { propertyId: existingReview.propertyId },
        _avg: { rating: true },
        _count: { rating: true },
      });

      await tx.property.update({
        where: { id: existingReview.propertyId },
        data: {
          averageRating: aggregation._avg.rating || 0,
          numberOfReviews: aggregation._count.rating,
        },
      });

      return updated;
    });

    res.json(review);
  } catch (error: any) {
    res.status(500).json({ message: `Error updating review: ${error.message}` });
  }
};

export const deleteReview = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const tenantCognitoId = req.user?.id;

    const review = await prisma.review.findUnique({
      where: { id: Number(id) },
    });

    if (!review) {
      res.status(404).json({ message: "Review not found" });
      return;
    }

    if (review.tenantCognitoId !== tenantCognitoId) {
      res.status(403).json({ message: "You can only delete your own reviews" });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id: Number(id) } });

      const aggregation = await tx.review.aggregate({
        where: { propertyId: review.propertyId },
        _avg: { rating: true },
        _count: { rating: true },
      });

      await tx.property.update({
        where: { id: review.propertyId },
        data: {
          averageRating: aggregation._avg.rating || 0,
          numberOfReviews: aggregation._count.rating,
        },
      });
    });

    res.json({ message: "Review deleted successfully" });
  } catch (error: any) {
    res.status(500).json({ message: `Error deleting review: ${error.message}` });
  }
};
