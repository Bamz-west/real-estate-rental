import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { wktToGeoJSON } from "@terraformer/wkt";

const prisma = new PrismaClient();

export const getManager = async (req: Request, res: Response): Promise<void> => {

    try {
        const { cognitoId } = req.params;

        const manager = await prisma.manager.findUnique({
            where: { cognitoId }
        });

        if (manager) {
            res.json(manager);
        } else {
            res.status(404).json({ message: "Manager not found" });
        }

    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving manager: ${error.message}` });
    }
};

export const createManager = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId, name, email, phoneNumber } = req.body;

        // Check if Manager already exists
        const existingManager = await prisma.manager.findUnique({
            where: { cognitoId }
        });

        if (existingManager) {
            res.status(400).json({ message: "Manager already exists" });
            return;
        }

        // Create new manager
        const newManager = await prisma.manager.create({
            data: {
                cognitoId,
                name,
                email,
                phoneNumber
            }
        });

        res.status(201).json(newManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error creating manager: ${error.message}` });
    }
};

export const updateManager = async (req: Request, res: Response): Promise<void> => {
    try {
        const { name, email, phoneNumber } = req.body;
        const { cognitoId } = req.params;

        // Update Manager
        const updatedManager = await prisma.manager.update({
            where: { cognitoId },
            data: {
                name,
                email,
                phoneNumber
            }
        });

        res.json(updatedManager);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating manager: ${error.message}` });
    }
};

export const getManagerProperties = async (req: Request, res: Response): Promise<void> => {
    try {
        const { cognitoId } = req.params;

        const properties = await prisma.property.findMany({
            where: {
                managerCognitoId: cognitoId
            },
            include: {
                location: true
            }
        })

        const propertiesWithFormattedLocation = await Promise.all(
            properties.map(async (property) => {
                const coordinates: { coordinates: string }[] = await prisma.$queryRaw`SELECT ST_asText(coordinates) as coordinates from "Location" where id = ${property.location.id}`;

                // Changing the format of the coordinates
                const geoJSON: any = wktToGeoJSON(coordinates[0]?.coordinates || "");
                const longitude = geoJSON.coordinates[0];
                const latitude = geoJSON.coordinates[1];

                return {
                    ...property,
                    location: { // We are adding the coordinates to the property becos it is saved in a different format
                        ...property.location,
                        coordinates: {
                            longitude,
                            latitude
                        }
                    }
                }
            })
        )

        res.json(propertiesWithFormattedLocation);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving manager's properties: ${error.message}` });
    }
}