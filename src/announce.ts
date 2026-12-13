import { holidaySentences } from "./holidays.js";
import { allDay, banded, board, bornOn, cardSays, dayFact, daypartTimes, iso, minute, notAtHome, reading, snapped, spokenName, undecided,
  type Appointment, type Card, type Moment, type Person } from "./model.js";
import { turns, type Feel, type Later, type Sky, type Weather } from "./weather.js";

/* The week, one moment, and what is said out loud about it. See docs/speech.md
   for the catalogue and for why none of it carries a clock time or a date.

   This file derives text and nothing else: no audio, no DOM, no clock of its own.
   The moment is handed in, the way the board hands one to `build`, so the same
   week can be asked what it would say at any minute — which is what makes it
   testable and what lets a day be prepared ahead of time.

   Every sentence comes apart into the clips it is played from: fixed words that
   are recorded once, and the household's own words, recorded with the record
   they belong to. Nothing here knows what a clip sounds like. */

/** One clip. `own` marks a word that came out of a household record. */
export type Part = { say: string; own: boolean };
/** One utterance: the clips it is played from, and how the whole of it reads. */
export type Utterance = { parts: Part[]; text: string; about?: string };
export type Household = { cards: Map<string, Card>; people: Map<string, Person> };

/* The fixed half of the vocabulary, in one object because that is what makes it
   listable: a recorder walks these, and `vocabulary()` is the whole of what has
   to exist before the first appointment is planned. A frame written inline
   somewhere else would be a clip nothing had asked anybody to record. */
const FRAMES = {
  /* *Es ist Dienstagabend*, not *Heute ist Dienstagabend*. The sentence says which
     moment it is, and a moment is not a day: *heute* names the whole of Tuesday
     and then hands back a quarter of it, which is a thing a person says about a
     date and not about where they are standing. The child is standing in front of
     today — it is the one word on this board that never has to be said. */
  day: "Es ist",
  and: ", und",
  birthday: "hat Geburtstag",
  birthdays: "haben Geburtstag",
  birthdayOf: "Heute ist der Geburtstag von",
  turns: "wird",
  turnsPlural: "werden",
  yearsOld: "Jahre alt.",
  visits: "kommt",
  visit: "kommen",
  /* The last morning of a visit that ends at a time (ADR 007). *Heute* is the
     word the day sentence otherwise leaves out, and here it carries the news:
     the guest is still here, and not for the rest of today. */
  leaves: "fährt heute wieder",
  leave: "fahren heute wieder",
  and2: "und",
  comma: ",",
  /* Between two sentences of one utterance. A recorded pause, like the comma. */
  stop: ".",
  now: "Jetzt ist",
  nowFor: ", jetzt ist",
  ending: "ist gleich fertig",
  /* One word for the whole of it: *geplant*. What is empty on this board is
     empty because nobody planned anything there, and saying that plainly beats
     *du hast frei*, which frames a child's afternoon as time off from something.
     It is a word from the planning side of the app, and it is the same word in
     every sentence about nothing happening, so that it is learned once. */
  nothing: "Gerade ist nichts geplant.",
  soon: "Gleich kommt",
  after: "Danach kommt",
  /* The same two, after a name — for two things that start together, one per
     child, the way *nowFor* addresses two that run together. */
  soonFor: ", gleich kommt",
  afterFor: ", danach kommt",
  again: "Danach kommt wieder",
  soonChoose: "Gleich darfst du aussuchen.",
  afterChoose: "Danach darfst du aussuchen.",
  /* The same two, opened so the cards can follow. A choice ahead is worth
     waiting for because of what is in it, and *Danach darfst du aussuchen* on its
     own is an announcement about a slot: the child is told there will be a
     decision and not what it is between. Named here as it is named when the
     choice is open, and asked in the same words. */
  soonChooseFrom: "Gleich darfst du aussuchen:",
  afterChooseFrom: "Danach darfst du aussuchen:",
  /* Said at the slot, the moment a card answers the question — the one thing that
     happens at this board and used to happen silently, while the card that
     answers nothing has been spoken to all along. It names the card back, because
     which one was understood is the one thing the light over the slot cannot say.
     It says nothing about when: most answers are given to a question whose time
     has not come, tomorrow's included, and *Jetzt ist Schwimmbad* would be a
     promise about a moment that is not this one. */
  youChose: "Du hast",
  choseIt: "ausgesucht.",
  /* And the card that answers nothing. A card held at the reader is a question
     asked out loud, so it is answered in kind: what this one is not, and what
     would do instead. It was written out in the board's own file for as long as it
     existed, which put the one spoken sentence nobody could record outside the
     vocabulary a recorder is handed — silence, once clips replace the synthesiser,
     and nothing to notice it by. */
  thisCard: "Diese Karte",
  notOffered: "steht gerade nicht zur Auswahl.",
  youCan: "Du kannst",
  pick: "wählen.",
  done: "Heute ist nichts mehr geplant.",
  /* The one thing said about a day that is not today. Two fixed clips rather
     than a wording per absence: the household would have to record a second
     sentence for every one it ever plans, and "Heute fahren wir ins Saarland"
     cannot be turned into the sentence before it. See docs/speech.md. */
  away: "Bald fahren wir weg.",
  awayTomorrow: "Morgen fahren wir weg.",
  decided: ". Das hast du ausgesucht.",
  choose: "Jetzt darfst du aussuchen:",
  or: "oder",
  /* The question the naming leads to, and the same one whether the choice is open,
     still ahead, or standing open again because the card was taken back out — one
     clip, learned once, and it carries no full stop of its own so that it can also
     be said alone. It used to be *Leg eine Karte in den Schlitz*, which described a
     mechanism the board does not have: there is one place, and a card is stood in
     it. A sentence about the furniture would have to be rewritten with the
     furniture; a question about what the child wants survives it, and it is what
     is actually being asked. */
  asking: "Was möchtest du tun?",
  look: "Jetzt darfst du aussuchen. Schau, welche Karten daliegen. Was möchtest du tun?",
} as const;

/* The weather, as whole clauses: each one a clip, so no seam falls inside one and
   none needs a word of the household's. Two sets, because a clause opens the
   sentence or follows its *und*, and the two are recorded differently — the
   first carries *Draußen* and a capital, the second does not.

   What is never here is a number. The board draws the temperature; out loud it
   is *kalt*, *warm* or *heiß*, and in between it is nothing. See docs/speech.md. */
const OUTSIDE: Record<Sky | Feel, string> = {
  sonne: "Draußen scheint die Sonne",
  wolken: "Draußen ist es grau",
  regen: "Draußen regnet es",
  schnee: "Draußen schneit es",
  gewitter: "Draußen gewittert es",
  nacht: "Draußen ist es dunkel",
  kalt: "Draußen ist es kalt",
  warm: "Draußen ist es warm",
  heiß: "Draußen ist es heiß",
};
const THEN: Record<Later | Feel, string> = {
  sonne: "später scheint die Sonne",
  wolken: "später wird es grau",
  regen: "später regnet es",
  schnee: "später schneit es",
  gewitter: "später gewittert es",
  trocken: "später hört es auf",
  kalt: "es ist kalt",
  warm: "es ist warm",
  heiß: "es ist heiß",
};
/** What the board lights while the weather is said: the mark in today's head. */
export const WEATHER = "wetter";

const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
/* They compound onto the weekday — Dienstagmorgen, Dienstagabend — so the day and
   the daypart cost one clip rather than two, and no seam falls inside a word. */
const DAYPARTS = ["morgen", "mittag", "nachmittag", "abend"];
const DAYS = WEEKDAYS.flatMap(day => DAYPARTS.map(part => `${day}${part}`));
/* The one number a child is told, and the only reason it is allowed: an age is
   what a birthday is *about*, and a three-year-old holds it the way they hold no
   clock time. Spelled rather than written, so the ban on digits stands as it is
   — and so the clip is a word like every other clip. Past this the sentence
   simply leaves the age out; nobody in the house is turning thirteen soon, and a
   wrong word would be worse than a missing one. */
/* What the right-hand column says for each of the four, in the words the rules
   are written in rather than in hours. */
const DAYPART_WHEN = ["morgens", "mittags", "nachmittags", "abends"];
const AGES = ["", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];
/** Every clip that is not a household word: what has to be recorded up front. */
/* The Feiertage say a sentence of their own, like any named day fact — but it is
   one from a fixed table rather than one a household typed, so it can be
   recorded before the first holiday is ever switched on. */
export const vocabulary = (): string[] => [...DAYS, ...AGES.filter(Boolean), ...Object.values(FRAMES),
  ...Object.values(OUTSIDE), ...Object.values(THEN), ...holidaySentences()];

/** Where *gleich* stops and *danach* begins. Minutes, and the child never hears it. */
const SOON = 20;
/* And where naming the next thing stops being worth doing at all. Told that
   dinner comes after Kita at nine in the morning, a two-year-old has been given
   a word and no time to hang it on; what is true and useful at nine is that
   nothing is being waited for. */
const HORIZON = 30;
/* How many days ahead an absence is worth mentioning. Seven, and the number never
   reaches the child: *bald* said a month out is the same word for something else
   entirely, so what carries the distance is that the sentence was not there
   yesterday and is there today. That is as close to a count of sleeps as a board
   gets that may not count. */
export const AHEAD = 7;

const fixed = (say: string): Part => ({ say, own: false });
const own = (say: string): Part => ({ say, own: true });
/* Clips are spoken one after another; the text is how the same thing reads. A
   part opening with punctuation closes up against what came before, and a
   sentence that ends on a household word is given its full stop here, since a
   word is recorded once and cannot carry one. */
const utter = (...parts: Part[]): Utterance => {
  const text = parts.reduce((line, part) => line && !/^[,.:;!?]/.test(part.say) ? `${line} ${part.say}` : line + part.say, "");
  return { parts, text: /[.!?]$/.test(text) ? text : `${text}.` };
};

/* A full stop between two sentences of one utterance, and none where the clip
   before it already carries one — *Jahre alt.* is recorded with its own. */
const stopped = (parts: Part[]): Part[] => /[.!?]$/.test(parts.at(-1)?.say ?? ".") ? [] : [fixed(FRAMES.stop)];

/* Which appointment a sentence is about, where it is about one. The board lifts
   that card while the sentence plays, so the sound and the picture answer the
   same question at the same moment — which is most of what makes an announcement
   legible to somebody who cannot yet follow a sentence on its own. */
const about = (appointment: Appointment, line: Utterance): Utterance => ({ ...line, about: appointment.id });

/* The household's own sentence for this moment, where it wrote one. A whole
   sentence and one clip: it replaces what the frames would have built, address
   and all, and is never spliced into them. Not for a choice that was decided —
   what is said then is the card's word, and the record's own sentence was
   written about something else. */
const ownSentence = (appointment: Appointment, moment: Moment): Utterance | undefined => {
  const said = appointment.chosen ? undefined : appointment.said?.[moment]?.trim();
  return said ? utter(own(said)) : undefined;
};

/* Two which fill the same hour come out in one order on every press and every
   day, rather than in whatever order they were read: by title first, since a
   weekly pair writes a new id each day and the child should hear the same two
   in the same order every morning, and by id where even that is the same. */
const tie = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byStart = (a: Appointment, b: Appointment) =>
  snapped(a.start!) - snapped(b.start!) || snapped(a.end!) - snapped(b.end!)
  || tie(a.title ?? "", b.title ?? "") || tie(a.id, b.id);
/* The first evening and the last morning of a stretch with times carry a time,
   and they are days of the bar, not appointments that start and run out: the
   first one ends at bedtime because the board's day does, not because the guest
   goes. So
   they are never *now* or *next* — *Besuch ist gleich fertig* at a quarter past
   eight would be the board making that mistake out loud. The day sentence says
   them, as the fact about the day they are (ADR 007). */
const timedOn = (week: Appointment[], date: string) => week.filter(item => item.date === date && !banded(item)).sort(byStart);
/* What the day sentence counts as a fact of today at this minute: every all-day
   appointment, and a stretch with times only while it is actually here — on its
   first day from the time it arrives, on its last day until the time it ends.
   It used to count the whole of the first day, and at four in the afternoon the
   board said *Heute ist Malte zu Besuch* about a Malte due at six: the
   household's own words, said as true, about an hour that had not come. Before
   he arrives, and after Oma has gone, the day sentence is about nobody. */
const factsOn = (week: Appointment[], date: string, now: string) =>
  week.filter(item => item.date === date && (allDay(item)
    || (item.part === "first" && now >= item.start!) || (item.part === "last" && now < item.end!)));
/* Before the first mark it is still morning: the rail leaves all four marks small
   until eight, but there is no fifth word for a child to hear at half past six. */
const daypartOf = (now: string) => Math.max(0, daypartTimes.filter(at => snapped(at) <= snapped(now)).length - 1);

/* A list with a clip for each of its joints. The comma is a recorded pause, which
   is what it already is when somebody reads a list out loud. */
const joined = (parts: Part[], last: Part): Part[] =>
  parts.flatMap((part, index) => index === parts.length - 1 ? [part, last] : [part, fixed(FRAMES.comma)]);
const listing = (words: string[], last: Part): Part[] =>
  words.length < 2 ? words.map(own) : joined(words.slice(0, -1).map(own), last).concat(own(words.at(-1)!));
const peopleOn = (appointment: Appointment, household: Household) =>
  appointment.people.map(id => household.people.get(id)).filter((person): person is Person => !!person);

/**
 * Whom a sentence about these people may address by name, if anybody.
 *
 * The address is for whoever stands in front of the board, and a person says so
 * with `boardFor`. Of those on the appointment, exactly one is addressed; two is
 * a list, and a list is not an address. Anybody else on it — a guest, a
 * grandparent — is part of what happens and never the one spoken to, so *Mia
 * und Oma: Schwimmen* is *Mia, jetzt ist Schwimmen*.
 *
 * Until a household has said it of anybody, everybody counts, as before the
 * switch existed: one person on the appointment is addressed and two are not.
 * A household that never opens the switch hears what it always heard.
 */
export function addressee(on: readonly Person[], everybody: Iterable<Person>): Person | undefined {
  const chosen = [...everybody].some(person => person.boardFor);
  const candidates = chosen ? on.filter(person => person.boardFor) : on;
  return candidates.length === 1 ? candidates[0] : undefined;
}

/**
 * The sentence the person editor shows under its switch: how the board begins a
 * sentence about this person, with the switch as it is — *Mia, jetzt ist …* or
 * *Jetzt ist …*. Built from the frames the board speaks from, so it cannot
 * promise something else.
 *
 * It stops where the appointment would stand, on purpose. Taken from one of the
 * person's own appointments it put whatever came first into the settings — a
 * therapy, as it happened — and an invented one is a sentence the board never
 * says about this person. What the switch changes is the name in front, and
 * that is all the sentence shows.
 */
export function addressing(name: string, addressed: boolean): string {
  return utter(...(addressed ? [own(name), fixed(FRAMES.nowFor)] : [fixed(FRAMES.now)]), own("…")).text.replace(/…\.$/, "…");
}

/* The words of the cards on offer, or nothing where they cannot all be named.
   Naming three of four would describe a table wrongly, and beyond three it is a
   list nobody can hold — the same rule whether the choice is open now or ahead. */
function namedOptions(appointment: Appointment, household: Household): string[] | undefined {
  const said = appointment.options.map(id => cardSays(household.cards.get(id))).filter((word): word is string => !!word);
  return said.length && said.length === appointment.options.length && said.length <= 3 ? said : undefined;
}

/* How many things can be happening at once and still each get a sentence. Two,
   and it is a lower number than the three `namedOptions` allows on purpose: there
   the ceiling counts words in one list, and here it counts whole sentences, which
   is the heavier unit by far. Two is also what the case *is* — one child here and
   one child there, which is the shape a household with two children runs into and
   the shape a household with one never does. */
const TOGETHER = 2;

/* One appointment is the bracket around another where it starts no later and ends
   no earlier on the grid the board draws them on, and is genuinely wider at one
   end or the other. Two that fill exactly the same span bracket nothing: that is
   the side-by-side case at its plainest — two children, two places, the same
   hour — and neither of them is the thing the other is inside of.

   And the clock alone cannot make a bracket out of two children's days. Emma's
   Kita from nine to two and Mia's Turnen at quarter past eleven fit inside
   each other on the grid and nowhere else: Mia is not at the Kita, so the
   board said *Mia, jetzt ist Turnen. Danach kommt wieder Kita* — a Kita she
   does not go to, in a sentence that left Emma out entirely. Where both carry
   people and none of them are the same, they are two places, side by side. An
   appointment that names nobody is about the household, and can still be the
   bracket around anybody's hour, or the hour inside anybody's day. */
const shareSomebody = (outer: Appointment, inner: Appointment) =>
  !outer.people.length || !inner.people.length || outer.people.some(id => inner.people.includes(id));
const brackets = (outer: Appointment, inner: Appointment) =>
  shareSomebody(outer, inner)
  && snapped(outer.start!) <= snapped(inner.start!) && snapped(outer.end!) >= snapped(inner.end!)
  && (snapped(outer.start!) < snapped(inner.start!) || snapped(outer.end!) > snapped(inner.end!));

/* What is left once every bracket is taken out: the things that have nothing
   running inside them. One pass is enough for a nest of any depth, because a
   middle layer is a bracket around the layer below it and drops on its own. */
const innermost = (here: Appointment[]) => here.filter(item => !here.some(other => brackets(item, other)));

/* The one that began last, and of two that began together the one that ends
   first. It is the rule that used to decide every parallel moment, kept for the
   one it is still asked about — see the ceiling in `announce`. */
const deepest = (of: Appointment[]) =>
  [...of].sort((a, b) => snapped(b.start!) - snapped(a.start!) || snapped(a.end!) - snapped(b.end!))[0]!;

/**
 * What reaches past the week and the household, each found elsewhere and handed
 * in: the next day the household is away (from the calendar, beyond this week),
 * and today's weather (from what forecast.ts holds). Either may be missing.
 */
export type Beyond = { awayFrom?: string; weather?: Weather };

/**
 * What the board says when the button is pressed: two or three short sentences,
 * always in the same order, chosen without any state of their own — and four
 * where two things genuinely run beside each other, which is the one place the
 * shape widens and the order still holds.
 */
export function announce(week: Appointment[], at: Date, household: Household, { awayFrom, weather }: Beyond = {}): Utterance[] {
  const now = reading(at), today = iso(at);
  /* Parallel appointments share the width of the day, and there are two ways for
     them to be parallel.

     **Nested.** A therapy hour inside a Kita day: the innermost wins, and the
     bracket waits. The earlier start used to win, which is nearly always the
     bracket rather than what is happening inside it — an hour that always fell
     inside another was never announced at all, on any press, all year. The
     specific thing is the one the child is in, and this has not changed.

     **Side by side.** Two children, two places, the same hour — and here the rule
     written for nesting was quietly wrong. Where neither appointment contains the
     other, *the innermost* means nothing: the sort picked one of them, and the
     other was never spoken. That is worse on this board than anywhere else,
     because `nowLine` addresses a child by name where an appointment concerns
     exactly one — so the board named one child and left the other out of a
     sentence that was about her. Both are said now, one sentence each, in the
     order the day has them in. */
  const here = timedOn(week, today).filter(item => item.start! <= now && now < item.end!);
  const inner = innermost(here);
  /* And a ceiling, because a sentence apiece does not scale. Past two the
     announcement is a schedule being read out, and the same judgement that stops
     `namedOptions` at three stops this at two.

     What happens past it is the old single innermost — but said *without the
     name*. An address is a promise that the sentence is for you, and it is a
     false one the moment two other things are being left out; a board that names
     one child and silently drops two is worse than one that names nobody. So the
     ceiling takes the sentences and the address together, and what is left is a
     plain *Jetzt ist Turnen* — no worse than what this board said all along, and
     honest about being less than the whole. */
  const together = inner.length <= TOGETHER;
  const running = together ? inner : [deepest(inner)];

  /* The one thing that outranks the shape: while a choice is open there is
     something for the child to do, and a sentence about Tuesday in front of it is
     a sentence in the way. A second sentence about what the other child is doing
     is in the way for the same reason — the child is standing at the slot. */
  const open = running.find(undecided);
  if (open) return [choosing(open, household)];

  /* What comes next is worked out before the empty minute is reported, because it
     is what decides whether that minute is worth a sentence at all.

     *Gerade ist nichts geplant. Gleich kommt Waffeln backen.* is the board talking
     past itself: the second sentence says everything the first one does and names
     the thing as well, and what the child is standing in is the wait for waffles,
     not an empty minute. The same held at the end of the day, where *Heute ist
     nichts mehr geplant* has always taken the empty minute's place — that was one
     case of this rule written on its own, and it is this rule now.

     So where nothing is running, the *now* slot yields to whatever the *next* slot
     found. What is left for it is the stretch nothing was found for: an hour with
     the next thing still beyond the horizon, where *Gerade ist nichts geplant* is
     the whole of what there is to say. A running appointment is never dropped —
     that sentence is about something. */
  const coming = nextLine(week, at, now, running, household);
  /* A stretch with times ends the way an appointment ends: in its last grid step
     it is *gleich fertig*. Its own sentence, after whatever is running, and the
     empty minute yields to it as it yields to what is coming. */
  const leaving = leavingLine(week, today, now);
  const yields = !running.length && (coming.length > 0 || leaving.length > 0);
  /* Nothing is announced while we are already somewhere else. The day sentence is
     what says where we are, and *morgen fahren wir weg* on the first day of four
     at a grandmother's is about the second day of the stretch we are standing
     in — a sentence about nothing, and hardest to notice on that day of all days,
     because everything else in the announcement is right. */
  const elsewhere = factsOn(week, today, now).some(notAtHome);
  return [dayLine(week, at, now, household),
    ...weatherLine(weather),
    ...(yields ? [] : nowLine(running, now, household, together)),
    ...leaving,
    /* And a day with a guest still in it is not over: *gleich fertig* and then
       *Heute ist nichts mehr geplant* is the contradiction the running case
       already refuses. */
    ...(leaving.length ? coming.filter(line => line.text !== FRAMES.done) : coming),
    ...awayLine(week, elsewhere ? undefined : awayFrom, today)];
}

/* The one sentence that reaches past today, and it is last on purpose.
 *
 * *Einmal schlafen, dann ist Kita* reached past it once and was taken out, for a
 * reason that does not hold here: it appeared only when the day had emptied out,
 * which is bedtime, when a board on a wall is behind somebody's back. This one
 * stands on every press of the whole day, and it is about the one thing a week
 * cannot show — that we will not be here.
 *
 * Derived from two dates and nothing else, so two presses a minute apart say the
 * same thing. On the day itself there is no sentence: the day is then the
 * subject, and `dayFact` has said it in the household's own words. */
function awayLine(week: Appointment[], awayFrom: string | undefined, today: string): Utterance[] {
  if (!awayFrom || awayFrom <= today) return [];
  const days = Math.round((Date.parse(`${awayFrom}T00:00`) - Date.parse(`${today}T00:00`)) / 86400000);
  if (days > AHEAD) return [];
  const line = utter(fixed(days === 1 ? FRAMES.awayTomorrow : FRAMES.away));
  /* The stretch it is about, where it is in this week: the board lifts it while
     the sentence lasts. Past Sunday there is nothing on the wall to point at. */
  const stretch = week.find(item => item.date === awayFrom && notAtHome(item));
  return [stretch ? about(stretch, line) : line];
}

/* The weather, in one sentence of at most two clauses, straight after the day:
 * the day says when we are, this says what it is like outside, and then the
 * board goes on to what is happening. It is about the day rather than about any
 * appointment, so it sits with the day sentence and not in the *now* slot.
 *
 * What opens it is ranked. Something falling from the sky, or the sun, is what a
 * child sees from the window and is said first. Where the sky is only grey or
 * dark, the cold or the heat is the more useful thing — it decides the coat — and
 * the grey is said only where there is nothing else. The second clause is what
 * the rest of the day does, where it changes; failing that, the cold behind a
 * sky that was said first.
 *
 * *Draußen ist es dunkel* alone is not said: the dark is not weather, and a
 * winter evening would hear it on every press. It opens the sentence only where
 * something follows it — *Draußen ist es dunkel, und später scheint die Sonne* is
 * a winter morning, and worth hearing.
 */
export function weatherLine(weather: Weather | undefined): Utterance[] {
  if (!weather) return [];
  const parts = weatherParts(weather);
  return parts.length ? [{ ...utter(...parts), about: WEATHER }] : [];
}

function weatherParts({ sky, feel, later }: Weather): Part[] {
  const strong = sky !== "wolken" && sky !== "nacht";
  const first: Sky | Feel = strong ? sky : feel ?? sky;
  const second: Later | Feel | undefined = later ?? (strong ? feel : undefined);
  if (!second && first === "nacht") return [];
  return [fixed(OUTSIDE[first]), ...(second ? [fixed(FRAMES.and), fixed(THEN[second])] : [])];
}

/** Every weather sentence there is, for preparing them ahead of the press. */
export function weatherSentences(): string[] {
  const feels: (Feel | undefined)[] = [undefined, "kalt", "warm", "heiß"];
  const said = new Set<string>();
  for (const { sky, later } of turns()) for (const feel of feels) {
    /* Snow on a warm day is the forecast's to explain, and not worth preparing a
       clip for. Should it come, the sentence is played from its clauses. */
    if (sky === "schnee" && (feel === "warm" || feel === "heiß")) continue;
    for (const line of weatherLine({ sky, temperature: 0, ...(feel ? { feel } : {}), ...(later ? { later } : {}) })) said.add(line.text);
  }
  return [...said];
}

/* Es ist Dienstagmorgen — plus at most one clause, because an all-day
   appointment is the one thing the day carries that the other two sentences will
   never reach. A birthday and a visit are the shapes product.md names; anything
   else all-day is said by its own spoken word or not at all. */
function dayLine(week: Appointment[], at: Date, now: string, household: Household): Utterance {
  const facts = factsOn(week, iso(at), now);
  const dayWord = `${WEEKDAYS[(at.getDay() + 6) % 7]}${DAYPARTS[daypartOf(now)]}`;
  /* A birthday follows the day rather than replacing it. It used to take the
     whole sentence, and then the one press that always begins *Es ist …* began
     somewhere else instead — on the day of the year a child presses the button
     most. The shape is what is learned here, so the day and the daypart come
     first on every press, and the birthday is the sentence after them. */
  const born = birthdayClause(facts, household);
  const guests = visitClause(facts, household);
  const named = namedFacts(facts, household);
  /* A guest rides along on the day sentence — *und Oma kommt* adds a person to
     it, and the sentence still has the one subject it started with. A named fact
     does not: it arrives as a whole sentence of the household's own, with a
     subject of its own — see `dayFact` — so "Es ist Donnerstagmorgen, und heute
     ist Ferientag" hangs two sentences off one *und*. It becomes its own short
     sentence instead. The two then stand in the same shape, *Es ist …* and *Heute
     ist …*, and a parallel is easier for a two-year-old than an ellipsis. */
  const parts = [fixed(FRAMES.day), fixed(dayWord), ...(guests.length ? [fixed(FRAMES.and), ...guests] : [])];
  if (born.length) parts.push(...stopped(parts), ...born);
  for (const fact of named) parts.push(...stopped(parts), own(fact));
  /* What the sentence is about, so the board can lift it while it is said: the
     birthday first, since it is what the day is about, then a named fact, then
     a guest. A plain *Es ist Dienstagmorgen* is about nothing on the board. */
  const subject = (born.length && facts.find(fact => peopleOn(fact, household).some(person => bornOn(person, fact.date))))
    || (named.length && facts.find(fact => dayFact(fact) === named[0]))
    || (guests.length && facts.find(fact => guestsOn(fact, household).length))
    || undefined;
  return subject ? about(subject, utter(...parts)) : utter(...parts);
}

/* Whose birthday it is, and how old they are turning — the age from the person's
   own date rather than from anything stored on the appointment, so it is right
   for a hundred years of them and cannot drift. */
function birthdayClause(facts: Appointment[], household: Household): Part[] {
  for (const fact of facts) {
    const born = peopleOn(fact, household).filter(person => bornOn(person, fact.date));
    if (!born.length) continue;
    const names = listing(born.map(person => person.name), fixed(FRAMES.and2));
    const years = new Set(born.map(person => Number(fact.date.slice(0, 4)) - Number(person.birthday!.slice(0, 4))));
    const age = years.size === 1 ? AGES[[...years][0]!] : undefined;
    return [fixed(FRAMES.birthdayOf), ...names,
      ...(age ? [fixed(FRAMES.stop), ...names, fixed(born.length > 1 ? FRAMES.turnsPlural : FRAMES.turns), fixed(age), fixed(FRAMES.yearsOld)] : [])];
  }
  return [];
}

/* A guest is a person with no symbol on them — the same record, which is why this
   asks what the appointment carries rather than what kind it is. Not a child the
   board is for: Emma on her own Ferienlager is not coming to visit, and *und
   Emma kommt* said every morning of it was the board inventing a guest. */
const guestsOn = (fact: Appointment, household: Household) => {
  if (fact.symbols.length) return [];
  const on = peopleOn(fact, household);
  return on.some(person => bornOn(person, fact.date)) ? [] : on.filter(person => !person.boardFor);
};
/* A visit says its guests unless the household wrote the day's sentence for it
   themselves: then that sentence is what is said, and only that. */
const visitSaid = (fact: Appointment, household: Household) => !fact.speech?.trim() && guestsOn(fact, household).length > 0;

/* Every visit of the day, in one clause: two guests on two records are still two
   people coming, and the second used to be dropped without a word. Those leaving
   today after those coming, each with their own verb. */
function visitClause(facts: Appointment[], household: Household): Part[] {
  const coming: Person[] = [], leaving: Person[] = [];
  for (const fact of facts) if (visitSaid(fact, household)) (fact.part === "last" ? leaving : coming).push(...guestsOn(fact, household));
  const clause = (who: Person[], one: string, many: string) => who.length
    ? listing([...new Set(who.map(person => person.name))], fixed(FRAMES.and2)).concat(fixed(who.length > 1 ? many : one)) : [];
  const come = clause(coming, FRAMES.visits, FRAMES.visit), go = clause(leaving, FRAMES.leaves, FRAMES.leave);
  return come.length && go.length ? [...come, fixed(FRAMES.and), ...go] : [...come, ...go];
}
/** Every day fact with something of its own to say — a holiday, a trip, a closed
    Kita — each its own sentence. A visit is said by its guests instead, unless
    its sentence was written: its title wrapped as well said Oma twice. */
function namedFacts(facts: Appointment[], household: Household): string[] {
  const said = facts.filter(fact => !visitSaid(fact, household)).map(dayFact).filter((fact): fact is string => !!fact);
  return [...new Set(said)];
}

/* What the board draws as the lifted card. A nameless appointment says nothing
   rather than something empty: there is no honest sentence about an appointment
   whose word nobody has written, and inventing one from its file name is the
   thing docs/speech.md exists to forbid. */
function nowLine(running: Appointment[], now: string, household: Household, address: boolean): Utterance[] {
  /* One sentence for an empty moment, whatever comes after it. There used to be
     two — the gap before something added *Du kannst spielen* — and the addition
     was the board telling a child what to do with their own time, which is not
     what it is for. It says what is true and stops; the next sentence says
     whether anything is coming. */
  if (!running.length) return [utter(fixed(FRAMES.nothing))];
  /* One sentence each, in the order the day has them in. Two of these is the
     side-by-side case and each carries its own `about`, so the ring moves from
     one card to the other as the sentences go by and never lights both at once —
     the board is saying one thing at a time, and the card has to agree. */
  return running.flatMap(item => nowFor(item, now, household, address));
}

/* The last day of a stretch with times, in its last grid step: *Malte zu Besuch
   ist gleich fertig* — the same sentence, the same step, as any appointment
   ending. Not addressed: the people on a visit are the guests, not who the
   board speaks to. Nameless, it says nothing, like every nameless appointment;
   the day sentence has said who is leaving. */
/* The word a stretch with times is said by when it comes and when it goes, where
   the household has not rewritten those sentences: its title. Not its `speech`,
   which on a day-long record is a whole sentence of the household's own — *Heute
   ist Malte da.* — and would come out as *Gleich kommt Heute ist Malte da* (see
   `dayFact`). The calendar lists these sentences under Ansage (`couldSay`). */
const stretchWord = (item: Appointment) => item.title?.trim() || undefined;

function leavingLine(week: Appointment[], today: string, now: string): Utterance[] {
  return week.filter(item => item.date === today && item.part === "last" && now < item.end! && minute(item.end!) - minute(now) <= board.snap)
    .flatMap(item => {
      const written = ownSentence(item, "ending");
      if (written) return [about(item, written)];
      const said = stretchWord(item);
      return said ? [about(item, utter(own(said), fixed(FRAMES.ending)))] : [];
    });
}

function nowFor(running: Appointment, now: string, household: Household, address: boolean): Utterance[] {
  const ending = minute(running.end!) - minute(now) <= board.snap;
  const written = ownSentence(running, ending ? "ending" : "now");
  if (written) return [about(running, written)];
  const said = spokenName(running, household.cards);
  if (!said) return [];
  /* Addressed by name where the appointment concerns exactly one of the people
     the board speaks to: that is the difference between an announcement and
     being meant. Two is a list, and a list is not an address; a guest beside the
     child is not a second listener — see `addressee`. Withheld past the ceiling,
     where naming one of three would be the board meaning one child at the other
     two. */
  const one = address ? addressee(peopleOn(running, household), household.people.values()) : undefined;
  const who = one ? own(one.name) : undefined;
  if (ending)
    return [about(running, utter(...(who ? [who, fixed(FRAMES.comma)] : []), own(said), fixed(FRAMES.ending)))];
  const decided = running.chosen ? [fixed(FRAMES.decided)] : [];
  return [about(running, utter(...(who ? [who, fixed(FRAMES.nowFor)] : [fixed(FRAMES.now)]), own(said), ...decided))];
}

function nextLine(week: Appointment[], at: Date, now: string, running: Appointment[], household: Household): Utterance[] {
  /* What is still running around the ones being announced resumes the moment they
     end, and that is what comes next — before anything that has not started.
     Without this the board said "Heute ist nichts mehr geplant" during a therapy
     hour with three more hours of Kita around it.

     *Around* is now measured against the whole of what is being said rather than
     against one appointment: the bracket has to outlast every sentence in the
     *now* slot, or *danach* would be promising something that is already being
     spoken as happening. And what is being announced is never a candidate — a
     board that says "jetzt ist Turnen" and then offers Turnen as what comes next
     is talking about the same hour twice. */
  const until = running.reduce((latest, item) => item.end! > latest ? item.end! : latest, running[0]?.end ?? now);
  const around = running.length
    ? timedOn(week, iso(at)).filter(item => !running.includes(item) && item.start! <= now && item.end! > until)
        .sort((a, b) => snapped(a.end!) - snapped(b.end!))[0]
    : undefined;
  if (around) {
    /* A bracket can be a choice nobody has answered: a *Nachmittagszeit* holding
       a Laufrad and a Spielplatz, with a snack inside it. Its title is what the
       parents filed the slot under, and *Danach kommt wieder Nachmittagszeit* is
       that word said to the child. What resumes is the choosing, so it is said
       the way a choice ahead is — no *wieder*, because it was never announced as
       running. */
    if (undecided(around)) return [ahead(around, false, household)];
    const said = spokenName(around, household.cards);
    return said ? [about(around, utter(fixed(FRAMES.again), own(said)))] : [];
  }
  /* A stretch with times arriving today is coming like anything else that
     starts: *gleich kommt Malte zu Besuch* a quarter of an hour before, *danach*
     behind what is running. Only as something next — once he is here, the day
     sentence says so, and he never runs out (ADR 007). */
  const arriving = week.filter(item => item.date === iso(at) && item.part === "first" && item.start! > now);
  const next = [...timedOn(week, iso(at)), ...arriving].sort(byStart).find(item => item.start! > now);
  /* And the day's own sentence only into an empty evening. *Heute ist nichts mehr
     geplant* is the sentence for a day that is over, and a day with something
     still running is not over — it is being lived in. "Jetzt ist Fahrt zum
     anderen Haus. Heute ist nichts mehr geplant." was the board contradicting
     itself inside one breath, about an evening that simply went on at the other
     house: nothing more *starts* on this board, but what a child hears claimed is
     the day, and the day is mid-sentence. Behind a running appointment the slot
     goes quiet instead — the same silence the horizon keeps below, and for the
     same reason: the *now* sentence has already said everything that is true. */
  if (!next) return running.length ? [] : [restOfIt()];
  const soon = minute(next.start!) - minute(now) <= SOON;
  /* *Gleich* is wall time and the wait is not. What a child is waiting through is
     the gap after whatever is happening now, so it is measured from the end of a
     running appointment and from this minute when nothing is running — which is
     what makes "Danach kommt Turnen" right at nine for a Turnen that follows Kita
     at two, and wrong for a supper five hours behind it.

     Where two things run beside each other it is the later of the two ends: what
     the child is waiting through is the whole busy stretch, and a meal a quarter
     of an hour after the second of them ends is *danach* for both children. */
  const wait = minute(next.start!) - minute(until);

  /* Nothing near, and the horizon says so by going quiet.

     It used to say *Danach ist nichts geplant* instead, whenever something was
     running — a sentence about the whole rest of the day made from a rule about
     the next half hour. Waffles at quarter to three, three quarters of an hour
     behind a Kita that ends at two, had the board announce an afternoon with
     nothing in it. Not naming what is hours off is the judgement this horizon
     carries; claiming there is nothing there is a different claim, and it was the
     false one. *Heute ist nichts mehr geplant* is the sentence for a day that is
     genuinely over, and it is reached above, where there is no `next` and nothing
     running either.

     And in a gap there is no *after* for the horizon to measure from: `until` is
     this minute, so `wait` is the very number `soon` is asking about. Two
     thresholds over one number left a ten-minute band where the thing was named
     but was not yet *gleich* — which is the whole of what *Dann kommt* ever was,
     and it leaned on a *Gerade ist nichts geplant* in front of it that now yields
     to it, leaving it referring to nothing. One threshold there: either the wait
     is short enough to promise, or there is nothing to say yet.

     The same holds for what starts before the running thing ends. It is not
     *after* anything — Mia's Turnen at quarter past eleven begins in the
     middle of Emma's Kita — and measured from the end the wait came out negative,
     which no horizon can refuse: at nine the board said *Danach kommt Turnen*,
     two hours and a whole Kita morning early. Inside the running stretch there is
     no *danach* to say, so it is the gap's one question again: *gleich*, or
     nothing yet. */
  const inside = minute(next.start!) < minute(until);
  if (!soon && (!running.length || inside || wait > HORIZON)) return [];

  /* *Kita ist gleich fertig. Gleich kommt Pizza* said one word twice in a breath,
     and the second one is the less exact of the two: what is coming starts when
     what is ending stops, which is what *danach* says. So where every sentence in
     the *now* slot is the ending one and this starts after them, it is *danach*,
     however close it is on the clock. */
  const ending = running.length > 0 && !inside && running.every(item => minute(item.end!) - minute(now) <= board.snap);
  const close = soon && !ending;

  /* Two things can start together as well as run together — one child to the
     Kita and the other at home, both at nine — and the same rule holds for them:
     both are said, one sentence each, addressed, in the order of the day. Before,
     whichever the sort put first was announced, and which one that was came down
     to the order the records were read in: the same two mornings said *Gleich
     kommt Kita* on one day and *Gleich kommt Zu Hause* on another. What starts
     together and nests — a Turnen half hour at the start of a Kita day — is still
     the innermost alone, and past the ceiling it is one, without a name. */
  /* An arrival is never the bracket around what starts with it: its evening ends
     at bedtime only because the board's day does. So it is said beside them. */
  const together = (item: Appointment) => snapped(item.start!) === snapped(next.start!);
  const starting = [...innermost(timedOn(week, iso(at)).filter(item => item.start! > now && together(item))),
    ...arriving.filter(together)];
  const coming = starting.length > TOGETHER ? [starting[0]!] : starting;
  const address = coming.length > 1;
  /* An arrival is not addressed: the people on a visit are the guests, and the
     board does not speak to them. */
  return coming.flatMap(item => comingFor(item, close, household, address && !item.part));
}

/* One sentence about one thing that is coming. Not *close* means something is
   running and this starts after it — `nextLine` has sent every gap and everything
   inside home — so *danach* always has the thing it follows. */
function comingFor(next: Appointment, close: boolean, household: Household, address: boolean): Utterance[] {
  if (undecided(next)) return [ahead(next, close, household)];
  const written = ownSentence(next, close ? "soon" : "after");
  if (written) return [about(next, written)];
  const said = next.part ? stretchWord(next) : spokenName(next, household.cards);
  if (!said) return [];
  const one = address ? addressee(peopleOn(next, household), household.people.values()) : undefined;
  const who = one ? own(one.name) : undefined;
  const when = who ? [who, fixed(close ? FRAMES.soonFor : FRAMES.afterFor)] : [fixed(close ? FRAMES.soon : FRAMES.after)];
  return [about(next, utter(...when, own(said), ...(next.chosen ? [fixed(FRAMES.decided)] : [])))];
}

/* A choice nobody has answered yet, still to come. Named, so there is something
   to be asked about: the question follows the cards here as it does when the
   choice is open. Where they cannot all be named the sentence stops after saying
   a choice is coming — asking what the child wants, between nothing said, is a
   question with no answer in it. */
function ahead(choice: Appointment, soon: boolean, household: Household): Utterance {
  const offered = namedOptions(choice, household);
  return about(choice, offered
    ? utter(fixed(soon ? FRAMES.soonChooseFrom : FRAMES.afterChooseFrom),
        ...listing(offered, fixed(FRAMES.or)), fixed(FRAMES.stop), fixed(FRAMES.asking))
    : utter(fixed(soon ? FRAMES.soonChoose : FRAMES.afterChoose)));
}

/* What comes next stops at the day. *Einmal schlafen, dann ist Kita* reached past
   it once, and it reached for a moment nobody presses in: it needed the day
   emptied out and something on the next one, which is bedtime, when a board on a
   wall is behind somebody's back. What the board is for is the day in front of
   the child, and this sentence says so and stops.

   `awayLine` is the one thing said about a day that is not today, and it is a
   sentence of its own rather than a longer *next*: it is about where we will be
   and not about what happens after Kita. See docs/speech.md. */
function restOfIt(): Utterance {
  return utter(fixed(FRAMES.done));
}

/* An open choice, and it is the whole announcement. Where the cards cannot all be
   named the sentence points at the table the child is standing in front of. */
function choosing(running: Appointment, household: Household): Utterance {
  const said = namedOptions(running, household);
  return about(running, said
    ? utter(fixed(FRAMES.choose), ...listing(said, fixed(FRAMES.or)), fixed(FRAMES.stop), fixed(FRAMES.asking))
    : utter(fixed(FRAMES.look)));
}

/** What is said at the slot when a card answers the question it was asked. */
export const answered = (word: string): Utterance => utter(fixed(FRAMES.youChose), own(word), fixed(FRAMES.choseIt));

/** And when the card is taken back out: the question is standing there again. */
export const asking = (): Utterance => utter(fixed(FRAMES.asking));

/* What is said to a card that answers nothing: what it is not, and what would do
   instead. The word is the card's where the tag belongs to one, and *Diese Karte*
   where the board has never seen the tag before — which is a card all the same, to
   the child holding it. */
export const refused = (word: string | undefined, offered: string[]): Utterance =>
  utter(word ? own(word) : fixed(FRAMES.thisCard), fixed(FRAMES.notOffered),
    fixed(FRAMES.youCan), ...listing(offered, fixed(FRAMES.or)), fixed(FRAMES.pick));

/* Every sentence a record can turn up in, for whoever is writing its word.

   Derived from the same frames the board speaks from rather than listed by hand,
   so a rule that changes here changes what the calendar promises in the same
   commit. It is also an honest preview of what a household would have to record:
   the fixed half of each line is a clip that exists once for everything, and only
   the word in it is theirs. See docs/speech.md. */
/* `moment` marks the sentences a household may rewrite as its own: the four a
   timed appointment is spoken in. */
export type Possible = { text: string; when: string; moment?: Moment };
export type Shape = {
  /** The one person it concerns, where it concerns exactly one. */
  who?: string;
/* The words of the cards on offer, while nothing has picked one of them. Its
     *presence* is what says this is a choice — an empty list is a choice whose
     cards have not been added yet, which still says nothing of its own. */
  offering?: string[];
  /** Whether it can also turn up as an appointment that something picked. */
  picked?: boolean;
  /** All day rather than at a time: a different set of sentences entirely. */
  allDay?: boolean;
  /** And a day the household is not at home: two more, said on the days before. */
  away?: boolean;
  /** A card rather than an appointment: it can be the answer laid at the slot. */
  card?: boolean;
  /** Whose birthday it is, and how old they turn. Said from the person, after
      the day sentence — so it wants `date` like every other day sentence. */
  birthday?: { names: string[]; age?: number };
  /** All-day, carrying people and no symbol: a guest. Also said from the person. */
  visiting?: string[];
  /** The last day, where a stretch ends at a time on it: a guest is said to
      leave that day, under that day's own name. */
  leaves?: string;
  /** The day it falls on. A day sentence names its weekday, and there are seven. */
  date?: string;
  /** Across days with a time at an end: the word its coming and going are said
      by — the title, since an all-day record's `speech` is a whole sentence —
      and which of the two ends has a time (ADR 007). */
  stretch?: { word: string; arrives: boolean; leaves: boolean };
};

/* Whether the sentences come from somewhere other than this record's own word,
   so that the Ansage field can say so rather than take one it will not use. A
   birthday and a visit are said from the person — the day sentence asks about
   people before it asks about a name — and an open choice is said from the cards
   it offers, which is the whole of what it has to say until one is picked. */
export const fromPeople = (shape: Shape) => !!(shape.birthday?.names.length || shape.visiting?.length) || shape.offering !== undefined;

export function couldSay(word: string, shape: Shape = {}): Possible[] {
  return [...daySay(word, shape), ...stretchSay(shape)];
}

/* A stretch with times comes and goes the way any appointment does, in the same
   frames and moments, so each of these is the household's to rewrite like the
   timed ones. Its own sentences, listed beside the day's: an editor that said
   *Gleich kommt …* to the room and showed nothing of it would be the board
   talking behind the household's back. */
function stretchSay(shape: Shape): Possible[] {
  const s = shape.stretch, word = s?.word.trim();
  if (!s || !word) return [];
  const line = (...parts: Part[]) => utter(...parts).text;
  return [
    ...(s.arrives ? [
      { text: line(fixed(FRAMES.soon), own(word)), when: "bis 20 Minuten vor dem Kommen", moment: "soon" as const },
      { text: line(fixed(FRAMES.after), own(word)), when: "vor dem Kommen, wenn etwas anderes läuft", moment: "after" as const },
    ] : []),
    ...(s.leaves ? [{ text: line(own(word), fixed(FRAMES.ending)), when: "in der Viertelstunde vor dem Gehen", moment: "ending" as const }] : []),
  ];
}

function daySay(word: string, shape: Shape): Possible[] {
  const said = word.trim();
  const line = (...parts: Part[]) => utter(...parts).text;
  const names = (who: string[]) => listing(who, fixed(FRAMES.and2));
  /* A day sentence names the day it is said on, and it compounds the daypart onto
     it — so an all-day fact has four of them and not one. Listing a single
     specimen meant printing a Tuesday under a Thursday appointment, which is two
     wrong words in the one sentence a person was reading to check the words. */
  const dayWords = (date: string | undefined) => date
    ? DAYPARTS.map((part, index) => ({ word: `${WEEKDAYS[(new Date(`${date}T00:00`).getDay() + 6) % 7]}${part}`, when: DAYPART_WHEN[index]! }))
    : [];
  const days = dayWords(shape.date);

  /* Said from the people, whatever the word is — so these come first and the
     word never reaches them. */
  if (shape.birthday?.names.length) {
    const age = shape.birthday.age === undefined ? undefined : AGES[shape.birthday.age];
    const who = names(shape.birthday.names);
    const clause = [fixed(FRAMES.birthdayOf), ...who,
      ...(age ? [fixed(FRAMES.stop), ...who, fixed(shape.birthday.names.length > 1 ? FRAMES.turnsPlural : FRAMES.turns), fixed(age), fixed(FRAMES.yearsOld)] : [])];
    return days.map(day => ({
      text: line(fixed(FRAMES.day), fixed(day.word), fixed(FRAMES.stop), ...clause),
      when: day.when,
    }));
  }
  if (shape.visiting?.length) {
    const many = shape.visiting.length > 1;
    const visit = (word: string, frame: string, when: string) => ({
      text: line(fixed(FRAMES.day), fixed(word), fixed(FRAMES.and), ...names(shape.visiting!), fixed(frame)), when });
    return [...days.map(day => visit(day.word, many ? FRAMES.visit : FRAMES.visits, day.when)),
      /* The last morning of a stretch that ends at a time, until it ends. */
      ...dayWords(shape.leaves).map(day => visit(day.word, many ? FRAMES.leave : FRAMES.leaves, `am letzten Tag ${day.when}`))];
  }

  /* A choice that nothing has picked says only that there is something to pick,
     and names the cards rather than itself. Until then it is not an appointment
     the child has: nobody can be told that Nachmittagszeit is now, because
     Nachmittagszeit is the word the parents filed it under and not a thing that
     happens. Once something picked, the sentences below are about what was
     picked, in its word. */
  if (shape.offering) {
    const offered = shape.offering.filter(word => word.trim());
    /* Named only where there is something to name and every one of them has a
       word: none yet, or one missing, and the sentence points at the table
       instead of reading out a list with a hole in it. */
    const named = offered.length > 0 && offered.length === shape.offering.length && offered.length <= 3;
    /* Ahead of it the cards are named too, in the same two frames. */
    const ahead = (opening: string, bare: string) =>
      named ? line(fixed(opening), ...listing(offered, fixed(FRAMES.or)), fixed(FRAMES.stop), fixed(FRAMES.asking)) : bare;
    return [
      { text: named ? line(fixed(FRAMES.choose), ...listing(offered, fixed(FRAMES.or)), fixed(FRAMES.stop), fixed(FRAMES.asking)) : FRAMES.look,
        when: "wenn die Wahl offen ist" },
      { text: ahead(FRAMES.afterChooseFrom, FRAMES.afterChoose), when: "davor, wenn etwas läuft" },
      { text: ahead(FRAMES.soonChooseFrom, FRAMES.soonChoose), when: "bis 20 Minuten davor" },
    ];
  }

  /* Said on the days before rather than on the day, so they belong to no daypart
     and are not built from the word — which is also why an absence with nothing
     written in its Ansage still lists them: the board will say them either way. */
  const ahead: Possible[] = shape.allDay && shape.away
    ? [{ text: FRAMES.away, when: `bis ${AHEAD} Tage vorher` }, { text: FRAMES.awayTomorrow, when: "am Tag davor" }]
    : [];

  if (!said) return ahead;
  const w = own(said), who = shape.who ? own(shape.who) : undefined;
  const tail = shape.picked ? [fixed(FRAMES.decided)] : [];

  /* An all-day appointment is never running and never next: it is a fact about
     the day, and the day sentence is the only one that carries it. */
  /* An all-day fact says a sentence rather than a word — see `dayFact`. It is
     handed one, so nothing here wraps it. */
  if (shape.allDay) return [...days.map(day => ({
    text: line(fixed(FRAMES.day), fixed(day.word), fixed(FRAMES.stop), w),
    when: day.when,
  })), ...ahead];

  const possible: Possible[] = [];
  possible.push(
    { text: who ? line(who, fixed(FRAMES.nowFor), w, ...tail) : line(fixed(FRAMES.now), w, ...tail), when: "während er läuft", moment: "now" },
    { text: who ? line(who, fixed(FRAMES.comma), w, fixed(FRAMES.ending)) : line(w, fixed(FRAMES.ending)), when: "in der letzten Viertelstunde", moment: "ending" },
    { text: line(fixed(FRAMES.soon), w, ...tail), when: "bis 20 Minuten vorher", moment: "soon" },
    { text: line(fixed(FRAMES.after), w, ...tail), when: "wenn etwas anderes läuft", moment: "after" },
    /* The bracket resuming after an hour inside it. Listed so it is prepared like
       the rest: it was the one sentence about a record that was only ever spoken
       at the press. Not the household's to rewrite — it is about the hour inside
       as much as about this. */
    { text: line(fixed(FRAMES.again), w), when: "wenn darin etwas anderes zu Ende geht" },
  );
  /* Addressed, for the morning two things start together, one for each child. */
  if (who) possible.push(
    { text: line(who, fixed(FRAMES.soonFor), w, ...tail), when: "bis 20 Minuten vorher, wenn gleichzeitig noch etwas beginnt" },
    { text: line(who, fixed(FRAMES.afterFor), w, ...tail), when: "wenn etwas anderes läuft und gleichzeitig noch etwas beginnt" },
  );
  /* Only a card can be the answer to a question: an appointment's own word is
     never laid at the slot, so it is never said back. */
  if (shape.card) possible.push({ text: answered(said).text, when: "wenn die Karte gewählt wird" });
  return possible;
}


/* Every sentence that belongs to no record: the day in its twenty-eight forms,
   and the ones that are about nothing happening. They cannot be prepared when
   something is planned, because nothing plans them — so they are prepared when a
   voice is chosen, which is the other moment a household waits on purpose. */
export function standing(): string[] {
  const line = (...parts: Part[]) => utter(...parts).text;
  return [
    ...DAYS.map(day => line(fixed(FRAMES.day), fixed(day))),
    FRAMES.nothing, FRAMES.done, FRAMES.look,
    FRAMES.away, FRAMES.awayTomorrow,
    FRAMES.soonChoose, FRAMES.afterChoose,
    ...weatherSentences(),
  ];
}
