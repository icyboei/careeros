"use client";

import { useActionState } from "react";
import {
  saveProfileAction,
  type ProfileActionState,
} from "@/app/profile/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INDIA_STATES_AND_UTS } from "@/config/india-states";

export interface ProfileFormInitialValues {
  name: string;
  dateOfBirth: string;
  countryCode: string;
  preferredLanguage: string;
  educationLevel: string;
  degree: string;
  branch: string;
  graduationYear: string;
  currentlyEnrolled: boolean;
  marksType: string;
  marksValue: string;
  stateOfDomicile: string;
  reservationCategory: string;
  gender: string;
  disabilityStatus: string;
  nationality: string;
  workExperienceMonths: string;
  skills: string;
  preferredCountries: string;
  preferredSectors: string;
  careerInterests: string;
}

interface ProfileFormProps {
  initialValues: ProfileFormInitialValues;
  hasBasicConsent: boolean;
  hasOptionalEligibilityConsent: boolean;
}

const initialState: ProfileActionState = { error: null, success: null };

export function ProfileForm({
  initialValues,
  hasBasicConsent,
  hasOptionalEligibilityConsent,
}: ProfileFormProps) {
  const [state, formAction, isPending] = useActionState(
    saveProfileAction,
    initialState,
  );

  return (
    <form action={formAction} className="space-y-6">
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

      {!hasBasicConsent && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          Grant &ldquo;Basic Profile &amp; Account&rdquo; consent above before
          saving your profile.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input
            id="name"
            name="name"
            required
            minLength={2}
            maxLength={120}
            defaultValue={initialValues.name}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="dateOfBirth">Date of birth (18+)</Label>
          <Input
            id="dateOfBirth"
            name="dateOfBirth"
            type="date"
            required
            defaultValue={initialValues.dateOfBirth}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="countryCode">Country</Label>
          <Input
            id="countryCode"
            value={`${initialValues.countryCode} (India)`}
            readOnly
            className="bg-muted"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="preferredLanguage">Preferred Language</Label>
          <Input
            id="preferredLanguage"
            value={`${initialValues.preferredLanguage} (English)`}
            readOnly
            className="bg-muted"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="educationLevel">Education Level</Label>
          <select
            id="educationLevel"
            name="educationLevel"
            required
            defaultValue={initialValues.educationLevel || "UNDERGRADUATE"}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="DIPLOMA">Diploma</option>
            <option value="UNDERGRADUATE">Undergraduate (In College)</option>
            <option value="GRADUATE">Graduate</option>
            <option value="POSTGRADUATE">Postgraduate</option>
            <option value="DOCTORATE">Doctorate</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="degree">Degree</Label>
          <Input
            id="degree"
            name="degree"
            required
            minLength={2}
            maxLength={120}
            defaultValue={initialValues.degree}
            placeholder="e.g. B.Tech, B.A., B.Sc."
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="branch">Subject / Branch</Label>
          <Input
            id="branch"
            name="branch"
            required
            minLength={1}
            maxLength={120}
            defaultValue={initialValues.branch}
            placeholder="e.g. Computer Science, Economics"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="graduationYear">Graduation Year</Label>
          <Input
            id="graduationYear"
            name="graduationYear"
            type="number"
            required
            min={1950}
            max={2035}
            defaultValue={initialValues.graduationYear}
            placeholder="e.g. 2026"
          />
        </div>

        <div className="flex items-center gap-2 sm:col-span-2">
          <input
            id="currentlyEnrolled"
            name="currentlyEnrolled"
            type="checkbox"
            defaultChecked={initialValues.currentlyEnrolled}
            className="h-4 w-4 rounded border-input"
          />
          <Label htmlFor="currentlyEnrolled">
            I am currently enrolled in this programme
          </Label>
        </div>

        <div className="space-y-2">
          <Label htmlFor="marksType">Marks Format</Label>
          <select
            id="marksType"
            name="marksType"
            required
            defaultValue={initialValues.marksType || "PERCENTAGE"}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="PERCENTAGE">Percentage (0–100)</option>
            <option value="CGPA">CGPA (0–10)</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="marksValue">Marks / CGPA</Label>
          <Input
            id="marksValue"
            name="marksValue"
            type="number"
            step="0.01"
            min="0"
            max="100"
            required
            defaultValue={initialValues.marksValue}
            placeholder="e.g. 78.50 or 8.40"
          />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="stateOfDomicile">State / UT of Domicile</Label>
          <select
            id="stateOfDomicile"
            name="stateOfDomicile"
            required
            defaultValue={initialValues.stateOfDomicile}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="">Select State or Union Territory</option>
            {INDIA_STATES_AND_UTS.map((st) => (
              <option key={st.code} value={st.code}>
                {st.name} ({st.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-4 rounded-md border p-4">
        <div>
          <h3 className="text-sm font-semibold">
            Optional Eligibility Information
          </h3>
          <p className="text-xs text-muted-foreground">
            These fields are strictly optional and used only to check category,
            gender, or PwBD relaxations/eligibility in examinations and
            scholarships.
            {!hasOptionalEligibilityConsent &&
              " Grant 'Optional Eligibility Information' consent above to store these fields."}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="reservationCategory">Reservation Category</Label>
            <select
              id="reservationCategory"
              name="reservationCategory"
              disabled={!hasOptionalEligibilityConsent}
              defaultValue={
                hasOptionalEligibilityConsent
                  ? initialValues.reservationCategory
                  : ""
              }
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs disabled:opacity-50"
            >
              <option value="">Prefer not to state</option>
              <option value="GENERAL">General</option>
              <option value="OBC_NCL">OBC (NCL)</option>
              <option value="SC">SC</option>
              <option value="ST">ST</option>
              <option value="EWS">EWS</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="gender">Gender</Label>
            <select
              id="gender"
              name="gender"
              disabled={!hasOptionalEligibilityConsent}
              defaultValue={
                hasOptionalEligibilityConsent ? initialValues.gender : ""
              }
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs disabled:opacity-50"
            >
              <option value="">Prefer not to state</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="disabilityStatus">Disability (PwBD) Status</Label>
            <select
              id="disabilityStatus"
              name="disabilityStatus"
              disabled={!hasOptionalEligibilityConsent}
              defaultValue={
                hasOptionalEligibilityConsent
                  ? initialValues.disabilityStatus
                  : ""
              }
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs disabled:opacity-50"
            >
              <option value="">Prefer not to state</option>
              <option value="no">No</option>
              <option value="yes">Yes (PwBD)</option>
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-md border border-stone-200 bg-stone-50/60 p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Global Career Preferences &amp; Experience (Optional)
          </h3>
          <p className="text-xs text-slate-600">
            Used to personalize opportunity discovery, global eligibility checks,
            and CareerOS assistant answers.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="nationality">Nationality / Citizenship</Label>
            <Input
              id="nationality"
              name="nationality"
              defaultValue={initialValues.nationality}
              placeholder="e.g. Indian"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="workExperienceMonths">
              Work Experience (months)
            </Label>
            <Input
              id="workExperienceMonths"
              name="workExperienceMonths"
              type="number"
              min={0}
              max={720}
              defaultValue={initialValues.workExperienceMonths}
              placeholder="e.g. 12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="skills">Skills (comma-separated)</Label>
            <Input
              id="skills"
              name="skills"
              defaultValue={initialValues.skills}
              placeholder="e.g. Python, SQL, Public Policy"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="preferredCountries">
              Preferred Countries (ISO-2 codes)
            </Label>
            <Input
              id="preferredCountries"
              name="preferredCountries"
              defaultValue={initialValues.preferredCountries}
              placeholder="e.g. IN, US, DE, GB"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="preferredSectors">
              Preferred Sectors (comma-separated)
            </Label>
            <Input
              id="preferredSectors"
              name="preferredSectors"
              defaultValue={initialValues.preferredSectors}
              placeholder="e.g. Government, Banking, Research, Software"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="careerInterests">
              Career Interests (comma-separated)
            </Label>
            <Input
              id="careerInterests"
              name="careerInterests"
              defaultValue={initialValues.careerInterests}
              placeholder="e.g. Civil Services, Scholarships, AI"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending || !hasBasicConsent}>
          {isPending ? "Saving..." : "Save Profile"}
        </Button>
      </div>
    </form>
  );
}
