# Planungsvorschläge: Regeln und Abnahme

Branch `feat/split-schedule-proposals`, Ausgangsstand `8c9f361`, geprüfter Code `45b1b7f`,
Teststand `98c411d`. Lokal committet; kein Push oder Merge. Keine neue Bibliothek.

## Bewertung und festgelegte Regeln

| Idee | Entscheidung und Begründung |
| --- | --- |
| Fälligkeit vor Priorität | Übernehmen, mit sichtbarer Engpassbegründung. Der späteste Fertigstellungstermin berücksichtigt eigene Fristen und die rückwärts berechneten Startgrenzen der Nachfolger. Bei Gleichstand entscheidet die Priorität, zuletzt die Aufgaben-ID. Wird wichtigere Arbeit nicht eingeplant, nennt die Begründung zuvor berücksichtigte Aufgaben mit niedrigerer Priorität ausdrücklich. Der Überlastungstest belegt beide Fälle. |
| Lange Aufgaben aufteilen | Übernehmen. Jede Aufgabe bleibt bei genau einer Person; alle Abschnitte zusammen entsprechen ihrem vollständigen Aufwand. Keine Teilplanung bei unzureichendem Platz. Arbeitszeiten, Ausnahmen, vorhandene Buchungen und Tageskapazität begrenzen die Abschnitte. |
| Mindestlänge | Ändern: Zwischenabschnitte mindestens 30 Minuten, kurze Aufgaben und ein kürzerer Schlussrest sind erlaubt. So werden winzige Lücken nicht zu vielen Terminen; die Regel kann bewusst nutzbare Kleinstlücken freilassen. |
| Kurze Aufgaben am Stück | Übernehmen, wenn bei der jeweiligen Person bis zur Frist ein vollständiger Block frei ist. Ein späterer zusammenhängender Block wird gegenüber früherer Zerstückelung bevorzugt. Erst ohne passenden Block wird geteilt. |
| Früheste Fertigstellung oder gleiche Verteilung | Früheste Fertigstellung übernehmen, dann geringste belegte Arbeitszeit relativ zur verfügbaren Kapazität im betrachteten Zeitraum, zuletzt Personen-ID. Fristen gehen vor gleichmäßiger Verteilung. Das Verfahren erzwingt keine identische Auslastung. |
| Alternativen | Den gesamten Ersatzplan einer Aufgabe gemeinsam speichern und vor Verwendung erneut prüfen. Eine Alternative nennt Fertigstellung, zeitliche Änderung und Fristpuffer. Sie wird gegen alle übrigen Vorschläge und Nachfolger berechnet. |

Die Rückwärtsrechnung verwendet freie Arbeitsintervalle und persönliche Tageskapazitäten,
keinen pauschalen Achtstundentag. Nächte und arbeitsfreie Zeiten bleiben frei. Der Planungszeitraum
bleibt sieben Kalendertage. Bestätigte und fixierte Aufgaben einschließlich ihrer benötigten
Vorgänger werden bei erneuter Erzeugung beibehalten.

`share_percent = 100` steht in jedem automatisch erzeugten Teiltermin für die allein zuständige
Person. Es ist kein Anteil des einzelnen Termins. Neue Alternativen liegen als gemeinsame
`alternative_slots` am ersten Abschnitt; bisherige einteilige Alternativen bleiben lesbar.

Bei Aufwandänderungen werden nicht fixierte Entwurfsabschnitte und betroffene Entwurfsnachfolger
vollständig zurückgenommen und zur erneuten Planung gekennzeichnet. Bestätigte oder fixierte
Verteilungen sperren solche Änderungen. Metadatenänderungen betreffen die gesamte Aufgabengruppe.

## Vorher und nachher

Zeitpunkt: Montag, 11.01.2027, 07:00 Berliner Ortszeit. Daten: `demoScenarios`, drei Firmen,
36 Aufgaben. Die Ausgangswerte wurden vor dem Umbau mit dem ursprünglichen Planer tatsächlich
reproduziert; die Testtabelle führt diese Messung als Referenz zu `8c9f361`.

| Firma | Aufgaben vorher → nachher | Aufwand vorher → nachher |
| --- | --- | --- |
| Formwerk Studio | 6 → 12 | 1.380 → 3.900 Minuten |
| Lumen Werk | 7 → 12 | 510 → 4.680 Minuten |
| Brückner Service | 5 → 12 | 510 → 4.368 Minuten |
| Gesamt | **18 → 36** | **2.400 → 12.948 von 12.948 Minuten** |

Vorher und nachher: null verpasste Fälligkeiten. Nachher: null Konflikte, keine unvollständigen
Aufgaben, Nachfolger erst nach dem letzten Vorgängerabschnitt.

## Geänderte Dateien

| Datei | Zweck |
| --- | --- |
| `backend/domain/proposal.ts` | Deterministische Rückwärtsrechnung, vollständige Aufteilung, Personenauswahl und berechnete Begründungen. |
| `backend/domain/planner.ts` | Ersetzt die bisherige Einblockplanung und validiert Aufwandssummen sowie die Belegung von Teilterminen. |
| `shared/planning.ts` | Ergänzt vollständige Alternativen im gemeinsamen Vertrag und die gemeinsame Ersetzung einer Aufgabengruppe. |
| `backend/application/planning.ts` | Verarbeitet Vorschläge, Alternativen, Aufwandänderungen und Verschieben zusammengehöriger Abschnitte. |
| `backend/adapters/planning.ts` | Liest, validiert und speichert vollständige Alternativen in der vorhandenen Kundentransaktion. |
| `backend/domain/restore.ts` | Stellt gespeicherte Abschnitte ohne veraltete Alternativen wieder her. |
| `database/migrations/0010_split_proposals.sql` | Neue erhaltende Migration für Entwürfe mit 100-Prozent-Abschnitten und vollständigen Alternativen. |
| `database/migrations/meta/_journal.json` | Registriert ausschließlich die neue Migration. |
| `database/schema.ts` | Bildet die zusätzliche Spalte und geänderten Constraints ab. |
| `frontend/Proposals.tsx` | Zeigt eine Karte je Aufgabe, alle Abschnitte und vollständige Alternativen samt Folgen. |
| `frontend/Planning.tsx` | Zählt Aufgaben statt Abschnitte im Vorschlagszähler. |
| `frontend/TaskFields.tsx` | Ermöglicht Aufwandänderungen offener Entwurfsverteilungen und schützt feste Verteilungen. |
| `tests/fixtures.ts` | Stellt fiktive Demo- und Randfalldaten mit expliziter Zeit bereit. |
| `tests/proposals.test.ts` | Prüft Demovergleich, Engpässe, Arbeitszeiten, Reihenfolge, Alternativen und Anwendungsfälle. |
| `tests/postgres.test.ts` | Prüft Migration einer Datenbankkopie und die tatsächliche Speicherung aller Planungsaktionen. |
| `package.json` | Bietet `npm test` mit dem bereits in Node enthaltenen Testwerkzeug. |
| `README.md` | Beschreibt die neuen Regeln, den Testaufruf und Migrationen bei nativen Aktualisierungen. |
| `docs/PROPOSALS.md` | Hält Entscheidungen, Nachweise und Grenzen dieser Änderung fest. |

## Prüfungen

| Prüfung | Ergebnis / Nachweis |
| --- | --- |
| Automatische Tests | **Bestanden:** 17 Tests, null Fehler, null übersprungen; mit Node 24 und echter lokaler PostgreSQL-Datenbank. |
| Demovergleich | **Bestanden:** 36/36 Aufgaben, 12.948 Minuten, keine Konflikte oder versäumten Fristen; vollständiger Aufwand je Aufgabe. |
| Tatsächliche Überlastung | **Bestanden:** Bei gleicher Frist werden hohe und mittlere Priorität berücksichtigt; eine niedrige Aufgabe bleibt vollständig offen. Eine frühere niedrige Frist verdrängt eine hohe Aufgabe sichtbar begründet. |
| Abwesenheit, Teilzeit, belegte Zeit, Beginn am Nachmittag | **Bestanden:** Eine lange Aufgabe überspringt Abwesenheit, beachtet verbrauchte Tageskapazität und bestehende Termine; auch Aufgaben ohne Projekt oder Fälligkeit sind geprüft. |
| Abhängigkeiten und feste Termine | **Bestanden:** Nachfolger nach dem letzten Teiltermin; rückwärts durch echte Teilzeitstunden; erneute Erzeugung erhält feste Aufgaben. |
| Determinismus | **Bestanden:** Vollständige Ergebnisse einschließlich Alternativen gleich bei umgekehrter Aufgaben-, Personen-, Regel-, Ausnahme-, Mitglieds- und Abhängigkeitsreihenfolge. |
| Migration auf bestehender Datenbankkopie | **Bestanden:** Altes Schema und bestehende feste Termine, bestätigte Verteilungen und alter Vorschlag mit Alternative eingerichtet, als PostgreSQL-Datenbank kopiert, migriert und Originalwerte zeilenweise verglichen; wiederholte Migration unverändert. Keine bestehenden Migrationen geändert. |
| PostgreSQL-Anwendungsfälle | **Bestanden:** Erstellen, Alternative, Teiltermin verschieben, Aufwand ändern, Verwerfen, Übernehmen, Zurück in den Vorrat und Wiederherstellen. |
| Browser: Erstellen und Ansehen | **Bestanden:** Lumen Werk, Jan Reuter; zwölf Aufgabenkarten statt 24 Terminkarten, Aufwand einmal gezählt, keine Konfliktmeldung. Auch mit dem abschließend gebauten Frontend geprüft. |
| Browser: Alternative und Verschieben | **Bestanden:** „Katalogfotos auswählen“ gemeinsam auf zwei Abschnitte bei Sofia geändert; HTML5-Drag-and-drop verschiebt nur den Freitagstermin von 09:00–15:30 auf 10:00–16:30. |
| Browser: Übernehmen, Wiederherstellen, Verwerfen | **Bestanden:** Alle Aufgaben bestätigt, vorherigen leeren Plan per Bestätigung wiederhergestellt und erneuten Vorschlag vollständig verworfen. |
| Browser: Aufgabenliste und Meine Woche | **Bestanden:** Zugewiesene Person und Zeitraum sichtbar; Sofia sieht alle fünf Abschnitte von „Montagevideos schneiden“ in ihrer persönlichen Woche. |
| TypeScript und Build | **Bestanden:** Ergänzende strikte NodeNext-/Vite-Typprüfung einschließlich Tests sowie `npm run build`; keine neue Entwicklungs- oder Laufzeitbibliothek installiert. |
| Git-Diff | **Bestanden:** Keine Whitespacefehler, gezielt gestagte Dateien; fremde Arbeitsordner unverändert. |
| Docker, Windows, mobiler Browser | **Nicht ausgeführt für diesen Branch:** Diese Änderung wurde mit nativem Node und PostgreSQL sowie im Desktop-Browser geprüft; kein zusätzlicher Container- oder Plattformtest. |

Testaufruf: `npm test`. Ohne `PROPOSAL_TEST_PG_SOCKET` wird der PostgreSQL-Test ausdrücklich
übersprungen. Für ihn werden die lokal administrierbare Datenbankinstanz, `DATABASE_URL` als
Verbindungsvorlage und ein Verwaltungssocket benötigt; es werden eigene Datenbanken erstellt,
kopiert und entfernt. Die Datenbank aus der Verbindungsvorlage wird nicht verändert.
Testserver und Browser wurden nach der Prüfung beendet; die zuvor vorhandene PostgreSQL-Instanz
bleibt unberührt.

## Zwei berechnete Beispiele

- „Gleiche Fertigstellung am 11.01.2027 13:00; Lea Sommer hat bei gleicher Auslastung die kleinere Personen-ID. 1 Termin innerhalb freier Arbeitszeit und Tageskapazität. 4 Std. Puffer zur Fälligkeit.“
- „Fertig am 14.01.2027 11:30; 19 Std. 30 Min. später fertig. 25 Std. 30 Min. Puffer zur Fälligkeit.“

## Grenzen

Die Reihenfolge und Platzierung sind eine deterministische Heuristik, kein globaler Optimierer.
Bei Engpässen ist ein anderer insgesamt besserer Plan möglich. Die Rückwärtsrechnung berücksichtigt
bestehende Buchungen, reserviert aber noch keine Kapazität für konkurrierende offene Aufgaben.
Puffer und zeitliche Differenzen sind Kalenderzeit in Berliner Ortszeit, keine verfügbaren
Arbeitsstunden. Die Mindestlänge kann kleine Zwischenlücken bewusst ungenutzt lassen.
Alternativen bevorzugen eine andere zuständige Person; ohne solche Möglichkeit wird auch ein späterer Beginn bei derselben Person geprüft. Nicht zum Auftrag gehörende Fähigkeiten,
Feiertage, Engpasslösungsvorschläge und Einzelübernahme wurden nicht ergänzt.


## Nachtrag: Integration mit Dialog und Export

Im lokalen Integrationsstand sind der einheitliche Kalenderdialog, das Tagespensum mit Restverteilung,
die neuen Vorschläge und Docker gemeinsam geprüft. Die veröffentlichte README-Ergänzung `5862c2e`
ist erhalten und beschreibt anschließend die tatsächlich exportierte Oberfläche.

- Private Projektprüfung: 159 Vitest-Tests bestanden, einschließlich echter PostgreSQL-Zugriffe;
  Typprüfung, ESLint und Prettier bestanden.
- Öffentliche Vorschlagsprüfung: alle 17 Node-Tests bestanden, einschließlich Migration einer
  Datenbankkopie und manueller 50/50-Verteilung eines Entwurfs. Vier Exportprüfungen bestanden.
- Echter Docker-Build aus dem Export ohne `.env`: App und PostgreSQL healthy. Die endgültige
  Folge aller zwölf Migrationen ist ebenfalls im Container geprüft.
- Browser: zwölf Vorschläge erzeugt; Tagespensum einer 18-Stunden-Aufgabe von vier auf zwei Stunden
  geändert, Restverteilung angezeigt, zweite Person hinzugefügt, gleiche 50/50-Anteile und insgesamt
  1.080 Minuten gespeichert; vollständigen Vorschlag übernommen. Nach App-Neustart ist der gesamte
  Plan einschließlich einer Titeländerung unverändert.
- Automatische Vorschläge bleiben bei einer zuständigen Person. Manuell geänderte Entwürfe dürfen
  mehrere Personen haben. Dafür ergänzt `0011_manual_proposal_shares.sql` die ursprüngliche
  Vorschlagsmigration; bestehende Migrationen werden nicht überschrieben.
- Ist keine andere Person möglich, kann eine erneut geprüfte Alternative später bei derselben
  Person beginnen. Alte einteilige Alternativen bleiben lesbar.
- Windows-Explorer/Docker Desktop und mobile Browser wurden in dieser Integration nicht erneut
  getestet. Testbrowser, Container und ausschließlich die eigenen Testdaten wurden anschließend entfernt.

Diese Integration ist lokal vorbereitet; Veröffentlichung und Zusammenführung auf main benötigen
die ausdrückliche Nutzerfreigabe.
