import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { adopt, adopted, type Cursor, file, type Filed, isBarred, isStore, type Kind, KINDS, look, pushKind, readKind, readOne, stamps, unfile } from "./folder.js";
import { equal, merge3 } from "./merge.js";
import { addDays, cameFrom, edgesOn, expand, iso, isDerived, notAtHome, occurrences, type Card, type Appointment, type Pattern, type Person, type Series, type Settings, type Household, HOUSEHOLD, type Shape, type SymbolRef } from "./model.js";
import { changes } from "@lautstark/werkzeuge/changed";

/* IndexedDB through `idb`, a store per kind with real indexes — the family's
   convention, and the shape a folder of one file per record maps onto when the
   store moves there. See ADR 002. */
interface Wochenwerk extends DBSchema {
  appointments: { key: string; value: Appointment; indexes: { date: string; series: string } };
  series: { key: string; value: Series };
  people: { key: string; value: Person };
  cards: { key: string; value: Card };
  /* One record holding what was set up once. Keyed like the rest so the store is
     one of the family, and there is only ever the one key. Since version 11 it is
     filed in the folder like a record, as `einstellungen` (ADR 008). */
  settings: { key: string; value: Household };
  /* Spoken audio under stimmquelle's own name for it. A cache and nothing more:
     losing it costs the time to speak a sentence again, and every key in it is
     derivable from the text, so nothing here is a source of anything. */
  clips: { key: string; value: { id: string; wav: Uint8Array } };
  /* Not a kind of thing either: what the folder is still owed. See `Waiting`. */
  waiting: { key: string; value: Waiting };
  /* How far the folder's journals have been read into this mirror (sicherung's
     adr/0002). One record, under `folder`; gone with the mirror, which is the
     point — a cursor that outlived its mirror would skip what the new one never
     had. */
  cursor: { key: string; value: Cursor };
}

/**
 * One record the folder has not been told about yet.
 *
 * A household that planned while the share was unreachable used to have no trace
 * of it anywhere: the record went into IndexedDB, the folder write was dropped on
 * the floor, and the next `pull` — the folder is the truth — wiped the week
 * somebody had just typed. This store is the trace. It holds no record of its own,
 * only the fact that one is owed, because the record itself is already in the
 * store beside it and reading it there cannot go stale.
 *
 * Keyed `kind/record`, so a record edited five times while away is owed once. The
 * whole of a kind is owed under `kind/*`, which is what a batch leaves behind:
 * a batch also *removes* files, and which ones can only be worked out against a
 * folder that is there — so it is redone whole rather than replayed.
 */
export type Waiting = { id: string; kind: Kind; record: string; gone: boolean; at: number;
  /* What the record was before the change — what the folder still holds, as far
     as this browser knows — so that a delivery finding something else there knows
     what both sides changed (ADR 006). `null` for a record that did not exist;
     absent on a row written before that, and on a whole kind. */
  base?: Filed | null };

/* Version 2 dropped the separate visit/birthday record. Both are ordinary all-day
   appointments now: the person hangs off the appointment like on any other, and a
   birthday's crown became the symbol it always should have been. */
type OldSpecial = { id: string; kind: "visit" | "birthday"; person: string; from: string; to: string };
const cake: SymbolRef = { source: "metacom", id: "Feste/geburtstag.png", label: "Geburtstag" };

const WAITING = "Die Datenbank wird von einem anderen Tab offen gehalten. Diese Seite neu laden.";
/* A route says where that belongs on its own screen. The store does not own any
   UI and is not about to start, but it is the only thing that knows. */
let stuck: ((words: string) => void) | null = null;
export const whenStuck = (say: (words: string) => void) => { stuck = say; };

let opening: Promise<IDBPDatabase<Wochenwerk>> | null = null;
/* Say so if it has not opened by now. `blocked` below is the callback for this and
   it is not enough on its own: a request queued behind an upgrade another tab is
   holding can simply never settle and never fire it either — observed, with the
   board blank and nothing anywhere but a hang. Everything on both routes waits on
   this promise, so whatever the reason, not having opened by now is the thing
   worth saying, and the only screen that can say it is the one being looked at. */
const PATIENCE = 4000;
const db = () => (opening ??= waiting(openDB<Wochenwerk>("wochenwerk", 12, {
  async upgrade(database, from, _to, transaction) {
    if (from < 1) {
      const appointments = database.createObjectStore("appointments", { keyPath: "id" });
      appointments.createIndex("date", "date");
      appointments.createIndex("series", "series");
      database.createObjectStore("people", { keyPath: "id" });
    }
    if (from < 2) {
      database.createObjectStore("series", { keyPath: "id" });
      if (from === 1) {
        (transaction.objectStore("appointments") as unknown as { createIndex(name: string, path: string): void }).createIndex("series", "series");
        const old = transaction.objectStore("specials" as never) as unknown as { getAll(): Promise<OldSpecial[]> } | undefined;
        const specials = old ? await old.getAll() : [];
        for (const special of specials) {
          const id = crypto.randomUUID();
          transaction.objectStore("series").put({
            id, pattern: { kind: "daily" }, from: special.from, until: special.to,
            shape: { symbols: special.kind === "birthday" ? [cake] : [], options: [], people: [special.person], showPeople: true },
            skipped: [], allDay: true, createdAt: Date.now(), updatedAt: Date.now(),
          });
        }
        database.deleteObjectStore("specials" as never);
      }
    }
    /* Version 3 gave every symbol a record; version 4 takes that back for ordinary
       appointments, which carry their symbols directly again, and keeps records only
       for what is genuinely an object: the cards a choice offers. */
    if (from < 4) {
      database.createObjectStore("cards", { keyPath: "id" });
      if (from >= 1) {
        const store = transaction.objectStore("appointments");
        type Loose = Appointment & { symbols?: SymbolRef[]; activities?: unknown; options?: unknown };
        const seen = new Map<string, string>();
        const cardFor = (ref: SymbolRef) => {
          const key = `${ref.source}:${ref.id}`;
          if (!seen.has(key)) {
            const id = crypto.randomUUID();
            seen.set(key, id);
            transaction.objectStore("cards").put({ id, name: ref.label, symbol: ref, updatedAt: Date.now() });
          }
          return seen.get(key)!;
        };
        /* A v3 database keeps its pictures in an `activities` store; a v1/v2 one
           keeps them on the appointment. Both end up as inline symbols. */
        const older = from === 3
          ? new Map((await (transaction.objectStore("activities" as never) as unknown as { getAll(): Promise<{ id: string; symbol?: SymbolRef }[]> }).getAll()).map(item => [item.id, item.symbol]))
          : new Map<string, SymbolRef | undefined>();
        for (const old of (await store.getAll()) as Loose[]) {
          const symbols: SymbolRef[] = from === 3
            ? ((old.activities ?? []) as string[]).map(id => older.get(id)).filter(Boolean) as SymbolRef[]
            : (old.symbols ?? []);
          const offered = ((old.options ?? []) as unknown[]).map(option =>
            typeof option === "string" ? older.get(option) : option as SymbolRef).filter(Boolean) as SymbolRef[];
          store.put({ ...old, symbols, options: offered.map(cardFor), chosen: undefined, activities: undefined } as Appointment);
        }
        if (from === 3) database.deleteObjectStore("activities" as never);
      }
    }
    /* Version 5 empties what version 4 and earlier were seeded with. The mock
       household routine is gone from the code, and a database still holding it
       cannot be told apart from one somebody filled — so the one that predates
       the removal is cleared and the household starts on its own week. */
    if (from > 0 && from < 5) {
      for (const store of ["appointments", "series", "cards", "people"] as const) transaction.objectStore(store).clear();
    }
    /* Version 6 is the first store that is not a kind of record: one settings
       record, holding every preference the household has. See Settings.

       Asked of the database rather than of `from`, and that is the one branch here
       that is not a version check. Two settings panels were written in parallel —
       the voice and the Azure key — and both had to bump to 6 to have a record to
       write into. A browser that has already run one of them is *at* 6, so the
       other's `if (from < 6)` never runs on it and its store is silently absent
       until something reaches for it. Whoever merges second still has to bump the
       version, but this is the half that does not depend on anybody noticing. */
    /* Version 8 stopped writing a series out day by day. What is already written
       out is read back into the rule it came from: the shape is what its days have
       in common, the days the rule covers and nobody kept are `skipped`, and a day
       that differs from the shape stays a record, because that is what it is.

       Nothing is deleted that is not first accounted for. A day identical to what
       the rule would draw is redundant and goes; anything else stays. That is the
       difference between a migration and losing three thousand records. */
    if (from >= 2 && from < 8) {
      const appointments = transaction.objectStore("appointments");
      const batches = transaction.objectStore("series");
      for (const record of await batches.getAll()) {
        const days = (await appointments.index("series").getAll(record.id)).sort((a, b) => a.date.localeCompare(b.date));
        if (!days.length) { await batches.put({ ...record, shape: { symbols: [], options: [], people: [], showPeople: false }, skipped: [] }); continue; }
        const { id: _id, date: _date, series: _series, chosen: _chosen, updatedAt: _at, ...shape } = days[0];
        const had = new Set(days.map(day => day.date));
        const rule = { ...record, shape, skipped: occurrences(record.pattern, record.from, record.until).filter(date => !had.has(date)) };
        await batches.put(rule);
        const same = (day: Appointment) => !day.chosen
          && JSON.stringify({ ...day, id: 0, date: 0, series: 0, updatedAt: 0 }) === JSON.stringify({ ...shape, id: 0, date: 0, series: 0, updatedAt: 0 });
        for (const day of days) if (same(day)) await appointments.delete(day.id);
      }
    }
    if (!database.objectStoreNames.contains("settings")) database.createObjectStore("settings", { keyPath: "id" });
    if (!database.objectStoreNames.contains("clips")) database.createObjectStore("clips", { keyPath: "id" });
    /* Version 9. Empty on arrival and empty most of the time: a browser that has
       never been away from its folder never writes a row here. */
    if (!database.objectStoreNames.contains("waiting")) database.createObjectStore("waiting", { keyPath: "id" });
    /* Version 10. Empty until the first read of the folder, which is a whole one. */
    if (!database.objectStoreNames.contains("cursor")) database.createObjectStore("cursor");
    /* Version 11 files the settings in the folder (ADR 008). What this browser
       had set up until now was never in any folder, and the first read of one
       would replace it with nothing — so it is stamped and owed, exactly as an
       edit made while the folder was away is owed. With `base: null` the first
       device to deliver writes it, and every other device meets that copy and is
       merged field by field (ADR 006): a place set on the laptop and a voice set
       at the wall both survive. */
    /* Version 12 is the same, under a key the folder can file. Version 11 kept
       the old key, `household`, and sicherung names a file after its record's id
       and takes only a UUID — so the delivery threw, and it threw inside the
       settling every read of the folder starts with: no device read the folder
       again until it was fixed. The record moves to `ONLY`, and the row that
       could never be paid goes with it. A browser that ran 11 and one that
       skipped it end up the same. */
    if (from >= 6 && from < 12) {
      const kept = transaction.objectStore("settings");
      const rows = transaction.objectStore("waiting");
      const record = (await kept.get(ONLY) ?? await kept.get(BEFORE)) as (Settings & { id: string; updatedAt?: number }) | undefined;
      await kept.delete(BEFORE);
      await rows.delete(`einstellungen/${BEFORE}`);
      if (record) {
        const at = Date.now();
        await kept.put({ ...record, id: ONLY, updatedAt: record.updatedAt ?? at });
        await rows.put({ id: `einstellungen/${ONLY}`, kind: "einstellungen", record: ONLY, gone: false, at, base: null });
      }
    }
  },
  /* A version bump waits for every open connection to close, and the board is a
     page that is never closed: it hangs on a wall. Without these three, deploying
     a new version leaves the calendar's upgrade waiting on the board forever, with
     nothing on either screen saying so — the failure looks like a page that simply
     stopped loading.

     `blocking` is the one that fixes it: it fires on the *old* connection, which
     closes so the upgrade can proceed and reloads into the version that wanted it.
     This is a display with nothing unsaved in it, so reloading costs nothing and
     is what somebody would do by hand anyway. It only helps once a build carrying
     it is the one running, so the first deploy after this still wants the board
     reloaded by hand; every one after it does not. */
  blocking(_current, _blocked, event) {
    (event.target as IDBDatabase | null)?.close();
    opening = null;
    globalThis.location?.reload();
  },
  /* We are the one waiting, on a tab too old to carry the handler above. Said out
     loud rather than hung on, because the two are indistinguishable from a screen
     — and the console is not a screen. Nothing resolves while a bump is blocked,
     so a board left to itself simply stays blank; whoever is looking at it has to
     be told on the board. */
  blocked() {
    console.warn(`Wochenwerk: ${WAITING}`);
    stuck?.(WAITING);
  },
  /* The browser dropped the connection — a phone reclaiming memory, usually. Drop
     the cached promise so the next call opens a live one instead of reusing a
     handle every query now fails on. */
  terminated() { opening = null; },
})));

function waiting(opened: Promise<IDBPDatabase<Wochenwerk>>): Promise<IDBPDatabase<Wochenwerk>> {
  const timer = setTimeout(() => stuck?.(WAITING), PATIENCE);
  void opened.then(() => clearTimeout(timer), () => clearTimeout(timer));
  return opened;
}

export const uuid = () => crypto.randomUUID();

/* Where a write says that it happened. conventions.md §2.2: every write that
   changes what a Sicherung holds says so *at the write*, not at the call site
   that happened to make it — a page-level "something probably changed" is the
   version that misses the write somebody adds next year. The two funnels below
   are the only mutations there are, so this is one call site each. */
const changed = changes();
export const onChanged = changed.onChanged;

/* Every mutation goes through these two, so a household that has connected a
   folder never has a record in one place and not the other. Where no folder is
   connected they write to IndexedDB and stop, which is the same code path with
   the second half doing nothing. See src/folder.ts. */
const KIND = { appointments: "termine", cards: "karten", people: "personen", series: "serien", settings: "einstellungen" } as const;
type Kept = keyof typeof KIND;

/* A save is done when the browser has it and the folder is owed it. The folder
   is delivered to afterwards, which on a share across the house was the seconds
   a sheet stood open after Fertig. ADR 005.

   `from` is the version the change was made to, where the caller had one in
   hand: a sheet opened before this browser took a newer version from the folder
   is merged against that newer one rather than replacing it. ADR 006. */
/* The record and the row saying the folder is owed it go in one transaction:
   `pull` keeps every record that has a row (ADR 004, amended), so there must be
   no moment in which one is there without the other. */
async function keep<T extends Filed>(store: Kept, record: T, from?: number): Promise<void> {
  const writing = (await db()).transaction([store, "waiting"] as never, "readwrite");
  const records = writing.objectStore(store as never);
  const before = await records.get(record.id as never) as Filed | undefined;
  const saving = from !== undefined && before && before.updatedAt !== from
    ? overtaken(KIND[store], record, before, from) : record;
  await records.put(saving as never);
  await owe(writing.objectStore("waiting" as never), KIND[store], record.id, false, before ?? null);
  await writing.done;
  send(KIND[store], record.id);
  changed.touched();
}
async function dropRecord(store: Kept, id: string): Promise<void> {
  const writing = (await db()).transaction([store, "waiting"] as never, "readwrite");
  const records = writing.objectStore(store as never);
  const before = await records.get(id as never) as Filed | undefined;
  await records.delete(id as never);
  await owe(writing.objectStore("waiting" as never), KIND[store], id, true, before ?? null);
  await writing.done;
  send(KIND[store], id);
  changed.touched();
}

/* A save made to a version this browser has since replaced with a newer one
   from the folder. `pull` remembers what it replaced; where it does not have
   the version the save started from, the save goes in as it always did. The
   save is the newer change — somebody just made it — so it wins a field both
   changed, and says so. */
function overtaken<T extends Filed>(kind: Kind, mine: T, theirs: Filed, from: number): T {
  const base = superseded.get(`${kind}/${mine.id}@${from}`);
  if (!base) return mine;
  const { merged, clashed } = merge3(base, mine as Filed, theirs, true);
  if (clashed.length) tell({ kind, record: mine.id, name: nameOf(merged), what: "both" });
  return { ...merged, updatedAt: mine.updatedAt } as T;
}

/* The row first, then the delivery: whatever stops the delivery — a tab closed,
   a share gone — leaves the row, and `settleUp` pays it like any other. A row
   still waiting keeps its base: the folder has not had the change in between. */
type Rows = { get(id: string): Promise<Waiting | undefined>; put(row: Waiting): Promise<unknown> };
async function owe(rows: Rows, kind: Kind, record: string, gone: boolean, base: Filed | null): Promise<void> {
  /* Never the same time twice: two changes to one record inside a millisecond
     would leave a row the first delivery takes for its own and pays. */
  const at = stamp = Math.max(Date.now(), stamp + 1);
  const waiting = await rows.get(`${kind}/${record}`);
  await rows.put({ id: `${kind}/${record}`, kind, record, gone, at, base: waiting ? waiting.base : base });
}
const send = (kind: Kind, record: string) => {
  outbox = outbox.then(() => deliver(kind, record)).catch(() => undefined);
};

let stamp = 0;

/* One queue, so the folder gets changes in the order they were made. */
let outbox: Promise<void> = Promise.resolve();
/** Wait until every change made so far has been delivered or is owed. */
export async function delivered(): Promise<void> {
  /* A loop, because a delivery may be queued while the last one is awaited. */
  for (let last; last !== outbox;) { last = outbox; await last; }
}

async function deliver(kind: Kind, record: string): Promise<void> {
  const row = await (await db()).get("waiting", `${kind}/${record}`);
  if (!row) return;
  const { met } = await reconcile(row);
  if (met) tell(met);
}

/**
 * Two changes to one record, met. ADR 006.
 *
 * `what` is what the person is told: `both` changed one field differently and
 * the newer won it, `kept` is a deletion here that a change there outlived,
 * `back` a change here to something deleted there, which brings it back.
 * Absent where the two were simply merged and nothing of anybody's was lost.
 */
export type Met = { kind: Kind; record: string; name: string; what?: "both" | "kept" | "back" };
const meetings = new Set<(met: Met) => void>();
/** Hear when a change met another one and this browser's copy was merged. */
export const onMet = (listen: (met: Met) => void) => {
  meetings.add(listen);
  return () => { meetings.delete(listen); };
};
const tell = (met: Met) => { for (const listen of meetings) listen(met); };
const nameOf = (record: Filed | null | undefined): string => {
  const loose = (record ?? {}) as Partial<Appointment & Card & Series>;
  return loose.title || loose.name || loose.shape?.title || loose.speech || "";
};

/* What one row comes to, against the folder's copy read just now. The record
   is the browser's *now*, not as it was when the row was written: three quick
   edits deliver the last, and an edit then a deletion delivers the deletion.

   Where the folder's copy is still the row's base, nobody else wrote and ours
   goes in as it is. Where it is not, the two are merged — and the merge is
   written to both sides, so the folder and this browser agree again. */
async function reconcile(row: Waiting): Promise<{ landed: boolean; wrote: boolean; met?: Met }> {
  const { kind, record } = row;
  const mine = (await oneOf(kind, record)) ?? null;
  if (!isStore()) { await paid(row, mine); return { landed: true, wrote: false }; }
  const theirs = await readOne(kind, record);
  if (isBarred()) return { landed: false, wrote: false };
  const { result, what } = decide(row, mine, theirs);
  let landed = true, wrote = false;
  if (result === null) { if (theirs) { landed = await unfile(kind, record); wrote = true; } }
  else if (!theirs || !equal(result, theirs)) { landed = await file(kind, result); wrote = true; }
  if (!landed) return { landed, wrote: false };
  if (!equal(result, mine) && await takeOver(kind, record, mine, result)) {
    changed.touched();
    if (!what) tell({ kind, record, name: nameOf(result) });
  }
  await paid(row, result);
  return { landed, wrote, met: what ? { kind, record, name: nameOf(result ?? mine ?? theirs), what } : undefined };
}

function decide(row: Waiting, mine: Filed | null, theirs: Filed | null): { result: Filed | null; what?: Met["what"] } {
  const base = row.base;
  /* A row from before ADR 006 knows no base: the later stamp wins the whole
     record, which is the rule those rows were written under. */
  if (base === undefined) {
    if (!row.gone && !mine) return { result: theirs };
    const newer = !!theirs && theirs.updatedAt > (row.gone ? row.at : mine!.updatedAt);
    return newer ? { result: theirs, what: "both" } : { result: mine };
  }
  if ((theirs?.updatedAt ?? null) === (base?.updatedAt ?? null)) return { result: mine };
  if (!mine && !theirs) return { result: null };
  /* An edit outlives a deletion, from either side: one that stays by mistake is
     deleted again in two clicks, one gone by mistake is gone. */
  if (!mine) return { result: theirs, what: "kept" };
  if (!theirs) return { result: mine, what: "back" };
  const { merged, clashed } = merge3(base ?? ({} as Filed), mine, theirs, mine.updatedAt >= theirs.updatedAt);
  return {
    result: { ...merged, updatedAt: Math.max(Date.now(), mine.updatedAt + 1, theirs.updatedAt + 1) },
    what: clashed.length ? "both" : undefined,
  };
}

/* The merge into this browser — unless somebody here changed the record again
   while the folder was being read, in which case that change has a row of its
   own and its own delivery merges it. */
async function takeOver(kind: Kind, record: string, expected: Filed | null, result: Filed | null): Promise<boolean> {
  const writing = (await db()).transaction(STORE[kind] as never, "readwrite");
  const store = writing.objectStore(STORE[kind] as never);
  const now = await store.get(record as never) as Filed | undefined;
  const still = (now?.updatedAt ?? null) === (expected?.updatedAt ?? null);
  if (still) await (result ? store.put(result as never) : store.delete(record as never));
  await writing.done;
  return still;
}

/* The row is paid only if it is still the one read before the record — an edit
   made meanwhile left a newer row, and its own delivery pays that. That row's
   base moves on to what was just written, because that is what the folder now
   holds. */
async function paid(row: Waiting, written: Filed | null): Promise<void> {
  const writing = (await db()).transaction("waiting", "readwrite");
  const now = await writing.store.get(row.id);
  if (now?.at === row.at) await writing.store.delete(row.id);
  else if (now && now.base !== undefined) await writing.store.put({ ...now, base: written });
  await writing.done;
}

/* What a batch owes the folder afterwards, which is either nothing or a row. The
   funnels owe first and deliver after (`owe`); a batch pushes a whole kind and
   owes it only where that did not land. Either way there is no edit anywhere in
   the product that can reach IndexedDB without the folder either having it or
   being owed it. */
async function settled(kind: Kind, record: string, gone: boolean, landed: boolean): Promise<void> {
  const database = await db();
  if (landed) await database.delete("waiting", `${kind}/${record}`);
  else await database.put("waiting", { id: `${kind}/${record}`, kind, record, gone, at: Date.now() });
}

/** What the folder is still owed, oldest first. Empty is the ordinary case. */
export const owing = async (): Promise<Waiting[]> =>
  (await (await db()).getAll("waiting")).sort((a, b) => a.at - b.at);
export const owed = async (): Promise<number> => (await db()).count("waiting");

/* A stretch of days is what was stored for them plus what the rules put there.

   The stored ones come first and win: an appointment that carries a series is an
   occurrence somebody edited, and it stands in for the day the rule would have
   drawn. Everything else is arithmetic over a handful of days, which is nothing.

   A week is the one the board draws; the announcement asks for a longer stretch,
   because the one thing it says about a day that is not on screen is that we
   will not be here. */
export async function between(from: string, to: string): Promise<Appointment[]> {
  const database = await db();
  const stored = await database.getAllFromIndex("appointments", "date", IDBKeyRange.bound(from, to));
  const instead = new Set(stored.filter(item => item.series).map(item => `${item.series}@${item.date}`));
  const derived = (await database.getAll("series")).flatMap(series => expand(series, from, to));
  return [...stored, ...derived.filter(item => !instead.has(item.id))]
    .sort((a, b) => a.date.localeCompare(b.date));
}
export const week = (monday: Date): Promise<Appointment[]> => between(iso(monday), iso(addDays(monday, 6)));

/** The first day inside a stretch that the household spends somewhere else. */
/* Asked of the store rather than worked out from a week, because the day the
   announcement is about is usually not on the board at all. How far ahead to
   look is the announcement's rule and is handed in; which days are away days is
   this file's, and it is the same merge as any other range — a rule's days
   included, an edited day standing in for the one it replaced, and a deleted one
   gone. */
export async function awayAhead(from: string, to: string): Promise<string | undefined> {
  if (to < from) return undefined;
  return (await between(from, to)).filter(notAtHome).map(item => item.date).sort()[0];
}
const dayBefore = (date: string) => iso(addDays(new Date(`${date}T00:00`), -1));
const shapeOf = ({ id: _id, date: _date, series: _series, chosen: _chosen, updatedAt: _at, ...rest }: Appointment): Shape => rest;
const overridesOf = async (series: string) => (await db()).getAllFromIndex("appointments", "series", series);
/** Take a date out of a rule, so the day the rule covered stops appearing. */
async function skip(series: string, date: string): Promise<void> {
  const record = await (await db()).get("series", series);
  if (!record || record.skipped.includes(date)) return;
  await keep("series", { ...record, skipped: [...record.skipped, date], updatedAt: Date.now() });
}
export const allPeople = async () => (await db()).getAll("people");
const allAppointments = async () => (await db()).getAll("appointments");
/** Mirror what a batch left behind. Cheap where no folder is connected. */
const mirror = async (...kinds: ("termine" | "serien")[]) => {
  /* A delivery still on its way would land in the middle of the push. ADR 005. */
  await delivered();
  for (const kind of kinds) {
    const landed = await pushKind(kind, kind === "termine" ? await allAppointments() : await allSeries());
    /* The whole kind rather than the records it touched: a batch removes files as
       well as writing them, and what to remove is the difference against a folder
       that is not there to be asked. Redoing it whole once the folder is back is
       the same work `pushKind` does anyway. */
    await settled(kind, "*", false, landed);
  }
};
export const allSeries = async () => (await db()).getAll("series");
/** A batch in the order it runs: the days somebody changed, and the days the rule
    still governs on its own. */
export async function inSeries(id: string): Promise<Appointment[]> {
  const record = await (await db()).get("series", id);
  if (!record) return [];
  const changed = await overridesOf(id);
  const instead = new Set(changed.map(item => item.date));
  return [...changed, ...expand(record, record.from, record.until).filter(item => !instead.has(item.date))]
    .sort((a, b) => a.date.localeCompare(b.date));
}

/* Editing one day of a batch is what makes that day concrete: it stops being
   arithmetic and becomes a record, which is exactly what happened to it.

   Moving it is the one edit that also concerns two other days. A stored day of a
   batch stands in for the occurrence on its *own* date — that is all `between`
   knows about it — so a day moved from Monday to Tuesday left Monday's occurrence
   standing where it was, the appointment drawn twice, and hid Tuesday's own
   occurrence instead of Monday's. Where the day came from is read before it is
   overwritten: from the handle for a derived day, from the stored record for one
   edited before. */
export async function put(appointment: Appointment): Promise<void> {
  const record = isDerived(appointment.id) ? { ...appointment, id: uuid() } : appointment;
  const was = isDerived(appointment.id) ? cameFrom(appointment.id).date
    : (await (await db()).get("appointments", appointment.id))?.date;
  if (record.series && was && was !== record.date) await moving(record.series, record.id, was, record.date);
  await keep("appointments", { ...record, updatedAt: Date.now() }, isDerived(appointment.id) ? undefined : appointment.updatedAt);
}

/* What a move owes the batch, both ends of it.

   The day it leaves is taken out of the rule, exactly as a deletion takes it
   out: otherwise the rule draws it again, and a stored record that moved away is
   no longer there to stand in for it. Only where the rule covers that day — a
   day already moved off the pattern once has nothing to leave behind.

   The day it arrives on may be one the rule draws as well — Monday's Kita moved
   onto the Tuesday that has its own. That occurrence is written down as a record
   of its own before the moved one lands beside it, so that it is a record
   standing in for its day like any other, and the moved one hides nothing. Two
   appointments of one batch on one day is what was asked for; one of them
   vanishing is not. */
async function moving(series: string, id: string, from: string, to: string): Promise<void> {
  const record = await (await db()).get("series", series);
  if (!record) return;
  if (expand(record, from, from).length) await skip(series, from);
  const [arriving] = expand(record, to, to);
  const there = (await overridesOf(series)).some(item => item.date === to && item.id !== id);
  if (arriving && !there) await keep("appointments", { ...arriving, id: uuid(), updatedAt: Date.now() });
}

/* Deleting one day of a batch takes that date out of the rule — and does so for a
   day that had been edited too. Dropping the record alone would let the rule draw
   the day again, which reads as a deletion that did not happen. */
export async function remove(id: string): Promise<void> {
  if (isDerived(id)) { const { series, date } = cameFrom(id); return skip(series, date); }
  const appointment = await (await db()).get("appointments", id);
  await dropRecord("appointments", id);
  if (appointment?.series) await skip(appointment.series, appointment.date);
}

/* Where a folder is the store, the folder is the truth: on start it is read and
   the browser's copy is replaced wholesale. A replace needs no reconciliation and
   no tombstones — it is not a merge — which is the whole reason two-way sync is
   not being attempted.

   But it only replaces a folder that has finished becoming the store. A folder
   halfway through adoption, or one that was picked by mistake, holds fewer
   records than the browser does, and reading that back is indistinguishable from
   "everything was deleted elsewhere". It is not the same thing, and guessing cost
   somebody their calendar once. So the marker decides, and its absence means the
   folder is not read. See sicherung's adr/0001. */
export async function pullFromFolder(): Promise<boolean> {
  if (!isStore() || !(await adopted())) return false;
  /* What is owed goes first, and this is the one place that cannot be forgotten:
     `pull` replaces these four stores with what the folder holds, so a record the
     folder has never been told about is a record this line is about to delete.
     That is how a week planned on a laptop away from the house disappeared. */
  await syncing(async () => { await settleUp(); await pull(); });
  return true;
}

/* The time between drawing the mirror and knowing it is the folder's. ADR 004.

   One sync at a time, and every route to one comes through `pullFromFolder` —
   the boot, the poll, coming home, the permission click — so it is said here
   and nowhere else. Nothing waits on it any more: on a share that answers
   slowly a sync took minutes, and the funnels waiting for it made the calendar
   unusable for all of them. `pull` keeps what the folder is owed instead, which
   is what the waiting was protecting. */
let sync: Promise<void> | null = null;
const syncWatchers = new Set<(busy: boolean) => void>();
/** Hear when a sync starts and ends. Returns the way to stop hearing it. */
export const onSyncing = (watch: (busy: boolean) => void) => {
  syncWatchers.add(watch);
  return () => { syncWatchers.delete(watch); };
};
async function syncing(work: () => Promise<void>): Promise<void> {
  while (sync) await sync.catch(() => undefined);
  const tell = (busy: boolean) => { for (const watch of syncWatchers) watch(busy); };
  tell(true);
  sync = work().finally(() => { sync = null; tell(false); });
  await sync;
}

/** Which store each kind of record lives in. The mirror of `KIND`. */
const STORE = { termine: "appointments", karten: "cards", personen: "people", serien: "series", einstellungen: "settings" } as const;
const ofKind = async (kind: Kind) => (await db()).getAll(STORE[kind] as never) as Promise<Filed[]>;
const oneOf = async (kind: Kind, id: string) => (await db()).get(STORE[kind] as never, id as never) as Promise<Filed | undefined>;

/**
 * What was planned while the folder was away, written now that it is back.
 *
 * The folder is the truth and this browser is its mirror — which is exactly why
 * an edit made with the folder out of reach cannot simply sit here: the next read
 * of the truth would erase it. So every such edit left a row behind, and this is
 * where the rows are paid.
 *
 * **Newer wins, and the folder is asked which is newer.** Where somebody else
 * changed the same record after we did, ours is not written: it is handed back as
 * a clash, and the `pull` that follows brings their version in. A household with
 * one laptop will never see one; a household with two might, and a board that
 * silently overwrote the other person's Tuesday would be worse than one that says
 * so. Nothing is overwritten quietly in either direction.
 *
 * Stops at the first thing that will not land rather than running to the end: the
 * folder has gone away again mid-settle, and the rows that are left are still
 * owed. It is safe to call at any time and does nothing where nothing is owed.
 */
export async function settleUp(): Promise<{ sent: number; clashed: Waiting[] }> {
  const clashed: Waiting[] = [];
  let sent = 0;
  /* Our own deliveries first: a row they are about to pay is not one to pay
     twice, and the read that follows a settling must find them there. ADR 005. */
  await delivered();
  if (!isStore() || isBarred() || !(await adopted())) return { sent, clashed };
  const database = await db();
  /* Whole kinds first. One of them carries every record under it, so a kind that
     goes through settles its own singles as well and they need no second pass. */
  for (const row of (await owing()).filter(item => item.record === "*")) {
    if (!(await pushKind(row.kind, await ofKind(row.kind)))) return { sent, clashed };
    for (const other of await owing()) if (other.kind === row.kind) await database.delete("waiting", other.id);
    sent += 1;
  }
  /* One row at a time, each against the folder's copy of its record, through
     the same meeting a delivery goes through (ADR 006). Where somebody else's
     change was there first the two are merged, and the person is told where
     something of either had to give way. */
  for (const row of await owing()) {
    /* A row that throws stays owed, and the rest are paid and the folder read
       all the same. One record the folder would not take — the settings under a
       key it refuses, on 2026-12-13 — used to throw out of here, and with it
       out of every sync: the board stopped hearing of anybody's change. */
    let outcome: Awaited<ReturnType<typeof reconcile>>;
    try { outcome = await reconcile(row); }
    catch (error) { console.warn(`Wochenwerk: ${row.id} konnte nicht in den Ordner`, error); continue; }
    const { landed, wrote, met } = outcome;
    if (!landed) return { sent, clashed };
    if (met) { clashed.push(row); tell(met); } else if (wrote) sent += 1;
  }
  return { sent, clashed };
}
/* What `pull` replaced, by `kind/id@updatedAt`, for as long as this tab is open:
   the version a sheet opened before the pull was showing, which a save from that
   sheet is merged from. ADR 006. */
const superseded = new Map<string, Filed>();

/* How often the folder is read whole even where the journals say nothing
   changed: a change no journal mentions — a build from before the journals, a
   file put back by hand, a sync client catching up — reaches the mirror at the
   latest after this. Counted from the tab's start, so opening the calendar does
   not cost a whole read where a cursor is kept; in the background either way, so
   on the share its seconds are spent where nobody waits. sicherung's adr/0002. */
const WHOLE_EVERY = 15 * 60_000;
let wholeAt = Date.now();

/* Bring the mirror up to what the folder holds. Usually that is the handful of
   records the journals name, read one by one; where they cannot say — no cursor
   yet, a journal that no longer reaches back, or the quarter hour is up — every
   record, as it was before there were journals. */
async function pull(): Promise<void> {
  const whole = Date.now() - wholeAt > WHOLE_EVERY;
  const seen = await look(whole ? null : (await (await db()).get("cursor", "folder")) ?? null);
  if (isBarred()) return;
  if (whole || seen.full) {
    await pullWhole(seen.cursor);
    if (!isBarred()) wholeAt = Date.now();
    return;
  }
  const coming: { kind: Kind; id: string; record: Filed | null }[] = [];
  for (const change of seen.changes) {
    if (!(KINDS as readonly string[]).includes(change.kind)) continue;
    const kind = change.kind as Kind;
    coming.push({ kind, id: change.id, record: change.what === "went" ? null : await readOne(kind, change.id) });
    if (isBarred()) return;
  }
  await replace(coming, seen.cursor);
}

/* The changed records into the mirror, with the cursor that says they are in —
   one transaction, so the two never disagree. A record the folder is still owed
   keeps its local copy, exactly as in the whole read below. */
async function replace(coming: { kind: Kind; id: string; record: Filed | null }[], cursor: Cursor): Promise<void> {
  const writing = (await db()).transaction(["appointments", "cards", "people", "series", "settings", "waiting", "cursor"], "readwrite");
  const owed = new Set(await writing.objectStore("waiting").getAllKeys());
  for (const { kind, id, record } of coming) {
    if (owed.has(`${kind}/*`) || owed.has(`${kind}/${id}`)) continue;
    const store = writing.objectStore(STORE[kind] as never);
    const old = await store.get(id as never) as Filed | undefined;
    if (old && old.updatedAt !== record?.updatedAt) superseded.set(`${kind}/${id}@${old.updatedAt}`, old);
    await (record ? store.put(record as never) : store.delete(id as never));
  }
  await writing.objectStore("cursor").put(cursor, "folder");
  await writing.done;
}

/* Every record, replacing the mirror. The cursor was taken before the read, so
   whatever was written during it is named again by the next look, and reading
   it twice is harmless. */
async function pullWhole(cursor: Cursor): Promise<void> {
  const database = await db();
  const [appointments, cards, people, series, household] = await Promise.all([
    readKind<Appointment>("termine"), readKind<Card>("karten"),
    readKind<Person>("personen"), readKind<Series>("serien"), readKind<Household>("einstellungen"),
  ]);
  if (isBarred()) return;
  const coming: Record<Kind, Filed[]> = { termine: appointments, karten: cards, personen: people, serien: series, einstellungen: household };
  for (const kind of KINDS) {
    const now = new Map(coming[kind].map(record => [record.id, record.updatedAt]));
    for (const old of await ofKind(kind)) {
      if (now.get(old.id) !== old.updatedAt) superseded.set(`${kind}/${old.id}@${old.updatedAt}`, old);
    }
  }
  /* The folder is the truth, except where it is still owed something: a change
     made here while the folder was being read — which can take minutes on a
     share that answers slowly — has a row, and the folder's older copy must not
     go over it. Its delivery meets the folder's copy afterwards (ADR 006). One
     transaction with the rows, so no change can slip in between the asking and
     the replacing. */
  const writing = database.transaction(["appointments", "cards", "people", "series", "settings", "waiting", "cursor"], "readwrite");
  const owed = new Set(await writing.objectStore("waiting").getAllKeys());
  for (const kind of KINDS) {
    if (owed.has(`${kind}/*`)) continue;
    const store = writing.objectStore(STORE[kind] as never);
    const ours = (id: string) => owed.has(`${kind}/${id}`);
    const kept: Filed[] = [];
    for (const key of owed) {
      if (!key.startsWith(`${kind}/`)) continue;
      const here = await store.get(key.slice(kind.length + 1) as never) as Filed | undefined;
      if (here) kept.push(here);
    }
    await store.clear();
    for (const record of coming[kind]) if (!ours(record.id)) await store.put(record as never);
    for (const record of kept) await store.put(record as never);
  }
  await writing.objectStore("cursor").put(cursor, "folder");
  await writing.done;
}

/* Connecting a folder for the first time is the migration with a before and an
   after. A folder that is already a store replaces what this browser holds; one
   that is not adopts what this browser holds, and the package writes everything,
   checks it landed and only then marks it. Which happened is reported rather than
   assumed — the three are not interchangeable and somebody is entitled to know
   which one they got. */
export async function adoptFolder(): Promise<"pushed" | "pulled" | "incomplete"> {
  carried = 0;
  await delivered();
  if (await adopted()) {
    /* Everything this browser holds that the folder has never heard of goes over
       first. Without this line the read below was a deletion: on 2026-09-21 a
       household connected a folder that was already a store, and two cards made
       and two cards deleted that morning went with it — the deletions came back,
       the additions did not, and nothing anywhere had said what the click meant.

       It is not the two-way sync ADR 002 rules out, and the distinction is the
       moment rather than the mechanism. An ordinary `pull` replaces, and must:
       the folder is the truth and a record gone from it is gone. But at the first
       connection there is no shared history to read a missing record against —
       every record here is simply one the folder has not been told about, the
       same shape `importAll` has always had, and the same answer: add, never
       overwrite. A record the folder already knows stays the folder's. */
    carried = await carryOver();
    await pullFromFolder();
    return "pulled";
  }
  const went = await adopt(await everything());
  if (!went.adopted) return went.reason === "already" ? "pulled" : "incomplete";
  return "pushed";
}

/* How many records the last adoption carried into the folder. Read by whoever
   says so out loud: the panel that calls `adoptFolder` is the package's and
   answers in three fixed words, none of which is about this. */
let carried = 0;
/* Read once and cleared, so a second `changed()` from the same panel cannot say
   it twice — the panel calls that callback for more than one kind of act. */
export const carriedOver = () => { const many = carried; carried = 0; return many; };

async function carryOver(): Promise<number> {
  let sent = 0;
  for (const kind of KINDS) {
    const there = await stamps(kind);
    for (const record of await ofKind(kind)) {
      if (there.has(record.id)) continue;
      if (await file(kind, record)) sent += 1;
    }
  }
  return sent;
}

/** Everything this browser holds, by the name the folder files it under. */
const everything = async () => ({
  termine: await allAppointments(), serien: await allSeries(),
  karten: await allCards(), personen: await allPeople(),
  einstellungen: await ofKind("einstellungen"),
});

/* A snapshot in a file.
 *
 * Not a second store and not a substitute for one: a folder is where the work
 * lives, and this is what survives a mistake the folder would faithfully carry
 * everywhere within seconds. It ages, which is the point — it is the state of an
 * afternoon, kept.
 *
 * What is in it is what a household made: the appointments, the rules behind
 * them, the cards and the people. What is not in it is this device's setup. A
 * speech key belongs to a machine and not to a calendar, and a file people send
 * each other is the last place for one. */
export const BACKUP = "wochenwerk";
export type Backup = { [BACKUP]: number; at: number; termine: Appointment[]; serien: Series[];
  karten: Card[]; personen: Person[] };

export async function exportAll(): Promise<Backup> {
  const [termine, serien, karten, personen] = await Promise.all([
    allAppointments(), allSeries(), allCards(), allPeople(),
  ]);
  return { [BACKUP]: 1, at: Date.now(), termine, serien, karten, personen };
}

export const isBackup = (data: unknown): data is Backup =>
  !!data && typeof data === "object" && typeof (data as Backup)[BACKUP] === "number";

/* Reading one adds and never overwrites — the rule the family's other products
   already follow, and the only one that is safe without asking a question per
   record. Somebody restoring into an empty calendar gets all of it back; somebody
   reading a file into a calendar they have kept working in gets what was missing
   and keeps what they wrote. */
export async function importAll(backup: Backup): Promise<number> {
  const database = await db();
  const have = {
    termine: new Set((await allAppointments()).map(item => item.id)),
    serien: new Set((await allSeries()).map(item => item.id)),
    karten: new Set((await allCards()).map(item => item.id)),
    personen: new Set((await allPeople()).map(item => item.id)),
  };
  const store = { termine: "appointments", serien: "series", karten: "cards", personen: "people" } as const;
  let added = 0;
  /* The four kinds a household made. A backup holds no settings, see `Backup`. */
  for (const kind of ["termine", "karten", "personen", "serien"] as const) {
    const coming = (backup[kind] ?? []).filter(record => record?.id && !have[kind].has(record.id));
    if (!coming.length) continue;
    const writing = database.transaction(store[kind], "readwrite");
    await Promise.all([...coming.map(record => writing.store.put(record as never)), writing.done]);
    added += coming.length;
  }
  await mirror("termine", "serien");
  /* Through `settled`, like every other write: an import while the folder is out
     of reach is still owed to it. */
  await settled("karten", "*", false, await pushKind("karten", await allCards()));
  await settled("personen", "*", false, await pushKind("personen", await allPeople()));
  /* This and the two emptyings below write around `keep` and `dropRecord`, so
     they say it themselves — once, at the end, because a backup taken halfway
     through would hold half of it. Without this a restore or an emptied calendar was
     the one change the standing backup never heard of. */
  changed.touched();
  return added;
}

/**
 * How far a deletion would reach.
 *
 * Three answers rather than a boolean, because the sentence differs in each.
 * With a folder as the store this removes the files, so it removes them on every
 * device the household has — and with the folder out of reach it would empty
 * this browser while the folder kept everything and handed it back on the next
 * start, which is a delete that undoes itself. That one is refused.
 */
export function wipeReaches(): "browser" | "folder" | "unreachable" {
  if (!isStore()) return "browser";
  return isBarred() ? "unreachable" : "folder";
}

/** What is about to go, so the asking can count it. */
export async function countAll(): Promise<{ termine: number; karten: number; personen: number }> {
  const [termine, karten, personen] = await Promise.all([
    allAppointments(), allCards(), allPeople(),
  ]);
  return { termine: termine.length, karten: karten.length, personen: personen.length };
}

/** Everything: the calendar, the cards and the people. Nothing is left behind. */
export async function clearAll(): Promise<void> {
  const database = await db();
  await Promise.all([
    database.clear("appointments"), database.clear("series"),
    database.clear("cards"), database.clear("people"),
    /* An emptied mirror starts its reading of the folder over, whole. */
    database.clear("cursor"),
  ]);
  await mirror("termine", "serien");
  /* Through `settled` like every other write: emptying a calendar while the folder
     is out of reach is still something the folder has to be told, and the two
     kinds that have no batch of their own would otherwise be the one hole left. */
  await settled("karten", "*", false, await pushKind("karten", []));
  await settled("personen", "*", false, await pushKind("personen", []));
  changed.touched();
}
/* One household, so one record, under a constant key. A settings store keyed by
   anything else would be a store of settings, which is how a second answer to the
   same preference gets written and then read by whichever half asks first. */
/* A UUID, because it is also the name of its file in the folder, and the folder
   files only UUIDs (ADR 008). Fixed, so every device files the one record. The
   key it had before it was filed, which version 12 moves it from, is `BEFORE`. */
const ONLY = HOUSEHOLD;
const BEFORE = "household";
export async function settings(): Promise<Settings> {
  const { id: _, updatedAt: _at, ...saved } = (await (await db()).get("settings", ONLY)) ?? { id: ONLY, updatedAt: 0 };
  return saved;
}
/** Merge, never replace: two panels write different halves of the one record. */
/* Through `keep`, like a card or a person: the folder is owed it, and another
   device's change to a different setting is merged rather than overwritten
   (ADR 006, ADR 008). */
export async function saveSettings(change: Partial<Settings>): Promise<Settings> {
  const next = { ...(await settings()), ...change };
  await keep("settings", { ...next, id: ONLY, updatedAt: Date.now() });
  return next;
}
/** The voice the whole calendar speaks in — a stimmquelle voice id. */
export const saveVoice = async (voice: string) => { await saveSettings({ voice }); };

/*
 * The Azure Speech key, and what keeping it here means.
 *
 * It goes to Microsoft and to nobody else. The request for a voice goes from the
 * tab straight to Microsoft and the audio comes straight back; nothing passes
 * through a server of ours, because there is not one. What is stored is what
 * somebody typed into their own browser on their own machine — and, where the
 * household chose a folder, it is filed there with the other settings, so that
 * the board on the wall has it without anybody typing it there (ADR 008). The
 * folder is the household's own; the Datenschutz says so.
 *
 * That is safe *because* of who typed it. A key baked into a build would not
 * be: a page served to anyone else hands its key to everyone who opens it, and
 * nothing in the page can tell the two apart. stimmquelle's CONTRACT.md §8 is
 * the reasoning, and it is why there is a field to type into rather than a
 * constant in this repository.
 *
 * Forgetting it writes `undefined` rather than deleting a property, because the
 * record is merged and not replaced: absent and undefined read the same to
 * everything that asks, and only a merge can say "gone".
 */
export const saveAzure = async (azure: Settings["azure"]) => { await saveSettings({ azure }); };

export const putPerson = async (person: Person) => { await keep("people", { ...person, updatedAt: Date.now() }, person.updatedAt); };
export const removePerson = (id: string) => dropRecord("people", id);
export const allCards = async () => (await db()).getAll("cards");
export const putCard = async (card: Card) => { await keep("cards", { ...card, updatedAt: Date.now() }, card.updatedAt); };
export const removeCard = (id: string) => dropRecord("cards", id);

/* Setting a birthday writes the appointments it produces — a century of all-day
   entries carrying that person, and nothing else. Changing it replaces the batch. */
export async function setBirthday(person: Person, birthday: string | undefined): Promise<void> {
  if (person.birthdaySeries) await dropSeries(person.birthdaySeries);
  if (!birthday) return void putPerson({ ...person, birthday: undefined, birthdaySeries: undefined });
  const until = `${Number(birthday.slice(0, 4)) + 100}${birthday.slice(4)}`;
  const series = await createSeries({ kind: "yearly" }, birthday, until,
    { symbols: [], options: [], people: [person.id], showPeople: true });
  await putPerson({ ...person, birthday, birthdaySeries: series });
}

/* Creating a series writes the rule and nothing else. What used to be three
   thousand records is one, and the days it covers are worked out when they are
   read. */
export async function createSeries(pattern: Pattern, from: string, until: string, shape: Shape, times: Times = {}): Promise<string> {
  const id = uuid(), now = Date.now();
  await keep("series", { id, pattern, from, until, shape: untimed(shape, times), skipped: [], allDay: !shape.start || timed(times),
    ...ownTimes(times), createdAt: now, updatedAt: now });
  return id;
}

/* A stretch's two times, where it has them (ADR 007). They are the stretch's and
   not its days', so a shape written with them carries no time of its own: the
   days are all-day, and `expand` gives the first and the last their edge. */
export type Times = { arrives?: string; leaves?: string };
const timed = (times: Times) => !!(times.arrives || times.leaves);
const ownTimes = (times: Times): Times => Object.fromEntries(Object.entries(times).filter(([, value]) => value)) as Times;
const untimed = (shape: Shape, times: Times): Shape => {
  if (!timed(times)) return shape;
  const { start: _start, end: _end, part: _part, ...rest } = shape;
  return rest;
};

/* Turning an appointment that already exists into a batch keeps the record rather
   than dissolving it: its id is what the week on screen already holds, and a choice
   resolved on it stays resolved — so it stays stored, standing in for its own day.

   A pattern that does not fall on this appointment's own weekday leaves it behind:
   what was asked for is the batch, not the batch and the appointment. */
export async function seriesFrom(appointment: Appointment, pattern: Pattern, until: string, times: Times = {}): Promise<string> {
  const id = uuid(), now = Date.now();
  const stop = until < appointment.date ? appointment.date : until;
  const covered = occurrences(pattern, appointment.date, appointment.date).length > 0;
  await keep("series", { id, pattern, from: appointment.date, until: stop, shape: untimed(shapeOf(appointment), times),
    skipped: [], allDay: !appointment.start || timed(times), ...ownTimes(times), createdAt: now, updatedAt: now });
  /* The record stays as the first day — with times, the first day of a stretch,
     which is the evening it arrives and not the hour it was planned as. */
  const first = timed(times) ? { ...appointment, ...edgesOn(appointment.date, appointment.date, stop, times.arrives, times.leaves) } : appointment;
  if (covered) await keep("appointments", { ...first, series: id, updatedAt: now });
  else await dropRecord("appointments", appointment.id);
  return id;
}

/** How many of a series a reach would touch, so the person is told before it happens. */
export async function reachOf(series: string, from?: string): Promise<Appointment[]> {
  const all = await inSeries(series);
  return from ? all.filter(appointment => appointment.date >= from) : all;
}
/* Removing a batch, or the tail of one, is a change to the rule and not a sweep
   over its days. Where it is cut, the rule stops there and the days before it stay
   exactly as they were — which is the same promise the old sweep made and had to
   spend thousands of deletes keeping. */
export async function dropSeries(series: string, from?: string): Promise<number> {
  const record = await (await db()).get("series", series);
  if (!record) return 0;
  const touched = await reachOf(series, from);
  for (const appointment of await overridesOf(series)) {
    if (!from || appointment.date >= from) await dropRecord("appointments", appointment.id);
  }
  if (!from || from <= record.from) await dropRecord("series", series);
  else await keep("series", { ...withoutTime(record, "leaves"), until: dayBefore(from),
    skipped: record.skipped.filter(date => date < from), updatedAt: Date.now() });
  return touched.length;
}
/* Reshaping a batch — a new rule, a new end, or both — is one piece of arithmetic
   either way: which days the rule now covers, which records already sit on them,
   and what the difference costs. It is asked for first and applied second, so the
   count can be put in front of somebody before anything is written.

   Nothing before `from` is looked at, let alone rewritten. What the board showed in
   September is what was planned in September, and a rule changed in October does
   not reach back for it. */
export type Reshape = { adding: string[]; dropping: Appointment[];
  /** Which batch governs the changed stretch afterwards — a cut leaves a new one. */
  series: string };

export async function reshapeOf(series: string, pattern: Pattern, from: string, until: string): Promise<Reshape> {
  const ahead = (await inSeries(series)).filter(appointment => appointment.date >= from);
  const wanted = new Set(occurrences(pattern, from, until < from ? from : until));
  const have = new Set(ahead.map(appointment => appointment.date));
  /* A day somebody deleted is not one the new rule adds: it stays deleted, and
     counting it would announce an appointment that is not going to appear. */
  const deleted = new Set((await (await db()).get("series", series))?.skipped ?? []);
  return {
    adding: [...wanted].filter(date => !have.has(date) && !deleted.has(date)),
    dropping: ahead.filter(appointment => !wanted.has(appointment.date)),
    series,
  };
}

/* Apply one — the rule, and only the rule. What a batch looks like is changed one
   step further down by `editSeries`, and the days a widened rule adds look like the
   batch they joined, because that is now the one place a batch's shape lives.

   A change that starts partway through splits the batch: the old record keeps the
   stretch it already governed and the new rule gets a record of its own. That is
   what "ab hier" has always meant, and it is now what is stored — one cut instead
   of rewriting every day after it. The days before the cut are not looked at, so
   what the board showed in September stays what was planned in September. */
export async function repattern(series: string, pattern: Pattern, from: string, until: string): Promise<Reshape> {
  const record = await (await db()).get("series", series);
  if (!record) return { adding: [], dropping: [], series };
  const stop = until < from ? from : until;
  const change = await reshapeOf(series, pattern, from, stop);
  const now = Date.now();
  /* A day that survives the new rule keeps its edits; a day the rule no longer
     covers loses the record that stood in for it. */
  for (const appointment of change.dropping) if (!isDerived(appointment.id)) await dropRecord("appointments", appointment.id);

  if (from <= record.from) {
    await keep("series", { ...record, pattern, from, until: stop,
      skipped: record.skipped.filter(date => date >= from && date <= stop), updatedAt: now });
    return change;
  }
  await keep("series", { ...withoutTime(record, "leaves"), until: dayBefore(from), skipped: record.skipped.filter(date => date < from), updatedAt: now });
  const id = uuid();
  /* The days deleted after the cut go with the half that now covers them, as
     they do in the branch above and in `editSeries`. A new half that started
     with none drew every one of them again — a Kita day that fell away came
     back the moment somebody added a Friday. */
  await keep("series", { ...withoutTime(record, "arrives"), id, pattern, from, until: stop,
    skipped: record.skipped.filter(date => date >= from && date <= stop), createdAt: now, updatedAt: now });
  for (const appointment of await overridesOf(series)) {
    if (appointment.date >= from) await keep("appointments", { ...appointment, series: id, updatedAt: now });
  }
  return { ...change, series: id };
}

/* Changing what a batch looks like changes the rule, and the days that had been
   edited along with it — they are part of the batch, and a batch that changed
   shape everywhere except on the days somebody touched would be a strange thing to
   look at. From a date, the batch splits, exactly as a new rule does. */
export async function editSeries(series: string, change: Partial<Appointment>, from?: string,
  /* Days somebody gave something of their own that this change must leave as
     they are. They still move into the half the cut leaves, unchanged. */
  spare: (appointment: Appointment) => boolean = () => false): Promise<number> {
  const record = await (await db()).get("series", series);
  if (!record) return 0;
  const touched = await reachOf(series, from);
  const now = Date.now();
  const shape = { ...record.shape, ...shapeOf({ ...record.shape, ...change } as Appointment) };
  const target = !from || from <= record.from ? series : uuid();

  const allDay = !shape.start || timed(record);
  if (target === series) await keep("series", { ...record, shape, allDay, updatedAt: now });
  else {
    await keep("series", { ...withoutTime(record, "leaves"), until: dayBefore(from!), skipped: record.skipped.filter(date => date < from!), updatedAt: now });
    await keep("series", { id: target, pattern: record.pattern, from: from!, until: record.until, shape,
      skipped: record.skipped.filter(date => date >= from!), allDay, ...ownTimes({ leaves: record.leaves }), createdAt: now, updatedAt: now });
  }
  for (const appointment of await overridesOf(series)) {
    if (from && appointment.date < from) continue;
    if (spare(appointment)) {
      if (target !== series) await keep("appointments", { ...appointment, series: target, updatedAt: now });
      continue;
    }
    /* What was chosen belongs to the day it was chosen on, so a change over a batch
       never carries one across — `change` is written without it. It can still take
       one away, though: a card that is no longer offered is not an answer, and
       leaving it there would read as decided. */
    const chosen = appointment.chosen && change.options && !change.options.includes(appointment.chosen)
      ? undefined : appointment.chosen;
    await keep("appointments", { ...appointment, ...change, chosen, id: appointment.id,
      date: appointment.date, series: target, updatedAt: now });
  }
  return touched.length;
}

/* A cut leaves each half with the time that is still true of it (ADR 007): the
   half before the cut keeps the evening it began on and ends all day, because its
   new last day is not the day anybody leaves; the half after keeps the morning
   it ends on and begins all day. */
function withoutTime(record: Series, time: "arrives" | "leaves"): Series {
  const { [time]: _gone, ...rest } = record;
  return rest;
}

/* A stretch of days is changed as what it is: where it starts, where it stops,
   and at what time on each of those two days. Not through `repattern`, which
   reads a later start as „ab hier" and splits — right for a rule, and for four
   days at a grandmother's a second stretch nobody asked for.

   Asked first and applied second, like a reshape, so what falls away can be
   counted in front of somebody before it goes. */
export async function restretchOf(series: string, from: string, until: string): Promise<Appointment[]> {
  return (await inSeries(series)).filter(appointment => appointment.date < from || appointment.date > until);
}
export async function restretch(series: string, from: string, until: string, times: Times): Promise<void> {
  const record = await (await db()).get("series", series);
  if (!record) return;
  const stop = until < from ? from : until, now = Date.now();
  const { arrives: _arrives, leaves: _leaves, ...rest } = record;
  await keep("series", { ...rest, ...ownTimes(times), from, until: stop, shape: untimed(record.shape, times),
    skipped: record.skipped.filter(date => date >= from && date <= stop), updatedAt: now });
  /* The days somebody edited move with it: outside the stretch they are gone,
     inside it they take the edge their day now has — the evening that used to
     be the first is an ordinary day of the bar once the stretch starts earlier. */
  for (const appointment of await overridesOf(series)) {
    if (appointment.date < from || appointment.date > stop) { await dropRecord("appointments", appointment.id); continue; }
    const edges = edgesOn(appointment.date, from, stop, times.arrives, times.leaves);
    if (edges.start === appointment.start && edges.end === appointment.end && edges.part === appointment.part) continue;
    const { start: _start, end: _end, part: _part, ...day } = appointment;
    await keep("appointments", { ...day, ...Object.fromEntries(Object.entries(edges).filter(([, value]) => value)), updatedAt: now });
  }
}

/* The store stimmquelle's `remember` keeps spoken audio in. It owns the name —
   the §3 fingerprint over the text, the voice and the output settings — and this
   owns the lifetime, which is what that split is for: these bytes can always be
   made again, so a failing write is a slow board and never a lost recording. */
export const clips = {
  async get(id: string) { return (await (await db()).get("clips", id))?.wav; },
  async put(id: string, wav: Uint8Array) {
    try { await (await db()).put("clips", { id, wav }); }
    catch { /* A full quota costs the time to speak it again, and nothing else. */ }
  },
};
/** Forget every spoken clip. They come back on their own, one sentence at a time. */
export const forgetClips = async () => (await db()).clear("clips");
