import { PrismaClient, Prisma } from "@prisma/client";
import fs from "fs";
import path from "path";

const prisma = new PrismaClient();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toPascalCase(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function toCamelCase(str: string): string {
  return str.charAt(0).toLowerCase() + str.slice(1);
}

async function insertLocationData(locations: any[]) {
  for (const location of locations) {
    const { id, country, city, state, address, postalCode, coordinates } = location;
    try {
      await prisma.$executeRaw`
        INSERT INTO "Location" ("id", "country", "city", "state", "address", "postalCode", "coordinates")
        VALUES (${id}, ${country}, ${city}, ${state}, ${address}, ${postalCode}, ST_GeomFromText(${coordinates}, 4326));
      `;
      console.log(`Inserted location for ${address}`);
    } catch (error) {
      console.error(`Error inserting location for ${address}:`, error);
    }
  }
}

async function resetSequence(modelName: string) {
  const quotedModelName = `"${toPascalCase(modelName)}"`;
  const modelNameCamel = toCamelCase(modelName);

  try {
    const maxIdResult = await (prisma[modelNameCamel as keyof PrismaClient] as any).findMany({
      select: { id: true },
      orderBy: { id: "desc" },
      take: 1,
    });

    if (maxIdResult.length === 0) return;

    const nextId = maxIdResult[0].id + 1;
    await prisma.$executeRaw(
      Prisma.raw(`SELECT setval(pg_get_serial_sequence('${quotedModelName}', 'id'), coalesce(max(id)+1, ${nextId}), false) FROM ${quotedModelName};`)
    );
    console.log(`Reset sequence for ${modelName} to ${nextId}`);
  } catch {
    // Some models (like Notification) may not have id sequences to reset
  }
}

// Models that have an id field for sequence reset
const modelsWithId = [
  "Location", "Manager", "Landlord", "Property", "Tenant", "Lease", "Application",
  "Payment", "Review", "Report", "Conversation", "Message",
  "MaintenanceRequest", "Notification", "Subscription",
  "PlatformSetting", "PropertyPayoutConfig"
];

async function deleteAllData() {
  // Delete in reverse dependency order.
  //
  // Admin accounts and everything tied to them are deliberately NOT cleared:
  // admin, adminAction, adminInvitation, adminSession, fourEyesApproval,
  // userMfa, mfaVerification and auditLog (a hash chain). Admins are real
  // Supabase users created by scripts/bootstrap-super-admin.ts, so re-running
  // the seed must never delete them or their MFA enrollment.
  const deleteOrder = [
    "revenueLedger",
    "depositClaim", "propertyPayoutConfig",
    "payout", "moveInInvoice", "escrowHold", "paymentSplit", "payoutAccount",
    "refund", "subscription", "verificationAppeal", "savedSearch", "propertyView",
    "notification", "maintenanceRequest", "message", "conversation",
    "review", "report",
    "booking", "payment", "application", "lease",
    "ownershipVerification",
    "property", "tenant", "landlord", "manager", "location",
    "platformSetting", "emailSuppression",
  ];

  // First disconnect many-to-many relations
  try {
    await prisma.$executeRaw`UPDATE "Tenant" SET "id" = "id"`; // no-op to ensure connection
    // Clear the _TenantFavorites and _TenantProperties join tables
    await prisma.$executeRaw`DELETE FROM "_TenantFavorites"`;
    await prisma.$executeRaw`DELETE FROM "_TenantProperties"`;
    console.log("Cleared many-to-many relations");
  } catch (error) {
    console.error("Error clearing many-to-many:", error);
  }

  for (const modelName of deleteOrder) {
    const model = (prisma as any)[modelName];
    if (!model) continue;
    try {
      await model.deleteMany({});
      console.log(`Cleared ${modelName}`);
    } catch (error) {
      console.error(`Error clearing ${modelName}:`, error);
    }
  }
}

async function main() {
  const dataDirectory = path.join(__dirname, "seedData");

  // Ordered by dependencies
  const orderedFileNames = [
    "location.json",
    "manager.json",
    "landlord.json",
    "property.json",
    "tenant.json",
    "lease.json",
    "application.json",
    "payment.json",
    "review.json",
    "report.json",
    "conversation.json",
    "message.json",
    "notification.json",
    "maintenanceRequest.json",
    "platformSetting.json",
    "propertyPayoutConfig.json",
  ];

  console.log("🧹 Clearing existing data...");
  await deleteAllData();

  console.log("\n🌱 Seeding data...");
  for (const fileName of orderedFileNames) {
    const filePath = path.join(dataDirectory, fileName);
    if (!fs.existsSync(filePath)) {
      console.log(`Skipping ${fileName} (file not found)`);
      continue;
    }

    const jsonData = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    const modelName = toPascalCase(path.basename(fileName, path.extname(fileName)));
    const modelNameCamel = toCamelCase(modelName);

    if (modelName === "Location") {
      await insertLocationData(jsonData);
    } else {
      const model = (prisma as any)[modelNameCamel];
      if (!model) {
        console.error(`Model ${modelName} not found`);
        continue;
      }
      try {
        for (const item of jsonData) {
          await model.create({ data: item });
        }
        console.log(`✅ Seeded ${modelName} (${jsonData.length} records)`);
      } catch (error) {
        console.error(`❌ Error seeding ${modelName}:`, error);
      }
    }

    // Reset sequence for models with auto-increment IDs
    if (modelsWithId.includes(modelName)) {
      await resetSequence(modelName);
    }

    await sleep(500);
  }

  // Ensure the Havyn managing-agent Manager exists (it manages all landlord
  // properties). Mirrors lib/havynAgent.ts HAVYN_AGENT_PROFILE.
  console.log("\n🏢 Ensuring Havyn managing-agent record...");
  await prisma.manager.upsert({
    where: { authId: process.env.HAVYN_AGENT_AUTH_ID || "HAVYN_AGENT" },
    update: {},
    create: {
      authId: process.env.HAVYN_AGENT_AUTH_ID || "HAVYN_AGENT",
      name: "Havyn Property Management",
      email: process.env.HAVYN_AGENT_EMAIL || "agency@havyn.ng",
      phoneNumber: process.env.HAVYN_AGENT_PHONE || "+2340000000000",
      agencyName: "Havyn",
      isVerified: true,
      verifiedAt: new Date(),
      verificationStatus: "approved",
    },
  });

  // Seed Free subscriptions for all managers
  console.log("\n📋 Seeding Free subscriptions for managers...");
  const managers = await prisma.manager.findMany({ select: { authId: true } });
  const farFuture = new Date("2099-12-31");
  for (const mgr of managers) {
    await prisma.subscription.create({
      data: {
        managerAuthId: mgr.authId,
        plan: "Free",
        status: "Active",
        startDate: new Date(),
        endDate: farFuture,
      },
    });
  }
  console.log(`✅ Created Free subscriptions for ${managers.length} managers`);

  console.log("\n✨ Seed complete!");
}

main()
  .catch((e) => console.error(e))
  .finally(async () => await prisma.$disconnect());
