-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "category" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opportunity" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "organisation" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL DEFAULT 'IN',
    "categoryId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "officialSourceUrl" TEXT,
    "applicationOpenDate" TIMESTAMP(3),
    "applicationDeadline" TIMESTAMP(3),
    "fee" TEXT,
    "status" "OpportunityStatus" NOT NULL DEFAULT 'DRAFT',
    "lastVerifiedAt" TIMESTAMP(3),
    "verifiedByAdminId" TEXT,
    "createdByAdminId" TEXT NOT NULL,
    "isTestData" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_log" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "category_slug_key" ON "category"("slug");

-- CreateIndex
CREATE INDEX "opportunity_status_countryCode_idx" ON "opportunity"("status", "countryCode");

-- CreateIndex
CREATE INDEX "opportunity_categoryId_idx" ON "opportunity"("categoryId");

-- CreateIndex
CREATE INDEX "opportunity_applicationDeadline_idx" ON "opportunity"("applicationDeadline");

-- CreateIndex
CREATE INDEX "admin_audit_log_entityType_entityId_idx" ON "admin_audit_log"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "admin_audit_log_adminUserId_idx" ON "admin_audit_log"("adminUserId");

-- AddForeignKey
ALTER TABLE "opportunity" ADD CONSTRAINT "opportunity_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity" ADD CONSTRAINT "opportunity_verifiedByAdminId_fkey" FOREIGN KEY ("verifiedByAdminId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity" ADD CONSTRAINT "opportunity_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed initial MVP categories (extensible via DB without schema redesign)
INSERT INTO "category" ("id", "slug", "name", "description", "isActive", "createdAt", "updatedAt")
VALUES
    ('cat_gov_exams', 'government-exams', 'Government Recruitment / Entrance Examinations', 'Central and state government recruitment and entrance examinations.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('cat_scholarships', 'scholarships', 'Scholarships', 'Government and recognised public scholarship programmes.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
