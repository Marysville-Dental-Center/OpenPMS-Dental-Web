// SPDX-License-Identifier: AGPL-3.0-or-later
// What the made-up practice answers for the Tools.
import { people } from "../../../../dev/people.mjs";
import { auditRoutes } from "./audit.mjs";

export { people };

/** `needs(session, permission)` refuses who hasn't it, and `pass` is given back for what another module answers. */
export function makeTools(world) {
  return { ...auditRoutes(world) };
}
