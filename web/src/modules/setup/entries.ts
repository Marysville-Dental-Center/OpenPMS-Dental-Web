// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands in Setup, Lists and Tools, from the old menus (docs/parity.md), and finding in it by any word, old or new.

import { addressFor, allPlaces, isBuilt, menuOf, type OldEntry, slug } from "../../app/places";
import type { Permission } from "../../app/rights";
import { accountPages, electronicBillingPage } from "./account/pages";
import { categories } from "./categories";
import { chartPages } from "./chart/pages";
import { addressOf } from "./definitions";
import { ehrPage } from "./ehr/pages";
import { insurancePages } from "./insurance/pages";
import { featuresPage, managePages } from "./manage/pages";
import { practicePage } from "./practice/page";
import { type Infos, saidWith } from "./preferences/infos";
import { addressOfPage, pages, securityPage } from "./preferences/pages";
import { reminderPages } from "./reminders/pages";
import { formsPages } from "./sheets/pages";

export type Part = "Setup" | "Lists" | "Tools";
export const parts: readonly Part[] = ["Setup", "Lists", "Tools"];

export interface Entry {
  name: string;
  /** The heading above it in the old menu. */
  area: string;
  address: string;
  /** Somewhere else than in this menu: where. */
  elsewhere: string | null;
  isBuilt: boolean;
}

/** Places with many pages, of which only these are here. The others say where they are in the Windows app. */
export const pagesHere: Readonly<Record<string, readonly string[]>> = {
  "setup-appointments": [
    "appointment-field-defs",
    "appointment-rules",
    "appointment-types",
    "appointment-views",
    "confirmations",
    "operatories",
    "proc-colors",
    "reactivation",
    "recall",
    "recall-types",
  ],
  "setup-manage": [
    "automation",
    "e-mail",
    "inventory",
    "messaging",
    "messaging-buttons",
    "reports",
    "tasks",
    "time-cards",
  ],
  "setup-advanced": ["data-paths", "hie", "scheduled-processes", "show-features", "ssh-host-keys"],
  "setup-account": [
    "allocations",
    "default-cc-procedures",
    "dunning-messages",
    "electronic-billing",
    "pay-plan-templates",
  ],
  "setup-insurance": [
    "claim-forms",
    "clearinghouse-payers",
    "clearinghouses",
    "insurance-blue-book",
    "insurance-categories",
    "insurance-filing-codes",
    "insurance-verification",
    "payer-ids",
    "predeterminations",
  ],
  "setup-imaging": ["devices", "mounts"],
  "setup-patients": ["field-display", "patient-field-defs", "required-fields"],
  "setup-chart": ["auto-codes", "code-groups", "ortho", "perio", "prescriptions", "procedure-buttons"],
};

/** They stand on a page of which other parts are here already. */
const notHere: ReadonlySet<string> = new Set(["Letters", "Questionnaire"]);

const isHere = (place: string, address: string | null): boolean => {
  const some = pagesHere[place];
  return isBuilt(place) && (!some || some.includes(address?.split("/").at(-1) ?? ""));
};

const plainly = { Appointments: "Appointments", General: "The practice" } as Readonly<Record<string, string>>;

/** Entries that are a part of a page, which has the whole address of it. */
const partOf: Readonly<Record<string, string>> = {
  "Fee Schedule Groups": "/setup/fees?view=groups",
  "Quick Paste Notes": "/setup/notes?view=quick",
  eForms: "/setup/forms?view=eforms",
  Letters: "/setup/forms?view=letters",
  Questionnaire: "/setup/forms?view=questionnaire",
  Allergies: "/lists/clinical?view=allergies",
  Medications: "/lists/clinical?view=medications",
  Problems: "/lists/clinical?view=problems",
  // What belongs to one computer stands on its own page.
  Camera: "/setup/this-computer",
  Scanning: "/setup/this-computer",
  Counties: "/lists/places?view=counties",
  Sites: "/lists/places?view=sites",
  "State Abbreviations": "/lists/places?view=states",
  "Postal Codes": "/lists/places?view=zip-codes",
  "Zip Codes": "/lists/places?view=zip-codes",
};

/** Windows that were opened from another one, and stand here beside their like. */
const beside: Readonly<Record<string, readonly Entry[]>> = {
  Appointments: [
    {
      name: "Proc Colors",
      area: "Appointments",
      address: "/setup/appointments/proc-colors",
      elsewhere: null,
      isBuilt: true,
    },
  ],
  // In the Windows app they open from the menus of the patient's forms and of the dashboards.
  "Forms and Notes": [
    {
      name: "Patient Form Options",
      area: "Forms and Notes",
      address: "/setup/forms?view=options",
      elsewhere: null,
      isBuilt: true,
    },
    {
      name: "Patient Dashboards",
      area: "Forms and Notes",
      address: "/setup/forms?view=dashboards",
      elsewhere: null,
      isBuilt: true,
    },
  ],
  // Instead of the printers and the scanner of each computer, File > Printer and Setup > Imaging > Scanning.
  Imaging: [
    {
      name: "Scanners and Printers",
      area: "Imaging",
      address: "/setup/this-computer?view=network",
      elsewhere: null,
      isBuilt: true,
    },
  ],
  "Family / Insurance": [
    {
      name: "Clearinghouse Payers",
      area: "Family / Insurance",
      address: "/setup/insurance/clearinghouse-payers",
      elsewhere: null,
      isBuilt: true,
    },
    {
      name: "Field Display",
      area: "Family / Insurance",
      address: "/setup/patients/field-display",
      elsewhere: null,
      isBuilt: true,
    },
  ],
  Chart: ["Ortho", "Perio", "Prescriptions"].map((name) => ({
    name,
    area: "Chart",
    address: `/setup/chart/${slug(name)}`,
    elsewhere: null,
    isBuilt: true,
  })),
  Account: [
    ...["Dunning Messages", "Electronic Billing"].map((name) => ({
      name,
      area: "Account",
      address: `/setup/account/${slug(name)}`,
      elsewhere: null,
      isBuilt: true,
    })),
    {
      name: "Billing Defaults",
      area: "Account",
      address: "/billing/statements",
      elsewhere: "Billing",
      isBuilt: isBuilt("billing"),
    },
  ],
};

const entryOf = (part: Part, area: string, entry: OldEntry): Entry => ({
  name: entry.name,
  area,
  address: partOf[entry.name] ?? addressFor(entry.place, entry.now) ?? "/setup",
  elsewhere: entry.now.startsWith(part) ? null : (entry.now.split(" > ")[0] ?? null),
  isBuilt:
    partOf[entry.name] === "/setup/this-computer"
      ? isBuilt("this-computer")
      : !notHere.has(entry.name) && isHere(entry.place, addressFor(entry.place, entry.now)),
});

/** Group by group, in the old order. */
export function groupsOf(part: Part): readonly { title: string; entries: readonly Entry[] }[] {
  return menuOf(part).parts.map(({ title, entries }) => {
    const area = part === "Setup" ? (plainly[title] ?? title) : title === "General" ? part : title;
    return { title: area, entries: [...entries.map((entry) => entryOf(part, area, entry)), ...(beside[area] ?? [])] };
  });
}

/** The entry of an address: that of the part of a page, else of the page. */
export function entryAt<One extends { address: string }>(entries: readonly One[], path: string): One | undefined {
  const [page = ""] = path.split("?");
  return (
    entries.find(({ address }) => address === path) ??
    entries.find(({ address }) => page === address || page.startsWith(`${address}/`))
  );
}

/** The group that an address belongs to: what stands at the left of a page. */
export function groupAt(path: string): { title: string; entries: readonly Entry[] } | undefined {
  const groups = parts.flatMap(groupsOf);
  const has = (own: (entry: Entry) => boolean) => groups.find(({ entries }) => entries.some(own));
  return (
    has(({ address }) => path === address) ??
    has((entry) => entryAt([entry], path) !== undefined) ??
    // A page of which each entry has only a part.
    has(({ address }) => address.split("?")[0] === path)
  );
}

/** What the old menus had and nobody needs any more, with the reason. */
export const goneFrom = (part: Part): readonly { name: string; why: string }[] =>
  menuOf(part).gone.map(({ name, now }) => ({ name, why: now }));

export interface Found {
  name: string;
  /** "Setup > Appointments" */
  where: string;
  address: string;
  /** What one does there, or the words of the category. */
  about: string;
  /** Of a single setting, by which more is said about it. */
  setting?: string;
  /** What one needs to change it. It is found without it too. */
  right?: Permission;
}

const about = new Map([...allPlaces()].map(({ address, what }) => [address, what]));

/** The single settings, each on its page of Preferences. */
const settings: readonly Found[] = [
  ...pages.map((page) => ({ page, where: `Setup > Preferences > ${page.title}`, address: addressOfPage(page) })),
  {
    page: securityPage,
    where: `Setup > Users and Security > ${securityPage.title}`,
    address: "/setup/security?view=global",
    right: "SecurityAdmin" as const,
  },
  { page: practicePage, where: "Setup > Practice", address: "/setup/practice" },
  ...reminderPages.map(({ page, address }) => ({ page, where: `Setup > Appointments > ${page.title}`, address })),
  ...insurancePages.map(({ page, address }) => ({
    page,
    where: `Setup > Family / Insurance > ${page.name}`,
    address,
  })),
  ...chartPages.map(({ page, address }) => ({ page, where: `Setup > Chart > ${page.name}`, address })),
  ...accountPages.map(({ page, address }) => ({
    page,
    where: `Setup > Account > ${page.name}`,
    address,
    ...(page === electronicBillingPage && { right: "Billing" as const }),
  })),
  ...formsPages.map(({ page, address }) => ({ page, where: `Setup > Forms and Notes > ${page.name}`, address })),
  { page: ehrPage, where: "Setup > Chart > EHR > EHR Settings", address: "/setup/ehr?view=settings" },
  ...managePages.map((one) => (one.page === featuresPage ? { ...one, right: "ShowFeatures" as const } : one)),
].flatMap(({ page, where, address, ...own }) =>
  page.groups.flatMap(({ title, rows }) =>
    rows.flatMap((row) =>
      row.kind === "way"
        ? []
        : [
            {
              name: row.text,
              where,
              address,
              about: [title, row.hint].filter((one) => one && one !== row.text).join(". "),
              setting: row.name,
              right: row.needs ?? ("right" in own ? own.right : "Setup"),
            },
          ],
    ),
  ),
);

const isNamed = new Set(settings.map(({ address, name }) => `${address} ${name}`));

const wordsIn = (typed: string) => typed.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * All words have to be there, in the name, the place or what is said about it. What has them in its name stands first. `more`: the settings
 * that came after the page (finds.ts).
 */
export function find(typed: string, infos: Infos = {}, more: readonly Found[] = []): readonly Found[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const all: Found[] = [
    ...parts.flatMap((part) =>
      groupsOf(part).flatMap(({ title, entries }) =>
        entries.map(({ name, address }) => ({
          name,
          where: title === part ? part : `${part} > ${title}`,
          address,
          about: about.get(address) ?? "",
        })),
      ),
    ),
    ...settings,
    ...more.filter((one) => !isNamed.has(`${one.address} ${one.name}`)),
    ...categories.map((one) => ({
      name: one.name,
      where: "Setup > Definitions",
      address: addressOf(one),
      about: one.help.split("\n", 1)[0] ?? "",
      right: "DefEdit" as const,
    })),
  ];
  const fits = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  const named = all.filter(({ name }) => fits(name));
  // The name of a page finds the page, and not each of its fields.
  const isOnlyPlaced = (one: Found) =>
    more.includes(one) && !words.some((word) => `${one.name} ${one.about}`.toLowerCase().includes(word));
  const placed = all.filter(
    (one) => !named.includes(one) && !isOnlyPlaced(one) && fits(`${one.name} ${one.where} ${one.about}`),
  );
  const said = all.flatMap((one) => {
    const info = one.setting ? infos[one.setting] : undefined;
    if (!info || named.includes(one) || placed.includes(one)) return [];
    const text = `${one.name} ${one.where} ${one.about}`;
    if (!fits(`${text} ${info.join(" ")}`)) return [];
    const words = wordsIn(typed).filter((word) => !text.toLowerCase().includes(word));
    return [{ ...one, about: saidWith(info, words) ?? one.about }];
  });
  return [...named, ...placed, ...said];
}

/** Of what isn't needed any more, by the same words. */
export function findGone(typed: string): readonly { name: string; why: string }[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return parts
    .flatMap(goneFrom)
    .filter(({ name, why }) => words.every((word) => `${name} ${why}`.toLowerCase().includes(word)));
}

/** The text in pieces, those that were typed marked. */
export function marked(text: string, typed: string): readonly { at: number; text: string; isFound: boolean }[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const pieces: { at: number; text: string; isFound: boolean }[] = [];
  const small = text.toLowerCase();
  let from = 0;
  while (from < text.length) {
    const next = words
      .map((word) => ({ at: small.indexOf(word, from), length: word.length }))
      .filter(({ at }) => at >= 0)
      .sort((one, other) => one.at - other.at || other.length - one.length)[0];
    const until = next?.at ?? text.length;
    if (until > from) pieces.push({ at: from, text: text.slice(from, until), isFound: false });
    if (!next) break;
    pieces.push({ at: next.at, text: text.slice(next.at, next.at + next.length), isFound: true });
    from = next.at + next.length;
  }
  return pieces;
}
