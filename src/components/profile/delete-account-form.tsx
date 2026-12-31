"use client";

import { useActionState } from "react";
import type { ProfileActionState } from "@/app/profile/actions";
import { deleteAccountAction } from "@/app/profile/delete-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface DeleteAccountFormProps {
  isAdmin: boolean;
  hasPasswordAccount: boolean;
}

const initialState: ProfileActionState = { error: null, success: null };

export function DeleteAccountForm({
  isAdmin,
  hasPasswordAccount,
}: DeleteAccountFormProps) {
  const [state, formAction, isPending] = useActionState(
    deleteAccountAction,
    initialState,
  );

  if (isAdmin) {
    return (
      <p className="text-sm text-muted-foreground">
        Admin accounts cannot be deleted via self-service in this milestone to
        preserve opportunity verification and audit log integrity.
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Deleting your account permanently removes your user account, profile,
        consent records, and active sessions. An anonymized, keyed-HMAC deletion
        timestamp is retained for 365 days for compliance without any personal
        information.
      </p>

      {state.error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="confirmation">
            Type <span className="font-mono font-semibold">DELETE</span> to
            confirm
          </Label>
          <Input
            id="confirmation"
            name="confirmation"
            required
            pattern="DELETE"
            placeholder="DELETE"
            autoComplete="off"
          />
        </div>

        {hasPasswordAccount && (
          <div className="space-y-2">
            <Label htmlFor="currentPassword">Current password</Label>
            <Input
              id="currentPassword"
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
            />
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="destructive" disabled={isPending}>
          {isPending ? "Deleting account..." : "Permanently Delete Account"}
        </Button>
      </div>
    </form>
  );
}
