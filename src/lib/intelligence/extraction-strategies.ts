import {
  ExtractedOpportunitySchema,
  type ExtractedOpportunityPayload,
} from "@/lib/intelligence/types";

export interface StrategyInput {
  sourceUrl: string;
  organisationHint: string;
  categorySlugHint: string;
  text: string;
}

export interface DeterministicExtractionStrategy {
  readonly strategyId: string;
  readonly categorySlugs: readonly string[];
  extract(input: StrategyInput): ExtractedOpportunityPayload;
}

function matchFirst(text: string, patterns: RegExp[]): string | null {
  for (const p of patterns) {
    const m = p.exec(text);
    if (m?.[1]) {
      return m[1].replace(/\s+/g, " ").trim();
    }
  }
  return null;
}

function normalizeDateString(raw: string | null): string | null {
  if (!raw) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (iso) return raw.trim();

  const dmy = /(\d{2})[.\-/](\d{2})[.\-/](\d{4})/.exec(raw);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function extractCommonDates(
  text: string,
  provenances: Record<string, string>,
) {
  const openRaw = matchFirst(text, [
    /Dates for submission of online applications\s+(\d{2}[.\-/]\d{2}[.\-/]\d{4})/i,
    /Application\s*(?:Open|Start)(?:ing)?\s*Date\s*[:\-]?\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4}|\d{4}-\d{2}-\d{2})/i,
    /Commencement of online registration\s*[:\-]?\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4})/i,
  ]);
  const closeRaw = matchFirst(text, [
    /Last date and time for receipt of online applications\s+(\d{2}[.\-/]\d{2}[.\-/]\d{4})/i,
    /(?:Last\s*Date|Closing\s*Date|Application\s*Deadline)\s*(?:to\s*apply|for\s*submission)?\s*[:\-]?\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+\s+\d{1,2},\s+20\d{2})/i,
  ]);
  const closeTimeRaw = matchFirst(text, [
    /Last date and time for receipt of online applications\s+\d{2}[.\-/]\d{2}[.\-/]\d{4}\s*\((\d{2}:\d{2})\s*hours\)/i,
    /(\d{2}:\d{2})\s*(?:hours|hrs)\s*IST/i,
  ]);

  const openDate = normalizeDateString(openRaw);
  const closeDate = normalizeDateString(closeRaw);
  if (openDate && openRaw) provenances.applicationOpenDate = openRaw;
  if (closeDate && closeRaw) provenances.applicationCloseDate = closeRaw;

  return { openDate, closeDate, closeTimeRaw };
}

const govExamStrategy: DeterministicExtractionStrategy = {
  strategyId: "gov-exam-strategy-v2",
  categorySlugs: ["government-exams"],
  extract(input) {
    const text = input.text;
    const provenances: Record<string, string> = {};

    const advNo = matchFirst(text, [
      /(F\.\s*No\.?\s*[A-Z0-9\-/]+)/i,
      /(CRP\s*[A-Z\-/0-9]+)/i,
      /(Advertisement\s*No\.?\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
      /(CEN\s*No\.?\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
    ]);
    if (advNo) provenances.advertisementNumber = advNo;

    const examTitle = matchFirst(text, [
      /(Combined Graduate Level Examination,\s*20\d{2})/i,
      /(Civil Services Examination,\s*20\d{2})/i,
      /(Common Recruitment Process[^\n]{5,80})/i,
      /NOTICE\s+([A-Z][A-Za-z0-9\s,&\-()]+20\d{2})/,
      /^([^\n]{10,120})/,
    ]);
    if (examTitle) provenances.title = examTitle;

    const { openDate, closeDate, closeTimeRaw } = extractCommonDates(
      text,
      provenances,
    );

    const fee = matchFirst(text, [
      /Fee payable:\s*([^\n]+(?:\n[^\n]+exempted[^\n]*)?)/i,
      /Application Fee\s*[:\-]?\s*([^\n]+)/i,
    ]);
    if (fee) provenances.fee = fee;

    const vacancies = matchFirst(text, [
      /Tentative vacancies:\s*([^\n.]+)/i,
      /Total Vacancies\s*[:\-]?\s*([^\n.]+)/i,
    ]);
    if (vacancies) provenances.vacancies = vacancies;

    const ageCutoffRaw = matchFirst(text, [
      /Age limit\s*\(As on\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4})\)/i,
      /Age\s*\(As on\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4})\)/i,
    ]);
    const ageCutoff = normalizeDateString(ageCutoffRaw);
    const ageRangeMatch = /(\d{2})-(\d{2})\s*years/i.exec(text);
    if (ageRangeMatch) provenances.ageLimits = ageRangeMatch[0];

    const eduQualification = matchFirst(text, [
      /Essential Educational Qualifications[^:]*:\s*([^\n]+(?:\n[^\n]+){0,3})/i,
      /(Bachelor(?:'|’|‛|`)?s Degree from a recognized University[^\n.]*)/i,
      /(Graduate in any discipline[^\n.]*)/i,
    ]);
    if (eduQualification) {
      provenances.educationalQualifications = eduQualification.slice(0, 120);
    }

    const nationality = matchFirst(text, [
      /4\.\s*Nationality\/Citizenship:\s*([^\n]+(?:\n[^\n]+){0,4})/i,
    ]);
    if (nationality) {
      provenances.nationalityRequirements = nationality.slice(0, 120);
    }

    const ageRelaxation = matchFirst(text, [
      /5\.2\s*Permissible relaxation in upper age limit[^\n]*\n([^\n]+(?:\n[^\n]+){0,6})/i,
    ]);
    if (ageRelaxation) {
      provenances.ageRelaxation = ageRelaxation.slice(0, 120);
    }

    const examDates = matchFirst(text, [
      /(Tentative Schedule of Tier-I[^\n]+(?:\nTentative Schedule of Tier-II[^\n]+)?)/i,
    ]);
    if (examDates) provenances.examinationDates = examDates.slice(0, 120);

    const selectionProcedure = matchFirst(text, [
      /(Scheme of Examination[^\n]+(?:\n[^\n]+){0,3})/i,
      /(Tier-I \(Computer Based Examination\)[^\n]+)/i,
    ]);
    if (selectionProcedure) {
      provenances.selectionProcedure = selectionProcedure.slice(0, 120);
    }

    const requiredDocuments = matchFirst(text, [
      /(Document Verification[^\n]+(?:\n[^\n]+){0,2})/i,
      /(Matriculation\/Secondary Examination Certificate[^\n]+)/i,
    ]);
    if (requiredDocuments) {
      provenances.requiredDocuments = requiredDocuments.slice(0, 120);
    }

    return ExtractedOpportunitySchema.parse({
      title: examTitle,
      organisation: input.organisationHint || null,
      categorySlug: input.categorySlugHint || "government-exams",
      examinationOrRecruitmentName: examTitle,
      advertisementNumber: advNo,
      description: text.slice(0, 1000).trim() || null,
      vacancies,
      eligibilityCriteriaSummary: eduQualification,
      educationalQualifications: eduQualification,
      ageLimits: ageRangeMatch
        ? {
            minAgeYears: Number(ageRangeMatch[1]),
            maxAgeYears: Number(ageRangeMatch[2]),
            cutoffDate: ageCutoff,
            rawText: ageRangeMatch[0],
          }
        : null,
      ageRelaxation,
      nationalityRequirements: nationality,
      experienceRequirements: null,
      applicationOpenDate: openDate,
      applicationCloseDate: closeDate,
      applicationCloseTimeIST: closeTimeRaw,
      examinationDates: examDates,
      fee,
      selectionProcedure,
      requiredDocuments,
      officialApplicationUrl: input.sourceUrl.includes("ssc.gov.in")
        ? "https://ssc.gov.in"
        : input.sourceUrl,
      officialNotificationUrl: input.sourceUrl,
      importantInstructions: null,
      fieldProvenances: provenances,
    });
  },
};

const scholarshipFellowshipStrategy: DeterministicExtractionStrategy = {
  strategyId: "scholarship-fellowship-strategy-v1",
  categorySlugs: ["scholarships", "fellowships"],
  extract(input) {
    const text = input.text;
    const provenances: Record<string, string> = {};

    const title = matchFirst(text, [
      /([A-Z][A-Za-z0-9\s,&\-()]+(?:Scholarship|Fellowship|Grant|INSPIRE)[A-Za-z0-9\s,&\-()]*)/,
      /^([^\n]{10,120})/,
    ]);
    if (title) provenances.title = title.slice(0, 120);

    const { openDate, closeDate, closeTimeRaw } = extractCommonDates(
      text,
      provenances,
    );

    const eduQualification = matchFirst(text, [
      /Eligibility\s*[:\-]?\s*([^\n]+(?:\n[^\n]+){0,2})/i,
      /(enrolled in[^\n.]+|pursuing[^\n.]+|Bachelor'?s|Master'?s|Ph\.?D\.?[^\n.]+)/i,
    ]);
    if (eduQualification) {
      provenances.educationalQualifications = eduQualification.slice(0, 120);
    }

    const selectionProcedure = matchFirst(text, [
      /Selection\s*(?:Process|Procedure|Criteria)\s*[:\-]?\s*([^\n]+)/i,
    ]);
    if (selectionProcedure) {
      provenances.selectionProcedure = selectionProcedure.slice(0, 120);
    }

    const requiredDocuments = matchFirst(text, [
      /Documents\s*Required\s*[:\-]?\s*([^\n]+)/i,
    ]);
    if (requiredDocuments) {
      provenances.requiredDocuments = requiredDocuments.slice(0, 120);
    }

    return ExtractedOpportunitySchema.parse({
      title,
      organisation: input.organisationHint || null,
      categorySlug: input.categorySlugHint || "scholarships",
      examinationOrRecruitmentName: title,
      advertisementNumber: matchFirst(text, [
        /(Scheme\s*(?:ID|Code)\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
      ]),
      description: text.slice(0, 1000).trim() || null,
      vacancies: null,
      eligibilityCriteriaSummary: eduQualification,
      educationalQualifications: eduQualification,
      ageLimits: null,
      ageRelaxation: null,
      nationalityRequirements: matchFirst(text, [
        /(Indian\s*Citizen[^\n.]+|domicile[^\n.]+)/i,
      ]),
      experienceRequirements: null,
      applicationOpenDate: openDate,
      applicationCloseDate: closeDate,
      applicationCloseTimeIST: closeTimeRaw,
      examinationDates: null,
      fee: "Not stated",
      selectionProcedure,
      requiredDocuments,
      officialApplicationUrl: input.sourceUrl,
      officialNotificationUrl: input.sourceUrl,
      importantInstructions: null,
      fieldProvenances: provenances,
    });
  },
};

const jobInternshipStrategy: DeterministicExtractionStrategy = {
  strategyId: "job-internship-strategy-v1",
  categorySlugs: ["private-jobs", "internships"],
  extract(input) {
    const text = input.text;
    const provenances: Record<string, string> = {};

    const title = matchFirst(text, [
      /Role\s*[:\-]?\s*([^\n]{5,100})/i,
      /Position\s*[:\-]?\s*([^\n]{5,100})/i,
      /([A-Z][A-Za-z0-9\s,&\-()/]+(?:Intern|Engineer|Developer|Analyst|Fellow|Apprentice)[A-Za-z0-9\s,&\-()/]*)/,
      /^([^\n]{10,120})/,
    ]);
    if (title) provenances.title = title.slice(0, 120);

    const { openDate, closeDate, closeTimeRaw } = extractCommonDates(
      text,
      provenances,
    );

    const experience = matchFirst(text, [
      /Experience\s*[:\-]?\s*([^\n.]+)/i,
      /(\d+\+?\s*(?:to|-)\s*\d+\s*years?\s*(?:of)?\s*experience)/i,
      /(\d+\+?\s*months?\s*(?:of)?\s*(?:internship|experience))/i,
    ]);
    if (experience) provenances.experienceRequirements = experience;

    const eduQualification = matchFirst(text, [
      /(?:Qualifications?|Education|Requirements?)\s*[:\-]?\s*([^\n]+)/i,
      /(B\.?Tech|B\.?E\.?|Bachelor'?s|Master'?s|Computer Science[^\n.]+)/i,
    ]);
    if (eduQualification) {
      provenances.educationalQualifications = eduQualification.slice(0, 120);
    }

    return ExtractedOpportunitySchema.parse({
      title,
      organisation: input.organisationHint || null,
      categorySlug: input.categorySlugHint || "internships",
      examinationOrRecruitmentName: title,
      advertisementNumber: matchFirst(text, [
        /(Job\s*(?:ID|Req)\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
      ]),
      description: text.slice(0, 1000).trim() || null,
      vacancies: matchFirst(text, [/Openings?\s*[:\-]?\s*(\d+)/i]),
      eligibilityCriteriaSummary: eduQualification ?? experience,
      educationalQualifications: eduQualification,
      ageLimits: null,
      ageRelaxation: null,
      nationalityRequirements: matchFirst(text, [
        /(work\s*authorization[^\n.]+|authorized\s*to\s*work[^\n.]+)/i,
      ]),
      experienceRequirements: experience,
      applicationOpenDate: openDate,
      applicationCloseDate: closeDate,
      applicationCloseTimeIST: closeTimeRaw,
      examinationDates: null,
      fee: null,
      selectionProcedure: matchFirst(text, [
        /(Interview\s*Process[^\n.]+|Hiring\s*Process[^\n.]+)/i,
      ]),
      requiredDocuments: null,
      officialApplicationUrl: input.sourceUrl,
      officialNotificationUrl: input.sourceUrl,
      importantInstructions: null,
      fieldProvenances: provenances,
    });
  },
};

const universalFallbackStrategy: DeterministicExtractionStrategy = {
  strategyId: "universal-strategy-v1",
  categorySlugs: [
    "university-admissions",
    "certifications",
    "entrepreneurship",
  ],
  extract(input) {
    const text = input.text;
    const provenances: Record<string, string> = {};
    const title = matchFirst(text, [/^([^\n]{10,120})/]);
    if (title) provenances.title = title;

    const { openDate, closeDate, closeTimeRaw } = extractCommonDates(
      text,
      provenances,
    );

    const eduQualification = matchFirst(text, [
      /Eligibility\s*[:\-]?\s*([^\n]+)/i,
    ]);
    if (eduQualification) {
      provenances.educationalQualifications = eduQualification.slice(0, 120);
    }

    return ExtractedOpportunitySchema.parse({
      title,
      organisation: input.organisationHint || null,
      categorySlug: input.categorySlugHint || null,
      examinationOrRecruitmentName: title,
      advertisementNumber: null,
      description: text.slice(0, 1000).trim() || null,
      vacancies: null,
      eligibilityCriteriaSummary: eduQualification,
      educationalQualifications: eduQualification,
      ageLimits: null,
      ageRelaxation: null,
      nationalityRequirements: null,
      experienceRequirements: null,
      applicationOpenDate: openDate,
      applicationCloseDate: closeDate,
      applicationCloseTimeIST: closeTimeRaw,
      examinationDates: null,
      fee: matchFirst(text, [/Fee\s*[:\-]?\s*([^\n]+)/i]),
      selectionProcedure: null,
      requiredDocuments: null,
      officialApplicationUrl: input.sourceUrl,
      officialNotificationUrl: input.sourceUrl,
      importantInstructions: null,
      fieldProvenances: provenances,
    });
  },
};

const STRATEGIES: DeterministicExtractionStrategy[] = [
  govExamStrategy,
  scholarshipFellowshipStrategy,
  jobInternshipStrategy,
  universalFallbackStrategy,
];

export function resolveDeterministicStrategy(
  categorySlug: string,
): DeterministicExtractionStrategy {
  return (
    STRATEGIES.find((s) => s.categorySlugs.includes(categorySlug)) ??
    universalFallbackStrategy
  );
}
