// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may change an e-mail address: with Setup everybody, and each person their own. One that the practice or a clinic sends from belongs to Setup.
import type { Blocked } from "../ui/Button";
import { type Lists, prefOf, useLists } from "./lists";
import { useRights } from "./rights";
import { useSession } from "./session";

const practice = ["EmailDefaultAddressNum", "EmailNotifyAddressNum"] as const;
type Given = Lists<"Prefs" | "Clinics">;
/** A new one has no number yet. */
export interface WhoseAddress {
  EmailAddressNum?: number | undefined;
  UserNum?: number | null | undefined;
}

/** Whether it is surely nobody else's too. What can't be read isn't sure. */
export function isOnlyOwn({ EmailAddressNum, UserNum }: WhoseAddress, me: number, lists: Given | undefined): boolean {
  if (!UserNum || UserNum !== me) return false;
  if (!EmailAddressNum) return true;
  return (
    lists !== undefined &&
    practice.every((name) => lists.Prefs.some(({ PrefName }) => PrefName === name)) &&
    practice.every((name) => Number(prefOf(lists.Prefs, name)) !== EmailAddressNum) &&
    lists.Clinics.every((clinic) => clinic.EmailAddressNum !== EmailAddressNum)
  );
}

/** `const blocked = useAddressBlocked(); blocked(row)`: why it can only be looked at, or nothing. */
export function useAddressBlocked(): (address: WhoseAddress) => Blocked {
  const { UserNum } = useSession().session.User;
  const { missing } = useRights();
  const { lists } = useLists("Prefs", "Clinics");
  const needed = missing("Setup");
  return (address) => (isOnlyOwn(address, UserNum, lists) ? {} : needed);
}
