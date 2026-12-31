import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.chatConversation.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Conversation not found." },
      { status: 404 },
    );
  }

  await prisma.chatConversation.delete({ where: { id: existing.id } });
  return NextResponse.json({ deleted: true });
}
