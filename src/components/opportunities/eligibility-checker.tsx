"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EligibilityEvaluationResult } from "@/lib/eligibility/engine/evaluate";

export interface ModifierConfirmationOption {
  key: string;
  label: string;
  prompt: string;
}

export interface ScopeOption {
  scopeCode: string;
  scopeName: string;
  cycleLabel: string | null;
  version: number;
  hasCitizenshipCriterion: boolean;
  hasAttemptLimit: boolean;
  requiresCompletionEvidence: boolean;
  confirmationOptions: ModifierConfirmationOption[];
}

interface EligibilityCheckerProps {
  opportunityId: string;
  isAuthenticated: boolean;
  scopes: ScopeOption[];
  officialSourceUrl: string | null;
}

export function EligibilityChecker({
  opportunityId,
  isAuthenticated,
  scopes,
  officialSourceUrl,
}: EligibilityCheckerProps) {
  const [selectedScope, setSelectedScope] = useState(
    scopes[0]?.scopeCode ?? "",
  );
  const [nationalityConfirmed, setNationalityConfirmed] = useState<
    "" | "yes" | "no"
  >("");
  const [qualifyingResultDeclared, setQualifyingResultDeclared] = useState<
    "" | "yes" | "no"
  >("");
  const [resultDeclarationDate, setResultDeclarationDate] = useState("");
  const [attemptsUsed, setAttemptsUsed] = useState("");
  const [confirmations, setConfirmations] = useState<Record<string, boolean>>(
    {},
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EligibilityEvaluationResult | null>(
    null,
  );

  if (scopes.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
        Eligibility check not available.
      </div>
    );
  }

  const activeScope = scopes.find((s) => s.scopeCode === selectedScope);

  async function handleEvaluate() {
    setError(null);
    setLoading(true);
    try {
      const sessionInputs: Record<string, unknown> = {};
      if (nationalityConfirmed === "yes") {
        sessionInputs.nationalityConfirmed = true;
      } else if (nationalityConfirmed === "no") {
        sessionInputs.nationalityConfirmed = false;
      }
      if (qualifyingResultDeclared === "yes") {
        sessionInputs.qualifyingResultDeclared = true;
      } else if (qualifyingResultDeclared === "no") {
        sessionInputs.qualifyingResultDeclared = false;
      }
      if (resultDeclarationDate) {
        sessionInputs.resultDeclarationDate = resultDeclarationDate;
      }
      if (attemptsUsed !== "") {
        sessionInputs.attemptsUsed = Number(attemptsUsed);
      }
      for (const opt of activeScope?.confirmationOptions ?? []) {
        if (confirmations[opt.key]) {
          sessionInputs[opt.key] = true;
        }
      }

      const res = await fetch(`/api/opportunities/${opportunityId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scopeCode: selectedScope, sessionInputs }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to check eligibility.");
        return;
      }
      setResult(data as EligibilityEvaluationResult);
    } catch {
      setError("Network error while checking eligibility.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 rounded-md border p-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">Eligibility Check</h2>
        <p className="text-xs text-muted-foreground">
          Deterministic check based on your saved profile and verified official
          rules. Session-only confirmations below are not stored in your profile.
        </p>
      </div>

      {!isAuthenticated ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Sign in and complete your profile to check your eligibility.
          </p>
          <Link href="/sign-in">
            <Button size="sm">Sign in to check eligibility</Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="scopeSelect">Post / Track Scope</Label>
              <select
                id="scopeSelect"
                value={selectedScope}
                onChange={(e) => {
                  setSelectedScope(e.target.value);
                  setConfirmations({});
                }}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                {scopes.map((s) => (
                  <option key={s.scopeCode} value={s.scopeCode}>
                    {s.scopeName} ({s.scopeCode}) — v{s.version}
                    {s.cycleLabel ? ` [${s.cycleLabel}]` : ""}
                  </option>
                ))}
              </select>
            </div>

            {activeScope?.hasCitizenshipCriterion && (
              <div className="space-y-2">
                <Label htmlFor="nationalityConfirmed">
                  Nationality / Citizenship Confirmed?
                </Label>
                <select
                  id="nationalityConfirmed"
                  value={nationalityConfirmed}
                  onChange={(e) =>
                    setNationalityConfirmed(
                      e.target.value as "" | "yes" | "no",
                    )
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                >
                  <option value="">Not answered</option>
                  <option value="yes">
                    Yes, I meet the official nationality/citizenship clauses
                  </option>
                  <option value="no">No</option>
                </select>
              </div>
            )}

            {activeScope?.requiresCompletionEvidence && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="qualifyingResultDeclared">
                    Qualifying Degree Result Declared?
                  </Label>
                  <select
                    id="qualifyingResultDeclared"
                    value={qualifyingResultDeclared}
                    onChange={(e) =>
                      setQualifyingResultDeclared(
                        e.target.value as "" | "yes" | "no",
                      )
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                  >
                    <option value="">Not answered</option>
                    <option value="yes">Yes</option>
                    <option value="no">No / Awaiting result</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="resultDeclarationDate">
                    Result Declaration Date (if declared)
                  </Label>
                  <Input
                    id="resultDeclarationDate"
                    type="date"
                    value={resultDeclarationDate}
                    onChange={(e) => setResultDeclarationDate(e.target.value)}
                  />
                </div>
              </>
            )}

            {activeScope?.hasAttemptLimit && (
              <div className="space-y-2">
                <Label htmlFor="attemptsUsed">Attempts Already Used</Label>
                <Input
                  id="attemptsUsed"
                  type="number"
                  min={0}
                  value={attemptsUsed}
                  onChange={(e) => setAttemptsUsed(e.target.value)}
                />
              </div>
            )}
          </div>

          {(activeScope?.confirmationOptions.length ?? 0) > 0 && (
            <fieldset className="space-y-2 rounded-md border border-stone-200 bg-stone-50/50 p-3">
              <legend className="px-1 text-xs font-medium text-slate-700">
                Optional Supporting Certificate Confirmations (session-only)
              </legend>
              <p className="text-[11px] text-slate-500">
                Select only the specific certificate(s) that apply to you.
                Each confirmation is evaluated independently.
              </p>
              {activeScope!.confirmationOptions.map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-start gap-2 text-xs text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(confirmations[opt.key])}
                    onChange={(e) =>
                      setConfirmations((prev) => ({
                        ...prev,
                        [opt.key]: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-input"
                  />
                  <span>
                    <strong className="font-medium text-slate-900">
                      {opt.label}:
                    </strong>{" "}
                    {opt.prompt}
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="button" onClick={handleEvaluate} disabled={loading}>
            {loading ? "Checking..." : "Check Eligibility"}
          </Button>
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-4 border-t pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">Overall Outcome:</span>
            <Badge
              variant={
                result.overallOutcome === "ELIGIBLE"
                  ? "default"
                  : result.overallOutcome === "NOT_ELIGIBLE"
                    ? "destructive"
                    : "outline"
              }
            >
              {result.overallOutcome}
            </Badge>
            <span className="text-xs text-muted-foreground">
              Application Window: {result.applicationWindowStatus}
            </span>
          </div>

          <p className="text-sm">{result.summaryReason}</p>

          <ul className="space-y-2 text-sm">
            {result.criterionOutcomes.map((item) => (
              <li key={item.criterionId} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{item.label}</span>
                  <Badge
                    variant={
                      item.status === "MET"
                        ? "secondary"
                        : item.status === "NOT_MET"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {item.status}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.explanation}
                </p>
                {item.provenances.length > 0 && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Source:{" "}
                    {item.provenances
                      .map(
                        (p) =>
                          `${p.documentTitle} v${p.documentVersion} (${[p.pageReference, p.sectionReference, p.tableReference].filter(Boolean).join(", ")})`,
                      )
                      .join("; ")}
                  </p>
                )}
              </li>
            ))}
          </ul>

          {officialSourceUrl && (
            <p className="text-xs text-muted-foreground">
              Confirm all details on the{" "}
              <a
                href={officialSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                official source
              </a>{" "}
              before applying.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
