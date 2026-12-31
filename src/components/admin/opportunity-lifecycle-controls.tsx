"use client";

import { useState, useTransition } from "react";
import {
  archiveOpportunityAction,
  publishOpportunityAction,
  restoreDraftOpportunityAction,
  verifyOpportunityAction,
  type ActionState,
} from "@/app/admin/opportunities/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface OpportunityLifecycleControlsProps {
  opportunityId: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  hasOfficialSourceUrl: boolean;
  isVerified: boolean;
  verifiedSummary: string | null;
}

export function OpportunityLifecycleControls({
  opportunityId,
  status,
  hasOfficialSourceUrl,
  isVerified,
  verifiedSummary,
}: OpportunityLifecycleControlsProps) {
  const [feedback, setFeedback] = useState<ActionState>({
    error: null,
    success: null,
  });
  const [isPending, startTransition] = useTransition();

  function runAction(fn: (id: string) => Promise<ActionState>) {
    setFeedback({ error: null, success: null });
    startTransition(async () => {
      const result = await fn(opportunityId);
      setFeedback(result);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Status:</span>
        <Badge
          variant={
            status === "PUBLISHED"
              ? "default"
              : status === "ARCHIVED"
                ? "secondary"
                : "outline"
          }
        >
          {status}
        </Badge>
        <span className="mx-1 text-muted-foreground">•</span>
        <span className="font-medium">Verification:</span>
        {isVerified ? (
          <Badge variant="secondary">Verified</Badge>
        ) : (
          <Badge variant="destructive">Unverified</Badge>
        )}
      </div>

      {verifiedSummary && (
        <p className="text-xs text-muted-foreground">{verifiedSummary}</p>
      )}

      {feedback.error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {feedback.error}
        </div>
      )}
      {feedback.success && (
        <div
          role="status"
          className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {feedback.success}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {status !== "ARCHIVED" && (
          <Button
            type="button"
            variant="outline"
            disabled={isPending || !hasOfficialSourceUrl}
            onClick={() => runAction(verifyOpportunityAction)}
          >
            Mark Verified
          </Button>
        )}

        {status === "DRAFT" && (
          <Button
            type="button"
            disabled={isPending || !isVerified || !hasOfficialSourceUrl}
            onClick={() => runAction(publishOpportunityAction)}
          >
            Publish
          </Button>
        )}

        {status !== "ARCHIVED" ? (
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={() => runAction(archiveOpportunityAction)}
          >
            Archive
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => runAction(restoreDraftOpportunityAction)}
          >
            Restore to Draft
          </Button>
        )}
      </div>

      {!hasOfficialSourceUrl && status !== "ARCHIVED" && (
        <p className="text-xs text-muted-foreground">
          Add and save an official source URL before marking this record as
          verified.
        </p>
      )}
      {hasOfficialSourceUrl && !isVerified && status === "DRAFT" && (
        <p className="text-xs text-muted-foreground">
          Step 1: Compare with the official source and click &ldquo;Mark
          Verified&rdquo;. Step 2: Click &ldquo;Publish&rdquo;.
        </p>
      )}
    </div>
  );
}
