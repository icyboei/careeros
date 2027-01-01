import "dotenv/config";
import { runDiscoveryPipeline } from "../src/lib/intelligence/orchestrator";
import { prisma } from "../src/lib/prisma";

const ADDITIONAL_CATEGORIES = [
  {
    slug: "research",
    name: "Research Opportunities & Labs",
    description: "Research programmes, JRF/SRF positions, and academic labs.",
    defaultAdapterId: "scholarship",
  },
  {
    slug: "international-exams",
    name: "International Examinations",
    description: "Global admission, language, and professional examinations.",
    defaultAdapterId: "universal-core",
  },
  {
    slug: "teaching-defence-police",
    name: "Teaching, Defence & Police Recruitment",
    description: "Public teaching eligibility tests, defence, and police recruitment.",
    defaultAdapterId: "gov-exam-in",
  },
];

const OFFICIAL_PORTAL_SEEDS = [
  {
    name: "UPSC Active Examinations",
    officialUrl: "https://upsc.gov.in/examinations/active-exams",
    organisation: "Union Public Service Commission (UPSC)",
    countryCode: "IN",
    categorySlug: "government-exams",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "SSC CGL 2026 Official Notice",
    officialUrl:
      "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf",
    organisation: "Staff Selection Commission (SSC)",
    countryCode: "IN",
    categorySlug: "government-exams",
    sourceType: "OFFICIAL_PDF_NOTICE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "NTA Notice Board",
    officialUrl: "https://www.nta.ac.in/NoticeBoard",
    organisation: "National Testing Agency (NTA)",
    countryCode: "IN",
    categorySlug: "university-admissions",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "IBPS Official Portal",
    officialUrl: "https://www.ibps.in",
    organisation: "Institute of Banking Personnel Selection (IBPS)",
    countryCode: "IN",
    categorySlug: "government-exams",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "National Scholarship Portal",
    officialUrl: "https://scholarships.gov.in",
    organisation: "Ministry of Electronics & IT / NSP",
    countryCode: "IN",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "DST INSPIRE Programme",
    officialUrl: "https://online-inspire.gov.in",
    organisation: "Department of Science & Technology (DST)",
    countryCode: "IN",
    categorySlug: "fellowships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Smart India Hackathon",
    officialUrl: "https://www.sih.gov.in",
    organisation: "Ministry of Education Innovation Cell",
    countryCode: "IN",
    categorySlug: "entrepreneurship",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "MyGov Innovate India Competitions",
    officialUrl: "https://innovateindia.mygov.in",
    organisation: "MyGov India",
    countryCode: "IN",
    categorySlug: "entrepreneurship",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "AICTE National Internship Portal",
    officialUrl: "https://internship.aicte-india.org",
    organisation: "All India Council for Technical Education (AICTE)",
    countryCode: "IN",
    categorySlug: "internships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "DAAD Scholarships Database (Germany)",
    officialUrl: "https://www.daad.de/en/studying-in-germany/scholarships/",
    organisation: "German Academic Exchange Service (DAAD)",
    countryCode: "DE",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Chevening Scholarships (UK)",
    officialUrl: "https://www.chevening.org/scholarships/",
    organisation: "UK Foreign, Commonwealth & Development Office",
    countryCode: "GB",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Fulbright Foreign Student Program (US)",
    officialUrl: "https://foreign.fulbrightonline.org/",
    organisation: "Fulbright Program (U.S. Department of State)",
    countryCode: "US",
    categorySlug: "fellowships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Erasmus Mundus Joint Masters Catalogue (EU)",
    officialUrl:
      "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en",
    organisation: "European Education and Culture Executive Agency (EACEA)",
    countryCode: "EU",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "ISRO Careers Portal (India)",
    officialUrl: "https://www.isro.gov.in/Careers.html",
    organisation: "Indian Space Research Organisation (ISRO)",
    countryCode: "IN",
    categorySlug: "research",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Gates Cambridge Scholarship (UK)",
    officialUrl: "https://www.gatescambridge.org/programme/the-scholarship/",
    organisation: "Gates Cambridge Trust (University of Cambridge)",
    countryCode: "GB",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "The Rhodes Scholarship (UK)",
    officialUrl:
      "https://www.rhodeshouse.ox.ac.uk/scholarships/the-rhodes-scholarship/",
    organisation: "Rhodes Trust (University of Oxford)",
    countryCode: "GB",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "MEXT Scholarships — Study in Japan",
    officialUrl:
      "https://www.studyinjapan.go.jp/en/planning/scholarships/mext-scholarships/",
    organisation: "JASSO / MEXT Japan",
    countryCode: "JP",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "World Bank Scholarships Program",
    officialUrl: "https://www.worldbank.org/en/programs/scholarships",
    organisation: "World Bank Group",
    countryCode: "US",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "ETS GRE General Test Official",
    officialUrl: "https://www.ets.org/gre.html",
    organisation: "Educational Testing Service (ETS)",
    countryCode: "US",
    categorySlug: "international-exams",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Commonwealth Scholarships (UK)",
    officialUrl: "https://cscuk.fcdo.gov.uk/scholarships/",
    organisation: "Commonwealth Scholarship Commission (UK)",
    countryCode: "GB",
    categorySlug: "scholarships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "EU Marie Skłodowska-Curie Actions (MSCA)",
    officialUrl: "https://marie-sklodowska-curie-actions.ec.europa.eu/actions",
    organisation: "European Commission (MSCA)",
    countryCode: "EU",
    categorySlug: "fellowships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "WHO Internship Programme",
    officialUrl: "https://www.who.int/careers/internship-programme",
    organisation: "World Health Organization (WHO)",
    countryCode: "CH",
    categorySlug: "internships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "UNICEF Internships",
    officialUrl: "https://www.unicef.org/careers/internships",
    organisation: "UNICEF",
    countryCode: "US",
    categorySlug: "internships",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "DIRECT_DOCUMENT" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Grants.gov Fellowships Feed (US)",
    officialUrl: "https://api.grants.gov/v1/api/search2?keyword=fellowship",
    organisation: "Grants.gov (U.S. Federal Government)",
    countryCode: "US",
    categorySlug: "fellowships",
    sourceType: "API_FEED" as const,
    discoveryStrategy: "API_JSON" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "Grants.gov Scholarships Feed (US)",
    officialUrl: "https://api.grants.gov/v1/api/search2?keyword=scholarship",
    organisation: "Grants.gov (U.S. Federal Government)",
    countryCode: "US",
    categorySlug: "scholarships",
    sourceType: "API_FEED" as const,
    discoveryStrategy: "API_JSON" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
  },
  {
    name: "UKRI Funding Finder (UK)",
    officialUrl: "https://www.ukri.org/opportunity/",
    organisation: "UK Research and Innovation (UKRI)",
    countryCode: "GB",
    categorySlug: "research",
    sourceType: "OFFICIAL_WEBPAGE" as const,
    discoveryStrategy: "HTML_LISTING" as const,
    authorityTier: "OFFICIAL_PRIMARY" as const,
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

  for (const cat of ADDITIONAL_CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      create: cat,
      update: {},
    });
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
        discoveryStrategy: item.discoveryStrategy,
        authorityTier: item.authorityTier,
        monitoringFrequencyMinutes: 1440,
        isActive: true,
      },
      update: {
        discoveryStrategy: item.discoveryStrategy,
        authorityTier: item.authorityTier,
        isActive: true,
      },
    });
  }

  console.log(
    `Registered ${OFFICIAL_PORTAL_SEEDS.length} official portals (India + Global). Running discovery pipeline...`,
  );

  const run = await runDiscoveryPipeline({
    adminUserId: admin.id,
    triggerType: "MANUAL",
    autoPublishVerified: false,
    forceCheck: false,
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
