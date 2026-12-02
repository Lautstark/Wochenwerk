import { expect, test, type Locator, type Page } from "@playwright/test";
import { fakeFolders, readFolders, rememberMetacomFolder, writeFolders } from "./folders.js";
import { at, openCalendar, timed, TUESDAY } from "./seed.js";

/*
 * A folder the browser let go of, said over the week and given back in one press.
 *
 * What happened on 2026-12-02, in vorlaut-editor: after a reload Chrome had
 * withdrawn the permission on the folder the work lives in and on the METACOM
 * folder. The page showed the browser's older copy and no pictures. The
 * calendar had a banner for its own folder and none for METACOM. These run
 * that reload against e2e/folders.ts's stand-in folders, with the page's own
 * code - sicherung's Ablage, bildquelle's provider - doing the restoring and
 * the asking.
 */

test.beforeEach(async ({ page }) => { await at(page, "09:30"); });

const notice = (page: Page) => page.locator("#folderAccess");
const allow = (page: Page) => notice(page).getByRole("button", { name: "Zugriff erlauben" });
/** An appointment in the week, by its name — as kalender.spec.ts finds one. */
const inWeek = (page: Page, title: string) => page.getByRole("main").getByRole("button", { name: title, exact: true });
const ready = (page: Page) => expect(page.getByRole("button", { name: "＋ Termin" })).toBeEnabled();

/** The calendar with Turnen on Tuesday, and the fake folders under it. */
async function start(page: Page): Promise<void> {
  await fakeFolders(page);
  await openCalendar(page, { appointments: [timed(TUESDAY, "10:00", "11:00", "Turnen")] });
}

function panel(page: Page, heading: string): Locator {
  return page.getByRole("dialog", { name: "Einstellungen" }).locator("details.panel")
    .filter({ has: page.locator("summary .section", { hasText: heading }) });
}

/** Makes „Lautstark“ the store through „Deine Daten“, as a person would. */
async function chooseDataFolder(page: Page): Promise<void> {
  await writeFolders(page, { permission: { Lautstark: "granted" } });
  await page.evaluate(() => {
    (window as unknown as { showDirectoryPicker: () => Promise<File> })
      .showDirectoryPicker = async () => new File([], "Lautstark");
  });
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click();
  const data = panel(page, "Deine Daten");
  if (!(await data.evaluate(el => (el as HTMLDetailsElement).open))) await data.locator("> summary").click();
  await data.getByRole("button", { name: "Ordner wählen …" }).click();
  await data.getByRole("button", { name: "„Lautstark“ direkt benutzen" }).click();
  await expect.poll(async () => Object.keys((await readFolders(page)).files).some(path => /\/termine\/[^/]+\.json$/.test(path)),
    { message: "Turnen is in the folder" }).toBe(true);
  await page.keyboard.press("Escape");
}

/** The one appointment's file in the folder. */
async function turnenInFolder(page: Page): Promise<{ path: string; record: Record<string, unknown> & { title: string; updatedAt: number } }> {
  const { files } = await readFolders(page);
  const path = Object.keys(files).find(name => /\/termine\/[^/]+\.json$/.test(name))!;
  return { path, record: JSON.parse(files[path]!) };
}

test("after a reload with both folders withdrawn, one press asks for both and shows the folder's newest week", async ({ page }) => {
  await start(page);
  await chooseDataFolder(page);

  /* Another device renamed Turnen in the folder while this browser was away:
     the folder is newer than the copy this browser holds. */
  const { path, record } = await turnenInFolder(page);
  const { files } = await readFolders(page);
  await writeFolders(page, {
    files: { ...files, [path]: JSON.stringify({ ...record, title: "Aus dem Ordner", updatedAt: record.updatedAt + 1000 }) },
  });
  await rememberMetacomFolder(page, "METACOM_9", ["trinken", "essen"]);
  // And the browser, between visits, withdrew access to both.
  await writeFolders(page, { permission: { Lautstark: "prompt", METACOM_9: "prompt" }, asked: [] });
  await page.reload();
  await ready(page);

  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toContainText("„Lautstark“ und „METACOM_9“");
  await expect(notice(page)).toContainText("Bei jedem Besuch zulassen");
  // One notice for the permission, and not the banner for a share that is away.
  await expect(page.getByText("Die Wand bekommt das gerade nicht.")).toHaveCount(0);
  // What is on screen is the browser's older copy.
  await expect(inWeek(page, "Turnen")).toBeVisible();

  await allow(page).click();

  await expect(notice(page)).toHaveCount(0);
  expect((await readFolders(page)).asked).toEqual(["Lautstark", "METACOM_9"]);
  await expect(inWeek(page, "Aus dem Ordner")).toBeVisible();
  await expect(inWeek(page, "Turnen")).toHaveCount(0);
});

test("what is planned while the browser asks waits, is counted under the notice, and goes into the folder with the press", async ({ page }) => {
  await start(page);
  await chooseDataFolder(page);
  await writeFolders(page, { permission: { Lautstark: "prompt" }, asked: [] });
  await page.reload();
  await ready(page);
  await expect(notice(page)).toContainText("„Lautstark“");

  await inWeek(page, "Turnen").click();
  const sheet = page.getByRole("dialog", { name: "Turnen" });
  await sheet.getByRole("textbox", { name: "Turnen", exact: true }).fill("Judo");
  await page.getByRole("dialog", { name: "Judo" }).getByRole("button", { name: "Fertig" }).click();
  await expect(inWeek(page, "Judo")).toBeVisible();

  /* The folder was not written: it is waiting for the click. The banner's count
     is read on the next pass, which a tab coming into focus starts. */
  expect((await turnenInFolder(page)).record.title).toBe("Turnen");
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await expect(page.getByText("1 Änderung wartet auf den Ordner.")).toBeVisible();
  // The permission is said once, in the notice, and not again under it.
  await expect(page.getByText("Der Browser braucht wieder deine Erlaubnis")).toHaveCount(0);

  await allow(page).click();

  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByText("1 Änderung wartet auf den Ordner.")).toHaveCount(0);
  await expect.poll(async () => (await turnenInFolder(page)).record.title).toBe("Judo");
  // The read that follows found Judo there too, and the week still shows it.
  await expect(inWeek(page, "Judo")).toBeVisible();
  expect((await readFolders(page)).asked).toEqual(["Lautstark"]);
});

test("only the METACOM folder withdrawn: the notice names it, and the press brings the pictures back without a reload", async ({ page }) => {
  await start(page);
  await rememberMetacomFolder(page, "METACOM_9", ["trinken", "essen"]);
  await writeFolders(page, { permission: { METACOM_9: "prompt" }, asked: [] });
  await page.reload();
  await ready(page);

  await expect(notice(page)).toContainText("„METACOM_9“");
  await expect(notice(page)).toContainText("fehlen die Bilder");
  await expect(notice(page)).not.toContainText("Lautstark");

  await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });
  await allow(page).click();
  await expect(notice(page)).toHaveCount(0);
  expect((await readFolders(page)).asked).toEqual(["METACOM_9"]);
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
});

test("nothing is said while every folder works", async ({ page }) => {
  await start(page);
  await chooseDataFolder(page);
  await rememberMetacomFolder(page, "METACOM_9", ["trinken"]);
  await writeFolders(page, { permission: { Lautstark: "granted", METACOM_9: "granted" } });
  await page.reload();
  await ready(page);
  await expect(inWeek(page, "Turnen")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByText("Die Wand bekommt das gerade nicht.")).toHaveCount(0);
});
