import { describe, expect, it, vi } from "vitest";
import { findPlaces, placesOf, type Answer } from "../src/geocode.js";

/* Invented places in Open-Meteo's shape. Nothing here is anybody's town. */
const answer: Answer = { results: [
  { name: "Musterstadt", latitude: 50.1234, longitude: 8.6789, admin1: "Hessen", country: "Deutschland", country_code: "DE" },
  { name: "Musterstadt-Mitte", latitude: 50.1411, longitude: 8.6612, admin1: "Hessen", country: "Deutschland", country_code: "DE" },
  { name: "Musterstadt", latitude: 47.31, longitude: 8.12, admin1: "Aargau", country: "Schweiz", country_code: "CH" },
  { name: "Stadtstaat", latitude: 53.55, longitude: 9.99, admin1: "Stadtstaat", country_code: "DE" },
  { name: "Ohne Ort" },
] };

describe("the place search", () => {
  it("offers each place once, coarse, with its state and country written out", () => {
    expect(placesOf(answer)).toEqual([
      { name: "Musterstadt", where: "Hessen, Deutschland", lat: 50.1, lon: 8.7 },
      { name: "Musterstadt", where: "Aargau, Schweiz", lat: 47.3, lon: 8.1 },
      { name: "Stadtstaat", where: "DE", lat: 53.6, lon: 10 },
    ]);
  });

  it("answers nothing when nothing was found", () => {
    expect(placesOf({})).toEqual([]);
  });

  it("asks only for a name worth asking for, and sends nothing else", async () => {
    const ask = vi.fn(async (_url: string) => new Response(JSON.stringify(answer)));
    expect(await findPlaces(" M ", ask as unknown as typeof fetch)).toEqual([]);
    expect(ask).not.toHaveBeenCalled();
    expect(await findPlaces("Musterstadt", ask as unknown as typeof fetch)).toHaveLength(3);
    const url = new URL(String(ask.mock.calls[0]![0]));
    expect(url.origin + url.pathname).toBe("https://geocoding-api.open-meteo.com/v1/search");
    expect([...url.searchParams.keys()].sort()).toEqual(["count", "format", "language", "name"]);
    expect(url.searchParams.get("name")).toBe("Musterstadt");
  });

  it("says so where the service cannot be reached", async () => {
    const ask = vi.fn(async () => new Response("", { status: 503 }));
    await expect(findPlaces("Musterstadt", ask as unknown as typeof fetch)).rejects.toThrow("503");
  });
});
