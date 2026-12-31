import type { RuleSetEvaluationInput } from "@/lib/eligibility/engine/evaluate";

export const SSC_CGL_2026_SOURCE_META = {
  opportunityTitle: "Combined Graduate Level Examination, 2026",
  organisation: "Staff Selection Commission (SSC)",
  countryCode: "IN",
  categorySlug: "government-exams",
  notificationNumber: "F. No. HQ-C11018/1/2026-C-1",
  publishedAt: new Date("2026-05-21T00:00:00.000Z"),
  sourceUrl:
    "https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_cgl_2026.pdf",
  contentHash:
    "54a01dda220cb8836f19983908e1f3fd14ddba8286781765a02765728a89e070",
  archiveRef: "Notice_of_adv_cgl_2026.pdf",
  fee: "₹100/- (Women, SC, ST, PwBD, and eligible Ex-Servicemen exempted)",
  scopeCode: "ASO_CSS_LEVEL7",
  scopeName: "Assistant Section Officer (Central Secretariat Service)",
  cycleLabel: "2026",
  adapterId: "gov-exam-in",
  adapterVersion: "1.0.0",
  applicationTimezone: "Asia/Kolkata",
  applicationOpenAt: new Date("2026-05-20T18:30:00.000Z"), // 2026-05-21 00:00 IST (opening hour NOT_STATED)
  applicationOpenPrecision: "DATE_ONLY",
  applicationCloseAt: new Date("2026-06-22T17:30:00.000Z"), // 2026-06-22 23:00 IST
  applicationClosePrecision: "DATETIME",
} as const;

export function buildSscCgl2026AsoCssCriteriaConfig() {
  return [
    {
      type: "AGE_RANGE" as const,
      label: "Age Limit (20–30 years as on 01-08-2026)",
      mandatory: true,
      sortOrder: 1,
      config: {
        type: "AGE_RANGE" as const,
        cutoffDate: "2026-08-01",
        timezone: "Asia/Kolkata",
        minAgeYears: 20,
        maxAgeYears: 30,
        minAgeInclusive: true,
        maxAgeBoundary: "STRICT_UNDER_MAX" as const,
        explicitMinDobInclusive: "1996-08-02",
        explicitMaxDobInclusive: "2006-08-01",
        modifiers: [
          {
            id: "CODE_01_SC_ST",
            code: "01",
            label: "SC/ST (+5 years)",
            match: { reservationCategories: ["SC", "ST"] },
            extraMaxYears: 5,
            combinableWithIds: [],
            requiresConfirmation: true,
            confirmationKey: "categoryCertificateConfirmed",
            confirmationPrompt:
              "Confirm you hold a valid SC/ST certificate per Para 6.1–6.2.",
            provenanceRef: "Page 7 Table 5.2 (Code 01), Page 10 Para 6.1",
          },
          {
            id: "CODE_02_OBC_NCL",
            code: "02",
            label: "OBC-NCL (+3 years)",
            match: { reservationCategories: ["OBC_NCL"] },
            extraMaxYears: 3,
            combinableWithIds: [],
            requiresConfirmation: true,
            confirmationKey: "obcNclCertificateConfirmed",
            confirmationPrompt:
              "Confirm non-creamy layer OBC status as on closing date (Para 6.5).",
            provenanceRef: "Page 7 Table 5.2 (Code 02), Page 11 Para 6.5",
          },
          {
            id: "CODE_03_PWBD_GEN_EWS",
            code: "03",
            label: "PwBD General/EWS (+10 years)",
            match: {
              reservationCategories: ["GENERAL", "EWS"],
              requiresDisability: true,
            },
            extraMaxYears: 10,
            combinableWithIds: [],
            requiresConfirmation: true,
            confirmationKey: "pwbdSuitabilityConfirmed",
            confirmationPrompt:
              "Confirm PwBD certificate and post suitability per DEPwD Notification 38-16/2020-DD-III.",
            provenanceRef:
              "Page 5 Para 3.4, Page 7 Table 5.2 (Code 03), Page 10 Para 6.3",
          },
          {
            id: "CODE_04_PWBD_OBC_NCL",
            code: "04",
            label: "PwBD OBC-NCL (+13 years)",
            match: {
              reservationCategories: ["OBC_NCL"],
              requiresDisability: true,
            },
            extraMaxYears: 13,
            combinableWithIds: [],
            requiresConfirmation: true,
            confirmationKey: "pwbdObcNclConfirmed",
            confirmationPrompt:
              "Confirm PwBD + OBC-NCL certificates and post suitability.",
            provenanceRef:
              "Page 5 Para 3.4, Page 7 Table 5.2 (Code 04), Page 11 Para 6.5",
          },
          {
            id: "CODE_05_PWBD_SC_ST",
            code: "05",
            label: "PwBD SC/ST (+15 years)",
            match: {
              reservationCategories: ["SC", "ST"],
              requiresDisability: true,
            },
            extraMaxYears: 15,
            combinableWithIds: [],
            requiresConfirmation: true,
            confirmationKey: "pwbdScStConfirmed",
            confirmationPrompt:
              "Confirm PwBD + SC/ST certificates and post suitability.",
            provenanceRef:
              "Page 5 Para 3.4, Page 7 Table 5.2 (Code 05), Page 10 Para 6.3",
          },
        ],
      },
      provenance: {
        pageReference: "Page 2, 6–7, 10–11",
        sectionReference: "Para 5.1(ii), Para 5.2, Para 6.1–6.5",
        tableReference: "Table 2.2 S. No. 1, Table 5.2 Codes 01–05",
        sourceNote:
          "Base age 20–30 as on 01-08-2026 (02-08-1996 to 01-08-2006). Group C codes 10–13 excluded.",
      },
    },
    {
      type: "EDUCATION_LEVEL" as const,
      label: "Essential Educational Qualification (as on 01-08-2026)",
      mandatory: true,
      sortOrder: 2,
      config: {
        type: "EDUCATION_LEVEL" as const,
        cutoffDate: "2026-08-01",
        allowedCompletedLevels: [
          "GRADUATE" as const,
          "POSTGRADUATE" as const,
          "DOCTORATE" as const,
        ],
        allowCurrentlyEnrolled: true,
        enrolledAllowedLevels: ["UNDERGRADUATE" as const],
        requireCompletionEvidence: true,
        enrolledConditionNote:
          "Final-year appearing candidates may apply, but qualifying exam result must be declared on or before 01-08-2026 (Para 8.5 & 8.8).",
      },
      provenance: {
        pageReference: "Page 16–17",
        sectionReference: "Para 8.4.1, Para 8.5, Para 8.8",
        tableReference: null,
        sourceNote:
          "Bachelor's Degree completed with result declared on or before 01-08-2026.",
      },
    },
    {
      type: "FIELD_OF_STUDY" as const,
      label: "Bachelor's Degree in Any Discipline",
      mandatory: true,
      sortOrder: 3,
      config: {
        type: "FIELD_OF_STUDY" as const,
        mode: "ANY" as const,
        allowedValues: [],
        description:
          "Bachelor's Degree from a recognized University or equivalent.",
      },
      provenance: {
        pageReference: "Page 16",
        sectionReference: "Para 8.4.1",
        tableReference: null,
        sourceNote:
          "All other posts: Bachelor's Degree from a recognized University or equivalent.",
      },
    },
    {
      type: "CITIZENSHIP" as const,
      label: "Nationality / Citizenship",
      mandatory: true,
      sortOrder: 4,
      config: {
        type: "CITIZENSHIP" as const,
        allowedStatuses: [
          "CITIZEN_OF_INDIA",
          "SUBJECT_OF_NEPAL",
          "SUBJECT_OF_BHUTAN",
          "ELIGIBLE_MIGRANT_WITH_GOI_CERT",
        ],
        requiresEligibilityCertificateForNonCitizens: true,
        sessionOnlyConfirmationKey: "nationalityConfirmed",
        confirmationPrompt:
          "Confirm you meet Para 4.1–4.2 nationality/citizenship requirements (Citizen of India, or Nepal/Bhutan/eligible migrant with GoI certificate).",
      },
      provenance: {
        pageReference: "Page 6",
        sectionReference: "Para 4.1, Para 4.2",
        tableReference: null,
        sourceNote:
          "Para 4.3 (BRO male-only) is not applicable to ASO_CSS_LEVEL7. No domicile restriction applies.",
      },
    },
  ];
}

/**
 * Helper for unit testing the pure engine directly against the pilot rule set.
 */
export function buildPilotRuleSetEvaluationInput(
  overrides: Partial<RuleSetEvaluationInput> = {},
): RuleSetEvaluationInput {
  const criteria = buildSscCgl2026AsoCssCriteriaConfig().map((c, idx) => ({
    id: `crit_pilot_${idx + 1}`,
    type: c.type,
    label: c.label,
    mandatory: c.mandatory,
    sortOrder: c.sortOrder,
    config: c.config,
    provenances: [
      {
        sourceDocumentId: "src_cgl_2026",
        sourceDocumentVersionId: "srcv_cgl_2026_v1",
        documentTitle: SSC_CGL_2026_SOURCE_META.opportunityTitle,
        documentVersion: 1,
        contentHash: SSC_CGL_2026_SOURCE_META.contentHash,
        verificationStatus: "VERIFIED",
        pageReference: c.provenance.pageReference,
        sectionReference: c.provenance.sectionReference,
        tableReference: c.provenance.tableReference,
        sourceNote: c.provenance.sourceNote,
      },
    ],
  }));

  return {
    id: "rs_pilot_aso_css_v1",
    version: 1,
    status: "APPROVED",
    cycleLabel: SSC_CGL_2026_SOURCE_META.cycleLabel,
    scopeCode: SSC_CGL_2026_SOURCE_META.scopeCode,
    scopeName: SSC_CGL_2026_SOURCE_META.scopeName,
    adapterId: SSC_CGL_2026_SOURCE_META.adapterId,
    adapterVersion: SSC_CGL_2026_SOURCE_META.adapterVersion,
    applicationOpenAt: SSC_CGL_2026_SOURCE_META.applicationOpenAt,
    applicationOpenPrecision:
      SSC_CGL_2026_SOURCE_META.applicationOpenPrecision,
    applicationCloseAt: SSC_CGL_2026_SOURCE_META.applicationCloseAt,
    applicationClosePrecision:
      SSC_CGL_2026_SOURCE_META.applicationClosePrecision,
    sources: [
      {
        sourceDocumentId: "src_cgl_2026",
        sourceDocumentVersionId: "srcv_cgl_2026_v1",
        role: "PRIMARY",
        verificationStatus: "VERIFIED",
        contentHash: SSC_CGL_2026_SOURCE_META.contentHash,
        version: 1,
      },
    ],
    criteria,
    ...overrides,
  };
}
