-- Programmvorlagen (TASK_VORLAGEN.md, Teil B) und Herkunft am Programm.
-- Rein additiv.

-- AlterTable
ALTER TABLE "ExerciseProgram" ADD COLUMN "sourceTemplateId" TEXT;

-- CreateTable
CREATE TABLE "ProgramTemplate" (
    "id" TEXT NOT NULL,
    "titleDe" TEXT NOT NULL,
    "phaseLabelDe" TEXT,
    "groupKey" TEXT NOT NULL,
    "phaseOrder" INTEGER NOT NULL DEFAULT 0,
    "bodyRegion" TEXT NOT NULL,
    "descriptionDe" TEXT NOT NULL,
    "progressionNoteDe" TEXT,
    "durationDays" INTEGER,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "practiceId" TEXT,
    "createdById" TEXT,
    "isValidated" BOOLEAN NOT NULL DEFAULT false,
    "validatedBy" TEXT,
    "validatedAt" TIMESTAMP(3),
    "sourceNote" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramTemplateItem" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "sets" INTEGER NOT NULL,
    "reps" INTEGER NOT NULL,
    "holdSeconds" INTEGER,
    "frequencyPerWeek" INTEGER NOT NULL,
    "order" INTEGER NOT NULL,
    "noteDe" TEXT,

    CONSTRAINT "ProgramTemplateItem_pkey" PRIMARY KEY ("id")
);

-- Mandantentrenner absichern: System-Vorlage <=> keine Praxis.
ALTER TABLE "ProgramTemplate"
  ADD CONSTRAINT "ProgramTemplate_isSystem_practiceId_check"
  CHECK ("isSystem" = ("practiceId" IS NULL));

-- CreateIndex
CREATE INDEX "ProgramTemplate_practiceId_idx" ON "ProgramTemplate"("practiceId");

-- CreateIndex
CREATE INDEX "ProgramTemplate_groupKey_idx" ON "ProgramTemplate"("groupKey");

-- CreateIndex
CREATE INDEX "ProgramTemplateItem_exerciseId_idx" ON "ProgramTemplateItem"("exerciseId");

-- CreateIndex
CREATE UNIQUE INDEX "ProgramTemplateItem_templateId_order_key" ON "ProgramTemplateItem"("templateId", "order");

-- CreateIndex
CREATE INDEX "ExerciseProgram_sourceTemplateId_idx" ON "ExerciseProgram"("sourceTemplateId");

-- AddForeignKey
ALTER TABLE "ExerciseProgram" ADD CONSTRAINT "ExerciseProgram_sourceTemplateId_fkey" FOREIGN KEY ("sourceTemplateId") REFERENCES "ProgramTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramTemplate" ADD CONSTRAINT "ProgramTemplate_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramTemplate" ADD CONSTRAINT "ProgramTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramTemplateItem" ADD CONSTRAINT "ProgramTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ProgramTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramTemplateItem" ADD CONSTRAINT "ProgramTemplateItem_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


