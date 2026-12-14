import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { announce, vocabulary, weatherLine, weatherSentences, type Household } from "../src/announce.js";
import { degrees, hoursOf, laterOf, skyOf, turns, weatherAt, type Answer, type Hour, type Weather } from "../src/weather.js";
import type { Appointment, Card } from "../src/model.js";

/* An Open-Meteo answer, in the shape the request asks for, for an invented Monday
   in December: snow until late morning, sun around noon, a clear cold night from
   four. The place in it is a placeholder; nothing here is anybody's weather. */
const answer = JSON.parse(readFileSync(new URL("./fixtures/open-meteo-schnee.json", import.meta.url), "utf8")) as Answer;
const fixture = { weather: hoursOf(answer) };
const MONDAY = "2026-12-14";
const at = (time: string) => new Date(`${MONDAY}T${time}:00+01:00`);
/* The announcement reads the wall clock, as every other announce test does, so it
   is given local time; the forecast is a list of instants and keeps the offset.
   With the offset on both, a runner in UTC heard 07:30 and no Kita yet. */
const local = (time: string) => new Date(`${MONDAY}T${time}`);

const hour = (time: string, fields: Partial<Hour>): Hour =>
  ({ at: Date.parse(`${MONDAY}T${time}:00+01:00`), temperature: 8, code: 3, day: true, ...fields });
/* A day of hours, all alike except where `change` says otherwise. */
const day = (base: Partial<Hour>, change: Record<number, Partial<Hour>> = {}): Hour[] =>
  Array.from({ length: 24 }, (_, h) => hour(`${String(h).padStart(2, "0")}:00`, { ...base, ...change[h] }));

const house: Household = { cards: new Map(), people: new Map() };
const said = (weather: Weather | undefined) => weatherLine(weather).map(line => line.text)[0];

describe("one hour, one word", () => {
  const sky = (code: number, day: boolean | null = true) => skyOf(hour("12:00", { code, day }));

  it("folds every WMO code into the handful of weathers a child has", () => {
    for (const code of [95, 96, 97, 99]) expect(sky(code), String(code)).toBe("gewitter");
    for (const code of [71, 73, 75, 77, 85, 86]) expect(sky(code), String(code)).toBe("schnee");
    /* Drizzle, freezing rain and showers are rain at this age: wet, and coming down. */
    for (const code of [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]) expect(sky(code), String(code)).toBe("regen");
    for (const code of [0, 1, 2]) expect(sky(code), String(code)).toBe("sonne");
    for (const code of [3, 45, 48]) expect(sky(code), String(code)).toBe("wolken");
  });

  it("calls a clear or grey sky after dark dark, because nobody under it sees grey", () => {
    expect(sky(0, false)).toBe("nacht");
    expect(sky(2, false)).toBe("nacht");
    expect(sky(3, false)).toBe("nacht");
    expect(sky(45, null)).toBe("wolken");
    /* Rain after dark is still rain: it is what falls that a child hears about. */
    expect(sky(61, false)).toBe("regen");
  });

  it("does not guess an hour the answer leaves open", () => {
    expect(sky(4)).toBeUndefined();
    expect(skyOf(hour("12:00", { code: null }))).toBeUndefined();
    /* Sun or a clear night: without the day flag nobody can say which. */
    expect(sky(0, null)).toBeUndefined();
  });
});

describe("reading Open-Meteo's columns", () => {
  it("turns them into hours, in epoch milliseconds", () => {
    expect(fixture.weather).toHaveLength(24);
    expect(fixture.weather[8]).toEqual({ at: Date.parse(`${MONDAY}T08:00:00+01:00`), temperature: -0.7, code: 73, day: true });
  });

  it("is no hours where the answer is not shaped like one", () => {
    expect(hoursOf(undefined)).toEqual([]);
    expect(hoursOf({})).toEqual([]);
    expect(hoursOf({ hourly: { time: "nope" } })).toEqual([]);
    /* A column of the wrong length is read as missing, not shifted against the hours. */
    expect(hoursOf({ hourly: { time: [0, 3600], temperature_2m: [1], weather_code: [3, 3], is_day: [1, 0] } }))
      .toEqual([{ at: 0, temperature: null, code: 3, day: true }, { at: 3_600_000, temperature: null, code: 3, day: false }]);
  });
});

describe("today's weather, from a real answer", () => {
  it("reads the hour it is in, and what the rest of the day does", () => {
    expect(weatherAt(fixture.weather, at("08:30"))).toEqual({ sky: "schnee", temperature: -1, feel: "kalt", later: "sonne" });
  });

  it("says nothing about later once the day has nothing left to change", () => {
    /* Noon is sunny and the afternoon past two is a clear night: no sun to promise,
       no rain to warn of. */
    expect(weatherAt(fixture.weather, at("13:10"))).toEqual({ sky: "sonne", temperature: 1, feel: "kalt" });
  });

  it("shows nothing where the answer does not cover this hour", () => {
    expect(weatherAt(fixture.weather, new Date("2026-12-16T09:00:00+01:00"))).toBeUndefined();
    expect(weatherAt([], at("09:00"))).toBeUndefined();
    expect(weatherAt([hour("09:00", { temperature: null })], at("09:30"))).toBeUndefined();
  });
});

describe("later", () => {
  it("is rain where two hours of it lie ahead, and the heaviest names it", () => {
    expect(laterOf("wolken", ["wolken", "regen", "regen", "wolken"])).toBe("regen");
    expect(laterOf("sonne", ["regen", "gewitter", "wolken"])).toBe("gewitter");
    /* One shower in an afternoon of grey is not a rainy afternoon. */
    expect(laterOf("wolken", ["wolken", "regen", "wolken", "wolken"])).toBeUndefined();
  });

  it("is the rain stopping, where it rains now and will not later", () => {
    expect(laterOf("regen", ["wolken", "wolken", "nacht"])).toBe("trocken");
    expect(laterOf("regen", ["sonne", "sonne", "wolken"])).toBe("sonne");
  });

  it("is said only where it changes something", () => {
    expect(laterOf("regen", ["regen", "regen"])).toBeUndefined();
    expect(laterOf("sonne", ["sonne", "wolken", "sonne"])).toBeUndefined();
    expect(laterOf("nacht", ["wolken", "wolken"])).toBeUndefined();
    expect(laterOf("nacht", ["sonne", "sonne", "wolken"])).toBe("sonne");
    expect(laterOf("sonne", [])).toBeUndefined();
  });

  it("is listed whole by turns, which a longer afternoon adds nothing to", () => {
    const key = (list: ReturnType<typeof turns>) => list.map(({ sky, later }) => `${sky}/${later ?? ""}`).sort();
    expect(key(turns(5))).toEqual(key(turns()));
    /* The turns the rules forbid are not among them. */
    expect(key(turns())).not.toContain("regen/regen");
    expect(key(turns())).not.toContain("sonne/trocken");
    expect(key(turns())).not.toContain("nacht/wolken");
    expect(key(turns())).not.toContain("regen/wolken");
    expect(key(turns())).toContain("schnee/sonne");
  });

  it("is read from two hours on and stops at eight in the evening", () => {
    /* Rain in the next hour is now as far as a child is concerned, and rain at
       nine at night is after the board stops talking about the day. */
    const soon = day({}, { 10: { code: 61 }, 21: { code: 61, day: false }, 22: { code: 61, day: false } });
    expect(weatherAt(soon, at("09:30"))!.later).toBeUndefined();
  });
});

describe("the sentence", () => {
  it("says what falls from the sky first, and what comes later after it", () => {
    expect(said({ sky: "schnee", temperature: -1, feel: "kalt", later: "sonne" })).toBe("Draußen schneit es, und später scheint die Sonne.");
    expect(said({ sky: "regen", temperature: 9, later: "trocken" })).toBe("Draußen regnet es, und später hört es auf.");
    expect(said({ sky: "sonne", temperature: 22, feel: "warm", later: "gewitter" })).toBe("Draußen scheint die Sonne, und später gewittert es.");
  });

  it("puts the cold before the grey, because the cold decides the coat", () => {
    expect(said({ sky: "wolken", temperature: 2, feel: "kalt", later: "regen" })).toBe("Draußen ist es kalt, und später regnet es.");
    expect(said({ sky: "wolken", temperature: 2, feel: "kalt" })).toBe("Draußen ist es kalt.");
    expect(said({ sky: "wolken", temperature: 12 })).toBe("Draußen ist es grau.");
    expect(said({ sky: "sonne", temperature: 30, feel: "heiß" })).toBe("Draußen scheint die Sonne, und es ist heiß.");
  });

  it("does not report the dark alone, and opens with it where something follows", () => {
    expect(said({ sky: "nacht", temperature: 10 })).toBeUndefined();
    expect(said({ sky: "nacht", temperature: 10, later: "sonne" })).toBe("Draußen ist es dunkel, und später scheint die Sonne.");
  });

  it("never says a number, and never more than two clauses", () => {
    for (const sentence of weatherSentences()) {
      expect(sentence).not.toMatch(/\d/);
      expect(sentence.split(", und").length).toBeLessThanOrEqual(2);
    }
  });

  it("is played from clips a recorder was handed", () => {
    const known = new Set(vocabulary());
    for (const sky of ["sonne", "wolken", "regen", "schnee", "gewitter", "nacht"] as const)
      for (const feel of [undefined, "kalt", "warm", "heiß"] as const)
        for (const later of [undefined, "sonne", "wolken", "regen", "schnee", "gewitter", "trocken"] as const)
          for (const line of weatherLine({ sky, temperature: 0, feel, later }))
            for (const part of line.parts) expect(known.has(part.say), part.say).toBe(true);
  });

  it("draws the temperature with a real minus sign", () => {
    expect(degrees(-1)).toBe("−1°");
    expect(degrees(0)).toBe("0°");
    expect(degrees(23)).toBe("23°");
  });
});

describe("in the announcement", () => {
  const kita = (extra: Partial<Appointment> = {}): Appointment =>
    ({ id: "kita", date: MONDAY, start: "08:00", end: "12:00", title: "Kita", symbols: [], options: [], people: [], showPeople: false, updatedAt: 0, ...extra });
  const snow = weatherAt(fixture.weather, at("08:30"));

  it("stands straight after the day, and before what is happening", () => {
    expect(announce([kita()], local("08:30"), house, { weather: snow }).map(line => line.text)).toEqual([
      "Es ist Montagmorgen.",
      "Draußen schneit es, und später scheint die Sonne.",
      "Jetzt ist Kita.",
    ]);
  });

  it("comes before what the day is, too: a visit, a holiday, a birthday", () => {
    /* Until 2026-12-14 *Heute ist Oma zu Besuch* was part of the day's own
       sentence, so the weather came after the day's news rather than after the
       day. */
    const visit = kita({ id: "oma", start: undefined, end: undefined, title: "Oma zu Besuch" });
    const lines = announce([visit, kita()], local("08:30"), house, { weather: snow });
    expect(lines.map(line => line.text)).toEqual([
      "Es ist Montagmorgen.",
      "Draußen schneit es, und später scheint die Sonne.",
      "Heute ist Oma zu Besuch.",
      "Jetzt ist Kita.",
    ]);
    expect(lines.map(line => line.about)).toEqual([undefined, "wetter", "oma", "kita"]);
  });

  it("points the board at the weather mark while it is said", () => {
    expect(announce([kita()], local("08:30"), house, { weather: snow })[1]!.about).toBe("wetter");
  });

  it("is left out when there is no weather, switched off or too old", () => {
    expect(announce([kita()], local("08:30"), house).map(line => line.text)).toEqual(["Es ist Montagmorgen.", "Jetzt ist Kita."]);
  });

  it("gives way to an open choice, which is the whole announcement", () => {
    const cards: Card[] = [{ id: "s", name: "Schlitten", updatedAt: 0 }, { id: "p", name: "Puzzle", updatedAt: 0 }];
    const home: Household = { cards: new Map(cards.map(card => [card.id, card])), people: new Map() };
    const open = kita({ title: "Vormittag", options: ["s", "p"] });
    expect(announce([open], local("08:30"), home, { weather: snow }).map(line => line.text))
      .toEqual(["Jetzt darfst du aussuchen: Schlitten oder Puzzle. Was möchtest du tun?"]);
  });
});

describe("asking Open-Meteo", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("asks nothing of anybody until a place is stored, and then only for that place, rounded", async () => {
    const { saveSettings } = await import("../src/db.js");
    const { forgetWeather, weatherNow, onWeather } = await import("../src/forecast.js");
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
    });
    forgetWeather();
    expect(await weatherNow(at("08:30"))).toBeUndefined();
    expect(asked).toEqual([]);

    await saveSettings({ weather: { lat: 51.234, lon: 10.449 } });
    const arrived = new Promise<void>(done => { const off = onWeather(() => { off(); done(); }); });
    /* The first draw has nothing to show yet: it never waits on the network. */
    expect(await weatherNow(at("08:30"))).toBeUndefined();
    await arrived;
    expect(asked).toHaveLength(1);
    const url = new URL(asked[0]!);
    expect(url.origin + url.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(url.searchParams.get("latitude")).toBe("51.2");
    expect(url.searchParams.get("longitude")).toBe("10.4");
    expect(url.searchParams.get("start_date")).toBe(MONDAY);
    expect(url.searchParams.get("end_date")).toBe(MONDAY);
    expect(url.searchParams.get("hourly")).toBe("temperature_2m,weather_code,is_day");
    /* No key, and nothing else of the household's: place, day, zone, shape. */
    expect([...url.searchParams.keys()].sort()).toEqual(["end_date", "hourly", "latitude", "longitude", "start_date", "timeformat", "timezone"]);
    expect(await weatherNow(at("08:30"))).toMatchObject({ sky: "schnee", temperature: -1 });

    /* A place typed anew is asked for at once, not after the wait that follows
       a request: the board has no way to hear that the settings forgot. */
    await saveSettings({ weather: { lat: 52.5, lon: 13.4 } });
    const moved = new Promise<void>(done => { const off = onWeather(() => { off(); done(); }); });
    expect(await weatherNow(at("08:35"))).toBeUndefined();
    await moved;
    expect(asked).toHaveLength(2);
    expect(new URL(asked[1]!).searchParams.get("latitude")).toBe("52.5");
    expect(await weatherNow(at("08:36"))).toMatchObject({ sky: "schnee" });

    /* Within the hour the held answer is read and nobody is asked again. */
    await weatherNow(at("09:10"));
    expect(asked).toHaveLength(2);

    /* Within the wait, a place that failed is not asked again every minute. */
    let failed = 0;
    vi.stubGlobal("fetch", async () => { failed++; throw new TypeError("offline"); });
    await saveSettings({ weather: { lat: 48.1, lon: 11.6 } });
    await weatherNow(at("09:20"));
    await weatherNow(at("09:21"));
    await weatherNow(at("09:25"));
    expect(failed).toBe(1);
    await weatherNow(at("09:31"));
    expect(failed).toBe(2);

    /* Hours later, with the network gone, an old answer is no answer. */
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    expect(await weatherNow(at("12:00"))).toBeUndefined();

    await saveSettings({ weather: undefined });
    expect(await weatherNow(at("12:30"))).toBeUndefined();
  });
});
