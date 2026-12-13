import { openDB } from "idb";
import { expect, it, vi } from "vitest";

/* A browser that ran version 11 on 2026-12-13: its settings under `household`,
   and a row owing them to the folder under that name. The real folder refuses
   any name that is not a UUID, and that refusal threw out of every sync. This
   is that browser opening version 12. See einstellungen.test.ts for the rest. */

type Record_ = { id: string; updatedAt: number } & Record<string, unknown>;
const there: Record<string, Record_[]> = { termine: [], karten: [], personen: [], serien: [], einstellungen: [] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const named = (id: string) => { if (!UUID.test(id)) throw new TypeError(`not a UUID: "${id}"`); };

vi.mock("../src/folder.js", () => ({
  KINDS: ["termine", "karten", "personen", "serien", "einstellungen"],
  isStore: () => true, isStale: () => false, isBarred: () => false,
  adopted: async () => true,
  file: async (kind: string, record: Record_) => { named(record.id); there[kind] = [...there[kind]!.filter(item => item.id !== record.id), JSON.parse(JSON.stringify(record))]; return true; },
  unfile: async () => true,
  pushKind: async () => true,
  stamps: async (kind: string) => new Map(there[kind]!.map(item => [item.id, item.updatedAt])),
  readKind: async (kind: string) => structuredClone(there[kind]),
  look: async () => ({ changes: [], cursor: { other: 0 }, full: true }),
  readOne: async (kind: string, id: string) => { named(id); return structuredClone(there[kind]!.find(item => item.id === id) ?? null); },
  reconnect: async () => undefined,
}));

const wall = { voice: "azure:de-DE-AmalaNeural", weather: { lat: 53.5, lon: 9.8, name: "Hamburg-Neugraben" } };
{
  const before = await openDB("wochenwerk", 11, {
    upgrade(database) {
      const appointments = database.createObjectStore("appointments", { keyPath: "id" });
      appointments.createIndex("date", "date");
      appointments.createIndex("series", "series");
      for (const store of ["people", "series", "cards", "settings", "clips", "waiting"]) database.createObjectStore(store, { keyPath: "id" });
      database.createObjectStore("cursor");
    },
  });
  await before.put("settings", { id: "household", updatedAt: 5, ...wall });
  await before.put("waiting", { id: "einstellungen/household", kind: "einstellungen", record: "household", gone: false, at: 5, base: null });
  /* Somebody else's appointment, waiting in the folder for a sync that never got there. */
  there.termine!.push({ id: "0c1d2e3f-0000-4000-a000-000000000001", updatedAt: 9, date: "2026-12-14", title: "Kita", symbols: [], options: [], people: [], showPeople: false });
  before.close();
}

const { owed, pullFromFolder, settings, week } = await import("../src/db.js");

it("files the settings under a name the folder takes, and reads the folder again", async () => {
  await pullFromFolder();
  expect(await settings()).toEqual(wall);
  expect(there.einstellungen!.map(item => item.id)).toEqual(["e1257e11-0000-4000-a000-000000000000"]);
  expect(await owed()).toBe(0);
  expect((await week(new Date("2026-12-14T00:00"))).map(item => item.title)).toEqual(["Kita"]);
});
