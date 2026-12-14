<script lang="ts">
  /* The week on the wall, drawn from `view.built`. Every mark on it is a
     class the stylesheet already knows; what changed in the move to Svelte is
     only that the markup is written once here rather than assembled into a
     string on every minute. */
  import { allDay, banded, board as window, bornOn, minute, dayLabel, drawnSymbols, iso, undecided, weekdays, type Appointment, type SymbolRef } from "../model.js";
  import { pictureFor } from "../symbols.js";
  import { crown, dayparts, place, pos, reached, skies, type Built } from "./layout.js";
  import { saum } from "./saum.js";
  import { degrees } from "../weather.js";
  import { WEATHER } from "../announce.js";
  import { askedLasts, flareLasts, view } from "./board.svelte.js";

  let built = $derived(view.built);

  /* Reads the moment-based marks again whenever `stamp` moves. */
  let flareLit = $derived.by(() => { void view.stamp; return Date.now() - view.taken.at < flareLasts; });
  /* The tray stands large while the question it carries is the one last asked out
     loud, for a minute at most. */
  let asked = $derived.by(() => { void view.stamp; return !!view.built?.open && view.asked.id === view.built.open.id && Date.now() - view.asked.at < askedLasts; });

  const url = (b: Built, ref: SymbolRef) => pictureFor(b.urls, ref);

  /* Three avatars is what a narrow column can carry; the rest becomes a count. */
  const shownOf = (ids: string[]) => ({ shown: ids.slice(0, 3), rest: ids.length - Math.min(3, ids.length) });

  type Item = { symbol?: SymbolRef; name: string };
  const itemsOf = (b: Built, appointment: Appointment): Item[] =>
    drawnSymbols(appointment, b.cards).map(symbol => ({ symbol, name: symbol.label }));
  const offeredOf = (b: Built, appointment: Appointment) =>
    appointment.options.map(id => b.cards.get(id)?.symbol).filter(Boolean) as SymbolRef[];

  const past = (b: Built, a: Appointment) => a.date === iso(new Date()) && a.end! <= b.now;
  const current = (b: Built, a: Appointment) => a.date === iso(new Date()) && a.start! <= b.now && b.now < a.end!;

  /* Parallel appointments are allowed to overlap a little rather than being cut
     into exact shares — two side by side stay wide enough to carry a symbol.
     Top, height and the lane's place in the stack go over as variables rather
     than as the box itself, so the stylesheet can grow a spoken card and lift it
     and the running one above their neighbours without fighting an inline style.
     The stack was inline once, and it quietly won over both: a card growing down
     over the next one was drawn underneath it. */
  const boxOf = ({ top, height, lane, lanes }: ReturnType<typeof place>[number]) => {
    const width = lanes > 1 ? 100 / lanes + 22 / lanes : 100;
    const left = lanes > 1 ? (lane * (100 - width)) / (lanes - 1) : 0;
    return `--t:${top}%;--h:${height}%;left:calc(${left}% + 3px);width:calc(${width}% - 6px);--lane:${1 + lane}`;
  };

  /* A stretch with times is in the band from its first day to its last (ADR 007),
     and on those two days it covers only the part of the day it is there for:
     Malte comes on Sunday at six, so on Sunday the bar begins most of the way
     across the column, where six o'clock stands in the day the column draws. The
     band has no clock, and a child reads it the way the column reads: the bar
     starts late in the day, and ends early on the last one.

     A column is one cell of the band's subgrid, so that part is a width inside
     the cell — the only length that knows how wide that day is drawn, today's
     being wider than the rest. So a stretch with times is drawn in pieces: the
     part of its first day, the whole days between, the part of its last day. */
  type Piece = { from: number; to: number; width?: number; end?: boolean; left: boolean; right: boolean };
  const share = (time: string) =>
    Math.min(.92, Math.max(.08, (minute(time) - minute(window.from)) / (minute(window.to) - minute(window.from))));
  /* Counted in the span's own columns, not in days: the rail stands between
     yesterday and today and is a column of the band too, so a stretch running
     into today spans one column more than it has days. */
  function piecesOf(run: Built["runs"][number], count: number): Piece[] {
    const pieces: Piece[] = [];
    const head = run.arrives ? 1 : 0, tail = run.leaves && count > head ? 1 : 0;
    if (head) pieces.push({ from: 1, to: 2, width: (1 - share(run.arrives!)) * 100, end: true, left: true, right: count === 1 && !run.after });
    if (count - head - tail > 0) pieces.push({ from: 1 + head, to: count + 1 - tail, left: !head && !run.before, right: !tail && !run.after });
    if (tail) pieces.push({ from: count, to: count + 1, width: share(run.leaves!) * 100, left: false, right: true });
    return pieces;
  }
  const placed = (piece: Piece, until = piece.to) =>
    `grid-column:${piece.from} / ${Math.min(until, piece.to)}` + (piece.width === undefined ? "" : `;width:${piece.width.toFixed(1)}%;justify-self:${piece.end ? "end" : "start"}`);
  const rounded = (piece: Piece) => `${piece.left ? " round-left" : ""}${piece.right ? " round-right" : ""}`;
  /* The picture stands on the largest piece: the days between where there are
     any, otherwise the evening or the morning it has. Centred over the whole run
     it would stand over a part of the first day the bar does not reach. */
  const mainOf = (pieces: Piece[]) => pieces.find(piece => piece.width === undefined) ?? pieces[0]!;

  const column = (b: Built, index: number) => index + 1 + (index >= b.todayIndex ? 1 : 0);
  let lanes = $derived(built?.runs.length ? Math.max(...built.runs.map(run => run.lane)) + 1 : 0);
  /* What the voice is on, and the days it covers: one day for an appointment or a
     birthday, every day of the stretch for one that runs over several. Those
     columns widen while it is said and the others make room.

     A stretch is found by its series as well as by its id, because the sentence
     names the record of the day it starts on and the bar is drawn from whichever
     day of it the week begins with. */
  let litApp = $derived(built?.appointments.find(item => item.id === view.lit));
  let litRun = $derived(built && litApp && banded(litApp)
    ? built.runs.find(run => run.appointment.id === litApp!.id || (run.days.includes(litApp!.date) && !!litApp!.series && run.appointment.series === litApp!.series))
    : undefined);
  /* Between the lit things, and under a sentence about nothing on the board,
     the announcement is still about today: today stays wide from the first word
     to the last, and gives the room up only to a stretch on other days. */
  /* A stretch said out loud is lifted on one day, the way any card is: today,
     which its sentence is about, or — for one that has not begun, *Bald fahren
     wir weg* — the day it begins. It used to grow over every day it covered, and
     a week's visit widened the whole week for a sentence about today. */
  let litDay = $derived(litRun && built
    ? (litRun.days.includes(built.dates[built.todayIndex]!) ? built.dates[built.todayIndex]! : litRun.days[0]!)
    : undefined);
  let liftedDays = $derived(new Set(litDay ? [litDay] : litApp ? [litApp.date]
    : view.announcing && built ? [built.dates[built.todayIndex]!] : []));
  let track = $derived.by(() => {
    const b = built;
    if (!b) return "";
    if (!liftedDays.size) return b.track.join(" ");
    /* Shares, not sizes: one day takes about half the board, a stretch splits
       that between its days but never drops below today's usual width. */
    const wide = Math.max(2.05, 4.4 / liftedDays.size);
    const columns = b.dates.map(date => liftedDays.has(date) ? `${wide}fr` : ".55fr");
    columns.splice(b.todayIndex, 0, "var(--rail)");
    return columns.join(" ");
  });
  let grown = $derived(lanes ? ` --band:${(lanes * 1.95 + 0.3).toFixed(2)}rem; --head:calc(var(--head-day) + var(--band))` : "");
</script>

{#snippet picture(b: Built, ref: SymbolRef)}
  {@const src = url(b, ref)}
  {#if src}<img {src} alt="" />{:else}<span class="missing">{ref.label}</span>{/if}
{/snippet}

{#snippet avatar(b: Built, id: string, crowned: boolean)}
  {@const person = b.people.get(id)}
  {#if person}<span class="face" style="--tone:{person.tone}" title={person.name}>{#if person.photo}<img src={person.photo} alt="" />{:else}<b>{person.initials}</b>{/if}{#if crowned}{@html crown}{/if}</span>{/if}
{/snippet}

{#snippet faces(b: Built, ids: string[], date?: string)}
  {@const { shown, rest } = shownOf(ids)}
  <span class="faces">{#each shown as id}{@const person = b.people.get(id)}{@render avatar(b, id, !!(date && person && bornOn(person, date)))}{/each}{#if rest > 0}<span class="face" style="--tone:#57504a"><b>+{rest}</b></span>{/if}</span>
{/snippet}

{#snippet card(b: Built, placed: ReturnType<typeof place>[number])}
  {@const a = placed.appointment}
  {@const offered = offeredOf(b, a)}
  <div class={["card", past(b, a) ? "past" : "", current(b, a) ? "current" : "", undecided(a) ? "open" : "", placed.lanes > 1 ? "parallel" : "", view.lit === a.id ? "saying" : ""].filter(Boolean).join(" ")}
       style={boxOf(placed)} data-id={a.id}><span class="icons">{#if undecided(a)}<span class="ask" aria-hidden="true">?</span><span class="offers" style="--count:{Math.max(1, offered.length)}">{#each offered as symbol}<span class="icon">{@render picture(b, symbol)}</span>{/each}</span>{:else}{#each itemsOf(b, a) as item}<span class="icon">{#if item.symbol}{@render picture(b, item.symbol)}{:else}<span class="missing">{item.name}</span>{/if}</span>{/each}{/if}</span>{#if a.showPeople && a.people.length}{@render faces(b, a.people)}{/if}</div>
{/snippet}

{#if built}
  {@const b = built}
  {#if !b.appointments.length}
    <p class="nothing">Diese Woche ist noch nichts geplant.<br /><small>Im Kalender anlegen — <code>{import.meta.env.BASE_URL}kalender</code></small></p>
  {:else}
    <div class="week" style="grid-template-columns:{track};{grown}">
      <div class="saum" aria-hidden="true" data-month={b.dates[b.todayIndex]!.slice(5, 7)}>{@html saum(b.dates[b.todayIndex]!)}</div>
      {#each b.dates as date, index}
        {#if index === b.todayIndex}
          <aside class="rail day-{b.todayIndex + 1}" aria-hidden="true" style="--now:{reached(b.now)}"><div class="rail-head"></div><div class="rail-track">
            {#each dayparts as part, at}<span class="mark{at === b.active ? " is-now" : ""}" style="top:{pos(part.at)}%">{@html part.icon}</span>{/each}
          </div></aside>
        {/if}
        {@const own = b.appointments.filter(appointment => appointment.date === date)}
        {@const today = index === b.todayIndex}
        {@const headLit = own.some(item => allDay(item) && b.birthday(item) && item.id === view.lit)}
        <section class="day day-{index + 1} {today ? "today" : index < b.todayIndex ? "gone" : "ahead"}{liftedDays.has(date) ? " lifted" : ""}{headLit ? " head-lit" : ""}{today && view.lit === WEATHER ? " weather-lit" : ""}" data-date={date} style={today ? `--now:${reached(b.now)}` : undefined}>
          <header><span class="name"><b>{weekdays[index]}</b><time>{dayLabel(date)}</time>{#if today}<small>{b.now}</small>{/if}</span>{#if today && b.weather}<span class="weather{view.lit === WEATHER ? " saying" : ""}" data-sky={b.weather.sky}>{@html skies[b.weather.sky]}<span class="degrees">{degrees(b.weather.temperature)}</span></span>{/if}<span class="marks">{#each own.filter(item => allDay(item) && b.birthday(item)) as appointment}{@const first = drawnSymbols(appointment, b.cards)[0]}{#if first || appointment.people.length}<span class="pill{view.lit === appointment.id ? " saying" : ""}">{#if first}<span class="badge">{@render picture(b, first)}</span>{/if}{#if appointment.people.length}{@render faces(b, appointment.people, date)}{/if}</span>{/if}{/each}</span></header>
          <div class="calendar"><div class="track">{#each place(own.filter(appointment => !banded(appointment))) as placed (placed.appointment.id)}{@render card(b, placed)}{/each}</div></div>
        </section>
      {/each}
      {#if b.runs.length}
        <div class="band" style="grid-template-columns:{track}">
          {#each b.runs as run}
            {@const first = column(b, b.dates.indexOf(run.days[0]))}
            {@const last = column(b, b.dates.indexOf(run.days[run.days.length - 1]))}
            {@const symbol = drawnSymbols(run.appointment, b.cards)[0]}
            {@const over = run.days[run.days.length - 1] < b.dates[b.todayIndex]}
            {@const todayColumn = column(b, b.todayIndex)}
            {@const cut = todayColumn > first && todayColumn <= last ? todayColumn - first + 1 : 0}
            {@const pieces = run.arrives || run.leaves ? piecesOf(run, last - first + 1) : []}
            {@const lift = run === litRun && litDay ? column(b, b.dates.indexOf(litDay)) - first + 1 : 0}
            <div class="span{run === litRun ? " saying" : ""}{run.before ? " span--from" : ""}{run.after ? " span--into" : ""}{over ? " gone" : ""}{pieces.length ? " span--timed" : ""}" style="grid-column:{first} / span {last - first + 1}; grid-row:{run.lane + 1}">
              {#each pieces as piece}<i class="span__fill{rounded(piece)}" style={placed(piece)}></i>{/each}
              {#if cut}{#each pieces.filter(piece => piece.from < cut) as piece}<i class="span__gone{rounded(piece)}" style={placed(piece, cut)}></i>{/each}{/if}
              <span class="span__what" style={pieces.length ? `${placed(mainOf(pieces))};grid-row:1` : undefined}>
                {#if symbol}<span class="badge">{@render picture(b, symbol)}</span>{/if}
                {#if run.appointment.people.length}{@render faces(b, run.appointment.people, run.days[0])}{/if}
              </span>
              {#if cut && !pieces.length}<i class="span__gone" style="grid-column:1 / {cut}"></i>{/if}
              <!-- Said, it is lifted on its one day like a card: the whole width of
                   that day, wide while it is said, with every picture and face at
                   the size a card's are — never squeezed into the part of the day
                   the bar covers. -->
              {#if lift}<span class="span__lift" style="grid-column:{lift} / span 1">
                {#each drawnSymbols(run.appointment, b.cards) as each}<span class="badge">{@render picture(b, each)}</span>{/each}
                {#if run.appointment.people.length}{@render faces(b, run.appointment.people, litDay!)}{/if}
              </span>{/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
  {@const open = b.open}
  {@const offered = open ? offeredOf(b, open) : []}
  <div class="slotbar{open ? ` day-${b.dates.indexOf(open.date) + 1}` : ""}{view.wrong ? " wrong" : ""}" data-open={open?.id}>{#if view.readerGone || b.credit}<span class="notes">{#if view.readerGone}<span class="fault">Kartenleser antwortet nicht</span>{/if}{#if b.credit}<span class="credit">{b.credit}</span>{/if}</span>{/if}{#if open}
    <div class="offerbox{asked ? " asked" : ""}" style="--count:{Math.max(1, offered.length)}"><span class="query" aria-hidden="true">?</span>{#each offered as symbol}<span class="pick">{@render picture(b, symbol)}</span>{/each}</div>{/if}{#if flareLit}<span class="taken day-{view.taken.day}{view.taken.back ? " back" : ""}"></span>{/if}
  </div>
{/if}
