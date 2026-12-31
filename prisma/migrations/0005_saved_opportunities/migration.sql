-- CreateTable
CREATE TABLE "saved_opportunity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_opportunity_userId_savedAt_idx" ON "saved_opportunity"("userId", "savedAt");

-- CreateIndex
CREATE UNIQUE INDEX "saved_opportunity_userId_opportunityId_key" ON "saved_opportunity"("userId", "opportunityId");

-- AddForeignKey
ALTER TABLE "saved_opportunity" ADD CONSTRAINT "saved_opportunity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_opportunity" ADD CONSTRAINT "saved_opportunity_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
