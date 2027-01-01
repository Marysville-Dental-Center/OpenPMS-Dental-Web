// SPDX-License-Identifier: AGPL-3.0-or-later
// Why no text can go at all. The code `sending_disabled` stands for two things: the server has no text service, or the practice has turned texts
// off. A refused text says which in its title, the check before one doesn't (CommFormat.TextReason of the Windows app).
import { ApiError } from "../api/client";

/** The title when it is the switch. */
const isSwitch = (title: string): boolean => /^texting is turned off\.?$/i.test(title);

/** `hasService`: whether one of the practice's lines takes texts, where the page knows its lines. */
export function noTexting(error?: unknown, hasService?: boolean): string {
  const title = error instanceof ApiError && error.code === "sending_disabled" ? error.problem.title.trim() : "";
  if (title && !isSwitch(title)) return `${title.replace(/\.$/, "")}.`;
  if (title || hasService) return "Texting is turned off for the practice. A user with Workflow Setup can turn it on.";
  if (hasService === false) return "No text service is set up on the server, so no texts can be sent.";
  return "No texts can be sent now: no text service is set up on the server, or texting is turned off in Manage, Workflow, Settings.";
}
