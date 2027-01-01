import { NextResponse } from "next/server";
import { z } from "zod";
import {
  generateAssistantReply,
} from "@/lib/assistant/chatbot";
import type { AssistantTurn } from "@/lib/assistant/retrieval";
import { getServerSession } from "@/lib/auth-guards";
import { checkAndConsumeRateLimit } from "@/lib/privacy";
import { prisma } from "@/lib/prisma";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

function extractClientKey(req: Request, userId: string | null): string {
  if (userId) return `chat:user:${userId}`;
  const fwd = req.headers.get("x-forwarded-for");
  const ip =
    fwd?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "anonymous";
  return `chat:ip:${ip}`;
}

const chatRequestSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  conversationId: z.string().trim().min(1).optional(),
  focusOpportunityId: z.string().trim().min(1).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(12)
    .optional(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid message." },
      { status: 400 },
    );
  }

  const session = await getServerSession();
  const userId = session?.user.id ?? null;

  const rateLimit = await checkAndConsumeRateLimit(
    extractClientKey(req, userId),
    60,
    20,
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many assistant requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  let conversationId: string | null = null;
  let history: AssistantTurn[] = parsed.data.history ?? [];

  if (userId && parsed.data.conversationId) {
    const existing = await prisma.chatConversation.findFirst({
      where: {
        id: parsed.data.conversationId,
        userId,
      },
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 },
      );
    }
    conversationId = existing.id;
    history = existing.messages
      .reverse()
      .map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      }));
  }

  const reply = await generateAssistantReply({
    message: parsed.data.message,
    history,
    userId,
    focusOpportunityId: parsed.data.focusOpportunityId ?? null,
  });

  if (userId) {
    if (!conversationId) {
      const conv = await prisma.chatConversation.create({
        data: {
          userId,
          title: parsed.data.message.slice(0, 80),
        },
      });
      conversationId = conv.id;
    } else {
      await prisma.chatConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
    }

    await prisma.chatMessage.createMany({
      data: [
        {
          conversationId,
          role: "user",
          content: parsed.data.message,
        },
        {
          conversationId,
          role: "assistant",
          content: reply.content,
          citations: JSON.parse(JSON.stringify(reply.citations)),
          groundingMode: reply.groundingMode,
          aiProvider: reply.providerId,
          aiModel: reply.modelId,
        },
      ],
    });
  }

  return NextResponse.json(
    {
      conversationId,
      reply,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
