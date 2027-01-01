// SPDX-License-Identifier: AGPL-3.0-or-later
// The settings that don't stand on a page like those of Preferences, for the search of Setup: fields of the other pages, and those of card
// processors and program links.
import type { Schemas } from "../../api/types";
import type { Permission } from "../../app/rights";
import { processors } from "./cards/processors";
import type { Found } from "./entries";
import { finds } from "./finds.data";
import { windows } from "./programs/windows";

const ofPages: readonly Found[] = finds.flatMap(({ where, address, right, words, old = [] }) => {
  const place = { where, address, ...(right && { right }) };
  return [
    ...words.map((name) => ({ ...place, name, about: "" })),
    ...old.map((name) => ({ ...place, name, about: "So called in the Windows app" })),
  ];
});
const ofCards: readonly Found[] = processors.flatMap(({ title, fields }) =>
  fields.map(({ text }) => ({
    name: text,
    where: `Setup > Account > Card Processors > ${title}`,
    address: "/setup/cards",
    about: "",
    right: "Setup" as const,
  })),
);
const ofPrograms: readonly Found[] = Object.entries(windows).flatMap(([id, { title, groups, needs }]) =>
  groups.flatMap((group) =>
    group.items.map(({ text, hint }) => ({
      name: text,
      where: `Setup > Program Links > ${title}`,
      address: "/setup/program-links",
      // The list there has the names of the programs.
      about: [id, group.title, hint].filter((one) => one && one !== text).join(". "),
      right: needs ?? ("Setup" as const),
    })),
  ),
);

/** Each once: a processor has the same field for the practice and for its clinics. */
export const more: readonly Found[] = [
  ...new Map([...ofPages, ...ofCards, ...ofPrograms].map((one) => [`${one.where} ${one.name}`, one])).values(),
];

const partsHere: Partial<Record<Schemas["SystemSettingsPart"], Pick<Found, "where" | "address">>> = {
  Comm: { where: "Setup > CRM", address: "/setup/crm" },
  Frontdesk: { where: "Setup > Users and Security > Shared devices", address: "/setup/devices?view=settings" },
  Speech: { where: "Setup > Chart > Dictation", address: "/setup/dictation?view=practice" },
};
/** Those that the server keeps: its catalog names them. */
export const ofServer = (catalog: readonly Schemas["SystemSetting"][]): readonly Found[] =>
  catalog.flatMap(({ Part, Kind, Group, Label, Description, Permission: right }) => {
    const place = partsHere[Part];
    if (!place || Kind !== "Setting") return [];
    const about = [Group, Description].filter(Boolean).join(". ");
    return [{ ...place, name: Label, about, ...(right && { right: right as Permission }) }];
  });
