export type DeadlineUrgency =
  | "CLOSING_SOON"
  | "UPCOMING"
  | "CLOSED"
  | "NOT_STATED";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function classifyDeadlineUrgency(
  applicationDeadline: Date | null | undefined,
  now: Date = new Date(),
): DeadlineUrgency {
  if (!applicationDeadline) {
    return "NOT_STATED";
  }
  const diffMs = applicationDeadline.getTime() - now.getTime();
  if (diffMs < 0) {
    return "CLOSED";
  }
  if (diffMs <= SEVEN_DAYS_MS) {
    return "CLOSING_SOON";
  }
  return "UPCOMING";
}

export function groupByDeadlineUrgency<
  T extends { applicationDeadline: Date | null },
>(items: readonly T[], now: Date = new Date()) {
  const closingSoon: T[] = [];
  const upcoming: T[] = [];
  const closed: T[] = [];
  const notStated: T[] = [];

  for (const item of items) {
    switch (classifyDeadlineUrgency(item.applicationDeadline, now)) {
      case "CLOSING_SOON":
        closingSoon.push(item);
        break;
      case "UPCOMING":
        upcoming.push(item);
        break;
      case "CLOSED":
        closed.push(item);
        break;
      case "NOT_STATED":
        notStated.push(item);
        break;
    }
  }

  return { closingSoon, upcoming, closed, notStated };
}
