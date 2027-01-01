import {
  ExtractedOpportunitySchema,
  type ExtractedOpportunityPayload,
  type NoticeKind,
} from "@/lib/intelligence/types";

export interface StrategyInput {
  sourceUrl: string;
  organisationHint: string;
  categorySlugHint: string;
  titleHint?: string | null;
  descriptionHint?: string | null;
  docKind?: string;
  text: string;
}

const BOILERPLATE_TITLE_RE =
  /^(loading page|skip to main content|home\s+about\s+us|page contents|visual identity|student program site|government of india\s+skip|this teaser video|information.*cyberangriff|informationen.*cyberangriff|©|how to get a grant|managing your grant|how to register for|apply for funding|before you apply|funding finder|institute kyc|dno\s*\/\s*sno\s*registration\s*faq|ministry\/department\/state grievance|process flow for.*aadhaar|find a programme|host a .*fellowship|open vacancies|untitled|index of|request rejected|access denied|403 forbidden|404|page not found)/i;

export function isBoilerplateOrNoiseTitle(
  title: string | null | undefined,
): boolean {
  if (!title) return true;
  const trimmed = title.replace(/\s+/g, " ").trim();
  if (trimmed.length < 5) return true;
  if (BOILERPLATE_TITLE_RE.test(trimmed)) return true;
  if (/skip to main content|cookie policy|javascript is required|still working — this can take a moment|datenschutzvorfall|all rights reserved/i.test(trimmed)) {
    return true;
  }
  return false;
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

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

export function normalizeDateString(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) return trimmed;

  const dmy = /\b(\d{1,2})[.\-/](\d{1,2})[.\-/](20\d{2})\b/.exec(trimmed);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  }

  const dMonY =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9}),?\s+(20\d{2})\b/.exec(
      trimmed,
    );
  if (dMonY) {
    const month = MONTH_MAP[dMonY[2]!.toLowerCase()];
    if (month) {
      return `${dMonY[3]}-${month}-${dMonY[1]!.padStart(2, "0")}`;
    }
  }

  const monDY =
    /\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/.exec(
      trimmed,
    );
  if (monDY) {
    const month = MONTH_MAP[monDY[1]!.toLowerCase()];
    if (month) {
      return `${monDY[3]}-${month}-${monDY[2]!.padStart(2, "0")}`;
    }
  }

  return null;
}

const DATE_FRAGMENT =
  "(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[.\\-/]\\d{1,2}[.\\-/]20\\d{2}|\\d{1,2}(?:st|nd|rd|th)?\\s+[A-Za-z]{3,9},?\\s+20\\d{2}|[A-Za-z]{3,9}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+20\\d{2})";

export function detectNoticeKind(text: string, url: string): NoticeKind {
  const sample = `${url} ${text.slice(0, 1800)}`.toLowerCase();
  if (/\b(withdrawn|cancelled|canceled|revoked)\b/.test(sample)) {
    return "WITHDRAWAL";
  }
  if (/\b(corrigendum|correction\s*notice|errata|rectification)\b/.test(sample)) {
    return "CORRECTION";
  }
  if (/\b(amendment|addendum|revised\s*notification|extension\s*of\s*date)\b/.test(sample)) {
    return "AMENDMENT";
  }
  if (/\b(admit\s*card|hall\s*ticket|call\s*letter|e-admit)\b/.test(sample)) {
    return "ADMIT_CARD";
  }
  if (/\b(final\s*result|result\s*declaration|merit\s*list|shortlisted\s*candidates)\b/.test(sample)) {
    return "RESULT";
  }
  if (/\b(exam(?:ination)?\s*schedule|time\s*table|calendar\s*of\s*examinations)\b/.test(sample)) {
    return "SCHEDULE";
  }
  if (/\b(notice|notification|advertisement|apply|application|recruitment|call\s*for\s*applications)\b/.test(sample)) {
    return "NOTIFICATION";
  }
  return "GENERAL";
}

export function classifyOpportunityCategory(
  text: string,
  url: string,
  fallbackSlug: string | null,
): string {
  const sample = `${url} ${text.slice(0, 2500)}`.toLowerCase();

  if (/\b(fellowship|post.?doc|research\s*associate|jrf|srf|research\s*grant)\b/.test(sample)) {
    return "fellowships";
  }
  if (/\b(scholarship|stipend|financial\s*aid|tuition\s*waiver|bursary|erasmus|fulbright|chevening|commonwealth\s*scholarship)\b/.test(sample)) {
    return "scholarships";
  }
  if (/\b(intern|internship|apprenticeship|summer\s*intern|industrial\s*training|trainee\s*programme)\b/.test(sample)) {
    return "internships";
  }
  if (/\b(hackathon|innovation\s*challenge|startup|entrepreneur|business\s*plan\s*competition|case\s*competition)\b/.test(sample)) {
    return "entrepreneurship";
  }
  if (/\b(certification|aws\s*certified|google\s*cloud|professional\s*certificate|skill\s*development|upskilling)\b/.test(sample)) {
    return "certifications";
  }
  if (/\b(admission|cuet|jee|neet|gate|cat\b|gre\b|gmat|toefl|ielts|entrance\s*test|pg\s*admission|ug\s*admission)\b/.test(sample)) {
    return "university-admissions";
  }
  if (/\b(upsc|ssc\b|ibps|sbi\s*po|rrb\b|railway\s*recruitment|state\s*psc|public\s*service\s*commission|defence|afcat|cds\b|nda\b|police\s*recruitment|constable|tet\b|ctet|civil\s*services)\b/.test(sample)) {
    return "government-exams";
  }
  if (/\b(software\s*engineer|full.?stack|product\s*manager|data\s*analyst|job\s*opening|careers|hiring|full.?time\s*role)\b/.test(sample)) {
    return "private-jobs";
  }
  return fallbackSlug || "government-exams";
}

function extractCommonDates(
  text: string,
  provenances: Record<string, string>,
) {
  const openRaw = matchFirst(text, [
    new RegExp(
      `Dates for submission of online applications\\s+(${DATE_FRAGMENT})`,
      "i",
    ),
    new RegExp(
      `(?:will\\s+open\\s+on|opens?\\s+on|Application\\s*(?:Open|Start|Opens)(?:ing)?\\s*(?:Date)?|Registration\\s*(?:Open|Start|Opens)(?:ing)?\\s*(?:Date)?)\\s*[:\\-]?\\s*(${DATE_FRAGMENT})`,
      "i",
    ),
    new RegExp(
      `Commencement of online registration\\s*[:\\-]?\\s*(${DATE_FRAGMENT})`,
      "i",
    ),
  ]);
  const closeRaw = matchFirst(text, [
    new RegExp(
      `Last date and time for receipt of online applications\\s+(${DATE_FRAGMENT})`,
      "i",
    ),
    new RegExp(
      `(?:Last\\s*Date|Closing\\s*Date|Application\\s*Deadline|Submission\\s*Deadline|Closes?(?:\\s*on)?|Applications?\\s*close(?:s|\\s*on)?|Open\\s*until|Apply\\s*by|Deadline)\\s*(?:to\\s*apply|for\\s*submission|for\\s*receipt)?\\s*[:\\-]?\\s*(${DATE_FRAGMENT})`,
      "i",
    ),
  ]);
  const closeTimeRaw = matchFirst(text, [
    /Last date and time for receipt of online applications\s+\d{2}[.\-/]\d{2}[.\-/]\d{4}\s*\((\d{2}:\d{2})\s*hours\)/i,
    /(\d{2}:\d{2})\s*(?:hours|hrs)\s*IST/i,
  ]);
  const admitCardRaw = matchFirst(text, [
    new RegExp(
      `(?:Admit\\s*Card|Hall\\s*Ticket)\\s*(?:Release|Date|Available)?\\s*[:\\-]?\\s*(${DATE_FRAGMENT})`,
      "i",
    ),
  ]);
  const resultRaw = matchFirst(text, [
    new RegExp(
      `(?:Result|Final\\s*Result)\\s*(?:Date|Declaration|Announcement)?\\s*[:\\-]?\\s*(${DATE_FRAGMENT})`,
      "i",
    ),
  ]);

  const openDate = normalizeDateString(openRaw);
  const closeDate = normalizeDateString(closeRaw);
  const admitCardDate = normalizeDateString(admitCardRaw);
  const resultDate = normalizeDateString(resultRaw);

  if (openDate && openRaw) provenances.applicationOpenDate = openRaw;
  if (closeDate && closeRaw) provenances.applicationCloseDate = closeRaw;
  if (admitCardDate && admitCardRaw) provenances.admitCardDate = admitCardRaw;
  if (resultDate && resultRaw) provenances.resultDate = resultRaw;

  return { openDate, closeDate, closeTimeRaw, admitCardDate, resultDate };
}

function extractUniversalFields(input: StrategyInput) {
  const text = input.text;
  const provenances: Record<string, string> = {};

  const noticeKind = detectNoticeKind(text, input.sourceUrl);
  const classifiedCategory = classifyOpportunityCategory(
    text,
    input.sourceUrl,
    input.categorySlugHint,
  );

  const advNo = matchFirst(text, [
    /(F\.\s*No\.?\s*[A-Z0-9\-/]+)/i,
    /(CRP\s*[A-Z\-/0-9]+)/i,
    /(CEN\s*No\.?\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
    /(Advertisement\s*No\.?\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
    /(Advt\.?\s*No\.?\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
    /(Notification\s*No\.?\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
    /(Scheme\s*(?:ID|Code)\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
    /(Job\s*(?:ID|Req)\s*[:\-]?\s*[A-Z0-9\-/]+)/i,
  ]);
  if (advNo) provenances.advertisementNumber = advNo;

  const hintedTitle =
    input.titleHint && !isBoilerplateOrNoiseTitle(input.titleHint)
      ? input.titleHint.replace(/\s+/g, " ").trim()
      : null;

  const regexTitle = matchFirst(text, [
    /(Combined Graduate Level Examination,\s*20\d{2})/i,
    /(Civil Services Examination,\s*20\d{2})/i,
    /(Common Recruitment Process[^\n]{5,90})/i,
    /([A-Z][A-Za-z0-9\s,&\-()/]{4,90}(?:Examination|Recruitment|Scholarship|Fellowship|Internship|Apprenticeship|Hackathon|Challenge|Programme|Program|Grant|Admission)[A-Za-z0-9\s,&\-()/]*(?:20\d{2})?)/,
    /NOTICE\s+([A-Z][A-Za-z0-9\s,&\-()]+20\d{2})/,
    /^([^\n]{10,120})/,
  ]);

  const title = hintedTitle ?? regexTitle;
  if (title) provenances.title = title.slice(0, 120);

  const { openDate, closeDate, closeTimeRaw, admitCardDate, resultDate } =
    extractCommonDates(text, provenances);

  const fee = matchFirst(text, [
    /Fee payable:\s*([^\n]+(?:\n[^\n]+exempted[^\n]*)?)/i,
    /Application\s*Fee\s*[:\-]?\s*([^\n.]+)/i,
    /Registration\s*Fee\s*[:\-]?\s*([^\n.]+)/i,
    /Tuition\s*Fee\s*[:\-]?\s*([^\n.]+)/i,
  ]);
  if (fee) provenances.fee = fee.slice(0, 120);

  const vacancies = matchFirst(text, [
    /Tentative vacancies:\s*([^\n.]+)/i,
    /(?:Total\s*)?Vacancies\s*[:\-]?\s*([^\n.]+)/i,
    /Openings?\s*[:\-]?\s*(\d+)/i,
    /(?:Number of\s*)?Awards?\s*[:\-]?\s*([^\n.]+)/i,
  ]);
  if (vacancies) provenances.vacancies = vacancies.slice(0, 100);

  const ageCutoffRaw = matchFirst(text, [
    /Age limit\s*\(As on\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4})\)/i,
    /Age\s*\(As on\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4})\)/i,
  ]);
  const ageCutoff = normalizeDateString(ageCutoffRaw);
  const ageRangeMatch = /(\d{2})\s*(?:-|to)\s*(\d{2})\s*years/i.exec(text);
  if (ageRangeMatch) provenances.ageLimits = ageRangeMatch[0];

  const eduQualification = matchFirst(text, [
    /Essential Educational Qualifications[^:]*:\s*([^\n]+(?:\n[^\n]+){0,3})/i,
    /(Bachelor(?:'|’|‛|`)?s Degree from a recognized University[^\n.]*)/i,
    /(Graduate in any discipline[^\n.]*)/i,
    /(?:Eligibility|Educational\s*Qualification|Qualifications?|Requirements?)\s*[:\-]?\s*([^\n]+(?:\n[^\n]+){0,2})/i,
  ]);
  if (eduQualification) {
    provenances.educationalQualifications = eduQualification.slice(0, 120);
  }

  const nationality = matchFirst(text, [
    /4\.\s*Nationality\/Citizenship:\s*([^\n]+(?:\n[^\n]+){0,4})/i,
    /(?:Nationality|Citizenship)\s*[:\-]?\s*([^\n.]+)/i,
    /(open to (?:all nationalities|citizens of|international students)[^\n.]+)/i,
  ]);
  if (nationality) provenances.nationalityRequirements = nationality.slice(0, 120);

  const ageRelaxation = matchFirst(text, [
    /5\.2\s*Permissible relaxation in upper age limit[^\n]*\n([^\n]+(?:\n[^\n]+){0,6})/i,
    /Age\s*Relaxation\s*[:\-]?\s*([^\n]+)/i,
  ]);
  if (ageRelaxation) provenances.ageRelaxation = ageRelaxation.slice(0, 120);

  const experience = matchFirst(text, [
    /Experience\s*[:\-]?\s*([^\n.]+)/i,
    /(\d+\+?\s*(?:to|-)\s*\d+\s*years?\s*(?:of)?\s*experience)/i,
  ]);
  if (experience) provenances.experienceRequirements = experience.slice(0, 120);

  const physical = matchFirst(text, [
    /(?:Physical\s*(?:Standard|Efficiency|Requirements?)|Medical\s*Standards?)\s*[:\-]?\s*([^\n]+(?:\n[^\n]+){0,1})/i,
  ]);
  if (physical) {
    provenances.physicalOrMedicalRequirements = physical.slice(0, 120);
  }

  const examDates = matchFirst(text, [
    /(Tentative Schedule of Tier-I[^\n]+(?:\nTentative Schedule of Tier-II[^\n]+)?)/i,
    /(?:Exam(?:ination)?\s*Dates?|Test\s*Dates?)\s*[:\-]?\s*([^\n.]+)/i,
  ]);
  if (examDates) provenances.examinationDates = examDates.slice(0, 120);

  const selectionProcedure = matchFirst(text, [
    /(Scheme of Examination[^\n]+(?:\n[^\n]+){0,3})/i,
    /(?:Selection\s*(?:Process|Procedure|Criteria)|Tier-I \(Computer Based Examination\))\s*[:\-]?\s*([^\n]+)/i,
  ]);
  if (selectionProcedure) {
    provenances.selectionProcedure = selectionProcedure.slice(0, 120);
  }

  const syllabus = matchFirst(text, [
    /(?:Syllabus|Indicative\s*Syllabus|Topics\s*Covered)\s*[:\-]?\s*([^\n]+(?:\n[^\n]+){0,2})/i,
  ]);
  if (syllabus) provenances.syllabusSummary = syllabus.slice(0, 120);

  const requiredDocuments = matchFirst(text, [
    /(Document Verification[^\n]+(?:\n[^\n]+){0,2})/i,
    /(?:Documents\s*Required|Required\s*Documents)\s*[:\-]?\s*([^\n]+)/i,
    /(Matriculation\/Secondary Examination Certificate[^\n]+)/i,
  ]);
  if (requiredDocuments) {
    provenances.requiredDocuments = requiredDocuments.slice(0, 120);
  }

  const revisionNotes =
    noticeKind === "AMENDMENT" ||
    noticeKind === "CORRECTION" ||
    noticeKind === "WITHDRAWAL"
      ? matchFirst(text, [
          /(?:Corrigendum|Amendment|Addendum|Withdrawal|Extension)[^\n:]*[:\-]?\s*([^\n]{10,200})/i,
        ])
      : null;

  const cleanLinesForDesc = text
    .split("\n")
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 25 &&
        !/^(skip to|loading page|cookie|©|privacy policy|in this section|share on|follow us)/i.test(
          l,
        ),
    );

  const usedHintedDesc =
    Boolean(input.descriptionHint) &&
    input.descriptionHint!.trim().length >= 40 &&
    !isBoilerplateOrNoiseTitle(input.descriptionHint);

  const cleanDescription = usedHintedDesc
    ? input.descriptionHint!.replace(/\s+/g, " ").trim().slice(0, 1200)
    : cleanLinesForDesc.slice(0, 12).join("\n").trim().slice(0, 1200) ||
      text.slice(0, 1200).trim() ||
      null;

  if (cleanDescription && cleanDescription.length >= 40 && !provenances.description) {
    provenances.description = (
      usedHintedDesc ? cleanDescription : (cleanLinesForDesc[0] ?? cleanDescription)
    ).slice(0, 120);
  }

  return ExtractedOpportunitySchema.parse({
    title: title ? title.slice(0, 160) : null,
    organisation: input.organisationHint || null,
    countryCode: null,
    region: null,
    categorySlug: classifiedCategory,
    noticeKind,
    examinationOrRecruitmentName: title ? title.slice(0, 160) : null,
    advertisementNumber: advNo,
    description: cleanDescription,
    vacancies,
    eligibilityCriteriaSummary: eduQualification ?? experience,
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
    experienceRequirements: experience,
    physicalOrMedicalRequirements: physical,
    applicationOpenDate: openDate,
    applicationCloseDate: closeDate,
    applicationCloseTimeIST: closeTimeRaw,
    examinationDates: examDates,
    admitCardDate,
    resultDate,
    fee,
    selectionProcedure,
    syllabusSummary: syllabus,
    requiredDocuments,
    correctionOrRevisionNotes: revisionNotes,
    officialApplicationUrl: input.sourceUrl.includes("ssc.gov.in")
      ? "https://ssc.gov.in"
      : input.sourceUrl,
    officialNotificationUrl: input.sourceUrl,
    importantInstructions: null,
    fieldProvenances: provenances,
  });
}

const universalStrategy: DeterministicExtractionStrategy = {
  strategyId: "universal-strategy-v2",
  categorySlugs: [
    "university-admissions",
    "certifications",
    "entrepreneurship",
    "fellowships",
    "scholarships",
    "private-jobs",
    "internships",
    "government-exams",
  ],
  extract: extractUniversalFields,
};

const STRATEGIES: DeterministicExtractionStrategy[] = [universalStrategy];

export function resolveDeterministicStrategy(
  categorySlug: string,
): DeterministicExtractionStrategy {
  return (
    STRATEGIES.find((s) => s.categorySlugs.includes(categorySlug)) ??
    universalStrategy
  );
}
