# ADR 008: The settings go in the folder

**Status: built, 2026-12-13.**

## Context

The weather was switched on in the calendar on the laptop and never appeared
on the board. The place was in the laptop browser's settings record. The board
runs in another browser on another machine, and it read its own record, which
had no place in it. Nothing was broken, and nothing anywhere said so. The
Wetter panel said, in small print, to switch it on where the board runs. The
board hangs on a wall with no mouse.

The folder (ADR 002) carried four kinds of record: appointments, series, cards
and people. The settings came before the folder. When the folder came, only the
four kinds that were the point of it went in, and nobody decided that the
settings should stay behind. data-model.md already called them "every
preference the household has made".

## Decision

The settings record is filed in the folder as a fifth kind, `einstellungen`,
with one file, named after a fixed UUID (`e1257e11-0000-4000-a000-000000000000`),
because sicherung files a record only under a UUID. It is stamped with `updatedAt` and saved
through `keep`, like a card or a person. So it is owed to the folder, delivered
after (ADR 005), and merged field by field where two devices changed it at once
(ADR 006). A pull brings another device's change in, as with any record.

**All of it, the Azure key included.** The folder is the household's own, on its
own devices, and the board needs the key to speak with an Azure voice. Keeping
the key per device would have kept exactly the problem this solves for the
setting that is hardest to type at the wall. The Datenschutz says where the key
lies.

**What stays on the device** is what cannot be anywhere else:

- the folder's handle and its permission, which are how the folder is reached
  at all;
- the light or dark look, which `localStorage` holds because it has to be read
  before the database is open, and which only ever concerned the calendar on
  that screen.

**Not in a backup file.** A backup is what a household made. A file that gets
sent around is no place for a key, and the folder already carries the settings.

## The switch-over

A browser from before this has its settings in its own database and nowhere
else. The first read of the folder replaces the mirror with the folder's copy,
which would have been nothing, or another device's. So database version 11
stamps the existing record and writes a `Waiting` row for it with `base: null`,
exactly as for an edit made while the folder was away. Whichever device
delivers first writes its settings. Every other device meets that copy and is
merged with it field by field, so the laptop's place and the wall's voice and
key both stay. A field both had set differently goes
to the later stamp, and the calendar says so with its usual sentence about a
change made elsewhere at the same time.

A browser with no folder keeps the row and owes it to nobody. It shows nothing,
because what is owed is only counted where there is a folder. If a folder is
connected later, the row carries the settings into it.

## What went wrong first

The first version (database version 11, `9708d65`) filed the record under its old
key, `household`. Sicherung refuses a record whose id is not a UUID, and it
refuses by throwing. The delivery ran inside `settleUp`, which every read of the
folder starts with, and nothing caught the throw there. So from that deploy on, no
device read the folder at all. The board showed only what it already held, and
the settings never arrived. The tests had mocked the folder without that rule.

Version 12 (`ONLY` is now a UUID) moves the record and replaces the row that could
never be paid. `settleUp` now leaves a row that throws owed and goes on with the
rest and with the read, so one record the folder will not take can no longer cut
a device off. The folder mocks in the tests now refuse a name that is not a UUID,
as the real folder does.

## Consequences

- A place, a voice or a METACOM view set on any device reaches every other
  device within one poll (half a minute), the board included.
- An older tab still running the code from before this ignores the
  `einstellungen` folder and goes on reading its own record until it reloads.
  The board reloads itself into a new version (`fresh.ts`).
- "Alle Daten löschen" still leaves the settings alone, as before.
EOF
