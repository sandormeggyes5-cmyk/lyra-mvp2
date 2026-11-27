# PhysioPilot auf Hetzner – Anleitung

Teil A erledigst du selbst (Konten, Verträge, Bezahlung). Teil B übernimmt Claude Code von deinem Mac aus, sobald Teil A fertig ist.

## Teil A – deine Schritte (ca. 1 Stunde)

### 1. Hetzner-Konto und AVV
1. Konto anlegen auf **hetzner.com** (Identitätsprüfung kann etwas dauern).
2. **AVV abschließen:** In der Kontoverwaltung (accounts.hetzner.com) gibt es einen Bereich zum Datenschutz bzw. zur Auftragsverarbeitung. Dort den Vertrag online abschließen und das PDF speichern. Findest du ihn nicht, frag den Hetzner-Support nach dem „AVV nach Art. 28 DSGVO“.
3. Hetzner in die Anlage 2 des eigenen AVV eintragen (`docs/datenschutz/01-AVV-Entwurf.md`).

### 2. SSH-Schlüssel auf dem Mac (falls noch keiner existiert)
Im Terminal:
```
ls ~/.ssh/id_ed25519.pub || ssh-keygen -t ed25519 -C "physiopilot"
cat ~/.ssh/id_ed25519.pub
```
Die ausgegebene Zeile (beginnt mit `ssh-ed25519`) brauchst du gleich.

### 3. Server anlegen (Hetzner Cloud Console)
- **Standort:** Nürnberg oder Falkenstein (Deutschland)
- **Image:** Ubuntu 24.04
- **Typ:** kleinster Typ mit **mindestens 4 GB RAM** (für den Pilot reicht das)
- **SSH-Key:** die Zeile aus Schritt 2 einfügen
- **Backups:** einschalten (zusätzliche Sicherheit für den ganzen Server)
- **Firewall** anlegen und zuweisen: eingehend nur **22** (SSH), **80** und **443** (TCP) sowie **443 UDP**

Notiere die **IPv4-Adresse** des Servers.

### 4. Storage Box für Backups (empfohlen)
In der Hetzner-Konsole eine **Storage Box** in Deutschland bestellen (kleinste Größe genügt). Notiere den Benutzernamen (z. B. `u123456`) und die Adresse (`u123456.your-storagebox.de`). In den Einstellungen der Storage Box **SSH-Zugang** aktivieren.

### 5. Domain
1. **physiopilot.de** bei einem Anbieter registrieren (geht auch bei Hetzner).
2. Im DNS einen **A-Eintrag** anlegen: `app.physiopilot.de` → IPv4 des Servers.
3. E-Mail-Postfach `kontakt@physiopilot.de` beim Domain-Anbieter einrichten.

### 6. Anthropic
In der Anthropic Console einen **eigenen API-Schlüssel für den Server** anlegen (nicht den vom Mac wiederverwenden) und ein Ausgabelimit bzw. Prepaid-Guthaben einrichten.

### 7. An Claude Code übergeben
Sag Bescheid mit: **Server-IP**, **Domain**, **Storage-Box-Adresse**. Den API-Schlüssel und Passwörter **nicht in den Chat schreiben** – die trägst du am Ende selbst auf dem Server in die `.env` ein (Claude Code sagt dir, wann und wie).

## Teil B – macht Claude Code

1. Server absichern: Updates, automatische Sicherheitsupdates, SSH nur mit Schlüssel, Docker installieren
2. Code auf den Server bringen (`/opt/physiopilot`), `deploy/.env` aus `.env.production.example` anlegen, Zufalls-Passwörter erzeugen
3. Du trägst `ANTHROPIC_API_KEY` und `BACKUP_PASSPHRASE` selbst ein
4. Starten: `cd /opt/physiopilot/deploy && docker compose up -d --build`
   – Caddy holt automatisch das HTTPS-Zertifikat, die Datenbank-Migrationen laufen beim Start
5. Backups: Storage-Box-Zugang einrichten, `backup.sh` einmal testen (inkl. Wiederherstellung in eine Test-Datenbank), täglichen Cronjob anlegen
6. Prüfen: HTTPS, Login, Patienten-Link, Kai, Löschen

## Laufender Betrieb

| Aufgabe | Befehl (auf dem Server, in `/opt/physiopilot/deploy`) |
|---|---|
| Neue Version einspielen | `git pull && docker compose up -d --build` |
| Logs ansehen | `docker compose logs -f api` |
| Backup von Hand | `./backup.sh` |
| Praxis bei Vertragsende löschen | `docker compose exec api npm run practice:delete -- <praxis-id>` |
| Export der Praxis aus dem Container holen | `docker compose cp api:/app/apps/api/export-praxis-<id>-<datum>.json .` (danach sicher übergeben und löschen) |
