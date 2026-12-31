import { describe, expect, it } from "vitest";
import {
  classifyDeadlineUrgency,
  groupByDeadlineUrgency,
} from "@/lib/deadlines";

describe("deadline urgency classification and grouping", () => {
  const now = new Date("2026-06-15T12:00:00.000Z");

  it("classifies deadlines accurately around 7-day and 0-ms boundaries", () => {
    expect(
      classifyDeadlineUrgency(new Date("2026-06-15T11:59:59.000Z"), now),
    ).toBe("CLOSED");
    expect(
      classifyDeadlineUrgency(new Date("2026-06-18T12:00:00.000Z"), now),
    ).toBe("CLOSING_SOON");
    expect(
      classifyDeadlineUrgency(new Date("2026-06-22T12:00:00.000Z"), now),
    ).toBe("CLOSING_SOON");
    expect(
      classifyDeadlineUrgency(new Date("2026-06-22T12:00:01.000Z"), now),
    ).toBe("UPCOMING");
    expect(classifyDeadlineUrgency(null, now)).toBe("NOT_STATED");
  });

  it("groups opportunities into closingSoon, upcoming, closed, and notStated", () => {
    const grouped = groupByDeadlineUrgency(
      [
        { id: "1", applicationDeadline: new Date("2026-06-10T00:00:00.000Z") },
        { id: "2", applicationDeadline: new Date("2026-06-20T00:00:00.000Z") },
        { id: "3", applicationDeadline: new Date("2026-07-10T00:00:00.000Z") },
        { id: "4", applicationDeadline: null },
      ],
      now,
    );

    expect(grouped.closed.map((i) => i.id)).toEqual(["1"]);
    expect(grouped.closingSoon.map((i) => i.id)).toEqual(["2"]);
    expect(grouped.upcoming.map((i) => i.id)).toEqual(["3"]);
    expect(grouped.notStated.map((i) => i.id)).toEqual(["4"]);
  });
});
