import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth-guards";
import { runDiscoveryPipeline } from "@/lib/intelligence/orchestrator";
import { prisma } from "@/lib/prisma";

function safeTokenMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : "";

  const hasValidCronSecret =
    Boolean(cronSecret && cronSecret.length >= 16) &&
    safeTokenMatch(cronSecret!, bearerToken);

  let adminUserId: string | null = null;

  if (!hasValidCronSecret) {
    const session = await getServerSession();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    adminUserId = session.user.id;
  } else {
    const admin = await prisma.user.findFirst({
      where: { role: "ADMIN" },
      select: { id: true },
    });
    if (!admin) {
      return NextResponse.json(
        { error: "No ADMIN user available for scheduled attribution." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
    adminUserId = admin.id;
  }

  const run = await runDiscoveryPipeline({
    adminUserId,
    triggerType: "SCHEDULED",
    autoPublishVerified: true,
  });

  return NextResponse.json(run, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
