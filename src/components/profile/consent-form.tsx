"use client";

import { useActionState } from "react";
import {
  updateConsentPreferencesAction,
  type ProfileActionState,
} from "@/app/profile/actions";
import { Button } from "@/components/ui/button";
import type { ConsentPurpose } from "@/config/privacy";

export interface ConsentSummaryItem {
  purpose: ConsentPurpose;
  title: string;
  description: string;
  active: boolean;
  lastUpdatedLabel: string;
}

interface ConsentFormProps {
  noticeVersion: string;
  items: ConsentSummaryItem[];
}

const initialState: ProfileActionState = { error: null, success: null };

export function ConsentForm({ noticeVersion, items }: ConsentFormProps) {
  const [state, formAction, isPending] = useActionState(
    updateConsentPreferencesAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="rounded-md border bg-muted/40 p-4 text-sm">
        <p className="font-medium">
          Plain-Language Privacy Notice (Version {noticeVersion})
        </p>
        <p className="mt-1 text-muted-foreground">
          We collect only the education, domicile, and optional eligibility
          details needed to show your eligibility for government examinations
          and scholarships in India. We do not collect Aadhaar, PAN, or
          uploaded documents, and we never sell or share your profile data. You
          can withdraw any consent, export your data, or delete your account at
          any time.
        </p>
      </div>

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

      <div className="space-y-3">
        {items.map((item) => (
          <label
            key={item.purpose}
            className="flex items-start gap-3 rounded-md border p-3 text-sm"
          >
            <input
              type="checkbox"
              name={`consent_${item.purpose}`}
              defaultChecked={item.active}
              className="mt-1 h-4 w-4 rounded border-input"
            />
            <div className="space-y-1">
              <p className="font-medium">{item.title}</p>
              <p className="text-xs text-muted-foreground">
                {item.description}
              </p>
              <p className="text-xs text-muted-foreground">
                Status: {item.lastUpdatedLabel}
              </p>
            </div>
          </label>
        ))}
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="outline" disabled={isPending}>
          {isPending ? "Saving preferences..." : "Save Consent Preferences"}
        </Button>
      </div>
    </form>
  );
}
