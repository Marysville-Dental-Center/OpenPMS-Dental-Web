// SPDX-License-Identifier: AGPL-3.0-or-later
// What has which address, what it was called in the Windows app, and what is built. The tables come from docs/parity.md.
import type { IconName } from "../ui/Icon";
import { pageParts, panelParts } from "./built";
import { menu, pages } from "./pages.data";

export interface Place {
  id: string;
  /** With {PatNum} or {Page} in it, or in parentheses when it has none of its own. */
  address: string;
  title: string;
  area: string;
  /** What one does there. */
  what: string;
}

const places = new Map<string, Place>(
  pages.map(([id = "", address = "", title = "", area = "", what = ""]) => [id, { id, address, title, area, what }]),
);
export const placeOf = (id: string): Place | undefined => places.get(id);
export const allPlaces = (): Iterable<Place> => places.values();

/** What is here: these parts of the frame, and what the modules have. All else says where it is in the Windows app. */
const built: ReadonlySet<string> = new Set([
  "signin",
  "shell",
  "search",
  "patient-select",
  "setup",
  "reports",
  "windows-app",
  ...pageParts.ids,
  ...panelParts.ids,
]);
export const isBuilt = (id: string): boolean => built.has(id);

/** Places that aren't pages: there is nothing to open, only something to say. */
const without: ReadonlySet<string> = new Set(["gone", "server-tool", "shared"]);

export const hasAddress = (place: Place): boolean => place.address.startsWith("/");

// ---- Addresses --------------------------------------------------------------------------------------------------------------------

const wordsOf = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
export const slug = (text: string): string => wordsOf(text).join("-");

/** The last part of "Setup > Chart > Auto Codes; also from the chart": "Auto Codes". */
const lastPart = (path: string) => path.split(/[;:,]/, 1)[0]?.split(">").at(-1)?.trim() ?? "";

/** What stands on the page of another place, as soon as that one is built. */
const partOf: Readonly<Record<string, string>> = { "time-clock": "manage" };

/**
 * Where an old entry leads now. An address with a patient in it gets the selected one; without a patient, and for a place without an
 * address, it is the page that says where to find it.
 */
export function addressFor(id: string, now = "", patNum: number | null = null): string | null {
  const place = places.get(id);
  if (!place || without.has(id)) return null;
  const whole = partOf[id];
  let address = (whole && pageParts.ids.includes(whole) && places.get(whole)?.address) || place.address;
  if (patNum !== null) address = address.replace("{PatNum}", String(patNum));
  const name = lastPart(now);
  // {Page}, {Tool}, {Kind}, {Category}, {Report} are words. "Setup > Preferences" is the page itself, "Setup > Chart > Auto Codes" one in it.
  address = address.replace(/\/\{(Page|Tool|Kind|Category|Report)\}$/, () =>
    !name || name === place.title ? "" : `/${slug(name)}`,
  );
  return address.startsWith("/") && !address.includes("{") ? address : `/where/${id}`;
}

const patterns = [...places.values()]
  .filter(hasAddress)
  .map((place) => ({
    place,
    fields: [...place.address.matchAll(/\{(\w+)\}/g)].map(([, field = ""]) => field),
    pattern: new RegExp(
      `^${place.address
        .replace(/\/\{(Page|Tool|Kind|Category|Report)\}/g, "(?:/([a-z0-9-]+))?")
        // A record that isn't stored yet has a word in the place of its number: /payments/new.
        .replace(/\{\w+\}$/, "(\\d+|new)")
        .replace(/\{\w+\}/g, "(\\d+)")}/?$`,
    ),
  }))
  // "/reports/graphs" before "/reports/{Report}", and "/appointments/book" before "/appointments/{AptNum}".
  .sort((one, other) => one.fields.length - other.fields.length);

export interface Found {
  place: Place;
  /** The word in the address, where one place holds many: "operatories". */
  page: string | undefined;
  /** The number in the address: a patient's, a claim's. */
  number: number | undefined;
}

export function placeAt(path: string): Found | undefined {
  for (const { place, pattern } of patterns) {
    const match = pattern.exec(path);
    if (!match) continue;
    const value = match[1];
    const isNumber = value !== undefined && /^\d+$/.test(value);
    return { place, page: isNumber ? undefined : value, number: isNumber ? Number(value) : undefined };
  }
  return undefined;
}

/** The address of a record by its number: "claim 4471". */
export function recordAt(word: string, number: number): string | undefined {
  const known = patterns.find(
    ({ place, fields }) =>
      fields.length === 1 &&
      fields[0]?.endsWith("Num") &&
      place.address.endsWith("}") &&
      place.title.toLowerCase() === word,
  );
  return known?.place.address.replace(/\{\w+\}/, String(number));
}

// ---- The modules of the Windows app ----------------------------------------------------------------------------------------------------------------------

export interface Module {
  /** Also the area of the places that belong to it. */
  name: string;
  /** Where there is little room: as the bar of the Windows app has it. */
  short: string;
  /** The place it opens. */
  place: string;
  icon: IconName;
}

export const modules: readonly Module[] = [
  { name: "Appointments", short: "Appts", place: "schedule", icon: "appointments" },
  { name: "Family", short: "Family", place: "family", icon: "family" },
  { name: "Account", short: "Account", place: "account", icon: "account" },
  { name: "Treatment Plan", short: "Tx Plan", place: "treatment-plan", icon: "treatmentPlan" },
  { name: "Chart", short: "Chart", place: "chart", icon: "chart" },
  { name: "Imaging", short: "Imaging", place: "images", icon: "imaging" },
  { name: "Manage", short: "Manage", place: "manage", icon: "manage" },
];

// ---- The header -------------------------------------------------------------------------------------------------------------------

export interface Destination {
  name: "Appointments" | "Patients" | "Tasks" | "Billing" | "Reports" | "CRM";
  /** The place it opens. */
  place: string;
  icon: IconName;
}

/** What stands in the header, in the order of Alt+1 to Alt+6. Setup is at the gear, Manage at the person. */
export const destinations: readonly Destination[] = [
  { name: "Appointments", place: "schedule", icon: "appointments" },
  { name: "Patients", place: "patients", icon: "person" },
  { name: "Tasks", place: "tasks", icon: "tasks" },
  // What is to do in Billing, where that is a place of its own.
  { name: "Billing", place: places.has("billing-home") ? "billing-home" : "billing", icon: "account" },
  { name: "Reports", place: "reports", icon: "chart" },
  { name: "CRM", place: "crm", icon: "chat" },
];

const billing = /^\/(billing|claims|payments|payment-plans|procedures|insurance|deposits|collections)(\/|$)/;

/** Under which of them a page stands. */
export function destinationAt(path: string): Destination["name"] | undefined {
  if (/^\/patients(\/|$)/.test(path)) return "Patients";
  if (/^\/tasks(\/|$)/.test(path)) return "Tasks";
  if (billing.test(path)) return "Billing";
  const area = placeAt(path)?.place.area;
  return area === "Appointments" || area === "Reports" || area === "CRM" ? area : undefined;
}

/** The tabs of a patient: the old modules in their old order, with Overview before and Forms behind them. */
export const patientTabs: readonly { name: string; place: string; icon: IconName }[] = [
  { name: "Overview", place: "overview", icon: "overview" },
  { name: "Family", place: "family", icon: "family" },
  { name: "Account", place: "account", icon: "account" },
  { name: "Treatment Plan", place: "treatment-plan", icon: "treatmentPlan" },
  { name: "Chart", place: "chart", icon: "chart" },
  { name: "Imaging", place: "images", icon: "imaging" },
  { name: "Forms", place: "patient-forms", icon: "forms" },
];

/** Under which tab a page of a patient stands: itself, or the tab of its area, as Chart for the perio chart. */
export function tabAt(path: string): string | undefined {
  const place = placeAt(path)?.place;
  const own = patientTabs.find((tab) => tab.place === place?.id);
  return (own ?? patientTabs.slice(1, -1).find((tab) => placeOf(tab.place)?.area === place?.area))?.place;
}

/** Where a patient opens: Overview, and until that is here the first tab that is. */
export const openingOf = (patNum: number): string =>
  addressFor((patientTabs.find(({ place }) => isBuilt(place)) ?? { place: "overview" }).place, "", patNum) ?? "/";

// ---- Menus ------------------------------------------------------------------------------------------------------------------------

export interface OldEntry {
  /** As it is called in the menu. */
  name: string;
  /** "Main menu > Setup > Chart > Auto Codes" */
  was: string;
  /** What stands there now. */
  now: string;
  place: string;
}

export interface MenuPart {
  title: string;
  entries: readonly OldEntry[];
}

/** The old main menu, as the Windows app names and orders it. Setup, Lists and Tools are at the gear, File and Help at the person. */
export const menus = ["File", "Setup", "Lists", "Reports", "Tools", "Help"] as const;
export type MenuName = (typeof menus)[number];

/** Every entry of one menu, in its old order: first those that stand alone, then group by group; and those that are no longer needed. */
export function menuOf(name: MenuName): { parts: readonly MenuPart[]; gone: readonly OldEntry[] } {
  const parts = new Map<string, OldEntry[]>([["", []]]);
  const gone: OldEntry[] = [];
  for (const [old = "", place = "", now = ""] of menu) {
    const path = old.split(" > ");
    // "Custom Reports" stood beside Reports.
    const isHere = path[0] === name || (name === "Reports" && old === "Custom Reports");
    if (!isHere || (path.length === 1 && old !== "Custom Reports")) continue;
    if (!place) {
      parts.set(path.slice(1).join(" > "), []);
      continue;
    }
    const entry = { name: path.at(-1) ?? old, was: `Main menu > ${old}`, now, place };
    if (without.has(place)) gone.push(entry);
    else parts.get(path.slice(1, -1).join(" > "))?.push(entry);
  }
  return {
    parts: [...parts]
      .filter(([, entries]) => entries.length > 0)
      .map(([title, entries]) => ({ title: title || "General", entries })),
    gone,
  };
}

/** The old menu entries that lead to a place, and of a place with many pages only those of this page. */
export function oldEntriesOf(id: string, address?: string): readonly OldEntry[] {
  const all = menu
    .filter(([, place]) => place === id)
    .map(([old = "", place = "", now = ""]) => ({
      name: old.split(" > ").at(-1) ?? old,
      was: `Main menu > ${old}`,
      now,
      place,
    }));
  const exact = address ? all.filter((entry) => addressFor(id, entry.now) === address) : [];
  return exact.length > 0 ? exact : all;
}

/** "Operatories", not "Setup of appointments", where the address says which of its pages it is. */
export function nameOfPage({ place, page }: Found, path: string): string {
  if (!page) return modules.find((module) => module.place === place.id)?.name ?? place.title;
  const old = oldEntriesOf(place.id, path);
  const name = page.replaceAll("-", " ");
  return (old.length === 1 && old[0]?.name) || name.charAt(0).toUpperCase() + name.slice(1);
}
