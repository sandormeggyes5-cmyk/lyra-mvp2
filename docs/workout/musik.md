# Musik für den Workout-Modus

Die App sucht zwei Dateien. Fehlt eine, wird die Option im Startbildschirm einfach ausgeblendet:

| Datei | Stimmung |
|---|---|
| `apps/web/public/music/motivierend.mp3` | epischer Aufbau, treibend (Rocky-Stil, aber eigenes Stück) |
| `apps/web/public/music/ruhig.mp3` | ruhig, meditativ – für Dehnungen und Atemübungen |

„Neutraler Beat“ erzeugt die App selbst, im Takt der Wiederholungen – dafür braucht es keine Datei.

## Wichtig: Lizenz

Nur Musik verwenden, die ausdrücklich **kommerzielle Nutzung in Apps** erlaubt. Bekannte Songs (z. B. der Rocky-Soundtrack) sind geschützt und nicht nutzbar.
Lizenz-Nachweis (Screenshot oder PDF der Lizenzseite, Link, Datum) im Ordner `docs/workout/lizenzen/` ablegen.

## Wo suchen

- **Pixabay Music** – kostenlos, eigene Pixabay-Lizenz, kommerzielle Nutzung erlaubt, keine Namensnennung nötig. Lizenzbedingungen trotzdem vor dem Download lesen.
  Suchbegriffe: „epic motivational workout“, „cinematic inspiring“; „meditation ambient“, „calm piano“.
- **Free Music Archive** – nur Stücke mit CC-BY oder CC0 nehmen (nicht „NC“ = nicht kommerziell); bei CC-BY Namensnennung in der App nötig.
- **Bezahlt, rechtlich am einfachsten:** Epidemic Sound oder Artlist (Abo deckt kommerzielle Nutzung ab).

## Technische Hinweise

- MP3, 2–4 Minuten, nahtlos loopbar ist ideal (die App wiederholt das Stück)
- Dateigröße möglichst unter 5 MB (Patient:innen sind oft mobil unterwegs)
- Lautstärke normalisieren; die App senkt die Musik bei Sprachansagen automatisch ab
