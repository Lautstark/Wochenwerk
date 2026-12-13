/* The board's standing sentences, spoken into its own cache before anybody presses.

   A sentence the board has never said is sent to the voice at the press, and with
   Azure that is a request to Microsoft in the middle of an announcement: a pause
   in front of the child, between the day and the weather. The calendar prepares
   sentences when they are planned, but into its own browser's cache, and the
   board on the wall is another browser. The weather made this matter: 54
   sentences, one of them new on most days. So the board prepares the ones that
   belong to no appointment itself (`standing` in announce.ts): once for each
   voice it is given, since the voice now comes from the folder and may change
   under it (ADR 008).

   Pure, so a test can hand in the voice, the preparing and the sentences. The
   board wires it in main.ts. */

export type Readying = {
  /** The voice the board speaks with now, as the settings say. */
  voice: () => Promise<string | undefined>;
  /** Speak these into the cache; how many would not. Cached ones cost a lookup. */
  prepare: (texts: readonly string[]) => Promise<{ failed: number }>;
  texts: () => string[];
};

/**
 * One look: prepares everything for the current voice unless that has already
 * been done in full. Done in full means nothing failed: a board that booted
 * before its network did tries again at the next look, and then only asks for
 * what is still missing.
 */
export function keepReady({ voice, prepare, texts }: Readying): () => Promise<void> {
  let ready: string | undefined;
  let running: Promise<void> | undefined;
  return () => (running ??= (async () => {
    try {
      const now = await voice();
      if (!now || now === ready) return;
      const { failed } = await prepare(texts());
      if (!failed) ready = now;
    } finally { running = undefined; }
  })());
}
