// Vertragsende einer Praxis (§ 11 AVV): erst alle Daten als JSON exportieren,
// dann vollständig löschen.
//
//   npm run practice:delete -w @physiopilot/api -- <practiceId>            → nur Export + Vorschau
//   npm run practice:delete -w @physiopilot/api -- <practiceId> --confirm  → Export + Löschen
//
// Die Export-Datei enthält Gesundheitsdaten: der Praxis sicher übergeben
// und danach auch lokal löschen.
import { writeFileSync } from 'fs';
import { PrismaClient } from '@prisma/client';
import { deletePracticeData } from '../src/lib/deletion.js';

const prisma = new PrismaClient();

async function main() {
  const [practiceId, flag] = process.argv.slice(2);
  if (!practiceId) {
    console.error('Aufruf: delete-practice.ts <practiceId> [--confirm]');
    process.exit(1);
  }

  const practice = await prisma.practice.findUnique({
    where: { id: practiceId },
    include: {
      users: { select: { id: true, name: true, email: true, role: true, createdAt: true } },
      patients: {
        include: {
          programs: { include: { items: { include: { exercise: { select: { nameDe: true } } } }, logs: true } },
          chatMessages: true,
          consentEvents: true,
        },
      },
      exercises: true,
      programTemplates: { include: { items: true } },
      supportReports: true,
    },
  });
  if (!practice) {
    console.error(`Keine Praxis mit der ID ${practiceId} gefunden.`);
    process.exit(1);
  }

  const file = `export-praxis-${practiceId}-${new Date().toISOString().slice(0, 10)}.json`;
  writeFileSync(file, JSON.stringify(practice, null, 2), { mode: 0o600 });
  console.log(`Export geschrieben: ${file}`);
  console.log(`Praxis „${practice.name}“: ${practice.users.length} Benutzer, ${practice.patients.length} Patient:innen`);

  if (flag !== '--confirm') {
    console.log('Nichts gelöscht. Zum Löschen mit --confirm erneut aufrufen.');
    return;
  }

  await prisma.$transaction(tx => deletePracticeData(tx, practiceId), { timeout: 60_000 });
  console.log('Praxis und alle zugehörigen Daten gelöscht.');
}

main()
  .catch(err => { console.error(err); process.exit(1); })
  .finally(() => prisma.$disconnect());
