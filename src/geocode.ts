/* Finding the place the weather is asked for, by the name a household would say.

   Open-Meteo has a search of its own beside the forecast, so typing "Freiburg"
   costs no third service: the same provider, the same terms, the same logs. It
   finds towns by name well and postcodes only sometimes — 80331 is Munich, and
   10115, which is Berlin, comes back as New York — so it never decides on its
   own. It offers a short list with the state and the country written out, and a
   person picks. What is kept of the pick is its name and the place rounded to a
   tenth of a degree, as for everything else that leaves the house (forecast.ts).

   Nothing is asked until somebody presses search: a search per keystroke would
   send every half-typed name out of the house. */
import { coarse } from "./forecast.js";

const ENDPOINT = "https://geocoding-api.open-meteo.com/v1/search";

/** One place the search offers. `lat` and `lon` are already coarse. */
export interface Found { name: string; where: string; lat: number; lon: number }

type Result = { name?: string; latitude?: number; longitude?: number; admin1?: string; country?: string; country_code?: string };
export type Answer = { results?: Result[] };

/** What a search answered, as the list the panel shows. */
export function placesOf(answer: Answer): Found[] {
  const seen = new Set<string>();
  const found: Found[] = [];
  for (const result of answer.results ?? []) {
    if (!result.name || typeof result.latitude !== "number" || typeof result.longitude !== "number") continue;
    const lat = coarse(result.latitude), lon = coarse(result.longitude);
    /* Two districts of one town round to the same tenth of a degree and would be
       the same weather twice under two names. The first, which the service ranks
       highest, stands for both. */
    const key = `${lat},${lon}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const where = [result.admin1 && result.admin1 !== result.name ? result.admin1 : "", result.country ?? result.country_code ?? ""]
      .filter(Boolean).join(", ");
    found.push({ name: result.name, where, lat, lon });
  }
  return found;
}

/** Ask Open-Meteo for places by name or postcode. Throws where it cannot be reached. */
export async function findPlaces(query: string, ask: typeof fetch = fetch): Promise<Found[]> {
  const name = query.trim();
  if (name.length < 2) return [];
  const url = `${ENDPOINT}?${new URLSearchParams({ name, count: "6", language: "de", format: "json" })}`;
  const response = await ask(url);
  if (!response.ok) throw new Error(`Open-Meteo antwortet nicht (${response.status})`);
  return placesOf(await response.json() as Answer);
}
