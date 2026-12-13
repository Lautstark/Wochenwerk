/* Asking Open-Meteo for today's weather, and holding the answer. What the answer
   means is weather.ts; this is only how it arrives.

   Off unless the household switched it on and gave a place: a request leaves the
   house only then, and it carries a coarse place, the browser's time zone and
   nothing else — no appointment, no name, no word of the calendar. Open-Meteo
   (OpenMeteo GmbH, Switzerland) needs no key for non-commercial use and answers a
   browser directly, so there is no server of ours in between, as everywhere else
   in this product. Its forecast for Germany is built on DWD's ICON models. It
   keeps webserver logs, coordinates included, for ninety days: that is why the
   place is coarse before it leaves, and why Legal.svelte says so.

   At most once an hour, and the last answer is held. Where it is older than a few
   hours — the Wyse lost its network, the service was down — the board shows no
   weather and says none rather than an old one. */
import { settings } from "./db.js";
import { iso, type Settings } from "./model.js";
import { hoursOf, weatherAt, type Answer, type Hour, type Weather } from "./weather.js";

const ENDPOINT = "https://api.open-meteo.com/v1/forecast";
/** How often a fresh answer is asked for while the last one is good. */
const EVERY = 60 * 60_000;
/** How long after a request the next is tried for the same place and day. */
const RETRY = 10 * 60_000;
/** Past this an answer is not shown at all. */
export const STALE = 3 * 60 * 60_000;

type Place = NonNullable<Settings["weather"]>;
/* One decimal is about ten kilometres: enough to tell the coast from the hills,
   and not a street. Rounded at the door as well as where it is typed, so a place
   that reached the record some other way still leaves the house coarse. */
export const coarse = (value: number) => Math.round(value * 10) / 10;
const placeKey = (place: Place) => `${coarse(place.lat)},${coarse(place.lon)}`;

let held: { place: string; date: string; at: number; hours: Hour[] } | undefined;
/* The last request: when, and for which place and day. The wait after it is for
   that place and day only — it keeps a board that cannot reach the service from
   asking every minute. A place typed anew, or a new day, is asked for at the
   next draw: the board runs in a tab of its own, where the settings' own
   forgetWeather() never arrives, and without this it stood empty for up to ten
   minutes after the place was changed. */
let tried = { at: 0, what: "" };
let asking: Promise<void> | undefined;
const told = new Set<() => void>();

/** Be told when a new answer has arrived, so the board can draw it. */
export function onWeather(listener: () => void): () => void {
  told.add(listener);
  return () => told.delete(listener);
}

/** The request, as a URL. Exported so that a test can see exactly what leaves. */
export function requestFor(place: Place, at: Date): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  /* Today only, three variables only, and times as plain epoch seconds so that
     no local time has to be parsed back. */
  const query = new URLSearchParams({
    latitude: String(coarse(place.lat)), longitude: String(coarse(place.lon)),
    hourly: "temperature_2m,weather_code,is_day",
    start_date: iso(at), end_date: iso(at), timezone: zone, timeformat: "unixtime",
  });
  return `${ENDPOINT}?${query}`;
}

async function ask(place: Place, at: Date): Promise<void> {
  const key = placeKey(place), now = at.getTime(), what = `${key}@${iso(at)}`;
  const fresh = held && held.place === key && held.date === iso(at) && now - held.at < EVERY;
  if (fresh || asking || (tried.what === what && now - tried.at < RETRY)) return;
  tried = { at: now, what };
  asking = (async () => {
    try {
      const response = await fetch(requestFor(place, at), { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return;
      const hours = hoursOf(await response.json() as Answer);
      if (!hours.length) return;
      held = { place: key, date: iso(at), at: now, hours };
      for (const listener of told) listener();
    } catch { /* Offline, or the service is down. The held answer ages out by itself. */ }
    finally { asking = undefined; }
  })();
  await asking;
}

/**
 * Today's weather at `at`, from what is held — never waiting on the network.
 * A press must not hang on a request, and the board draws every minute; both
 * read what is here and, where it is due, start asking in the background.
 */
export async function weatherNow(at: Date): Promise<Weather | undefined> {
  const place = (await settings()).weather;
  if (!place) { held = undefined; return undefined; }
  void ask(place, at);
  if (!held || held.place !== placeKey(place) || at.getTime() - held.at > STALE) return undefined;
  return weatherAt(held.hours, at);
}

/** Forget what is held. For tests, and for a place that was changed. */
export function forgetWeather(): void {
  held = undefined;
  tried = { at: 0, what: "" };
}
