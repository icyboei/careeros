"use client";

import { useActionState, useState, useTransition } from "react";
import {
  registerSourceAction,
  reviewExtractionAction,
  toggleSourceActiveAction,
  triggerManualSyncAction,
} from "@/app/admin/agent/actions";
import type { ActionState } from "@/app/admin/opportunities/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: ActionState = { error: null, success: null };

export function TriggerSyncButton() {
  const [feedback, setFeedback] = useState<ActionState>(initialState);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-2">
      <Button
        type="button"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setFeedback(await triggerManualSyncAction());
          })
        }
      >
        {isPending ? "Running Discovery Agent..." : "Run Discovery Sync Now"}
      </Button>
      {feedback.error && (
        <p role="alert" className="text-xs text-destructive">
          {feedback.error}
        </p>
      )}
      {feedback.success && (
        <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">
          {feedback.success}
        </p>
      )}
    </div>
  );
}

export function RegisterSourceForm({
  categories,
}: {
  categories: Array<{ id: string; name: string }>;
}) {
  const [state, formAction, isPending] = useActionState(
    registerSourceAction,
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
          <Label htmlFor="name">Source Name</Label>
          <Input
            id="name"
            name="name"
            required
            placeholder="e.g. SSC CGL 2026 Official Notice"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="organisation">Organisation</Label>
          <Input
            id="organisation"
            name="organisation"
            required
            placeholder="e.g. Staff Selection Commission (SSC)"
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="officialUrl">Official Source URL</Label>
          <Input
            id="officialUrl"
            name="officialUrl"
            type="url"
            required
            placeholder="https://ssc.gov.in/..."
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="categoryId">Category</Label>
          <select
            id="categoryId"
            name="categoryId"
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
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
            <option value="JOB_POSTING">Job Posting</option>
            <option value="PROGRAM_HANDBOOK">Program Handbook</option>
            <option value="API_FEED">API Feed</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="countryCode">Country (ISO)</Label>
          <Input
            id="countryCode"
            name="countryCode"
            defaultValue="IN"
            maxLength={2}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="monitoringFrequencyMinutes">
            Frequency (Minutes)
          </Label>
          <Input
            id="monitoringFrequencyMinutes"
            name="monitoringFrequencyMinutes"
            type="number"
            defaultValue="1440"
            min={15}
          />
        </div>
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? "Registering..." : "Add Official Source"}
      </Button>
    </form>
  );
}

export function SourceToggleButton({
  sourceId,
  isActive,
}: {
  sourceId: string;
  isActive: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await toggleSourceActiveAction(sourceId);
        })
      }
    >
      {isActive ? "Disable" : "Enable"}
    </Button>
  );
}

export function ExtractionReviewButtons({
  extractionId,
}: {
  extractionId: string;
}) {
  const [isPending, startTransition] = useTransition();
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        size="sm"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            await reviewExtractionAction(extractionId, "APPROVE");
          })
        }
      >
        Approve &amp; Publish
      </Button>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            await reviewExtractionAction(extractionId, "REJECT");
          })
        }
      >
        Reject
      </Button>
    </div>
  );
}
