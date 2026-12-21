# Next-Level · Teamplanung

## Lokal starten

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
