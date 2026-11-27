-- Workout-Modus: Pause zwischen Sätzen und einseitige Übungen
ALTER TABLE "ProgramExercise" ADD COLUMN "restSeconds" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "ProgramExercise" ADD COLUMN "perSide" BOOLEAN NOT NULL DEFAULT false;
