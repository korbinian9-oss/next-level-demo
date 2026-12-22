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

## Funktionen und Bedienung

Nach der Anmeldung stehen oben die Ansichten **Meine Woche**, **Aufgaben** und **Team-Zeitachse**.
Was du ändern kannst, hängt von deiner Rolle ab.

| Rolle          | Darf                                                                                  |
| -------------- | ------------------------------------------------------------------------------------- |
| Projektleitung | Personen, Projekte und Aufgaben verwalten, einplanen, Vorschläge erstellen            |
| Teammitglied   | Plan ansehen, eigene Arbeitszeiten pflegen, Status eigener bestätigter Aufgaben ändern |
| Leser          | Nur ansehen                                                                           |

### Schnelleinstieg (als `mara.feld`)

Die Demo startet mit offenen, noch nicht zugewiesenen Aufgaben.

1. **Planungsvorschläge** öffnen, eine Woche wählen und einen Vorschlag erstellen.
2. Vorschlag prüfen, dann **Übernehmen** oder **Verwerfen**.
3. Das Ergebnis in der **Team-Zeitachse** ansehen.

### Aufgaben

- **Neue Aufgabe:** Titel und Aufwand (Std:Min) angeben, dazu Priorität und optional Fälligkeit,
  Projekt, Vorgängeraufgaben und Bemerkung.
- In **Aufgaben** nach Titel suchen oder nach Projekt, Person, Priorität, Status und Planung filtern.
- Bestätigte Aufgaben mit **In Arbeit setzen** und **Als erledigt markieren** fortschreiben.

### Einplanen

Eine Aufgabe unter **Nicht zugewiesen** anklicken oder auf eine Person ziehen.

- Im Kalender einen Tag auswählen; zwischen **2 Wochen** und **4 Wochen** wechseln und bei Bedarf weiterblättern.
- Das **Tagespensum** per Schieberegler einstellen. Der übrige Aufwand wird auf freie folgende Arbeitstage verteilt; die Vorschau zeigt alle Abschnitte vor dem Speichern.
- Standardmäßig beginnt jede Person zur ersten freien Uhrzeit. Die **Startzeit** lässt sich ändern.
- **Mehrtägig** innerhalb des Kalenders wählen, um einen zusammenhängenden Zeitraum einschließlich Nächten festzulegen: Anfangs- und Endtag auswählen und die Uhrzeiten prüfen.
- Eine oder mehrere Personen auswählen. Anteile sind zunächst gleich verteilt und lassen sich anpassen; zusammen ergeben sie 100 %.
- Beim Ziehen einer zu großen Aufgabe zeigt die Anwendung die automatische Aufteilung zur Bestätigung. Bestehende Teiltermine können einzeln verschoben werden.
- Zurück nach **Nicht zugewiesen** hebt die Zuweisung auf. Bei bewusster Überbuchung ist eine Konfliktbestätigung erforderlich.

### Planungsvorschläge

**Planungsvorschläge** öffnen und die gewünschte Woche wählen. Auch lange Aufgaben werden vollständig bei einer Person auf freie Arbeitszeiten verteilt. Eigene Fristen und die benötigten Zeiten der Nachfolger bestimmen die Reihenfolge; bei Gleichstand entscheidet die Priorität. Bestätigte und fixierte Termine bleiben erhalten.

Je Aufgabe erscheint ein gemeinsamer Eintrag mit allen Abschnitten, der Begründung und dem Fristpuffer. **Alternative anzeigen** nennt ihre Termine und die geänderte Fertigstellung; **Alternative verwenden** ersetzt die gesamte Aufgabengruppe. **Übernehmen** bestätigt den Entwurf, **Verwerfen** entfernt ihn. Aufgaben ohne vollständigen Platz bleiben mit Grund offen. Frühere Fristen können auch niedrigere Prioritäten vorziehen; bei einem Engpass wird dies ausdrücklich genannt.

### Team, Projekte und Übersicht

- **Person hinzufügen** und Arbeitszeiten einrichten. Abwesenheiten und Ausnahmen können einmalig,
  wöchentlich oder alle 14 Tage gelten.
- **Projekte:** Projekte anlegen und ihr Team festlegen.
- **Tag / Woche** wechselt den Zoom. Die Kopfleiste zeigt offene Aufgaben, Auslastung und
  Konflikte.
- Das Rückgängig-Symbol stellt den letzten Planstand wieder her (Projektleitung).

Offene, noch nicht zugewiesene Beispielaufgaben erhalten beim Docker-Start aktuelle Fälligkeiten. Auch manuell geänderte Fristen dieser Beispiele werden dabei erneuert; eigene Aufgaben und bestehende Termine bleiben erhalten.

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

## Vorgehen und Verlauf

Das Projekt entstand in Zusammenarbeit mit KI-Agenten. Ich habe Ziele, Anforderungen und
Produktentscheidungen vorgegeben. Die Agenten haben Vorschläge gemacht, umgesetzt und geprüft.

1. **Gemeinsame Basis (17.12.):** Architektur, Grundsätze („Make the next change easier“) und
   Arbeitsregeln standen vor dem ersten Code.
2. **Teamplanung (18.12.):** Aufgaben, Verfügbarkeiten und Planungsvorschläge, erstes Release als
   Planraum 1.0.0.
3. **Next-Level 1.1.0 (18.–19.12.):** Ein Hauptagent koordinierte spezialisierte Agenten. Beim
   Prüfen fehlte das Gantt-Diagramm aus meinem Mockup; die Nachforderung führte zu Änderungen vom
   Datenmodell bis zur Oberfläche.
4. **Firmen und Projekte (20.12.):** Demo-Anmeldung, Projektteams, Abhängigkeiten, verteilbarer
   Aufwand und persönliche Wochenansicht.
5. **Demo (21.–22.12.):** Offene Startaufgaben, Selbstzuweisung der Projektleitung und Start über
   Docker.

Änderungen wurden getestet und über Branches zusammengeführt.

## Prüfungen und Aktualisierung

Automatische Tests mit Node.js 24: `npm test`. Der PostgreSQL-Test benötigt zusätzlich `DATABASE_URL` als lokale Verbindungsvorlage und `PROPOSAL_TEST_PG_SOCKET` als Verwaltungssocket; ohne Socket wird er ausdrücklich übersprungen. Regeln und Abnahme: [Planungsvorschläge](docs/PROPOSALS.md).

Bei Aktualisierung ohne Docker vor `npm start` einmal `npm run db:setup` ausführen; Docker wendet neue Migrationen beim Start an.
