// SPDX-License-Identifier: AGPL-3.0-or-later
// The postal service's look at a changed address before the save. It never stands in the way: one can save the address as it was typed.
import { ApiError } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { Draft } from "./draft";
import { type EditLists, hasProgram, isOn, regionOf, same } from "./lists";

const fields = ["Address", "Address2", "City", "State", "Zip"] as const;
export type Address = Record<(typeof fields)[number], string>;

export const addressOf = (draft: Draft): Address => ({
  Address: draft.Address,
  Address2: draft.Address2,
  City: draft.City,
  State: draft.State.toUpperCase(),
  Zip: draft.Zip,
});

/** Only what is new or changed, only in the United States, and only where the practice has turned it on. */
export function isToCheck(before: Draft, now: Draft, isNew: boolean, lists: EditLists): boolean {
  const isServed =
    regionOf(lists) === "US" && isOn(lists, "AddressVerifyWithUSPS") && hasProgram(lists, "USPSAddresses");
  const address = addressOf(now);
  const isEmpty = fields.every((field) => !address[field].trim());
  const isChanged = isNew || fields.some((field) => address[field] !== addressOf(before)[field]);
  return isServed && isChanged && !isEmpty && !now.Country.trim();
}

/** What is sent, or the question when it can't be. */
export function prepare(address: Address, { StateAbbrs }: EditLists): { send: Address } | { ask: string } {
  if (!address.State.trim() || !address.Address.trim())
    return { ask: "State and Address1 are required in order for addresses to be verified with USPS. Import anyway?" };
  if (address.State.length <= 2) return { send: address };
  const state = StateAbbrs.find((one) => same(one.Description, address.State));
  return state
    ? { send: { ...address, State: state.Abbr } }
    : { ask: "State could not be matched to a two letter abbreviation. Import anyways?" };
}

const confirmations: Record<NonNullable<Schemas["PostalAddressCheck"]["Confirmation"]>, string> = {
  Confirmed: "",
  UnitMissing: "USPS confirmed the building but the apartment/suite number is missing.",
  UnitNotConfirmed: "USPS confirmed the building but not the apartment/suite number entered.",
  NotConfirmed: "USPS could not confirm this street number.",
  Unknown: "USPS could not confirm this address is deliverable.",
};

export type Checked =
  /** Both addresses side by side: Yes takes the other one, No keeps the typed one, closing goes back. */
  { kind: "compare"; recommended: Address; note: string } | { kind: "ask"; text: string } | { kind: "off" };

const ending = "(Verification can be turned off in Preferences, Family, General). Save Anyway?";

export function checked({ Address, Confirmation, Message }: Schemas["PostalAddressCheck"]): Checked {
  if (Address) return { kind: "compare", recommended: Address, note: confirmations[Confirmation ?? "Unknown"] };
  return { kind: "ask", text: ["Failed to verify address with USPS.", Message, ending].filter(Boolean).join("\n") };
}

/** Why there was no check. Where the practice has it off, nobody is asked. */
export function notChecked(error: unknown): Checked {
  const code = error instanceof ApiError ? error.code : "";
  if (code === "address_check_off") return { kind: "off" };
  const reasons: Partial<Record<string, string>> = {
    not_configured: "USPS rejected the address check.\nCheck Setup, Program Links, USPS address validation.",
    address_check_refused: "USPS rejected the address check.\nCheck Setup, Program Links, USPS address validation.",
    address_check_busy:
      "USPS address checks are over the limit right now. Addresses will be saved without checking for a few minutes.",
  };
  return { kind: "ask", text: `${reasons[code] ?? "Could not reach USPS to check the address."}\nSave anyway?` };
}
