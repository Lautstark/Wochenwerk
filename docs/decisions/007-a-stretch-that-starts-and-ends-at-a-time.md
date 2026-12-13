# ADR 007: A stretch that starts and ends at a time

**Status: built, 2026-12-13.**

## Context

A guest arrives on Sunday at six in the evening and leaves on the Sunday after
at ten in the morning. The calendar could say this only as one of two things,
and both are wrong:

- **a stretch of all-day days**, Sunday to Sunday. Then the board shows Oma at
  the head of the first Sunday from the moment the child gets up, and at the
  head of the last one all afternoon after she has gone. The announcement says
  *und Oma kommt* at breakfast on the day she left.
- **a timed appointment on one day.** An appointment is one day; `end` before
  `start` is corrected to a quarter of an hour by the save.

A stretch is a daily batch of all-day records (`Series` with `pattern: daily`
and `allDay`, see data-model.md), expanded when a week is read, with the
days somebody edited stored on their own. `runsOf` puts those days back
together into a bar. It has no way to say *from when* on its first day or
*until when* on its last.

Records are files in a shared folder that several devices read (ADR 002), and
two changes to one record are merged field by field (ADR 006). Whatever is added
has to be readable by a browser still running the code from before it, and has
to merge like any other field.

## Decision

**1. The times belong to the stretch, not to a day.** A `Series` carries two
optional fields: `arrives`, the time on its first day (`from`) at which the
stretch begins, and `leaves`, the time on its last day (`until`) at which it
ends. Both `HH:MM`, both absent on every stretch written before this. The
shape stays all-day and `allDay` stays true: a timed stretch is still a stretch
of days, and the batch is still asked about as one (*Mehrtägiger Termin*).

Rejected: a single record with an end date. Every reader finds a week by the
`date` index, and a record dated on the first Sunday is invisible from the
second week. Also rejected: a first and a last record that carry an open edge,
`start` without `end` and `end` without `start`. That reads as a broken record
to every line of code that has ever drawn a card, and to the board on the wall
until it reloads.

**2. The two edge days are drawn in the column, with their edge filled in.**
`expand` gives the first day `start: arrives` and the last day `end: leaves`,
like any timed appointment, and fills the other end with the edge of the
board's day: the evening of the first day ends at `board.to`, bedtime, and the
morning of the last day begins at `board.from`, getting up. That is the stretch
as a two-year-old lives it. Oma comes at supper and is there until bed. On the
last morning she is there from getting up until ten. Between those two days she
is there all day, and those days are the bar.

Each edge day is marked with `part: "first"` or `part: "last"` on the
appointment. That is what tells the readers that the filled-in edge is not an
ending: the evening card does not finish at bedtime, and the morning card did
not start at seven. A browser on the old code sees two ordinary timed
appointments and a bar between them. Nothing breaks there, and it is close to
right.

A first day edited on its own is stored with its filled-in times and its
`part`, like any edited day. Changing the stretch's times rewrites the edge days
stored for it.

**3. The edge days are spoken as the day, not as a running appointment.** A
visit is a fact about the day, and the day sentence already says it: *Es ist
Sonntagnachmittag, und Oma kommt.* The first day says that all day, before
and after six. The last day says that she leaves, *…, und Oma fährt heute
wieder*, until the stretch ends, and nothing about it afterwards. A stretch with
a sentence of its own (*Heute ist Ferienlager*) says it on the first day, and on
the last day until it ends. The *now* and *next* slots never see an edge day.
Otherwise the evening card would be announced as *Besuch ist gleich fertig* at a
quarter past eight. Saying *gleich kommt Oma* at quarter to six would also need
a time, and speech.md bans times. A stretch away is away from the first day on,
and home again at the end time on the last day, so *bald fahren wir weg* is free
to talk about the next absence from that minute.

**4. A split keeps each time on the half it belongs to.** *Diesen und alle
folgenden Tage* cuts a batch in two. The earlier half keeps `arrives` and loses
`leaves`, because its new last day is not the day anybody leaves. The later half
keeps `leaves` and loses `arrives`. Deleting the tail of a stretch ends it all
day on its new last day, for the same reason.

## Consequences

- An older browser reads a timed stretch as before, plus two cards it does not
  know are part of the bar. Nothing it writes removes the new fields: a series it
  never edits keeps them, and a series it edits is merged field by field (ADR
  006).
- The filled-in edge of a stored edge day is the board's day window at the time
  it was stored. If `board.from` or `board.to` change, a stored edge day keeps
  the old one until it is edited again.
- A stretch of one day with both times is just a timed appointment. The editor
  writes a plain appointment there and never a batch.
