# Next-Level · Teamplanung

 Benötigt **Docker Desktop mit Linux-Containern** oder manuelles Setup mit Node.js und PostgreSQL.


## Starten

1. ZIP vollständig entpacken und Docker Desktop starten.
2. Im entpackten Projektordner ein Terminal öffnen und ausführen:

   ```sh
   docker compose up --build --wait
   ```

3. [http://127.0.0.1:3001](http://127.0.0.1:3001) öffnen.
4. **Formwerk Studio GmbH** wählen und mit **`mara.feld`** / **`Werkstatt-27!`** anmelden.

**Windows:** Alternativ `Start-Docker.cmd` doppelklicken. Das Skript öffnet bei Bedarf Docker
Desktop, wartet auf die Linux-Engine und startet danach die Anwendung. Beim ersten Start die
Ersteinrichtung im Docker-Fenster abschließen. Falls das Ordnericon fehlt, im Explorer einen Ordner
höher wechseln und **F5** drücken.

## Stoppen und erneut starten

Stoppen:

```sh
docker compose down
```

Erneut starten: denselben Befehl wie beim ersten Start verwenden. Änderungen bleiben gespeichert.
**`docker compose down -v` löscht die gespeicherten Daten.**

## Anderen Port verwenden

Falls Port 3001 belegt ist, beispielsweise Port 3002 wählen.

**Windows / PowerShell:**

```powershell
$env:PORT = '3002'
.\Start-Docker.cmd
```

**macOS / Linux:**

```sh
PORT=3002 docker compose up --build --wait
```

Danach [http://127.0.0.1:3002](http://127.0.0.1:3002) öffnen.

Bei einer Meldung wie `dockerDesktopLinuxEngine ... cannot find the file` Docker Desktop öffnen und
warten, bis die Linux-Engine läuft. Angezeigte WSL-/Virtualisierungsfehler dort beheben; bei
Windows-Containern im Docker-Menü zu Linux-Containern wechseln. Danach erneut starten.

Bei Fehlern nach dem Engine-Start Details anzeigen:

```sh
docker compose logs app db
```

## Demo-Zugänge

Gemeinsames Passwort: **`Werkstatt-27!`**. Die Demo ist ausschließlich für den eigenen Rechner
vorgesehen.

| Firma                 | Person         | Benutzername     | Rolle          |
| --------------------- | -------------- | ---------------- | -------------- |
| Formwerk Studio GmbH  | Mara Feld      | `mara.feld`      | Projektleitung |
| Formwerk Studio GmbH  | Lea Sommer     | `lea.sommer`     | Teammitglied   |
| Formwerk Studio GmbH  | Aylin Kaya     | `aylin.kaya`     | Teammitglied   |
| Formwerk Studio GmbH  | Timo Brandt    | `timo.brandt`    | Teammitglied   |
| Lumen Werk GmbH       | Jan Reuter     | `jan.reuter`     | Projektleitung |
| Lumen Werk GmbH       | Sofia Albrecht | `sofia.albrecht` | Teammitglied   |
| Lumen Werk GmbH       | Deniz Öztürk   | `deniz.oeztuerk` | Teammitglied   |
| Lumen Werk GmbH       | Katrin Vogt    | `katrin.vogt`    | Teammitglied   |
| Brückner Service GmbH | Nina Hartmann  | `nina.hartmann`  | Projektleitung |
| Brückner Service GmbH | Paul Krüger    | `paul.krueger`   | Teammitglied   |
| Brückner Service GmbH | Sandra Mai     | `sandra.mai`     | Teammitglied   |
| Brückner Service GmbH | Tom Weber      | `tom.weber`      | Teammitglied   |
| Jede Firma            | Alex Weber     | `leser`          | Leser          |

<details>
<summary>Optional: ohne Docker starten</summary>

Voraussetzung: **Node.js 24 mit npm** und eine laufende PostgreSQL-Datenbank mit eigenem
Datenbankkonto.

1. `.env.example` nach `.env` kopieren und `DATABASE_URL` für diese Datenbank eintragen. Eine
   vorhandene `.env` beibehalten. Sonderzeichen im Passwort URL-kodieren, beispielsweise `@` als
   `%40`.
2. Im Projektordner ausführen:

   ```sh
   npm ci
   npm run demo
   ```

3. [http://127.0.0.1:3001](http://127.0.0.1:3001) öffnen.

Mit **Strg+C** beenden. Für weitere Starts genügt `npm start`; Änderungen bleiben in PostgreSQL
erhalten.

</details>

## Planungsvorschläge

Lange Aufgaben werden bei einer Person auf freie Arbeitszeiten verteilt. Fristen und
Nachfolger bestimmen die Reihenfolge; bei gleichem spätestem Fertigstellungstermin entscheidet
die Priorität. Bestätigte und fixierte Termine bleiben erhalten. Nicht vollständig passende
Aufgaben bleiben mit Begründung offen. Alternativen ersetzen alle Teiltermine einer Aufgabe.

Prüfungen mit Node.js 24: `npm test`. Der PostgreSQL-Test benötigt zusätzlich `DATABASE_URL`
als lokale Verbindungsvorlage und `PROPOSAL_TEST_PG_SOCKET` als lokalen Verwaltungssocket;
er erstellt ausschließlich eigene Testdatenbanken. Ohne Socket wird er als übersprungen gemeldet.
Regeln und Abnahme: [Planungsvorschläge](docs/PROPOSALS.md).
Bei einer Aktualisierung ohne Docker vor `npm start` einmal `npm run db:setup` ausführen;
Docker wendet neue Migrationen beim Start an.
