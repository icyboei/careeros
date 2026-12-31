-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('OFFICIAL_PDF_NOTICE', 'OFFICIAL_WEBPAGE', 'NOTICE_AMENDMENT', 'JOB_POSTING', 'PROGRAM_HANDBOOK', 'API_FEED');

-- CreateEnum
CREATE TYPE "SourceVerificationStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'OUTDATED', 'CONFLICTING', 'REVOKED');

-- CreateEnum
CREATE TYPE "RuleSetSourceRole" AS ENUM ('PRIMARY', 'AMENDMENT', 'SUPPLEMENTARY');

-- CreateEnum
CREATE TYPE "RuleSetStatus" AS ENUM ('DRAFT', 'APPROVED', 'SUPERSEDED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CriterionType" AS ENUM ('AGE_RANGE', 'EDUCATION_LEVEL', 'FIELD_OF_STUDY', 'ACADEMIC_SCORE', 'LOCATION', 'CITIZENSHIP', 'WORK_AUTHORIZATION', 'EXPERIENCE', 'SKILL_OR_CERTIFICATION', 'AVAILABILITY', 'INCOME_OR_FINANCIAL', 'INSTITUTION_OR_COHORT', 'ATTEMPT_LIMIT', 'DECLARATION', 'CUSTOM_ADAPTER');

-- CreateEnum
CREATE TYPE "EligibilityOutcome" AS ENUM ('ELIGIBLE', 'NOT_ELIGIBLE', 'CONDITIONAL', 'UNVERIFIED');

-- AlterTable
ALTER TABLE "category" ADD COLUMN "defaultAdapterId" TEXT;

-- Update default adapters for initial categories
UPDATE "category" SET "defaultAdapterId" = 'gov-exam-in' WHERE "slug" = 'government-exams';
UPDATE "category" SET "defaultAdapterId" = 'scholarship' WHERE "slug" = 'scholarships';

-- CreateTable
CREATE TABLE "source_document" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "sourceType" "SourceType" NOT NULL,
    "title" TEXT NOT NULL,
    "referenceCode" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "source_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_document_version" (
    "id" TEXT NOT NULL,
    "sourceDocumentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "publishedAt" DATE,
    "retrievedAt" TIMESTAMP(3) NOT NULL,
    "contentHash" TEXT NOT NULL,
    "archiveRef" TEXT NOT NULL,
    "verificationStatus" "SourceVerificationStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "verificationEvidence" TEXT,
    "verifiedByAdminId" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "supersedesVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_document_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eligibility_rule_set" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "cycleLabel" TEXT,
    "scopeCode" TEXT NOT NULL DEFAULT 'DEFAULT',
    "scopeName" TEXT NOT NULL DEFAULT 'General',
    "version" INTEGER NOT NULL,
    "status" "RuleSetStatus" NOT NULL DEFAULT 'DRAFT',
    "adapterId" TEXT NOT NULL DEFAULT 'universal-core',
    "adapterVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "engineVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "applicationTimezone" TEXT NOT NULL DEFAULT 'UTC',
    "applicationOpenAt" TIMESTAMP(3),
    "applicationOpenPrecision" TEXT,
    "applicationCloseAt" TIMESTAMP(3),
    "applicationClosePrecision" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "createdByAdminId" TEXT NOT NULL,
    "approvedByAdminId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "eligibility_rule_set_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_set_source" (
    "id" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "sourceDocumentVersionId" TEXT NOT NULL,
    "role" "RuleSetSourceRole" NOT NULL DEFAULT 'PRIMARY',
    "precedenceOrder" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "rule_set_source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eligibility_criterion" (
    "id" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "type" "CriterionType" NOT NULL,
    "label" TEXT NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL,
    "config" JSONB NOT NULL,

    CONSTRAINT "eligibility_criterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "criterion_source_provenance" (
    "id" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "sourceDocumentVersionId" TEXT NOT NULL,
    "pageReference" TEXT,
    "sectionReference" TEXT NOT NULL,
    "tableReference" TEXT,
    "sourceNote" TEXT NOT NULL,

    CONSTRAINT "criterion_source_provenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eligibility_evaluation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "ruleSetId" TEXT NOT NULL,
    "ruleSetVersion" INTEGER NOT NULL,
    "cycleLabel" TEXT,
    "scopeCode" TEXT NOT NULL,
    "scopeName" TEXT NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "adapterId" TEXT NOT NULL,
    "adapterVersion" TEXT NOT NULL,
    "sourceSnapshot" JSONB NOT NULL,
    "criteriaSnapshot" JSONB NOT NULL,
    "profileUpdatedAt" TIMESTAMP(3),
    "overallOutcome" "EligibilityOutcome" NOT NULL,
    "applicationWindowStatus" TEXT NOT NULL,
    "criterionOutcomes" JSONB NOT NULL,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eligibility_evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "source_document_opportunityId_idx" ON "source_document"("opportunityId");

-- CreateIndex
CREATE INDEX "source_document_version_verificationStatus_idx" ON "source_document_version"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "source_document_version_sourceDocumentId_version_key" ON "source_document_version"("sourceDocumentId", "version");

-- CreateIndex
CREATE INDEX "eligibility_rule_set_lookup_idx" ON "eligibility_rule_set"("opportunityId", "scopeCode", "status", "effectiveFrom", "effectiveTo");

-- CreateIndex
CREATE UNIQUE INDEX "eligibility_rule_set_opportunityId_scopeCode_version_key" ON "eligibility_rule_set"("opportunityId", "scopeCode", "version");

-- CreateIndex
CREATE UNIQUE INDEX "rule_set_source_ruleSetId_sourceDocumentVersionId_key" ON "rule_set_source"("ruleSetId", "sourceDocumentVersionId");

-- CreateIndex
CREATE INDEX "eligibility_criterion_ruleSetId_sortOrder_idx" ON "eligibility_criterion"("ruleSetId", "sortOrder");

-- CreateIndex
CREATE INDEX "criterion_source_provenance_criterionId_idx" ON "criterion_source_provenance"("criterionId");

-- CreateIndex
CREATE INDEX "eligibility_evaluation_userId_opportunityId_evaluatedAt_idx" ON "eligibility_evaluation"("userId", "opportunityId", "evaluatedAt");

-- AddForeignKey
ALTER TABLE "source_document" ADD CONSTRAINT "source_document_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_document_version" ADD CONSTRAINT "source_document_version_sourceDocumentId_fkey" FOREIGN KEY ("sourceDocumentId") REFERENCES "source_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_document_version" ADD CONSTRAINT "source_document_version_verifiedByAdminId_fkey" FOREIGN KEY ("verifiedByAdminId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_document_version" ADD CONSTRAINT "source_document_version_supersedesVersionId_fkey" FOREIGN KEY ("supersedesVersionId") REFERENCES "source_document_version"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_rule_set" ADD CONSTRAINT "eligibility_rule_set_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_rule_set" ADD CONSTRAINT "eligibility_rule_set_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_rule_set" ADD CONSTRAINT "eligibility_rule_set_approvedByAdminId_fkey" FOREIGN KEY ("approvedByAdminId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_set_source" ADD CONSTRAINT "rule_set_source_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "eligibility_rule_set"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_set_source" ADD CONSTRAINT "rule_set_source_sourceDocumentVersionId_fkey" FOREIGN KEY ("sourceDocumentVersionId") REFERENCES "source_document_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_criterion" ADD CONSTRAINT "eligibility_criterion_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "eligibility_rule_set"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_source_provenance" ADD CONSTRAINT "criterion_source_provenance_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "eligibility_criterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_source_provenance" ADD CONSTRAINT "criterion_source_provenance_sourceDocumentVersionId_fkey" FOREIGN KEY ("sourceDocumentVersionId") REFERENCES "source_document_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_evaluation" ADD CONSTRAINT "eligibility_evaluation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_evaluation" ADD CONSTRAINT "eligibility_evaluation_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eligibility_evaluation" ADD CONSTRAINT "eligibility_evaluation_ruleSetId_fkey" FOREIGN KEY ("ruleSetId") REFERENCES "eligibility_rule_set"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
