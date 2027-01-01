// SPDX-License-Identifier: AGPL-3.0-or-later
// QuickBooks Online, for its setup in Accounting and for deposits. The server talks to Intuit; a page never does, and no key or token comes here
// (QuickBooksOnlineCalls.cs, QboEntityList).
import { ApiError } from "../api/client";
import { troubleOf } from "./problems";

/** An account or a class at Intuit, by its number there. */
export interface AtIntuit {
  id: string;
  name: string;
}

/** As the program keeps them in one setting: "Name,Id|Name,Id". */
export const readAtIntuit = (setting: string | undefined): AtIntuit[] =>
  (setting ?? "")
    .split("|")
    .filter(Boolean)
    .map((entry) => {
      const at = entry.lastIndexOf(",");
      return at < 0 ? { name: entry, id: "" } : { name: entry.slice(0, at), id: entry.slice(at + 1) };
    });
export const writeAtIntuit = (all: readonly AtIntuit[]): string => all.map(({ name, id }) => `${name},${id}`).join("|");

const words: Readonly<Record<string, string>> = {
  quickbooks_not_connected: "QuickBooks Online is not connected. Connect it in Accounting > Setup > QuickBooks Online.",
  quickbooks_reconnect_needed: "QuickBooks Online needs to be reconnected in Accounting > Setup > QuickBooks Online.",
  credentials_refused: "Intuit rejected the client ID or secret. Check that the keys match the selected environment.",
  not_configured: "Intuit rejected the client ID or secret. Check that the keys match the selected environment.",
  link_unreachable: "QuickBooks Online could not be reached.",
  quickbooks_busy: "QuickBooks Online is busy. Try again in a minute.",
  sign_in_refused: "QuickBooks Online did not approve the connection. Click Connect again.",
  sign_in_not_pending: "This connection attempt has ended. Click Connect again.",
  settings_changed: "This connection attempt has ended. Click Connect again.",
  redirect_not_allowed: "Intuit only accepts HTTPS redirect addresses for production keys.",
  account_not_offered:
    "The account or class chosen is no longer offered for deposits. Look in Accounting > Setup > QuickBooks Online.",
  amount_not_positive: "Only deposits greater than zero can be sent to QuickBooks Online.",
  not_the_deposit_software: "QuickBooks Online is no longer the Deposit Software.",
  send_in_progress: "This deposit is still being sent to QuickBooks Online. Don't enter it there by hand.",
  quickbooks_send_in_doubt: "It isn't known whether QuickBooks Online has this deposit.",
  not_by_server:
    "The server isn't set to talk to QuickBooks Online, so it can't be used here. The Windows app can do it from its own computer.",
};

export const codeOf = (error: unknown): string => (error instanceof ApiError ? error.code : "");
export function quickBooksWords(error: unknown): string {
  const known = words[codeOf(error)];
  if (known) return known;
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}
