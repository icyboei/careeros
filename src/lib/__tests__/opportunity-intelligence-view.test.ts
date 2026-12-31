import { describe, expect, it } from "vitest";
import {
  classifyOpportunityLifecycle,
  deriveAgentOperationalState,
} from "@/lib/opportunity-intelligence-view";
import { buildPublishedOpportunitiesWhere } from "@/lib/opportunity-queries";

describe("opportunity intelligence view helpers", () => {
  const now = new Date("2026-06-15T12:00:00.000Z");

  it("distinguishes OPEN, UPCOMING, CLOSED, EXPIRED, UPDATED, WITHDRAWN, and NOT_STATED", () => {
    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2026-06-01T00:00:00.000Z"),
          applicationDeadline: new Date("2026-06-30T00:00:00.000Z"),
          latestExtractionStatus: "PUBLISHED",
        },
        now,
      ),
    ).toBe("OPEN");

    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2026-06-20T00:00:00.000Z"),
          applicationDeadline: new Date("2026-06-30T00:00:00.000Z"),
          latestExtractionStatus: "PUBLISHED",
        },
        now,
      ),
    ).toBe("UPCOMING");

    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2026-06-01T00:00:00.000Z"),
          applicationDeadline: new Date("2026-06-10T00:00:00.000Z"),
          latestExtractionStatus: "PUBLISHED",
        },
        now,
      ),
    ).toBe("CLOSED");

    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2026-06-01T00:00:00.000Z"),
          applicationDeadline: new Date("2026-06-10T00:00:00.000Z"),
          latestExtractionStatus: "EXPIRED",
        },
        now,
      ),
    ).toBe("EXPIRED");

    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2026-06-01T00:00:00.000Z"),
          applicationDeadline: new Date("2026-06-30T00:00:00.000Z"),
          latestExtractionStatus: "UPDATED",
        },
        now,
      ),
    ).toBe("UPDATED");

    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2026-06-01T00:00:00.000Z"),
          applicationDeadline: new Date("2026-06-30T00:00:00.000Z"),
          latestExtractionStatus: "WITHDRAWN",
        },
        now,
      ),
    ).toBe("WITHDRAWN");

    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: null,
          applicationDeadline: null,
          latestExtractionStatus: null,
        },
        now,
      ),
    ).toBe("NOT_STATED");
  });

  it("never reports OPERATIONAL when active sources are 0, runs are missing/stale, or latest run failed", () => {
    expect(
      deriveAgentOperationalState(
        { activeSourcesCount: 0, latestRunStatus: "SUCCEEDED", latestRunAt: now },
        now,
      ),
    ).toBe("IDLE");

    expect(
      deriveAgentOperationalState(
        { activeSourcesCount: 5, latestRunStatus: null, latestRunAt: null },
        now,
      ),
    ).toBe("IDLE");

    expect(
      deriveAgentOperationalState(
        { activeSourcesCount: 5, latestRunStatus: "FAILED", latestRunAt: now },
        now,
      ),
    ).toBe("DEGRADED");

    expect(
      deriveAgentOperationalState(
        {
          activeSourcesCount: 5,
          latestRunStatus: "SUCCEEDED",
          latestRunAt: new Date(now.getTime() - 25 * 3_600_000),
        },
        now,
      ),
    ).toBe("IDLE");

    expect(
      deriveAgentOperationalState(
        { activeSourcesCount: 5, latestRunStatus: "SUCCEEDED", latestRunAt: now },
        now,
      ),
    ).toBe("OPERATIONAL");

    expect(
      deriveAgentOperationalState(
        { activeSourcesCount: 0, latestRunStatus: "RUNNING", latestRunAt: now },
        now,
      ),
    ).toBe("RUNNING");
  });

  it("builds upcoming, open, not_stated, and expired/closed filters accurately", () => {
    expect(
      buildPublishedOpportunitiesWhere({ window: "upcoming", now })
        .applicationOpenDate,
    ).toEqual({ gt: now });
    expect(
      buildPublishedOpportunitiesWhere({ window: "expired", now })
        .applicationDeadline,
    ).toEqual({ lt: now });
    expect(
      buildPublishedOpportunitiesWhere({ window: "not_stated", now }),
    ).toMatchObject({
      applicationDeadline: null,
      applicationOpenDate: null,
    });
    // window=open must require positive deadline evidence (applicationDeadline >= now)
    expect(
      buildPublishedOpportunitiesWhere({ window: "open", now }).AND,
    ).toEqual(
      expect.arrayContaining([{ applicationDeadline: { gte: now } }]),
    );
    // Old open date with no closing date must NOT classify as OPEN
    expect(
      classifyOpportunityLifecycle(
        {
          applicationOpenDate: new Date("2025-01-01T00:00:00.000Z"),
          applicationDeadline: null,
          latestExtractionStatus: "PUBLISHED",
        },
        now,
      ),
    ).toBe("NOT_STATED");
  });
});
