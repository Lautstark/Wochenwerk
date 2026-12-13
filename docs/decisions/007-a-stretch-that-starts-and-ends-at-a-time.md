# ADR 007: A stretch that starts and ends at a time

**Status: built, 2026-12-13.**

## Context

A guest arrives on Sunday at six in the evening and leaves on the Sunday after
at ten in the morning. The calendar could say this only as one of two things,
and both are wrong:

- **a stretch of all-day days**, Sunday to Sunday. Then the board shows Oma at
  the head of the first Sunday from the moment the child gets up, and at the
  head of the last one all afternoon after she has gone. The announcement says
  *Heute ist Oma da* at breakfast on the day she left.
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

**2. The two edge days stay in the band, and cover only their part of the day.**
`expand` gives the first day `start: arrives` and the last day `end: leaves`,
and fills in the other edge with the edge of the board's day: `board.to` on the
evening of the first day, `board.from` on the morning of the last. Each edge
day is marked with `part: "first"` or `part: "last"`. With that mark it is a day
of the bar (`banded`), not a card in the column. The bar is the visit, and
it runs from the first day to the last.

On those two days the bar reaches only across the part of the column the
stretch is there for. On the first Sunday it begins where six o'clock stands in
the board's day, most of the way across, and on the last Sunday it ends where
ten o'clock stands. The band has no clock. A two-year-old reads a bar that
starts late on Sunday and stops early on the next Sunday, and Malte is in it
from the moment the bar is. The calendar writes both ends into its own band
instead, with their day: *ab So 13.12. 18:00 · bis So 20.12. 10:00*.

An earlier version of this decision drew the two edge days as cards in the
column, from six until bedtime and from getting up until ten. That was right
about the hours and wrong about the visit. The bar was the visit everywhere
else and missing on the two days it started and ended, and the household said
so the same afternoon.

The filled-in edge keeps a reader that has never heard of `part` working: it
sees two ordinary timed cards and a bar between them. Nothing breaks there, and
it is close to right.

**3. The edge days are spoken as the day, not as a running appointment.** A
visit is a fact about the day, and the day sentence already says it: *Es ist
Sonntagabend. Heute ist Oma da.* The first day says that from six on, and
nothing before. A first version said it all day, and on the afternoon this
was first used the board said *Heute ist Malte zu Besuch* about a Malte who
was due at six. The last day says it until the stretch ends, and nothing
afterwards. A first version also had a guest's own clauses, *und Oma kommt* and
*und Oma fährt heute wieder*, for a visit with no picture; that shape is gone
(speech.md), and every stretch says its own sentence the same way. Around its two times it is announced as every appointment is: *Gleich kommt
Besuch* shortly before the arrival, *Danach kommt Besuch* behind what is running,
*Besuch ist gleich fertig* shortly before the leaving time. The *now* slot never
says it as running, and its first day is never *gleich fertig* at a quarter past
eight, where only the board's day ends. A stretch away is away from the time it leaves on its first day,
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
