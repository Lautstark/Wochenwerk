import { beforeEach, describe, expect, it, vi } from "vitest";

/* A folder waiting for the browser's permission takes no write, and every write
   tried meanwhile is one the folder is owed.

   sicherung v1.22.1 bars those writes itself and answers `needs-permission`
   without trying. Before it, the write was tried, refused, and turned the folder
   `stale` — and src/folder.ts read every answer but `stale` and `failed` as
   landed. So with the new package the edit would have counted as delivered and
   the next read of the folder would have deleted it. This is the Ablage
   answering the way the package now does, and src/folder.ts reading it. */

type Status = { kind: string; folder?: string };
let status: Status = { kind: "idle", folder: "Lautstark" };
const write = vi.fn(async () => status);
const remove = vi.fn(async () => status);
const writeAll = vi.fn(async (_kind: string, records: unknown[]) => ({ written: [], missed: records }));

vi.mock("@lautstark/sicherung/ablage", () => ({
  Ablage: class {
    static supported = true;
    get status() { return status; }
    write = write;
    remove = remove;
    writeAll = writeAll;
    list = async () => [];
    adopted = async () => true;
  },
  announceFolder: () => undefined,
  announcedFolder: () => null,
  stopAnnouncing: () => undefined,
}));

const { adopted, file, isAsking, isBarred, isStale, pushKind, readOne, unfile } = await import("../src/folder.js");

const record = { id: "a", date: "2026-09-01", title: "Turnen", symbols: [], options: [], people: [], showPeople: false, updatedAt: 1 };

beforeEach(() => {
  status = { kind: "idle", folder: "Lautstark" };
  write.mockClear();
  remove.mockClear();
});

describe("a folder waiting for permission", () => {
  it("is barred but not stale, so the page can say which of the two it is", () => {
    status = { kind: "needs-permission", folder: "Lautstark" };
    expect(isAsking()).toBe(true);
    expect(isStale()).toBe(false);
    expect(isBarred()).toBe(true);
  });

  it("is not written to, and the write says it did not land", async () => {
    status = { kind: "needs-permission", folder: "Lautstark" };
    expect(await file("termine", record)).toBe(false);
    expect(await unfile("termine", "a")).toBe(false);
    expect(await pushKind("termine", [record])).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("is not read from or asked whether it is the store", async () => {
    status = { kind: "needs-permission", folder: "Lautstark" };
    expect(await readOne("termine", "a")).toBeNull();
    expect(await adopted()).toBe(false);
  });

  /* The permission withdrawn during a visit: the folder was fine when the write
     began, and the package's answer is the first anybody hears of it. */
  it("owes a write the package answered with needs-permission", async () => {
    write.mockImplementationOnce(async () => (status = { kind: "needs-permission", folder: "Lautstark" }));
    expect(await file("termine", record)).toBe(false);
    remove.mockImplementationOnce(async () => (status = { kind: "needs-permission", folder: "Lautstark" }));
    status = { kind: "idle", folder: "Lautstark" };
    expect(await unfile("termine", "a")).toBe(false);
  });

  it("takes writes again once the browser has said yes", async () => {
    expect(await file("termine", record)).toBe(true);
    expect(write).toHaveBeenCalledOnce();
  });
});
