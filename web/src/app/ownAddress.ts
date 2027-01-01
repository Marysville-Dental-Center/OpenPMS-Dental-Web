// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may change an e-mail address: with Setup everybody; each person their own, when the server lists OwnAddressChecked.
import type { Blocked } from "../ui/Button";
import { useApi } from "./data";
import { hasFeature } from "./picking/server";
import { useRights } from "./rights";
import { useSession } from "./session";

/** The specification doesn't have it yet, so it stands here as words, and nowhere else. */
const feature = ["/emailaddresses", "OwnAddressChecked"] as const;

/** `const blocked = useAddressBlocked(); blocked(row)`: why it can only be looked at, or nothing. A new one is given as whose it is to be. */
export function useAddressBlocked(): (address: { UserNum?: number | null | undefined }) => Blocked {
  const { UserNum: me } = useSession().session.User;
  const needed = useRights().missing("Setup");
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const isOffered = hasFeature(parts, ...feature);
  return ({ UserNum }) => (isOffered && UserNum === me ? {} : needed);
}
