<script lang="ts">
  import { untrack } from "svelte";
  /* Feiertage: a Bundesland, and below it every holiday that Land has, January
     to December, each with its picture, the day it next comes and a switch.
     Choosing a Land is what switches them on; there is nothing to press after.

     The list is always the same year in the same order — what moves is only the
     date under a name, which jumps to next year once the day is past. It lists
     holidays, not days: Easter is one row for its Sunday and its Monday. */
  import Dropdown from "@lautstark/design/svelte/Dropdown";
  import type { AddItem } from "@lautstark/design/menu";
  import { BUNDESLAENDER, HOLIDAYS, holidayIn, landName, landOf, nextDates, type Bundesland, type Holiday } from "../holidays.js";
  import { dayLabel, iso, type SymbolRef } from "../model.js";
  import { settings } from "../db.js";
  import { pictures } from "../symbols.js";
  import { load } from "../store.svelte.js";
  import { landOfRules, moveTo, pictureOf, repicture, rulesFrom, switchOff, toggle, type Rule } from "./feiertage.js";
  import Picture from "../pieces/Picture.svelte";
  import PictureChooser from "../pieces/PictureChooser.svelte";

  let { say, headline }: { say: (line: string) => void; headline: (text: string) => void } = $props();

  const today = iso(new Date());
  let rules = $state.raw<Rule[]>([]);
  let suggested = $state<Bundesland | undefined>(undefined);
  let known = $state.raw(new Map<string, string>());
  let picking = $state<string | null>(null);
  let busy = $state(false);

  let land = $derived(landOfRules(rules));
  $effect(() => { headline(land ? `an · ${landName(land)}` : "aus"); });

  const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  /* „Fr 25.12. und Sa 26.12.", with the year where it is not this one — once,
     at the end, for a holiday of two days. */
  const said = (dates: string[]) => dates.map((date, index) =>
    `${WEEKDAYS[new Date(`${date}T00:00`).getDay()]} ${dayLabel(date)}${index === dates.length - 1 && date.slice(0, 4) !== today.slice(0, 4) ? date.slice(0, 4) : ""}`).join(" und ");

  type Line = { holiday: Holiday; dates: string[]; rule: Rule | undefined; picture: SymbolRef };
  let lines = $derived.by((): Line[] => {
    if (!land) return [];
    return HOLIDAYS.filter(holiday => holidayIn(holiday.id, land, Number(today.slice(0, 4))))
      .map(holiday => {
        const rule = rules.find(one => one.pattern.holiday === holiday.id);
        return { holiday, dates: nextDates(holiday.id, land, today), rule, picture: rule?.shape.symbols[0] ?? pictureOf(holiday) };
      })
      /* January to December by the day it falls on, whatever year that is. */
      .sort((a, b) => (a.dates[0] ?? "").slice(5).localeCompare((b.dates[0] ?? "").slice(5)));
  });
  /* Asked once per picture: one that cannot be found — a METACOM name while no
     folder is read — stays a name, and asking again on every answer would never
     stop. */
  const asked = new Set<string>();
  $effect(() => {
    const wanted = lines.map(line => line.picture).filter(picture => !asked.has(`${picture.source}:${picture.id}`));
    if (!wanted.length) return;
    for (const picture of wanted) asked.add(`${picture.source}:${picture.id}`);
    void pictures(wanted).then(found => { known = new Map([...untrack(() => known), ...found]); });
  });

  async function read() {
    rules = await rulesFrom(today);
    suggested = landOf((await settings()).weather?.where);
  }
  async function act(work: () => Promise<void>, line: string) {
    if (busy) return;
    busy = true;
    try { await work(); await read(); await load(); if (line) say(line); }
    catch (error) { say(`Das ging nicht: ${(error as Error)?.message ?? "unbekannter Fehler"}`); }
    finally { busy = false; }
  }
  const choose = (next: Bundesland | undefined) => act(
    () => next ? moveTo(next, today) : switchOff(today),
    next ? `Feiertage für ${landName(next)} stehen im Kalender.` : "Ab heute stehen keine Feiertage mehr im Kalender.");
  const offerLands = (add: AddItem) => {
    add("Aus", () => void choose(undefined), { checked: !land });
    for (const [code, name] of BUNDESLAENDER) add(name, () => void choose(code), { checked: land === code });
  };
  const flip = (line: Line, on: boolean) => act(() => toggle(line.holiday.id, on, land!, today),
    on ? `${line.holiday.title} steht wieder im Kalender.` : `${line.holiday.title} steht ab heute nicht mehr im Kalender.`);
  const pick = (line: Line, picture: SymbolRef) => {
    picking = null;
    if (!line.rule) return;
    const rule = line.rule;
    void act(() => repicture(rule, { ...picture, label: line.holiday.title }, today), `${line.holiday.title} hat ab heute ein anderes Bild.`);
  };

  void read();
</script>

<div class="stack">
  <div class="lines"><div class="line"><span class="line__what" id="landLabel">Bundesland</span><span class="line__value"><Dropdown field start labelledBy="landLabel" label={land ? landName(land) : "Aus"} build={offerLands} /></span></div></div>
  {#if !land && suggested}<p class="small faint">Dein Wetter-Ort liegt in {landName(suggested)}. <button class="link-btn" type="button" onclick={() => void choose(suggested)}>{landName(suggested)} nehmen</button></p>{/if}
  {#if land}
    <p class="small faint">Die Feiertage stehen als ganztägige Termine im Kalender. Ein Bild antippen, um es zu ändern — das gilt für alle, die noch kommen.</p>
    <ul class="holidays" aria-label="Feiertage">{#each lines as line (line.holiday.id)}<li class="holiday" class:holiday--off={!line.rule}>
      <button class="holiday__picture" type="button" aria-label="Bild für {line.holiday.title} ändern" disabled={!line.rule} onclick={() => { picking = picking === line.holiday.id ? null : line.holiday.id; }}><Picture symbol={line.picture} name={line.holiday.title} {known} /></button>
      <span class="holiday__text"><span class="holiday__name">{line.holiday.title}</span><span class="small muted">{line.rule ? said(line.dates) : "aus"}</span></span>
      <input class="switch" type="checkbox" role="switch" aria-label={line.holiday.title} checked={!!line.rule} disabled={busy} onchange={event => void flip(line, event.currentTarget.checked)} />
    </li>{#if picking === line.holiday.id}<li class="holiday__chooser"><PictureChooser seed={line.holiday.title} onpick={picture => pick(line, picture)} onclose={() => { picking = null; }} /></li>{/if}{/each}</ul>
  {:else}
    <p class="small faint">Wähl ein Bundesland, dann stehen die Feiertage — und Tage wie Fasching, Sankt Martin und Nikolaus — als ganztägige Termine im Kalender und auf dem Board.</p>
  {/if}
</div>

<style>
  .holidays { list-style: none; margin: 0; padding: 0; }
  .holiday { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: .75rem; align-items: center; padding: .4rem 0; border-top: 1px solid var(--line, rgba(0, 0, 0, .08)); }
  .holiday--off { opacity: .5; }
  .holiday__picture { padding: 0; border: 0; background: none; cursor: pointer; width: 2.75rem; height: 2.75rem; }
  .holiday__picture:disabled { cursor: default; }
  .holiday__picture :global(.thumb) { width: 100%; height: 100%; }
  .holiday__text { display: flex; flex-direction: column; }
  .holiday__chooser { padding: .5rem 0; }
</style>
