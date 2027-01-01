// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Tools are made of, as it stands at the left of each of their pages.
import { isBuilt } from "../../app/places";
import { jobNames } from "./jobs/names";
import { mergeKinds } from "./merge/names";

export interface Tool {
  name: string;
  address: string;
  /** The place it belongs to. */
  place: string;
}

const all: readonly { title: string; tools: readonly Tool[] }[] = [
  { title: "Look up", tools: [{ name: "Audit Trail", address: "/audit", place: "audit" }] },
  {
    title: "Merge",
    tools: mergeKinds.map(([kind, name]) => ({ name, address: `/tools/merge/${kind}`, place: "merge" })),
  },
  { title: "Jobs", tools: jobNames.map(([word, name]) => ({ name, address: `/tools/${word}`, place: "tools" })) },
  {
    title: "Server",
    tools: [
      { name: "Database Maintenance", address: "/tools/maintenance", place: "database-maintenance" },
      { name: "Backup", address: "/tools/backup", place: "backup" },
    ],
  },
];

/** Only what is here. What isn't yet stands on the page of all Tools, with where it is meanwhile. */
export const groups = all
  .map(({ title, tools }) => ({ title, tools: tools.filter(({ place }) => isBuilt(place)) }))
  .filter(({ tools }) => tools.length > 0);
