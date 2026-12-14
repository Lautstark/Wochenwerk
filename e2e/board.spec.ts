import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Series } from "../src/model.js";
import { at, bars, board, card, cards, column, offline, openBoard, person, screen, seed, symbol, spoken, stubScreen, stubSpeech, timed, tray, VOICE, WEEK, wholeDay, type Seed } from "./seed.js";

/*
 * The board, as a child sees it and a parent hears it.
 *
 * The board is a projection of one moment against one week (docs/product.md),
 * so every test here pins the moment and seeds the week, and then asks what is
 * on the wall: which column is today, which card is lifted, how tall a
 * two-hour card is beside a one-hour one, and what the button says. Nothing is
 * asserted about how the board is built — a card is found inside the day it
 * belongs to, and then measured and coloured like anything else on a screen.
 *
 * The clock is 09:30 on Tuesday 2026-09-01 unless a test says otherwise: a
 * Kita morning, with breakfast behind it and Turnen after lunch. Speech is the
 * stubbed system voice from seed.ts, which writes down what it was asked to say
 * instead of saying it.
 *
 * What is deliberately not here: the board has no navigation — no keys walk
 * days or appointments, because a two-year-old is not offered a way to leave
 * today (docs/ux.md) — and the minute tick that carries a calendar change onto
 * the wall runs on the real clock, sixty seconds apart, which a test may not
 * wait for.
 */

/* The week the tests share: the shapes product.md names, nobody's own routine. */
const kita = (date: string) => timed(date, "08:00", "12:00", "Kindergarten");
const week = (): Seed => ({
  appointments: [
    kita(WEEK[0]),
    timed(WEEK[1], "07:00", "08:00", "Frühstück"), kita(WEEK[1]), timed(WEEK[1], "12:15", "13:15", "Turnen"),
    kita(WEEK[2]), timed(WEEK[2], "10:00", "11:00", "Logopädie"),
    kita(WEEK[3]),
    timed(WEEK[4], "15:00", "16:00", "Schwimmen"),
    timed(WEEK[5], "10:00", "12:00", "Spielplatz"),
    wholeDay(WEEK[6], "Ausflug"),
  ],
  settings: { voice: VOICE },
});

/* Cards on the table, and a choice between two of them. */
const spielplatz = card("Spielplatz", "04A1B2C3");
const laufrad = card("Laufrad", "04B2C3D4", "Laufrad fahren");
const zahn = card("Zähneputzen", "04C3D4E5");
const choice = (start: string, end: string) =>
  timed(WEEK[1], start, end, "Nachmittag", { symbols: [], options: [spielplatz.id, laufrad.id] });
const afternoon = (start: string, end: string): Seed => ({
  cards: [spielplatz, laufrad, zahn],
  appointments: [kita(WEEK[1]), choice(start, end)],
  settings: { voice: VOICE },
});

const backgroundOf = (node: Locator) => node.evaluate(el => getComputedStyle(el).backgroundColor);
const shadowOf = (node: Locator) => node.evaluate(el => getComputedStyle(el).boxShadow);
async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found, "the element has a box on screen").not.toBeNull();
  return found!;
}

/* The reader's door: a tag read at the slot arrives as this event, from the
   bridge in production and from here in a test. `null` is the card taken out. */
const slot = (page: Page, uid: string | null) =>
  page.evaluate(uid => { dispatchEvent(new CustomEvent("karte", { detail: uid })); }, uid);

test.beforeEach(async ({ page }) => { await stubSpeech(page); await at(page, "09:30"); });

test("an empty board says so, and points at the calendar", async ({ page }) => {
  await openBoard(page);
  await expect(board(page).getByText("Diese Woche ist noch nichts geplant.")).toBeVisible();
  await expect(board(page).getByText("Im Kalender anlegen")).toBeVisible();
});

test("the week stands in seven columns, today widest and carrying the clock", async ({ page }) => {
  await openBoard(page, week());
  const heads = ["MO", "DI", "MI", "DO", "FR", "SA", "SO"];
  const dates = ["31.8.", "1.9.", "2.9.", "3.9.", "4.9.", "5.9.", "6.9."];
  for (const [index, day] of heads.entries()) {
    await expect(column(page, day)).toHaveCount(1);
    await expect(column(page, day)).toContainText(dates[index]!);
  }
  await expect(column(page, "DI")).toContainText("09:30");
  await expect(column(page, "MI")).not.toContainText("09:30");
  const today = await box(column(page, "DI"));
  for (const day of heads.filter(day => day !== "DI")) expect((await box(column(page, day))).width).toBeLessThan(today.width);
});

test("each day is a field of its own colour, and a day that is over has faded", async ({ page }) => {
  await openBoard(page, week());
  const fields = await Promise.all(["MO", "DI", "MI", "DO", "FR", "SA", "SO"].map(day => backgroundOf(column(page, day))));
  expect(new Set(fields).size).toBe(7);
  /* Monday is behind us: its head is dimmed the way nothing ahead is. */
  const dimming = (day: string) => column(page, day).locator("header").evaluate(el => Number(getComputedStyle(el).opacity));
  expect(await dimming("MO")).toBeLessThan(await dimming("DI"));
  expect(await dimming("MI")).toBe(await dimming("DI"));
});

test("the month lies on the week, and it turns on the first", async ({ page }) => {
  /* The seeded week straddles the first of September: Monday is the last day of
     August and Tuesday the first of September. The strip follows today. */
  const strip = page.locator(".week > .saum");
  await openBoard(page, week());
  await expect(strip).toHaveAttribute("data-month", "09");
  await expect(page.locator(".rail-head .season")).toHaveCount(0);
  await at(page, "09:30", WEEK[0]);
  await page.reload();
  await expect(strip).toHaveAttribute("data-month", "08");
});

test("a card's height is its duration", async ({ page }) => {
  await openBoard(page, week());
  const today = cards(column(page, "DI"));
  await expect(today).toHaveCount(3);
  const [breakfast, kindergarten, turnen] = await Promise.all([0, 1, 2].map(index => box(today.nth(index))));
  /* Four hours against one, allowing for the gap the board keeps between cards
     so that two of them stay countable. */
  expect((kindergarten!.height + 5) / (turnen!.height + 5)).toBeCloseTo(4, 0);
  expect((kindergarten!.height + 5) / (breakfast!.height + 5)).toBeCloseTo(4, 0);
  /* And in the order of the day, one under the other. */
  expect(breakfast!.y + breakfast!.height).toBeLessThanOrEqual(kindergarten!.y + 1);
  expect(kindergarten!.y + kindergarten!.height).toBeLessThanOrEqual(turnen!.y + 1);
});

test("the running appointment is lifted, the finished one has faded, the next keeps its paper", async ({ page }) => {
  await openBoard(page, week());
  const today = cards(column(page, "DI"));
  const breakfast = today.nth(0), kindergarten = today.nth(1), turnen = today.nth(2);
  expect(await backgroundOf(kindergarten)).toBe("rgb(255, 255, 255)");
  expect(await backgroundOf(turnen)).toBe("rgb(255, 255, 255)");
  expect(await backgroundOf(breakfast)).not.toBe("rgb(255, 255, 255)");
  /* Lifted: what is running carries a shadow the one after it does not. */
  expect(await shadowOf(kindergarten)).not.toBe(await shadowOf(turnen));
});

test("appointments that run beside each other share the width of their day", async ({ page }) => {
  await openBoard(page, week());
  const wednesday = cards(column(page, "MI"));
  await expect(wednesday).toHaveCount(2);
  const day = await box(column(page, "MI"));
  const [kindergarten, logo] = await Promise.all([box(wednesday.nth(0)), box(wednesday.nth(1))]);
  expect(kindergarten!.width).toBeLessThan(day.width * 0.8);
  expect(logo!.width).toBeLessThan(day.width * 0.8);
  expect(kindergarten!.x).toBeLessThan(logo!.x);
  /* Both inside their hour: the therapy sits within the Kita's span. */
  expect(logo!.y).toBeGreaterThan(kindergarten!.y);
  expect(logo!.y + logo!.height).toBeLessThan(kindergarten!.y + kindergarten!.height);
});

test("a whole-day appointment is a bar over its day", async ({ page }) => {
  await openBoard(page, week());
  /* Sunday's trip has no time, so it is drawn in the band across the head of
     the week rather than as a card in the column. */
  await expect(cards(column(page, "SO"))).toHaveCount(0);
  const sunday = await box(column(page, "SO"));
  await expect(bars(page)).toHaveCount(1);
  const drawn = await box(bars(page));
  expect(drawn.x).toBeGreaterThanOrEqual(sunday.x - 1);
  expect(drawn.x + drawn.width).toBeLessThanOrEqual(sunday.x + sunday.width + 1);
});

/* ## What the button says */

test("Space announces the day, what is running, and what comes after it", async ({ page }) => {
  await openBoard(page, week());
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toEqual([
    "Es ist Dienstagmorgen.",
    "Jetzt ist Kindergarten.",
    "Danach kommt Turnen.",
  ]);
});

test("a second press starts again rather than queueing", async ({ page }) => {
  await openBoard(page, week());
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toHaveLength(3);
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toHaveLength(6);
  expect((await spoken(page)).slice(3)).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Kindergarten.", "Danach kommt Turnen."]);
});

/* What is said is what grows. The stub above lets every sentence end on its
   own a moment later; these hold each one until they have looked, the way a
   real voice holds the board for the seconds a sentence takes. */
async function holdSpeech(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const held: (() => void)[] = [];
    (window as unknown as { __next: () => void }).__next = () => held.shift()?.();
    window.speechSynthesis.speak = (utterance: SpeechSynthesisUtterance) => {
      window.__spoken!.push(utterance.text);
      held.push(() => utterance.onend?.({} as SpeechSynthesisEvent));
    };
  });
}
const next = (page: Page) => page.evaluate(() => (window as unknown as { __next: () => void }).__next());
const widthOf = async (node: Locator) => (await box(node)).width;

test("a birthday said out loud grows the head of its day, and the day widens", async ({ page }) => {
  await holdSpeech(page);
  const mia = person("Mia", "2023-09-01");
  await openBoard(page, { people: [mia], settings: { voice: VOICE },
    appointments: [kita(WEEK[1]), wholeDay(WEEK[1], "Geburtstag", { people: [mia.id] })] });
  const di = column(page, "DI");
  const quiet = await widthOf(di);
  await page.keyboard.press("Space");
  /* *Es ist Dienstagmorgen.* is about nothing on the board; the birthday is the
     sentence after it. */
  await expect.poll(() => spoken(page)).toHaveLength(1);
  await expect(di).not.toHaveClass(/head-lit/);
  await next(page);
  await expect.poll(() => spoken(page)).toHaveLength(2);
  await expect(di).toHaveClass(/head-lit/);
  await expect(di.locator(".pill")).toHaveClass(/saying/);
  await expect.poll(() => widthOf(di)).toBeGreaterThan(quiet * 1.5);
  /* The next sentence is about the Kita: the head lets go, the day stays wide. */
  await next(page);
  await expect.poll(() => spoken(page)).toHaveLength(3);
  await expect(di).not.toHaveClass(/head-lit/);
  await expect(cards(di).first()).toHaveClass(/saying/);
  await expect.poll(() => widthOf(di)).toBeGreaterThan(quiet * 1.5);
});

test("a short card said out loud grows over the one after it, and stays in front of it", async ({ page }) => {
  /* The lane's place in the stack was written inline once, and it won over the
     stylesheet: the card growing down over the next appointment was drawn under
     it, because the next one comes later in the page. */
  await holdSpeech(page);
  await openBoard(page, { settings: { voice: VOICE }, appointments: [
    kita(WEEK[1]), timed(WEEK[1], "12:15", "12:45", "Turnen"), timed(WEEK[1], "12:45", "14:00", "Mittagessen")] });
  const di = column(page, "DI");
  const turnen = di.locator(".card").nth(1), lunch = di.locator(".card").nth(2);
  await page.keyboard.press("Space");
  await expect.poll(async () => {
    const lines = await spoken(page);
    if (lines.at(-1) !== "Danach kommt Turnen.") await next(page);
    return lines.at(-1);
  }).toBe("Danach kommt Turnen.");
  await expect(turnen).toHaveClass(/saying/);
  /* Wait for it to have grown into the lunch below it, then ask the page what
     lies on top where the two overlap. */
  await expect.poll(async () => (await box(turnen)).y + (await box(turnen)).height).toBeGreaterThan((await box(lunch)).y + 10);
  const grown = await box(turnen), below = await box(lunch);
  const x = grown.x + grown.width / 2, y = (below.y + grown.y + grown.height) / 2;
  const onTop = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".card")?.classList.contains("saying"), { x, y });
  expect(onTop, "the spoken card is in front of the next one").toBe(true);
});

test("a stretch away said out loud is lifted on the day it begins", async ({ page }) => {
  await holdSpeech(page);
  const trip: Series = { id: "urlaub", pattern: { kind: "daily" }, from: WEEK[4], until: WEEK[6], allDay: true,
    skipped: [], createdAt: 0, updatedAt: 0,
    shape: { title: "Urlaub", symbols: [symbol("Urlaub")], options: [], people: [], showPeople: false, away: true } };
  await openBoard(page, { series: [trip], settings: { voice: VOICE }, appointments: [kita(WEEK[1])] });
  await expect(bars(page)).toHaveCount(1);
  const fr = column(page, "FR"), di = column(page, "DI");
  const quiet = await widthOf(fr), today = await widthOf(di);
  await page.keyboard.press("Space");
  /* The day sentence names nothing on the board, and today widens all the same:
     the announcement is about today from its first word. */
  await expect.poll(() => spoken(page)).toEqual(["Es ist Dienstagmorgen."]);
  await expect.poll(() => widthOf(di)).toBeGreaterThan(today * 1.3);
  /* It is the last sentence; the ones before it are let go one by one. */
  await expect.poll(async () => {
    const lines = await spoken(page);
    if (lines.at(-1) !== "Bald fahren wir weg.") await next(page);
    return lines.at(-1);
  }).toBe("Bald fahren wir weg.");
  await expect(bars(page)).toHaveClass(/saying/);
  await expect.poll(() => widthOf(fr)).toBeGreaterThan(quiet * 1.2);
  /* And when the last sentence has been said, the week is the week again. */
  await next(page);
  await expect.poll(() => widthOf(di)).toBeLessThan(today * 1.05);
});

test("without a voice the board says so — quietly, for whoever sets it up", async ({ page }) => {
  const silent = week();
  delete silent.settings;
  await openBoard(page, silent);
  await page.keyboard.press("Space");
  await expect(page.getByText("Noch keine Stimme gewählt — Kalender → Einstellungen → Stimme.")).toBeVisible();
  expect(await spoken(page)).toEqual([]);
});

test("the dial's press asks for the announcement, and turning it does nothing", async ({ page }) => {
  await openBoard(page, week());
  await page.evaluate(() => {
    window.__keys = [];
    addEventListener("keydown", event => window.__keys!.push([event.code, event.defaultPrevented]));
  });
  await page.keyboard.press("AudioVolumeMute");
  await expect.poll(() => spoken(page)).toHaveLength(3);
  await page.keyboard.press("AudioVolumeUp");
  await page.keyboard.press("AudioVolumeDown");
  await expect.poll(() => page.evaluate(() => window.__keys)).toEqual([
    ["AudioVolumeMute", true], ["AudioVolumeUp", true], ["AudioVolumeDown", true],
  ]);
  expect(await spoken(page)).toHaveLength(3);
});

/* ## The choice at the slot */

test("an open choice stands on the tray, and while it runs the announcement is only the choice", async ({ page }) => {
  await at(page, "15:30");
  await openBoard(page, afternoon("15:00", "16:00"));
  await expect(tray(page)).toBeVisible();
  const wall = await box(board(page));
  const offered = await box(tray(page));
  /* On the bottom edge, over the slot in the frame below. */
  expect(offered.y + offered.height).toBeGreaterThan(wall.y + wall.height - 4);
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toEqual([
    "Jetzt darfst du aussuchen: Spielplatz oder Laufrad fahren. Was möchtest du tun?",
  ]);
});

test("the question asked out loud stands large over the slot until a card answers it", async ({ page }) => {
  await at(page, "15:45");
  await openBoard(page, afternoon("16:00", "17:00"));
  const small = await box(tray(page));
  await page.keyboard.press("Space");
  await expect(tray(page)).toHaveClass(/asked/);
  await expect.poll(async () => (await box(tray(page))).height).toBeGreaterThan(small.height * 4);
  /* Still standing on the bottom edge, centred where it was. */
  const wall = await box(board(page));
  const large = await box(tray(page));
  expect(large.y + large.height).toBeGreaterThan(wall.y + wall.height - 4);
  expect(Math.abs(large.x + large.width / 2 - (small.x + small.width / 2))).toBeLessThan(2);
  expect(large.x + large.width).toBeLessThanOrEqual(wall.x + wall.width);
  await slot(page, "04a1b2c3");
  await expect(tray(page)).toHaveCount(0);
  /* Taken back out: the question is open again, but nobody asked it aloud. */
  await slot(page, null);
  await expect(tray(page)).toBeVisible();
  await expect(tray(page)).not.toHaveClass(/asked/);
});

test("a card at the slot answers the question, is said back, and stays once the appointment has begun", async ({ page }) => {
  await at(page, "15:30");
  await openBoard(page, afternoon("15:00", "16:00"));
  await slot(page, "04a1b2c3");
  await expect.poll(() => spoken(page)).toEqual(["Du hast Spielplatz ausgesucht."]);
  await expect(tray(page)).toHaveCount(0);
  await page.keyboard.press("Space");
  /* And no "Heute ist nichts mehr geplant" behind it: the afternoon it would be
     called over by is the one being announced as happening. */
  await expect.poll(() => spoken(page)).toEqual([
    "Du hast Spielplatz ausgesucht.",
    "Es ist Dienstagnachmittag.",
    "Jetzt ist Spielplatz. Das hast du ausgesucht.",
  ]);
  /* Taken out again: the afternoon is already happening, so the answer stays. */
  await slot(page, null);
  await expect(tray(page)).toHaveCount(0);
  await expect.poll(() => spoken(page)).toHaveLength(3);
});

test("taking the card out before the appointment begins takes the answer back", async ({ page }) => {
  await at(page, "15:30");
  await openBoard(page, afternoon("16:00", "17:00"));
  await expect(tray(page)).toBeVisible();
  await slot(page, "04A1B2C3");
  await expect.poll(() => spoken(page)).toEqual(["Du hast Spielplatz ausgesucht."]);
  await expect(tray(page)).toHaveCount(0);
  await slot(page, null);
  await expect.poll(() => spoken(page)).toEqual(["Du hast Spielplatz ausgesucht.", "Was möchtest du tun?"]);
  await expect(tray(page)).toBeVisible();
});

test("a card that answers nothing is refused out loud, and an unknown tag is named for the parent", async ({ page }) => {
  await at(page, "15:30");
  await openBoard(page, afternoon("15:00", "16:00"));
  await slot(page, "04C3D4E5");
  await expect.poll(() => spoken(page)).toEqual([
    "Zähneputzen steht gerade nicht zur Auswahl. Du kannst Spielplatz oder Laufrad fahren wählen.",
  ]);
  /* The tray turns red, and the question is still open. */
  await expect(tray(page)).toHaveCSS("background-color", "rgb(232, 80, 60)");
  await expect(tray(page)).toBeVisible();
  await slot(page, "DEADBEEF");
  await expect(page.getByText("Unbekannte Karte: DEADBEEF")).toBeVisible();
  await expect.poll(() => spoken(page)).toHaveLength(2);
  expect((await spoken(page))[1]).toBe("Diese Karte steht gerade nicht zur Auswahl. Du kannst Spielplatz oder Laufrad fahren wählen.");
});

/* ## The screen */

test("Ctrl+Shift+F asks for the whole screen and keeps it lit, and asks again to give both back", async ({ page }) => {
  await stubScreen(page);
  await openBoard(page, week());
  await page.keyboard.press("Control+Shift+F");
  await expect.poll(() => screen(page)).toEqual({ entered: 1, left: 0, locks: ["screen"], released: 0 });
  await page.keyboard.press("Control+Shift+F");
  await expect.poll(() => screen(page)).toEqual({ entered: 1, left: 1, locks: ["screen"], released: 1 });
  /* A bare F is somebody typing, not somebody asking for the screen. */
  await page.keyboard.press("f");
  await page.keyboard.press("Shift+F");
  expect(await screen(page)).toEqual({ entered: 1, left: 1, locks: ["screen"], released: 1 });
});

/* ## Arriving */

test("a first load that lost its bundle tries again by itself, and the board arrives", async ({ page }) => {
  /* The wall at boot: the page came, the code behind it did not — the WLAN was
     a second late. Nobody stands there to press F5. */
  await offline(page);
  let refused = 0;
  await page.route("**/src/main.ts", route => (refused++ === 0 ? route.abort() : route.fallback()));
  await page.goto("/");
  await expect(page.getByText("Diese Woche ist noch nichts geplant.")).toBeVisible({ timeout: 15_000 });
  expect(refused).toBe(2);
});

/* ## The weather */

/* Open-Meteo answered here, never asked: a wet morning that clears up at noon,
   for whatever day the board asks about. Only today's hours are invented, and
   no place in them is anybody's. */
async function openMeteo(page: Page): Promise<string[]> {
  const asked: string[] = [];
  /* After `offline`, so that it is asked first: Playwright tries routes in reverse
     order of registration. `openBoard` would register `offline` again, after this,
     so the weather tests open the board by hand. */
  await offline(page);
  await page.route("https://api.open-meteo.com/v1/forecast?**", route => {
    const url = new URL(route.request().url());
    asked.push(url.search);
    const date = url.searchParams.get("start_date")!;
    /* The page runs in Europe/Berlin and its clock stands in September, so local
       midnight is summer time. Epoch seconds, as the request asks for. */
    const midnight = Date.parse(`${date}T00:00:00+02:00`) / 1000;
    const hours = Array.from({ length: 24 }, (_, h) => h);
    return route.fulfill({ json: { hourly: {
      time: hours.map(h => midnight + h * 3600),
      temperature_2m: hours.map(() => 14.4),
      weather_code: hours.map(h => (h <= 10 ? 61 : h >= 18 ? 0 : 2)),
      is_day: hours.map(h => (h >= 18 ? 0 : 1)),
    } } });
  });
  return asked;
}

async function openWith(page: Page, data: Seed): Promise<void> {
  await page.goto("/");
  await expect(page.getByText("Diese Woche ist noch nichts geplant.")).toBeVisible();
  await seed(page, data);
  await page.reload();
  await expect(board(page).getByText("DI", { exact: true })).toBeVisible();
}

test("with the weather switched on, today's head carries it and the announcement says it after the day", async ({ page }) => {
  const asked = await openMeteo(page);
  await openWith(page, { ...week(), settings: { voice: VOICE, weather: { lat: 51.2, lon: 10.4 } } });
  const mark = column(page, "DI").locator("header .weather");
  await expect(mark).toHaveAttribute("data-sky", "regen");
  await expect(mark).toContainText("14°");
  /* Only today: the other six days carry no weather. */
  await expect(board(page).locator(".weather")).toHaveCount(1);
  expect(asked.some(query => query.includes("latitude=51.2") && query.includes("longitude=10.4"))).toBe(true);
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toEqual([
    "Es ist Dienstagmorgen.",
    "Draußen regnet es, und später scheint die Sonne.",
    "Jetzt ist Kindergarten.",
    "Danach kommt Turnen.",
  ]);
});

test("without a place the board shows no weather and asks nobody for one", async ({ page }) => {
  const asked = await openMeteo(page);
  await openWith(page, week());
  await expect(column(page, "DI")).toContainText("09:30");
  await expect(board(page).locator(".weather")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toHaveLength(3);
  expect(asked).toEqual([]);
});

test("where Open-Meteo cannot be reached the board shows nothing rather than an old answer", async ({ page }) => {
  /* `offline` refuses every other host, Open-Meteo included. */
  await openBoard(page, { ...week(), settings: { voice: VOICE, weather: { lat: 51.2, lon: 10.4 } } });
  await expect(column(page, "DI")).toContainText("09:30");
  await expect(board(page).locator(".weather")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Kindergarten.", "Danach kommt Turnen."]);
});

test("a visit from one Sunday evening to the next Sunday morning is one bar, from the evening to the morning", async ({ page }) => {
  /* ADR 007: in the band from its first day to its last, and on those two days
     only across the part of the day it is there for. */
  const oma = person("Oma");
  const visit: Series = { id: "besuch", pattern: { kind: "daily" }, from: WEEK[6], until: "2026-09-13", allDay: true,
    arrives: "18:00", leaves: "10:00", skipped: [], createdAt: 0, updatedAt: 0,
    shape: { symbols: [symbol("Besuch")], options: [], people: [oma.id], showPeople: false } };
  await openBoard(page, { series: [visit], people: [oma], appointments: [kita(WEEK[1])] });
  /* The week it starts in: the bar on Sunday only, beginning most of the way
     across the day, and nothing in Sunday's column. */
  await expect(bars(page)).toHaveCount(1);
  await expect(cards(column(page, "SO"))).toHaveCount(0);
  const sunday = await box(column(page, "SO"));
  const evening = await box(bars(page).locator(".span__fill"));
  expect(evening.x).toBeGreaterThan(sunday.x + sunday.width * .6);
  expect(evening.x + evening.width).toBeGreaterThan(sunday.x + sunday.width - 2);

  /* On the Sunday itself the rail stands in the bar's way: the evening is still
     the last part of the day, not of the rail. */
  await at(page, "15:00", WEEK[6]);
  await page.reload();
  await expect(bars(page)).toHaveCount(1);
  const today = await box(column(page, "SO"));
  const tonight = await box(bars(page).locator(".span__fill"));
  expect(tonight.x).toBeGreaterThan(today.x + today.width * .6);

  /* The week after: one bar from the very start of Monday to early on Sunday —
     and on that Sunday, with the rail before it, as well. */
  for (const [time, date] of [["09:30", "2026-09-08"], ["08:00", "2026-09-13"]] as const) {
    await at(page, time, date);
    await page.reload();
    await expect(board(page).getByText("DI", { exact: true })).toBeVisible();
    await expect(bars(page)).toHaveCount(1);
    await expect(bars(page)).toHaveClass(/span--from/);
    await expect(cards(column(page, "SO"))).toHaveCount(0);
    const next = await box(column(page, "SO"));
    const fills = bars(page).locator(".span__fill");
    await expect(fills).toHaveCount(2);
    const morning = await box(fills.last());
    expect(morning.x).toBeLessThan(next.x + 2);
    expect(morning.x + morning.width).toBeLessThan(next.x + next.width * .4);
    expect(morning.width).toBeGreaterThan(next.width * .1);
  }
});
test("a stretch said out loud is lifted on today alone, like a card, with its picture all there", async ({ page }) => {
  await holdSpeech(page);
  const visit: Series = { id: "besuch", pattern: { kind: "daily" }, from: WEEK[1], until: "2026-09-13", allDay: true,
    arrives: "18:00", leaves: "10:00", skipped: [], createdAt: 0, updatedAt: 0,
    shape: { title: "Malte zu Besuch", symbols: [symbol("Besuch")], options: [], people: [], showPeople: false } };
  await at(page, "19:00", WEEK[1]);
  await openBoard(page, { series: [visit], settings: { voice: VOICE }, appointments: [kita(WEEK[2])] });
  await expect(bars(page)).toHaveClass(/span--timed/);
  await page.keyboard.press("Space");
  await expect.poll(() => spoken(page)).toEqual(["Es ist Dienstagabend."]);
  await next(page);
  await expect.poll(() => spoken(page)).toEqual(["Es ist Dienstagabend.", "Heute ist Malte zu Besuch."]);
  await expect(bars(page)).toHaveClass(/saying/);
  /* Lifted on today alone, like a card: today widens and no other day does, and
     the picture stands whole inside today. */
  const lift = bars(page).locator(".span__lift");
  await expect(lift).toHaveCount(1);
  const today = await box(column(page, "DI")), picture = await box(lift.locator(".badge"));
  expect(picture.x).toBeGreaterThanOrEqual(today.x - 4);
  expect(picture.x + picture.width).toBeLessThanOrEqual(today.x + today.width + 4);
  expect(picture.width).toBeGreaterThan(today.width * .4);
  expect((await box(column(page, "MI"))).width).toBeLessThan(today.width * .5);
  /* The rest of the bar stays a bar. */
  expect((await box(bars(page).locator(".span__fill").last())).height).toBeLessThan(60);
});


test("a Feiertag over two days is one bar across both", async ({ page }) => {
  await at(page, "09:30", "2026-12-22");
  const christmas: Series = {
    id: "feiertag-weihnachten", pattern: { kind: "holiday", holiday: "weihnachten", land: "BY" },
    from: "2026-12-01", until: "2126-12-31", skipped: [], allDay: true, createdAt: 0, updatedAt: 0,
    shape: { title: "Weihnachten", speech: "Heute ist Weihnachten.", symbols: [symbol("Weihnachten")], options: [], people: [], showPeople: false },
  };
  await openBoard(page, { series: [christmas] });
  await expect(bars(page)).toHaveCount(1);
  const [friday, saturday, drawn] = await Promise.all([box(column(page, "FR")), box(column(page, "SA")), box(bars(page))]);
  expect(drawn.x).toBeGreaterThanOrEqual(friday.x - 1);
  expect(drawn.x + drawn.width).toBeLessThanOrEqual(saturday.x + saturday.width + 1);
  expect(drawn.width).toBeGreaterThan(friday.width);
});
