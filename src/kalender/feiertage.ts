/* The Feiertage panel's half that writes.

   Each holiday the household keeps is one series: a rule that says „Nikolaus, in
   Bayern" and nothing about years. So there is nothing to fill in ahead of time
   and nothing to run out — the days are worked out when a week is read, like
   every other batch's. And a day of it is an ordinary appointment: opened,
   it can be given another picture or deleted, and that day becomes a record of
   its own or a skipped date exactly as a Kita day does.

   Everything here acts from today on. Switching a holiday off cuts its rule at
   today; another picture cuts it there too and starts a new one. What lies
   behind stays as it was shown, which is the rule `repattern` already keeps.

   The Bundesland is not a setting of its own. It is in each rule, and the rules
   travel with the calendar into a shared folder — so a second device sees the
   same holidays in the same Land, which a field in this browser's settings
   record would not give it. */
import { HOLIDAYS, holidayById, holidayIn, holidaySentences, type Bundesland, type Holiday } from "../holidays.js";
import { allSeries, createSeries, dropSeries, editSeries } from "../db.js";
import type { Appointment, Series, Shape, SymbolRef } from "../model.js";
import { metacom, sourceInUse } from "../symbols.js";
import { prepare } from "../speech.js";

export type Rule = Series & { pattern: { kind: "holiday"; holiday: string; land: Bundesland } };
export const isHolidayRule = (series: Series | undefined): series is Rule => series?.pattern.kind === "holiday";

/** The rules still in force on a day: one per holiday the household keeps. */
export async function rulesFrom(today: string): Promise<Rule[]> {
  return (await allSeries()).filter(isHolidayRule).filter(rule => rule.until >= today);
}
export const landOfRules = (rules: Rule[]): Bundesland | undefined => rules[0]?.pattern.land;

/* The picture a holiday starts with, from the collection the household draws
   from — the same answer a picture picked by hand would get. METACOM is named
   by folder and file and resolved against the folder; a name the folder does
   not hold is kept as it is and found by name later (`urlFor` in symbols.ts). */
export function pictureOf(holiday: Holiday): SymbolRef {
  if (sourceInUse() === "metacom") {
    const id = metacom.idForName(holiday.metacom) ?? `${holiday.metacom}.png`;
    return { source: "metacom", id, label: holiday.title };
  }
  return { source: "arasaac", id: holiday.arasaac, label: holiday.title };
}

const shapeOf = (holiday: Holiday, symbols: SymbolRef[]): Shape => ({
  title: holiday.title, speech: holiday.speech, symbols, options: [], people: [], showPeople: false,
});
/* A century, as a birthday is written: a rule needs an end, and this one is not
   meant to have one anybody will meet. */
const farFrom = (today: string) => `${Number(today.slice(0, 4)) + 100}-12-31`;

async function start(holiday: Holiday, land: Bundesland, today: string, symbols: SymbolRef[]) {
  await createSeries({ kind: "holiday", holiday: holiday.id, land }, today, farFrom(today), shapeOf(holiday, symbols));
}
const year = (today: string) => Number(today.slice(0, 4));

/** Every holiday that is ticked by default and is one in this Land, from today. */
export async function switchOn(land: Bundesland, today: string): Promise<void> {
  for (const holiday of HOLIDAYS) {
    if (holiday.on && holidayIn(holiday.id, land, year(today))) await start(holiday, land, today, [pictureOf(holiday)]);
  }
  void prepare(holidaySentences());
}

/** No holidays from today on. */
export async function switchOff(today: string): Promise<void> {
  for (const rule of await rulesFrom(today)) await dropSeries(rule.id, today);
}

/* Another Land is the same holidays in another place. Each one kept goes on
   with the picture it has; one the new Land does not have ends; one it has and
   the old one did not is added if it is ticked by default — nobody had the
   chance to untick it. */
export async function moveTo(land: Bundesland, today: string): Promise<void> {
  const rules = await rulesFrom(today);
  const was = landOfRules(rules);
  if (!was) return switchOn(land, today);
  if (was === land) return;
  for (const rule of rules) {
    await dropSeries(rule.id, today);
    const holiday = holidayById(rule.pattern.holiday);
    if (holiday && holidayIn(holiday.id, land, year(today))) await start(holiday, land, today, rule.shape.symbols);
  }
  for (const holiday of HOLIDAYS) {
    if (holiday.on && !holidayIn(holiday.id, was, year(today)) && holidayIn(holiday.id, land, year(today))) {
      await start(holiday, land, today, [pictureOf(holiday)]);
    }
  }
}

/* Ticking one back on brings the picture it had last, where it had one — the
   rule that was cut is still there for the days before. */
export async function toggle(id: string, on: boolean, land: Bundesland, today: string): Promise<void> {
  const holiday = holidayById(id);
  if (!holiday) return;
  const everything = (await allSeries()).filter(isHolidayRule).filter(rule => rule.pattern.holiday === id);
  const live = everything.filter(rule => rule.until >= today);
  if (!on) { for (const rule of live) await dropSeries(rule.id, today); return; }
  if (live.length) return;
  const last = everything.sort((a, b) => a.until.localeCompare(b.until)).at(-1);
  await start(holiday, land, today, last?.shape.symbols.length ? last.shape.symbols : [pictureOf(holiday)]);
}

/* Another picture for what is still to come. A day somebody already gave a
   picture of its own keeps it: the settings speak for the holiday, and a day
   opened and changed by hand has said something more particular. */
export async function repicture(rule: Rule, picture: SymbolRef, today: string): Promise<void> {
  const before = rule.shape.symbols.map(key).join(",");
  const own = (appointment: Appointment) => appointment.symbols.map(key).join(",") !== before;
  await editSeries(rule.id, { symbols: [{ ...picture }] }, today, own);
}
const key = (symbol: SymbolRef) => `${symbol.source}:${symbol.id}`;
