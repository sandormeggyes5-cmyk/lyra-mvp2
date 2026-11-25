-- Hilfe & Kontakt: Meldungen von Therapeut:innen und aus dem Patientenportal.
-- Rein additiv.

-- CreateEnum
CREATE TYPE "SupportReportSource" AS ENUM ('therapist', 'patient');

-- CreateTable
CREATE TABLE "SupportReport" (
    "id" TEXT NOT NULL,
    "source" "SupportReportSource" NOT NULL,
    "category" TEXT NOT NULL,
    "area" TEXT,
    "message" TEXT NOT NULL,
    "replyEmail" TEXT,
    "techInfo" JSONB,
    "status" TEXT NOT NULL DEFAULT 'open',
    "practiceId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportReport_createdAt_idx" ON "SupportReport"("createdAt");

-- AddForeignKey
ALTER TABLE "SupportReport" ADD CONSTRAINT "SupportReport_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportReport" ADD CONSTRAINT "SupportReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

