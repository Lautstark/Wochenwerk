import { openDB } from "idb";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* The settings in the folder (ADR 008). The day this is for: a place for the
   weather was typed into the calendar on the laptop, the board on the wall
   kept its own settings in its own browser, and so the wall never showed the
   weather — with nobody in front of it to switch it on there.

   The folder is mocked the way waiting.test.ts mocks it: an object per kind,
   always there. `put_` is the other device saving. */

type Record_ = { id: string; updatedAt: number } & Record<string, unknown>;
const there = { termine: [] as Record_[], karten: [] as Record_[], personen: [] as Record_[], serien: [] as Record_[], einstellungen: [] as Record_[] };
type Kind = keyof typeof there;

const put_ = (kind: Kind, record: Record_) => {
  const at = there[kind].findIndex(item => item.id === record.id);
  if (at < 0) there[kind].push(structuredClone(record)); else there[kind][at] = structuredClone(record);
};
/* What a file in the folder is: JSON, so a field set to `undefined` is not in it.
   And named after its id, which sicherung takes only as a UUID: version 11 filed
   the settings as `household`, the real folder threw, and no sync got past it. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const named = (id: string) => { if (!UUID.test(id)) throw new TypeError(`a record's id must be a UUID to be found again, not "${id}"`); };
const asFiled = (record: Record_) => JSON.parse(JSON.stringify(record)) as Record_;

vi.mock("../src/folder.js", () => ({
  KINDS: ["termine", "karten", "personen", "serien", "einstellungen"],
  isStore: () => true,
  isStale: () => false,
  isBarred: () => false,
  adopted: async () => true,
  adopt: async () => ({ adopted: true, written: 0 }),
  file: async (kind: Kind, record: Record_) => { named(record.id); put_(kind, asFiled(record)); return true; },
  unfile: async (kind: Kind, id: string) => { there[kind] = there[kind].filter(item => item.id !== id); return true; },
  pushKind: async (kind: Kind, records: Record_[]) => { there[kind] = records.map(asFiled); return true; },
  stamps: async (kind: Kind) => new Map(there[kind].map(item => [item.id, item.updatedAt])),
  readKind: async (kind: Kind) => there[kind].map(item => structuredClone(item)),
  look: async () => ({ changes: [], cursor: { other: 0 }, full: true }),
  readOne: async (kind: Kind, id: string) => { named(id); return structuredClone(there[kind].find(item => item.id === id) ?? null); },
  reconnect: async () => undefined,
}));

/* A browser as it was before version 11: its settings in its own database and
   nowhere else, under the key they had then. Written before db.ts is imported, so
   that its first open is the upgrade every existing browser goes through. */
const ONE = "e1257e11-0000-4000-a000-000000000000";
const wall = { voice: "azure:de-DE-AmalaNeural", azure: { key: "schluessel", region: "germanywestcentral" }, metacomRendering: "PNG_ohne_Rahmen" };
{
  const before = await openDB("wochenwerk", 10, {
    upgrade(database) {
      const appointments = database.createObjectStore("appointments", { keyPath: "id" });
      appointments.createIndex("date", "date");
      appointments.createIndex("series", "series");
      for (const store of ["people", "series", "cards", "settings", "clips", "waiting"]) database.createObjectStore(store, { keyPath: "id" });
      database.createObjectStore("cursor");
    },
  });
  await before.put("settings", { id: "household", ...wall });
  before.close();
}

/* The laptop got there first: the place it was given is already in the folder. */
const place = { lat: 53.5, lon: 9.8, name: "Hamburg-Neugraben" };
put_("einstellungen", { id: ONE, updatedAt: 1, voice: wall.voice, metacomRendering: wall.metacomRendering, weather: place });

const { delivered, owed, pullFromFolder, saveSettings, settings, settleUp } = await import("../src/db.js");

describe("a browser's settings from before they were filed", () => {
  it("are owed to the folder rather than replaced by its copy, and meet it field by field", async () => {
    /* The board's first read of the folder after the update: its own key and
       voice stay, and the laptop's place arrives. Nothing of either is lost. */
    await pullFromFolder();
    expect(await settings()).toEqual({ ...wall, weather: place });
    expect(await owed()).toBe(0);
    const [filed] = there.einstellungen;
    expect({ ...filed, updatedAt: 0 }).toEqual({ id: ONE, updatedAt: 0, ...wall, weather: place });
    expect(there.einstellungen).toHaveLength(1);
  });
});

describe("settings, filed like any record", () => {
  beforeEach(async () => {
    await settleUp();
  });

  it("go to the folder when they are saved", async () => {
    await saveSettings({ voice: "piper:de_DE-thorsten-medium" });
    await delivered();
    expect(there.einstellungen[0]!.voice).toBe("piper:de_DE-thorsten-medium");
    expect(await owed()).toBe(0);
  });

  it("arrive from another device with the next read of the folder", async () => {
    const [filed] = there.einstellungen;
    put_("einstellungen", { ...filed!, updatedAt: Date.now() + 60_000, weather: { lat: 48.1, lon: 11.6, name: "München" } });
    await pullFromFolder();
    expect((await settings()).weather).toEqual({ lat: 48.1, lon: 11.6, name: "München" });
  });

  it("switched off here are switched off there", async () => {
    await saveSettings({ weather: undefined });
    await delivered();
    expect(there.einstellungen[0]!.weather).toBeUndefined();
    await pullFromFolder();
    expect((await settings()).weather).toBeUndefined();
  });

  it("keep both where two devices changed different ones at once", async () => {
    const filed = structuredClone(there.einstellungen[0]!);
    /* The other device switches the weather on; this one, not having read that
       yet, changes the voice. */
    put_("einstellungen", { ...filed, updatedAt: Date.now() + 60_000, weather: { lat: 52.5, lon: 13.4, name: "Berlin" } });
    await saveSettings({ voice: "azure:de-DE-KatjaNeural" });
    await delivered();
    const ours = await settings();
    expect([ours.voice, ours.weather?.name]).toEqual(["azure:de-DE-KatjaNeural", "Berlin"]);
    const folder = there.einstellungen[0]!;
    expect([folder.voice, (folder.weather as { name: string }).name]).toEqual(["azure:de-DE-KatjaNeural", "Berlin"]);
  });

  it("are read without the stamp the folder needs", async () => {
    const keys = Object.keys(await settings());
    expect(keys).not.toContain("updatedAt");
    expect(keys).not.toContain("id");
  });
});
