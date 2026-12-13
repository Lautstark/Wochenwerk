import { Ablage, announceFolder, announcedFolder, stopAnnouncing, type Cursor } from "@lautstark/sicherung/ablage";
export type { Cursor };
import type { Appointment, Card, Household, Person, Series } from "./model.js";

/* The calendar in a folder, rather than only in this browser.
 *
 * A household keeps its week *either* in IndexedDB *or* in a folder it chose —
 * never in both as sources, so there is never a second truth to reconcile. Where
 * a folder is connected it is the truth and IndexedDB is a mirror of it: read
 * wholesale on start, written to on every edit, and served read-only while the
 * folder is out of reach. See ADR 002 and sicherung's adr/0001.
 *
 * Nothing here decides anything about a record. It moves records, and it says
 * which direction they went. */

/* `einstellungen` holds one record, the household's settings, so that a place
   typed into the calendar on a laptop reaches the board on the wall without
   anybody standing in front of it. It is filed and merged like any other record.
   ADR 008. */
export const KINDS = ["termine", "karten", "personen", "serien", "einstellungen"] as const;
export type Kind = (typeof KINDS)[number];
export type Filed = Appointment | Card | Person | Series | Household;

/* `files: []` — nothing here keeps a picture beside a record, and saying so
   spares every delete a listing of its whole folder, which on a share across
   the house was the seconds between pressing Löschen and the sheet closing. */
/* `journal`: every write is also noted in this browser's own journal, and a look
   reads the journals rather than every record (sicherung's adr/0002). On the
   household's share a look was 14 s and is now a few round trips. */
export const ablage = new Ablage({ app: "wochenwerk", kinds: KINDS, files: [], journal: true });
export const supported = Ablage.supported;

/** Whether the folder is the store rather than a copy of one. */
export const isStore = () => ablage.status.kind !== "off" && ablage.status.kind !== "unsupported";
/** Whether it is the store but currently out of reach. */
export const isStale = () => ablage.status.kind === "stale";
/** Whether the browser wants its permission for the folder confirmed again. */
/* Kept apart from `isStale` because the way back differs: a share that is gone
   comes back on its own and a timer notices, but `requestPermission` needs a
   click — a page that says "es wird nachgereicht, sobald er wieder da ist" over
   this state promises a healing that cannot happen. Whoever draws it offers
   `allow` instead. */
export const isAsking = () => ablage.status.kind === "needs-permission";
/** Whether a write would be refused: out of reach, or waiting for the click. */
/* Both, since sicherung v1.22.1. Until then a write to a folder waiting for its
   permission was tried, refused by the browser, and turned the folder `stale` —
   so `isStale` alone caught it one write late. The package now bars that write
   and answers `needs-permission` without trying, and `file` read every answer
   but `stale` and `failed` as landed: the edit was owed and nothing said so. */
export const isBarred = () => isStale() || isAsking();
/* What a write answered, read as whether it reached the folder. */
const landed = (status: { kind: string }) =>
  status.kind !== "stale" && status.kind !== "failed" && status.kind !== "needs-permission";

/* A write reaches the folder only where the folder is the store, and never while
   it is stale — a mirror that took writes nobody else can see would be the second
   source of truth this whole arrangement exists to avoid.

   Whether it landed is the answer, because that is the one thing the caller cannot
   work out afterwards. It used to be `void`: a folder out of reach swallowed the
   write, the record sat in IndexedDB alone, and nothing anywhere remembered that
   it still owed the folder a copy. A laptop carried out of the house came back
   with a week nobody else could see — and `pull` then wiped it, because the folder
   is the truth and the browser is its mirror. `true` where there is no folder at
   all: nothing is owed to something that was never chosen. */
export async function file(kind: Kind, record: Filed): Promise<boolean> {
  if (!isStore()) return true;
  if (isBarred()) return false;
  return landed(await ablage.write(kind, { ...record, updatedAt: record.updatedAt ?? Date.now() }));
}
export async function unfile(kind: Kind, id: string): Promise<boolean> {
  if (!isStore()) return true;
  if (isBarred()) return false;
  return landed(await ablage.remove(kind, id));
}

/** What the folder holds for a kind, by id: the stamp each record carries there. */
/* Which of two versions is the newer one is the whole of the reconciliation rule,
   and it is asked of the folder rather than remembered here — a stamp this browser
   wrote down is a stamp from before somebody else's edit. */
export const stamps = async (kind: Kind): Promise<Map<string, number>> =>
  new Map((await ablage.list(kind)).map(item => [item.id, item.updatedAt]));

/** One record as the folder holds it, or `null` where it holds none. */
/* What a delivery reads before it writes, so that a change somebody else saved
   meanwhile is merged rather than overwritten (ADR 006). `null` is also the
   answer for a folder that cannot be read; the caller asks `isStale` after.
   The shape number the folder writes into every file is not part of the record. */
export async function readOne(kind: Kind, id: string): Promise<Filed | null> {
  if (!isStore() || isBarred()) return null;
  const found = await ablage.read(kind, id) as (Filed & { v?: number }) | null;
  if (!found) return null;
  const { v: _shape, ...record } = found;
  return record as Filed;
}

/* Reaching for a folder that went away. It never prompts — the handle and its
   permission are both already held — so this is a thing a timer may do, which is
   what makes coming home enough on its own. A folder the package still believes in
   answers `idle` here even while the share is gone; the write that follows is what
   actually finds out, and it says so by going stale again. */
export const reconnect = () => ablage.restore();
/** One real read, so "back" is the folder's answer and not the permission's. */
/* `reconnect` answers from the handle and the browser's grant alone, and a pass
   with nothing owed used to write nothing either — so a share still gone was
   believed to be back, and the banner fell half a minute before the poll stood
   it up again. `list` says `stale` itself where the folder cannot be read,
   which is the point of calling it; `personen` because it is the smallest kind
   a household has. */
export const probe = async (): Promise<void> => { await ablage.list("personen").catch(() => undefined); };
/** Re-ask the browser for the folder. Must be called from a click. */
export const allow = () => ablage.confirm();

/* A batch — a series written, a reach deleted, a calendar emptied — happens inside
   one IndexedDB transaction, and reaching into that to file each record would put
   a folder write inside a transaction that has to stay open. So a batch is
   mirrored afterwards, wholesale: what the browser now holds is written where the
   folder disagrees, and what the browser no longer holds is removed. */
export async function pushKind(kind: Kind, records: Filed[]): Promise<boolean> {
  if (!isStore()) return true;
  if (isBarred()) return false;
  const there = await stamps(kind);
  const here = new Set(records.map(record => record.id));
  /* Through `writeAll`, so a folder that goes out of reach partway stops the batch
     instead of running silently to the end writing nothing. */
  const went = await ablage.writeAll(kind, records
    .filter(record => there.get(record.id) !== record.updatedAt)
    .map(record => ({ ...record, updatedAt: record.updatedAt ?? Date.now() })));
  if (went.missed.length) return false;
  for (const id of there.keys()) if (!here.has(id)) await ablage.remove(kind, id);
  return !isBarred();
}

/* The folder is not the truth the moment it is chosen — it is the truth once it
   holds a complete copy, and the package's mark is what tells those two apart.
   Everything here is its answer, not ours. */
export const adopted = async (): Promise<boolean> =>
  isStore() && !isBarred() && ablage.adopted();
export const adopt = (everything: Record<Kind, Filed[]>) => ablage.adopt(everything);

export const readKind = <T extends Filed>(kind: Kind) => ablage.all(kind) as Promise<T[]>;
export const changes = () => ablage.poll();
export const conflicts = () => ablage.conflicts();

/* Somebody else's edit reaches this browser as a file that changed under it. A
   poll rather than a subscription, because a folder that syncs from elsewhere
   has nothing to notify with — the file simply differs the next time it is read.
   Half a minute is chosen against the thing being shared: a household planning a
   week is not racing anyone.

   The tick reads the folder every time, because finding out is cheap now: `look`
   says from the journals what changed and `pull` reads only that. The package's
   `watch` read every record to find out, which is what a look cost on the share. */
export const watchFolder = (onTick: () => Promise<unknown>) => {
  /* One at a time: on a share that stops answering a tick can outlast the next,
     and stacking them would only queue the same read. */
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void onTick().catch(() => undefined).finally(() => { running = false; });
  }, 30_000);
  return () => clearInterval(timer);
};
/** What changed since `cursor`, from the folder's journals. */
export const look = (cursor: Cursor | null) => ablage.look(cursor);

/* What lies at the top of the chosen folder, and how to gather everything into
   one place inside it. A picker only offers folders that exist, so somebody who
   has not made one yet would have to leave the browser and come back — unless
   they can pick *where* it should go instead. */
export const folders = () => ablage.folders();
export const nest = (name: string) => ablage.nest(name);
/** The name every product files under. Its own folder is `HOME/wochenwerk/`. */
export const HOME = "Lautstark";

/* METACOM dropped beside the calendar rather than picked again on every device.
   The folder wanted is the one *containing* `METACOM_Symbole`, because that is
   what every stored symbol id is written relative to. */
export const METACOM_INSIDE = "METACOM_Symbole";
export const metacomInFolder = () => ablage.folderHolding(METACOM_INSIDE);

/* Telling the other Lautstark programmes on this device which folder is in use,
   so they can name it instead of asking for one. Only ever because somebody
   switched it on — see the package for why that is what makes it lawful. */
export const APP = "Wochenwerk";
export const tellOthers = (folder: string) => announceFolder(APP, folder);
export const stopTelling = () => stopAnnouncing();
export const toldByOthers = () => {
  const said = announcedFolder();
  return said && said.app !== APP ? said : null;
};
