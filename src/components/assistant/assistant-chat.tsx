"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Send, Trash2, ExternalLink } from "lucide-react";
import { AssistantBotDoodle } from "@/components/brand/doodles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Citation {
  opportunityId: string;
  title: string;
  organisation: string;
  officialUrl: string | null;
  documentVersion: number | null;
  verificationStatus: "VERIFIED" | "CLOSED_HISTORICAL" | "UNAVAILABLE";
  verifiedAtIST: string | null;
  confidenceScore: number | null;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  groundingMode?: string | null;
  providerId?: string | null;
}

interface ConversationSummary {
  id: string;
  title: string;
  messages: ChatMessageItem[];
}

interface AssistantChatProps {
  isAuthenticated: boolean;
  initialConversations: ConversationSummary[];
  suggestedQuestions: string[];
  aiModeLabel: string;
  focusOpportunityId?: string;
  focusOpportunityTitle?: string;
}

function renderFormattedText(text: string) {
  return text.split("\n").map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={i} className={line.trim() === "" ? "h-2" : "leading-relaxed"}>
        {parts.map((part, idx) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={idx} className="font-semibold text-slate-900">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={idx}>{part}</span>
          ),
        )}
      </p>
    );
  });
}

export function AssistantChat({
  isAuthenticated,
  initialConversations,
  suggestedQuestions,
  aiModeLabel,
  focusOpportunityId,
  focusOpportunityTitle,
}: AssistantChatProps) {
  const [conversations, setConversations] =
    useState<ConversationSummary[]>(initialConversations);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followUps, setFollowUps] = useState<string[]>(suggestedQuestions);
  const nextIdRef = useRef(0);
  const allocId = (prefix: string) => {
    nextIdRef.current += 1;
    return `${prefix}-${nextIdRef.current}`;
  };

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 2 || loading) return;

    setError(null);
    setLoading(true);
    const optimisticUser: ChatMessageItem = {
      id: allocId("user"),
      role: "user",
      content: trimmed,
    };
    const nextHistory = [...messages, optimisticUser];
    setMessages(nextHistory);
    setInput("");

    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          conversationId: activeConvId ?? undefined,
          focusOpportunityId: focusOpportunityId ?? undefined,
          history: messages.slice(-8).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = (await res.json()) as {
        conversationId?: string | null;
        error?: string;
        reply?: {
          content: string;
          citations: Citation[];
          groundingMode: string;
          providerId: string;
          suggestedFollowUps: string[];
        };
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error ?? "Assistant request failed.");
      }

      const assistantMsg: ChatMessageItem = {
        id: allocId("assistant"),
        role: "assistant",
        content: data.reply.content,
        citations: data.reply.citations,
        groundingMode: data.reply.groundingMode,
        providerId: data.reply.providerId,
      };
      const updated = [...nextHistory, assistantMsg];
      setMessages(updated);
      setFollowUps(data.reply.suggestedFollowUps ?? suggestedQuestions);

      if (data.conversationId) {
        setActiveConvId(data.conversationId);
        setConversations((prev) => {
          const exists = prev.find((c) => c.id === data.conversationId);
          if (exists) {
            return prev.map((c) =>
              c.id === data.conversationId ? { ...c, messages: updated } : c,
            );
          }
          return [
            {
              id: data.conversationId!,
              title: trimmed.slice(0, 80),
              messages: updated,
            },
            ...prev,
          ];
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reach assistant.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function deleteConversation(id: string) {
    const res = await fetch(`/api/assistant/conversations/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
      }
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-4">
      {isAuthenticated && (
        <aside className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Conversations
            </h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
            >
              New
            </Button>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500">
              Your saved chats will appear here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs ${
                    activeConvId === conv.id
                      ? "bg-teal-50 text-teal-900"
                      : "hover:bg-stone-100 text-slate-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setMessages(conv.messages);
                    }}
                    className="truncate text-left flex-1"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => deleteConversation(conv.id)}
                    className="text-slate-400 hover:text-rose-600 p-0.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      <section
        className={`flex flex-col rounded-xl border border-stone-200 bg-white shadow-xs ${
          isAuthenticated ? "lg:col-span-3" : "lg:col-span-4"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3">
          <div className="flex items-center gap-2">
            <AssistantBotDoodle className="h-9 w-9" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                CareerOS Assistant
              </h2>
              <p className="text-xs text-slate-500">
                Source-cited answers grounded in verified database records
              </p>
            </div>
          </div>
          <Badge variant="outline" className="text-xs font-normal text-slate-600">
            {aiModeLabel}
          </Badge>
        </div>

        {focusOpportunityTitle && (
          <div className="border-b border-teal-100 bg-teal-50/70 px-5 py-2 text-xs text-teal-900">
            Focused on: <strong>{focusOpportunityTitle}</strong>
          </div>
        )}

        <div className="min-h-[380px] flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <AssistantBotDoodle className="h-16 w-16" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                Ask anything about exams, deadlines, fees, or eligibility
              </h3>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Every answer cites verified records or states clearly when
                information is unavailable. Missing dates or rules are never
                invented.
              </p>
              <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="rounded-full border border-stone-200 bg-stone-50 px-3.5 py-1.5 text-xs text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] space-y-2 rounded-2xl px-4 py-3 text-sm ${
                    m.role === "user"
                      ? "bg-teal-700 text-white"
                      : "border border-stone-200 bg-stone-50/70 text-slate-800"
                  }`}
                >
                  {m.role === "assistant" ? (
                    <div className="space-y-1">
                      {renderFormattedText(m.content)}
                    </div>
                  ) : (
                    <p>{m.content}</p>
                  )}

                  {m.role === "assistant" &&
                    m.citations &&
                    m.citations.length > 0 && (
                      <div className="space-y-1.5 border-t border-stone-200 pt-2">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                          Sources Cited
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {m.citations.map((c) => (
                            <span
                              key={`${m.id}-${c.opportunityId}`}
                              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                            >
                              <Link
                                href={`/opportunities/${c.opportunityId}`}
                                className="font-medium hover:underline"
                              >
                                {c.title}
                              </Link>
                              <span className="text-slate-400">
                                [{c.verificationStatus}]
                              </span>
                              {c.officialUrl && (
                                <a
                                  href={c.officialUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Official source for ${c.title}`}
                                  className="text-teal-700 hover:text-teal-900"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="text-xs text-slate-500">
              Checking verified CareerOS records...
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {error}
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-stone-100 px-5 py-3">
          {messages.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {followUps.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => sendMessage(q)}
                  className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-[11px] text-slate-600 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-900"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about deadlines, eligibility, comparisons, or international opportunities..."
              disabled={loading}
              className="bg-stone-50"
            />
            <Button
              type="submit"
              disabled={loading || input.trim().length < 2}
              className="bg-teal-700 text-white hover:bg-teal-800"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </section>
    </div>
  );
}
