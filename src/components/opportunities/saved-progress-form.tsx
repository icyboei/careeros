"use client";

import { useActionState } from "react";
import { updateSavedOpportunityAction } from "@/app/opportunities/save-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const PROGRESS_OPTIONS = [
  { value: "SAVED", label: "Saved" },
  { value: "PLANNING", label: "Planning" },
  { value: "PREPARING", label: "Preparing" },
  { value: "APPLIED", label: "Applied" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "RESULT_AWAITED", label: "Result Awaited" },
  { value: "COMPLETED", label: "Completed" },
  { value: "ARCHIVED", label: "Archived" },
] as const;

export function SavedProgressForm({
  opportunityId,
  initialStatus,
  initialNotes,
}: {
  opportunityId: string;
  initialStatus: string;
  initialNotes: string;
}) {
  const [state, formAction, isPending] = useActionState(
    updateSavedOpportunityAction,
    { error: null, success: null },
  );

  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/60 p-3">
      <input type="hidden" name="opportunityId" value={opportunityId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={`progress-${opportunityId}`} className="text-xs text-slate-600">
            Application Progress
          </Label>
          <select
            id={`progress-${opportunityId}`}
            name="progressStatus"
            defaultValue={initialStatus}
            className="flex h-9 w-full rounded-md border border-stone-300 bg-white px-2.5 text-sm text-slate-900"
          >
            {PROGRESS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={`notes-${opportunityId}`} className="text-xs text-slate-600">
            Personal Notes
          </Label>
          <Textarea
            id={`notes-${opportunityId}`}
            name="personalNotes"
            rows={2}
            defaultValue={initialNotes}
            placeholder="Track syllabus milestones, document checklist, or reminders..."
            className="bg-white text-sm"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          {state.error && <span className="text-rose-700">{state.error}</span>}
          {state.success && (
            <span className="text-teal-700">{state.success}</span>
          )}
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={isPending}>
          {isPending ? "Saving..." : "Save progress"}
        </Button>
      </div>
    </form>
  );
}
