import { describe, expect, it } from "vitest";
import { addressing, announce, answered, asking, couldSay, refused, vocabulary, type Household, type Part } from "../src/announce.js";
import { iso, type Appointment, type Card, type Person, type SymbolRef } from "../src/model.js";

/* 2026-09-01 is a Tuesday, and 09-02 the Wednesday after it. */
const TUESDAY = "2026-09-01";
const at = (time: string, date = TUESDAY) => new Date(`${date}T${time}`);

const kita: SymbolRef = { source: "metacom", id: "Berufe/kindergaertnerin.png", label: "kindergaertnerin" };

const appointment = (start: string | undefined, end: string | undefined, extra: Partial<Appointment> = {}): Appointment =>
  ({ id: `${start}-${extra.title ?? ""}`, date: TUESDAY, start, end, symbols: [kita], options: [], people: [], showPeople: false, updatedAt: 0, ...extra });

const card = (id: string, name: string, speech?: string): Card => ({ id, name, speech, updatedAt: 0 });
const person = (id: string, name: string, birthday?: string): Person =>
  ({ id, name, initials: name.slice(0, 2), tone: "#000", birthday, updatedAt: 0 });

const house = (cards: Card[] = [], people: Person[] = []): Household =>
  ({ cards: new Map(cards.map(item => [item.id, item])), people: new Map(people.map(item => [item.id, item])) });

/* The catalogue is about what is said, so the tests read the text. What it is
   played from is checked separately, at the bottom. */
const said = (week: Appointment[], at: Date, home: Household) => announce(week, at, home).map(line => line.text);

describe("the day sentence", () => {
  it("compounds the weekday with the daypart", () => {
    /* Each pair straddles one of `daypartTimes`, so the boundaries are what is
       guarded rather than four times that happen to fall inside them. They sit on
       what a two-year-old lives through — lunch and the nap, being fetched,
       supper — and not on round numbers; see the note there. */
    const day = (time: string) => said([], at(time), house())[0];
    expect(day("06:30")).toBe("Es ist Dienstagmorgen.");
    expect(day("11:15")).toBe("Es ist Dienstagmorgen.");
    expect(day("11:30")).toBe("Es ist Dienstagmittag.");
    expect(day("13:45")).toBe("Es ist Dienstagmittag.");
    expect(day("14:00")).toBe("Es ist Dienstagnachmittag.");
    expect(day("17:45")).toBe("Es ist Dienstagnachmittag.");
    expect(day("18:00")).toBe("Es ist Dienstagabend.");
    /* A boundary is a mark on the grid the board draws, not a minute: `daypartOf`
       compares through `snapped`, so the quarter hour a time rounds to is what
       decides. Half past eleven arrives at 11:23 by that rule. Deliberate — the
       rail's marks stand on the same grid — and the reason the times above stay
       clear of it rather than straddling it. */
    expect(day("11:23")).toBe("Es ist Dienstagmittag.");
  });

  it("says a birthday after the day and the daypart, with the age spelled out", () => {
    /* The day sentence starts the same way on every press, a birthday included —
       that shape is the whole of what is learned here. The age is the one number
       a child is told, and it is a word so that the ban on digits still holds. */
    const week = [appointment(undefined, undefined, { symbols: [], people: ["b"] })];
    const lines = said(week, at("09:00"), house([], [person("b", "Mia", "2023-09-01")]));
    expect(lines[0]).toBe("Es ist Dienstagmorgen. Heute ist der Geburtstag von Mia. Mia wird drei Jahre alt.");
  });

  it("points the board at the birthday while the day sentence is said", () => {
    /* The board grows the head of the day while this sentence lasts, and it
       can only do that if the sentence names what it is about. The birthday
       first, ahead of a day fact said in the same breath: it is what the day is
       about. A plain *Es ist Dienstagmorgen* is about nothing on the board. */
    const born = appointment(undefined, undefined, { id: "geburtstag", symbols: [], people: ["b"] });
    const ferien = appointment(undefined, undefined, { id: "ferien", symbols: [], title: "Ferientag" });
    const mia = house([], [person("b", "Mia", "2023-09-01")]);
    expect(announce([ferien, born], at("09:00"), mia)[0]!.about).toBe("geburtstag");
    expect(announce([ferien], at("09:00"), mia)[0]!.about).toBe("ferien");
    expect(announce([], at("09:00"), mia)[0]!.about).toBeUndefined();
  });

  it("leaves the age out rather than guessing at one it has no word for", () => {
    const week = [appointment(undefined, undefined, { symbols: [], people: ["b"] })];
    const lines = said(week, at("09:00"), house([], [person("b", "Oma", "1955-09-01")]));
    expect(lines[0]).toBe("Es ist Dienstagmorgen. Heute ist der Geburtstag von Oma.");
  });

  it("keeps one full stop where a birthday and a day fact fall together", () => {
    /* *Jahre alt.* is recorded with its own, so the sentence after it is not
       given a second one. */
    const week = [appointment(undefined, undefined, { symbols: [], people: ["b"] }),
      appointment(undefined, undefined, { id: "ferien", symbols: [], title: "Ferientag" })];
    const lines = said(week, at("09:00"), house([], [person("b", "Mia", "2023-09-01")]));
    expect(lines[0]).toBe("Es ist Dienstagmorgen. Heute ist der Geburtstag von Mia. Mia wird drei Jahre alt. Heute ist Ferientag.");
  });

  it("gives a named day fact its own sentence rather than a clause on the day", () => {
    /* A day fact arrives as a whole sentence with a subject of its own, so
       "Es ist Donnerstagmorgen, und heute ist Ferientag" would hang two sentences
       off one *und*. Split, the two stand in the same shape and a two-year-old can
       follow the parallel. */
    const week = [appointment(undefined, undefined, { symbols: [], title: "Ferientag" })];
    expect(said(week, at("09:00"), house())[0]).toBe("Es ist Dienstagmorgen. Heute ist Ferientag.");
  });

  it("lets a day say what no frame could have produced", () => {
    /* A day is not always a noun it can *be*. "Heute ist Besuch im Saarland" is
       what bending a trip into that shape sounds like; the household writes the
       sentence instead, and a day fact stands in one frame so nothing else has
       to survive it. */
    const week = [appointment(undefined, undefined, {
      symbols: [], title: "Besuch im Saarland", speech: "Heute fahren wir ins Saarland.",
    })];
    expect(said(week, at("09:00"), house())[0]).toBe("Es ist Dienstagmorgen. Heute fahren wir ins Saarland.");
  });

  it("carries a visit — a person with no symbol on them", () => {
    const week = [appointment(undefined, undefined, { symbols: [], people: ["o"] })];
    const lines = said(week, at("09:00"), house([], [person("o", "Oma")]));
    expect(lines[0]).toBe("Es ist Dienstagmorgen, und Oma kommt.");
  });
});

describe("what is running", () => {
  it("names it", () => {
    const week = [appointment("08:00", "09:00", { title: "Frühstück" })];
    expect(said(week, at("08:30"), house())[1]).toBe("Jetzt ist Frühstück.");
  });

  it("addresses the one person it concerns, and only one", () => {
    const week = [appointment("10:00", "10:45", { title: "Turnen", people: ["b"] })];
    const one = house([], [person("b", "Mia"), person("m", "Toni")]);
    expect(said(week, at("10:10"), one)[1]).toBe("Mia, jetzt ist Turnen.");

    const both = [appointment("10:00", "10:45", { title: "Turnen", people: ["b", "m"] })];
    expect(said(both, at("10:10"), one)[1]).toBe("Jetzt ist Turnen.");
  });

  it("says it is nearly over within one grid step", () => {
    const week = [appointment("08:00", "09:00", { title: "Frühstück" })];
    expect(said(week, at("08:50"), house())[1]).toBe("Frühstück ist gleich fertig.");
  });

  it("says the same thing about an empty moment, whatever comes after it", () => {
    /* It used to add *Du kannst spielen* where the day still had something in
       it, which was the board telling a child what to do with their own time. */
    const week = [appointment("08:00", "09:00", { title: "Frühstück" }), appointment("14:00", "15:00", { title: "Kita" })];
    expect(said(week, at("10:00"), house())[1]).toBe("Gerade ist nichts geplant.");
    expect(said(week, at("13:00"), house())[1]).toBe("Gerade ist nichts geplant.");
  });

  it("says nothing about the empty minute once the day itself is over", () => {
    /* "Gerade ist nichts geplant. Heute ist nichts mehr geplant." is one fact in
       two wordings. The second says the first and more. */
    const week = [appointment("08:00", "09:00", { title: "Frühstück" }), appointment("14:00", "15:00", { title: "Kita" })];
    expect(said(week, at("19:15"), house())).toEqual(["Es ist Dienstagabend.", "Heute ist nichts mehr geplant."]);
  });

  it("does not call the day over while something is still running", () => {
    /* "Jetzt ist Fahrt zum anderen Haus. Heute ist nichts mehr geplant." — the
       board contradicting itself inside one breath, about an evening that simply
       went on at the other house. The day sentence belongs to the day that is
       over; behind the last running appointment the next slot goes quiet. */
    const week = [appointment("19:30", "20:30", { title: "Fahrt zum anderen Haus" })];
    expect(said(week, at("19:45"), house())).toEqual(["Es ist Dienstagabend.", "Jetzt ist Fahrt zum anderen Haus."]);
  });
});

describe("two at once", () => {
  /* A therapy hour inside a Kita day: the shape that made this worth deciding. */
  const week = () => [appointment("08:45", "14:00", { title: "Kita" }), appointment("11:00", "11:45", { title: "Turnen" })];

  it("announces the inner one, not the bracket around it", () => {
    /* The earlier start used to win, which is nearly always the bracket — so the
       hour inside it was never announced on any press, all year. */
    expect(said(week(), at("11:10"), house())[1]).toBe("Jetzt ist Turnen.");
    expect(said(week(), at("11:40"), house())[1]).toBe("Turnen ist gleich fertig.");
  });

  it("says what resumes when the inner one ends", () => {
    /* Not "Heute ist nichts mehr geplant", which is what it said with three
       hours of Kita still to run. */
    expect(said(week(), at("11:10"), house())[2]).toBe("Danach kommt wieder Kita.");
  });

  it("goes back to the bracket once the inner one is over", () => {
    expect(said(week(), at("12:00"), house())[1]).toBe("Jetzt ist Kita.");
  });

  it("prefers the shorter of two that begin together", () => {
    const both = [appointment("09:00", "12:00", { title: "Kita" }), appointment("09:00", "09:30", { title: "Turnen" })];
    expect(said(both, at("09:10"), house())[1]).toBe("Jetzt ist Turnen.");
  });

  it("says nothing of the bracket in the now slot — the inner one is the whole of it", () => {
    /* Three sentences and not four: the bracket is not a second thing happening,
       it is the thing this one is inside of, and it has its own place in *next*. */
    expect(said(week(), at("11:10"), house()))
      .toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Turnen.", "Danach kommt wieder Kita."]);
  });

  it("keeps the bracket rule through a nest of any depth", () => {
    /* Ferienbetreuung around a Kita day around an hour of therapy. Only the hour
       is announced; the two layers above it are both brackets, and the first of
       them to resume is the one that comes next. */
    const nest = [appointment("08:00", "16:00", { title: "Ferienbetreuung" }),
      appointment("08:45", "14:00", { title: "Kita" }),
      appointment("11:00", "11:45", { title: "Turnen" })];
    expect(said(nest, at("11:10"), house()))
      .toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Turnen.", "Danach kommt wieder Kita."]);
  });
});

describe("two beside each other", () => {
  /* The gap the nesting rule left. Where neither appointment contains the other
     there is no innermost, the sort picked one of them, and the other was never
     spoken at all — on a board that addresses a child by name, which made it one
     child meant and one child left out of a sentence that was about her. */
  const home = () => house([], [person("e", "Emma"), person("m", "Mia")]);
  const parallel = () => [
    appointment("09:00", "12:00", { title: "Kindergarten", people: ["e"] }),
    appointment("10:00", "13:00", { title: "Turnen", people: ["m"] }),
    appointment("13:15", "14:00", { title: "Mittagessen" }),
  ];

  it("announces both, each addressed to its own person", () => {
    expect(said(parallel(), at("10:30"), home())).toEqual([
      "Es ist Dienstagmorgen.",
      "Emma, jetzt ist Kindergarten.",
      "Mia, jetzt ist Turnen.",
      "Danach kommt Mittagessen.",
    ]);
  });

  it("counts two that fill the same hour as side by side, not as a bracket", () => {
    /* Neither is wider than the other at either end, so neither is the thing the
       other is inside of. This is the household's own case at its plainest. */
    const same = [appointment("09:00", "10:00", { title: "Kindergarten", people: ["e"] }),
      appointment("09:00", "10:00", { title: "Turnen", people: ["m"], id: "turnen" })];
    expect(said(same, at("09:10"), home()).slice(1, 3))
      .toEqual(["Emma, jetzt ist Kindergarten.", "Mia, jetzt ist Turnen."]);
  });

  it("says the day first and keeps the order of the day for the two of them", () => {
    /* The shape is what is learned here: the day sentence opens every press, and
       the two *now* sentences follow in the order the day has them in. */
    const lines = said(parallel(), at("10:30"), home());
    expect(lines[0]).toBe("Es ist Dienstagmorgen.");
    expect(lines.indexOf("Emma, jetzt ist Kindergarten.")).toBeLessThan(lines.indexOf("Mia, jetzt ist Turnen."));
  });

  it("rings each card under its own sentence and no other", () => {
    /* The board lifts the card a sentence is about while it is being said, so
       with two of them each has to point at its own — a card still lit under the
       following sentence points at the wrong thing. */
    const lines = announce(parallel(), at("10:30"), home());
    expect(lines.map(line => line.about))
      .toEqual([undefined, "09:00-Kindergarten", "10:00-Turnen", "13:15-Mittagessen"]);
  });

  it("does not offer as coming what is already being said as happening", () => {
    /* *Danach* has to be after both of them. A bracket that outlasts only the
       first would be announced as resuming while the second is still running. */
    const lines = said(parallel(), at("10:30"), home());
    expect(lines).not.toContain("Danach kommt wieder Turnen.");
    expect(lines.filter(line => line.includes("Turnen"))).toHaveLength(1);
  });

  it("measures the wait from the later of the two ends", () => {
    /* Kindergarten is over at twelve and Turnen runs to one. What the child is
       waiting through is the whole busy stretch, so a meal a quarter of an hour
       after the second one ends is *danach* — and not "nichts geplant", which is
       what measuring from the first end would have said. */
    expect(said(parallel(), at("10:30"), home())[3]).toBe("Danach kommt Mittagessen.");
  });

  it("still says what resumes around both of them", () => {
    /* A Kita day with two different hours inside it, overlapping each other. The
       bracket outlasts both, so it is still what comes next. */
    const week = [appointment("08:45", "15:00", { title: "Kita" }),
      appointment("11:00", "12:00", { title: "Turnen", people: ["m"] }),
      appointment("11:30", "12:30", { title: "Musik", people: ["e"] })];
    expect(said(week, at("11:40"), home())).toEqual([
      "Es ist Dienstagmittag.", "Mia, jetzt ist Turnen.", "Emma, jetzt ist Musik.", "Danach kommt wieder Kita.",
    ]);
  });

  it("falls back to one, and to no name at all, past the ceiling", () => {
    /* Three sentences apiece is a schedule being read out, so past two the board
       says the one the old rule picked. It drops the address with the others: a
       board that names one child and silently leaves out two is worse than one
       that names nobody. */
    const three = [appointment("09:00", "12:00", { title: "Kindergarten", people: ["e"] }),
      appointment("09:30", "12:30", { title: "Turnen", people: ["m"] }),
      appointment("10:00", "13:00", { title: "Musik", people: ["e"], id: "musik" })];
    /* And no day-over sentence behind it: two of the three are still running, and
       a day being lived in three places at once is the opposite of over. */
    expect(said(three, at("10:30"), home()))
      .toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Musik."]);
  });

  it("does not make one child's day the bracket around the other child's hour", () => {
    /* The day this was found on: Emma's Kita from nine to two, Mia's
       Turnen at quarter past eleven. They fit inside each other on the clock and
       nowhere else, and the board said *Mia, jetzt ist Turnen. Danach kommt
       wieder Kita* — a Kita Mia does not go to, with Emma left out. */
    const home = house([], [person("e", "Emma"), person("b", "Mia")]);
    const day = [appointment("09:00", "14:00", { title: "Kita", people: ["e"] }),
      appointment("11:15", "12:00", { title: "Turnen", people: ["b"] })];
    expect(said(day, at("11:20"), home))
      .toEqual(["Es ist Dienstagmorgen.", "Emma, jetzt ist Kita.", "Mia, jetzt ist Turnen."]);
    /* And where somebody is in both, it is still a bracket: the hour is the
       child's, inside the child's own day. */
    const own = [appointment("09:00", "14:00", { title: "Kita", people: ["e"] }),
      appointment("11:15", "12:00", { title: "Turnen", people: ["e"] })];
    expect(said(own, at("11:20"), home))
      .toEqual(["Es ist Dienstagmorgen.", "Emma, jetzt ist Turnen.", "Danach kommt wieder Kita."]);
  });

  it("keeps the name where the third thing is a bracket rather than a third place", () => {
    /* Three running is not three side by side. A Kita around two parallel hours
       leaves two innermost, which is under the ceiling, and both are addressed. */
    const week = [appointment("08:45", "15:00", { title: "Kita" }),
      appointment("11:00", "12:00", { title: "Turnen", people: ["m"] }),
      appointment("11:30", "12:30", { title: "Musik", people: ["e"] })];
    expect(said(week, at("11:40"), home()).slice(1, 3))
      .toEqual(["Mia, jetzt ist Turnen.", "Emma, jetzt ist Musik."]);
  });
});

describe("what comes next", () => {
  /* Breakfast ends at half past and Kita starts at nine, so the wait after the one
     that is running stays inside the horizon and the next thing is worth naming. */
  const week = () => [appointment("08:00", "08:30", { title: "Frühstück" }), appointment("09:00", "12:00", { title: "Kita" })];

  it("is gleich within twenty minutes, and danach behind something running", () => {
    /* Two frames, not three. In a gap it is *gleich* or it is not said — see the
       band below — so *danach* always has the thing it follows. */
    expect(said(week(), at("08:45"), house())).toEqual(["Es ist Dienstagmorgen.", "Gleich kommt Kita."]);
    expect(said(week(), at("08:10"), house())[2]).toBe("Danach kommt Kita.");
  });

  it("drops the empty minute wherever the next sentence names something", () => {
    /* *Gerade ist nichts geplant. Gleich kommt Kita.* is the board talking past
       itself: the second sentence says the first and names the thing as well,
       and what the child is standing in is the wait for Kita. It is the rule the
       end of the day has always followed — *Heute ist nichts mehr geplant* takes
       the empty minute's place there — and it holds one row earlier too. */
    expect(said(week(), at("08:45"), house())).not.toContain("Gerade ist nichts geplant.");
  });

  it("has one threshold in a gap, not two with a band between them", () => {
    /* `soon` and the horizon ask about the same number once nothing is running,
       and the ten minutes between them were said as *Dann kommt Kita* — a word
       leaning on the *Gerade ist nichts geplant* that now yields to it, so it
       stood alone referring to nothing. Either it is close enough to promise or
       there is nothing to say yet. */
    expect(said(week(), at("08:35"), house())).toEqual(["Es ist Dienstagmorgen.", "Gerade ist nichts geplant."]);
    expect(said(week(), at("08:40"), house())).toEqual(["Es ist Dienstagmorgen.", "Gleich kommt Kita."]);
  });

  it("does not name what is hours away, and does not claim there is nothing either", () => {
    /* Kita until two, supper at six. At nine in the morning "danach kommt
       Abendessen" is a word with no time to hang it on — and "danach ist nichts
       geplant" is a sentence about the whole afternoon made from a rule about the
       next half hour, which was the thing that was wrong with it. */
    const week = [appointment("08:45", "14:00", { title: "Kita" }), appointment("18:00", "19:00", { title: "Abendessen" })];
    expect(said(week, at("09:00"), house())).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Kita."]);
  });

  it("stays quiet about a gap the household plans on the far side of", () => {
    /* The day this was found on: Kita to two, waffles at quarter to three. The
       board said the afternoon was empty while the waffle iron was on the plan. */
    const week = [appointment("09:00", "14:00", { title: "Kita" }), appointment("14:45", "16:00", { title: "Waffeln backen" })];
    expect(said(week, at("13:00"), house())).toEqual(["Es ist Dienstagmittag.", "Jetzt ist Kita."]);
    expect(said(week, at("14:25"), house())).toEqual(["Es ist Dienstagnachmittag.", "Gleich kommt Waffeln backen."]);
  });

  it("measures the wait from the end of what is running, not from now", () => {
    /* The same nine in the morning, but the next thing follows Kita closely. A
       child waits through the gap after Kita, not through Kita. */
    const week = [appointment("08:45", "14:00", { title: "Kita" }), appointment("14:15", "15:00", { title: "Turnen" })];
    expect(said(week, at("09:00"), house())[2]).toBe("Danach kommt Turnen.");
  });

  it("addresses only the children the board speaks to, never a guest", () => {
    /* A guest staying the week is on the appointment, not in front of the board:
       *Toni, jetzt ist Toni zu Besuch* is what addressing everybody sounded like. */
    const emma = { ...person("e", "Emma"), boardFor: true }, mia = { ...person("m", "Mia"), boardFor: true };
    const toni = person("t", "Toni"), oma = person("o", "Oma");
    const home = house([], [emma, mia, toni, oma]);
    const visit = appointment("09:00", "17:00", { title: "Toni zu Besuch", people: ["t"] });
    expect(said([visit], at("10:00"), home)).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Toni zu Besuch."]);
    /* A grandmother beside the child does not make the sentence a list. */
    const swim = appointment("09:00", "10:30", { title: "Schwimmen", people: ["e", "o"] });
    expect(said([swim], at("10:00"), home)).toEqual(["Es ist Dienstagmorgen.", "Emma, jetzt ist Schwimmen."]);
    /* Both children is still a list. */
    const both = appointment("09:00", "10:30", { title: "Schwimmen", people: ["e", "m"] });
    expect(said([both], at("10:00"), home)).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Schwimmen."]);
    /* The guest's own afternoon is still a place of its own beside Mia's Turnen. */
    const turnen = appointment("09:30", "11:00", { title: "Turnen", people: ["m"] });
    expect(said([visit, turnen], at("10:00"), home)).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Toni zu Besuch.", "Mia, jetzt ist Turnen."]);
  });

  it("addresses everybody, as before, until a household has switched it on for anybody", () => {
    const home = house([], [person("t", "Toni")]);
    const visit = appointment("09:00", "17:00", { title: "Besuch", people: ["t"] });
    expect(said([visit], at("10:00"), home)).toEqual(["Es ist Dienstagmorgen.", "Toni, jetzt ist Besuch."]);
  });

  it("shows under the switch what the board would say", () => {
    expect(addressing("Mia", true)).toBe("Mia, jetzt ist …");
    expect(addressing("Mia", false)).toBe("Jetzt ist …");
  });

  it("says both of two things that start together, each to its own child", () => {
    /* One child to the Kita, the other at home, both at nine. Whichever the sort
       put first used to be the only one said — and which that was depended on
       the order the records were read in. */
    const home = house([], [person("e", "Emma"), person("m", "Mia")]);
    const day = [appointment("09:00", "14:00", { title: "Kita", people: ["e"], id: "b" }),
      appointment("09:00", "14:00", { title: "Zu Hause", people: ["m"], id: "a" })];
    expect(said(day, at("08:45"), home)).toEqual(["Es ist Dienstagmorgen.", "Emma, gleich kommt Kita.", "Mia, gleich kommt Zu Hause."]);
    expect(said([...day].reverse(), at("08:45"), home)).toEqual(said(day, at("08:45"), home));
  });

  it("says danach, not gleich, behind a sentence that already said gleich fertig", () => {
    /* *Kita ist gleich fertig. Gleich kommt Pizza* — one word twice, and the
       second the less exact: the pizza starts when the Kita stops. */
    const day = [appointment("09:00", "13:00", { title: "Kita" }), appointment("13:00", "16:30", { title: "Pizza" })];
    expect(said(day, at("12:45"), house())).toEqual(["Es ist Dienstagmittag.", "Kita ist gleich fertig.", "Danach kommt Pizza."]);
    /* Still *gleich* before the last quarter, where the now sentence says *jetzt*. */
    expect(said(day, at("12:40"), house())).toEqual(["Es ist Dienstagmittag.", "Jetzt ist Kita.", "Gleich kommt Pizza."]);
  });

  it("does not say danach about what starts before the running thing ends", () => {
    /* The same day, at nine: *Emma, jetzt ist Kita. Danach kommt Turnen*,
       two hours early and about something that is not after the Kita at all.
       Inside the running stretch it is *gleich* or nothing — the gap's rule. */
    const home = house([], [person("e", "Emma"), person("b", "Mia")]);
    const day = [appointment("09:00", "14:00", { title: "Kita", people: ["e"] }),
      appointment("11:15", "12:00", { title: "Turnen", people: ["b"] })];
    expect(said(day, at("09:00"), home)).toEqual(["Es ist Dienstagmorgen.", "Emma, jetzt ist Kita."]);
    expect(said(day, at("10:50"), home)).toEqual(["Es ist Dienstagmorgen.", "Emma, jetzt ist Kita."]);
    expect(said(day, at("10:55"), home)).toEqual(["Es ist Dienstagmorgen.", "Emma, jetzt ist Kita.", "Gleich kommt Turnen."]);
    /* The same holds for an hour inside the household's own bracket. */
    const nested = [appointment("08:45", "14:00", { title: "Kita" }), appointment("11:00", "11:45", { title: "Turnen" })];
    expect(said(nested, at("09:00"), house())).toEqual(["Es ist Dienstagmorgen.", "Jetzt ist Kita."]);
  });

  it("leaves the empty stretch to the now sentence when nothing is running", () => {
    /* *Gerade ist nichts geplant* is the whole of what is true here: the supper
       is hours off, and a second sentence about it would either name something
       the child cannot place or deny that it exists. */
    const week = [appointment("08:00", "09:00", { title: "Frühstück" }), appointment("18:00", "19:00", { title: "Abendessen" })];
    expect(said(week, at("10:00"), house())).toEqual(["Es ist Dienstagmorgen.", "Gerade ist nichts geplant."]);
  });

  it("still names a choice that is genuinely next, and says what is in it", () => {
    /* What a choice is worth waiting for is what it is between. Told only that
       there will be a decision, the child has been told about a slot. */
    const week = [appointment("12:00", "13:00", { title: "Mittagessen" }), appointment("13:15", "14:00", { options: ["s"], symbols: [], title: undefined })];
    expect(said(week, at("12:30"), house([card("s", "Schwimmbad")]))[2]).toBe("Danach darfst du aussuchen: Schwimmbad. Was möchtest du tun?");
  });

  it("names the cards in both frames a choice can be ahead in", () => {
    const cards = house([card("s", "Schwimmbad"), card("p", "Spielplatz")]);
    const choice = appointment("13:15", "14:00", { options: ["s", "p"], symbols: [], title: undefined });
    const behind = [appointment("12:00", "13:00", { title: "Mittagessen" }), choice];
    /* Only *danach* has something running in front of it; in a gap the sentence
       about the gap yields to the one naming the cards. */
    expect(said(behind, at("13:00"), cards)[1]).toBe("Gleich darfst du aussuchen: Schwimmbad oder Spielplatz. Was möchtest du tun?");
    expect(said(behind, at("12:30"), cards)[2]).toBe("Danach darfst du aussuchen: Schwimmbad oder Spielplatz. Was möchtest du tun?");
    expect(said([choice], at("13:00"), cards)[1]).toBe("Gleich darfst du aussuchen: Schwimmbad oder Spielplatz. Was möchtest du tun?");
    /* Twenty-five minutes out, in a gap: nothing is promised yet. */
    expect(said([choice], at("12:50"), cards)).toEqual(["Es ist Dienstagmittag.", "Gerade ist nichts geplant."]);
  });

  it("says only that there is something to choose where the cards cannot all be named", () => {
    /* Four of them, or one without a word: the same rule as when the choice is
       open, and here there is no table in front of the child to point at. */
    const four = house([card("a", "A"), card("b", "B"), card("c", "C"), card("d", "D")]);
    const ahead = (options: string[]) =>
      [appointment("12:00", "13:00", { title: "Mittagessen" }), appointment("13:15", "14:00", { options, symbols: [], title: undefined })];
    expect(said(ahead(["a", "b", "c", "d"]), at("12:30"), four)[2]).toBe("Danach darfst du aussuchen.");
    expect(said(ahead(["a", "b", "gone"]), at("12:30"), four)[2]).toBe("Danach darfst du aussuchen.");
  });

  it("ends at the end of the day and does not reach into the next one", () => {
    /* *Einmal schlafen, dann ist Kita* needed the day emptied out and something
       on the next one — which is bedtime, when a board on a wall is behind
       somebody's back. The day in front of the child is what this is for. */
    const tomorrow = appointment("08:45", "14:00", { title: "Kita", date: "2026-09-02" });
    expect(said([...week(), tomorrow], at("13:00"), house())[1]).toBe("Heute ist nichts mehr geplant.");
    expect(said(week(), at("13:00"), house())[1]).toBe("Heute ist nichts mehr geplant.");
  });
});

describe("a choice", () => {
  const offered = (options: string[], extra: Partial<Appointment> = {}) =>
    [appointment("14:00", "16:00", { title: undefined, symbols: [], options, ...extra })];

  it("comes back as a choice, never by its title, when something inside it ends", () => {
    /* A *Nachmittagszeit* with a snack in it. The snack is the innermost and is
       said; what resumes is the choosing, and the title is the parents' filing
       word — *Danach kommt wieder Nachmittagszeit* was that word said aloud. */
    const cards = house([card("l", "Laufrad"), card("s", "Spielplatz")]);
    const week = [appointment("14:00", "17:00", { title: "Nachmittagszeit", symbols: [], options: ["l", "s"] }),
      appointment("15:00", "15:45", { title: "Snack" })];
    expect(said(week, at("15:10"), cards)).toEqual([
      "Es ist Dienstagnachmittag.",
      "Jetzt ist Snack.",
      "Danach darfst du aussuchen: Laufrad oder Spielplatz. Was möchtest du tun?",
    ]);
  });

  it("is the whole announcement while it is open", () => {
    const cards = [card("s", "Schwimmbad"), card("p", "Spielplatz")];
    expect(said(offered(["s", "p"]), at("14:30"), house(cards)))
      .toEqual(["Jetzt darfst du aussuchen: Schwimmbad oder Spielplatz. Was möchtest du tun?"]);
  });

  it("prefers what a card says of itself over what it is called", () => {
    const cards = [card("s", "Schwimmbad Aquarena", "Schwimmbad"), card("p", "Spielplatz")];
    expect(said(offered(["s", "p"]), at("14:30"), house(cards))[0])
      .toBe("Jetzt darfst du aussuchen: Schwimmbad oder Spielplatz. Was möchtest du tun?");
  });

  it("points at the table rather than naming a part of it", () => {
    /* Four options, and separately three of which one has no name: listing what
       is left would describe a table the child is looking at, wrongly. */
    const four = [card("a", "A"), card("b", "B"), card("c", "C"), card("d", "D")];
    const pointing = "Jetzt darfst du aussuchen. Schau, welche Karten daliegen. Was möchtest du tun?";
    expect(said(offered(["a", "b", "c", "d"]), at("14:30"), house(four))[0]).toBe(pointing);
    expect(said(offered(["a", "b", "gone"]), at("14:30"), house(four))[0]).toBe(pointing);
  });

  it("says one word for a card in every frame it appears in", () => {
    /* Offered and named an hour later are two frames around one noun. A card
       whose spoken word were a phrase would read as *Jetzt ist ins Schwimmbad
       gehen* in the second of them, which is why a record says a word. */
    const cards = [card("s", "Schwimmbad Aquarena", "Schwimmbad")];
    expect(said(offered(["s"]), at("14:30"), house(cards))[0])
      .toBe("Jetzt darfst du aussuchen: Schwimmbad. Was möchtest du tun?");
    expect(said(offered(["s"], { chosen: "s" }), at("14:30"), house(cards))[1])
      .toBe("Jetzt ist Schwimmbad. Das hast du ausgesucht.");
  });

  it("is an ordinary appointment once it is decided, and says who decided it", () => {
    const cards = [card("s", "Schwimmbad"), card("p", "Spielplatz")];
    const decided = offered(["s", "p"], { chosen: "s" });
    expect(said(decided, at("14:30"), house(cards))[1]).toBe("Jetzt ist Schwimmbad. Das hast du ausgesucht.");
    expect(said(decided, at("13:50"), house(cards))[1]).toBe("Gleich kommt Schwimmbad. Das hast du ausgesucht.");
  });

});

describe("what is never said", () => {
  it("says nothing about an appointment nobody named, rather than reading its file name", () => {
    /* The symbol is `kindergaertnerin.png`. It is a serviceable caption under a
       picture and wrong out loud, so an appointment with no name of its own
       contributes no sentence at all. */
    const week = [appointment("08:00", "09:00"), appointment("09:15", "12:00")];
    const lines = said(week, at("08:30"), house());
    expect(lines).toEqual(["Es ist Dienstagmorgen."]);
    expect(lines.join(" ")).not.toContain("kindergaertnerin");
  });

  it("has a vocabulary a person could actually sit down and record", () => {
    /* The number is worth failing on: it is what a household is being asked for
       before the first appointment, and it should not grow by accident. */
    expect(vocabulary()).toHaveLength(new Set(vocabulary()).size);
  });

  it("plays every fixed clip out of the vocabulary a recorder was given", () => {
    /* The household records a word per card, person and appointment when it makes
       one. Everything else has to have been recorded before the first appointment
       was ever planned, so a frame written anywhere but `FRAMES` is a clip nobody
       was asked for — silence on the board, and nothing else to notice it. */
    const known = new Set(vocabulary());
    const week = [
      appointment("07:30", "08:15", { title: "Frühstück" }),
      appointment("08:45", "14:00", { title: "Kita", people: ["b"] }),
      /* Beside the Kita rather than inside it, so the sweep walks the two-at-once
         sentences as well — two of them want no clip the one wanted. */
      appointment("13:00", "15:30", { title: "Turnen", people: ["o"] }),
      appointment("15:00", "17:00", { title: undefined, symbols: [], options: ["s", "p"] }),
      appointment("18:00", "19:00", { title: "Abendessen", options: ["s"], chosen: "s" }),
      appointment(undefined, undefined, { symbols: [], people: ["b", "o"] }),
      appointment("08:00", "09:00", { title: "Kita", date: "2026-09-02" }),
    ];
    const home = house([card("s", "Schwimmbad"), card("p", "Spielplatz")],
      [person("b", "Mia", "2023-09-01"), person("o", "Oma")]);
    const strangers = new Set<string>();
    for (let minute = 0; minute < 24 * 60; minute++) {
      const moment = new Date(`${TUESDAY}T00:00`);
      moment.setMinutes(minute);
      for (const line of announce(week, moment, home))
        for (const part of line.parts as Part[]) if (!part.own && !known.has(part.say)) strangers.add(part.say);
    }
    expect([...strangers]).toEqual([]);
  });

  it("carries no digit anywhere, at any minute of a full day", () => {
    const week = [
      appointment("07:30", "08:15", { title: "Frühstück" }),
      appointment("08:45", "14:00", { title: "Kita", people: ["b"] }),
      appointment("15:00", "17:00", { title: undefined, symbols: [], options: ["s", "p"] }),
      appointment("18:00", "19:00", { title: "Abendessen" }),
      appointment(undefined, undefined, { symbols: [], people: ["o"] }),
    ];
    const home = house([card("s", "Schwimmbad"), card("p", "Spielplatz")], [person("b", "Mia"), person("o", "Oma")]);
    for (let minute = 0; minute < 24 * 60; minute++) {
      const moment = new Date(`${TUESDAY}T00:00`);
      moment.setMinutes(minute);
      const spoken = said(week, moment, home).join(" ");
      expect(spoken, `at ${moment.toTimeString().slice(0, 5)}`).not.toMatch(/\d/);
      expect(spoken.length, `at ${moment.toTimeString().slice(0, 5)}`).toBeLessThan(180);
    }
  });
});

describe("the word that is said", () => {
  it("prefers the Ansage over the title, which only stands in for it", () => {
    /* The board draws symbols and never a title, so a title is free to carry
       what the child is not told — a room, a practice, a surname. `speech` is
       what is said instead, and it wins wherever it is set. */
    const week = [appointment("08:00", "09:00", { title: "Frühförderung, SPZ Raum 3", speech: "Spielstunde" })];
    expect(said(week, at("08:30"), house())[1]).toBe("Jetzt ist Spielstunde.");
    expect(couldSay("Spielstunde")[0]!.text).toBe("Jetzt ist Spielstunde.");
  });

  it("falls back to the title where no Ansage was written", () => {
    const week = [appointment("08:00", "09:00", { title: "Turnen" })];
    expect(said(week, at("08:30"), house())[1]).toBe("Jetzt ist Turnen.");
  });
});

describe("a card that answers the question", () => {
  it("is said back by name, and says nothing about when", () => {
    /* The light over the slot says that something arrived; which card was
       understood is what only the sentence can say. Most answers are given to a
       question whose time has not come — tomorrow's included — so "Jetzt ist
       Schwimmbad" would be a promise about another moment. */
    expect(answered("Schwimmbad").text).toBe("Du hast Schwimmbad ausgesucht.");
  });

  it("is played from the card's own word and two clips around it", () => {
    const parts = answered("Schwimmbad").parts;
    expect(parts.map(part => part.say)).toEqual(["Du hast", "Schwimmbad", "ausgesucht."]);
    expect(parts.map(part => part.own)).toEqual([false, true, false]);
    const known = new Set(vocabulary());
    expect(parts.filter(part => !part.own).every(part => known.has(part.say))).toBe(true);
  });

  it("is offered to a card and to nothing else", () => {
    /* An appointment's own word is never laid at the slot. Offering it there
       would prepare a sentence nothing can ever say. */
    const line = "Du hast Turnen ausgesucht.";
    expect(couldSay("Turnen", { card: true }).map(said => said.text)).toContain(line);
    expect(couldSay("Turnen").map(said => said.text)).not.toContain(line);
  });
});

describe("a card that answers nothing", () => {
  const known = () => new Set(vocabulary());

  it("says what it is not, and what would do instead", () => {
    expect(refused("Zähneputzen", ["Schwimmbad", "Spielplatz"]).text)
      .toBe("Zähneputzen steht gerade nicht zur Auswahl. Du kannst Schwimmbad oder Spielplatz wählen.");
  });

  it("calls a tag it has never seen a card all the same", () => {
    /* To the child holding it, it is a card. */
    expect(refused(undefined, ["Schwimmbad"]).text)
      .toBe("Diese Karte steht gerade nicht zur Auswahl. Du kannst Schwimmbad wählen.");
  });

  it("is played from clips a recorder was asked for", () => {
    /* It used to be written out where the board draws, which put the one spoken
       sentence nobody could record outside the vocabulary. */
    const parts = refused("Zähneputzen", ["Schwimmbad", "Spielplatz", "Turnen"]).parts;
    expect(parts.filter(part => !part.own).every(part => known().has(part.say))).toBe(true);
    expect(parts.filter(part => part.own).map(part => part.say))
      .toEqual(["Zähneputzen", "Schwimmbad", "Spielplatz", "Turnen"]);
  });

  it("asks the question again when the answer is taken back", () => {
    expect(asking().text).toBe("Was möchtest du tun?");
    expect(asking().parts.every(part => !part.own && known().has(part.say))).toBe(true);
  });
});

describe("what a word can turn up in", () => {
  it("says nothing at all without a word", () => {
    /* The list is shown while a name is being typed, and a frame with a hole in
       it answers nothing — so there is no list until there is something to put
       in it. */
    expect(couldSay("")).toEqual([]);
    expect(couldSay("   ")).toEqual([]);
  });

  it("is built from the frames the board actually speaks from", () => {
    const said = couldSay("Turnen").map(line => line.text);
    expect(said).toContain("Jetzt ist Turnen.");
    expect(said).toContain("Gleich kommt Turnen.");
    /* Every line is about the word. "Heute kommt nichts mehr" is not — it
       belongs to no appointment and is prepared with the voice, not with this. */
    expect(said.every(line => line.includes("Turnen"))).toBe(true);
    /* The four moments, and the bracket resuming after an hour inside it — the
       one sentence about a record that used to be spoken only at the press. */
    expect(said).toContain("Danach kommt wieder Turnen.");
    expect(said).toHaveLength(5);
  });

  it("addresses the one person it concerns", () => {
    const said = couldSay("Turnen", { who: "Mia" }).map(line => line.text);
    expect(said).toContain("Mia, jetzt ist Turnen.");
    expect(said).toContain("Mia, Turnen ist gleich fertig.");
  });

  it("names the cards while a choice is open, and says nothing about itself", () => {
    /* "Jetzt darfst du aussuchen: Nachmittagszeit" is the word the parents filed
       it under; the child is being offered a Laufrad and a Spielplatz. And until
       something picks one, there is no appointment to announce. */
    const said = couldSay("Nachmittagszeit", { offering: ["Laufrad fahren", "Spielplatz"] }).map(line => line.text);
    expect(said[0]).toBe("Jetzt darfst du aussuchen: Laufrad fahren oder Spielplatz. Was möchtest du tun?");
    /* And ahead of it the cards are named too, and asked about in the same words. */
    expect(said).toContain("Danach darfst du aussuchen: Laufrad fahren oder Spielplatz. Was möchtest du tun?");
    expect(said.some(line => line.includes("Nachmittagszeit"))).toBe(false);
    expect(said).toHaveLength(3);
  });

  it("says what was picked, not what the parents filed it under", () => {
    /* The title on a choice is a parent's word for the slot. The child was
       offered a Laufrad and a Spielplatz and never that. */
    const cards = [card("s", "Spielplatz")];
    const week = [appointment("08:00", "09:00", { title: "Nachmittagszeit", options: ["s"], chosen: "s", symbols: [] })];
    expect(said(week, at("08:30"), house(cards))[1]).toBe("Jetzt ist Spielplatz. Das hast du ausgesucht.");
  });

  it("says nothing of its own even before the cards are added", () => {
    /* A choice with no cards yet is still a choice: a name typed into it would
       never be said, so the field must not offer one. Keyed on the count rather
       than on being a choice at all, this fell back to the six word sentences —
       "Jetzt ist Nachmittagszeit" — which is the word the parents filed it under. */
    const said = couldSay("Nachmittagszeit", { offering: [] }).map(line => line.text);
    expect(said.some(line => line.includes("Nachmittagszeit"))).toBe(false);
    expect(said).toHaveLength(3);
  });

  it("is about what was picked, once something picked", () => {
    const said = couldSay("Spielplatz", { picked: true }).map(line => line.text);
    expect(said).toContain("Jetzt ist Spielplatz. Das hast du ausgesucht.");
    expect(said).toContain("Spielplatz ist gleich fertig.");
  });

  it("gives a birthday the day sentence too, once per daypart", () => {
    const said = couldSay("", { birthday: { names: ["Mia"], age: 3 }, date: "2026-09-03" });
    expect(said.map(line => line.text)).toEqual([
      "Es ist Donnerstagmorgen. Heute ist der Geburtstag von Mia. Mia wird drei Jahre alt.",
      "Es ist Donnerstagmittag. Heute ist der Geburtstag von Mia. Mia wird drei Jahre alt.",
      "Es ist Donnerstagnachmittag. Heute ist der Geburtstag von Mia. Mia wird drei Jahre alt.",
      "Es ist Donnerstagabend. Heute ist der Geburtstag von Mia. Mia wird drei Jahre alt.",
    ]);
  });

  it("gives an all-day appointment the day sentence, once per daypart", () => {
    /* It is never running and never next: it is a fact about the day, and the
       day sentence is the only one that carries it. That sentence names the day
       it is said on and compounds the daypart onto it, so there are four — and
       the weekday is the appointment's own, not a specimen. */
    const said = couldSay("Heute ist Ferientag.", { allDay: true, date: "2026-09-03" });
    expect(said.map(line => line.text)).toEqual([
      "Es ist Donnerstagmorgen. Heute ist Ferientag.",
      "Es ist Donnerstagmittag. Heute ist Ferientag.",
      "Es ist Donnerstagnachmittag. Heute ist Ferientag.",
      "Es ist Donnerstagabend. Heute ist Ferientag.",
    ]);
  });

  it("says nothing about a day it was not told the date of", () => {
    expect(couldSay("Heute ist Ferientag.", { allDay: true })).toEqual([]);
  });
});

describe("a stretch away from home", () => {
  /* The one sentence that reaches past today. It is derived from two dates and
     handed in, so this needs no store and no clock: what the calendar found is
     the argument. */
  const pressed = (week: Appointment[], moment: Date, awayFrom?: string) =>
    announce(week, moment, house(), { awayFrom }).map(line => line.text);
  /* Local dates, the way the rest of the app writes them: `toISOString` turns a
     central European midnight into the day before. */
  const days = (count: number) => {
    const date = new Date(`${TUESDAY}T00:00`);
    date.setDate(date.getDate() + count);
    return iso(date);
  };
  const away = (lines: string[]) => lines.filter(line => line.includes("fahren wir weg"));

  it("says nothing about a stretch further off than the horizon", () => {
    /* *Bald* said eight days out is the same word for something else entirely,
       and a sentence that is always there says nothing at all. */
    expect(away(pressed([], at("09:00"), days(8)))).toEqual([]);
  });

  it("says it inside the horizon, and says it last", () => {
    const lines = pressed([appointment("08:00", "09:30", { title: "Kita" })], at("08:30"), days(5));
    expect(lines[0]).toBe("Es ist Dienstagmorgen.");
    expect(lines[1]).toBe("Jetzt ist Kita.");
    expect(lines.at(-1)).toBe("Bald fahren wir weg.");
  });

  it("points the board at the stretch it is about, where the week holds it", () => {
    /* The bar grows while the sentence lasts. Past Sunday there is nothing on
       the wall to point at, and the sentence is said all the same. */
    const trip = appointment(undefined, undefined, { id: "urlaub", date: days(3), away: true, title: "Urlaub" });
    const lines = announce([trip], at("09:00"), house(), { awayFrom: days(3) });
    expect(lines.at(-1)).toMatchObject({ text: "Bald fahren wir weg.", about: "urlaub" });
    expect(announce([], at("09:00"), house(), { awayFrom: days(3) }).at(-1)!.about).toBeUndefined();
  });

  it("still says it on the last day of the horizon", () => {
    expect(away(pressed([], at("09:00"), days(7)))).toEqual(["Bald fahren wir weg."]);
  });

  it("has its own wording for the day before", () => {
    /* The one distance a three-year-old can act on, and the reason the horizon
       needs no count: what carries it is that the sentence changed. */
    expect(away(pressed([], at("09:00"), days(1)))).toEqual(["Morgen fahren wir weg."]);
  });

  it("says nothing on the day itself", () => {
    /* The day is then the subject, and the day sentence has said it in the
       household's own words. */
    expect(away(pressed([], at("09:00"), TUESDAY))).toEqual([]);
    expect(away(pressed([], at("09:00"), days(-2)))).toEqual([]);
  });

  it("says nothing while we are already somewhere else", () => {
    /* The day we are standing in is a day the day sentence speaks for, and the
       next day of the same stretch is not news. This came up on the first day of
       four away: *Heute fahren wir zu Oma. … Morgen fahren wir weg.* */
    const here = [appointment(undefined, undefined, { symbols: [], title: "Bei Oma", away: true })];
    expect(away(pressed(here, at("09:00"), days(1)))).toEqual([]);
  });

  it("gives way to an open choice like everything else", () => {
    /* While there is something for the child to do, the announcement is only
       that — a sentence about next week in front of it is a sentence in the way. */
    const week = [appointment("08:00", "09:00", { symbols: [], options: ["s"] })];
    const lines = announce(week, at("08:30"), house([card("s", "Schwimmbad")]), { awayFrom: days(2) });
    expect(lines).toHaveLength(1);
    expect(lines[0]!.text).toContain("aussuchen");
  });

  it("is played from clips a recorder was asked for", () => {
    const known = new Set(vocabulary());
    for (const ahead of [1, 3, 7]) {
      const parts = announce([], at("09:00"), house(), { awayFrom: days(ahead) }).at(-1)!.parts as Part[];
      expect(parts.every(part => !part.own && known.has(part.say))).toBe(true);
    }
  });

  it("lists both sentences on the appointment they belong to", () => {
    /* What the board will say about this record, in the fold that lists every
       sentence it can turn up in — the days before included, so nobody has to
       find out from the wall. */
    const said = couldSay("Heute fahren wir ins Saarland.", { allDay: true, away: true, date: "2026-09-03" });
    expect(said.map(line => line.text)).toEqual([
      "Es ist Donnerstagmorgen. Heute fahren wir ins Saarland.",
      "Es ist Donnerstagmittag. Heute fahren wir ins Saarland.",
      "Es ist Donnerstagnachmittag. Heute fahren wir ins Saarland.",
      "Es ist Donnerstagabend. Heute fahren wir ins Saarland.",
      "Bald fahren wir weg.",
      "Morgen fahren wir weg.",
    ]);
  });

  it("lists them even where nothing was written in the Ansage", () => {
    /* They are fixed clips and are not built from the word, so the board says
       them whether or not the household wrote one. */
    expect(couldSay("", { allDay: true, away: true, date: "2026-09-03" }).map(line => line.text))
      .toEqual(["Bald fahren wir weg.", "Morgen fahren wir weg."]);
  });

  it("offers them to no day that stays at home", () => {
    const said = couldSay("Heute ist Ferientag.", { allDay: true, date: "2026-09-03" }).map(line => line.text);
    expect(said.some(line => line.includes("fahren wir weg"))).toBe(false);
  });
});

describe("a sentence of the household's own", () => {
  const own = { now: "Jetzt gehen wir turnen.", ending: "Gleich ist Turnen vorbei", soon: "Gleich holt dich Oma zum Turnen ab.", after: "Danach geht es in die Halle." };
  const turnen = (extra: Partial<Appointment> = {}) => appointment("10:00", "11:00", { title: "Turnen", said: own, ...extra });

  it("replaces the built sentence in each of the four moments", () => {
    expect(said([turnen()], at("10:10"), house())[1]).toBe("Jetzt gehen wir turnen.");
    /* A sentence typed without its full stop is given one, as a word is. */
    expect(said([turnen()], at("10:50"), house())[1]).toBe("Gleich ist Turnen vorbei.");
    expect(said([turnen()], at("09:50"), house())[1]).toBe("Gleich holt dich Oma zum Turnen ab.");
    const kitaFirst = appointment("08:00", "09:55", { title: "Kita" });
    expect(said([kitaFirst, turnen()], at("09:30"), house())[2]).toBe("Danach geht es in die Halle.");
  });

  it("stands in for the address too, and is one clip of the household's", () => {
    const mia = person("mia", "Mia");
    const line = announce([turnen({ people: ["mia"] })], at("10:10"), house([], [mia]))[1]!;
    expect(line.text).toBe("Jetzt gehen wir turnen.");
    expect(line.parts).toEqual([{ say: "Jetzt gehen wir turnen.", own: true }]);
  });

  it("leaves a moment it was not written for to the frames", () => {
    expect(said([turnen({ said: { soon: own.soon } })], at("10:10"), house())[1]).toBe("Jetzt ist Turnen.");
  });

  it("is not said once a choice decided what the slot became", () => {
    const home = house([card("rad", "Laufrad")]);
    expect(said([turnen({ options: ["rad"], chosen: "rad" })], at("10:10"), home)[1]).toBe("Jetzt ist Laufrad. Das hast du ausgesucht.");
  });

  it("is offered for exactly the four timed moments", () => {
    expect(couldSay("Turnen").map(line => line.moment).filter(Boolean)).toEqual(["now", "ending", "soon", "after"]);
    expect(couldSay("Heute ist Ferientag.", { allDay: true, date: TUESDAY }).every(line => !line.moment)).toBe(true);
  });
});

describe("a stretch that starts and ends at a time", () => {
  /* Oma from Tuesday at six until Wednesday at ten — the two edge days a timed
     stretch has, as `expand` gives them (ADR 007). */
  const WEDNESDAY = "2026-09-02";
  const oma = person("o", "Oma");
  const evening = appointment("18:00", "20:30", { id: "v@1", date: TUESDAY, symbols: [], people: ["o"], part: "first", series: "v" });
  const morning = appointment("07:00", "10:00", { id: "v@2", date: WEDNESDAY, symbols: [], people: ["o"], part: "last", series: "v" });
  const supper = appointment("18:00", "18:45", { title: "Abendbrot", date: TUESDAY });
  const pressed = (moment: Date, week: Appointment[] = [evening, morning]) => said(week, moment, house([], [oma]));

  it("says the guest only from the time she arrives", () => {
    /* Before six she is not here, and the day sentence says nothing about her. */
    expect(pressed(at("09:00"))[0]).toBe("Es ist Dienstagmorgen.");
    expect(pressed(at("17:40"))[0]).toBe("Es ist Dienstagnachmittag.");
    expect(pressed(at("18:00"))[0]).toBe("Es ist Dienstagabend, und Oma kommt.");
    expect(pressed(at("19:00"))[0]).toBe("Es ist Dienstagabend, und Oma kommt.");
  });

  it("is coming like anything that starts, and never runs out at bedtime", () => {
    /* The same rules as any appointment: *gleich* within twenty minutes,
       *danach* behind what is running. Its evening ends at bedtime only because
       the board's day does, so it is never *gleich fertig* there. */
    const named = { ...evening, title: "Besuch" };
    const tea = appointment("16:30", "17:45", { title: "Kaffee" });
    const home = house([], [oma]);
    expect(said([named, morning], at("17:45"), home)).toEqual(["Es ist Dienstagnachmittag.", "Gleich kommt Besuch."]);
    expect(said([named, morning, tea], at("17:00"), home)).toEqual(["Es ist Dienstagnachmittag.", "Jetzt ist Kaffee.", "Danach kommt Besuch."]);
    expect(said([named, morning], at("20:20"), home).join(" ")).not.toContain("fertig");
    /* Nameless, it is not said as coming — nothing nameless is — and the day is
       not over either. */
    expect(pressed(at("17:50"))).toEqual(["Es ist Dienstagnachmittag.", "Gerade ist nichts geplant."]);
  });

  it("is said beside what starts with it, never as the bracket around it", () => {
    const named = { ...evening, title: "Besuch" };
    expect(said([named, morning, supper], at("17:50"), house([], [oma])).slice(1)).toEqual(["Gleich kommt Abendbrot.", "Gleich kommt Besuch."]);
  });

  it("says its own coming and going where the household rewrote them", () => {
    const own = { said: { soon: "Gleich ist Oma da.", ending: "Oma fährt gleich los." } };
    expect(said([{ ...evening, title: "Besuch", ...own }, morning], at("17:50"), house([], [oma]))[1]).toBe("Gleich ist Oma da.");
    expect(said([evening, { ...morning, title: "Besuch", ...own }], at("09:50", "2026-09-02"), house([], [oma]))[1]).toBe("Oma fährt gleich los.");
  });

  it("lists its coming and going for the calendar, only at the ends that have a time", () => {
    const both = couldSay("Heute ist Besuch.", { allDay: true, stretch: { word: "Besuch", arrives: true, leaves: true } });
    expect(both.filter(line => line.moment).map(line => [line.moment, line.text])).toEqual([
      ["soon", "Gleich kommt Besuch."], ["after", "Danach kommt Besuch."], ["ending", "Besuch ist gleich fertig."]]);
    const leaving = couldSay("Heute ist Besuch.", { allDay: true, stretch: { word: "Besuch", arrives: false, leaves: true } });
    expect(leaving.filter(line => line.moment).map(line => line.moment)).toEqual(["ending"]);
  });

  it("is gleich fertig in the last grid step of its last morning", () => {
    const named = { ...morning, title: "Besuch", symbols: [kita], speech: "Heute ist Oma da." };
    expect(said([evening, named], at("09:50", "2026-09-02"), house([], [oma]))).toEqual(
      ["Es ist Mittwochmorgen. Heute ist Oma da.", "Besuch ist gleich fertig."]);
    /* The arrival likewise: the title, never the day's sentence. */
    const coming = { ...evening, title: "Besuch", symbols: [kita], speech: "Heute ist Oma da." };
    expect(said([coming, named], at("17:50"), house([], [oma]))[1]).toBe("Gleich kommt Besuch.");
  });

  it("is not the bracket around supper", () => {
    /* No *Danach kommt wieder …*: the evening is not an appointment that resumes. */
    expect(pressed(at("18:15"), [evening, morning, supper])).toEqual(["Es ist Dienstagabend, und Oma kommt.", "Jetzt ist Abendbrot."]);
  });

  it("says on the last morning that the guest leaves today, and nothing once she has", () => {
    expect(pressed(at("08:00", WEDNESDAY))[0]).toBe("Es ist Mittwochmorgen, und Oma fährt heute wieder.");
    expect(pressed(at("10:30", WEDNESDAY))[0]).toBe("Es ist Mittwochmorgen.");
  });

  it("is played from clips a recorder was asked for", () => {
    const known = new Set(vocabulary());
    for (const line of announce([evening, morning], at("08:00", WEDNESDAY), house([], [oma])))
      expect(line.parts.filter(part => !part.own).every(part => known.has(part.say))).toBe(true);
  });

  it("points the board at the card the sentence is about", () => {
    expect(announce([evening, morning], at("08:00", WEDNESDAY), house([], [oma]))[0]!.about).toBe("v@2");
  });

  it("is home again at the end time, so the next absence can be said", () => {
    const back = { ...morning, away: true, title: "Bei Oma", people: [] };
    const next = "2026-09-05";
    const away = (moment: Date) => announce([back], moment, house(), { awayFrom: next }).map(line => line.text);
    expect(away(at("09:00", WEDNESDAY))).not.toContain("Bald fahren wir weg.");
    expect(away(at("11:00", WEDNESDAY))).toContain("Bald fahren wir weg.");
  });

  it("lists the leaving sentence under the last day's own name", () => {
    const lines = couldSay("", { allDay: true, visiting: ["Oma"], date: "2026-09-06", leaves: "2026-09-12" });
    expect(lines.map(line => line.text)).toContain("Es ist Samstagmorgen, und Oma fährt heute wieder.");
    expect(lines.map(line => line.text)).toContain("Es ist Sonntagabend, und Oma kommt.");
  });
});

describe("the day's facts, every one of them, each said once", () => {
  const oma = person("o", "Oma"), malte = person("m", "Malte"), emma = { ...person("e", "Emma"), boardFor: true };
  const home = house([], [oma, malte, emma]);
  const day = (extra: Partial<Appointment>) => appointment(undefined, undefined, { id: Math.random().toString(), symbols: [], ...extra });
  const first = (week: Appointment[], time = "09:00") => said(week, at(time), home)[0];

  it("says a visit by its guests, and not its title besides", () => {
    expect(first([day({ people: ["o"], title: "Oma zu Besuch" })])).toBe("Es ist Dienstagmorgen, und Oma kommt.");
  });
  it("says a visit's own sentence instead of its guests, where one was written", () => {
    expect(first([day({ people: ["o"], speech: "Heute schläft Oma bei uns." })])).toBe("Es ist Dienstagmorgen. Heute schläft Oma bei uns.");
  });
  it("says every guest of the day, coming and leaving", () => {
    expect(first([day({ people: ["o"] }), day({ people: ["m"] })])).toBe("Es ist Dienstagmorgen, und Oma und Malte kommen.");
    const leaving = day({ people: ["o"], part: "last", start: "07:00", end: "10:00" });
    const coming = day({ people: ["m"], part: "first", start: "08:00", end: "20:30" });
    expect(first([leaving, coming])).toBe("Es ist Dienstagmorgen, und Malte kommt, und Oma fährt heute wieder.");
  });
  it("says every named fact of the day", () => {
    expect(first([day({ title: "Ferientag" }), day({ title: "Laternenfest" })])).toBe("Es ist Dienstagmorgen. Heute ist Ferientag. Heute ist Laternenfest.");
  });
  it("never makes a guest of a child the board is for", () => {
    expect(first([day({ people: ["e"], title: "Ferienlager" })])).toBe("Es ist Dienstagmorgen. Heute ist Ferienlager.");
  });
});
