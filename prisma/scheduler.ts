import "dotenv/config";
import { runDiscoveryPipeline } from "../src/lib/intelligence/orchestrator";
import { prisma } from "../src/lib/prisma";

const DEFAULT_POLL_SECONDS = 300;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

async function main() {
  const once = process.argv.includes("--once");
  const pollSeconds = Math.max(
    15,
    Number(process.env.SCHEDULER_POLL_SECONDS ?? DEFAULT_POLL_SECONDS) ||
      DEFAULT_POLL_SECONDS,
  );

  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true, email: true },
  });
  if (!admin) {
    throw new Error("No ADMIN user found. Run `npm run seed:admin` first.");
  }

  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  console.log(
    `CareerOS Scheduler started (admin: ${admin.email}, poll: ${pollSeconds}s, once: ${once}).`,
  );

  do {
    try {
      const run = await runDiscoveryPipeline({
        adminUserId: admin.id,
        triggerType: "SCHEDULED",
        autoPublishVerified: true,
      });
      if (run.id !== "skipped-no-due-sources") {
        console.log(
          `[${new Date().toISOString()}] Scheduled run ${run.id} (${run.status}): ${run.summary}`,
        );
      }
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Scheduler tick error:`, err);
    }

    if (once || controller.signal.aborted) {
      break;
    }
    await sleep(pollSeconds * 1000, controller.signal);
  } while (!controller.signal.aborted);

  console.log("CareerOS Scheduler stopped.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
