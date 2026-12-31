-- CreateEnum
CREATE TYPE "SourceReliability" AS ENUM ('UNKNOWN', 'HIGH', 'MEDIUM', 'LOW', 'UNRELIABLE');

-- CreateEnum
CREATE TYPE "AgentRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('DISCOVERED', 'PROCESSING', 'NEEDS_REVIEW', 'VERIFIED', 'PUBLISHED', 'UPDATED', 'EXPIRED', 'WITHDRAWN', 'REJECTED');

-- AlterTable
ALTER TABLE "source_document" ADD COLUMN "sourceRegistryId" TEXT;

-- CreateTable
CREATE TABLE "source_registry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "officialUrl" TEXT NOT NULL,
    "organisation" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT 'IN',
    "categoryId" TEXT NOT NULL,
    "sourceType" "SourceType" NOT NULL,
    "monitoringFrequencyMinutes" INTEGER NOT NULL DEFAULT 1440,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "reliability" "SourceReliability" NOT NULL DEFAULT 'UNKNOWN',
    "lastCheckedAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastDiscoveredAt" TIMESTAMP(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "source_registry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_check_log" (
    "id" TEXT NOT NULL,
    "sourceRegistryId" TEXT NOT NULL,
    "agentRunId" TEXT,
    "status" TEXT NOT NULL,
    "httpStatus" INTEGER,
    "discoveredUrlsCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_check_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_execution_log" (
    "id" TEXT NOT NULL,
    "agentName" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL,
    "status" "AgentRunStatus" NOT NULL DEFAULT 'RUNNING',
    "aiProvider" TEXT NOT NULL,
    "sourcesChecked" INTEGER NOT NULL DEFAULT 0,
    "documentsRetrieved" INTEGER NOT NULL DEFAULT 0,
    "extractionsCreated" INTEGER NOT NULL DEFAULT 0,
    "opportunitiesPublished" INTEGER NOT NULL DEFAULT 0,
    "errorsCount" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "agent_execution_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_extraction" (
    "id" TEXT NOT NULL,
    "sourceDocumentVersionId" TEXT NOT NULL,
    "opportunityId" TEXT,
    "agentRunId" TEXT,
    "aiProvider" TEXT NOT NULL,
    "aiModel" TEXT NOT NULL,
    "extractedPayload" JSONB NOT NULL,
    "confidenceScore" DECIMAL(4,3) NOT NULL,
    "verificationStages" JSONB NOT NULL,
    "status" "ExtractionStatus" NOT NULL DEFAULT 'DISCOVERED',
    "reviewNotes" TEXT,
    "reviewedByAdminId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_extraction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "source_document_sourceRegistryId_idx" ON "source_document"("sourceRegistryId");

-- CreateIndex
CREATE UNIQUE INDEX "source_registry_officialUrl_key" ON "source_registry"("officialUrl");

-- CreateIndex
CREATE INDEX "source_registry_isActive_countryCode_idx" ON "source_registry"("isActive", "countryCode");

-- CreateIndex
CREATE INDEX "source_check_log_sourceRegistryId_checkedAt_idx" ON "source_check_log"("sourceRegistryId", "checkedAt");

-- CreateIndex
CREATE INDEX "agent_execution_log_startedAt_idx" ON "agent_execution_log"("startedAt");

-- CreateIndex
CREATE INDEX "document_extraction_status_createdAt_idx" ON "document_extraction"("status", "createdAt");

-- CreateIndex
CREATE INDEX "document_extraction_sourceDocumentVersionId_idx" ON "document_extraction"("sourceDocumentVersionId");

-- AddForeignKey
ALTER TABLE "source_document" ADD CONSTRAINT "source_document_sourceRegistryId_fkey" FOREIGN KEY ("sourceRegistryId") REFERENCES "source_registry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_registry" ADD CONSTRAINT "source_registry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_check_log" ADD CONSTRAINT "source_check_log_sourceRegistryId_fkey" FOREIGN KEY ("sourceRegistryId") REFERENCES "source_registry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_extraction" ADD CONSTRAINT "document_extraction_sourceDocumentVersionId_fkey" FOREIGN KEY ("sourceDocumentVersionId") REFERENCES "source_document_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_extraction" ADD CONSTRAINT "document_extraction_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_extraction" ADD CONSTRAINT "document_extraction_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed additional global opportunity categories (idempotent)
INSERT INTO "category" ("id", "slug", "name", "description", "defaultAdapterId", "isActive", "createdAt", "updatedAt")
VALUES
    ('cat_private_jobs', 'private-jobs', 'Private Sector Jobs', 'Full-time professional roles and graduate programmes.', 'job-internship', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('cat_internships', 'internships', 'Internships & Apprenticeships', 'Student internships, co-ops, and apprenticeships.', 'job-internship', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('cat_fellowships', 'fellowships', 'Fellowships & Research', 'Academic fellowships, research grants, and programmes.', 'scholarship', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('cat_admissions', 'university-admissions', 'University Admissions & Entrance', 'University admissions and academic entrance tests.', 'universal-core', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('cat_certifications', 'certifications', 'Certifications & Skill Programmes', 'Professional certifications and skill development programmes.', 'universal-core', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('cat_entrepreneurship', 'entrepreneurship', 'Entrepreneurship & Competitions', 'Startup grants, accelerators, and competitive programmes.', 'universal-core', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
