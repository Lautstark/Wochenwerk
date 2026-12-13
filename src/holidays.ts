/* Which days are Feiertage, and what each of them looks like on the board.

   Two halves, and neither guesses. Which public holiday falls on which day in
   which Bundesland is law, and it changes — Thüringen added the Weltkindertag in
   2019, Mecklenburg-Vorpommern the Frauentag in 2023 — so it is `feiertagejs`'s,
   which keeps up with that and names every holiday by a fixed id. The days a
   small child knows that are no public holiday — Fasching, Sankt Martin,
   Nikolaus, Heiligabend — are arithmetic, and are worked out here.

   What a day looks like is a table written by hand: one row per holiday, keyed
   by that id, naming one METACOM file, one ARASAAC pictogram and one sentence.
   A holiday the table has no row for is not shown. Nothing is matched by name,
   nothing by similarity: a new id from the library is a row somebody writes.

   The quiet days — Karfreitag, Fronleichnam, Allerheiligen and the rest — carry
   the neutral Feiertag picture and say only that it is one. Explaining a church
   holiday to a two-year-old is the household's to do, not the board's.

   DOM-free: the calendar writes these as series (db.ts), the board never asks. */
import { getHolidays, type HolidayType, type Region } from "feiertagejs";

export type Bundesland = Exclude<Region, "BUND" | "ALL" | "AUGSBURG">;

/* In the order the place search writes them, so the weather's `where` can be
   recognised by an exact match and nothing looser. */
export const BUNDESLAENDER: ReadonlyArray<readonly [Bundesland, string]> = [
  ["BW", "Baden-Württemberg"], ["BY", "Bayern"], ["BE", "Berlin"], ["BB", "Brandenburg"],
  ["HB", "Bremen"], ["HH", "Hamburg"], ["HE", "Hessen"], ["MV", "Mecklenburg-Vorpommern"],
  ["NI", "Niedersachsen"], ["NW", "Nordrhein-Westfalen"], ["RP", "Rheinland-Pfalz"], ["SL", "Saarland"],
  ["SN", "Sachsen"], ["ST", "Sachsen-Anhalt"], ["SH", "Schleswig-Holstein"], ["TH", "Thüringen"],
];
export const landName = (land: string) => BUNDESLAENDER.find(([code]) => code === land)?.[1] ?? land;

/** The Bundesland a weather place lies in, where its name says so exactly. */
/* Open-Meteo writes the state in German before the country — „Bayern,
   Deutschland" — and a place outside Germany or a town that is its own state
   („Berlin, Deutschland" for Berlin itself is written without the state) is
   simply not recognised. It is a suggestion in the settings, never a choice. */
export function landOf(where: string | undefined): Bundesland | undefined {
  if (!where) return undefined;
  const [state, country] = where.split(",").map(part => part.trim());
  if (country !== undefined && country !== "Deutschland") return undefined;
  return BUNDESLAENDER.find(([, name]) => name === state)?.[0];
}

export type HolidayId =
  | "neujahr" | "dreikoenige" | "fasching" | "frauentag" | "karfreitag" | "ostern" | "maifeiertag"
  | "himmelfahrt" | "vatertag" | "muttertag" | "pfingsten" | "fronleichnam" | "mariahimmelfahrt"
  | "kindertag" | "einheit" | "reformationstag" | "halloween" | "allerheiligen" | "sanktmartin"
  | "busstag" | "advent" | "nikolaus" | "heiligabend" | "weihnachten" | "silvester";

export type Holiday = {
  id: HolidayId;
  /** What the calendar calls it. The board draws no text. */
  title: string;
  /** The day sentence — `dayFact` speaks an all-day appointment's `speech` whole. */
  speech: string;
  /** A METACOM name, as `metacom.idForName` resolves it: folder and file stem. */
  metacom: string;
  /** An ARASAAC pictogram number, for a household without a METACOM folder. */
  arasaac: string;
  /** Whether it is ticked until somebody says otherwise. */
  on: boolean;
  /** The public holidays this row stands for, by the library's id. */
  law?: HolidayType[];
  /** Or the days it falls on in a year, worked out here. Easter Sunday is handed in. */
  rule?: (year: number, easter: Date, land: Bundesland) => Date[];
};

const NEUTRAL = { metacom: "Feste/feiertag", arasaac: "7099", speech: "Heute ist Feiertag." };
const day = (year: number, month: number, date: number) => new Date(year, month - 1, date);
const plus = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
/* The Sunday `weeks` weeks before Christmas Eve's week: the fourth Advent is the
   last Sunday before the 25th. */
const adventSunday = (year: number, which: number) => {
  const eve = day(year, 12, 24);
  return plus(eve, -eve.getDay() - 7 * (4 - which));
};
const secondSundayOfMay = (year: number) => {
  const first = day(year, 5, 1);
  return plus(first, (7 - first.getDay()) % 7 + 7);
};
/* Where Karneval is the Rhineland's, the children's day is Rosenmontag; in the
   rest of the country it is Faschingsdienstag. A Kita's own party is the
   household's appointment, and usually on neither. */
const ROSENMONTAG: Bundesland[] = ["NW", "RP", "SL"];

/* In the order of the year, which is the order the settings list them in. */
export const HOLIDAYS: readonly Holiday[] = [
  { id: "neujahr", title: "Neujahr", speech: "Heute ist Neujahr.", metacom: "Feste/neujahr", arasaac: "5071", on: true, law: ["NEUJAHRSTAG"] },
  { id: "dreikoenige", title: "Heilige Drei Könige", speech: "Heute ist Dreikönigstag.", metacom: "Religion/heiligedreikoenige", arasaac: "26390", on: true, law: ["HEILIGEDREIKOENIGE"] },
  { id: "fasching", title: "Fasching", speech: "Heute ist Fasching.", metacom: "Feste/fasching", arasaac: "3074", on: true,
    rule: (_year, easter, land) => [plus(easter, ROSENMONTAG.includes(land) ? -48 : -47)] },
  { id: "frauentag", title: "Frauentag", ...NEUTRAL, on: true, law: ["WELTFRAUENTAG"] },
  { id: "karfreitag", title: "Karfreitag", ...NEUTRAL, on: true, law: ["KARFREITAG"] },
  /* Easter Sunday is a public holiday in Brandenburg alone, and Easter
     everywhere — so the Sunday is worked out here and the Monday is the law's. */
  { id: "ostern", title: "Ostern", speech: "Heute ist Ostern.", metacom: "Feste/osterhase", arasaac: "39162", on: true,
    law: ["OSTERMONTAG"], rule: (_year, easter) => [easter] },
  { id: "maifeiertag", title: "Maifeiertag", ...NEUTRAL, metacom: "Feste/maibaum", on: true, law: ["TAG_DER_ARBEIT"] },
  { id: "himmelfahrt", title: "Christi Himmelfahrt", ...NEUTRAL, metacom: "Feste/himmelfahrt", on: true, law: ["CHRISTIHIMMELFAHRT"] },
  { id: "vatertag", title: "Vatertag", speech: "Heute ist Vatertag.", metacom: "Feste/vatertag", arasaac: "3093", on: false,
    rule: (_year, easter) => [plus(easter, 39)] },
  { id: "muttertag", title: "Muttertag", speech: "Heute ist Muttertag.", metacom: "Feste/muttertag", arasaac: "3091", on: false,
    rule: year => [secondSundayOfMay(year)] },
  { id: "pfingsten", title: "Pfingsten", speech: "Heute ist Pfingsten.", metacom: "Feste/pfingsten", arasaac: "7099", on: true,
    law: ["PFINGSTMONTAG"], rule: (_year, easter) => [plus(easter, 49)] },
  { id: "fronleichnam", title: "Fronleichnam", ...NEUTRAL, on: true, law: ["FRONLEICHNAM"] },
  { id: "mariahimmelfahrt", title: "Mariä Himmelfahrt", ...NEUTRAL, on: true, law: ["MARIAHIMMELFAHRT"] },
  { id: "kindertag", title: "Kindertag", speech: "Heute ist Kindertag.", metacom: "Politik/kinder_der_welt", arasaac: "36560", on: true, law: ["WELTKINDERTAG"] },
  { id: "einheit", title: "Tag der Deutschen Einheit", ...NEUTRAL, on: true, law: ["DEUTSCHEEINHEIT"] },
  { id: "reformationstag", title: "Reformationstag", ...NEUTRAL, on: true, law: ["REFORMATIONSTAG"] },
  { id: "halloween", title: "Halloween", speech: "Heute ist Halloween.", metacom: "Feste/halloweenkuerbis", arasaac: "6951", on: true,
    rule: year => [day(year, 10, 31)] },
  { id: "allerheiligen", title: "Allerheiligen", ...NEUTRAL, on: true, law: ["ALLERHEILIGEN"] },
  { id: "sanktmartin", title: "Sankt Martin", speech: "Heute ist Sankt Martin.", metacom: "Feste/martinstag", arasaac: "7099", on: true,
    rule: year => [day(year, 11, 11)] },
  { id: "busstag", title: "Buß- und Bettag", ...NEUTRAL, on: true, law: ["BUBETAG"] },
  /* No *erster*: an ordinal is a count, and the board does not count. */
  { id: "advent", title: "Advent", speech: "Heute ist Advent.", metacom: "Feste/adventskranz1", arasaac: "37174", on: false,
    rule: year => [adventSunday(year, 1)] },
  { id: "nikolaus", title: "Nikolaus", speech: "Heute ist Nikolaus.", metacom: "Feste/nikolausstiefel", arasaac: "2667", on: true,
    rule: year => [day(year, 12, 6)] },
  { id: "heiligabend", title: "Heiligabend", speech: "Heute ist Heiligabend.", metacom: "Feste/heiligabend", arasaac: "8260", on: true,
    rule: year => [day(year, 12, 24)] },
  { id: "weihnachten", title: "Weihnachten", speech: "Heute ist Weihnachten.", metacom: "Feste/weihnachtsbaum", arasaac: "3134", on: true,
    law: ["ERSTERWEIHNACHTSFEIERTAG", "ZWEITERWEIHNACHTSFEIERTAG"] },
  { id: "silvester", title: "Silvester", speech: "Heute ist Silvester.", metacom: "Feste/feuerwerksilvester", arasaac: "8261", on: true,
    rule: year => [day(year, 12, 31)] },
];
export const holidayById = (id: string) => HOLIDAYS.find(holiday => holiday.id === id);

const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/* One year of the library, asked once per year and Land: a week on the board
   reads seven days, and the settings list reads a year ahead for every row. */
const asked = new Map<string, { name: HolidayType; date: string }[]>();
function lawOf(year: number, land: Bundesland | "ALL") {
  const key = `${year}:${land}`;
  let found = asked.get(key);
  if (!found) {
    found = getHolidays(year, land).map(holiday => ({ name: holiday.name, date: holiday.dateString }));
    asked.set(key, found);
  }
  return found;
}
const easterOf = (year: number) => new Date(`${lawOf(year, "ALL").find(holiday => holiday.name === "OSTERSONNTAG")!.date}T00:00`);

/** The days a holiday falls on in one year, in one Land. Empty where it is none there. */
export function holidayDates(id: string, land: Bundesland, year: number): string[] {
  const holiday = holidayById(id);
  if (!holiday) return [];
  const law = holiday.law ? lawOf(year, land).filter(item => holiday.law!.includes(item.name)).map(item => item.date) : [];
  /* A row that stands for a public holiday is that holiday or nothing: Easter
     Sunday without Easter Monday would be a Land where Easter is not a holiday,
     and there is none. */
  if (holiday.law && !law.length) return [];
  const worked = holiday.rule ? holiday.rule(year, easterOf(year), land).map(iso) : [];
  return [...new Set([...worked, ...law])].sort();
}

/** Every day a holiday falls on between two dates, both included. */
export function holidayBetween(id: string, land: Bundesland, from: string, until: string): string[] {
  const dates: string[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(until.slice(0, 4)); year++) {
    for (const date of holidayDates(id, land, year)) if (date >= from && date <= until) dates.push(date);
  }
  return dates;
}

/** Whether a holiday is one at all in this Land — Buß- und Bettag only in Sachsen. */
export const holidayIn = (id: string, land: Bundesland, year: number) =>
  holidayDates(id, land, year).length > 0 || holidayDates(id, land, year + 1).length > 0;

/** When it next comes, from a day on: that day itself if it is one. */
export function nextDates(id: string, land: Bundesland, today: string): string[] {
  const year = Number(today.slice(0, 4));
  for (const candidate of [year, year + 1]) {
    const dates = holidayDates(id, land, candidate);
    if (dates.length && dates[dates.length - 1] >= today) return dates.filter(date => date >= today);
  }
  return [];
}

/** Every sentence a holiday can say, for the recorder. */
export const holidaySentences = (): string[] => [...new Set(HOLIDAYS.map(holiday => holiday.speech))];
