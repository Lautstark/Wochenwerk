/* What the weather is today, worked out from Open-Meteo's hourly forecast and
   nothing else. See docs/speech.md for what is said about it and docs/ux.md for
   how it is drawn.

   Like announce.ts this derives and does not fetch: no network, no DOM, no clock
   of its own. The answer and the moment are handed in, so a test can hand in a
   fixture and any minute of it. Fetching and holding the answer is forecast.ts.

   The point is to say very little. A child of two holds a handful of weathers —
   sun, grey, rain, snow, a thunderstorm — and whether it is cold. So everything
   the forecast knows is folded down to that, and the rest is thrown away on
   purpose: only three of Open-Meteo's hourly variables are asked for at all. */

/** One hour of the forecast, as much of it as is read here. */
export type Hour = {
  /** The start of the hour, in milliseconds since the epoch. */
  at: number;
  temperature: number | null;
  /** The WMO weather code Open-Meteo gives the hour. */
  code: number | null;
  /** Whether the sun is up in that hour; null where the answer did not say. */
  day: boolean | null;
};

/** Open-Meteo's answer, as much of it as is read: columns, one entry per hour. */
export type Answer = {
  hourly?: {
    /** Seconds since the epoch, because the request asks for `timeformat=unixtime`. */
    time?: unknown;
    temperature_2m?: unknown;
    weather_code?: unknown;
    is_day?: unknown;
  };
};

const column = (values: unknown, length: number): unknown[] =>
  Array.isArray(values) && values.length === length ? values : Array.from({ length });
const numberOr = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * Open-Meteo's columns turned into hours. An answer that is not shaped like one
 * is no hours, and so no weather: nothing is guessed from half an answer.
 */
export function hoursOf(answer: Answer | null | undefined): Hour[] {
  const hourly = answer?.hourly;
  if (!hourly || !Array.isArray(hourly.time)) return [];
  const length = hourly.time.length;
  const temperatures = column(hourly.temperature_2m, length), codes = column(hourly.weather_code, length), days = column(hourly.is_day, length);
  return hourly.time.flatMap((time, index) => {
    const seconds = numberOr(time);
    if (seconds == null) return [];
    const day = numberOr(days[index]);
    return [{ at: seconds * 1000, temperature: numberOr(temperatures[index]), code: numberOr(codes[index]), day: day == null ? null : day === 1 }];
  });
}

/** What the sky is doing, in the words a child has for it. */
export type Sky = "sonne" | "wolken" | "regen" | "schnee" | "gewitter" | "nacht";
export const SKIES: readonly Sky[] = ["sonne", "wolken", "regen", "schnee", "gewitter", "nacht"];
/** What the rest of the day brings, where that differs: a sky, or the rain stopping. */
export type Later = "sonne" | "wolken" | "regen" | "schnee" | "gewitter" | "trocken";
/** Said only at the ends. In between, temperature is not news. */
export type Feel = "kalt" | "warm" | "heiß";

export type Weather = {
  sky: Sky;
  /** Degrees Celsius, rounded. Drawn on the board, never said. */
  temperature: number;
  feel?: Feel;
  later?: Later;
};

/* Where *kalt* starts and *warm* and *heiß* begin, in degrees. A coat at five, no
   jacket at twenty, a hat against the sun at twenty-seven. Between them nothing is
   said: a mild day is not something a child needs telling. */
const COLD = 5, WARM = 20, HOT = 27;
export const feelOf = (degrees: number): Feel | undefined =>
  degrees <= COLD ? "kalt" : degrees >= HOT ? "heiß" : degrees >= WARM ? "warm" : undefined;

const WET: readonly Sky[] = ["gewitter", "schnee", "regen"];
export const wet = (sky: Sky | Later | undefined) => !!sky && (WET as readonly string[]).includes(sky);

/* One hour, one word, from its WMO code. Precipitation first, because rain under
   a bright sky is rain to a child; then day or night; then grey. Drizzle, sleet,
   freezing rain and hail are rain at this age — wet, and coming down. A code that
   is not in the table, or a clear sky with no word on whether it is day, is
   unknown rather than guessed. */
const THUNDER = [95, 96, 97, 99];
const SNOW = [71, 73, 75, 77, 85, 86];
const RAIN = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82];
/** Clear, mainly clear, partly cloudy: the sun is out, or it is a clear night. */
const CLEAR = [0, 1, 2];
/** Overcast and fog. */
const GREY = [3, 45, 48];

export function skyOf(hour: Hour): Sky | undefined {
  const { code, day } = hour;
  if (code == null) return undefined;
  if (THUNDER.includes(code)) return "gewitter";
  if (SNOW.includes(code)) return "schnee";
  if (RAIN.includes(code)) return "regen";
  if (CLEAR.includes(code)) return day == null ? undefined : day ? "sonne" : "nacht";
  /* A grey sky after dark is not grey to anybody standing under it. */
  if (GREY.includes(code)) return day === false ? "nacht" : "wolken";
  return undefined;
}

/* What *später* reaches: from two hours on — the next hour is now, as far as a
   child is concerned — to the evening, when the board stops talking about the
   day. The same eight o'clock the board's own window ends near. */
const AFTER = 2 * 60 * 60_000;
const EVENING = 20;
const HOUR = 60 * 60_000;

/**
 * Today's weather at `at`, or nothing where the records do not cover this hour.
 * Nothing is better than an old answer: a sun drawn over a rainy afternoon is a
 * board that lies, and it lies in front of the child.
 */
export function weatherAt(hours: readonly Hour[], at: Date): Weather | undefined {
  const time = at.getTime();
  const dated = hours
    .map(hour => ({ hour, at: hour.at }))
    .filter(item => Number.isFinite(item.at))
    .sort((a, b) => a.at - b.at);
  const current = dated.filter(item => item.at <= time && time - item.at < HOUR).at(-1);
  if (!current || current.hour.temperature == null) return undefined;
  const sky = skyOf(current.hour);
  if (!sky) return undefined;
  const temperature = Math.round(current.hour.temperature);
  const evening = new Date(at); evening.setHours(EVENING, 0, 0, 0);
  const ahead = dated
    .filter(item => item.at >= time + AFTER && item.at < evening.getTime())
    .map(item => skyOf(item.hour))
    .filter((one): one is Sky => !!one);
  const later = laterOf(sky, ahead);
  const feel = feelOf(temperature);
  return { sky, temperature, ...(feel ? { feel } : {}), ...(later ? { later } : {}) };
}

/* What the rest of the day does, said only where it changes something.

   Rain is what a child is told about first, so two wet hours are enough to make
   the afternoon a wet one — one, where there is only an hour or two left to speak
   of — and the heaviest of them names it. Otherwise the sun wins where it shows
   at least as often as the grey. And where it is wet now and stops later, that is
   the thing worth saying, whether or not the sun comes out after it. */
export function laterOf(now: Sky, ahead: readonly Sky[]): Later | undefined {
  if (!ahead.length) return undefined;
  const wets = ahead.filter(sky => wet(sky));
  let later: Later | undefined;
  if (wets.length >= Math.min(2, ahead.length)) later = WET.find(sky => wets.includes(sky))! as Later;
  else {
    const suns = ahead.filter(sky => sky === "sonne").length, greys = ahead.filter(sky => sky === "wolken").length;
    later = suns > 0 && suns >= greys ? "sonne" : wet(now) ? "trocken" : greys > 0 ? "wolken" : undefined;
  }
  if (later === now) return undefined;
  /* Grey after dark is not news: it is the morning arriving, and it would be
     said on every winter morning there is. */
  if (now === "nacht" && later === "wolken") return undefined;
  return later;
}

/**
 * Every turn a day can take: each sky now, with each thing `laterOf` can say
 * about the rest of it. Asked of `laterOf` itself rather than written out a
 * second time, so the sentences prepared ahead of a press are always the ones
 * that can be said.
 *
 * `laterOf` reads only which skies lie ahead and how many of each, and every
 * answer it gives is reached with two hours ahead at most. Three is a margin;
 * a test checks that a longer afternoon finds nothing new.
 */
export function turns(depth = 3): { sky: Sky; later: Later | undefined }[] {
  const aheads: Sky[][] = [[]];
  for (let length = 1, last: Sky[][] = [[]]; length <= depth; length++)
    aheads.push(...(last = last.flatMap(ahead => SKIES.map(sky => [...ahead, sky]))));
  const found = new Map<string, { sky: Sky; later: Later | undefined }>();
  for (const sky of SKIES) for (const ahead of aheads) {
    const later = laterOf(sky, ahead);
    found.set(`${sky}/${later ?? ""}`, { sky, later });
  }
  return [...found.values()];
}

/** The temperature as the board writes it: a real minus sign, and degrees. */
export const degrees = (temperature: number) => `${temperature < 0 ? "−" : ""}${Math.abs(temperature)}°`;
