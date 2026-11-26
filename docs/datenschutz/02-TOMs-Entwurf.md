# Anlage 1 zum AVV: Technische und organisatorische Maßnahmen (Art. 32 DSGVO)

> **ENTWURF.** Spalte „Stand“: ✅ = im Code umgesetzt (geprüft am 26.11.2026, Branch `portal-fortschritt`), 🔧 = muss vor dem Pilot noch umgesetzt werden, ❓ = hängt vom Hosting ab, noch offen.
> In den fertigen Anhang für die Praxen kommen nur die tatsächlich umgesetzten Maßnahmen – die Spalte „Stand“ ist nur für dich.

## 1. Vertraulichkeit

### Zutrittskontrolle (Serverräume)
| Maßnahme | Stand |
|---|---|
| Betrieb ausschließlich in Rechenzentren eines zertifizierten Hosting-Anbieters (z. B. ISO 27001) in der EU | ❓ |
| Keine Patientendaten auf privaten Geräten; Entwicklung nur mit erfundenen Testdaten | 🔧 als Regel festhalten |

### Zugangskontrolle (Systeme)
| Maßnahme | Stand |
|---|---|
| Anmeldung der Praxis-Mitarbeitenden mit E-Mail und Passwort; Passwörter nur als Hash gespeichert (Bibliothek „Better Auth“) | ✅ |
| Sitzungen laufen ab; Anmeldung nur von freigegebenen Web-Adressen (CORS / Trusted Origins) | ✅ |
| Patient:innen erhalten keinen Account, sondern einen persönlichen Link mit 256 Bit Zufallsschlüssel | ✅ |
| Persönliche Links laufen nach 90 Tagen ab und können von der Praxis jederzeit neu erzeugt (und damit der alte ungültig gemacht) werden | ✅ |
| Zwei-Faktor-Anmeldung für Praxis-Mitarbeitende | 🔧 empfohlen |
| Begrenzung von Anmeldeversuchen und Anfragen pro Zeit (Rate Limiting) | 🔧 nur für Kai umgesetzt (20 Nachrichten/Tag) |
| Server-Zugang für Administratoren nur per SSH-Schlüssel | ❓ |

### Zugriffskontrolle (Daten)
| Maßnahme | Stand |
|---|---|
| Strikte Mandantentrennung: Mitarbeitende sehen nur Patient:innen und Programme der eigenen Praxis | ✅ |
| Rollen: Therapeut:in und Praxis-Admin; die praxisübergreifende Support-Übersicht (nur Problem-Meldungen, keine Patientendaten) sehen nur namentlich festgelegte PhysioPilot-Mitarbeitende | ✅ |
| Ein Patienten-Link zeigt nur die Daten dieser einen Person; Einträge werden nur zu eigenen Programmen angenommen | ✅ |
| Patienten-Link und interne Pseudonym-ID werden im Portal nicht ausgegeben | ✅ (durch Tests abgesichert) |
| Kein KI-Zugang ohne gültigen Patienten-Link (früherer offener Endpunkt `/api/v1/chat` entfernt) | ✅ |

### Trennungskontrolle
| Maßnahme | Stand |
|---|---|
| Jede Praxis ist eigener Mandant; alle Abfragen filtern nach Praxis | ✅ |
| Jede Patient:in hat eine zufällige Pseudonym-ID (128 Bit), unabhängig von Name und Link | ✅ |
| Praxisübergreifende Statistiken nur aggregiert, ohne Patientenbezug | ✅ |
| Getrennte Umgebungen für Entwicklung, Test und Betrieb | 🔧 |

### Pseudonymisierung / Datensparsamkeit
| Maßnahme | Stand |
|---|---|
| Pflichtangaben zu Patient:innen nur Name; Kontakt und Geburtsdatum optional | ✅ |
| An den KI-Anbieter wird **kein Name** der Patient:in übermittelt, nur Praxisname, Übungen und Chat-Verlauf (durch Test abgesichert) | ✅ |
| Support-Meldungen aus dem Portal speichern keine Patientendaten, nur die Praxis; Geräteangaben nur mit Häkchen der Nutzer:in | ✅ |

## 2. Integrität

| Maßnahme | Stand |
|---|---|
| Verschlüsselte Übertragung (HTTPS/TLS) für alle Verbindungen | ❓ beim Hosting einrichten |
| Änderungen an Übungsprogrammen werden mit Bearbeiter:in und Zeitpunkt gespeichert; frühere Versionen bleiben als Schnappschuss erhalten | ✅ |
| Einwilligungen werden als unveränderliche Ereignisse mit Textversion, Zeitpunkt und erfassender Person gespeichert | ✅ |
| Eingaben werden serverseitig geprüft (z. B. Schmerzwert auf 0–10 begrenzt) | ✅ |
| Protokollierung von Zugriffen auf Patientendaten (wer hat wann was gesehen) | 🔧 empfohlen |

## 3. Verfügbarkeit und Belastbarkeit

| Maßnahme | Stand |
|---|---|
| Tägliche, verschlüsselte Datenbank-Backups an einem zweiten Standort in der EU | ❓ |
| Backups werden regelmäßig testweise wiederhergestellt | ❓ |
| Fällt die KI aus, bleibt der Rest der Anwendung nutzbar | ✅ |
| Verschlüsselung der Datenbank im Ruhezustand (Encryption at Rest) | ❓ |

## 4. Verfahren zur regelmäßigen Überprüfung

| Maßnahme | Stand |
|---|---|
| Automatische Tests für Zugriffsschutz, Token-Ablauf und Datenlecks im Patientenportal | ✅ |
| Abhängigkeiten werden regelmäßig auf Sicherheitslücken geprüft (`npm audit`) | 🔧 als Routine festlegen |
| Diese TOMs werden mindestens jährlich und bei größeren Änderungen überprüft | 🔧 |
| Notfallplan für Datenpannen inkl. 24-Stunden-Meldung an die Praxis | 🔧 |

## 5. Löschung

| Maßnahme | Stand |
|---|---|
| Vollständiges Löschen einer Patient:in durch die Praxis (Programme, Einträge, Schmerzangaben, Chat, Einwilligungen) in einer Transaktion; Bestätigung durch Eingabe des Namens | ✅ |
| Export (JSON) und vollständiges Löschen aller Daten einer Praxis bei Vertragsende (`npm run practice:delete`) | ✅ |
| Automatisches Löschen alter Chat-Nachrichten nach [X] Monaten | 🔧 empfohlen |
