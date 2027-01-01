// SPDX-License-Identifier: AGPL-3.0-or-later
// "Where is ...?" Finds a place by its name here, by the menu path, the button and the window title it had in the Windows app.
import { addressFor, allPlaces, menus, modules, oldEntriesOf, placeOf, recordAt, slug } from "./places";

export interface Hit {
  title: string;
  /** Where it was, or what one does there. */
  about: string;
  address: string;
}

interface Line extends Hit {
  words: readonly string[];
  /** Words that help to find it, but aren't its name. */
  others: readonly string[];
  /** Less is nearer to what somebody wants. */
  rank: number;
}

const wordsOf = (text: string): string[] => slug(text).split("-");

/** What staff say, and what no table has. */
const also: readonly (readonly [name: string, id: string])[] = [
  ["Images module", "images"],
  ["Appointment book, schedule", "schedule"],
  ["Ledger", "account"],
  ["Progress notes", "chart"],
  ["Log on, log off, switch user", "signin"],
];

export interface OldNames {
  entries: readonly (readonly string[])[];
  windows: readonly (readonly string[])[];
}

/** All there is to find. Addresses with a patient in them get the selected one. */
export function index({ entries, windows }: OldNames, patNum: number | null): readonly Line[] {
  const lines: Line[] = [];
  const add = (title: string, about: string, address: string | null, others: string, rank: number, name = title) => {
    if (address) lines.push({ title, about, address, words: wordsOf(name), others: wordsOf(others), rank });
  };
  for (const { name, short, place } of modules) {
    const address = addressFor(place, "", patNum);
    add(name, "Module", address, "module", 0);
    if (short !== name) add(name, `Module. In the Windows app: ${short}`, address, "module", 0, short);
  }
  for (const name of menus) add(name, "Menu", `/${name.toLowerCase()}`, "menu", 0);
  for (const place of allPlaces()) {
    // A module or a menu is there already, and a place with many pages is found by their names.
    const isThere =
      place.id === "setup" || place.id === "reports" || modules.some((module) => module.place === place.id);
    if (!isThere && !/\{(Page|Tool|Kind)\}/.test(place.address))
      add(place.title, place.what, addressFor(place.id, "", patNum), place.what, 1);
    for (const entry of oldEntriesOf(place.id)) {
      add(entry.name, entry.was, addressFor(place.id, entry.now, patNum), `${entry.was} ${entry.now}`, 2);
    }
  }
  for (const [name, id] of also)
    add(placeOf(id)?.title ?? name, placeOf(id)?.what ?? "", addressFor(id, "", patNum), name, 3);
  for (const [where = "", name = "", id = "", now = ""] of entries) {
    add(name, `${where}. Now: ${now}`, addressFor(id, now, patNum), `${where} ${now}`, 4);
  }
  for (const [title = "", id = "", does = ""] of windows) {
    const place = placeOf(id);
    if (!place) continue;
    // The window Operatories belongs to the menu entry of that name, not only to the setup of appointments.
    const now = oldEntriesOf(id).find((entry) => entry.name.toLowerCase() === title.toLowerCase())?.now;
    add(
      title,
      `A window of the Windows app: ${does}. Now: ${place.title}`,
      addressFor(id, now, patNum),
      `${does} ${place.title}`,
      5,
    );
  }
  return lines;
}

/** The best for what is typed. Every word must fit the beginning of one; the name counts more than the rest. */
export function find(lines: readonly Line[], typed: string, most = 12): readonly Hit[] {
  const record = /^([a-z][a-z -]*?)\s*#?\s*(\d{1,15})$/i.exec(typed.trim());
  const address = record && recordAt((record[1] ?? "").toLowerCase(), Number(record[2]));
  const hits: Hit[] = address ? [{ title: `${record[1]} ${record[2]}`, about: "Opens it by its number", address }] : [];

  const asked = wordsOf(typed).filter(Boolean);
  if (asked.length === 0) return hits;
  const scored: { line: Line; score: number }[] = [];
  for (const line of lines) {
    let score = line.rank;
    for (const word of asked) {
      if (line.words.includes(word)) continue;
      if (line.words.some((own) => own.startsWith(word))) score += 2;
      else if (line.others.some((own) => own.startsWith(word))) score += 20;
      else score = Number.POSITIVE_INFINITY;
    }
    if (score === Number.POSITIVE_INFINITY) continue;
    // "Recall" before "Recall Types": the fewer other words, the nearer.
    scored.push({
      line,
      score:
        score + Math.max(0, line.words.length - asked.length) + (line.words[0]?.startsWith(asked[0] ?? "") ? 0 : 2),
    });
  }
  scored.sort((one, other) => one.score - other.score);
  const seen = new Set<string>();
  for (const { line } of scored) {
    // The same name for the same place once, whatever it was before.
    const key = `${line.title.toLowerCase()} ${line.address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ title: line.title, about: line.about, address: line.address });
    if (hits.length >= most) break;
  }
  return hits;
}
