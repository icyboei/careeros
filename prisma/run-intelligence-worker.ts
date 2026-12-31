import "dotenv/config";
import { runDiscoveryPipeline } from "../src/lib/intelligence/orchestrator";
import { prisma } from "../src/lib/prisma";

async function main() {
  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true, email: true },
  });

  if (!admin) {
    throw new Error("No ADMIN user found. Run `npm run seed:admin` first.");
  }

  const run = await runDiscoveryPipeline({
    adminUserId: admin.id,
    triggerType: "SCHEDULED",
    autoPublishVerified: true,
  });

  console.log(`Worker run ${run.id} (${run.status}): ${run.summary}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
