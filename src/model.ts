/* What both routes agree on: the calendar writes these records, the board reads
   them. Nothing here knows where they are stored. */
import { holidayBetween, type Bundesland } from "./holidays.js";

/** Household configuration: the visible window of a day and the planning grid. */
export const board = { from: "07:00", to: "20:30", snap: 15 };

/* A symbol is named, never embedded. For METACOM the name is the path relative to
   the household's own licensed folder, which is what `bildquelle` indexes by; for
   ARASAAC it is the pictogram number. The files of a licensed collection, an index
   of one and a count of it never travel — a reference does. See ADR 002.

   A household's own photo is the one picture that is embedded: it belongs to
   nobody else, so there is no collection to name it in. It is cropped and shrunk
   before it is kept, and travels in `image` as a data URL, the way a person's
   face does. */
export type Source = "metacom" | "arasaac" | "photo";
export type SymbolRef = { source: Source; id: string; label: string; image?: string };

/* An ordinary appointment carries its symbols directly. It needs nothing else: it
   is written once — as a series, usually — and a picture is all the board asks of
   it.

   A choice appointment is the exception, and the reason is physical. What may be
   picked is a set of laminated cards that exist in the household, each with a
   symbol, something to say when it is offered, and the NFC tag — or tags, comma
   separated, where the household has the same card twice — to be recognised by.
   That is an object, so it is a record: a `Card`. Cards are made once and used by
   every choice appointment that offers them. */
export type Card = { id: string; name: string; symbol?: SymbolRef; speech?: string; nfc?: string; updatedAt: number };

/* Ten tones that stay apart from each other on a light and a dark ground. Colour is
   what makes a week readable: without it seven columns of the same routine are one
   grey block, and the forty-five minutes that must not be missed look exactly like
   the five hours that repeat. */
export const TONES = ["#4f8fd6", "#59a36c", "#d1913c", "#c4604f", "#8a6bc4", "#3fa3a0", "#c2679b", "#7d8f4a", "#a8703c", "#6f7683"];
/* A colour without a record behind it: the same symbol is always the same colour,
   so the week reads as a pattern and nothing has to be stored or chosen. */
export function hashTone(seed: string): string {
  let sum = 0;
  for (let index = 0; index < seed.length; index++) sum = (sum * 31 + seed.charCodeAt(index)) >>> 0;
  return TONES[sum % TONES.length];
}

/* One appointment, one record, one UUID, one day: a conflict then needs two people
   editing the same appointment rather than the same evening. See ADR 002.

   An appointment is always concrete — a date, and a time span unless it lasts all
   day. No rule is ever stored, so the board reads what was planned and never has
   to work anything out. That also means a change to what happens from October
   cannot rewrite what September's board showed. */
export type Appointment = {
  id: string;
  date: string;
  /** Absent on both means all day. */
  start?: string;
  end?: string;
  /** A name of its own. Without one the appointment is called after what happens. */
  title?: string;
  /* The board never draws a title — it draws symbols — so a title is written for
     whoever is planning, and may carry what the child is not told: a room, a
     practice, a surname. `speech` is the word said instead where those come
     apart, and it is empty everywhere else. */
  speech?: string;
  /* A sentence of the household's own where the proposed one is not what they
     would say, one per moment the board speaks about a timed appointment — the
     whole sentence, not a word inside it. Absent where the proposal stands. An
     all-day appointment has one sentence and it is `speech`; see `dayFact`. */
  said?: Said;
  /** What happens: the symbols this appointment shows. */
  symbols: SymbolRef[];
  /** Or what may happen: the cards offered, and which one an input picked. */
  options: string[];
  chosen?: string;
  people: string[];
  showPeople: boolean;
  /** Whether the household is not at home on this day. */
  /* Not *Urlaub*: a holiday is one of the things this covers and the narrowest
     of them. A weekend at a grandmother's, a week at a hospital, the days
     around a move — the record says only that we are somewhere else, and the
     announcement says only that. What kind of somewhere else it is, is what the
     appointment's own picture and its own sentence say. */
  /* All-day only, and it changes nothing about what is drawn: an absence is the
     same bar it always was, carrying whatever picture the household gave it. It
     is read by the announcement alone, which has to choose a wording and so has
     to know what kind of day it is — a picture never does. Absent everywhere it
     was not asked, which is what keeps a Ferientag from being told we are away.
     See docs/speech.md. */
  away?: boolean;
  /** Which batch this was created in, if any. A label, never a rule. */
  series?: string;
  /** The first or the last day of a stretch that starts or ends at a time. */
  /* Such a day is drawn as a timed card, and its other edge is filled in with
     the board's own: the evening of the first day runs until bedtime, the
     morning of the last day starts at getting up. This says that the
     filled-in edge is not an end — the guest does not leave at bedtime — so the
     announcement speaks the day as a fact rather than as an appointment that
     runs out. See ADR 007. */
  part?: "first" | "last";
  updatedAt: number;
};
export const allDay = (appointment: Appointment) => !appointment.start;
/* What belongs in the band across the top of the week rather than in a day's
   column: every all-day appointment, and the first and last day of a stretch
   with times. Those carry a time and are still days of the stretch — Malte is
   coming on Sunday evening, and the band says so from Sunday on (ADR 007). */
export const banded = (appointment: Appointment) => allDay(appointment) || !!appointment.part;
/** The moments the board says something about a timed appointment. */
export type Moment = "now" | "ending" | "soon" | "after";
export type Said = Partial<Record<Moment, string>>;
/** A day the household spends somewhere else. */
/* The edge days of a timed stretch count: we leave on the first and come back on
   the last, and the announcement asks which part of the last day is still away. */
export const notAtHome = (appointment: Appointment) => (allDay(appointment) || !!appointment.part) && !!appointment.away;

/* A series records how a batch of appointments was made — the pattern and how far
   it ran — so they can be listed, extended and cleared away together. It is not
   authoritative: losing it loses those three conveniences and nothing else, and the
   board never sees it. A visit over a weekend is the same mechanism as a weekly
   Kita, only shorter. */
export type Pattern =
  | { kind: "daily" }
  | { kind: "weekly"; weekdays: number[] }
  | { kind: "yearly" }
  /* A Feiertag in a Bundesland: the days come from holidays.ts, year by year.
     One rule per holiday, written by the settings and never by the editor, so
     an occurrence is edited or deleted like any other day of a batch. */
  | { kind: "holiday"; holiday: string; land: Bundesland };
/* What every day of a batch looks like. An appointment minus the three things that
   belong to a day rather than to the rule: which day it is, which batch it is in,
   and what was picked on it. */
export type Shape = Omit<Appointment, "id" | "date" | "series" | "chosen" | "updatedAt">;

/* A rule, not its consequences.
 *
 * A daily series used to be written out as three thousand records that differed
 * in nothing but their date — the same fact stored three thousand times, and three
 * thousand writes every time the rule changed. It is one record now, and the days
 * it covers are worked out when a week is read.
 *
 * Two things stay concrete, because they are the days that stopped following the
 * rule: an occurrence somebody edited is stored as an appointment of its own and
 * stands in for the derived one, and an occurrence somebody deleted is a date in
 * `skipped`. Everything else is arithmetic. This is how iCalendar has done it for
 * thirty years, for the same reason. */
export type Series = { id: string; pattern: Pattern; from: string; until: string; shape: Shape;
  /** Dates the rule covers that were removed one at a time. */
  skipped: string[]; allDay: boolean;
  /** A stretch's time on its first day and on its last. Absent: all day. ADR 007. */
  arrives?: string; leaves?: string;
  createdAt: number; updatedAt: number };

/* What a day of a stretch is, given where the stretch begins and ends and at what
   time. The middle is all day. The first day runs from the time it arrives until
   the board's evening; the last day from the board's morning until the time it
   leaves. Both edges are filled in rather than left open, so that every reader
   that has ever drawn a timed card can draw these, including one that has never
   heard of a stretch with times (ADR 007). A stretch of one day is just a timed
   appointment. Whatever edge is past the board's window is widened just enough
   to leave one grid step. */
export function edgesOn(date: string, first: string, last: string, arrives?: string, leaves?: string): Pick<Appointment, "start" | "end" | "part"> {
  const opens = date === first && !!arrives, closes = date === last && !!leaves;
  if (opens && closes) return { start: arrives, end: minute(leaves!) > minute(arrives!) ? leaves : clock(minute(arrives!) + board.snap), part: undefined };
  if (opens) return { start: arrives, end: clock(Math.max(minute(board.to), snapped(arrives!) + board.snap)), part: "first" };
  if (closes) return { start: clock(Math.min(minute(board.from), Math.max(0, snapped(leaves!) - board.snap))), end: leaves, part: "last" };
  return { start: undefined, end: undefined, part: undefined };
}
/* Only what a day actually has: a middle day carries no `start: undefined`, so
   it compares and merges like every all-day day written before this. */
const timesOf = (series: Series, date: string) => series.arrives || series.leaves
  ? Object.fromEntries(Object.entries(edgesOn(date, series.from, series.until, series.arrives, series.leaves))
      .filter(([, value]) => value !== undefined)) : {};

/* A derived occurrence has no record and so has no identity of its own — this is a
   handle for the week on screen, and deliberately not a UUID, so that anything
   holding one can tell it apart from something that was actually stored.
   conventions.md §1.1 governs records; this is not one. */
export const occurrenceId = (series: string, date: string) => `${series}@${date}`;
export const isDerived = (id: string) => id.includes("@");
export const cameFrom = (id: string) => { const at = id.indexOf("@"); return { series: id.slice(0, at), date: id.slice(at + 1) }; };

/** The days a rule covers inside a window, as appointments. */
export function expand(series: Series, from: string, to: string): Appointment[] {
  const stop = series.until < to ? series.until : to;
  /* A yearly rule is anchored to the day it began — its month and day come from
     there and from nowhere else, so the window it is being read through may not
     stand in for that. Clamping one to the Monday on screen turns a birthday in
     October into a birthday on that Monday, every year. Daily and weekly rules say
     nothing about which day they started on, so clamping those is free. */
  const start = series.pattern.kind === "yearly" ? series.from
    : series.from > from ? series.from : from;
  if (stop < start) return [];
  const skipped = new Set(series.skipped);
  return occurrences(series.pattern, start, stop)
    .filter(date => date >= from && !skipped.has(date))
    .map(date => ({ ...structuredClone(series.shape), ...timesOf(series, date), id: occurrenceId(series.id, date), date, series: series.id, updatedAt: series.updatedAt }));
}
export const samePattern = (a: Pattern, b: Pattern): boolean =>
  a.kind === b.kind && (a.kind !== "weekly" || (b.kind === "weekly"
    && a.weekdays.length === b.weekdays.length && a.weekdays.every((day, index) => day === b.weekdays[index])))
  && (a.kind !== "holiday" || (b.kind === "holiday" && a.holiday === b.holiday && a.land === b.land));

/* Whether an appointment has been given something of its own since the batch wrote
   it. Nothing records that, and nothing should: it is a comparison, not a flag, and
   what it is compared against is the one somebody is looking at. It is what lets a
   reshape say not only how many appointments it removes but how many of them
   somebody had already touched. */
const sayings = (item: Appointment) => JSON.stringify(Object.entries(item.said ?? {}).sort());
export function strays(appointment: Appointment, like: Appointment): boolean {
  const alike = (a: string[], b: string[]) => a.length === b.length && a.every((item, index) => item === b[index]);
  const marks = (item: Appointment) => item.symbols.map(symbol => `${symbol.source}:${symbol.id}`);
  return (appointment.title ?? "") !== (like.title ?? "")
    || appointment.start !== like.start || appointment.end !== like.end
    || appointment.chosen !== like.chosen || appointment.showPeople !== like.showPeople
    || !!appointment.away !== !!like.away
    || (appointment.speech ?? "") !== (like.speech ?? "") || sayings(appointment) !== sayings(like)
    || !alike(marks(appointment), marks(like)) || !alike(appointment.options, like.options)
    || !alike(appointment.people, like.people);
}

/* A birthday is not a kind of appointment. It is a date on a person, and the
   appointments it produces are ordinary all-day ones carrying that person. The
   crown is then derived rather than stored: any day that is somebody's birthday
   wears one, and nothing in the appointment has to say so. */
export type Person = {
  id: string; name: string; initials: string; tone: string; photo?: string; birthday?: string; birthdaySeries?: string;
  /* Whether the board is for this person: one of the children who stand in front
     of it, and not a guest, a grandparent or a parent. Said of who the person is
     rather than of one thing the board does, because more than one thing follows
     from it: the board puts their name in front of a sentence about them alone
     (*Mia, jetzt ist Turnen* — `addressee` in announce.ts), and the calendar lists
     them first. Addressing everybody is what said *Toni, jetzt ist Toni zu
     Besuch*. Asked rather than worked out, because nothing on the record tells a
     child of the house from a child staying the week. */
  boardFor?: boolean;
  updatedAt: number;
};
/* Asked through `anniversary` rather than by comparing month and day, because
   that comparison has no answer for somebody born on 29 February in the three
   years out of four that have no such day — and the yearly rule drawing the
   bar and this naming it have to agree on which day it is, or the bar stands
   there without a name. */
export const bornOn = (person: Person, date: string) =>
  !!person.birthday && anniversary(person.birthday, Number(date.slice(0, 4))) === date;

/* Appointments that run at the same time share the width of their day. Both routes
   lay them out the same way, so the board and the calendar never disagree about
   what is parallel to what. */
export type Laid = { appointment: Appointment; lane: number; lanes: number };
export function lanesOf(appointments: Appointment[]): Laid[] {
  const laid: Laid[] = [...appointments]
    .sort((a, b) => snapped(a.start ?? "00:00") - snapped(b.start ?? "00:00") || snapped(b.end ?? "00:00") - snapped(a.end ?? "00:00"))
    .map(appointment => ({ appointment, lane: 0, lanes: 1 }));
  let cluster: Laid[] = [], ends: number[] = [], clusterEnd = -Infinity;
  const close = () => {
    const lanes = cluster.reduce((most, item) => Math.max(most, item.lane + 1), 1);
    cluster.forEach(item => { item.lanes = lanes; });
    cluster = []; ends = []; clusterEnd = -Infinity;
  };
  laid.forEach(item => {
    const start = snapped(item.appointment.start ?? "00:00"), end = snapped(item.appointment.end ?? "00:00");
    if (start >= clusterEnd) close();
    const free = ends.findIndex(taken => taken <= start);
    item.lane = free === -1 ? ends.length : free;
    ends[item.lane] = end;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, end);
  });
  close();
  return laid;
}

/* A stretch of days that are one thing.
 *
 * A visit lasting three days is three all-day appointments of one series — the
 * calendar drew each of them, so the name and the face stood there three times.
 * They are one bar now, and this works out which days belong to it.
 *
 * Days join a run when they are consecutive and say the same thing. Same series
 * is not enough: a day somebody edited says something else, and a bar that
 * spanned it would be captioned with a name that is wrong for one of its days.
 * So an edited day breaks the run and stands as its own bar, which is exactly
 * what it is. */
export type Run = { appointment: Appointment; days: string[]; lane: number; lanes: number;
  /** Whether the stretch carries on outside the days being looked at. */
  before: boolean; after: boolean;
  /** The time it begins on its first day and ends on its last, where those are
      days of this run and the stretch has a time there (ADR 007). */
  arrives?: string; leaves?: string };

const sameThing = (appointment: Appointment) => [
  appointment.series ?? appointment.id, appointment.title ?? "",
  appointment.symbols.map(symbol => `${symbol.source}:${symbol.id}`).join(","),
  appointment.people.join(","), appointment.options.join(","), appointment.chosen ?? "",
].join("|");

export function runsOf(appointments: Appointment[], dates: string[], series: Map<string, Series>): Run[] {
  const open: Map<string, Run> = new Map();
  const runs: Run[] = [];
  dates.forEach((date, index) => {
    const here = new Map(appointments.filter(item => item.date === date && banded(item))
      .map(item => [sameThing(item), item]));
    for (const key of open.keys()) if (!here.has(key)) open.delete(key);
    for (const [key, appointment] of here) {
      const running = open.get(key);
      /* Consecutive means the day before, not merely an earlier day: a Monday and
         a Thursday of one series are two stretches with a gap, and drawing them as
         one bar would claim two days that are not planned. */
      if (running && running.days[running.days.length - 1] === dates[index - 1]) { running.days.push(date); continue; }
      const run: Run = { appointment, days: [date], lane: 0, lanes: 1, before: false, after: false };
      open.set(key, run);
      runs.push(run);
    }
  });

  /* Whether a stretch continues past the edge is the rule's business, not the
     week's: the days outside are not loaded, and the record already says.

     What it says is whether the rule draws the *neighbouring* day, which is not
     the same question as whether the rule goes on. A Monday-only rule runs for
     months and still has nothing on the Sunday before, so asking only where it
     starts and stops drew every Monday as the tail of a bar coming in from the
     previous week. A day deleted from the rule is not drawn either, and the
     rule's own `skipped` says so. A day edited out there would break the run
     anyway (see `sameThing`), so the rule is the whole answer. */
  const draws = (rule: Series, date: string) => expand(rule, date, date).some(banded);
  const next = (date: string, by: number) => iso(addDays(new Date(`${date}T00:00`), by));
  for (const run of runs) {
    const rule = run.appointment.series ? series.get(run.appointment.series) : undefined;
    const first = run.days[0], last = run.days[run.days.length - 1];
    run.before = !!rule && first === dates[0] && draws(rule, next(first, -1));
    run.after = !!rule && last === dates[dates.length - 1] && draws(rule, next(last, 1));
  }
  /* The times are read off the days, not off the rule: an edge day is the one
     record that knows it is an edge, edited or not. */
  for (const run of runs) {
    const on = (date: string) => appointments.find(item => item.date === date && banded(item) && sameThing(item) === sameThing(run.appointment));
    const first = on(run.days[0]!), last = on(run.days[run.days.length - 1]!);
    if (first?.part === "first") run.arrives = first.start;
    if (last?.part === "last") run.leaves = last.end;
  }

  /* Lanes, packed the way parallel appointments are packed inside a day: first row
     with nothing in the way. */
  const ends: number[] = [];
  for (const run of runs) {
    const from = dates.indexOf(run.days[0]), to = dates.indexOf(run.days[run.days.length - 1]);
    let lane = ends.findIndex(end => end < from);
    if (lane === -1) lane = ends.length;
    ends[lane] = to;
    run.lane = lane;
  }
  const lanes = ends.length || 1;
  for (const run of runs) run.lanes = lanes;
  return runs;
}

/** The day a date comes round on in another year. */
/* Only 29 February needs this, and it is the one date a yearly rule cannot keep.
   `new Date(year, 1, 29)` rolls over into 1 March in a year without it, which
   is a different month, and on the board a different strip: what lies on the
   week turns on the first of the month (docs/ux.md). So it is the last day of its own month
   instead — the 28th, still February, the day before the day that is missing
   rather than the day after it. Every other date is itself. */
export function anniversary(date: string, year: number): string {
  const month = Number(date.slice(5, 7)) - 1, day = Number(date.slice(8, 10));
  return iso(new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate())));
}

/** Which dates a pattern covers between its bounds. Monday is 0. */
export function occurrences(pattern: Pattern, from: string, until: string): string[] {
  if (pattern.kind === "holiday") return holidayBetween(pattern.holiday, pattern.land, from, until);
  const start = new Date(`${from}T00:00`), stop = new Date(`${until}T00:00`);
  const dates: string[] = [];
  /* A yearly pattern steps by years. Walking it a day at a time would need thirty
     thousand iterations for a century and hit the guard below long before. */
  if (pattern.kind === "yearly") {
    for (let year = start.getFullYear(); year <= stop.getFullYear(); year++) {
      const at = anniversary(from, year);
      if (at >= from && at <= until) dates.push(at);
    }
    return dates;
  }
  for (let at = start; at <= stop && dates.length < 4000; at = addDays(at, 1)) {
    const weekday = (at.getDay() + 6) % 7;
    if (pattern.kind === "daily" || pattern.weekdays.includes(weekday)) dates.push(iso(at));
  }
  return dates;
}

export const undecided = (appointment: Appointment) => appointment.options.length > 0 && !appointment.chosen;
/** The card an input picked, where one did and it is still on offer. */
export const shownCards = (appointment: Appointment): string[] =>
  appointment.chosen && appointment.options.includes(appointment.chosen) ? [appointment.chosen] : [];

/* What is actually drawn: the picked card's picture once something picked, and
   the appointment's own before that.

   An open choice used to draw all of its options at once, so that the board
   showed the same pictures as the cards lying on the table. It carries one
   symbol of its own instead — *here you choose* is a sign to learn once, where
   two or three pictures on one card are a sign that is different every time. The
   cards on the table say what may be picked; the board says that picking is what
   happens now, and then says what was picked. */
export const drawnSymbols = (appointment: Appointment, byId: Map<string, Card>): SymbolRef[] => {
  const picked = shownCards(appointment).map(id => byId.get(id)?.symbol).filter(Boolean) as SymbolRef[];
  return picked.length ? picked : appointment.symbols;
};
/* What an appointment is called: its own name where it has one, otherwise what
   happens in it. Naming every Kita morning by hand would be work for nothing, and a
   parents' evening is not called after its symbol — so both, in that order. */
/* A birthday is not stored as a name any more than it is stored as a crown: any
   all-day appointment carrying somebody born on its own date is that person's
   birthday, and nothing in the record has to say so. Derived rather than written
   at creation because a person can be renamed, and a century of appointments
   holding the old spelling would be a century of them to fix. */
export const birthdayName = (appointment: Appointment, people: Person[]): string | undefined => {
  if (!allDay(appointment)) return undefined;
  const born = appointment.people
    .map(id => people.find(person => person.id === id))
    .filter((person): person is Person => !!person && bornOn(person, appointment.date));
  return born.length ? `${born.map(person => person.name).join(" und ")} Geburtstag` : undefined;
};
/* The caption is the calendar's, not the board's, so an open choice is called
   after what may be picked even though the board draws one sign instead: whoever
   is planning wants to see the options in the row, and the child is not reading
   this. Once something picked, the name is what it picked. */
export const derivedName = (appointment: Appointment, byId: Map<string, Card>, people: Person[] = []) =>
  birthdayName(appointment, people) ||
  (appointment.options.length
    ? (appointment.chosen ? shownCards(appointment) : appointment.options).map(id => byId.get(id)?.name)
    : appointment.symbols.map(symbol => symbol.label)).filter(Boolean).join(" · ");
export const titleOf = (appointment: Appointment, byId: Map<string, Card>, people: Person[] = []) =>
  appointment.title?.trim() || derivedName(appointment, byId, people);
/* What an appointment is *called out loud*, which is not what it is captioned.
   `derivedName` falls back to symbol labels, and a symbol label is a file name:
   the breakfast picture is `fruehstueck2.png` and the Kita one is
   `kindergaertnerin.png`. Written under a picture that is a serviceable caption;
   said to a two-year-old it is wrong or meaningless, so speech never falls back
   there. What is left is what a person wrote — the appointment's own spoken form,
   its name, or the card a choice resolved to — and where there is none the
   sentence that wanted it is not said at all. */
/* Every record says a **word**, never a sentence. The sentences are frames in
   `announce.ts` with one slot in them, so a card offered and the same card named
   an hour later are the same noun in two different frames — and nobody has ever
   had to type either frame. That is also what keeps a word usable in a sentence
   nobody has written yet: a phrase would be right in the frame it was written
   for and wrong in the next one. */
/* What is said about a day that carries a fact of its own.

   A whole sentence, not a word — and that is not a break with the rule beside it
   but the same rule read properly. A word has to be a word because it stands in
   six frames and must survive all of them; a day fact stands in exactly one, so
   there is nothing for it to survive, and no reason to make a household bend what
   happens into a noun the day can *be*. "Heute ist Besuch im Saarland" is what
   that bending sounds like; "Heute fahren wir ins Saarland" is what a person
   would say, and no frame could have produced it.

   Without one written the title is wrapped, which covers "Ferientag" and every
   other day that genuinely is a thing. */
export const dayFact = (appointment: Appointment): string | undefined => {
  const own = appointment.speech?.trim();
  if (own) return own;
  const title = appointment.title?.trim();
  return title ? `Heute ist ${title}.` : undefined;
};

export const cardSays = (card: Card | undefined): string | undefined =>
  card?.speech?.trim() || card?.name.trim() || undefined;
export const spokenName = (appointment: Appointment, byId: Map<string, Card>): string | undefined =>
  /* A decided choice is what it became, and the card's word comes first for that
     reason: the title on a choice is what the parents filed it under — a
     "Nachmittagszeit" that holds a Laufrad and a Spielplatz — and the child was
     never offered that word. Everywhere else the record's own comes first. */
  cardSays(byId.get(appointment.chosen ?? "")) || appointment.speech?.trim() || appointment.title?.trim();
/** The colour an appointment wears: its card's, or one derived from its symbol. */
/* A colour with no record behind it, for every appointment alike. A card used to
   carry a chosen tone and does not any more: once a choice draws a symbol like
   everything else, there is nothing left for the tone to answer that the picture
   does not. */
export const appointmentTone = (appointment: Appointment, byId: Map<string, Card>) => {
  const first = drawnSymbols(appointment, byId)[0];
  return hashTone(first ? `${first.source}:${first.id}` : appointment.title ?? "");
};

/* When each of the rail's four marks takes over. The board draws them and speech
   names them, so they are here rather than in either — a rail showing the evening
   moon while the button says Nachmittag is the kind of disagreement that only
   shows up in front of the child.
 *
 * **The boundaries sit on transitions rather than on round numbers**, because a
 * two-year-old does not read a clock and does read a day: lunch and the nap, being
 * fetched, supper. They were 12:00, 15:30 and 19:15 — clock times, and every one
 * of them fell inside a block rather than between two. The household that found it
 * was told *Donnerstagnachmittag* at seven in the evening, halfway through supper,
 * with the bedtime routine due in an hour.
 *
 * Fourteen hundred is the one that matters most: it is the end of Kita, the
 * largest change in the day, and *nachmittags* now means the thing the child can
 * check for themselves — you are home. Eighteen hundred is the second: supper
 * opens the evening rather than falling in the afternoon. Half eleven is the
 * smallest, and it is what the rail is for — lunch and sleeping are not on the
 * board, so the mark is the only thing that says where you are inside a long
 * morning at Kita.
 *
 * A household whose day is shaped differently would want different numbers. They
 * are here, in one line, for that reason. */
export const daypartTimes = ["08:00", "11:30", "14:00", "18:00"];

export const minute = (time: string) => { const [hour, rest] = time.split(":").map(Number); return hour * 60 + rest; };
export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const snapped = (time: string) => Math.round(minute(time) / board.snap) * board.snap;
export const reading = (at: Date) => `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

/** Dates are ISO so they sort, and an index over them makes a week a range query. */
export const iso = (at: Date) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
export const mondayOf = (at: Date) => { const start = new Date(at); start.setDate(at.getDate() - ((at.getDay() + 6) % 7)); return start; };
export const addDays = (at: Date, days: number) => { const next = new Date(at); next.setDate(at.getDate() + days); return next; };
export const weekdays = ["MO", "DI", "MI", "DO", "FR", "SA", "SO"];
export const dayLabel = (date: string) => { const [, month, day] = date.split("-"); return `${Number(day)}.${Number(month)}.`; };
/* The same date with its year on it. A day inside the week on screen does not need
   one — the week says which year it is — but where a batch stops can be years away,
   and a bare 25.10. there reads as this year, which is a different date. */
export const dateLabel = (date: string) => `${dayLabel(date)}${date.slice(0, 4)}`;

/* What the household set up once, as opposed to what it planned. One record and
   never localStorage: a preference living in two stores is one that gets restored
   by one of them and overwritten by the other, and localStorage survives the
   database being cleared. conventions.md §1.2 and §1.3.

   The voice is one for the whole calendar, deliberately — not per appointment, per
   card, per series or per person. mitreden keeps a voice per Sammlung because a
   recording is a fact about the file it produced; a household has one board in one
   hallway, and a week that changes voice between Tuesday and Wednesday is a week
   that sounds broken. It is a stimmquelle voice id, which is exactly what speech
   will later be asked for, so nothing has to be translated. */
export type Settings = {
  /** Passed to Azure from the tab and never anywhere else. It is what makes the
      Azure voices appear in a picker at all. */
  azure?: { key: string; region: string };
  voice?: string;
  /** Whether the other Lautstark programmes on this device may be told which
      folder is in use. Off unless somebody switched it on; see `folder.ts`. */
  tellOthers?: boolean;
  /** Which of METACOM's parallel renderings the search should offer first — a
      folder segment, absent for no preference. Ordering only: nothing is filtered
      out, so a symbol that exists in one fassung stays reachable and what is
      already in the calendar keeps the picture it has. */
  metacomRendering?: string;
  /** Which symbols new pictures come from. Absent means METACOM wherever its
      folder can be read, ARASAAC otherwise — what it was before there was a
      choice. See `sourceInUse` in symbols.ts. */
  symbolSource?: "arasaac" | "metacom";
  /** Where the weather is asked for, rounded to a tenth of a degree. Its presence
      is the switch: absent, the board shows no weather and nothing is asked of
      anybody. See `forecast.ts`. */
  weather?: { lat: number; lon: number; name?: string; where?: string };
};

/** The settings as they are stored and filed: one record, under one key, stamped
    like every other record so that two devices' changes can be told apart. */
export type Household = Settings & { id: string; updatedAt: number };
/* Its key, and the name of its file in the folder, which files only UUIDs
   (ADR 008). Fixed, so that every device files the one record. */
export const HOUSEHOLD = "e1257e11-0000-4000-a000-000000000000";
