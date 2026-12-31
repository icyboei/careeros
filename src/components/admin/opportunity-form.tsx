"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/admin/opportunities/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { APP_CONFIG } from "@/config/app";

export interface CategoryOption {
  id: string;
  name: string;
}

export interface OpportunityFormValues {
  title: string;
  organisation: string;
  countryCode: string;
  categoryId: string;
  description: string;
  officialSourceUrl: string;
  applicationOpenDate: string;
  applicationDeadline: string;
  fee: string;
}

interface OpportunityFormProps {
  categories: CategoryOption[];
  action: (prevState: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  initialValues?: Partial<OpportunityFormValues>;
}

const initialState: ActionState = { error: null, success: null };

export function OpportunityForm({
  categories,
  action,
  submitLabel,
  initialValues,
}: OpportunityFormProps) {
  const [state, formAction, isPending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="space-y-5">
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
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            name="title"
            required
            minLength={3}
            maxLength={200}
            defaultValue={initialValues?.title ?? ""}
            placeholder="e.g. Combined Graduate Level Examination 2026"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="organisation">Organisation</Label>
          <Input
            id="organisation"
            name="organisation"
            required
            minLength={2}
            maxLength={200}
            defaultValue={initialValues?.organisation ?? ""}
            placeholder="e.g. Staff Selection Commission (SSC)"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="categoryId">Category</Label>
          <select
            id="categoryId"
            name="categoryId"
            required
            defaultValue={initialValues?.categoryId ?? categories[0]?.id ?? ""}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="countryCode">Country (ISO Code)</Label>
          <Input
            id="countryCode"
            name="countryCode"
            required
            maxLength={2}
            defaultValue={
              initialValues?.countryCode ?? APP_CONFIG.defaultCountryCode
            }
            readOnly
            className="bg-muted"
          />
          <p className="text-xs text-muted-foreground">
            MVP is restricted to India (IN).
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="officialSourceUrl">Official Source URL</Label>
          <Input
            id="officialSourceUrl"
            name="officialSourceUrl"
            type="url"
            defaultValue={initialValues?.officialSourceUrl ?? ""}
            placeholder="https://..."
          />
          <p className="text-xs text-muted-foreground">
            Required before marking verified or publishing. Leave blank if not
            known yet.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="applicationOpenDate">
            Application Open Date (IST)
          </Label>
          <Input
            id="applicationOpenDate"
            name="applicationOpenDate"
            type="datetime-local"
            defaultValue={initialValues?.applicationOpenDate ?? ""}
          />
          <p className="text-xs text-muted-foreground">
            Leave empty if not stated. Interpreted in Asia/Kolkata (IST).
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="applicationDeadline">
            Application Deadline (IST)
          </Label>
          <Input
            id="applicationDeadline"
            name="applicationDeadline"
            type="datetime-local"
            defaultValue={initialValues?.applicationDeadline ?? ""}
          />
          <p className="text-xs text-muted-foreground">
            Leave empty if not stated. Interpreted in Asia/Kolkata (IST).
          </p>
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="fee">Application Fee</Label>
          <Input
            id="fee"
            name="fee"
            maxLength={500}
            defaultValue={initialValues?.fee ?? ""}
            placeholder="e.g. ₹100 (SC/ST/PwBD/Women: Exempted) — leave blank if not stated"
          />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            name="description"
            required
            minLength={10}
            maxLength={10000}
            rows={5}
            defaultValue={initialValues?.description ?? ""}
            placeholder="Factual summary based strictly on the official notification."
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
