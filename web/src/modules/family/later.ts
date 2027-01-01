// SPDX-License-Identifier: AGPL-3.0-or-later
// What this page will do and doesn't yet: it stands in its place and says so.
import type { Blocked } from "../../ui/Button";

export const later: Blocked = { why: "Not here yet: use the Windows app." };
/** A program link that isn't a web address: the helper opens no programs. */
export const startsProgram: Blocked = { why: "Opens only from the Windows app" };
