import { describe, expect, it } from "vitest";
import { buildPublishedOpportunitiesWhere } from "@/lib/opportunity-queries";

describe("published opportunities search and filter builder", () => {
  const now = new Date("2026-06-15T12:00:00.000Z");

  it("always enforces status PUBLISHED", () => {
    const where = buildPublishedOpportunitiesWhere({ now });
    expect(where.status).toBe("PUBLISHED");
  });

  it("applies keyword search, category slug, open/closed window, and savedOnly filters", () => {
    const where = buildPublishedOpportunitiesWhere({
      q: "SSC",
      category: "government-exams",
      window: "open",
      savedOnly: true,
      userId: "user-1",
      now,
    });

    expect(where.status).toBe("PUBLISHED");
    expect(where.OR).toHaveLength(3);
    expect(where.category).toEqual({ slug: "government-exams" });
    expect(where.savedByUsers).toEqual({ some: { userId: "user-1" } });

    const closedWhere = buildPublishedOpportunitiesWhere({
      window: "closed",
      now,
    });
    expect(closedWhere.applicationDeadline).toEqual({ lt: now });
  });
});
