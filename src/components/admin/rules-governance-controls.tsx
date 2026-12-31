"use client";

import { useActionState, useState, useTransition } from "react";
import type { ActionState } from "@/app/admin/opportunities/actions";
import {
  approveRuleSetAction,
  createSourceDocumentAction,
  markSourceStatusAction,
  verifySourceVersionAction,
} from "@/app/admin/opportunities/[id]/rules/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: ActionState = { error: null, success: null };

export function AddSourceDocumentForm({
  opportunityId,
}: {
  opportunityId: string;
}) {
  const boundAction = createSourceDocumentAction.bind(null, opportunityId);
  const [state, formAction, isPending] = useActionState(
    boundAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </div>
      )}
      {state.success && (
        <div
          role="status"
          className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {state.success}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sourceType">Source Type</Label>
          <select
            id="sourceType"
            name="sourceType"
            defaultValue="OFFICIAL_PDF_NOTICE"
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
          >
            <option value="OFFICIAL_PDF_NOTICE">Official PDF Notice</option>
            <option value="OFFICIAL_WEBPAGE">Official Webpage</option>
            <option value="NOTICE_AMENDMENT">Notice Amendment</option>
            <option value="JOB_POSTING">Job Posting</option>
            <option value="PROGRAM_HANDBOOK">Program Handbook</option>
            <option value="API_FEED">API Feed</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="referenceCode">Reference / Notice No.</Label>
          <Input
            id="referenceCode"
            name="referenceCode"
            placeholder="e.g. F. No. HQ-C11018/1/2026-C-1"
          />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="title">Document Title</Label>
          <Input id="title" name="title" required minLength={3} />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="sourceUrl">Official Source URL</Label>
          <Input id="sourceUrl" name="sourceUrl" type="url" required />
        </div>

        <div className="space-y-2">
          <Label htmlFor="contentHash">SHA-256 Content Hash (64 hex)</Label>
          <Input
            id="contentHash"
            name="contentHash"
            required
            pattern="[a-fA-F0-9]{64}"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="archiveRef">Archive Reference / Filename</Label>
          <Input
            id="archiveRef"
            name="archiveRef"
            required
            placeholder="e.g. Notice_of_adv_cgl_2026.pdf"
          />
        </div>
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? "Registering..." : "Register Source Document"}
      </Button>
    </form>
  );
}

export function SourceVersionControls({
  opportunityId,
  versionId,
  status,
}: {
  opportunityId: string;
  versionId: string;
  status: string;
}) {
  const [evidence, setEvidence] = useState("");
  const [feedback, setFeedback] = useState<ActionState>(initialState);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      {feedback.error && (
        <p className="text-xs text-destructive">{feedback.error}</p>
      )}
      {feedback.success && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300">
          {feedback.success}
        </p>
      )}

      {status === "PENDING_VERIFICATION" && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            placeholder="Verification evidence (checksum + official portal check)"
            className="max-w-md text-xs"
          />
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                setFeedback(
                  await verifySourceVersionAction(
                    opportunityId,
                    versionId,
                    evidence,
                  ),
                );
              })
            }
          >
            Verify Source
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(["OUTDATED", "CONFLICTING", "REVOKED"] as const).map((nextStatus) => (
          <Button
            key={nextStatus}
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending || status === nextStatus}
            onClick={() =>
              startTransition(async () => {
                setFeedback(
                  await markSourceStatusAction(
                    opportunityId,
                    versionId,
                    nextStatus,
                  ),
                );
              })
            }
          >
            Mark {nextStatus}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function RuleSetApproveButton({
  opportunityId,
  ruleSetId,
  status,
}: {
  opportunityId: string;
  ruleSetId: string;
  status: string;
}) {
  const [feedback, setFeedback] = useState<ActionState>(initialState);
  const [isPending, startTransition] = useTransition();

  if (status !== "DRAFT") {
    return <Badge variant="secondary">{status}</Badge>;
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="sm"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setFeedback(await approveRuleSetAction(opportunityId, ruleSetId));
          })
        }
      >
        {isPending ? "Approving..." : "Approve Rule Set"}
      </Button>
      {feedback.error && (
        <p className="text-xs text-destructive">{feedback.error}</p>
      )}
      {feedback.success && (
        <p className="text-xs text-emerald-700 dark:text-emerald-300">
          {feedback.success}
        </p>
      )}
    </div>
  );
}
