import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
    sendApplicationConfirmation,
    sendNewApplicationNotification,
    sendApplicationStatusUpdate,
} from "../lib/email";
import { emitToUser } from "../lib/socket";
import { initializeTransaction, verifyTransaction } from "../lib/paystack";
import { handleAppFeeSuccess } from "../lib/paymentHandlers";
import { tripleNotify } from "../lib/notifications";

export const listApplications = async (req: Request, res: Response): Promise<void> => {
    try {
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        if (!callerId || !callerRole) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        // Identity is derived from the auth token, never from query params.
        // Tenants see only their applications; managers/landlords see only
        // applications against properties they manage/own; admins see all.
        let whereClause: any = {};
        if (callerRole === "tenant") {
            whereClause = { tenantCognitoId: callerId };
        } else if (callerRole === "manager") {
            whereClause = { property: { managerCognitoId: callerId } };
        } else if (callerRole === "landlord") {
            whereClause = { property: { landlordCognitoId: callerId } };
        } else if (callerRole !== "admin") {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        const applications = await prisma.application.findMany({
            where: whereClause,
            include: {
                property: {
                    include: {
                        location: true,
                        manager: true
                    }
                },
                tenant: true
            }
        });

        function calculateNextPaymentDate(startDate: Date): Date {
            const today = new Date();
            const nextPaymentDate = new Date(startDate);

            while (nextPaymentDate <= today) {
                nextPaymentDate.setMonth(nextPaymentDate.getMonth() + 1);
            }

            return nextPaymentDate;
        }

        const formattedApplications = await Promise.all(
            applications.map(async (app) => {
                const lease = await prisma.lease.findFirst({
                    where: {
                        tenant: {
                            cognitoId: app.tenantCognitoId
                        },
                        propertyId: app.propertyId
                    },
                    orderBy: {
                        startDate: "desc"
                    }
                })

                return {
                    ...app,
                    property: {
                        ...app.property,
                        address: app.property.location.address
                    },
                    manager: app.property.manager,
                    lease: lease ? {...lease, nextPaymentDate: calculateNextPaymentDate(lease.startDate)} : null
                }
            })
        );

        res.json(formattedApplications);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving applications: ${error.message}` });
    }
};

export const createApplication = async (req: Request, res: Response): Promise<void> => {
    try {
        const {
            applicationDate,
            propertyId,
            name,
            email,
            phoneNumber,
            message,
            employmentStatus,
            employerName,
            monthlyIncome,
            maritalStatus,
            moveInDate,
            numberOfOccupants,
            hasPets,
            petDetails,
            currentAddress,
            preferredLeaseTerm,
            unitsRequested,
        } = req.body;

        // Identity is bound to the authenticated tenant, not accepted from body.
        const tenantCognitoId = req.user?.id;
        if (!tenantCognitoId || req.user?.role !== "tenant") {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        // New applications always start as Pending. Status transitions happen
        // only through the manager-controlled updateApplicationStatus flow.
        const status = "Pending";

        const property = await prisma.property.findUnique({
            where: {
                id: propertyId
            },
            include: {
                location: true,
                manager: true,
            }
        });

        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        if (property.status !== "Live") {
            res.status(400).json({ message: "This property is not currently accepting applications" });
            return;
        }

        // Check for existing application from same tenant on same property
        const existingApplication = await prisma.application.findFirst({
            where: {
                propertyId,
                tenantCognitoId,
            },
            orderBy: { applicationDate: "desc" },
        });

        if (existingApplication) {
            if (existingApplication.status === "Pending") {
                res.status(409).json({ message: "You already have a pending application for this property" });
                return;
            }
            if (existingApplication.status === "Approved") {
                res.status(409).json({ message: "You already have an approved application for this property" });
                return;
            }
            // Denied — check resubmission limit (max 3)
            if (existingApplication.status === "Denied" && existingApplication.resubmissionCount >= 3) {
                res.status(409).json({ message: "Maximum resubmission limit (3) reached for this property" });
                return;
            }
        }

        // Block if tenant already has an active/pending lease on this property
        const existingLease = await prisma.lease.findFirst({
            where: {
                propertyId,
                tenantCognitoId,
                leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
            },
        });
        if (existingLease) {
            res.status(409).json({ message: "You already have an active lease for this property" });
            return;
        }

        // Check unit availability — count leases + approved (reserved) applications
        const requestedUnits = Number(unitsRequested) || 1;
        const [leaseAgg, approvedAppAgg] = await Promise.all([
            prisma.lease.aggregate({
                where: {
                    propertyId,
                    endDate: { gte: new Date() },
                    leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
                },
                _sum: { unitsLeased: true },
            }),
            prisma.application.aggregate({
                where: { propertyId, status: "Approved", leaseId: null },
                _sum: { unitsRequested: true },
            }),
        ]);
        const occupiedUnits =
            (leaseAgg._sum.unitsLeased || 0) +
            (approvedAppAgg._sum.unitsRequested || 0);
        const availableUnits = property.totalUnits - occupiedUnits;
        if (availableUnits <= 0) {
            res.status(409).json({ message: "This property is fully booked" });
            return;
        }
        if (requestedUnits > availableUnits) {
            res.status(409).json({
                message: `Only ${availableUnits} unit(s) available. You requested ${requestedUnits}.`,
                availableUnits,
            });
            return;
        }

        // Create application only — lease is created when approved
        const newApplication = await prisma.application.create({
            data: {
                applicationDate: new Date(applicationDate),
                status,
                name,
                email,
                phoneNumber,
                message,
                employmentStatus,
                employerName,
                monthlyIncome,
                maritalStatus,
                moveInDate: moveInDate ? new Date(moveInDate) : undefined,
                numberOfOccupants,
                hasPets,
                petDetails,
                currentAddress,
                preferredLeaseTerm,
                unitsRequested: requestedUnits,
                property: {
                    connect: {
                        id: propertyId
                    }
                },
                tenant: {
                    connect: {
                        cognitoId: tenantCognitoId
                    }
                }
            },
            include: {
                property: true,
                tenant: true
            }
        });

        // Triple-notify tenant: application submitted
        const propertyAddress = `${property.location.address}, ${property.location.city}`;
        await tripleNotify({
            userCognitoId: tenantCognitoId,
            userType: "tenant",
            type: "ApplicationUpdate",
            title: "Application Submitted",
            message: `Your application for "${property.name}" has been submitted.`,
            metadata: { applicationId: newApplication.id, propertyName: property.name },
            socketEvent: "application_submitted",
            socketData: { applicationId: newApplication.id, propertyName: property.name },
            emailFn: () =>
                sendApplicationConfirmation({
                    tenantEmail: email,
                    tenantName: name,
                    propertyName: property.name,
                    propertyAddress,
                }),
        });

        // Triple-notify property owner (manager or self-managing landlord): new application
        let ownerCognitoId = property.managerCognitoId;
        let ownerType: "manager" | "landlord" = "manager";
        let ownerEmail: string | null = property.manager?.email || null;
        let ownerName: string | null = property.manager?.name || null;

        if (!property.manager && property.landlordCognitoId) {
            const landlord = await prisma.landlord.findUnique({
                where: { cognitoId: property.landlordCognitoId },
                select: { cognitoId: true, name: true, email: true },
            });
            if (landlord) {
                ownerCognitoId = landlord.cognitoId;
                ownerType = "landlord";
                ownerEmail = landlord.email;
                ownerName = landlord.name;
            }
        }

        await tripleNotify({
            userCognitoId: ownerCognitoId,
            userType: ownerType,
            type: "ApplicationUpdate",
            title: "New Application",
            message: `${name} submitted an application for "${property.name}".`,
            metadata: { applicationId: newApplication.id, tenantName: name, propertyName: property.name },
            socketEvent: "new_application",
            socketData: { applicationId: newApplication.id, tenantName: name, propertyName: property.name },
            emailFn: ownerEmail
                ? () =>
                    sendNewApplicationNotification({
                        managerEmail: ownerEmail!,
                        managerName: ownerName || "",
                        tenantName: name,
                        propertyName: property.name,
                    })
                : undefined,
        });

        res.status(201).json(newApplication);
    } catch (error: any) {
        res.status(500).json({ message: `Error creating application: ${error.message}` });
    }
};

export const updateApplication = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const {
            name, email, phoneNumber, message,
            employmentStatus, employerName, monthlyIncome, maritalStatus,
            moveInDate, numberOfOccupants, hasPets, petDetails,
            currentAddress, preferredLeaseTerm,
        } = req.body;

        const callerId = req.user?.id;
        if (!callerId) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const application = await prisma.application.findUnique({
            where: { id: Number(id) },
        });

        if (!application) {
            res.status(404).json({ message: "Application not found" });
            return;
        }

        // Ownership: only the applicant can edit their own application.
        if (application.tenantCognitoId !== callerId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        // Only allow editing if Pending and not yet viewed by manager
        if (application.status !== "Pending") {
            res.status(403).json({ message: "Cannot edit an application that is no longer pending" });
            return;
        }

        if (application.viewedAt) {
            res.status(403).json({ message: "Cannot edit an application that has already been viewed by the agent" });
            return;
        }

        const updatedApplication = await prisma.application.update({
            where: { id: Number(id) },
            data: {
                name, email, phoneNumber, message,
                employmentStatus, employerName, monthlyIncome, maritalStatus,
                moveInDate: moveInDate ? new Date(moveInDate) : undefined,
                numberOfOccupants, hasPets, petDetails,
                currentAddress, preferredLeaseTerm,
            },
            include: { property: true, tenant: true },
        });

        res.json(updatedApplication);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating application: ${error.message}` });
    }
};

export const withdrawApplication = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const callerId = req.user?.id;
        if (!callerId) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const application = await prisma.application.findUnique({
            where: { id: Number(id) },
        });

        if (!application) {
            res.status(404).json({ message: "Application not found" });
            return;
        }

        if (application.tenantCognitoId !== callerId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        if (application.status !== "Pending") {
            res.status(403).json({ message: "Can only withdraw pending applications" });
            return;
        }

        await prisma.application.delete({
            where: { id: Number(id) },
        });

        res.json({ message: "Application withdrawn successfully" });
    } catch (error: any) {
        res.status(500).json({ message: `Error withdrawing application: ${error.message}` });
    }
};

export const resubmitApplication = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const {
            name, email, phoneNumber, message,
            employmentStatus, employerName, monthlyIncome, maritalStatus,
            moveInDate, numberOfOccupants, hasPets, petDetails,
            currentAddress, preferredLeaseTerm, unitsRequested,
        } = req.body;

        const callerId = req.user?.id;
        if (!callerId) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const application = await prisma.application.findUnique({
            where: { id: Number(id) },
            include: { property: true },
        });

        if (!application) {
            res.status(404).json({ message: "Application not found" });
            return;
        }

        if (application.tenantCognitoId !== callerId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        if (application.status !== "Denied") {
            res.status(403).json({ message: "Only denied applications can be resubmitted" });
            return;
        }

        if (application.resubmissionCount >= 3) {
            res.status(409).json({ message: "Maximum resubmission limit (3) reached" });
            return;
        }

        const updatedApplication = await prisma.application.update({
            where: { id: Number(id) },
            data: {
                status: "Pending",
                rejectionReason: null,
                viewedAt: null,
                resubmissionCount: { increment: 1 },
                name, email, phoneNumber, message,
                employmentStatus, employerName, monthlyIncome, maritalStatus,
                moveInDate: moveInDate ? new Date(moveInDate) : undefined,
                numberOfOccupants, hasPets, petDetails,
                currentAddress, preferredLeaseTerm,
                unitsRequested: Number(unitsRequested) || 1,
                applicationDate: new Date(),
            },
            include: { property: true, tenant: true },
        });

        // Notify manager of resubmission
        emitToUser(application.property.managerCognitoId, "application_resubmitted", {
            applicationId: updatedApplication.id,
            tenantName: name || application.name,
            propertyName: application.property.name,
        });

        res.json(updatedApplication);
    } catch (error: any) {
        res.status(500).json({ message: `Error resubmitting application: ${error.message}` });
    }
};

export const updateApplicationStatus = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const { status, rejectionReason } = req.body;

        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        if (!callerId || !callerRole) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const application = await prisma.application.findUnique({
            where: {
                id: Number(id)
            },
            include: {
                property: true,
                tenant: true
            }
        });

        if (!application) {
            res.status(404).json({ message: "Application not found" });
            return;
        };

        // Only the property's assigned manager, its landlord, or an admin can
        // decide on an application.
        const isManager = application.property.managerCognitoId === callerId;
        const isLandlord = application.property.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isManager && !isLandlord) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        // Mark as viewed if not already
        if (!application.viewedAt) {
            await prisma.application.update({
                where: { id: Number(id) },
                data: { viewedAt: new Date() },
            });
        }

        if (status === "Approved") {
            const unitsNeeded = application.unitsRequested || 1;
            const propertyId = application.propertyId;
            const totalUnits = application.property.totalUnits;

            // Transactional approval: lock-equivalent recheck, then auto-reject conflicts.
            let autoRejectedIds: number[] = [];
            try {
                await prisma.$transaction(async (tx) => {
                    // Re-fetch authoritative occupancy inside the transaction
                    const [leaseAgg, approvedAppAgg] = await Promise.all([
                        tx.lease.aggregate({
                            where: {
                                propertyId,
                                endDate: { gte: new Date() },
                                leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
                            },
                            _sum: { unitsLeased: true },
                        }),
                        tx.application.aggregate({
                            where: {
                                propertyId,
                                status: "Approved",
                                leaseId: null,
                                id: { not: Number(id) },
                            },
                            _sum: { unitsRequested: true },
                        }),
                    ]);
                    const occupiedUnits =
                        (leaseAgg._sum.unitsLeased || 0) +
                        (approvedAppAgg._sum.unitsRequested || 0);
                    const availableUnits = totalUnits - occupiedUnits;

                    if (unitsNeeded > availableUnits) {
                        throw new Error(
                            `Only ${availableUnits} unit(s) available. This application requires ${unitsNeeded}.`
                        );
                    }

                    // Assign unit numbers for multi-unit properties
                    let unitNumber: string | null = null;
                    if (totalUnits > 1) {
                        const startUnit = occupiedUnits + 1;
                        const unitNumbers = Array.from(
                            { length: unitsNeeded },
                            (_, i) => `Unit ${startUnit + i}`
                        );
                        unitNumber = req.body.unitNumber || unitNumbers.join(",");
                    }

                    // Approve this application
                    await tx.application.update({
                        where: { id: Number(id) },
                        data: { status: "Approved", unitNumber },
                    });

                    // If this approval consumes the last available unit(s),
                    // auto-reject all OTHER pending applications for this property.
                    const remaining = availableUnits - unitsNeeded;
                    if (remaining <= 0) {
                        const conflicting = await tx.application.findMany({
                            where: {
                                propertyId,
                                status: "Pending",
                                id: { not: Number(id) },
                            },
                            select: { id: true, tenantCognitoId: true },
                        });
                        if (conflicting.length > 0) {
                            await tx.application.updateMany({
                                where: { id: { in: conflicting.map((c) => c.id) } },
                                data: {
                                    status: "Denied",
                                    rejectionReason:
                                        "This property is no longer available — another applicant was approved.",
                                },
                            });
                            autoRejectedIds = conflicting.map((c) => c.id);
                        }
                    }
                });
            } catch (txErr: any) {
                res.status(409).json({ message: txErr.message || "Failed to approve application" });
                return;
            }

            // Notify auto-rejected tenants outside the transaction
            if (autoRejectedIds.length > 0) {
                const rejectedApps = await prisma.application.findMany({
                    where: { id: { in: autoRejectedIds } },
                    include: { property: true, tenant: true },
                });
                for (const ra of rejectedApps) {
                    await tripleNotify({
                        userCognitoId: ra.tenantCognitoId,
                        userType: "tenant",
                        type: "ApplicationUpdate",
                        title: "Application Denied",
                        message: `Your application for "${ra.property.name}" was not approved — the property is no longer available.`,
                        metadata: { applicationId: ra.id, propertyName: ra.property.name, status: "Denied" },
                        socketEvent: "application_status",
                        socketData: { applicationId: ra.id, propertyName: ra.property.name, status: "Denied" },
                        emailFn: () =>
                            sendApplicationStatusUpdate({
                                tenantEmail: ra.tenant.email,
                                tenantName: ra.tenant.name,
                                propertyName: ra.property.name,
                                status: "Denied",
                            }),
                    });
                }
            }
        } else if (status === "Denied") {
            // Deny with reason
            await prisma.application.update({
                where: { id: Number(id) },
                data: { status, rejectionReason: rejectionReason || null },
            });
        } else {
            // Other status updates
            await prisma.application.update({
                where: { id: Number(id) },
                data: { status },
            });
        }

        // Triple-notify tenant of status change
        if (status === "Approved" || status === "Denied") {
            await tripleNotify({
                userCognitoId: application.tenantCognitoId,
                userType: "tenant",
                type: "ApplicationUpdate",
                title: `Application ${status}`,
                message: `Your application for "${application.property.name}" has been ${status.toLowerCase()}.`,
                metadata: { applicationId: application.id, propertyName: application.property.name, status },
                socketEvent: "application_status",
                socketData: { applicationId: application.id, propertyName: application.property.name, status },
                emailFn: () =>
                    sendApplicationStatusUpdate({
                        tenantEmail: application.tenant.email,
                        tenantName: application.tenant.name,
                        propertyName: application.property.name,
                        status,
                    }),
            });
        }

        // Respond with the updated application details
        const updatedApplication = await prisma.application.findUnique({
            where: {
                id: Number(id)
            },
            include: {
                tenant: true,
                property: true,
                lease: true
            }
        });

        res.json(updatedApplication);
    } catch (error: any) {
        res.status(500).json({ message: `Error updating application status: ${error.message}` });
    }
};

/**
 * POST /applications/:id/pay-fee — Auth (tenant)
 * Initiates Paystack payment for the application fee after approval.
 */
export const payApplicationFee = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const callerId = req.user?.id;
        if (!callerId) { res.status(401).json({ message: "Unauthorized" }); return; }

        const application = await prisma.application.findUnique({
            where: { id: Number(id) },
            include: { property: true, tenant: true },
        });

        if (!application) { res.status(404).json({ message: "Application not found" }); return; }
        if (application.tenantCognitoId !== callerId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }
        if (application.status !== "Approved") { res.status(400).json({ message: "Application must be approved before paying fee" }); return; }
        if (application.applicationFeePaid) { res.status(400).json({ message: "Application fee already paid" }); return; }

        const reference = `APPFEE-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const callbackUrl = `${process.env.CLIENT_URL}/tenants/applications?verify_fee=${reference}&app_id=${id}`;

        const paystackResponse = await initializeTransaction({
            email: application.tenant.email,
            amount: application.property.applicationFee,
            reference,
            callback_url: callbackUrl,
            metadata: { applicationId: application.id, type: "application_fee" },
        });

        // Store reference on application
        await prisma.application.update({
            where: { id: Number(id) },
            data: { applicationFeeRef: reference },
        });

        res.json({
            authorization_url: paystackResponse.data.authorization_url,
            reference: paystackResponse.data.reference,
        });
    } catch (error: any) {
        res.status(500).json({ message: `Error initiating fee payment: ${error.message}` });
    }
};

/**
 * GET /applications/verify-fee — Auth (tenant)
 * Verifies the application fee payment and creates the lease.
 */
export const verifyApplicationFee = async (req: Request, res: Response): Promise<void> => {
    try {
        const { reference } = req.query;
        if (!reference) { res.status(400).json({ message: "Reference required" }); return; }

        const callerId = req.user?.id;
        if (!callerId) { res.status(401).json({ message: "Unauthorized" }); return; }

        const paystackResult = await verifyTransaction(reference as string);
        if (paystackResult.data.status !== "success") {
            res.status(400).json({ message: "Payment not successful" });
            return;
        }

        const application = await prisma.application.findFirst({
            where: { applicationFeeRef: reference as string },
        });

        if (!application) { res.status(404).json({ message: "Application not found" }); return; }
        if (application.tenantCognitoId !== callerId) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        const result = await handleAppFeeSuccess(application.id);
        if (result.alreadyProcessed) {
            res.json({ message: "Already processed", invoiceId: result.invoiceId });
            return;
        }

        res.json({ message: "Fee paid, move-in invoice generated", invoiceId: result.invoiceId });
    } catch (error: any) {
        res.status(500).json({ message: `Error verifying fee: ${error.message}` });
    }
};
