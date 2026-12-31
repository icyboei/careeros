-- CreateEnum
CREATE TYPE "DiscoveryStrategy" AS ENUM ('AUTO', 'HTML_LISTING', 'RSS_ATOM', 'SITEMAP', 'DIRECT_DOCUMENT', 'API_JSON');

-- CreateEnum
CREATE TYPE "SourceAuthorityTier" AS ENUM ('OFFICIAL_PRIMARY', 'OFFICIAL_PARTNER', 'DISCOVERY_SECONDARY');

-- CreateEnum
CREATE TYPE "SavedOpportunityProgress" AS ENUM ('SAVED', 'PLANNING', 'PREPARING', 'APPLIED', 'SUBMITTED', 'RESULT_AWAITED', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "OpportunityChangeType" AS ENUM ('NEW_DISCOVERY', 'REVISION', 'DEADLINE_UPDATE', 'ELIGIBILITY_CHANGE', 'CORRECTION_NOTICE', 'ADMIT_CARD_UPDATE', 'EXAM_SCHEDULE_UPDATE', 'RESULT_ANNOUNCEMENT', 'FEE_UPDATE', 'WITHDRAWAL');

-- CreateEnum
CREATE TYPE "AiOperationType" AS ENUM ('EXTRACTION', 'CLASSIFICATION', 'CHAT', 'SUMMARIZATION');

-- AlterTable
ALTER TABLE "user_profile"
  ADD COLUMN "nationality" TEXT,
  ADD COLUMN "workExperienceMonths" INTEGER,
  ADD COLUMN "skills" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "preferredCountries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "preferredSectors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "careerInterests" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "saved_opportunity"
  ADD COLUMN "progressStatus" "SavedOpportunityProgress" NOT NULL DEFAULT 'SAVED',
  ADD COLUMN "personalNotes" TEXT,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "source_registry"
  ADD COLUMN "discoveryStrategy" "DiscoveryStrategy" NOT NULL DEFAULT 'AUTO',
  ADD COLUMN "authorityTier" "SourceAuthorityTier" NOT NULL DEFAULT 'OFFICIAL_PRIMARY',
  ADD COLUMN "lastError" TEXT;

-- CreateTable
CREATE TABLE "opportunity_change_event" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "sourceDocumentVersionId" TEXT,
    "changeType" "OpportunityChangeType" NOT NULL,
    "summary" TEXT NOT NULL,
    "details" JSONB,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "opportunity_change_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_log" (
    "id" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "operation" "AiOperationType" NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "estimatedCostUsd" DECIMAL(10,6) NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_conversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "citations" JSONB,
    "groundingMode" TEXT,
    "aiProvider" TEXT,
    "aiModel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "opportunity_change_event_opportunityId_detectedAt_idx" ON "opportunity_change_event"("opportunityId", "detectedAt");

-- CreateIndex
CREATE INDEX "opportunity_change_event_changeType_detectedAt_idx" ON "opportunity_change_event"("changeType", "detectedAt");

-- CreateIndex
CREATE INDEX "ai_usage_log_providerId_createdAt_idx" ON "ai_usage_log"("providerId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_log_operation_createdAt_idx" ON "ai_usage_log"("operation", "createdAt");

-- CreateIndex
CREATE INDEX "chat_conversation_userId_updatedAt_idx" ON "chat_conversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "chat_message_conversationId_createdAt_idx" ON "chat_message"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "opportunity_change_event" ADD CONSTRAINT "opportunity_change_event_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_change_event" ADD CONSTRAINT "opportunity_change_event_sourceDocumentVersionId_fkey" FOREIGN KEY ("sourceDocumentVersionId") REFERENCES "source_document_version"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_conversation" ADD CONSTRAINT "chat_conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "chat_conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
