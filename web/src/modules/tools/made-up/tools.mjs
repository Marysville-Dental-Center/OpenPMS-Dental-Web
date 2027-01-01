// SPDX-License-Identifier: AGPL-3.0-or-later
// What the made-up practice answers for the Tools.
import { people } from "../../../../dev/people.mjs";
import { auditRoutes } from "./audit.mjs";
import { jobRoutes } from "./jobs.mjs";
import { makeLists, mergeRoutes } from "./merge.mjs";

export { makeLists, people };

/** `needs(session, permission)` refuses who hasn't it, and `pass` is given back for what another module answers. */
export function makeTools(world) {
  return { ...auditRoutes(world), ...mergeRoutes(world), ...jobRoutes(world) };
}
