-- Schema nutzt @updatedAt (von Prisma gesetzt), kein Datenbank-Default
ALTER TABLE "ExerciseProgram" ALTER COLUMN "updatedAt" DROP DEFAULT;
