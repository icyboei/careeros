import "dotenv/config";
import { APP_CONFIG } from "../src/config/app";
import { prisma } from "../src/lib/prisma";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to run TEST DATA seed script in production (NODE_ENV=production).",
    );
  }

  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true, email: true },
  });

  if (!admin) {
    throw new Error(
      "No ADMIN user found. Run `npm run seed:admin` before seeding TEST DATA.",
    );
  }

  const categories = await prisma.category.findMany({
    where: { isActive: true },
  });

  const examCategory = categories.find((c) => c.slug === "government-exams");
  const scholarshipCategory = categories.find((c) => c.slug === "scholarships");

  if (!examCategory || !scholarshipCategory) {
    throw new Error(
      "Default categories missing. Run `npm run db:migrate:deploy` first.",
    );
  }

  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  await prisma.opportunity.createMany({
    data: [
      {
        title: "TEST DATA: Sample Government Examination",
        organisation: "TEST DATA Organisation",
        countryCode: APP_CONFIG.defaultCountryCode,
        categoryId: examCategory.id,
        description:
          "TEST DATA ONLY — For local development and UI verification. Not a real examination.",
        officialSourceUrl: "https://example.gov.in/test-exam",
        applicationOpenDate: now,
        applicationDeadline: nextMonth,
        fee: "₹100 (TEST DATA)",
        status: "PUBLISHED",
        lastVerifiedAt: now,
        verifiedByAdminId: admin.id,
        createdByAdminId: admin.id,
        isTestData: true,
      },
      {
        title: "TEST DATA: Sample Closed Scholarship",
        organisation: "TEST DATA Scholarship Board",
        countryCode: APP_CONFIG.defaultCountryCode,
        categoryId: scholarshipCategory.id,
        description:
          "TEST DATA ONLY — Demonstrates a closed opportunity past its deadline.",
        officialSourceUrl: "https://example.gov.in/test-scholarship",
        applicationOpenDate: null,
        applicationDeadline: lastWeek,
        fee: null,
        status: "PUBLISHED",
        lastVerifiedAt: now,
        verifiedByAdminId: admin.id,
        createdByAdminId: admin.id,
        isTestData: true,
      },
    ],
  });

  console.log(`Seeded 2 TEST DATA opportunities using admin ${admin.email}.`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Seed failed.";
    console.error(`Error: ${message}`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
