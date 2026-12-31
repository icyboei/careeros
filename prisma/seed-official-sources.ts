import "dotenv/config";
import { runDiscoveryPipeline } from "../src/lib/intelligence/orchestrator";
import { prisma } from "../src/lib/prisma";

const OFFICIAL_PORTAL_SEEDS = [
  {
    name: "UPSC Active Examinations",
    officialUrl: "https://upsc.gov.in/examinations/active-exams",
    organisation: "Union Public Service Commission (UPSC)",
    countryCode: "IN",
    categorySlug: "government-exams",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
  {
    name: "SSC CGL 2026 Official Notice",
    officialUrl:
      "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf",
    organisation: "Staff Selection Commission (SSC)",
    countryCode: "IN",
    categorySlug: "government-exams",
    sourceType: "OFFICIAL_PDF_NOTICE" as const,
  },
  {
    name: "NTA Notice Board",
    officialUrl: "https://www.nta.ac.in/NoticeBoard",
    organisation: "National Testing Agency (NTA)",
    countryCode: "IN",
    categorySlug: "university-admissions",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
  {
    name: "IBPS Official Portal",
    officialUrl: "https://www.ibps.in",
    organisation: "Institute of Banking Personnel Selection (IBPS)",
    countryCode: "IN",
    categorySlug: "government-exams",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
  {
    name: "National Scholarship Portal",
    officialUrl: "https://scholarships.gov.in",
    organisation: "Ministry of Electronics & IT / NSP",
    countryCode: "IN",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
  {
    name: "DST INSPIRE Programme",
    officialUrl: "https://online-inspire.gov.in",
    organisation: "Department of Science & Technology (DST)",
    countryCode: "IN",
    categorySlug: "fellowships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
  {
    name: "Smart India Hackathon",
    officialUrl: "https://www.sih.gov.in",
    organisation: "Ministry of Education Innovation Cell",
    countryCode: "IN",
    categorySlug: "entrepreneurship",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
  {
    name: "MyGov Innovate India Competitions",
    officialUrl: "https://innovateindia.mygov.in",
    organisation: "MyGov India",
    countryCode: "IN",
    categorySlug: "entrepreneurship",
    sourceType: "OFFICIAL_WEBPAGE" as const,
  },
];

async function main() {
  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true, email: true },
  });
  if (!admin) {
    throw new Error("No ADMIN user found. Run `npm run seed:admin` first.");
  }

  const categories = await prisma.category.findMany();
  const catBySlug = new Map(categories.map((c) => [c.slug, c.id]));

  for (const item of OFFICIAL_PORTAL_SEEDS) {
    const categoryId = catBySlug.get(item.categorySlug);
    if (!categoryId) continue;

    await prisma.sourceRegistry.upsert({
      where: { officialUrl: item.officialUrl },
      create: {
        name: item.name,
        officialUrl: item.officialUrl,
        organisation: item.organisation,
        countryCode: item.countryCode,
        categoryId,
        sourceType: item.sourceType,
        monitoringFrequencyMinutes: 1440,
        isActive: true,
      },
      update: {
        isActive: true,
        nextRetryAt: null,
      },
    });
  }

  console.log(
    `Registered ${OFFICIAL_PORTAL_SEEDS.length} official portals. Running discovery pipeline...`,
  );

  const run = await runDiscoveryPipeline({
    adminUserId: admin.id,
    triggerType: "MANUAL",
    autoPublishVerified: false, // Keep newly discovered portal pages in NEEDS_REVIEW / VERIFIED unless admin approves
  });

  console.log("Discovery run status:", run.status);
  console.log("Summary:", run.summary);

  const checkLogs = await prisma.sourceCheckLog.findMany({
    where: { agentRunId: run.id },
    include: { sourceRegistry: { select: { name: true, officialUrl: true } } },
  });

  for (const log of checkLogs) {
    console.log(
      `- ${log.sourceRegistry.name}: ${log.status} (discovered: ${log.discoveredUrlsCount})${log.errorMessage ? ` — ${log.errorMessage}` : ""}`,
    );
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
