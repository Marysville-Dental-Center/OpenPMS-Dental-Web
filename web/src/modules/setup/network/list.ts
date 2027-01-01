// SPDX-License-Identifier: AGPL-3.0-or-later
// The scanners and printers in the practice's network: one preference with both lists (docs/parity.md, "The list of scanners and printers").
// What a later version has put into it stays as it is when the list is saved.
import { sendOwn } from "../../../api/client";
import { changedSince } from "../draft";
import { changed } from "../table";

export const prefName = "NetworkScannersAndPrinters";

export interface Scanner {
  Id: string;
  Name: string;
  Address: string;
  /** SHA-256 of its certificate. Null without encryption. */
  CertificateMark: string | null;
  FirstFor?: readonly string[];
}
export interface Printer {
  Id: string;
  Name: string;
  /** Its name in the print system of the web server's computer. */
  Queue: string;
}
export interface Devices {
  Scanners: readonly Scanner[];
  Printers: readonly Printer[];
}
export type Kind = keyof Devices;

/** Null: this isn't such a list, and nothing is saved over it. */
export function devicesIn(text: string): Devices | null {
  if (!text.trim()) return { Scanners: [], Printers: [] };
  try {
    const all = JSON.parse(text) as Partial<Devices> | null;
    return Array.isArray(all?.Scanners) && Array.isArray(all.Printers) ? (all as Devices) : null;
  } catch {
    return null;
  }
}

const most = 50;
const mostBytes = 65_535;

/** What the whole list would be too much of. */
export function tooMuch(all: Devices): string | null {
  if (all.Scanners.length > most || all.Printers.length > most) return `There can be at most ${most} of each.`;
  return new TextEncoder().encode(JSON.stringify(all)).length > mostBytes ? "The list is too long to be saved." : null;
}

/** Of a new entry: from its name, each once. It stays when the name changes. */
export function idFor(name: string, taken: readonly string[]): string {
  const plain = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-$/, "");
  const first = plain || "device";
  for (let count = 1; ; count++) {
    const id = count === 1 ? first : `${first}-${count}`;
    if (!taken.includes(id)) return id;
  }
}

export function nameFault(name: string, others: readonly { Name: string }[]): string | null {
  if (!name.trim()) return "Enter a name.";
  if ([...name].length > 100) return "A name has at most 100 letters.";
  return others.some((one) => one.Name === name) ? "Another one has this name already." : null;
}

export const isEncrypted = (address: string): boolean => /^https:/i.test(address.trim());

/** The rest of an address is looked at by the server. */
export function addressFault(address: string): string | null {
  if (!address) return "Enter the address of the scanner.";
  if (!/^https?:\/\/[^/]/i.test(address)) return "The address begins with http:// or https://.";
  if (address.includes("@")) return "A scanner that wants a name and password isn't supported.";
  if (/[?#\s]/.test(address)) return "There is no ?, no # and no space in the address of a scanner.";
  return address.length > 255 ? "The address has at most 255 letters." : null;
}

export function queueFault(queue: string): string | null {
  if (!queue) return "Choose the printer in the server's print system.";
  return /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,126}$/.test(queue)
    ? null
    : "The name in the print system has letters, digits, -, _ and . only.";
}

/**
 * With an entry changed, added (`row` is undefined), or gone (`change` is null). A text: why not, when somebody else has changed or deleted
 * what was shown.
 */
export function withEntry<K extends Kind>(
  all: Devices,
  kind: K,
  row: Devices[K][number] | undefined,
  change: Partial<Devices[K][number]> | null,
): Devices | string {
  const rows: readonly (Scanner | Printer)[] = all[kind];
  if (!row) {
    const taken = rows.map(({ Id }) => Id);
    const made = { Id: idFor(change?.Name ?? "", taken), ...change };
    return { ...all, [kind]: [...rows, made] };
  }
  const now = rows.find(({ Id }) => Id === row.Id);
  if (!now) return "Somebody else has deleted it meanwhile.";
  const shown = change ? Object.fromEntries(Object.keys(change).map((name) => [name, row[name as never]])) : row;
  if (Object.keys(changed(shown, now as object)).length > 0) return changedSince;
  const next = change
    ? rows.map((one) => (one === now ? { ...one, ...change } : one))
    : rows.filter((one) => one !== now);
  return { ...all, [kind]: next };
}

/** In another order. What somebody else has added meanwhile stands at the end. */
export function inOrder(all: Devices, kind: Kind, ids: readonly string[]): Devices {
  const placeOf = ({ Id }: { Id: string }) => (ids.includes(Id) ? ids.indexOf(Id) : ids.length);
  return { ...all, [kind]: all[kind].toSorted((one, other) => placeOf(one) - placeOf(other)) };
}

// ---- The web server's own part, docs/web-server.md, "Scanners and printers in the network". Both need Setup. ----

export interface Offered {
  CertificateMark: string | null;
  Sources: readonly {
    Source: "Feeder" | "Glass";
    IsBothSides: boolean;
    Colors: readonly { Color: "BlackAndWhite" | "Gray" | "Color"; Resolutions: readonly number[] }[];
  }[];
}
export interface Queue {
  Queue: string;
  About: string | null;
  Place: string | null;
  Is: "Ready" | "Printing" | "Stopped";
  Reason: string | null;
}

/** Asks the scanner at this address what it can do. Nothing is kept of it. */
export const testScanner = (Address: string): Promise<Offered> => sendOwn("POST", "/app/scanners/test", { Address });
export const readQueues = async (signal: AbortSignal): Promise<readonly Queue[]> =>
  (await sendOwn<{ Queues: readonly Queue[] }>("GET", "/app/printers/queues", undefined, { signal })).Queues;

const colors = { BlackAndWhite: "black and white", Gray: "gray", Color: "color" } as const;
const reasons: Readonly<Record<string, string>> = {
  PaperEmpty: "No paper",
  PaperJam: "Paper jam",
  CoverOpen: "Cover open",
  InkEmpty: "No ink",
  Paused: "Paused",
  NotReachable: "Not reachable",
};

/** "Feeder, both sides: black and white, gray, color, up to 600 dpi" */
export const offeredWords = ({ Sources }: Offered): readonly string[] =>
  Sources.map(({ Source, IsBothSides, Colors }) => {
    const finest = Math.max(...Colors.flatMap(({ Resolutions }) => Resolutions));
    const kinds = Colors.map(({ Color }) => colors[Color]).join(", ");
    return `${Source}${IsBothSides ? ", both sides" : ""}: ${kinds}, up to ${finest} dpi`;
  });
export const queueWords = ({ Queue, About, Place, Is, Reason }: Queue): { text: string; about: string } => ({
  text: Queue,
  about: [About, Place, Is === "Stopped" ? (reasons[Reason ?? ""] ?? "Stopped") : ""].filter(Boolean).join(", "),
});
