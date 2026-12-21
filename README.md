# Next-Level · Teamplanung

## Mit Docker Desktop starten

Du benötigst nur **Docker Desktop** mit laufender Engine für Linux-Container. Lade das Repository als ZIP herunter, entpacke es vollständig und öffne ein Terminal im entpackten Ordner. Node.js, PostgreSQL und eine `.env` sind nicht erforderlich.

```sh
docker compose up --build --wait
```

Öffne danach [Next-Level](http://127.0.0.1:3001). Melde dich mit **Formwerk Studio GmbH**, **`mara.feld`** und **`Werkstatt-27!`** an. Beim ersten Start werden Images und npm-Pakete aus dem Internet geladen. Danach laufen die Container im Hintergrund. `docker compose ps` zeigt für beide Dienste `healthy`; bei Startfehlern hilft `docker compose logs app db`.

Unter Windows kannst du stattdessen **`Start-Docker.cmd`** doppelklicken oder in PowerShell `./Start-Docker.cmd` ausführen. Das Skript richtet zusätzlich das Ordnericon ein, startet dieselben Container und öffnet nach erfolgreichem Start den Browser. Fehlende Icon-Dateien verhindern den Start nicht.

### Stoppen, erneut starten und anderen Port verwenden

```sh
docker compose down
docker compose up --build --wait
```

Aufgabenänderungen und Löschungen bleiben im benannten Volume erhalten. Migrationen werden geprüft und die Beispieldaten nur für noch nicht initialisierte Pläne angelegt. Der feste Compose-Projektname `next-level-demo` erhält den Volume-Bezug auch bei einem anders benannten ZIP-Ordner. Starte eine neue Version erst, nachdem die bisherige gestoppt wurde. Das Volume ist keine Datensicherung.

Ist Port 3001 belegt, wähle beispielsweise 3002. In PowerShell:

```powershell
$env:PORT = '3002'
./Start-Docker.cmd
```

Unter macOS/Linux:

```sh
PORT=3002 docker compose up --build --wait
```

Öffne dann `http://127.0.0.1:3002`. Der interne App-Port bleibt 3001. Der Host-/Origin-Schutz der API bleibt unverändert. Nur der App-Port wird auf **127.0.0.1** veröffentlicht; PostgreSQL bekommt keinen Host-Port. Die feste Datenbankkennung `local-demo-only` und das gemeinsame Anmeldepasswort sind für lokale fiktive Daten bestimmt. Veröffentliche dieses Setup nicht im Internet oder LAN.

**Achtung:** `docker compose down -v` löscht alle Daten dieser Compose-Instanz. Beim nächsten Start entstehen neue Beispieldaten. Verwende dies nur für eine entbehrliche Testinstanz. Docker-Reset-Tests lassen sich mit einem eigenen Projektnamen, beispielsweise `docker compose -p next-level-docker-test …`, vom normalen Volume trennen.

Bei Datenbankfehlern versucht die App höchstens fünf Neustarts. Ein späterer Status `unhealthy` löst allein keinen Neustart aus. Prüfe die Logs und starte nach Beheben des Problems erneut mit `docker compose up --build --wait`. Node 24 und PostgreSQL 17 bleiben auf ihrer Hauptversion; die Tags können neuere Patchstände liefern. Ein PostgreSQL-Major-Upgrade benötigt eine gesonderte Datenmigration.

### Windows-Ordnericon

`Start-Docker.cmd` setzt ohne Adminrechte das Schreibgeschützt-Attribut **des Projektordners** sowie die Hidden-/System-Attribute der `desktop.ini`. Diese verweist relativ auf `next-level.ico`; Git und ZIP allein übertragen die nötigen Windows-Attribute nicht zuverlässig. Die ICO ist eine bereinigte, knapp quadratisch zugeschnittene Ableitung des Logos mit 16, 32, 48 und 256 Pixeln. Die originale PNG bleibt unverändert.

Nach dem ersten Skriptstart einen Ordner höher wechseln und **F5** drücken; bei einem alten Icon das Explorer-Fenster schließen und erneut öffnen. Für die Abnahme einen frisch entpackten Ordner mit neuem Namen verwenden, damit der Icon-Cache kein älteres Ergebnis zeigt. Das Skript löscht keinen systemweiten Cache. macOS und Linux verwenden den normalen Docker-Befehl. Die [Docker-Desktop-Dokumentation](https://docs.docker.com/desktop/use-desktop/container/) beschreibt keine eigene Icon-Einstellung für lokale Compose-Projekte; das Icon gilt für den Explorer-Ordner.

## Ohne Docker lokal starten

Du benötigst **Node.js 24 mit npm** und **PostgreSQL** mit dem Kommandozeilenprogramm `psql`. Die Anwendung verwendet ausschließlich erfundene Beispieldaten.

1. Öffne im Terminal die PostgreSQL-Konsole mit einem lokalen Datenbankverwalter. Passe Benutzername und Port an deine Installation an:

   ```sh
   psql -h 127.0.0.1 -p 5432 -U postgres -d postgres
   ```

   Lege für eine neue Installation eine eigene Rolle und Datenbank an. Vergib bei `\password` ein eigenes Passwort:

   ```sql
   CREATE ROLE planning_app LOGIN;
   \password planning_app
   CREATE DATABASE planning_app OWNER planning_app;
   REVOKE CONNECT ON DATABASE planning_app FROM PUBLIC;
   \q
   ```

2. Kopiere `.env.example` nach `.env`. Trage dort dein Datenbankpasswort in `DATABASE_URL` ein; Sonderzeichen müssen URL-kodiert sein, beispielsweise `@` als `%40`. Lass eine vorhandene `.env` unverändert, wenn sie bereits auf deine lokale Datenbank zeigt.

3. Führe im Projektordner aus:

   ```sh
   npm ci
   npm run demo
   ```

   Der Befehl richtet Migrationen und Beispieldaten ein, baut die Oberfläche und startet den Server. Öffne [Next-Level im Browser](http://127.0.0.1:3001). Bei belegtem Port ändere `PORT` in `.env` und die Browseradresse entsprechend.

Mit **Strg+C** beendest du die Anwendung. Für weitere Starts genügt `npm start`. Änderungen bleiben in PostgreSQL erhalten; wiederholtes `npm run demo` überschreibt bestehende Pläne nicht. Der Server lauscht ausschließlich auf Loopback. Das veröffentlichte Demo-Passwort ist für lokale Tests mit fiktiven Daten vorgesehen.

## Demo-Zugänge

Wähle im Anmeldefenster die Firma und den Benutzernamen. Das gemeinsame Passwort lautet **`Werkstatt-27!`**.

| Firma | Person | Benutzername | Rolle |
| --- | --- | --- | --- |
| Formwerk Studio GmbH | Mara Feld | `mara.feld` | Projektleitung |
| Formwerk Studio GmbH | Lea Sommer | `lea.sommer` | Teammitglied |
| Formwerk Studio GmbH | Aylin Kaya | `aylin.kaya` | Teammitglied |
| Formwerk Studio GmbH | Timo Brandt | `timo.brandt` | Teammitglied |
| Lumen Werk GmbH | Jan Reuter | `jan.reuter` | Projektleitung |
| Lumen Werk GmbH | Sofia Albrecht | `sofia.albrecht` | Teammitglied |
| Lumen Werk GmbH | Deniz Öztürk | `deniz.oeztuerk` | Teammitglied |
| Lumen Werk GmbH | Katrin Vogt | `katrin.vogt` | Teammitglied |
| Brückner Service GmbH | Nina Hartmann | `nina.hartmann` | Projektleitung |
| Brückner Service GmbH | Paul Krüger | `paul.krueger` | Teammitglied |
| Brückner Service GmbH | Sandra Mai | `sandra.mai` | Teammitglied |
| Brückner Service GmbH | Tom Weber | `tom.weber` | Teammitglied |
| Jede Firma | Alex Weber | `leser` | Leser |

Die Projektleitung findet den Benutzernamen neuer Personen in deren Personendetails: `person-` gefolgt von der vollständigen Personen-ID. Auch diese Profile verwenden das gemeinsame Demo-Passwort.
