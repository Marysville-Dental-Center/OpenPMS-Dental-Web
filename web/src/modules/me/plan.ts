// SPDX-License-Identifier: AGPL-3.0-or-later
// What the web app and the Windows app are to have alike on My settings: the order of the parts, and the words whose sense was turned. Here alone, as it may
// still change.

/** As they stand at the left. This computer comes after them. */
export const order = ["me", "chart", "log-off", "email", "tasks", "commlog", "dictation", "pin", "keys"] as const;
export type PartId = (typeof order)[number];

/** The stored row suppresses the question. `isNo`: the words say the opposite of the row, so that a tick always means "yes, do it". */
export const beforeLogOff = { label: "Ask me before I log off or close the program", isNo: true } as const;
