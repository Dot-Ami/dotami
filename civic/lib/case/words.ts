import { isSubject, type CaseDoc, type Kind, newCard, newCase, newTie } from "./model.ts";

/** Ways to say how two cards join, to pick from or write over. None says where anyone lives, or that anyone did wrong. */
const WAYS: Partial<Record<`${Kind}-${Kind}`, string[]>> = {
  "person-event": ["was at", "saw", "told me about"],
  "person-person": ["was with", "knows", "works with", "paid", "phoned"],
  "person-organisation": ["works for", "owns", "is a director of", "paid", "was paid by"],
  "person-place": ["was seen at", "works at"],
  "organisation-organisation": ["paid", "was paid by", "owns", "has the same address as"],
  "organisation-event": ["took part in", "paid for"],
  "organisation-place": ["is at", "owns"],
  "event-event": ["came before", "led to"],
  "event-place": ["happened at"],
};
export function ways(from: Kind, to: Kind): string[] {
  if (WAYS[`${from}-${to}`]) return WAYS[`${from}-${to}`]!;
  if (isSubject(from) || from === "event") return to === "file" ? ["is shown in"] : isSubject(to) ? ["is joined to"] : ["is named in", "is shown in"];
  return from === "file" ? ["shows"] : ["mentions", "shows"];
}

/** The words of each kind's fields. */
export const ASKS: Record<Exclude<Kind, "file">, { title: string; text: string; hint?: string }> = {
  event: { title: "What happened, in a few words", text: "What you know about it", hint: "Say what was seen or heard. Leave why it happened for later." },
  person: { title: "Name, or what they looked like", text: "What you know about them", hint: "Leave out their home address and their family. Police can look those up, and it keeps others safe if this file is ever lost." },
  organisation: { title: "Its name", text: "What you know about it" },
  place: { title: "What people call it", text: "What you know about it", hint: "For a private home, a street or an area is enough here." },
  note: { title: "A short title", text: "What you saw, heard or were told", hint: "Use the exact words you remember, and say which are exact." },
  record: { title: "What it is", text: "What it says", hint: "Copy the words that matter. Keep the paper itself safe." },
};

/** A made-up case to look around in. Every name, number and place in it is invented. */
export function exampleCase(id: string, now: string): CaseDoc {
  const doc = newCase(id, "Made-up example: barrels behind the hall", "Who left the barrels behind the community hall, and what is in them?", now);
  const cards = [
    newCard("left", "event", now, { title: "Truck leaves barrels", text: "A white truck stopped behind the hall. Someone rolled six blue barrels off it and drove away.", day: "2026-03-03", time: "21:15", where: "Nowhere Community Hall", basis: "saw" }),
    newCard("smell", "event", now, { title: "Smell of paint thinner", text: "Two people at the hall noticed it by the back door.", day: "2026-03-05", where: "Nowhere Community Hall", basis: "told", source: "Zephyrine Quillfeather" }),
    newCard("gone", "event", now, { title: "Two barrels gone", text: "Four left. Tire marks in the snow.", day: "2026-03-19", time: "07:40", where: "Nowhere Community Hall", basis: "saw" }),
    newCard("driver", "person", now, { title: "Driver in the grey jacket", text: "Tall, short beard, about 40.", role: "reported", basis: "saw" }),
    newCard("zeph", "person", now, { title: "Zephyrine Quillfeather", text: "Runs the hall.", role: "witness", sure: "I know them", basis: "saw" }),
    newCard("haul", "organisation", now, { title: "Pretend Haulage Ltd.", also: ["Pretend Haulage"], basis: "record", source: "The invoice" }),
    newCard("paint", "organisation", now, { title: "Imaginary Paint Works", basis: "guess" }),
    newCard("hall", "place", now, { title: "Nowhere Community Hall", basis: "saw" }),
    newCard("call", "note", now, { title: "Call with Zephyrine", text: "Zephyrine Quillfeather says a white truck, plate ABC-1234, was there the week before too. The hall never asked for barrels.", day: "2026-03-06", basis: "told", source: "Zephyrine Quillfeather" }),
    newCard("bill", "record", now, { title: "Invoice left in the mailbox", text: "Pretend Haulage Ltd., invoice INV-20417, $4,870 for “disposal”. Truck ABC-1234. Billed to Imaginary Paint Works.", day: "2026-03-02", basis: "record", source: "Found in the hall’s mailbox" }),
  ];
  const ties = [
    newTie("t1", "driver", "left", "was at", "saw", now),
    newTie("t2", "left", "hall", "happened at", "saw", now),
    newTie("t3", "gone", "hall", "happened at", "saw", now),
    newTie("t4", "driver", "haul", "works for", "guess", now),
    newTie("t5", "haul", "paint", "was paid by", "record", now, { proof: ["bill"] }),
    newTie("t6", "zeph", "smell", "told me about", "told", now),
  ];
  return {
    ...doc,
    cards: Object.fromEntries(cards.map((c) => [c.id, c])),
    ties: Object.fromEntries(ties.map((t) => [t.id, t])),
    ideas: {
      i1: { id: "i1", text: "Someone dumped waste they were paid to get rid of properly", ordinary: false, marks: { bill: "for", left: "for" }, made: now },
      i2: { id: "i2", text: "The hall agreed to store them for a while", ordinary: true, marks: { call: "against", gone: "for" }, made: `${now}+` },
    },
    jobs: { j1: { id: "j1", text: "Ask the hall’s board if anyone agreed to store barrels.", state: "asked", answer: "", made: now } },
  };
}
