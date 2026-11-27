import type { Prisma } from '@prisma/client';

// Vollständiges Löschen personenbezogener Daten (Art. 17 DSGVO, § 11 AVV).
// Beide Funktionen laufen in einer übergebenen Transaktion: Entweder ist
// danach alles weg oder gar nichts. Reihenfolge = Fremdschlüssel von innen
// nach außen; ProgramExerciseAdaptation fällt per onDelete: Cascade mit.

type Tx = Prisma.TransactionClient;

/** Löscht eine Patient:in samt Programmen, Einträgen, Chat und Einwilligungen. */
export async function deletePatientData(tx: Tx, patientId: string): Promise<void> {
  const programs = await tx.exerciseProgram.findMany({ where: { patientId }, select: { id: true } });
  const programIds = programs.map(p => p.id);

  await tx.sessionLog.deleteMany({ where: { programId: { in: programIds } } });
  await tx.programSnapshot.deleteMany({ where: { programId: { in: programIds } } });
  await tx.programExercise.deleteMany({ where: { programId: { in: programIds } } });
  await tx.exerciseProgram.deleteMany({ where: { id: { in: programIds } } });
  await tx.chatMessage.deleteMany({ where: { patientId } });
  await tx.patientConsentEvent.deleteMany({ where: { patientId } });
  await tx.patient.delete({ where: { id: patientId } });
}

/**
 * Löscht eine Praxis mit allem, was zu ihr gehört: Patient:innen,
 * Benutzerkonten (inkl. Sitzungen), eigene Übungen, Vorlagen, Anpassungen
 * und Problem-Meldungen. Für das Vertragsende — siehe prisma/delete-practice.ts.
 */
export async function deletePracticeData(tx: Tx, practiceId: string): Promise<void> {
  const patients = await tx.patient.findMany({ where: { practiceId }, select: { id: true } });
  for (const p of patients) await deletePatientData(tx, p.id);

  const users = await tx.user.findMany({ where: { practiceId }, select: { id: true } });
  const userIds = users.map(u => u.id);

  await tx.programTemplate.deleteMany({ where: { practiceId } });
  await tx.exerciseAdaptation.deleteMany({
    where: { OR: [{ practiceId }, { exercise: { practiceId } }] },
  });
  await tx.exercise.deleteMany({ where: { practiceId } });
  await tx.supportReport.deleteMany({
    where: { OR: [{ practiceId }, { userId: { in: userIds } }] },
  });

  // Verweise von außerhalb der Praxis (z. B. von Mitarbeitenden angelegte
  // System-Übungen oder Vorlagen) bleiben bestehen, verlieren aber den Personenbezug.
  await tx.exercise.updateMany({ where: { createdById: { in: userIds } }, data: { createdById: null } });
  await tx.programTemplate.updateMany({ where: { createdById: { in: userIds } }, data: { createdById: null } });

  await tx.user.deleteMany({ where: { id: { in: userIds } } }); // Session/Account: onDelete Cascade
  await tx.practice.delete({ where: { id: practiceId } });
}
