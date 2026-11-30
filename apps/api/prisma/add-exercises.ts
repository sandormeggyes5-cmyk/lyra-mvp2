// Ergänzt neue System-Übungen in einer bestehenden Datenbank, OHNE etwas zu
// löschen (anders als seed.ts, das alle Übungen, Programme-Einträge und
// Protokolle neu anlegt). Mehrfach ausführbar: vorhandene, noch ungeprüfte
// Einträge werden aktualisiert, freigegebene nie verändert.
//   npm run db:add-exercises --workspace @physiopilot/api
import { PrismaClient } from '@prisma/client';
import { ADDITIONAL_EXERCISES } from './exercises-additions.js';

const prisma = new PrismaClient();

async function main() {
  let added = 0;
  for (const ex of ADDITIONAL_EXERCISES) {
    const exists = await prisma.exercise.findFirst({ where: { nameDe: ex.nameDe, isSystem: true } });
    if (exists) {
      // Noch nicht fachlich freigegebene Einträge dürfen wir nachbessern
      // (Beschreibung, Muskeln …); freigegebene bleiben unangetastet.
      if (!exists.isValidated) {
        await prisma.exercise.update({ where: { id: exists.id }, data: ex });
        console.log(`↻ ${ex.nameDe}: aktualisiert (ungeprüft)`);
      } else {
        console.log(`• ${ex.nameDe}: schon vorhanden und freigegeben – unverändert`);
      }
      continue;
    }
    await prisma.exercise.create({ data: ex });
    added += 1;
    console.log(`✓ ${ex.nameDe}: angelegt`);
  }
  console.log(`${added} neue Übung(en).`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
