-- CreateEnum
CREATE TYPE "EducationLevel" AS ENUM ('DIPLOMA', 'UNDERGRADUATE', 'GRADUATE', 'POSTGRADUATE', 'DOCTORATE');

-- CreateEnum
CREATE TYPE "MarksType" AS ENUM ('PERCENTAGE', 'CGPA');

-- CreateEnum
CREATE TYPE "ReservationCategory" AS ENUM ('GENERAL', 'OBC_NCL', 'SC', 'ST', 'EWS');

-- CreateEnum
CREATE TYPE "GenderOption" AS ENUM ('FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('PROFILE_BASIC', 'ELIGIBILITY_OPTIONAL', 'PERSONALIZATION_FUTURE', 'MARKETING_COMMUNICATIONS');

-- AlterTable
ALTER TABLE "user" ADD COLUMN "preferredLanguage" TEXT NOT NULL DEFAULT 'en';

-- CreateTable
CREATE TABLE "user_profile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "educationLevel" "EducationLevel" NOT NULL,
    "degree" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "graduationYear" INTEGER NOT NULL,
    "currentlyEnrolled" BOOLEAN NOT NULL DEFAULT false,
    "marksType" "MarksType" NOT NULL,
    "marksValue" DECIMAL(5,2) NOT NULL,
    "stateOfDomicile" TEXT NOT NULL,
    "reservationCategory" "ReservationCategory",
    "gender" "GenderOption",
    "disabilityStatus" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_record" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "noticeVersion" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "consent_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "privacy_deletion_log" (
    "id" TEXT NOT NULL,
    "userIdHmac" TEXT NOT NULL,
    "deletedRole" "UserRole" NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retainUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "privacy_deletion_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_profile_userId_key" ON "user_profile"("userId");

-- CreateIndex
CREATE INDEX "consent_record_userId_purpose_idx" ON "consent_record"("userId", "purpose");

-- CreateIndex
CREATE INDEX "privacy_deletion_log_retainUntil_idx" ON "privacy_deletion_log"("retainUntil");

-- AddForeignKey
ALTER TABLE "user_profile" ADD CONSTRAINT "user_profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_record" ADD CONSTRAINT "consent_record_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
