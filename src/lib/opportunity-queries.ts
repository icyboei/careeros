import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

function productionTestDataFilter() {
  return process.env.NODE_ENV === "production" ? { isTestData: false } : {};
}

export interface PublishedOpportunitiesFilter {
  q?: string;
  category?: string;
  country?: string;
  qualification?: string;
  window?: "all" | "open" | "upcoming" | "closed" | "expired" | "not_stated";
  sort?: "recent" | "deadline" | "updated";
  savedOnly?: boolean;
  userId?: string;
  now?: Date;
}

export function buildPublishedOpportunitiesWhere(
  filter: PublishedOpportunitiesFilter = {},
): Prisma.OpportunityWhereInput {
  const now = filter.now ?? new Date();
  const q = filter.q?.trim();
  const category = filter.category?.trim();

  const where: Prisma.OpportunityWhereInput = {
    status: "PUBLISHED",
    ...productionTestDataFilter(),
  };

  if (q && q.length > 0) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { organisation: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }

  if (category && category !== "all") {
    where.category = { slug: category };
  }

  const country = filter.country?.trim().toUpperCase();
  if (country && country !== "ALL" && country.length === 2) {
    where.countryCode = country;
  }

  const qualification = filter.qualification?.trim();
  if (qualification && qualification !== "all") {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        OR: [
          { description: { contains: qualification, mode: "insensitive" } },
          { title: { contains: qualification, mode: "insensitive" } },
        ],
      },
    ];
  }

  if (filter.window === "open") {
    // Require positive deadline evidence (applicationDeadline >= now) so
    // undated or stale records never appear as currently open without evidence.
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      { applicationDeadline: { gte: now } },
      {
        OR: [
          { applicationOpenDate: null },
          { applicationOpenDate: { lte: now } },
        ],
      },
    ];
  } else if (filter.window === "upcoming") {
    where.applicationOpenDate = { gt: now };
  } else if (filter.window === "closed" || filter.window === "expired") {
    where.applicationDeadline = { lt: now };
  } else if (filter.window === "not_stated") {
    where.applicationDeadline = null;
    where.applicationOpenDate = null;
  }

  if (filter.savedOnly && filter.userId) {
    where.savedByUsers = {
      some: { userId: filter.userId },
    };
  }

  return where;
}

export async function getActiveCategories() {
  return prisma.category.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
  });
}

export async function getPublishedOpportunities(
  filter: PublishedOpportunitiesFilter = {},
) {
  const orderBy: Prisma.OpportunityOrderByWithRelationInput[] =
    filter.sort === "deadline"
      ? [
          { applicationDeadline: { sort: "asc", nulls: "last" } },
          { createdAt: "desc" },
        ]
      : filter.sort === "updated"
        ? [{ updatedAt: "desc" }]
        : [{ createdAt: "desc" }];

  return prisma.opportunity.findMany({
    where: buildPublishedOpportunitiesWhere(filter),
    include: {
      category: {
        select: { id: true, slug: true, name: true },
      },
      verifiedByAdmin: {
        select: { name: true },
      },
      documentExtractions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          status: true,
          confidenceScore: true,
          extractedPayload: true,
        },
      },
    },
    orderBy,
  });
}

export async function getSavedOpportunityIdsForUser(
  userId: string,
): Promise<Set<string>> {
  const rows = await prisma.savedOpportunity.findMany({
    where: { userId },
    select: { opportunityId: true },
  });
  return new Set(rows.map((r) => r.opportunityId));
}

export async function getPublishedOpportunityById(id: string) {
  return prisma.opportunity.findFirst({
    where: {
      id,
      status: "PUBLISHED",
      ...productionTestDataFilter(),
    },
    include: {
      category: {
        select: { id: true, slug: true, name: true },
      },
      verifiedByAdmin: {
        select: { name: true },
      },
      documentExtractions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          status: true,
          confidenceScore: true,
          extractedPayload: true,
        },
      },
      changeEvents: {
        orderBy: { detectedAt: "desc" },
        take: 10,
      },
    },
  });
}

export async function getAdminOpportunities() {
  return prisma.opportunity.findMany({
    include: {
      category: {
        select: { id: true, slug: true, name: true },
      },
      verifiedByAdmin: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getAdminOpportunityById(id: string) {
  const [opportunity, auditLogs] = await Promise.all([
    prisma.opportunity.findUnique({
      where: { id },
      include: {
        category: {
          select: { id: true, slug: true, name: true },
        },
        verifiedByAdmin: {
          select: { id: true, name: true, email: true },
        },
        createdByAdmin: {
          select: { id: true, name: true, email: true },
        },
      },
    }),
    prisma.adminAuditLog.findMany({
      where: {
        entityType: "OPPORTUNITY",
        entityId: id,
      },
      include: {
        adminUser: {
          select: { name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  return { opportunity, auditLogs };
}
