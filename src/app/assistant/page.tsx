import { Suspense } from "react";
import { connection } from "next/server";
import {
  AssistantChat,
} from "@/components/assistant/assistant-chat";
import { AppShell } from "@/components/layout/app-shell";
import { SUGGESTED_QUESTIONS } from "@/lib/assistant/chatbot";
import { getServerSession } from "@/lib/auth-guards";
import { getAiProviderStatus } from "@/lib/intelligence/ai-provider";
import { prisma } from "@/lib/prisma";

async function AssistantPageContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ opportunityId?: string }>;
}) {
  await connection();
  const [session, sp] = await Promise.all([
    getServerSession(),
    searchParamsPromise,
  ]);
  const aiStatus = getAiProviderStatus();

  const focusOpp = sp.opportunityId
    ? await prisma.opportunity.findFirst({
        where: { id: sp.opportunityId, status: "PUBLISHED" },
        select: { id: true, title: true },
      })
    : null;

  const conversations = session
    ? await prisma.chatConversation.findMany({
        where: { userId: session.user.id },
        orderBy: { updatedAt: "desc" },
        take: 15,
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
            take: 40,
          },
        },
      })
    : [];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          AI Opportunity Assistant
        </h1>
        <p className="text-sm text-slate-600">
          Ask conversational questions grounded in verified official records.
          Every answer cites its source or tells you clearly when data is
          unavailable.
        </p>
      </header>

      <AssistantChat
        isAuthenticated={Boolean(session)}
        aiModeLabel={
          aiStatus.llmConfigured
            ? `LLM Grounded (${aiStatus.providerId}:${aiStatus.modelId})`
            : "Grounded Database Retrieval (No LLM Configured)"
        }
        suggestedQuestions={SUGGESTED_QUESTIONS}
        focusOpportunityId={focusOpp?.id}
        focusOpportunityTitle={focusOpp?.title}
        initialConversations={conversations.map((c) => ({
          id: c.id,
          title: c.title,
          messages: c.messages.map((m) => ({
            id: m.id,
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content,
            citations: Array.isArray(m.citations)
              ? (m.citations as Array<{
                  opportunityId: string;
                  title: string;
                  organisation: string;
                  officialUrl: string | null;
                  documentVersion: number | null;
                  verificationStatus:
                    | "VERIFIED"
                    | "CLOSED_HISTORICAL"
                    | "UNAVAILABLE";
                  verifiedAtIST: string | null;
                  confidenceScore: number | null;
                }>)
              : undefined,
            groundingMode: m.groundingMode,
            providerId: m.aiProvider,
          })),
        }))}
      />
    </div>
  );
}

export default function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ opportunityId?: string }>;
}) {
  return (
    <AppShell activeNav="assistant" hideFloatingAssistant>
      <Suspense
        fallback={
          <p className="py-12 text-center text-sm text-slate-500">
            Loading CareerOS Assistant...
          </p>
        }
      >
        <AssistantPageContent searchParamsPromise={searchParams} />
      </Suspense>
    </AppShell>
  );
}
