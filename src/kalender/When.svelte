<script lang="ts">
  /* When it happens and whether it comes back, in rows the way a calendar app
     lays them out: what on the left, the answer on the right, a switch for
     Ganztägig and a value to tap for Wiederholen. The rows only ever grow by
     what the answer above them asked for. */
  import { untrack } from "svelte";
  import { board, clock, dateLabel, minute, weekdays } from "../model.js";
  import type { Editing, Repeat } from "./appointment.svelte.js";
  import type { AddItem } from "@lautstark/design/menu";
  import Dropdown from "@lautstark/design/svelte/Dropdown";
  import Tile from "@lautstark/design/svelte/Tile";
  import TileGrid from "@lautstark/design/svelte/TileGrid";

  let { s }: { s: Editing } = $props();
  const draft = untrack(() => s.draft);

  /* How long it runs, said the way somebody planning says it. Halves get their
     own glyph because „1,5 Std" is a number where the others are a duration. */
  function lasting(minutes: number): string {
    if (minutes <= 0) return "";
    if (minutes < 60) return `${minutes} Min`;
    const hours = Math.floor(minutes / 60), rest = minutes % 60;
    if (rest === 0) return `${hours} Std`;
    if (rest === 30) return `${hours}½ Std`;
    return `${hours} Std ${rest} Min`;
  }
  /* Across days it is the days and hours from the first time to the last: „6
     Tage 16 Std" from Sunday evening to the Sunday after, which is what tells
     somebody at a glance that the end is on the right day. */
  const DAY = 24 * 60;
  const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00`) - Date.parse(`${from}T00:00`)) / 86400000);
  function across(minutes: number): string {
    const days = Math.floor(minutes / DAY), rest = lasting(minutes % DAY);
    return [days ? `${days} ${days === 1 ? "Tag" : "Tage"}` : "", rest].filter(Boolean).join(" ");
  }
  let lasts = $derived(s.whole ? "" : s.spans
    ? (s.from && s.to ? across(daysBetween(s.date, s.spanTo) * DAY + minute(s.to) - minute(s.from)) : "")
    : s.from && s.to ? lasting(minute(s.to) - minute(s.from)) : "");

  /* The two edges are a shortcut, not a third thing to store: pressed means the
     time already *is* the edge of the board's day. Pressing again puts back what
     was there before rather than leaving a time nobody chose. What the sheet
     opened with is a snapshot, overwritten by each press. */
  let priorFrom = untrack(() => s.from), priorTo = untrack(() => s.to);
  let atOpen = $derived(s.from === board.from);
  let atClose = $derived(s.to === board.to);
  function toggleOpen() {
    if (!atOpen) { priorFrom = s.from; s.from = board.from; }
    else s.from = priorFrom === board.from ? clock(minute(board.from) + 60) : priorFrom;
  }
  function toggleClose() {
    if (!atClose) { priorTo = s.to; s.to = board.to; }
    else s.to = priorTo === board.to ? clock(Math.max(minute(s.from || board.from) + 30, minute(board.to) - 60)) : priorTo;
  }
  $effect(() => { if (s.spanTo < s.date) s.spanTo = s.date; });

  /* A stretch of days says where it stops in its own Bis row and has no
     Wiederholen row at all; a repetition has the row and no Bis. „vom 4. bis
     zum 6." is how somebody says four days away, and a select reading „jeden
     Tag" beside it turns them into a rule. */
  /* A stretch that exists is a daily batch, so its `repeat` reads „daily" — and
     asking for „none" here hid the row on every stretch there was, which left
     where it stops nowhere to be changed. */
  let spanShown = $derived(s.stretch || (!draft.series && s.repeat === "none"));

  /* „↻ jeden Tag · bis 6.9." — what an existing batch already says, from when
     it holds where this day lies before it. */
  let seriesLine = $derived(!draft.series ? "" : s.batch
    ? `↻ ${s.batch.pattern.kind === "daily" ? "jeden Tag" : s.batch.pattern.kind === "yearly" ? "jedes Jahr"
        : s.batch.pattern.kind === "weekly" ? `wöchentlich ${s.batch.pattern.weekdays.map(day => weekdays[day]).join(" ")}` : "Feiertag"} · bis ${dateLabel(s.batch.until)}`
      + (draft.date < s.batch.from ? ` · gilt ab ${dateLabel(s.batch.from)}` : "")
    : "↻ Teil einer Serie");

  /* A Dropdown and not a `<select>` — conventions.md §6.10 — so each answer is
     its own handler and `checked` makes them alternatives. „einmalig" is left out
     once there is a batch: a series cannot be told it happens once. */
  const REPEATS: ReadonlyArray<readonly [Repeat, string]> = [
    ["none", "einmalig"], ["daily", "jeden Tag"], ["weekly", "wöchentlich"], ["yearly", "jedes Jahr"],
  ];
  let repeatSays = $derived(REPEATS.find(([value]) => value === s.repeat)?.[1] ?? "einmalig");
  const offerRepeats = (add: AddItem) => {
    for (const [value, label] of REPEATS) {
      if (s.batch && value === "none") continue;
      add(label, () => { s.repeat = value; }, { checked: s.repeat === value });
    }
  };
  const toggleDay = (index: number) => {
    s.weekly = s.weekly.includes(index) ? s.weekly.filter(other => other !== index) : [...s.weekly, index];
    if (!s.weekly.length) s.weekly = [index];
  };
</script>

{#snippet shortcut(on: boolean, label: string, time: string, press: () => void)}<button type="button" class="shortcut" aria-pressed={on} onclick={press}>{label}<span class="shortcut__time">{time}</span></button>{/snippet}

<div class="lines">
  {#if s.holiday}
    <p class="line line--note small muted">Feiertag · Änderungen hier gelten nur für diesen Tag. An, aus und das Bild für alle kommenden stehen unter Einstellungen → Feiertage.</p>
  {:else}
  <label class="line"><span class="line__what">Ganztägig</span><input class="switch" type="checkbox" bind:checked={s.whole} /></label>
  <label class="line"><span class="line__what">Tag</span><span class="line__value"><input class="field" type="date" bind:value={s.date} /></span></label>
  {#if s.whole}
    <!-- A stretch only while nothing repeats: a rule's end is „Endet am", and
         the save reads the stretch only for „einmalig". -->
    {#if spanShown}<label class="line"><span class="line__what">Bis</span><span class="line__value"><input class="field" type="date" min={s.date} bind:value={s.spanTo} /></span></label>{/if}
  {:else}
    <!-- The same stretch with a time on each end: Von is on the Tag above, Bis on
         the last day here. Not „Bis" itself — that is the end of the time, one
         row down, and the sheet shows one field of that name at a time. -->
    {#if spanShown}<label class="line"><span class="line__what">Letzter Tag</span><span class="line__value"><input class="field" type="date" min={s.date} bind:value={s.spanTo} /></span></label>{/if}
    <div class="line line--time"><span class="line__what">Uhrzeit<span class="line__aside">{lasts}</span></span><span class="line__times"><span class="line__value"><input class="field" type="time" aria-label="Von" step={board.snap * 60} bind:value={s.from} /><span class="muted">–</span><input class="field" type="time" aria-label="Bis" step={board.snap * 60} bind:value={s.to} /></span><span class="line__shortcuts">{@render shortcut(atOpen, "Aufstehen", board.from, toggleOpen)}{@render shortcut(atClose, "Schlafengehen", board.to, toggleClose)}</span></span></div>
    <!-- Across days either time may stay empty: a visit that has been here all
         along and leaves at ten has no time on its first day. Said here, because
         an empty time field otherwise reads as something forgotten. -->
    {#if s.spans}<p class="line line--note small muted">Ohne Uhrzeit gilt der erste oder letzte Tag ganz.</p>{/if}
  {/if}
  {#if !s.stretch}
    <div class="line"><span class="line__what" id="repeatLabel">Wiederholen</span><span class="line__value"><Dropdown field start labelledBy="repeatLabel" label={repeatSays} build={offerRepeats} /></span></div>
    {#if s.repeat === "weekly"}<div class="line line--days"><TileGrid class="picker__grid--tight">{#each weekdays as label, index}<Tile {label} toggle active={s.weekly.includes(index)} onclick={() => toggleDay(index)}><span></span></Tile>{/each}</TileGrid></div>{/if}
    {#if s.repeat !== "none"}<label class="line"><span class="line__what">Endet am</span><span class="line__value"><input class="field" type="date" bind:value={s.until} /></span></label>{/if}
  {/if}
  {#if draft.series && !s.stretch}<p class="line line--note small muted">{seriesLine}</p>{/if}
  {/if}
</div>
