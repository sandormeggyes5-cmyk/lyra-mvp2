-- Praxiseigene Übungen (TASK_VORLAGEN.md, Teil A). Rein additiv: Bestands-
-- übungen werden über die Defaults zu System-Übungen (isSystem = true,
-- practiceId = NULL).

-- AlterTable
ALTER TABLE "Exercise"
  ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "practiceId" TEXT,
  ADD COLUMN "createdById" TEXT,
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Mandantentrenner absichern: System-Übung <=> keine Praxis.
ALTER TABLE "Exercise"
  ADD CONSTRAINT "Exercise_isSystem_practiceId_check"
  CHECK ("isSystem" = ("practiceId" IS NULL));

-- CreateIndex
CREATE INDEX "Exercise_practiceId_idx" ON "Exercise"("practiceId");

-- AddForeignKey
ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
