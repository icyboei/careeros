import "dotenv/config";
import { purgeExpiredDeletionLogs } from "../src/lib/privacy";
import { prisma } from "../src/lib/prisma";

async function main() {
  const deletedCount = await purgeExpiredDeletionLogs();
  console.log(`Purged ${deletedCount} expired PrivacyDeletionLog record(s).`);
}

main()
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : "Purge failed.";
    console.error(`Error: ${message}`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
