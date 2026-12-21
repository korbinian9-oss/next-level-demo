import { addMinutes, berlinNow } from '../backend/domain/planner.ts';
import { weekday } from '../shared/availability.ts';
import type { Plan } from '../shared/planning.ts';

export const north = '10000000-0000-4000-8000-000000000001';
export const south = '10000000-0000-4000-8000-000000000002';
export const west = '10000000-0000-4000-8000-000000000003';

export function demoPersonId(number: number) {
  return `20000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
}

export function demoRowId(prefix: string, number: number) {
  return `${prefix}-0000-4000-8000-${String(number).padStart(12, '0')}`;
}

type Scenario = Pick<Plan, 'tasks' | 'rules' | 'exceptions' | 'assignments'> & {
  customerId: string;
  project: NonNullable<Plan['projects']>[number];
};

export function demoWorkdays(now: Date) {
  const local = berlinNow(now);
  const today = local.slice(0, 10);
  let day = today;
  if (local.slice(11) >= '09:00') day = addMinutes(local, 1440).slice(0, 10);
  const nextWorkday = (date: string) => {
    while (weekday(date) > 5) date = addMinutes(`${date}T00:00`, 1440).slice(0, 10);
    return date;
  };
  const first = nextWorkday(day);
  const second = nextWorkday(addMinutes(`${first}T00:00`, 1440).slice(0, 10));
  const third = nextWorkday(addMinutes(`${second}T00:00`, 1440).slice(0, 10));
  const fourth = nextWorkday(addMinutes(`${third}T00:00`, 1440).slice(0, 10));
  // The timeline starts today. Keep the walkthrough in the future, but include
  // an already started weekday for independent work in the same seven-day view.
  const extra =
    weekday(today) <= 5 && today < first
      ? today
      : nextWorkday(addMinutes(`${fourth}T00:00`, 1440).slice(0, 10));
  return { first, second, third, fourth, extra, last: extra > fourth ? extra : fourth };
}

function weeklyRules(members: number[]) {
  return members.flatMap((member) =>
    [1, 2, 3, 4, 5].map((weekday) => ({
      personId: demoPersonId(member),
      weekday,
      startTime: '09:00',
      endTime: member === 2 ? '13:00' : '17:00',
    })),
  );
}

type Week = ReturnType<typeof demoWorkdays>;
type Example = {
  number: number;
  title: string;
  note: string;
  priority: Plan['tasks'][number]['priority'];
  dueAt: string;
  dependsOn?: number[];
  durationMinutes: number;
};

function projectWork(projectId: string, examples: Example[]) {
  const taskId = (number: number) => demoRowId('31000000', number);
  const tasks: Plan['tasks'] = examples.map(
    ({ number, title, note, priority, dueAt, dependsOn, durationMinutes }) => ({
      id: taskId(number),
      projectId,
      title,
      note,
      priority,
      dueAt,
      dependsOn: dependsOn?.map(taskId),
      status: 'open',
      durationMinutes,
    }),
  );
  // Work is suggested only when the user requests it. No initial assignments.
  return { tasks, assignments: [] as Plan['assignments'] };
}

function websiteWork({ first, second, third, fourth, last }: Week): Example[] {
  return [
    {
      number: 1,
      title: 'Seiten für die Kundenfreigabe vorbereiten',
      note: 'Lea prüft Start- und Leistungsseiten in der Vorschau. Aylin testet Mobilansicht und Kontaktformular. Offene Punkte vor der Freigabe im Prüfprotokoll sammeln.',
      priority: 'high',
      dueAt: second + 'T13:00',
      durationMinutes: 480,
    },
    {
      number: 2,
      title: 'Kundenfreigabe einholen',
      note: 'Vorschaulink und Prüfprotokoll für die Freigaberunde bereitlegen. Rückfragen zu Text und Navigation bündeln.',
      dependsOn: [1],
      priority: 'medium',
      dueAt: second + 'T16:00',
      durationMinutes: 60,
    },
    {
      number: 101,
      title: 'Bildtexte für die Galerie schreiben',
      note: 'Für jedes Referenzbild Motiv und Besonderheit in einem kurzen Satz beschreiben.',
      priority: 'medium',
      dueAt: last + 'T13:00',
      durationMinutes: 420,
    },
    {
      number: 102,
      title: 'Kontaktformular testen',
      note: 'Per Tastatur durch das Formular gehen und Fehlermeldungen bei leeren Pflichtfeldern prüfen.',
      priority: 'high',
      dueAt: first + 'T17:00',
      durationMinutes: 240,
    },
    {
      number: 103,
      title: 'Webbilder aufbereiten',
      note: 'Ausschnitte der Referenzbilder für drei Bildschirmgrößen exportieren.',
      priority: 'medium',
      dueAt: last + 'T17:00',
      durationMinutes: 1080,
    },
    {
      number: 104,
      title: 'Weiterleitungen einrichten',
      note: 'Die meistbesuchten alten Adressen den neuen Zielseiten zuordnen und auf Schleifen prüfen.',
      priority: 'high',
      dueAt: second + 'T17:00',
      durationMinutes: 660,
    },
    {
      number: 105,
      title: 'Seitenvorlagen übertragen',
      note: 'Artikel, Teamprofile und Projektseiten aus den bestehenden Vorlagen aufbauen.',
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 645,
    },
    {
      number: 106,
      title: 'Änderungen aus der Freigabe einarbeiten',
      note: 'Nur die im Freigabeprotokoll bestätigten Textkorrekturen übernehmen.',
      dependsOn: [2],
      priority: 'high',
      dueAt: third + 'T17:00',
      durationMinutes: 90,
    },
    {
      number: 107,
      title: 'Weiterleitungen stichprobenartig prüfen',
      note: 'Je eine Adresse pro Seitentyp aufrufen und das Ergebnis festhalten.',
      dependsOn: [104],
      priority: 'medium',
      dueAt: third + 'T17:00',
      durationMinutes: 45,
    },
    {
      number: 108,
      title: 'Startseite veröffentlichen',
      note: 'Zuerst die freigegebene Version sichern, danach die neue Startseite freischalten.',
      dependsOn: [106, 107],
      priority: 'high',
      dueAt: fourth + 'T16:00',
      durationMinutes: 60,
    },
    {
      number: 109,
      title: 'Vorschaubild für geteilte Links prüfen',
      note: 'Seitentitel und Vorschaubild der veröffentlichten Startseite kontrollieren.',
      dependsOn: [108],
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 30,
    },
    {
      number: 110,
      title: 'Redaktionsschulung vorbereiten',
      note: 'Eine Übung zum Austausch eines Bildes und zur Vorschau eines Artikels ausarbeiten.',
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 90,
    },
  ];
}

function launchWork({ first, second, third, fourth, last }: Week): Example[] {
  return [
    {
      number: 3,
      title: 'Abnahmetest für Starterset durchführen',
      note: 'Musterpackung, Kurzanleitung und Bestellstrecke anhand eines Testkaufs prüfen. Abweichungen für die Freigabe zusammenfassen.',
      priority: 'high',
      dueAt: first + 'T15:00',
      durationMinutes: 120,
    },
    {
      number: 4,
      title: 'Produktfreigabe erteilen',
      note: 'Testergebnis und offene Punkte im Freigabetermin bewerten. Freigabeentscheidung für die Veröffentlichung festhalten.',
      dependsOn: [3],
      priority: 'high',
      dueAt: second + 'T15:00',
      durationMinutes: 60,
    },
    {
      number: 5,
      title: 'Produktseite veröffentlichen',
      note: 'Nach der Produktfreigabe Texte und Bilder freischalten und den Bestelllink bei der Veröffentlichung prüfen.',
      dependsOn: [4],
      priority: 'medium',
      dueAt: third + 'T15:00',
      durationMinutes: 90,
    },
    {
      number: 201,
      title: 'Montagevideos schneiden',
      note: 'Montage des Startersets mit Untertiteln versehen und nach Arbeitsschritten schneiden.',
      priority: 'medium',
      dueAt: last + 'T17:00',
      durationMinutes: 1320,
    },
    {
      number: 202,
      title: 'Prüfunterlagen erstellen',
      note: 'Für die Serienfertigung Messwerte und Toleranzen je Bauteil eintragen und Musterfotos hinterlegen.',
      priority: 'high',
      dueAt: last + 'T17:00',
      durationMinutes: 1380,
    },
    {
      number: 203,
      title: 'Shopvarianten anlegen',
      note: 'Artikelnummern, Farben und Lieferumfang für alle Varianten als Entwurf speichern.',
      priority: 'high',
      dueAt: second + 'T17:00',
      durationMinutes: 645,
    },
    {
      number: 204,
      title: 'Katalogfotos auswählen',
      note: 'Für den Händlerkatalog je Variante eine Gesamtansicht und zwei Detailfotos auswählen.',
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 780,
    },
    {
      number: 205,
      title: 'Lagerbestand mit dem Shop abgleichen',
      note: 'Reservierte Muster vom verkäuflichen Bestand abziehen.',
      priority: 'high',
      dueAt: first + 'T17:00',
      durationMinutes: 60,
    },
    {
      number: 206,
      title: 'Bestellbestätigung im Live-Shop prüfen',
      note: 'Mit einem Testkauf Artikelbezeichnung, Versandkosten und Liefertermin kontrollieren.',
      dependsOn: [5, 205],
      priority: 'high',
      dueAt: third + 'T17:00',
      durationMinutes: 30,
    },
    {
      number: 207,
      title: 'Händler über den Verkaufsstart informieren',
      note: 'Bestelllink und aktuelle Lieferzeiten in die Nachricht an die Vertriebspartner aufnehmen.',
      dependsOn: [206],
      priority: 'medium',
      dueAt: fourth + 'T17:00',
      durationMinutes: 60,
    },
    {
      number: 208,
      title: 'Vergleichstabelle der Varianten prüfen',
      note: 'Lieferumfang in der Tabelle mit den gespeicherten Varianten vergleichen.',
      dependsOn: [203],
      priority: 'low',
      dueAt: fourth + 'T17:00',
      durationMinutes: 45,
    },
    {
      number: 209,
      title: 'Antworten auf Fragen zum Zubehör entwerfen',
      note: 'Drei typische Fragen zur Kompatibilität der Zubehörteile für das Serviceteam beantworten.',
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 90,
    },
  ];
}

function rolloutWork({ first, second, third, fourth, last }: Week): Example[] {
  return [
    {
      number: 6,
      title: 'Annahmeprozess am Pilotstandort erproben',
      note: 'Den neuen Ablauf für Serviceanfragen einmal vom Eingang bis zur Übergabe durchspielen. Die Ergebnisse für das Standortteam festhalten.',
      priority: 'medium',
      dueAt: first + 'T16:00',
      durationMinutes: 120,
    },
    {
      number: 7,
      title: 'Rollout am Standort West begleiten',
      note: 'Das Standortteam in den neuen Annahmeprozess einweisen und den ersten Vorgang gemeinsam prüfen. Sandra kann den Termin bei Pauls Abwesenheit übernehmen.',
      dependsOn: [6],
      priority: 'high',
      dueAt: second + 'T16:00',
      durationMinutes: 180,
    },
    {
      number: 8,
      title: 'Rückmeldungen aus dem Standort auswerten',
      note: 'Rückfragen der ersten Schicht zusammentragen und die häufigsten Punkte für die nächste Einweisung festhalten.',
      dependsOn: [7],
      priority: 'low',
      dueAt: third + 'T16:00',
      durationMinutes: 60,
    },
    {
      number: 301,
      title: 'Servicegeräte einrichten',
      note: 'Für jede Außenstelle das Standortprofil aufspielen und die Verbindung zum Etikettendrucker testen.',
      priority: 'high',
      dueAt: last + 'T17:00',
      durationMinutes: 948,
    },
    {
      number: 302,
      title: 'Schichtleitungen einweisen',
      note: 'An jeder Station eine Rückfrage, eine Weiterleitung und einen Schichtwechsel durchspielen.',
      priority: 'medium',
      dueAt: last + 'T17:00',
      durationMinutes: 1320,
    },
    {
      number: 303,
      title: 'Tickets den Teams zuordnen',
      note: 'Für jede Ticketkategorie eine zuständige Gruppe und eine Vertretung hinterlegen.',
      priority: 'high',
      dueAt: second + 'T17:00',
      durationMinutes: 735,
    },
    {
      number: 304,
      title: 'Schulungsfälle anlegen',
      note: 'Fiktive Anfragen mit unterschiedlichen Dringlichkeiten und Rückrufwünschen vorbereiten.',
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 720,
    },
    {
      number: 305,
      title: 'Ersatzgeräte am Empfang prüfen',
      note: 'Akkustand, Ladegeräte und das Anmeldeprofil am Empfang kontrollieren.',
      priority: 'high',
      dueAt: first + 'T17:00',
      durationMinutes: 60,
    },
    {
      number: 306,
      title: 'Weiterleitung dringender Anfragen testen',
      note: 'Eine dringende Testanfrage an die Vertretung leiten und den Eingang bestätigen lassen.',
      dependsOn: [303],
      priority: 'high',
      dueAt: third + 'T17:00',
      durationMinutes: 45,
    },
    {
      number: 307,
      title: 'Kurzanleitung für die Spätschicht überarbeiten',
      note: 'Die häufigsten Rückfragen mit je einem Beispiel aus der Übungsumgebung beantworten.',
      dependsOn: [8],
      priority: 'medium',
      dueAt: fourth + 'T17:00',
      durationMinutes: 90,
    },
    {
      number: 308,
      title: 'Ablauf mit der Standortleitung abnehmen',
      note: 'Testergebnis und Kurzanleitung gemeinsam prüfen und die nächste Einführung abstimmen.',
      dependsOn: [306, 307],
      priority: 'medium',
      dueAt: last + 'T17:00',
      durationMinutes: 60,
    },
    {
      number: 309,
      title: 'Übergabeprotokoll ablegen',
      note: 'Die bestätigte Fassung für alle Schichtleitungen im Projektordner ablegen.',
      dependsOn: [308],
      priority: 'low',
      dueAt: last + 'T17:00',
      durationMinutes: 30,
    },
  ];
}

export function demoScenarios(now: Date): Scenario[] {
  const week = demoWorkdays(now);
  const website = demoRowId('60000000', 1);
  const launch = demoRowId('60000000', 2);
  const rollout = demoRowId('60000000', 3);
  const websiteTeam = [2, 3, 4];
  const launchTeam = [5, 6, 7];
  const rolloutTeam = [10, 11, 12];
  return [
    {
      customerId: north,
      project: { id: website, name: 'Website-Relaunch', memberIds: websiteTeam.map(demoPersonId) },
      rules: weeklyRules(websiteTeam),
      exceptions: [],
      ...projectWork(website, websiteWork(week)),
    },
    {
      customerId: south,
      project: { id: launch, name: 'Produktstart', memberIds: launchTeam.map(demoPersonId) },
      rules: weeklyRules(launchTeam),
      exceptions: [],
      ...projectWork(launch, launchWork(week)),
    },
    {
      customerId: west,
      project: { id: rollout, name: 'Standort-Rollout', memberIds: rolloutTeam.map(demoPersonId) },
      rules: weeklyRules(rolloutTeam),
      exceptions: [
        { personId: demoPersonId(10), date: week.second, startTime: null, endTime: null },
      ],
      ...projectWork(rollout, rolloutWork(week)),
    },
  ];
}
