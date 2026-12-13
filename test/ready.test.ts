import { describe, expect, it } from "vitest";
import { keepReady } from "../src/ready.js";
import { standing } from "../src/announce.js";

/* The board's standing sentences, prepared before anybody presses. See ready.ts. */

function board(failing = 0) {
  let voice: string | undefined = "azure:de-DE-AmalaNeural";
  let fails = failing;
  const asked: { voice: string | undefined; texts: number }[] = [];
  const look = keepReady({
    voice: async () => voice,
    prepare: async texts => {
      asked.push({ voice, texts: texts.length });
      const failed = fails > 0 ? 1 : 0;
      fails -= failed;
      return { failed };
    },
    texts: standing,
  });
  return { look, asked, change: (next: string | undefined) => { voice = next; } };
}

describe("the board's standing sentences", () => {
  it("are every weather sentence and every sentence that belongs to no appointment", () => {
    const texts = standing();
    expect(texts).toContain("Draußen schneit es, und später scheint die Sonne.");
    expect(texts).toContain("Es ist Dienstagmorgen.");
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("are prepared once for a voice, however often the minute comes round", async () => {
    const { look, asked } = board();
    await look();
    await look();
    await look();
    expect(asked).toEqual([{ voice: "azure:de-DE-AmalaNeural", texts: standing().length }]);
  });

  it("are prepared again for a voice that arrives from the folder", async () => {
    const { look, asked, change } = board();
    await look();
    change("azure:de-DE-KatjaNeural");
    await look();
    await look();
    expect(asked.map(item => item.voice)).toEqual(["azure:de-DE-AmalaNeural", "azure:de-DE-KatjaNeural"]);
  });

  it("are tried again where some would not render, as on a board that booted before its network", async () => {
    const { look, asked } = board(1);
    await look();
    await look();
    await look();
    expect(asked).toHaveLength(2);
  });

  it("are not asked for without a voice", async () => {
    const { look, asked, change } = board();
    change(undefined);
    await look();
    expect(asked).toEqual([]);
  });

  it("are prepared by one look at a time", async () => {
    const { look, asked } = board();
    await Promise.all([look(), look(), look()]);
    expect(asked).toHaveLength(1);
  });
});
